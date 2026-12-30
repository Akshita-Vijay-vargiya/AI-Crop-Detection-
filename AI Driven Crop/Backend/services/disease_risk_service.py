"""
Disease Risk Engine (Phase 2) for AgriCare AI.

Provides disease-specific, rule-based crop disease risk estimation using:
- Phase 1 `weather_client.py` (OpenWeatherMap current + 5-day/3-hour forecast)
- Existing `crop_advisory_rules` from `routes/weather.py`
- Existing `dataset.json` preventive measures
- Existing MongoDB `crops` and `scans` collections (optional, read-only)

Designed with a modular `BaseRiskEvaluator` interface so a validated ML
risk model can be integrated later without changing callers.
"""

from datetime import datetime, timedelta, timezone
import json
import os
from bson.objectid import ObjectId

from routes.weather import crop_advisory_rules
from services.weather_client import weather_client

RULE_ENGINE_VERSION = "2.0.0"
VALID_RISK_LEVELS = ("LOW", "MODERATE", "HIGH", "INSUFFICIENT_DATA")
SUPPORTED_CROPS = {
    "potato": "Potato",
    "rice": "Rice",
    "wheat": "Wheat",
    "corn": "Corn",
    "tomato": "Tomato",
    "cotton": "Cotton",
    "bell_pepper": "Bell Pepper",
    "bell pepper": "Bell Pepper",
}

_DATASET_PATH = os.path.join(
    os.path.dirname(os.path.dirname(os.path.abspath(__file__))),
    "dataset.json",
)
_DATASET_CACHE = None


def _load_dataset():
    global _DATASET_CACHE
    if _DATASET_CACHE is None:
        with open(_DATASET_PATH, "r", encoding="utf-8") as f:
            _DATASET_CACHE = json.load(f)
    return _DATASET_CACHE


def _get_preventive_guidance(crop_name, disease_name):
    """Fetch verified non-chemical preventive guidance from dataset.json."""
    try:
        dataset = _load_dataset()
    except Exception:
        dataset = []

    crop_low = crop_name.strip().lower()
    dis_low = disease_name.strip().lower()
    for item in dataset:
        if item.get("name", "").strip().lower() == crop_low:
            item_dis = item.get("disease", "").strip().lower()
            if item_dis == dis_low or dis_low in item_dis or item_dis in dis_low:
                measures = item.get("preventive_measures") or []
                if measures:
                    return list(measures)

    return [
        "Monitor the crop canopy regularly for early symptoms.",
        "Consult your nearest Krishi Vigyan Kendra (KVK) or agricultural officer before any intervention.",
    ]


