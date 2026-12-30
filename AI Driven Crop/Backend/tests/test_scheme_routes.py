import json
import re
from datetime import datetime, timezone
from pathlib import Path
from types import SimpleNamespace

from bson.objectid import ObjectId
from flask import Flask
from flask_jwt_extended import JWTManager, create_access_token

from config import TestingConfig
from models.scheme_model import GovernmentSchemeModel
from routes.scheme_routes import scheme_bp


def _matches(doc, query):
    if not query:
        return True
    for k, v in query.items():
        if k == "$or":
            if not any(_matches(doc, sub) for sub in v):
                return False
        elif k == "$and":
            if not all(_matches(doc, sub) for sub in v):
                return False
        elif isinstance(v, dict):
            val = doc.get(k)
            if "$ne" in v:
                if val == v["$ne"]:
                    return False
            if "$in" in v:
                options = v["$in"]
                if isinstance(val, list):
                    if not any(item in options for item in val):
                        return False
                elif val not in options:
                    return False
            if "$regex" in v:
                flags = re.IGNORECASE if "i" in v.get("$options", "") else 0
                if not isinstance(val, str) or not re.search(v["$regex"], val, flags):
                    return False
        else:
            if doc.get(k) != v:
                return False
    return True


class _FakeCursor:
    def __init__(self, docs):
        self._docs = list(docs)

    def sort(self, field, direction=1):
        reverse = direction == -1

        def _key(d):
            val = d.get(field)
            if val is None:
                return ""
            if hasattr(val, "isoformat"):
                return val.isoformat()
            return str(val)

        self._docs.sort(key=_key, reverse=reverse)
        return self

    def skip(self, n):
        self._docs = self._docs[n:]
        return self

    def limit(self, n):
        self._docs = self._docs[:n]
        return self

    def __iter__(self):
        return iter(self._docs)


class _FakeCollection:
    def __init__(self):
        self.docs = []

    def create_index(self, *args, **kwargs):
        return None

    def insert_one(self, doc):
        copy = dict(doc)
        copy.setdefault("_id", ObjectId())
        self.docs.append(copy)
        return SimpleNamespace(inserted_id=copy["_id"])

    def find_one(self, query):
        for doc in self.docs:
            if _matches(doc, query):
                return dict(doc)
        return None

    def find(self, query=None):
        query = query or {}
        return _FakeCursor([dict(d) for d in self.docs if _matches(d, query)])

    def count_documents(self, query=None):
        query = query or {}
        return sum(1 for d in self.docs if _matches(d, query))

    def update_one(self, query, update):
        for doc in self.docs:
            if _matches(doc, query):
                if "$set" in update:
                    doc.update(update["$set"])
                return SimpleNamespace(matched_count=1, modified_count=1)
        return SimpleNamespace(matched_count=0, modified_count=0)

    def find_one_and_update(self, query, update, return_document=True):
        for doc in self.docs:
            if _matches(doc, query):
                if "$set" in update:
                    doc.update(update["$set"])
                return dict(doc)
        return None

    def delete_one(self, query):
        for idx, doc in enumerate(self.docs):
            if _matches(doc, query):
                self.docs.pop(idx)
                return SimpleNamespace(deleted_count=1)
        return SimpleNamespace(deleted_count=0)


class _FakeDB:
    def __init__(self):
        self._cols = {
            "government_schemes": _FakeCollection(),
            "scheme_bookmarks": _FakeCollection(),
            "scheme_application_tracker": _FakeCollection(),
            "farms": _FakeCollection(),
            "crop_cycles": _FakeCollection(),
            "users": _FakeCollection(),
        }

    def __getitem__(self, name):
        if name not in self._cols:
            self._cols[name] = _FakeCollection()
        return self._cols[name]


def _seed_curated_schemes(db):
    data_path = Path(__file__).resolve().parent.parent / "scheme_data" / "curated_schemes.json"
    with open(data_path, "r", encoding="utf-8") as fh:
        schemes = json.load(fh)
    model = GovernmentSchemeModel(db)
    for item in schemes:
        model.upsert_scheme(item)
    return model


def _build_test_app():
    app = Flask(__name__)
    app.config.from_object(TestingConfig)
    app.db = _FakeDB()
    JWTManager(app)
    app.register_blueprint(scheme_bp, url_prefix="/api/schemes")
    _seed_curated_schemes(app.db)
    return app


def _auth_header(app, user_id, role="farmer"):
    app.db["users"].insert_one({
        "_id": ObjectId(user_id),
        "email": f"{user_id}@example.com",
        "role": role,
    })
    with app.app_context():
        token = create_access_token(identity=str(user_id))
    return {"Authorization": f"Bearer {token}"}


