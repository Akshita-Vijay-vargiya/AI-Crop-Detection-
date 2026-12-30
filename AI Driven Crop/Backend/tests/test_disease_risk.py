from datetime import datetime, timezone
from types import SimpleNamespace
from unittest.mock import patch
from bson.objectid import ObjectId

from services.disease_risk_service import (
    DISEASE_RULES,
    DiseaseRiskService,
    VALID_RISK_LEVELS,
)
from services.weather_client import WeatherClient


class _FakeResponse:
    def __init__(self, status_code, payload):
        self.status_code = status_code
        self._payload = payload

    def json(self):
        return self._payload


def _make_forecast_payload(temp, humidity, pop=0.7, wind=3.5):
    return {
        "list": [
            {
                "dt": 1734840000 + i * 10800,
                "main": {"temp": temp, "humidity": humidity},
                "weather": [{"description": "moderate rain" if pop >= 0.5 else "clear sky"}],
                "wind": {"speed": wind},
                "pop": pop,
            }
            for i in range(8)
        ]
    }


def test_different_crops_and_disease_specific_thresholds(monkeypatch):
    monkeypatch.setenv("WEATHER_API_KEY", "test-key")
    wclient = WeatherClient(cache_ttl_seconds=0)
    service = DiseaseRiskService(weather=wclient)

    # Cool & wet weather (18°C, 90% RH, 80% rain):
    # Potato Late Blight -> HIGH, while Potato Early Blight -> LOW (needs 24-30°C)
    with patch("services.weather_client.requests.get") as mock_get:
        mock_get.return_value = _FakeResponse(200, _make_forecast_payload(temp=18.0, humidity=90.0, pop=0.8))

        late_res, err1, s1 = service.assess_risk(crop="Potato", disease="Late Blight", city="Indore")
        assert err1 is None and s1 == 200
        assert late_res["risk_level"] == "HIGH"
        assert "probability" not in str(late_res.get("risk_level", "")).lower()
        assert late_res["source_references"]
        assert late_res["preventive_guidance"]
        assert "not a confirmed diagnosis" in late_res["disclaimer"].lower()

        early_res, err2, s2 = service.assess_risk(crop="Potato", disease="Early Blight", city="Indore")
        assert err2 is None and s2 == 200
        assert early_res["risk_level"] == "LOW"

    # Hot & dry weather (33°C, 45% RH, 10% rain):
    # Cotton CLCuV -> HIGH, while Cotton Bacterial Blight -> LOW
    with patch("services.weather_client.requests.get") as mock_get:
        mock_get.return_value = _FakeResponse(200, _make_forecast_payload(temp=33.0, humidity=45.0, pop=0.1, wind=2.0))

        clcuv_res, err3, _ = service.assess_risk(crop="Cotton", disease="Cotton Leaf Curl Virus (CLCuV)", city="Indore")
        assert err3 is None
        assert clcuv_res["risk_level"] == "HIGH"

        bb_res, err4, _ = service.assess_risk(crop="Cotton", disease="Bacterial Blight", city="Indore")
        assert err4 is None
        assert bb_res["risk_level"] == "LOW"

    # Wheat Yellow Rust (14°C, 80% RH) vs Rice Blast (24°C, 88% RH, 60% rain)
    res_wheat, err_w, _ = service.assess_risk(
        crop="Wheat",
        disease="Wheat Stripe Rust (Yellow Rust)",
        weather_override={"temp_c": 14.0, "humidity_pct": 80.0, "rain_prob_pct": 30.0},
    )
    assert err_w is None and res_wheat["risk_level"] == "HIGH"

    res_rice, err_r, _ = service.assess_risk(
        crop="Rice",
        disease="Rice Blast",
        weather_override={"temp_c": 24.0, "humidity_pct": 88.0, "rain_prob_pct": 60.0},
    )
    assert err_r is None and res_rice["risk_level"] == "HIGH"


def test_missing_weather_data_returns_insufficient_data():
    service = DiseaseRiskService()
    res, err, status = service.assess_risk(
        crop="Tomato",
        disease="Early Blight",
        weather_override={"temp_c": 26.0},  # humidity_pct missing
    )
    assert err is None and status == 200
    assert res["risk_level"] == "INSUFFICIENT_DATA"


def test_unsupported_disease_returns_insufficient_data():
    service = DiseaseRiskService()
    res, err, status = service.assess_risk(
        crop="Potato",
        disease="NonExistent Imaginary Disease",
        weather_override={"temp_c": 20.0, "humidity_pct": 80.0, "rain_prob_pct": 50.0},
    )
    assert err is None and status == 200
    assert res["risk_level"] == "INSUFFICIENT_DATA"


def test_weather_api_failure_handled_safely(monkeypatch):
    monkeypatch.setenv("WEATHER_API_KEY", "test-key")
    wclient = WeatherClient(cache_ttl_seconds=0)
    service = DiseaseRiskService(weather=wclient)

    with patch("services.weather_client.requests.get", side_effect=RuntimeError("connection error")):
        res, err, status = service.assess_risk(crop="Corn", disease="Northern Leaf Blight", city="Indore")
        assert err is None and status == 200
        assert res["risk_level"] == "INSUFFICIENT_DATA"
        assert "unavailable" in res["reasons"][0].lower()


def test_invalid_inputs_rejected():
    service = DiseaseRiskService()

    # Unsupported crop
    res1, err1, s1 = service.assess_risk(crop="Mango", disease="Anthracnose", city="Indore")
    assert res1 is None and s1 == 400
    assert "unsupported" in err1["error"].lower()

    # Missing city when no weather_override
    res2, err2, s2 = service.assess_risk(crop="Potato", disease="Late Blight", city="")
    assert res2 is None and s2 == 400
    assert "city" in err2["error"].lower()


def test_recent_scan_history_elevates_low_to_moderate():
    farmer_id = ObjectId()

    class _FakeScans:
        def find(self, query):
            return [
                {
                    "user_id": farmer_id,
                    "crop": "Tomato",
                    "disease": "Early Blight",
                    "timestamp": datetime.now(timezone.utc),
                }
            ]

    class _FakeCrops:
        def find_one(self, query):
            return {"name": "Tomato", "verified": True}

    fake_db = {"scans": _FakeScans(), "crops": _FakeCrops()}
    service = DiseaseRiskService(db=fake_db)

    # Weather alone is LOW (18°C, 50% RH), but recent matching scan elevates to MODERATE
    res, err, status = service.assess_risk(
        crop="Tomato",
        disease="Early Blight",
        user_id=str(farmer_id),
        weather_override={"temp_c": 18.0, "humidity_pct": 50.0, "rain_prob_pct": 10.0},
    )
    assert err is None and status == 200
    assert res["risk_level"] == "MODERATE"
    assert res["recent_matching_scans_count"] == 1
    assert res["crop_database_verified"] is True
    assert res["risk_level"] in VALID_RISK_LEVELS
    assert len(DISEASE_RULES) >= 16