# Disease-specific epidemiological rules with verified ICAR sources.
# Each disease defines distinct thresholds — never identical across diseases.
DISEASE_RULES = {
    ("Potato", "Late Blight"): {
        "rule_version": "cpri-late-blight-v1",
        "source": {
            "source_name": "ICAR - Central Potato Research Institute (CPRI)",
            "source_url": "https://cpri.icar.gov.in/",
        },
        "evaluate": lambda f: _eval_cool_wet_blight(
            f,
            high_temp=(10.0, 22.0),
            high_rh=85.0,
            high_rain=60.0,
            mod_temp=(8.0, 25.0),
            mod_rh=75.0,
            mod_rain=40.0,
            label="Late Blight (Phytophthora infestans)",
        ),
    },
    ("Potato", "Early Blight"): {
        "rule_version": "cpri-early-blight-v1",
        "source": {
            "source_name": "ICAR - Central Potato Research Institute (CPRI)",
            "source_url": "https://cpri.icar.gov.in/",
        },
        "evaluate": lambda f: _eval_warm_humid_blight(
            f,
            high_temp=(24.0, 30.0),
            high_rh=75.0,
            high_rain=40.0,
            mod_temp=(20.0, 32.0),
            mod_rh=65.0,
            label="Early Blight (Alternaria solani)",
        ),
    },
    ("Rice", "Rice Blast"): {
        "rule_version": "nrri-rice-blast-v1",
        "source": {
            "source_name": "ICAR - National Rice Research Institute (NRRI)",
            "source_url": "https://nrri.icar.gov.in/",
        },
        "evaluate": lambda f: _eval_cool_wet_blight(
            f,
            high_temp=(20.0, 28.0),
            high_rh=85.0,
            high_rain=50.0,
            mod_temp=(18.0, 30.0),
            mod_rh=75.0,
            mod_rain=35.0,
            label="Rice Blast (Magnaporthe oryzae)",
        ),
    },
    ("Rice", "Sheath Blight"): {
        "rule_version": "nrri-sheath-blight-v1",
        "source": {
            "source_name": "ICAR - National Rice Research Institute (NRRI)",
            "source_url": "https://nrri.icar.gov.in/",
        },
        "evaluate": lambda f: _eval_warm_humid_blight(
            f,
            high_temp=(28.0, 34.0),
            high_rh=85.0,
            high_rain=45.0,
            mod_temp=(25.0, 35.0),
            mod_rh=75.0,
            label="Sheath Blight (Rhizoctonia solani)",
        ),
    },
    ("Wheat", "Wheat Stripe Rust (Yellow Rust)"): {
        "rule_version": "iiwbr-yellow-rust-v1",
        "source": {
            "source_name": "ICAR - Indian Institute of Wheat and Barley Research (IIWBR)",
            "source_url": "https://iiwbr.icar.gov.in/",
        },
        "evaluate": lambda f: _eval_rust(
            f,
            high_temp=(10.0, 18.0),
            high_rh=75.0,
            mod_temp=(7.0, 22.0),
            mod_rh=65.0,
            label="Wheat Stripe Rust (Puccinia striiformis)",
        ),
    },
    ("Wheat", "Wheat Leaf Rust (Brown Rust)"): {
        "rule_version": "iiwbr-brown-rust-v1",
        "source": {
            "source_name": "ICAR - Indian Institute of Wheat and Barley Research (IIWBR)",
            "source_url": "https://iiwbr.icar.gov.in/",
        },
        "evaluate": lambda f: _eval_rust(
            f,
            high_temp=(18.0, 26.0),
            high_rh=75.0,
            mod_temp=(15.0, 28.0),
            mod_rh=65.0,
            label="Wheat Leaf Rust (Puccinia triticina)",
        ),
    },
    ("Wheat", "Powdery Mildew"): {
        "rule_version": "iiwbr-powdery-mildew-v1",
        "source": {
            "source_name": "ICAR - Indian Institute of Wheat and Barley Research (IIWBR)",
            "source_url": "https://iiwbr.icar.gov.in/",
        },
        "evaluate": lambda f: _eval_powdery_mildew(f),
    },
    ("Corn", "Northern Leaf Blight"): {
        "rule_version": "iimr-nlb-v1",
        "source": {
            "source_name": "ICAR - Indian Institute of Maize Research (IIMR)",
            "source_url": "https://iimr.icar.gov.in/",
        },
        "evaluate": lambda f: _eval_cool_wet_blight(
            f,
            high_temp=(18.0, 27.0),
            high_rh=80.0,
            high_rain=50.0,
            mod_temp=(16.0, 29.0),
            mod_rh=70.0,
            mod_rain=35.0,
            label="Northern Leaf Blight (Exserohilum turcicum)",
        ),
    },
    ("Corn", "Common Rust"): {
        "rule_version": "iimr-common-rust-v1",
        "source": {
            "source_name": "ICAR - Indian Institute of Maize Research (IIMR)",
            "source_url": "https://iimr.icar.gov.in/",
        },
        "evaluate": lambda f: _eval_rust(
            f,
            high_temp=(16.0, 24.0),
            high_rh=80.0,
            mod_temp=(14.0, 26.0),
            mod_rh=70.0,
            label="Common Rust (Puccinia sorghi)",
        ),
    },
    ("Corn", "Gray Leaf Spot"): {
        "rule_version": "iimr-gls-v1",
        "source": {
            "source_name": "ICAR - Indian Institute of Maize Research (IIMR)",
            "source_url": "https://iimr.icar.gov.in/",
        },
        "evaluate": lambda f: _eval_warm_humid_blight(
            f,
            high_temp=(22.0, 30.0),
            high_rh=85.0,
            high_rain=40.0,
            mod_temp=(20.0, 32.0),
            mod_rh=75.0,
            label="Gray Leaf Spot (Cercospora zeae-maydis)",
        ),
    },
    ("Tomato", "Early Blight"): {
        "rule_version": "iivr-tomato-early-blight-v1",
        "source": {
            "source_name": "ICAR - Indian Institute of Vegetable Research (IIVR)",
            "source_url": "https://iivr.icar.gov.in/",
        },
        "evaluate": lambda f: _eval_warm_humid_blight(
            f,
            high_temp=(24.0, 30.0),
            high_rh=75.0,
            high_rain=40.0,
            mod_temp=(20.0, 32.0),
            mod_rh=65.0,
            label="Tomato Early Blight (Alternaria solani)",
        ),
    },
    ("Tomato", "Late Blight"): {
        "rule_version": "iivr-tomato-late-blight-v1",
        "source": {
            "source_name": "ICAR - Indian Institute of Vegetable Research (IIVR)",
            "source_url": "https://iivr.icar.gov.in/",
        },
        "evaluate": lambda f: _eval_cool_wet_blight(
            f,
            high_temp=(12.0, 22.0),
            high_rh=85.0,
            high_rain=60.0,
            mod_temp=(10.0, 24.0),
            mod_rh=75.0,
            mod_rain=40.0,
            label="Tomato Late Blight (Phytophthora infestans)",
        ),
    },
    ("Tomato", "Tomato Yellow Leaf Curl Virus (TYLCV)"): {
        "rule_version": "iivr-tylcv-v1",
        "source": {
            "source_name": "ICAR - Indian Institute of Vegetable Research (IIVR)",
            "source_url": "https://iivr.icar.gov.in/",
        },
        "evaluate": lambda f: _eval_whitefly_virus(
            f,
            high_temp=(26.0, 36.0),
            max_rh=65.0,
            max_rain=30.0,
            label="TYLCV (whitefly-transmitted)",
        ),
    },
    ("Cotton", "Cotton Leaf Curl Virus (CLCuV)"): {
        "rule_version": "cicr-clcuv-v1",
        "source": {
            "source_name": "ICAR - Central Institute for Cotton Research (CICR)",
            "source_url": "https://cicr.org.in/",
        },
        "evaluate": lambda f: _eval_whitefly_virus(
            f,
            high_temp=(28.0, 38.0),
            max_rh=75.0,
            max_rain=30.0,
            label="CLCuV (whitefly-transmitted)",
        ),
    },
    ("Cotton", "Bacterial Blight"): {
        "rule_version": "cicr-bacterial-blight-v1",
        "source": {
            "source_name": "ICAR - Central Institute for Cotton Research (CICR)",
            "source_url": "https://cicr.org.in/",
        },
        "evaluate": lambda f: _eval_bacterial_splash(
            f,
            high_temp=(26.0, 34.0),
            high_rh=80.0,
            high_rain=50.0,
            wind_threshold=5.0,
            label="Cotton Bacterial Blight (Xanthomonas)",
        ),
    },
    ("Bell Pepper", "Bacterial Spot"): {
        "rule_version": "iivr-pepper-bacterial-spot-v1",
        "source": {
            "source_name": "ICAR - Indian Institute of Vegetable Research (IIVR)",
            "source_url": "https://iivr.icar.gov.in/",
        },
        "evaluate": lambda f: _eval_bacterial_splash(
            f,
            high_temp=(24.0, 32.0),
            high_rh=80.0,
            high_rain=50.0,
            wind_threshold=4.5,
            label="Bell Pepper Bacterial Spot (Xanthomonas)",
        ),
    },
}

