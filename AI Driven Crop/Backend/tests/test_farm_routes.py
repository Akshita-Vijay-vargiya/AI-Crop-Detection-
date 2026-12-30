from datetime import datetime, timezone
from types import SimpleNamespace
from bson.objectid import ObjectId
from flask import Flask
from flask_jwt_extended import JWTManager, create_access_token

from config import TestingConfig
from models.farm_model import CropCycleModel, FarmModel
from routes.farm_routes import crop_cycle_bp, farm_bp


class _FakeCursor:
    def __init__(self, docs):
        self._docs = list(docs)

    def sort(self, field, direction=1):
        reverse = direction == -1
        self._docs.sort(key=lambda d: d.get(field) or datetime.min.replace(tzinfo=timezone.utc), reverse=reverse)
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
            if all(doc.get(k) == v for k, v in query.items()):
                return dict(doc)
        return None

    def find(self, query=None):
        query = query or {}
        return _FakeCursor([dict(d) for d in self.docs if all(d.get(k) == v for k, v in query.items())])

    def count_documents(self, query=None):
        query = query or {}
        return sum(1 for d in self.docs if all(d.get(k) == v for k, v in query.items()))

    def find_one_and_update(self, query, update, return_document=True):
        for doc in self.docs:
            if all(doc.get(k) == v for k, v in query.items()):
                if "$set" in update:
                    doc.update(update["$set"])
                return dict(doc)
        return None


class _FakeDB:
    def __init__(self):
        self._cols = {
            "farms": _FakeCollection(),
            "crop_cycles": _FakeCollection(),
        }

    def __getitem__(self, name):
        if name not in self._cols:
            self._cols[name] = _FakeCollection()
        return self._cols[name]


def _build_app():
    db = _FakeDB()
    app = Flask(__name__)
    app.config.from_object(TestingConfig)
    JWTManager(app)
    app.db = db
    app.register_blueprint(farm_bp, url_prefix="/api/farms")
    app.register_blueprint(crop_cycle_bp, url_prefix="/api/crop-cycles")

    farm_model = FarmModel(db)
    cycle_model = CropCycleModel(db)
    import routes.farm_routes as fr
    fr._get_farm_model = lambda: farm_model
    fr._get_cycle_model = lambda: cycle_model
    return app, db


def _valid_farm_payload(name="Green Valley Farm"):
    return {
        "farm_name": name,
        "location": {
            "village": "Sanwer",
            "district": "Indore",
            "state": "Madhya Pradesh",
            "city": "Indore",
            "postal_code": "453551",
        },
        "area": 5.5,
        "area_unit": "acres",
        "soil_type": "Black Cotton",
        "irrigation_type": "Drip",
        "description": "Main vegetable and wheat plot",
    }


def test_farm_crud_validation_and_isolation():
    app, db = _build_app()
    client = app.test_client()

    u1, u2 = ObjectId(), ObjectId()
    with app.app_context():
        t1 = create_access_token(identity=str(u1))
        t2 = create_access_token(identity=str(u2))
    h1 = {"Authorization": f"Bearer {t1}"}
    h2 = {"Authorization": f"Bearer {t2}"}

    # 1. Create farm successfully (spoofed user_id ignored)
    payload = _valid_farm_payload()
    payload["user_id"] = str(u2)
    r_create = client.post("/api/farms", headers=h1, json=payload)
    assert r_create.status_code == 201
    farm = r_create.get_json()["farm"]
    farm_id = farm["_id"]
    assert farm["user_id"] == str(u1)
    assert farm["status"] == "active"

    # 2. Reject empty farm name
    bad_name = _valid_farm_payload("   ")
    assert client.post("/api/farms", headers=h1, json=bad_name).status_code == 400

    # 3. Reject zero or negative farm area
    bad_zero = _valid_farm_payload()
    bad_zero["area"] = 0
    assert client.post("/api/farms", headers=h1, json=bad_zero).status_code == 400

    bad_neg = _valid_farm_payload()
    bad_neg["area"] = -2.5
    assert client.post("/api/farms", headers=h1, json=bad_neg).status_code == 400

    # 4. Reject invalid area unit
    bad_unit = _valid_farm_payload()
    bad_unit["area_unit"] = "bigha"
    assert client.post("/api/farms", headers=h1, json=bad_unit).status_code == 400

    # 5 & 6. Get authenticated user's farms & isolation
    assert client.post("/api/farms", headers=h2, json=_valid_farm_payload("User2 Farm")).status_code == 201
    r_list1 = client.get("/api/farms", headers=h1)
    assert r_list1.status_code == 200
    assert r_list1.get_json()["pagination"]["total"] == 1
    assert r_list1.get_json()["farms"][0]["farm_name"] == "Green Valley Farm"

    # 7. Get farm details (owner vs non-owner)
    assert client.get(f"/api/farms/{farm_id}", headers=h1).status_code == 200
    assert client.get(f"/api/farms/{farm_id}", headers=h2).status_code == 404

    # 8. Update farm successfully
    r_upd = client.put(
        f"/api/farms/{farm_id}",
        headers=h1,
        json={"farm_name": "Updated Green Valley", "area": 7.0, "area_unit": "hectares"},
    )
    assert r_upd.status_code == 200
    assert r_upd.get_json()["farm"]["farm_name"] == "Updated Green Valley"
    assert r_upd.get_json()["farm"]["area_unit"] == "hectares"

    # 16. Reject invalid MongoDB ObjectIds
    assert client.get("/api/farms/invalid-id", headers=h1).status_code == 400
    assert client.put("/api/farms/invalid-id", headers=h1, json={"farm_name": "X"}).status_code == 400
    assert client.delete("/api/farms/invalid-id", headers=h1).status_code == 400


