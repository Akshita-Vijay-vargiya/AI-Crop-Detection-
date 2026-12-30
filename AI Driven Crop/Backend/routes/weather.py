from flask import Blueprint, jsonify
from services.weather_client import weather_client

weather_bp = Blueprint("weather", __name__)


# -------------------------------
# Current Weather
# -------------------------------
@weather_bp.route("/<city>", methods=["GET"])
def get_weather(city):
    data, err, status = weather_client.get_current_weather(city)
    if err:
        return jsonify(err), status
    return jsonify(data), 200


# -------------------------------
# 7-Day Forecast
# -------------------------------
@weather_bp.route("/forecast/<city>", methods=["GET"])
def get_forecast(city):
    data, err, status = weather_client.get_daily_forecast(city, max_days=7)
    if err:
        return jsonify(err), status
    return jsonify(data), 200


# -------------------------------
# 24-Hour Hourly Forecast
# -------------------------------
@weather_bp.route("/hourly/<city>", methods=["GET"])
def get_hourly(city):
    data, err, status = weather_client.get_hourly_forecast(city, slots=8)
    if err:
        return jsonify(err), status
    return jsonify(data), 200


# -------------------------------
# Crop Advisory Rules
# -------------------------------
def crop_advisory_rules(crop, weather):
    alerts = []
    temp = weather["main"]["temp"]
    humidity = weather["main"]["humidity"]
    precipitation = weather.get("pop", 0) * 100
    wind = weather["wind"]["speed"]

    # Tomato
    if crop.lower() == "tomato":
        if precipitation > 70:
            alerts.append({
                "type": "Heavy Rain",
                "severity": "warning",
                "message": "Risk of fungal blight due to waterlogging.",
                "recommendation": "Ensure drainage, avoid nitrogen fertilizer."
            })
        if humidity > 70:
            alerts.append({
                "type": "High Humidity",
                "severity": "advisory",
                "message": "Leaf Curl Virus risk.",
                "recommendation": "Monitor whiteflies, use neem spray."
            })
        if temp > 38:
            alerts.append({
                "type": "Heat Stress",
                "severity": "warning",
                "message": "Flowers may drop, reducing yield.",
                "recommendation": "Irrigate during cooler hours, provide shade nets."
            })
        if wind > 25:
            alerts.append({
                "type": "Wind Damage",
                "severity": "advisory",
                "message": "Plants may break, fruit bruising possible.",
                "recommendation": "Stake plants, use windbreaks."
            })

    # Potato
    if crop.lower() == "potato":
        if temp < 10:
            alerts.append({
                "type": "Cold Nights",
                "severity": "warning",
                "message": "Late Blight risk.",
                "recommendation": "Spray copper fungicide, avoid overhead irrigation."
            })
        if precipitation > 70:
            alerts.append({
                "type": "Heavy Rain",
                "severity": "warning",
                "message": "Tuber rot risk.",
                "recommendation": "Improve soil drainage."
            })
        if humidity > 80:
            alerts.append({
                "type": "Fungal Risk",
                "severity": "warning",
                "message": "High humidity favors late blight spread.",
                "recommendation": "Spray preventive fungicide, ensure crop spacing."
            })
        if temp > 30:
            alerts.append({
                "type": "Heat Stress",
                "severity": "advisory",
                "message": "Tuber formation affected.",
                "recommendation": "Irrigate frequently, mulch soil."
            })

    # Apple
    if crop.lower() == "apple":
        if temp < 0:
            alerts.append({
                "type": "Frost Warning",
                "severity": "warning",
                "message": "Blossom damage risk.",
                "recommendation": "Use frost protection (sprinklers, heaters)."
            })
        if precipitation > 60:
            alerts.append({
                "type": "Prolonged Rain",
                "severity": "warning",
                "message": "Apple scab and powdery mildew likely.",
                "recommendation": "Apply fungicide, prune for airflow."
            })
        if humidity > 70 and precipitation > 50:
            alerts.append({
                "type": "Disease Risk",
                "severity": "advisory",
                "message": "High humidity + rain favors apple scab.",
                "recommendation": "Apply preventive fungicide, improve orchard ventilation."
            })
        if wind > 20:
            alerts.append({
                "type": "Wind Damage",
                "severity": "advisory",
                "message": "Fruit drop risk.",
                "recommendation": "Support branches, use windbreaks."
            })

    # Rice
    if crop.lower() == "rice":
        if precipitation > 80:
            alerts.append({
                "type": "Flood Risk",
                "severity": "warning",
                "message": "Standing water may cause root rot and pest outbreaks.",
                "recommendation": "Drain excess water, apply balanced fertilizer."
            })
        if temp < 15:
            alerts.append({
                "type": "Cold Stress",
                "severity": "advisory",
                "message": "Slows growth and increases blast disease risk.",
                "recommendation": "Maintain shallow water depth, avoid late sowing."
            })
        if temp > 35:
            alerts.append({
                "type": "Heat Stress",
                "severity": "warning",
                "message": "High temperature may cause sterility in rice flowers.",
                "recommendation": "Maintain irrigation, avoid transplanting."
            })

    # Cotton
    if crop.lower() == "cotton":
        if temp > 35 and precipitation < 10:
            alerts.append({
                "type": "Drought Stress",
                "severity": "warning",
                "message": "Boll development reduced.",
                "recommendation": "Irrigate regularly, use mulching."
            })
        if humidity > 70:
            alerts.append({
                "type": "Bollworm Risk",
                "severity": "warning",
                "message": "High humidity favors bollworm infestation.",
                "recommendation": "Monitor fields, use pheromone traps."
            })
        if precipitation > 70 and humidity > 70:
            alerts.append({
                "type": "Boll Rot Risk",
                "severity": "warning",
                "message": "High humidity + rain favors boll rot.",
                "recommendation": "Spray carbendazim, improve spacing."
            })

    # Wheat
    if crop.lower() == "wheat":
        if humidity > 75 and 10 <= temp <= 25:
            alerts.append({
                "type": "Rust & Mildew Risk",
                "severity": "warning",
                "message": "Cool, humid weather favors Yellow/Brown Rust and Powdery Mildew.",
                "recommendation": "Scout leaves for orange/yellow pustules and apply propiconazole if needed."
            })
        if precipitation > 65:
            alerts.append({
                "type": "Septoria & Scab Risk",
                "severity": "warning",
                "message": "Wet weather increases Fusarium Head Blight and Septoria blotch risk.",
                "recommendation": "Ensure field drainage and avoid overhead irrigation."
            })
        if temp > 34:
            alerts.append({
                "type": "Heat Stress",
                "severity": "advisory",
                "message": "High temperature during grain fill may shrink kernels.",
                "recommendation": "Provide light irrigation during cooler hours."
            })

    # Corn
    if crop.lower() == "corn":
        if humidity > 75 and precipitation > 50:
            alerts.append({
                "type": "Leaf Blight & Gray Leaf Spot Risk",
                "severity": "warning",
                "message": "Prolonged leaf wetness favors Northern Leaf Blight and Gray Leaf Spot.",
                "recommendation": "Monitor lower leaves and apply strobilurin/triazole fungicide if lesions spread."
            })
        if humidity > 70 and 16 <= temp <= 26:
            alerts.append({
                "type": "Common Rust Risk",
                "severity": "advisory",
                "message": "Moderate temperatures and humidity favor Common Rust.",
                "recommendation": "Inspect both leaf surfaces for cinnamon-brown pustules."
            })
        if temp > 36:
            alerts.append({
                "type": "Pollination Heat Stress",
                "severity": "warning",
                "message": "Extreme heat during tasseling/silking can reduce kernel set.",
                "recommendation": "Maintain consistent soil moisture."
            })

    # Bell Pepper
    if crop.lower() in ("bell_pepper", "bell pepper"):
        if humidity > 75 or precipitation > 60:
            alerts.append({
                "type": "Bacterial Spot Risk",
                "severity": "warning",
                "message": "Warm, humid or rainy conditions favor Bacterial Spot spread.",
                "recommendation": "Avoid overhead watering and apply copper-based preventive spray."
            })
        if temp > 35:
            alerts.append({
                "type": "Blossom Drop Risk",
                "severity": "advisory",
                "message": "High temperatures may cause flower drop in bell peppers.",
                "recommendation": "Use shade nets and mulch to keep roots cool."
            })
        if temp < 10:
            alerts.append({
                "type": "Cold Stress",
                "severity": "advisory",
                "message": "Low night temperatures slow growth and fruit development.",
                "recommendation": "Protect young plants with row covers."
            })
    return alerts
          
# -------------------------------
# Crop-Specific Alerts
# -------------------------------
@weather_bp.route("/alerts/<city>/<crop>", methods=["GET"])
def get_crop_alerts(city, crop):
    data, err, status = weather_client.fetch_forecast_raw(city)
    if err:
        return jsonify(err), status

    alerts = []
    for item in data.get("list", [])[:8]:  # next 24h forecast
        rules = crop_advisory_rules(crop, item)
        if rules:
            alerts.extend(rules)

    # Deduplicate alerts
    unique_alerts = []
    seen = set()
    for a in alerts:
        key = (a["type"], a["message"])
        if key not in seen:
            seen.add(key)
            unique_alerts.append(a)

    return jsonify(unique_alerts), 200