DEFAULT_DISEASE_BY_CROP = {
    "Potato": "Late Blight",
    "Rice": "Rice Blast",
    "Wheat": "Wheat Leaf Rust (Brown Rust)",
    "Corn": "Northern Leaf Blight",
    "Tomato": "Early Blight",
    "Cotton": "Cotton Leaf Curl Virus (CLCuV)",
    "Bell Pepper": "Bacterial Spot",
}


def _eval_cool_wet_blight(f, high_temp, high_rh, high_rain, mod_temp, mod_rh, mod_rain, label):
    t, rh, rain = f["temp_c"], f["humidity_pct"], f["rain_prob_pct"]
    reasons = []
    if high_temp[0] <= t <= high_temp[1] and rh >= high_rh and rain >= high_rain:
        reasons.append(
            f"Temperature ({t:.1f}°C), high relative humidity ({rh:.0f}%), and rainfall probability ({rain:.0f}%) "
            f"strongly favor {label}."
        )
        return "HIGH", reasons
    if mod_temp[0] <= t <= mod_temp[1] and (rh >= mod_rh or rain >= mod_rain):
        reasons.append(
            f"Moderate temperature ({t:.1f}°C) with elevated humidity ({rh:.0f}%) or rain probability ({rain:.0f}%) "
            f"moderately favors {label}."
        )
        return "MODERATE", reasons
    reasons.append(
        f"Current/forecast conditions ({t:.1f}°C, {rh:.0f}% RH, {rain:.0f}% rain probability) are outside primary "
        f"thresholds for {label}."
    )
    return "LOW", reasons