def test_crop_cycles_archive_and_history():
    app, db = _build_app()
    client = app.test_client()

    u1, u2 = ObjectId(), ObjectId()
    with app.app_context():
        t1 = create_access_token(identity=str(u1))
        t2 = create_access_token(identity=str(u2))
    h1 = {"Authorization": f"Bearer {t1}"}
    h2 = {"Authorization": f"Bearer {t2}"}

    farm_id = client.post("/api/farms", headers=h1, json=_valid_farm_payload()).get_json()["farm"]["_id"]

    # 10. Add crop cycle to active farm
    r_add = client.post(
        f"/api/farms/{farm_id}/crops",
        headers=h1,
        json={
            "crop": "Tomato",
            "variety": "Pusa Ruby",
            "season": "Rabi",
            "sowing_date": "2026-11-01",
            "expected_harvest_date": "2027-01-20",
            "growth_stage": "vegetative",
            "notes": "Drip irrigated",
        },
    )
    assert r_add.status_code == 201
    cycle_id = r_add.get_json()["crop_cycle"]["_id"]

    # 12. Get crop cycles for a farm
    r_cycles = client.get(f"/api/farms/{farm_id}/crops", headers=h1)
    assert r_cycles.status_code == 200
    assert len(r_cycles.get_json()["crop_cycles"]) == 1

    # 13. Update crop growth stage
    r_stage = client.put(
        f"/api/crop-cycles/{cycle_id}",
        headers=h1,
        json={"growth_stage": "flowering", "notes": "First flowers visible"},
    )
    assert r_stage.status_code == 200
    assert r_stage.get_json()["crop_cycle"]["growth_stage"] == "flowering"

    # 17. Prevent access to another user's crop cycle
    assert client.get(f"/api/crop-cycles/{cycle_id}", headers=h2).status_code == 404
    assert client.put(f"/api/crop-cycles/{cycle_id}", headers=h2, json={"growth_stage": "fruiting"}).status_code == 404
    assert client.delete(f"/api/crop-cycles/{cycle_id}", headers=h2).status_code == 404
    assert client.get(f"/api/crop-cycles/bad-object-id", headers=h1).status_code == 400

    # 14 & 18. Complete a crop cycle & verify it remains in history
    r_comp = client.put(
        f"/api/crop-cycles/{cycle_id}",
        headers=h1,
        json={"status": "completed", "growth_stage": "harvested", "actual_harvest_date": "2027-01-18"},
    )
    assert r_comp.status_code == 200
    assert r_comp.get_json()["crop_cycle"]["status"] == "completed"
    assert client.get(f"/api/farms/{farm_id}/crops?status=completed", headers=h1).get_json()["pagination"]["total"] == 1

    # 15. Archive a crop cycle (preserved in DB, not permanently deleted)
    r_arch_cycle = client.delete(f"/api/crop-cycles/{cycle_id}", headers=h1)
    assert r_arch_cycle.status_code == 200
    assert r_arch_cycle.get_json()["crop_cycle"]["status"] == "archived"
    assert client.get(f"/api/crop-cycles/{cycle_id}", headers=h1).status_code == 200

    # 9, 11 & 18. Archive farm -> preserves historical crop cycles, rejects new crop cycles
    r_arch_farm = client.delete(f"/api/farms/{farm_id}", headers=h1)
    assert r_arch_farm.status_code == 200
    assert r_arch_farm.get_json()["farm"]["status"] == "archived"

    r_reject_new = client.post(
        f"/api/farms/{farm_id}/crops",
        headers=h1,
        json={"crop": "Wheat", "sowing_date": "2026-12-01", "growth_stage": "seedling"},
    )
    assert r_reject_new.status_code == 400

    # Historical crop cycle still retrievable on archived farm
    assert client.get(f"/api/farms/{farm_id}/crops", headers=h1).get_json()["pagination"]["total"] == 1
