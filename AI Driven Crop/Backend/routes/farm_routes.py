from datetime import date, datetime
import logging
from flask import Blueprint, request, jsonify, current_app
from flask_jwt_extended import jwt_required, get_jwt_identity

from models.farm_model import CropCycleModel, FarmModel
from utils.validators import is_valid_object_id, validate_pagination

logger = logging.getLogger(__name__)

farm_bp = Blueprint("farms", __name__)
crop_cycle_bp = Blueprint("crop_cycles", __name__)

ALLOWED_AREA_UNITS = {"acres", "hectares"}
ALLOWED_FARM_STATUS = {"active", "archived"}
ALLOWED_GROWTH_STAGES = {
    "germination",
    "seedling",
    "vegetative",
    "flowering",
    "fruiting",
    "maturation",
    "harvested",
}
ALLOWED_CYCLE_STATUS = {"active", "completed", "archived"}


def _get_farm_model():
    return FarmModel(current_app.db)


def _get_cycle_model():
    return CropCycleModel(current_app.db)


def _parse_iso_date(value):
    if not isinstance(value, str) or not value.strip():
        return None
    raw = value.strip()
    try:
        if len(raw) == 10:
            return date.fromisoformat(raw)
        return datetime.fromisoformat(raw.replace("Z", "+00:00")).date()
    except ValueError:
        return None


def _validate_location(location, partial=False):
    if not isinstance(location, dict):
        return None, "Location must be an object with village, district, and state"

    cleaned = {}
    for req_field in ("village", "district", "state"):
        val = location.get(req_field)
        if not partial or req_field in location:
            if not isinstance(val, str) or not val.strip():
                return None, f"Location '{req_field}' cannot be empty"
            cleaned[req_field] = val.strip()

    for opt_field in ("city", "postal_code"):
        if opt_field in location and location[opt_field] is not None:
            cleaned[opt_field] = str(location[opt_field]).strip()

    return cleaned, None


def _validate_area(area):
    if isinstance(area, bool) or not isinstance(area, (int, float)):
        return None, "Area must be a positive number"
    val = float(area)
    if val <= 0:
        return None, "Area must be greater than zero"
    return val, None


def _validate_farm_payload(data, partial=False):
    cleaned = {}

    if not partial or "farm_name" in data:
        name = data.get("farm_name")
        if not isinstance(name, str) or not name.strip():
            return None, "Farm name cannot be empty"
        cleaned["farm_name"] = name.strip()

    if not partial or "location" in data:
        loc, loc_err = _validate_location(data.get("location"), partial=False)
        if loc_err:
            return None, loc_err
        cleaned["location"] = loc

    if not partial or "area" in data:
        area_val, area_err = _validate_area(data.get("area"))
        if area_err:
            return None, area_err
        cleaned["area"] = area_val

    if not partial or "area_unit" in data:
        unit = data.get("area_unit")
        if not isinstance(unit, str) or unit.strip().lower() not in ALLOWED_AREA_UNITS:
            return None, "area_unit must be 'acres' or 'hectares'"
        cleaned["area_unit"] = unit.strip().lower()

    for opt_str in ("soil_type", "irrigation_type", "description"):
        if opt_str in data:
            val = data.get(opt_str)
            cleaned[opt_str] = val.strip() if isinstance(val, str) and val.strip() else None

    if partial and "status" in data:
        st = data.get("status")
        if not isinstance(st, str) or st.strip().lower() not in ALLOWED_FARM_STATUS:
            return None, "Farm status must be 'active' or 'archived'"
        cleaned["status"] = st.strip().lower()

    return cleaned, None


# -------------------------------
# Farm Endpoints (/api/farms)
# -------------------------------


@farm_bp.route("", methods=["POST"])
@jwt_required()
def create_farm():
    try:
        user_id = get_jwt_identity()
        data = request.get_json(silent=True) or {}

        cleaned, err = _validate_farm_payload(data, partial=False)
        if err:
            return jsonify({"error": err}), 400

        farm = _get_farm_model().create_farm(user_id=user_id, data=cleaned)
        return jsonify({"message": "Farm created successfully", "farm": farm}), 201
    except Exception as exc:
        logger.error("create_farm error: %s", type(exc).__name__)
        return jsonify({"error": "Failed to create farm"}), 500