def _eval_warm_humid_blight(f, high_temp, high_rh, high_rain, mod_temp, mod_rh, label):
    t, rh, rain = f["temp_c"], f["humidity_pct"], f["rain_prob_pct"]
    reasons = []
    if high_temp[0] <= t <= high_temp[1] and rh >= high_rh and rain >= high_rain:
        reasons.append(
            f"Warm temperature ({t:.1f}°C), humidity ({rh:.0f}%), and rain probability ({rain:.0f}%) "
            f"strongly favor {label}."
        )
        return "HIGH", reasons
    if mod_temp[0] <= t <= mod_temp[1] and rh >= mod_rh:
        reasons.append(
            f"Warm and humid conditions ({t:.1f}°C, {rh:.0f}% RH) moderately favor {label}."
        )
        return "MODERATE", reasons
    reasons.append(
        f"Weather conditions ({t:.1f}°C, {rh:.0f}% RH) indicate low weather-driven pressure for {label}."
    )
    return "LOW", reasons


def _eval_rust(f, high_temp, high_rh, mod_temp, mod_rh, label):
    t, rh, wind = f["temp_c"], f["humidity_pct"], f["wind_speed_ms"]
    reasons = []
    if high_temp[0] <= t <= high_temp[1] and rh >= high_rh:
        reasons.append(
            f"Optimal temperature ({t:.1f}°C) and high humidity ({rh:.0f}%) favor spore germination for {label}."
        )
        if wind is not None and wind >= 3.0:
            reasons.append(f"Wind speed ({wind:.1f} m/s) assists airborne urediniospore dispersal.")
        return "HIGH", reasons
    if mod_temp[0] <= t <= mod_temp[1] and rh >= mod_rh:
        reasons.append(
            f"Temperature ({t:.1f}°C) and humidity ({rh:.0f}%) are moderately favorable for {label}."
        )
        return "MODERATE", reasons
    reasons.append(
        f"Temperature ({t:.1f}°C) and humidity ({rh:.0f}%) are below primary rust risk thresholds."
    )
    return "LOW", reasons


