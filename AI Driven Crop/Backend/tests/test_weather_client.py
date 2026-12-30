from types import SimpleNamespace
from unittest.mock import patch
import requests
from flask import Flask

from routes.weather import weather_bp
from services.weather_client import WeatherClient, weather_client


def _build_weather_app():
    app = Flask(__name__)
    app.config["TESTING"] = True
    app.register_blueprint(weather_bp, url_prefix="/api/weather")
    return app


def _sample_current_payload():
    return {
        "main": {"temp": 26.5, "humidity": 78, "pressure": 1012},
        "weather": [{"description": "light rain"}],
        "wind": {"speed": 4.2},
        "sys": {"sunrise": 1734831000, "sunset": 1734870600},
    }


def _sample_forecast_payload():
    base_dt = 1734840000
    return {
        "list": [
            {
                "dt": base_dt + (i * 10800),
                "main": {"temp": 22.0 + i, "humidity": 82},
                "weather": [{"description": "scattered clouds" if i % 2 == 0 else "moderate rain"}],
                "wind": {"speed": 3.5},
                "pop": 0.80,
            }
            for i in range(10)
        ]
    }


class _FakeResponse:
    def __init__(self, status_code, payload):
        self.status_code = status_code
        self._payload = payload

    def json(self):
        return self._payload


def test_current_weather_and_cache_behaviour(monkeypatch):
    monkeypatch.setenv("WEATHER_API_KEY", "test-weather-key")
    weather_client.clear_cache()

    app = _build_weather_app()
    client = app.test_client()

    with patch("services.weather_client.requests.get") as mock_get:
        mock_get.return_value = _FakeResponse(200, _sample_current_payload())

        # First call -> hits OpenWeatherMap
        res1 = client.get("/api/weather/Indore")
        assert res1.status_code == 200
        data1 = res1.get_json()
        assert data1["city"] == "Indore"
        assert data1["temperature"] == "26.5 °C"
        assert data1["condition"] == "Light Rain"
        assert data1["humidity"] == "78%"
        assert data1["pressure"] == "1012 hPa"
        assert data1["wind_speed"] == "4.2 m/s"
        assert "sunrise" in data1 and "sunset" in data1
        assert mock_get.call_count == 1

        # Second call -> served from 10-minute TTL cache (no extra HTTP call)
        res2 = client.get("/api/weather/indore")
        assert res2.status_code == 200
        assert mock_get.call_count == 1


def test_cache_expiration(monkeypatch):
    monkeypatch.setenv("WEATHER_API_KEY", "test-weather-key")
    short_client = WeatherClient(cache_ttl_seconds=10)

    fake_now = [1000.0]
    monkeypatch.setattr("services.weather_client.time.monotonic", lambda: fake_now[0])

    with patch("services.weather_client.requests.get") as mock_get:
        mock_get.return_value = _FakeResponse(200, _sample_current_payload())

        _, err1, s1 = short_client.get_current_weather("Indore")
        assert err1 is None and s1 == 200
        assert mock_get.call_count == 1

        fake_now[0] = 1005.0  # within TTL
        _, err2, s2 = short_client.get_current_weather("Indore")
        assert err2 is None and s2 == 200
        assert mock_get.call_count == 1

        fake_now[0] = 1011.0  # expired TTL
        _, err3, s3 = short_client.get_current_weather("Indore")
        assert err3 is None and s3 == 200
        assert mock_get.call_count == 2


def test_forecast_hourly_and_crop_alerts(monkeypatch):
    monkeypatch.setenv("WEATHER_API_KEY", "test-weather-key")
    weather_client.clear_cache()

    app = _build_weather_app()
    client = app.test_client()

    with patch("services.weather_client.requests.get") as mock_get:
        mock_get.return_value = _FakeResponse(200, _sample_forecast_payload())

        # Forecast endpoint
        r_fc = client.get("/api/weather/forecast/Indore")
        assert r_fc.status_code == 200
        fc = r_fc.get_json()
        assert isinstance(fc, list) and len(fc) >= 1
        assert {"day", "high", "low", "condition", "precipitation"}.issubset(fc[0].keys())

        # Hourly endpoint (reuses forecast cache)
        r_hr = client.get("/api/weather/hourly/Indore")
        assert r_hr.status_code == 200
        hr = r_hr.get_json()
        assert isinstance(hr, list) and len(hr) == 8
        assert {"hour", "temp"}.issubset(hr[0].keys())

        # Crop alerts endpoint (reuses forecast cache)
        r_al = client.get("/api/weather/alerts/Indore/tomato")
        assert r_al.status_code == 200
        alerts = r_al.get_json()
        assert isinstance(alerts, list) and len(alerts) >= 1
        assert any(a["type"] == "Heavy Rain" for a in alerts)
        assert mock_get.call_count == 1


def test_invalid_city_and_api_failure_handling(monkeypatch):
    monkeypatch.setenv("WEATHER_API_KEY", "test-weather-key")
    weather_client.clear_cache()

    app = _build_weather_app()
    client = app.test_client()

    # Invalid city -> 404
    with patch("services.weather_client.requests.get") as mock_get:
        mock_get.return_value = _FakeResponse(404, {"message": "city not found"})
        res_404 = client.get("/api/weather/NoSuchCity123")
        assert res_404.status_code == 404
        assert res_404.get_json()["error"] == "City not found"

    # Timeout -> 503
    weather_client.clear_cache()
    with patch("services.weather_client.requests.get", side_effect=requests.exceptions.Timeout("timed out")):
        res_503 = client.get("/api/weather/Indore")
        assert res_503.status_code == 503
        assert "unavailable" in res_503.get_json()["error"].lower()

    # Invalid API key -> 401
    weather_client.clear_cache()
    with patch("services.weather_client.requests.get") as mock_get:
        mock_get.return_value = _FakeResponse(401, {"message": "Invalid API key"})
        res_401 = client.get("/api/weather/Indore")
        assert res_401.status_code == 401