def test_schemes_require_auth():
    app = _build_test_app()
    client = app.test_client()
    assert client.get("/api/schemes").status_code == 401
    assert client.post("/api/schemes/recommendations", json={}).status_code == 401
    assert client.get("/api/schemes/bookmarks").status_code == 401
    assert client.get("/api/schemes/applications").status_code == 401


def test_list_schemes_and_pagination():
    app = _build_test_app()
    client = app.test_client()
    headers = _auth_header(app, str(ObjectId()))

    res = client.get("/api/schemes?page=1&limit=3", headers=headers)
    assert res.status_code == 200
    data = res.get_json()
    assert len(data["schemes"]) == 3
    assert data["pagination"]["total"] == 7
    assert data["pagination"]["pages"] == 3


def test_search_and_filter_schemes():
    app = _build_test_app()
    client = app.test_client()
    headers = _auth_header(app, str(ObjectId()))

    res_state = client.get("/api/schemes?state=Madhya+Pradesh", headers=headers)
    assert res_state.status_code == 200
    assert res_state.get_json()["pagination"]["total"] >= 4

    res_search = client.get("/api/schemes?search=PMFBY", headers=headers)
    assert res_search.status_code == 200
    names = [s["scheme_slug"] for s in res_search.get_json()["schemes"]]
    assert "pmfby-crop-insurance" in names


def test_get_scheme_detail_and_invalid_id():
    app = _build_test_app()
    client = app.test_client()
    headers = _auth_header(app, str(ObjectId()))

    listed = client.get("/api/schemes?limit=1", headers=headers).get_json()
    scheme_id = listed["schemes"][0]["_id"]

    res_ok = client.get(f"/api/schemes/{scheme_id}", headers=headers)
    assert res_ok.status_code == 200
    assert res_ok.get_json()["scheme"]["_id"] == scheme_id

    res_bad = client.get("/api/schemes/not-an-object-id", headers=headers)
    assert res_bad.status_code == 400


def test_recommendations_with_and_without_farm_data():
    app = _build_test_app()
    client = app.test_client()
    user_id = str(ObjectId())
    headers = _auth_header(app, user_id)

    # Without farm data and minimal profile -> MORE_INFORMATION_REQUIRED present
    res_min = client.post(
        "/api/schemes/recommendations",
        json={"use_farm_data": False, "profile": {}},
        headers=headers,
    )
    assert res_min.status_code == 200
    statuses = {r["match_status"] for r in res_min.get_json()["recommendations"]}
    assert "MORE_INFORMATION_REQUIRED" in statuses
    assert res_min.get_json()["used_farm_data"] is False

    # Add MP farm and Wheat crop cycle -> use_farm_data=True populates context
    farm_id = ObjectId()
    app.db["farms"].insert_one({
        "_id": farm_id,
        "user_id": ObjectId(user_id),
        "farm_name": "Kisan Farm",
        "location": {"state": "Madhya Pradesh", "district": "Indore"},
        "area": 2.5,
        "area_unit": "acres",
        "irrigation_type": "Drip",
        "status": "active",
    })
    app.db["crop_cycles"].insert_one({
        "_id": ObjectId(),
        "user_id": ObjectId(user_id),
        "farm_id": farm_id,
        "crop": "Wheat",
        "status": "active",
    })

    res_farm = client.post(
        "/api/schemes/recommendations",
        json={
            "use_farm_data": True,
            "profile": {
                "is_landholding_farmer": True,
                "is_pm_kisan_registered": True,
                "has_active_crop": True,
                "needs_machinery_subsidy": True,
            },
        },
        headers=headers,
    )
    assert res_farm.status_code == 200
    body = res_farm.get_json()
    assert body["used_farm_data"] is True
    assert any(r["match_status"] == "POTENTIALLY_RELEVANT" for r in body["recommendations"])