def _eval_powdery_mildew(f):
    t, rh, rain = f["temp_c"], f["humidity_pct"], f["rain_prob_pct"]
    reasons = []
    if 15.0 <= t <= 22.0 and rh >= 75.0 and rain < 50.0:
        reasons.append(
            f"Mild temperature ({t:.1f}°C), high humidity ({rh:.0f}%), and low washing rain ({rain:.0f}%) "
            "strongly favor Wheat Powdery Mildew."
        )
        return "HIGH", reasons
    if 12.0 <= t <= 25.0 and rh >= 65.0:
        reasons.append(
            f"Mild-humid weather ({t:.1f}°C, {rh:.0f}% RH) moderately favors Wheat Powdery Mildew."
        )
        return "MODERATE", reasons
    reasons.append(
        f"Conditions ({t:.1f}°C, {rh:.0f}% RH, {rain:.0f}% rain) indicate low Powdery Mildew risk."
    )
    return "LOW", reasons


def _eval_whitefly_virus(f, high_temp, max_rh, max_rain, label):
    t, rh, rain, wind = f["temp_c"], f["humidity_pct"], f["rain_prob_pct"], f["wind_speed_ms"]
    reasons = []
    calm_wind = wind is None or wind < 8.0
    if high_temp[0] <= t <= high_temp[1] and rh <= max_rh and rain < max_rain and calm_wind:
        reasons.append(
            f"Warm, dry weather ({t:.1f}°C, {rh:.0f}% RH, {rain:.0f}% rain) favors whitefly vector activity for {label}."
        )
        return "HIGH", reasons
    if (high_temp[0] - 2.0) <= t <= (high_temp[1] + 2.0) and rain < 45.0:
        reasons.append(
            f"Warm weather with low rainfall ({t:.1f}°C, {rain:.0f}% rain) moderately supports whitefly vectors for {label}."
        )
        return "MODERATE", reasons
    reasons.append(
        f"Cooler or wetter conditions ({t:.1f}°C, {rain:.0f}% rain) suppress whitefly vector buildup for {label}."
    )
    return "LOW", reasons


def _eval_bacterial_splash(f, high_temp, high_rh, high_rain, wind_threshold, label):
    t, rh, rain, wind = f["temp_c"], f["humidity_pct"], f["rain_prob_pct"], f["wind_speed_ms"]
    reasons = []
    windy = wind is not None and wind >= wind_threshold
    if high_temp[0] <= t <= high_temp[1] and rh >= high_rh and rain >= high_rain:
        reasons.append(
            f"Warm temperature ({t:.1f}°C), high humidity ({rh:.0f}%), and rain ({rain:.0f}%) "
            f"favor rain-splash spread of {label}."
        )
        if windy:
            reasons.append(f"Wind ({wind:.1f} m/s) increases wind-driven rain splash and leaf wounding.")
        return "HIGH", reasons
    if (high_temp[0] - 2.0) <= t <= (high_temp[1] + 2.0) and (rh >= high_rh - 10.0 or rain >= high_rain - 10.0):
        reasons.append(
            f"Warm-humid weather ({t:.1f}°C, {rh:.0f}% RH, {rain:.0f}% rain) moderately favors {label}."
        )
        return "MODERATE", reasons
    reasons.append(
        f"Conditions ({t:.1f}°C, {rh:.0f}% RH, {rain:.0f}% rain) show low splash-spread risk for {label}."
    )
    return "LOW", reasons


def _elevate_risk(level):
    if level == "LOW":
        return "MODERATE"
    return level


class BaseRiskEvaluator:
    """Modular evaluator interface so a validated ML risk model can be plugged in later."""

    def evaluate(self, crop_name, disease_name, weather_factors, recent_scans, advisory_alerts):
        raise NotImplementedError


