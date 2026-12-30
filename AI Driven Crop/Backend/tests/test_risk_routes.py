from datetime import datetime, timezone
from types import SimpleNamespace
from unittest.mock import patch
from bson.objectid import ObjectId
from flask import Flask
from flask_jwt_extended import JWTManager, create_access_token
import requests

from config import TestingConfig
from models.risk_assessment_model import RiskAssessmentModel
from routes.risk_routes import risk_bp
from services.disease_risk_service import DiseaseRiskService
from services.weather_client import WeatherClient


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


def _match(doc, query):
    for k, v in query.items():
        val = doc.get(k)
        if isinstance(v, dict):
            if "$gte" in v:
                if val is None or val < v["$gte"]:
                    return False
            elif "$regex" in v:
                import re
                flags = re.IGNORECASE if "i" in v.get("$options", "") else 0
                if not re.search(v["$regex"], str(val or ""), flags):
                    return False
        elif val != v:
            return False
    return True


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
            if _match(doc, query):
                return dict(doc)
        return None

    def find(self, query=None):
        query = query or {}
        return _FakeCursor([dict(d) for d in self.docs if _match(d, query)])

    def count_documents(self, query=None):
        query = query or {}
        return sum(1 for d in self.docs if _match(d, query))


class _FakeDB:
    def __init__(self):
        self._cols = {
            "users": _FakeCollection(),
            "scans": _FakeCollection(),
            "crops": _FakeCollection(),
            "risk_assessments": _FakeCollection(),
        }

    def __getitem__(self, name):
        if name not in self._cols:
            self._cols[name] = _FakeCollection()
        return self._cols[name]


class _FakeResponse:
    def __init__(self, status_code, payload):
        self.status_code = status_code
        self._payload = payload

    def json(self):
        return self._payload


def _sample_forecast_payload(temp=26.0, humidity=82.0, pop=0.6, rain_3h=2.5, wind=3.5):
    return {
        "list": [
            {
                "dt": 1734840000 + i * 10800,
                "main": {"temp": temp, "humidity": humidity},
                "weather": [{"description": "moderate rain"}],
                "wind": {"speed": wind},
                "pop": pop,
                "rain": {"3h": rain_3h},
            }
            for i in range(8)
        ]
    }


def _build_test_app(fake_db, wclient=None):
    app = Flask(__name__)
    app.config.from_object(TestingConfig)
    JWTManager(app)
    app.db = fake_db
    app.register_blueprint(risk_bp, url_prefix="/api/risk")

    wclient = wclient or WeatherClient(cache_ttl_seconds=0)
    risk_service = DiseaseRiskService(db=fake_db, weather=wclient)
    risk_model = RiskAssessmentModel(fake_db)

    import routes.risk_routes as rr
    rr._get_risk_service = lambda: risk_service
    rr._get_risk_model = lambda: risk_model
    return app


def test_risk_assess_and_persistence(monkeypatch):
    monkeypatch.setenv("WEATHER_API_KEY", "test-key")
    db = _FakeDB()
    db["crops"].insert_one({"name": "Tomato", "verified": True})
    app = _build_test_app(db)
    client = app.test_client()

    farmer_1 = ObjectId()
    with app.app_context():
        token_1 = create_access_token(identity=str(farmer_1))
    headers = {"Authorization": f"Bearer {token_1}"}

    with patch("services.weather_client.requests.get") as mock_get:
        mock_get.return_value = _FakeResponse(200, _sample_forecast_payload())

        # 1 & 7. Successful authenticated risk assessment + saved to MongoDB
        res = client.post(
            "/api/risk/assess",
            headers=headers,
            json={"city": "Indore", "crop": "Tomato", "user_id": str(ObjectId())},  # spoofed user_id ignored
        )
        assert res.status_code == 200
        body = res.get_json()
        assert body["city"] == "Indore"
        assert body["crop"] == "Tomato"
        assert body["overall_risk_level"] in ("LOW", "MODERATE", "HIGH")
        assert body["engine_version"] == "2.0.0"
        assert len(body["disease_risks"]) >= 3
        assert body["weather_snapshot"]["precipitation_probability_pct"] == 60.0
        assert body["weather_snapshot"]["precipitation_mm_3h"] == 2.5
        assert "assessment_id" in body

        # Stored under authenticated farmer_1, not spoofed body user_id
        assert db["risk_assessments"].count_documents({"user_id": farmer_1}) == 1