def test_eligibility_checker_states_and_unverified_scheme():
    app = _build_test_app()
    client = app.test_client()
    headers = _auth_header(app, str(ObjectId()))

    pm_kisan = app.db["government_schemes"].find_one({"scheme_slug": "pm-kisan-samman-nidhi"})
    pm_kisan_id = str(pm_kisan["_id"])

    # Missing answers -> MORE_INFORMATION_REQUIRED
    res_missing = client.post(
        "/api/schemes/check-eligibility",
        json={"scheme_id": pm_kisan_id, "answers": {"state": "Madhya Pradesh"}},
        headers=headers,
    )
    assert res_missing.status_code == 200
    assert res_missing.get_json()["result"] == "MORE_INFORMATION_REQUIRED"

    # Matching answers -> LIKELY_MATCH
    res_match = client.post(
        "/api/schemes/check-eligibility",
        json={
            "scheme_id": pm_kisan_id,
            "answers": {
            "state": "Madhya Pradesh",
            "is_landholding_farmer": True,
            "not_income_tax_payer": True,
        },
        },
        headers=headers,
    )
    assert res_match.status_code == 200
    assert res_match.get_json()["result"] == "LIKELY_MATCH"

    # Non-matching answers -> DOES_NOT_APPEAR_TO_MATCH
    res_no = client.post(
        "/api/schemes/check-eligibility",
        json={
            "scheme_id": pm_kisan_id,
            "answers": {
            "state": "Madhya Pradesh",
            "is_landholding_farmer": False,
            "not_income_tax_payer": True,
        },
        },
        headers=headers,
    )
    assert res_no.status_code == 200
    assert res_no.get_json()["result"] == "DOES_NOT_APPEAR_TO_MATCH"

    # Unverified scheme -> SCHEME_INFORMATION_UNVERIFIED
    unverified_res = app.db["government_schemes"].insert_one({
        "scheme_slug": "draft-unverified",
        "scheme_name": "Draft Scheme",
        "verification_status": "needs_verification",
        "eligibility_criteria": {"questions": []},
    })
    res_unv = client.post(
        "/api/schemes/check-eligibility",
        json={"scheme_id": str(unverified_res.inserted_id), "answers": {}},
        headers=headers,
    )
    assert res_unv.status_code == 200
    assert res_unv.get_json()["result"] == "SCHEME_INFORMATION_UNVERIFIED"


def test_bookmarks_crud_duplicate_and_isolation():
    app = _build_test_app()
    client = app.test_client()
    user_a = _auth_header(app, str(ObjectId()))
    user_b = _auth_header(app, str(ObjectId()))

    scheme_id = str(app.db["government_schemes"].find_one({"scheme_slug": "pmfby-crop-insurance"})["_id"])

    # Create bookmark
    res_add = client.post("/api/schemes/bookmarks", json={"scheme_id": scheme_id}, headers=user_a)
    assert res_add.status_code == 201

    # Duplicate bookmark -> 409
    res_dup = client.post("/api/schemes/bookmarks", json={"scheme_id": scheme_id}, headers=user_a)
    assert res_dup.status_code == 409

    # User B cannot see User A's bookmark
    res_b = client.get("/api/schemes/bookmarks", headers=user_b)
    assert res_b.status_code == 200
    assert len(res_b.get_json()["bookmarks"]) == 0

    # User A sees 1 bookmark and can delete it
    res_a = client.get("/api/schemes/bookmarks", headers=user_a)
    assert len(res_a.get_json()["bookmarks"]) == 1

    res_del = client.delete(f"/api/schemes/bookmarks/{scheme_id}", headers=user_a)
    assert res_del.status_code == 200
    assert len(client.get("/api/schemes/bookmarks", headers=user_a).get_json()["bookmarks"]) == 0


def test_application_tracker_crud_and_isolation():
    app = _build_test_app()
    client = app.test_client()
    user_a = _auth_header(app, str(ObjectId()))
    user_b = _auth_header(app, str(ObjectId()))

    scheme_id = str(app.db["government_schemes"].find_one({"scheme_slug": "mp-e-uparjan"})["_id"])

    # Create tracker item
    res_create = client.post(
        "/api/schemes/applications",
        json={
            "scheme_id": scheme_id,
            "application_status": "PLANNING",
            "application_reference": "REF-2026-01",
            "notes": "Gathering khatauni copy",
        },
        headers=user_a,
    )
    assert res_create.status_code == 201
    app_id = res_create.get_json()["application"]["_id"]

    # Invalid status rejected
    res_bad_status = client.post(
        "/api/schemes/applications",
        json={"scheme_id": scheme_id, "application_status": "INVALID_STATUS"},
        headers=user_a,
    )
    assert res_bad_status.status_code == 400

    # Update tracker item
    res_upd = client.put(
        f"/api/schemes/applications/{app_id}",
        json={"application_status": "APPLIED", "notes": "Submitted at CSC"},
        headers=user_a,
    )
    assert res_upd.status_code == 200
    assert res_upd.get_json()["application"]["application_status"] == "APPLIED"

    # User B cannot read, update, or delete User A's tracker item
    assert client.get(f"/api/schemes/applications/{app_id}", headers=user_b).status_code == 404
    assert client.put(
        f"/api/schemes/applications/{app_id}",
        json={"application_status": "APPROVED"},
        headers=user_b,
    ).status_code == 404
    assert client.delete(f"/api/schemes/applications/{app_id}", headers=user_b).status_code == 404

    # User A can delete their own tracker item
    assert client.delete(f"/api/schemes/applications/{app_id}", headers=user_a).status_code == 200
    assert client.get(f"/api/schemes/applications/{app_id}", headers=user_a).status_code == 404