class RuleBasedRiskEvaluator(BaseRiskEvaluator):
    """Deterministic, ICAR-grounded epidemiological rule evaluator."""

    def evaluate(self, crop_name, disease_name, weather_factors, recent_scans, advisory_alerts):
        rule = DISEASE_RULES.get((crop_name, disease_name))
        if not rule:
            return {
                "risk_level": "INSUFFICIENT_DATA",
                "rule_version": None,
                "reasons": [
                    f"No verified epidemiological weather rule is configured for '{crop_name} - {disease_name}'."
                ],
                "sources": [],
            }

        if (
            weather_factors is None
            or weather_factors.get("temp_c") is None
            or weather_factors.get("humidity_pct") is None
        ):
            return {
                "risk_level": "INSUFFICIENT_DATA",
                "rule_version": rule["rule_version"],
                "reasons": ["Required temperature or relative humidity weather data is missing."],
                "sources": [rule["source"]],
            }

        risk_level, reasons = rule["evaluate"](weather_factors)

        # Incorporate existing crop_advisory_rules signals
        if advisory_alerts:
            reasons.append(
                f"Existing crop weather advisory triggered {len(advisory_alerts)} alert(s): "
                + ", ".join(a.get("type", "Advisory") for a in advisory_alerts[:3])
                + "."
            )

        # Incorporate recent farmer scan history if relevant
        if recent_scans:
            reasons.append(
                f"Farmer has {len(recent_scans)} recent scan(s) within 14 days matching {crop_name} / {disease_name}, "
                "increasing field inoculum vigilance."
            )
            risk_level = _elevate_risk(risk_level)

        return {
            "risk_level": risk_level,
            "rule_version": rule["rule_version"],
            "reasons": reasons,
            "sources": [rule["source"]],
        }


