import logging
from flask import Blueprint, request, jsonify, current_app
from flask_jwt_extended import jwt_required, get_jwt_identity

from models.risk_assessment_model import RiskAssessmentModel
from services.disease_risk_service import DiseaseRiskService
from utils.validators import is_valid_object_id, validate_pagination

logger = logging.getLogger(__name__)

risk_bp = Blueprint("risk", __name__)


def _get_risk_service():
    return DiseaseRiskService(current_app.db)


def _get_risk_model():
    return RiskAssessmentModel(current_app.db)


@risk_bp.route("/assess", methods=["POST"])
@jwt_required()
def assess_disease_risk():
    try:
        user_id = get_jwt_identity()
        data = request.get_json(silent=True) or {}

        city = data.get("city")
        crop = data.get("crop")
        disease = data.get("disease")

        if not isinstance(city, str) or not city.strip():
            return jsonify({"error": "City is required"}), 400
        if not isinstance(crop, str) or not crop.strip():
            return jsonify({"error": "Crop is required"}), 400

        assessment, err, status = _get_risk_service().assess_crop_risks(
            crop=crop,
            city=city,
            disease=disease,
            user_id=user_id,
        )
        if err:
            return jsonify(err), status

        saved = _get_risk_model().create_assessment(user_id=user_id, assessment_data=assessment)
        response_payload = {
            **assessment,
            "assessment_id": saved["_id"],
            "created_at": saved["created_at"],
        }
        return jsonify(response_payload), 200
    except Exception as exc:
        logger.error("assess_disease_risk error: %s", type(exc).__name__)
        return jsonify({"error": "Failed to assess disease risk"}), 500


@risk_bp.route("/history", methods=["GET"])
@jwt_required()
def get_risk_history():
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

        items, total = _get_risk_model().get_user_assessments(
            user_id=user_id,
            page=page,
            limit=limit,
        )
        return jsonify({
            "assessments": items,
            "pagination": {
                "page": page,
                "limit": limit,
                "total": total,
                "pages": max(1, (total + limit - 1) // limit),
            },
        }), 200
    except Exception as exc:
        logger.error("get_risk_history error: %s", type(exc).__name__)
        return jsonify({"error": "Failed to fetch risk assessment history"}), 500


@risk_bp.route("/history/<assessment_id>", methods=["GET"])
@jwt_required()
def get_risk_history_item(assessment_id):
    try:
        if not is_valid_object_id(assessment_id):
            return jsonify({"error": "Invalid assessment_id"}), 400

        user_id = get_jwt_identity()
        item = _get_risk_model().get_assessment_by_id(assessment_id=assessment_id, user_id=user_id)
        if not item:
            return jsonify({"error": "Risk assessment not found"}), 404

        return jsonify({"assessment": item}), 200
    except Exception as exc:
        logger.error("get_risk_history_item error: %s", type(exc).__name__)
        return jsonify({"error": "Failed to fetch risk assessment"}), 500
