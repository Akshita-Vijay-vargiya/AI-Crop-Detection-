import logging
import re
from flask import Blueprint, request, jsonify, current_app
from flask_jwt_extended import jwt_required, get_jwt_identity

from models.scheme_model import (
    ALLOWED_TRACKER_STATUSES,
    GovernmentSchemeModel,
    SchemeApplicationModel,
    SchemeBookmarkModel,
)
from models.user import User
from services.scheme_recommendation_service import (
    check_scheme_eligibility,
    evaluate_scheme_recommendations,
    load_user_farm_context,
)
from utils.validators import is_valid_object_id, validate_pagination

logger = logging.getLogger(__name__)

scheme_bp = Blueprint("schemes", __name__)


def _get_scheme_model():
    return GovernmentSchemeModel(current_app.db)


def _get_bookmark_model():
    return SchemeBookmarkModel(current_app.db)


def _get_application_model():
    return SchemeApplicationModel(current_app.db)


def _clean_text(value, max_len=500):
    if not isinstance(value, str):
        return None
    cleaned = re.sub(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]", "", value).strip()
    return cleaned[:max_len] if cleaned else None


# -------------------------------
# Scheme Discovery
# -------------------------------


@scheme_bp.route("", methods=["GET"])
@jwt_required()
def list_schemes():
    try:
        page, limit, page_err = validate_pagination(
            request.args.get("page"),
            request.args.get("limit"),
            default_limit=20,
            max_limit=50,
        )
        if page_err:
            return jsonify({"error": page_err}), 400

        filters = {
            "search": request.args.get("search"),
            "state": request.args.get("state"),
            "scheme_level": request.args.get("scheme_level"),
            "category": request.args.get("category"),
            "scheme_type": request.args.get("scheme_type"),
            "crop": request.args.get("crop"),
            "application_status": request.args.get("application_status"),
        }

        schemes, total = _get_scheme_model().list_schemes(filters=filters, page=page, limit=limit)
        return jsonify({
            "schemes": schemes,
            "pagination": {
                "page": page,
                "limit": limit,
                "total": total,
                "pages": max(1, (total + limit - 1) // limit),
            },
        }), 200
    except Exception as exc:
        logger.error("list_schemes error: %s", type(exc).__name__)
        return jsonify({"error": "Failed to fetch government schemes"}), 500


@scheme_bp.route("/<scheme_id>", methods=["GET"])
@jwt_required()
def get_scheme_details(scheme_id):
    try:
        if not is_valid_object_id(scheme_id):
            return jsonify({"error": "Invalid scheme_id"}), 400

        scheme = _get_scheme_model().get_scheme_by_id(scheme_id)
        if not scheme or scheme.get("verification_status") == "archived":
            return jsonify({"error": "Scheme not found"}), 404

        return jsonify({"scheme": scheme}), 200
    except Exception as exc:
        logger.error("get_scheme_details error: %s", type(exc).__name__)
        return jsonify({"error": "Failed to fetch scheme details"}), 500


# -------------------------------
# Recommendations & Eligibility
# -------------------------------


@scheme_bp.route("/recommendations", methods=["POST"])
@jwt_required()
def recommend_schemes():
    try:
        user_id = get_jwt_identity()
        data = request.get_json(silent=True) or {}

        profile = {
            "state": _clean_text(data.get("state"), 100),
            "district": _clean_text(data.get("district"), 100),
            "farmer_type": _clean_text(data.get("farmer_type"), 60),
            "landholding_size": data.get("landholding_size"),
            "area_unit": _clean_text(data.get("area_unit"), 20),
            "owned_land": data.get("owned_land"),
            "crops": data.get("crops") if isinstance(data.get("crops"), list) else [],
            "season": _clean_text(data.get("season"), 40),
            "irrigation_type": _clean_text(data.get("irrigation_type"), 60),
        }

        used_farm_data = False
        if data.get("use_farm_data") is True:
            farm_ctx = load_user_farm_context(current_app.db, user_id)
            if not profile["state"] and farm_ctx.get("state"):
                profile["state"] = farm_ctx["state"]
                used_farm_data = True
            if not profile["crops"] and farm_ctx.get("crops"):
                profile["crops"] = farm_ctx["crops"]
                used_farm_data = True
            if not profile["season"] and farm_ctx.get("season"):
                profile["season"] = farm_ctx["season"]
                used_farm_data = True

        schemes = _get_scheme_model().get_all_active_schemes()
        recommendations = evaluate_scheme_recommendations(schemes, profile)
        return jsonify({
            "recommendations": recommendations,
            "used_farm_data": used_farm_data,
        }), 200
    except Exception as exc:
        logger.error("recommend_schemes error: %s", type(exc).__name__)
        return jsonify({"error": "Failed to generate scheme recommendations"}), 500


@scheme_bp.route("/check-eligibility", methods=["POST"])
@jwt_required()
def check_eligibility():
    try:
        data = request.get_json(silent=True) or {}
        scheme_id = data.get("scheme_id")
        if not is_valid_object_id(scheme_id):
            return jsonify({"error": "Valid scheme_id is required"}), 400

        scheme = _get_scheme_model().get_scheme_by_id(scheme_id)
        if not scheme or scheme.get("verification_status") == "archived":
            return jsonify({"error": "Scheme not found"}), 404

        answers = data.get("answers") or {}
        if not isinstance(answers, dict):
            return jsonify({"error": "answers must be an object"}), 400

        result = check_scheme_eligibility(scheme, answers)
        return jsonify({
            "scheme_id": scheme_id,
            "scheme_name": scheme.get("scheme_name"),
            **result,
        }), 200
    except Exception as exc:
        logger.error("check_eligibility error: %s", type(exc).__name__)
        return jsonify({"error": "Failed to check eligibility"}), 500


# -------------------------------
# Bookmarks
# -------------------------------


@scheme_bp.route("/bookmarks", methods=["POST"])
@jwt_required()
def bookmark_scheme():
    try:
        user_id = get_jwt_identity()
        data = request.get_json(silent=True) or {}
        scheme_id = data.get("scheme_id")
        if not is_valid_object_id(scheme_id):
            return jsonify({"error": "Valid scheme_id is required"}), 400

        scheme = _get_scheme_model().get_scheme_by_id(scheme_id)
        if not scheme or scheme.get("verification_status") == "archived":
            return jsonify({"error": "Scheme not found"}), 404

        bookmark, already_existed = _get_bookmark_model().add_bookmark(user_id=user_id, scheme_id=scheme_id)
        if already_existed:
            return jsonify({"error": "Scheme is already bookmarked", "bookmark": bookmark}), 409
        return jsonify({"message": "Scheme bookmarked", "bookmark": bookmark}), 201
    except Exception as exc:
        logger.error("bookmark_scheme error: %s", type(exc).__name__)
        return jsonify({"error": "Failed to bookmark scheme"}), 500


@scheme_bp.route("/bookmarks", methods=["GET"])
@jwt_required()
def list_bookmarks():
    try:
        user_id = get_jwt_identity()
        bookmarks = _get_bookmark_model().get_user_bookmarks(user_id=user_id)
        scheme_model = _get_scheme_model()
        enriched = []
        for bm in bookmarks:
            scheme = scheme_model.get_scheme_by_id(bm["scheme_id"])
            if scheme:
                enriched.append({**bm, "scheme": scheme})
        return jsonify({"bookmarks": enriched}), 200
    except Exception as exc:
        logger.error("list_bookmarks error: %s", type(exc).__name__)
        return jsonify({"error": "Failed to load bookmarked schemes"}), 500


@scheme_bp.route("/bookmarks/<scheme_id>", methods=["DELETE"])
@jwt_required()
def remove_bookmark(scheme_id):
    try:
        if not is_valid_object_id(scheme_id):
            return jsonify({"error": "Invalid scheme_id"}), 400

        user_id = get_jwt_identity()
        deleted = _get_bookmark_model().remove_bookmark(user_id=user_id, scheme_id=scheme_id)
        if not deleted:
            return jsonify({"error": "Bookmark not found"}), 404
        return jsonify({"message": "Bookmark removed"}), 200
    except Exception as exc:
        logger.error("remove_bookmark error: %s", type(exc).__name__)
        return jsonify({"error": "Failed to remove bookmark"}), 500


# -------------------------------
# Application Tracker (Farmer-maintained)
# -------------------------------


@scheme_bp.route("/applications", methods=["POST"])
@jwt_required()
def create_application():
    try:
        user_id = get_jwt_identity()
        data = request.get_json(silent=True) or {}
        scheme_id = data.get("scheme_id")
        if not is_valid_object_id(scheme_id):
            return jsonify({"error": "Valid scheme_id is required"}), 400

        scheme = _get_scheme_model().get_scheme_by_id(scheme_id)
        if not scheme:
            return jsonify({"error": "Scheme not found"}), 404

        status_val = (data.get("application_status") or "INTERESTED").strip().upper()
        if status_val not in ALLOWED_TRACKER_STATUSES:
            return jsonify({
                "error": f"Invalid application_status. Allowed: {', '.join(sorted(ALLOWED_TRACKER_STATUSES))}"
            }), 400

        payload = {
            "application_status": status_val,
            "application_reference": _clean_text(data.get("application_reference"), 100),
            "notes": _clean_text(data.get("notes"), 1000),
            "applied_at": _clean_text(data.get("applied_at"), 30),
        }
        record = _get_application_model().create_application(user_id=user_id, scheme_id=scheme_id, data=payload)
        return jsonify({"message": "Application tracker record created", "application": record}), 201
    except Exception as exc:
        logger.error("create_application error: %s", type(exc).__name__)
        return jsonify({"error": "Failed to create application tracker record"}), 500


@scheme_bp.route("/applications", methods=["GET"])
@jwt_required()
def list_applications():
    try:
        user_id = get_jwt_identity()
        page, limit, page_err = validate_pagination(
            request.args.get("page"),
            request.args.get("limit"),
            default_limit=20,
            max_limit=50,
        )
        if page_err:
            return jsonify({"error": page_err}), 400

        items, total = _get_application_model().get_user_applications(user_id=user_id, page=page, limit=limit)
        scheme_model = _get_scheme_model()
        enriched = []
        for app_doc in items:
            sch = scheme_model.get_scheme_by_id(app_doc["scheme_id"])
            enriched.append({**app_doc, "scheme_name": sch.get("scheme_name") if sch else "Unknown Scheme"})

        return jsonify({
            "applications": enriched,
            "pagination": {
                "page": page,
                "limit": limit,
                "total": total,
                "pages": max(1, (total + limit - 1) // limit),
            },
        }), 200
    except Exception as exc:
        logger.error("list_applications error: %s", type(exc).__name__)
        return jsonify({"error": "Failed to fetch applications"}), 500


@scheme_bp.route("/applications/<application_id>", methods=["GET"])
@jwt_required()
def get_application_detail(application_id):
    try:
        if not is_valid_object_id(application_id):
            return jsonify({"error": "Invalid application_id"}), 400

        user_id = get_jwt_identity()
        record = _get_application_model().get_application_by_id(application_id=application_id, user_id=user_id)
        if not record:
            return jsonify({"error": "Application record not found"}), 404

        return jsonify({"application": record}), 200
    except Exception as exc:
        logger.error("get_application_detail error: %s", type(exc).__name__)
        return jsonify({"error": "Failed to fetch application record"}), 500


@scheme_bp.route("/applications/<application_id>", methods=["PUT"])
@jwt_required()
def update_application(application_id):
    try:
        if not is_valid_object_id(application_id):
            return jsonify({"error": "Invalid application_id"}), 400

        user_id = get_jwt_identity()
        data = request.get_json(silent=True) or {}
        updates = {}

        if "application_status" in data:
            st = (data.get("application_status") or "").strip().upper()
            if st not in ALLOWED_TRACKER_STATUSES:
                return jsonify({
                    "error": f"Invalid application_status. Allowed: {', '.join(sorted(ALLOWED_TRACKER_STATUSES))}"
                }), 400
            updates["application_status"] = st

        if "application_reference" in data:
            updates["application_reference"] = _clean_text(data.get("application_reference"), 100)
        if "notes" in data:
            updates["notes"] = _clean_text(data.get("notes"), 1000)
        if "applied_at" in data:
            updates["applied_at"] = _clean_text(data.get("applied_at"), 30)

        if not updates:
            return jsonify({"error": "No valid update fields provided"}), 400

        updated = _get_application_model().update_application(
            application_id=application_id,
            user_id=user_id,
            updates=updates,
        )
        if not updated:
            return jsonify({"error": "Application record not found"}), 404

        return jsonify({"message": "Application tracker updated", "application": updated}), 200
    except Exception as exc:
        logger.error("update_application error: %s", type(exc).__name__)
        return jsonify({"error": "Failed to update application record"}), 500


@scheme_bp.route("/applications/<application_id>", methods=["DELETE"])
@jwt_required()
def delete_application(application_id):
    try:
        if not is_valid_object_id(application_id):
            return jsonify({"error": "Invalid application_id"}), 400

        user_id = get_jwt_identity()
        deleted = _get_application_model().delete_application(application_id=application_id, user_id=user_id)
        if not deleted:
            return jsonify({"error": "Application record not found"}), 404

        return jsonify({"message": "Application tracker record deleted"}), 200
    except Exception as exc:
        logger.error("delete_application error: %s", type(exc).__name__)
        return jsonify({"error": "Failed to delete application record"}), 500


# -------------------------------
# Protected Admin-Only Scheme Management
# -------------------------------


def _require_admin(user_id):
    user = User(current_app.db).get_user_by_id(user_id)
    return bool(user and user.get("role") == "admin")


@scheme_bp.route("", methods=["POST"])
@jwt_required()
def admin_create_scheme():
    user_id = get_jwt_identity()
    if not _require_admin(user_id):
        return jsonify({"error": "Admin access required"}), 403

    data = request.get_json(silent=True) or {}
    if not data.get("scheme_name") or not data.get("official_source_url"):
        return jsonify({"error": "scheme_name and official_source_url are required"}), 400

    created = _get_scheme_model().create_scheme(data)
    return jsonify({"scheme": created}), 201


@scheme_bp.route("/<scheme_id>", methods=["PUT"])
@jwt_required()
def admin_update_scheme(scheme_id):
    user_id = get_jwt_identity()
    if not _require_admin(user_id):
        return jsonify({"error": "Admin access required"}), 403
    if not is_valid_object_id(scheme_id):
        return jsonify({"error": "Invalid scheme_id"}), 400

    data = request.get_json(silent=True) or {}
    updated = _get_scheme_model().update_scheme(scheme_id, data)
    if not updated:
        return jsonify({"error": "Scheme not found"}), 404
    return jsonify({"scheme": updated}), 200


@scheme_bp.route("/<scheme_id>", methods=["DELETE"])
@jwt_required()
def admin_archive_scheme(scheme_id):
    user_id = get_jwt_identity()
    if not _require_admin(user_id):
        return jsonify({"error": "Admin access required"}), 403
    if not is_valid_object_id(scheme_id):
        return jsonify({"error": "Invalid scheme_id"}), 400

    archived = _get_scheme_model().update_scheme(scheme_id, {"verification_status": "archived"})
    if not archived:
        return jsonify({"error": "Scheme not found"}), 404
    return jsonify({"message": "Scheme archived", "scheme": archived}), 200