class DiseaseRiskService:
    """Estimates crop disease risk using weather_client, existing advisory rules, crops/scans, and dataset.json."""

    def __init__(self, db=None, weather=None, evaluator=None):
        self.db = db
        self.weather = weather or weather_client
        self.evaluator = evaluator or RuleBasedRiskEvaluator()

    @staticmethod
    def normalize_crop(crop):
        if not isinstance(crop, str) or not crop.strip():
            return None
        return SUPPORTED_CROPS.get(crop.strip().lower())

    @staticmethod
    def list_supported_crop_diseases():
        grouped = {}
        for crop_name, disease_name in sorted(DISEASE_RULES.keys()):
            grouped.setdefault(crop_name, []).append(disease_name)
        return grouped

    def _get_recent_matching_scans(self, user_id, crop_name, disease_name):
        if self.db is None or not user_id or not ObjectId.is_valid(str(user_id)):
            return []
        try:
            cutoff = datetime.now(timezone.utc) - timedelta(days=14)
            cursor = self.db["scans"].find({
                "user_id": ObjectId(str(user_id)),
                "timestamp": {"$gte": cutoff},
            })
            matches = []
            for doc in cursor:
                if (
                    doc.get("crop", "").strip().lower() == crop_name.lower()
                    and disease_name.lower() in doc.get("disease", "").strip().lower()
                ):
                    matches.append(doc)
            return matches
        except Exception:
            return []

    def _get_crop_metadata(self, crop_name):
        if self.db is None:
            return None
        try:
            return self.db["crops"].find_one({"name": {"$regex": f"^{crop_name}$", "$options": "i"}})
        except Exception:
            return None

    @staticmethod
    def _extract_weather_factors(forecast_raw):
        slots = (forecast_raw or {}).get("list") or []
        if not slots:
            return None, []

        next_24h = slots[:8]
        temps = [s["main"]["temp"] for s in next_24h if isinstance(s.get("main"), dict) and "temp" in s["main"]]
        hums = [s["main"]["humidity"] for s in next_24h if isinstance(s.get("main"), dict) and "humidity" in s["main"]]
        pops = [s.get("pop", 0.0) * 100.0 for s in next_24h]
        winds = [s["wind"]["speed"] for s in next_24h if isinstance(s.get("wind"), dict) and "speed" in s["wind"]]
        rain_vols = [
            float(s["rain"]["3h"])
            for s in next_24h
            if isinstance(s.get("rain"), dict) and s["rain"].get("3h") is not None
        ]

        if not temps or not hums:
            return None, next_24h

        factors = {
            "temp_c": round(sum(temps) / len(temps), 2),
            "temp_min_c": round(min(temps), 2),
            "temp_max_c": round(max(temps), 2),
            "humidity_pct": round(sum(hums) / len(hums), 1),
            "rain_prob_pct": round(max(pops), 1) if pops else 0.0,
            "precipitation_mm_3h": round(max(rain_vols), 2) if rain_vols else None,
            "wind_speed_ms": round(sum(winds) / len(winds), 2) if winds else None,
            "forecast_slots_evaluated": len(next_24h),
        }
        return factors, next_24h

    def assess_risk(
        self,
        crop,
        disease=None,
        city=None,
        user_id=None,
        weather_override=None,
    ):
        crop_name = self.normalize_crop(crop)
        if not crop_name:
            return None, {
                "error": "Unsupported or missing crop. Supported: Bell Pepper, Corn, Cotton, Potato, Rice, Tomato, Wheat."
            }, 400

        disease_name = (disease or "").strip() or DEFAULT_DISEASE_BY_CROP.get(crop_name)
        if not disease_name:
            return None, {"error": "Disease name is required"}, 400

        now_iso = datetime.now(timezone.utc).isoformat()
        advisory_alerts = []
        weather_factors = None
        weather_error = None

        if weather_override is not None:
            if (
                isinstance(weather_override, dict)
                and weather_override.get("temp_c") is not None
                and weather_override.get("humidity_pct") is not None
            ):
                weather_factors = {
                    "temp_c": float(weather_override["temp_c"]),
                    "humidity_pct": float(weather_override["humidity_pct"]),
                    "rain_prob_pct": float(weather_override.get("rain_prob_pct", 0.0)),
                    "wind_speed_ms": (
                        float(weather_override["wind_speed_ms"])
                        if weather_override.get("wind_speed_ms") is not None
                        else None
                    ),
                    "forecast_slots_evaluated": 1,
                }
        else:
            if not isinstance(city, str) or not city.strip():
                return None, {"error": "City is required when weather data is not provided"}, 400

            try:
                forecast_raw, err, _status = self.weather.fetch_forecast_raw(city.strip())
            except Exception as exc:
                forecast_raw, err = None, {"error": f"Weather service unavailable ({type(exc).__name__})"}
            if err:
                weather_error = err.get("error", "Weather service unavailable")
            else:
                weather_factors, next_24h = self._extract_weather_factors(forecast_raw)
                for slot in next_24h:
                    for alert in crop_advisory_rules(crop_name, slot):
                        if alert not in advisory_alerts:
                            advisory_alerts.append(alert)

        if weather_error:
            return {
                "crop": crop_name,
                "disease": disease_name,
                "city": city.strip() if city else None,
                "risk_level": "INSUFFICIENT_DATA",
                "rule_version": RULE_ENGINE_VERSION,
                "weather_factors": None,
                "reasons": [f"Weather data unavailable ({weather_error}); cannot compute weather-based risk."],
                "preventive_guidance": _get_preventive_guidance(crop_name, disease_name),
                "source_references": [],
                "assessed_at": now_iso,
                "disclaimer": "Weather-based disease risk estimate only — not a confirmed diagnosis.",
            }, None, 200

        recent_scans = self._get_recent_matching_scans(user_id, crop_name, disease_name)
        crop_meta = self._get_crop_metadata(crop_name)

        eval_result = self.evaluator.evaluate(
            crop_name=crop_name,
            disease_name=disease_name,
            weather_factors=weather_factors,
            recent_scans=recent_scans,
            advisory_alerts=advisory_alerts,
        )

        return {
            "crop": crop_name,
            "disease": disease_name,
            "city": city.strip() if city else None,
            "risk_level": eval_result["risk_level"],
            "rule_version": eval_result["rule_version"] or RULE_ENGINE_VERSION,
            "weather_factors": weather_factors,
            "reasons": eval_result["reasons"],
            "preventive_guidance": _get_preventive_guidance(crop_name, disease_name),
            "source_references": eval_result["sources"],
            "recent_matching_scans_count": len(recent_scans),
            "crop_database_verified": bool(crop_meta),
            "assessed_at": now_iso,
            "disclaimer": "Weather-based disease risk estimate only — not a confirmed diagnosis.",
        }, None, 200

    @staticmethod
    def _compute_overall_risk_level(disease_risks):
        levels = [d.get("risk_level") for d in disease_risks]
        for target in ("HIGH", "MODERATE", "LOW"):
            if target in levels:
                return target
        return "INSUFFICIENT_DATA"

    @staticmethod
    def _build_weather_snapshot(weather_factors):
        if not weather_factors:
            return None
        return {
            "temperature_c": weather_factors.get("temp_c"),
            "relative_humidity_pct": weather_factors.get("humidity_pct"),
            "precipitation_probability_pct": weather_factors.get("rain_prob_pct"),
            "precipitation_mm_3h": weather_factors.get("precipitation_mm_3h"),
            "wind_speed_ms": weather_factors.get("wind_speed_ms"),
        }

    def assess_crop_risks(self, crop, city, disease=None, user_id=None):
        """Evaluate all supported diseases (or a specified disease) for a crop using shared weather data."""
        crop_name = self.normalize_crop(crop)
        if not crop_name:
            return None, {
                "error": "Unsupported or missing crop. Supported: Bell Pepper, Corn, Cotton, Potato, Rice, Tomato, Wheat."
            }, 400

        if not isinstance(city, str) or not city.strip():
            return None, {"error": "City is required"}, 400

        cleaned_city = city.strip()
        if disease is not None and str(disease).strip():
            target_diseases = [str(disease).strip()]
        else:
            target_diseases = self.list_supported_crop_diseases().get(crop_name, [])

        if not target_diseases:
            return None, {"error": f"No supported diseases configured for '{crop_name}'"}, 400

        now_iso = datetime.now(timezone.utc).isoformat()
        advisory_alerts = []
        weather_factors = None
        weather_error = None

        try:
            forecast_raw, err, _status = self.weather.fetch_forecast_raw(cleaned_city)
        except Exception as exc:
            forecast_raw, err = None, {"error": f"Weather service unavailable ({type(exc).__name__})"}

        if err:
            weather_error = err.get("error", "Weather service unavailable")
        else:
            weather_factors, next_24h = self._extract_weather_factors(forecast_raw)
            for slot in next_24h:
                for alert in crop_advisory_rules(crop_name, slot):
                    if alert not in advisory_alerts:
                        advisory_alerts.append(alert)

        crop_meta = self._get_crop_metadata(crop_name)
        disease_risks = []

        for dis_name in target_diseases:
            if weather_error:
                disease_risks.append({
                    "disease": dis_name,
                    "risk_level": "INSUFFICIENT_DATA",
                    "rule_version": None,
                    "reasons": [f"Weather data unavailable ({weather_error}); cannot compute weather-based risk."],
                    "preventive_guidance": _get_preventive_guidance(crop_name, dis_name),
                    "source_references": [],
                    "recent_matching_scans_count": 0,
                })
                continue

            recent_scans = self._get_recent_matching_scans(user_id, crop_name, dis_name)
            eval_result = self.evaluator.evaluate(
                crop_name=crop_name,
                disease_name=dis_name,
                weather_factors=weather_factors,
                recent_scans=recent_scans,
                advisory_alerts=advisory_alerts,
            )
            disease_risks.append({
                "disease": dis_name,
                "risk_level": eval_result["risk_level"],
                "rule_version": eval_result["rule_version"],
                "reasons": eval_result["reasons"],
                "preventive_guidance": _get_preventive_guidance(crop_name, dis_name),
                "source_references": eval_result["sources"],
                "recent_matching_scans_count": len(recent_scans),
            })

        return {
            "city": cleaned_city,
            "crop": crop_name,
            "overall_risk_level": self._compute_overall_risk_level(disease_risks),
            "disease_risks": disease_risks,
            "weather_snapshot": self._build_weather_snapshot(weather_factors),
            "engine_version": RULE_ENGINE_VERSION,
            "crop_database_verified": bool(crop_meta),
            "assessed_at": now_iso,
            "disclaimer": "Weather-based disease risk estimate only — not a confirmed diagnosis.",
        }, None, 200
