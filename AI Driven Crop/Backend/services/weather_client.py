import logging
import os
import time
from datetime import datetime
from threading import Lock
import requests
from dotenv import load_dotenv

load_dotenv()

logger = logging.getLogger(__name__)

OWM_BASE_URL = "https://api.openweathermap.org/data/2.5"
DEFAULT_CACHE_TTL_SECONDS = 600  # 10 minutes
DEFAULT_TIMEOUT_SECONDS = 5


class WeatherClient:
    """Reusable OpenWeatherMap client with normalization, error handling, and 10-minute TTL cache."""

    def __init__(self, cache_ttl_seconds=DEFAULT_CACHE_TTL_SECONDS, timeout_seconds=DEFAULT_TIMEOUT_SECONDS):
        self.cache_ttl_seconds = cache_ttl_seconds
        self.timeout_seconds = timeout_seconds
        self._cache = {}
        self._lock = Lock()

    @staticmethod
    def _get_api_key():
        return os.getenv("WEATHER_API_KEY", "").strip()

    @staticmethod
    def _cache_key(kind, city):
        return (kind, (city or "").strip().lower())

    def clear_cache(self):
        with self._lock:
            self._cache.clear()

    def _get_cached(self, key):
        now = time.monotonic()
        with self._lock:
            entry = self._cache.get(key)
            if not entry:
                return None
            expires_at, payload = entry
            if now >= expires_at:
                del self._cache[key]
                return None
            return payload

    def _set_cached(self, key, payload):
        expires_at = time.monotonic() + self.cache_ttl_seconds
        with self._lock:
            self._cache[key] = (expires_at, payload)

    def _request_owm(self, endpoint, city):
        cleaned_city = (city or "").strip()
        if not cleaned_city:
            return None, {"error": "City is required"}, 400

        api_key = self._get_api_key()
        if not api_key:
            logger.error("WEATHER_API_KEY is not configured")
            return None, {"error": "Weather service API key is not configured"}, 503

        cache_key = self._cache_key(endpoint, cleaned_city)
        cached = self._get_cached(cache_key)
        if cached is not None:
            return cached, None, 200

        url = f"{OWM_BASE_URL}/{endpoint}"
        params = {"q": cleaned_city, "appid": api_key, "units": "metric"}
        try:
            response = requests.get(url, params=params, timeout=self.timeout_seconds)
        except requests.exceptions.Timeout:
            logger.warning("Weather API timeout for endpoint=%s city=%s", endpoint, cleaned_city)
            return None, {"error": "Weather service temporarily unavailable"}, 503
        except requests.exceptions.RequestException as exc:
            logger.warning("Weather API request failed (%s): %s", endpoint, type(exc).__name__)
            return None, {"error": "Weather service temporarily unavailable"}, 503

        if response.status_code == 200:
            try:
                data = response.json()
            except ValueError:
                return None, {"error": "Invalid response from weather service"}, 502
            self._set_cached(cache_key, data)
            return data, None, 200

        try:
            msg = response.json().get("message", "Weather API error")
        except Exception:
            msg = "Weather API error"

        status = response.status_code if response.status_code in (401, 404, 429) else 502
        logger.warning("Weather API returned %s for endpoint=%s: %s", response.status_code, endpoint, msg)
        if status == 404:
            return None, {"error": "City not found"}, 404
        return None, {"error": msg}, status

    def fetch_current_weather_raw(self, city):
        return self._request_owm("weather", city)

    def fetch_forecast_raw(self, city):
        return self._request_owm("forecast", city)

    @staticmethod
    def normalize_current_weather(city, data):
        temp = data["main"]["temp"]
        condition = data["weather"][0]["description"].title()
        humidity = data["main"]["humidity"]
        pressure = data["main"]["pressure"]
        wind_speed = data["wind"]["speed"]
        sunrise = datetime.fromtimestamp(data["sys"]["sunrise"]).strftime("%I:%M %p")
        sunset = datetime.fromtimestamp(data["sys"]["sunset"]).strftime("%I:%M %p")

        return {
            "city": city,
            "temperature": f"{temp} °C",
            "condition": condition,
            "humidity": f"{humidity}%",
            "pressure": f"{pressure} hPa",
            "wind_speed": f"{wind_speed} m/s",
            "sunrise": sunrise,
            "sunset": sunset,
        }

    @staticmethod
    def normalize_daily_forecast(data, max_days=7):
        daily = {}
        for item in data.get("list", []):
            date_key = datetime.fromtimestamp(item["dt"]).strftime("%Y-%m-%d")
            day_name = datetime.fromtimestamp(item["dt"]).strftime("%a")
            temp = item["main"]["temp"]
            condition = item["weather"][0]["description"].title()
            precipitation = item.get("pop", 0) * 100

            if date_key not in daily:
                daily[date_key] = {
                    "day": day_name,
                    "temps": [],
                    "conditions": [],
                    "precip": [],
                }
            daily[date_key]["temps"].append(temp)
            daily[date_key]["conditions"].append(condition)
            daily[date_key]["precip"].append(precipitation)

        forecast_list = []
        for values in daily.values():
            forecast_list.append({
                "day": values["day"],
                "high": round(max(values["temps"])),
                "low": round(min(values["temps"])),
                "condition": max(set(values["conditions"]), key=values["conditions"].count),
                "precipitation": round(sum(values["precip"]) / len(values["precip"])),
            })
        return forecast_list[:max_days]

    @staticmethod
    def normalize_hourly_forecast(data, slots=8):
        hourly_list = []
        for item in data.get("list", [])[:slots]:
            hour = datetime.fromtimestamp(item["dt"]).strftime("%H:%M")
            temp = item["main"]["temp"]
            hourly_list.append({"hour": hour, "temp": temp})
        return hourly_list

    def get_current_weather(self, city):
        data, err, status = self.fetch_current_weather_raw(city)
        if err:
            return None, err, status
        return self.normalize_current_weather(city, data), None, 200

    def get_daily_forecast(self, city, max_days=7):
        data, err, status = self.fetch_forecast_raw(city)
        if err:
            return None, err, status
        return self.normalize_daily_forecast(data, max_days=max_days), None, 200

    def get_hourly_forecast(self, city, slots=8):
        data, err, status = self.fetch_forecast_raw(city)
        if err:
            return None, err, status
        return self.normalize_hourly_forecast(data, slots=slots), None, 200


weather_client = WeatherClient()