@farm_bp.route("", methods=["GET"])
@jwt_required()
def get_farms():
    try:
        user_id = get_jwt_identity()
        status_filter = request.args.get("status")
        if status_filter is not None and status_filter != "":
            status_filter = status_filter.strip().lower()
            if status_filter not in ALLOWED_FARM_STATUS:
                return jsonify({"error": "Status filter must be 'active' or 'archived'"}), 400
        else:
            status_filter = None

        page, limit, page_err = validate_pagination(
            request.args.get("page"),
            request.args.get("limit"),
            default_limit=20,
            max_limit=50,
        )
        if page_err:
            return jsonify({"error": page_err}), 400

        farms, total = _get_farm_model().get_user_farms(
            user_id=user_id,
            status=status_filter,
            page=page,
            limit=limit,
        )
        return jsonify({
            "farms": farms,
            "pagination": {
                "page": page,
                "limit": limit,
                "total": total,
                "pages": max(1, (total + limit - 1) // limit),
            },
        }), 200
    except Exception as exc:
        logger.error("get_farms error: %s", type(exc).__name__)
        return jsonify({"error": "Failed to fetch farms"}), 500


@farm_bp.route("/<farm_id>", methods=["GET"])
@jwt_required()
def get_farm_details(farm_id):
    try:
        if not is_valid_object_id(farm_id):
            return jsonify({"error": "Invalid farm_id"}), 400

        user_id = get_jwt_identity()
        farm = _get_farm_model().get_farm_by_id(farm_id=farm_id, user_id=user_id)
        if not farm:
            return jsonify({"error": "Farm not found"}), 404

        return jsonify({"farm": farm}), 200
    except Exception as exc:
        logger.error("get_farm_details error: %s", type(exc).__name__)
        return jsonify({"error": "Failed to fetch farm details"}), 500


@farm_bp.route("/<farm_id>", methods=["PUT"])
@jwt_required()
def update_farm(farm_id):
    try:
        if not is_valid_object_id(farm_id):
            return jsonify({"error": "Invalid farm_id"}), 400

        user_id = get_jwt_identity()
        data = request.get_json(silent=True) or {}
        if not data:
            return jsonify({"error": "No update fields provided"}), 400

        cleaned, err = _validate_farm_payload(data, partial=True)
        if err:
            return jsonify({"error": err}), 400
        if not cleaned:
            return jsonify({"error": "No valid update fields provided"}), 400

        updated = _get_farm_model().update_farm(farm_id=farm_id, user_id=user_id, updates=cleaned)
        if not updated:
            return jsonify({"error": "Farm not found"}), 404

        return jsonify({"message": "Farm updated successfully", "farm": updated}), 200
    except Exception as exc:
        logger.error("update_farm error: %s", type(exc).__name__)
        return jsonify({"error": "Failed to update farm"}), 500


@farm_bp.route("/<farm_id>", methods=["DELETE"])
@jwt_required()
def archive_farm(farm_id):
    try:
        if not is_valid_object_id(farm_id):
            return jsonify({"error": "Invalid farm_id"}), 400

        user_id = get_jwt_identity()
        archived = _get_farm_model().archive_farm(farm_id=farm_id, user_id=user_id)
        if not archived:
            return jsonify({"error": "Farm not found"}), 404

        return jsonify({"message": "Farm archived successfully", "farm": archived}), 200
    except Exception as exc:
        logger.error("archive_farm error: %s", type(exc).__name__)
        return jsonify({"error": "Failed to archive farm"}), 500


# -------------------------------
# Farm Crop Cycles (/api/farms/<farm_id>/crops)
# -------------------------------


@farm_bp.route("/<farm_id>/crops", methods=["POST"])
@jwt_required()
def add_crop_to_farm(farm_id):
    try:
        if not is_valid_object_id(farm_id):
            return jsonify({"error": "Invalid farm_id"}), 400

        user_id = get_jwt_identity()
        farm = _get_farm_model().get_farm_by_id(farm_id=farm_id, user_id=user_id)
        if not farm:
            return jsonify({"error": "Farm not found"}), 404
        if farm.get("status") == "archived":
            return jsonify({"error": "Cannot add crop cycles to an archived farm"}), 400

        data = request.get_json(silent=True) or {}

        crop = data.get("crop")
        if not isinstance(crop, str) or not crop.strip():
            return jsonify({"error": "Crop name cannot be empty"}), 400

        sowing_raw = data.get("sowing_date")
        sowing_dt = _parse_iso_date(sowing_raw)
        if not sowing_dt:
            return jsonify({"error": "Valid sowing_date (YYYY-MM-DD) is required"}), 400

        exp_raw = data.get("expected_harvest_date")
        exp_str = None
        if exp_raw is not None and str(exp_raw).strip() != "":
            exp_dt = _parse_iso_date(exp_raw)
            if not exp_dt:
                return jsonify({"error": "Invalid expected_harvest_date format (use YYYY-MM-DD)"}), 400
            if exp_dt < sowing_dt:
                return jsonify({"error": "expected_harvest_date cannot be earlier than sowing_date"}), 400
            exp_str = exp_dt.isoformat()

        stage_raw = data.get("growth_stage", "seedling")
        if not isinstance(stage_raw, str) or stage_raw.strip().lower() not in ALLOWED_GROWTH_STAGES:
            return jsonify({
                "error": f"Invalid growth_stage. Allowed: {', '.join(sorted(ALLOWED_GROWTH_STAGES))}"
            }), 400

        cycle_data = {
            "crop": crop.strip(),
            "variety": data["variety"].strip() if isinstance(data.get("variety"), str) and data["variety"].strip() else None,
            "season": data["season"].strip() if isinstance(data.get("season"), str) and data["season"].strip() else None,
            "sowing_date": sowing_dt.isoformat(),
            "expected_harvest_date": exp_str,
            "actual_harvest_date": None,
            "growth_stage": stage_raw.strip().lower(),
            "notes": data["notes"].strip() if isinstance(data.get("notes"), str) and data["notes"].strip() else None,
        }

        cycle = _get_cycle_model().create_cycle(user_id=user_id, farm_id=farm_id, data=cycle_data)
        return jsonify({"message": "Crop cycle added to farm", "crop_cycle": cycle}), 201
    except Exception as exc:
        logger.error("add_crop_to_farm error: %s", type(exc).__name__)
        return jsonify({"error": "Failed to add crop cycle"}), 500


@farm_bp.route("/<farm_id>/crops", methods=["GET"])
@jwt_required()
def get_farm_crops(farm_id):
    try:
        if not is_valid_object_id(farm_id):
            return jsonify({"error": "Invalid farm_id"}), 400

        user_id = get_jwt_identity()
        farm = _get_farm_model().get_farm_by_id(farm_id=farm_id, user_id=user_id)
        if not farm:
            return jsonify({"error": "Farm not found"}), 404

        status_filter = request.args.get("status")
        if status_filter is not None and status_filter != "":
            status_filter = status_filter.strip().lower()
            if status_filter not in ALLOWED_CYCLE_STATUS:
                return jsonify({"error": "Status must be 'active', 'completed', or 'archived'"}), 400
        else:
            status_filter = None

        page, limit, page_err = validate_pagination(
            request.args.get("page"),
            request.args.get("limit"),
            default_limit=20,
            max_limit=50,
        )
        if page_err:
            return jsonify({"error": page_err}), 400

        cycles, total = _get_cycle_model().get_farm_cycles(
            user_id=user_id,
            farm_id=farm_id,
            status=status_filter,
            page=page,
            limit=limit,
        )
        return jsonify({
            "farm_id": farm_id,
            "crop_cycles": cycles,
            "pagination": {
                "page": page,
                "limit": limit,
                "total": total,
                "pages": max(1, (total + limit - 1) // limit),
            },
        }), 200
    except Exception as exc:
        logger.error("get_farm_crops error: %s", type(exc).__name__)
        return jsonify({"error": "Failed to fetch farm crop cycles"}), 500


# -------------------------------
# Crop Cycle Endpoints (/api/crop-cycles)
# -------------------------------


@crop_cycle_bp.route("/<cycle_id>", methods=["GET"])
@jwt_required()
def get_crop_cycle_details(cycle_id):
    try:
        if not is_valid_object_id(cycle_id):
            return jsonify({"error": "Invalid cycle_id"}), 400

        user_id = get_jwt_identity()
        cycle = _get_cycle_model().get_cycle_by_id(cycle_id=cycle_id, user_id=user_id)
        if not cycle:
            return jsonify({"error": "Crop cycle not found"}), 404

        return jsonify({"crop_cycle": cycle}), 200
    except Exception as exc:
        logger.error("get_crop_cycle_details error: %s", type(exc).__name__)
        return jsonify({"error": "Failed to fetch crop cycle"}), 500


@crop_cycle_bp.route("/<cycle_id>", methods=["PUT"])
@jwt_required()
def update_crop_cycle(cycle_id):
    try:
        if not is_valid_object_id(cycle_id):
            return jsonify({"error": "Invalid cycle_id"}), 400

        user_id = get_jwt_identity()
        existing = _get_cycle_model().get_cycle_by_id(cycle_id=cycle_id, user_id=user_id)
        if not existing:
            return jsonify({"error": "Crop cycle not found"}), 404

        data = request.get_json(silent=True) or {}
        if not data:
            return jsonify({"error": "No update fields provided"}), 400

        sowing_dt = _parse_iso_date(existing.get("sowing_date"))
        updates = {}

        if "growth_stage" in data:
            stage = data.get("growth_stage")
            if not isinstance(stage, str) or stage.strip().lower() not in ALLOWED_GROWTH_STAGES:
                return jsonify({
                    "error": f"Invalid growth_stage. Allowed: {', '.join(sorted(ALLOWED_GROWTH_STAGES))}"
                }), 400
            updates["growth_stage"] = stage.strip().lower()

        if "variety" in data:
            v = data.get("variety")
            updates["variety"] = v.strip() if isinstance(v, str) and v.strip() else None

        if "notes" in data:
            n = data.get("notes")
            updates["notes"] = n.strip() if isinstance(n, str) and n.strip() else None

        if "expected_harvest_date" in data:
            exp_raw = data.get("expected_harvest_date")
            if exp_raw is None or str(exp_raw).strip() == "":
                updates["expected_harvest_date"] = None
            else:
                exp_dt = _parse_iso_date(exp_raw)
                if not exp_dt:
                    return jsonify({"error": "Invalid expected_harvest_date format (use YYYY-MM-DD)"}), 400
                if sowing_dt and exp_dt < sowing_dt:
                    return jsonify({"error": "expected_harvest_date cannot be earlier than sowing_date"}), 400
                updates["expected_harvest_date"] = exp_dt.isoformat()

        if "actual_harvest_date" in data:
            act_raw = data.get("actual_harvest_date")
            if act_raw is None or str(act_raw).strip() == "":
                updates["actual_harvest_date"] = None
            else:
                act_dt = _parse_iso_date(act_raw)
                if not act_dt:
                    return jsonify({"error": "Invalid actual_harvest_date format (use YYYY-MM-DD)"}), 400
                if sowing_dt and act_dt < sowing_dt:
                    return jsonify({"error": "actual_harvest_date cannot be earlier than sowing_date"}), 400
                updates["actual_harvest_date"] = act_dt.isoformat()

        if "status" in data:
            st = data.get("status")
            if not isinstance(st, str) or st.strip().lower() not in ALLOWED_CYCLE_STATUS:
                return jsonify({"error": "Status must be 'active', 'completed', or 'archived'"}), 400
            updates["status"] = st.strip().lower()

        if not updates:
            return jsonify({"error": "No valid update fields provided"}), 400

        updated = _get_cycle_model().update_cycle(cycle_id=cycle_id, user_id=user_id, updates=updates)
        return jsonify({"message": "Crop cycle updated successfully", "crop_cycle": updated}), 200
    except Exception as exc:
        logger.error("update_crop_cycle error: %s", type(exc).__name__)
        return jsonify({"error": "Failed to update crop cycle"}), 500


@crop_cycle_bp.route("/<cycle_id>", methods=["DELETE"])
@jwt_required()
def archive_crop_cycle(cycle_id):
    try:
        if not is_valid_object_id(cycle_id):
            return jsonify({"error": "Invalid cycle_id"}), 400

        user_id = get_jwt_identity()
        archived = _get_cycle_model().archive_cycle(cycle_id=cycle_id, user_id=user_id)
        if not archived:
            return jsonify({"error": "Crop cycle not found"}), 404

        return jsonify({"message": "Crop cycle archived successfully", "crop_cycle": archived}), 200
    except Exception as exc:
        logger.error("archive_crop_cycle error: %s", type(exc).__name__)
        return jsonify({"error": "Failed to archive crop cycle"}), 500