def test_risk_auth_and_validation(monkeypatch):
    monkeypatch.setenv("WEATHER_API_KEY", "test-key")
    db = _FakeDB()
    app = _build_test_app(db)
    client = app.test_client()

    # 2. Without JWT -> 401
    assert client.post("/api/risk/assess", json={"city": "Indore", "crop": "Tomato"}).status_code == 401
    assert client.get("/api/risk/history").status_code == 401

    with app.app_context():
        token = create_access_token(identity=str(ObjectId()))
    headers = {"Authorization": f"Bearer {token}"}

    # 3. Invalid crop -> 400
    r_bad_crop = client.post("/api/risk/assess", headers=headers, json={"city": "Indore", "crop": "Banana"})
    assert r_bad_crop.status_code == 400

    # 4. Missing city -> 400
    r_no_city = client.post("/api/risk/assess", headers=headers, json={"city": "   ", "crop": "Tomato"})
    assert r_no_city.status_code == 400


def test_weather_failure_and_unsupported_disease(monkeypatch):
    monkeypatch.setenv("WEATHER_API_KEY", "test-key")
    db = _FakeDB()
    app = _build_test_app(db)
    client = app.test_client()

    with app.app_context():
        token = create_access_token(identity=str(ObjectId()))
    headers = {"Authorization": f"Bearer {token}"}

    # 5. Weather service failure handled safely -> INSUFFICIENT_DATA
    with patch("services.weather_client.requests.get", side_effect=requests.exceptions.Timeout("timeout")):
        r_fail = client.post("/api/risk/assess", headers=headers, json={"city": "Indore", "crop": "Potato"})
        assert r_fail.status_code == 200
        assert r_fail.get_json()["overall_risk_level"] == "INSUFFICIENT_DATA"

    # 6. Unsupported disease -> INSUFFICIENT_DATA
    with patch("services.weather_client.requests.get") as mock_get:
        mock_get.return_value = _FakeResponse(200, _sample_forecast_payload())
        r_unsup = client.post(
            "/api/risk/assess",
            headers=headers,
            json={"city": "Indore", "crop": "Potato", "disease": "Unknown Imaginary Disease"},
        )
        assert r_unsup.status_code == 200
        assert r_unsup.get_json()["overall_risk_level"] == "INSUFFICIENT_DATA"


def test_history_ownership_objectid_and_pagination(monkeypatch):
    monkeypatch.setenv("WEATHER_API_KEY", "test-key")
    db = _FakeDB()
    app = _build_test_app(db)
    client = app.test_client()

    farmer_1 = ObjectId()
    farmer_2 = ObjectId()
    with app.app_context():
        t1 = create_access_token(identity=str(farmer_1))
        t2 = create_access_token(identity=str(farmer_2))
    h1 = {"Authorization": f"Bearer {t1}"}
    h2 = {"Authorization": f"Bearer {t2}"}

    created_ids = []
    with patch("services.weather_client.requests.get") as mock_get:
        mock_get.return_value = _FakeResponse(200, _sample_forecast_payload())
        for crop in ("Tomato", "Potato", "Wheat"):
            r = client.post("/api/risk/assess", headers=h1, json={"city": "Indore", "crop": crop})
            assert r.status_code == 200
            created_ids.append(r.get_json()["assessment_id"])

    # 8 & 11. User retrieves own history with pagination
    r_p1 = client.get("/api/risk/history?page=1&limit=2", headers=h1)
    assert r_p1.status_code == 200
    d1 = r_p1.get_json()
    assert len(d1["assessments"]) == 2
    assert d1["pagination"]["total"] == 3
    assert d1["pagination"]["pages"] == 2
    assert d1["assessments"][0]["crop"] == "Wheat"  # newest first

    r_p2 = client.get("/api/risk/history?page=2&limit=2", headers=h1)
    assert r_p2.status_code == 200
    assert len(r_p2.get_json()["assessments"]) == 1

    # Single assessment retrieval by owner
    r_one = client.get(f"/api/risk/history/{created_ids[0]}", headers=h1)
    assert r_one.status_code == 200
    assert r_one.get_json()["assessment"]["_id"] == created_ids[0]

    # 9. Farmer 2 cannot read Farmer 1's assessment (404) or see it in history
    assert client.get(f"/api/risk/history/{created_ids[0]}", headers=h2).status_code == 404
    assert client.get("/api/risk/history", headers=h2).get_json()["pagination"]["total"] == 0

    # 10. Invalid ObjectId -> 400
    assert client.get("/api/risk/history/not-an-objectid", headers=h1).status_code == 400
