import logging
from flask import Blueprint, request, jsonify, current_app
from flask_jwt_extended import jwt_required, get_jwt_identity
from models.user import User
from services.chat_service import ChatService
from utils.validators import (
    RateLimiter,
    is_valid_object_id,
    validate_feedback,
    validate_language,
    validate_message_content,
    validate_pagination,
    validate_title,
)

logger = logging.getLogger(__name__)

chat_bp = Blueprint("chat", __name__)
_message_rate_limiter = RateLimiter(max_requests=30, window_seconds=60)


def _get_chat_service():
    return ChatService(current_app.db)


@chat_bp.route("/conversations", methods=["POST"])
@jwt_required()
def create_conversation():
    try:
        user_id = get_jwt_identity()
        data = request.get_json(silent=True) or {}

        title, title_err = validate_title(data.get("title"))
        if title_err:
            return jsonify({"error": title_err}), 400

        language, lang_err = validate_language(data.get("language"), default="en")
        if lang_err:
            return jsonify({"error": lang_err}), 400

        scan_id = data.get("scan_id") or data.get("context_scan_id")
        if scan_id is not None and str(scan_id).strip() == "":
            scan_id = None

        result, err, status = _get_chat_service().create_conversation(
            user_id=user_id,
            title=title,
            language=language,
            scan_id=scan_id,
        )
        if err:
            return jsonify({"error": err}), status
        return jsonify(result), status
    except Exception as exc:
        logger.error("create_conversation error: %s", type(exc).__name__)
        return jsonify({"error": "Failed to create conversation"}), 500


@chat_bp.route("/conversations", methods=["GET"])
@jwt_required()
def list_conversations():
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

        result = _get_chat_service().list_conversations(user_id=user_id, page=page, limit=limit)
        return jsonify(result), 200
    except Exception as exc:
        logger.error("list_conversations error: %s", type(exc).__name__)
        return jsonify({"error": "Failed to fetch conversations"}), 500


@chat_bp.route("/conversations/<conversation_id>/messages", methods=["GET"])
@jwt_required()
def get_conversation_messages(conversation_id):
    try:
        if not is_valid_object_id(conversation_id):
            return jsonify({"error": "Invalid conversation_id"}), 400

        user_id = get_jwt_identity()
        page, limit, page_err = validate_pagination(
            request.args.get("page"),
            request.args.get("limit"),
            default_limit=50,
            max_limit=100,
        )
        if page_err:
            return jsonify({"error": page_err}), 400

        result, err, status = _get_chat_service().get_conversation_messages(
            conversation_id=conversation_id,
            user_id=user_id,
            page=page,
            limit=limit,
        )
        if err:
            return jsonify({"error": err}), status
        return jsonify(result), 200
    except Exception as exc:
        logger.error("get_conversation_messages error: %s", type(exc).__name__)
        return jsonify({"error": "Failed to fetch messages"}), 500


@chat_bp.route("/conversations/<conversation_id>/messages", methods=["POST"])
@jwt_required()
def send_message(conversation_id):
    try:
        if not is_valid_object_id(conversation_id):
            return jsonify({"error": "Invalid conversation_id"}), 400

        user_id = get_jwt_identity()
        allowed, retry_after = _message_rate_limiter.allow(user_id)
        if not allowed:
            return jsonify({
                "error": f"Rate limit exceeded. Please wait {retry_after} seconds before sending another message."
            }), 429

        data = request.get_json(silent=True) or {}
        content, content_err = validate_message_content(data.get("content"))
        if content_err:
            return jsonify({"error": content_err}), 400

        language = None
        if data.get("language") is not None:
            language, lang_err = validate_language(data.get("language"))
            if lang_err:
                return jsonify({"error": lang_err}), 400

        result, err, status = _get_chat_service().send_message(
            conversation_id=conversation_id,
            user_id=user_id,
            content=content,
            language=language,
        )
        if err:
            return jsonify({"error": err}), status
        return jsonify(result), 200
    except Exception as exc:
        logger.error("send_message error: %s", type(exc).__name__)
        return jsonify({"error": "Failed to process message"}), 500


@chat_bp.route("/conversations/<conversation_id>", methods=["DELETE"])
@jwt_required()
def delete_conversation(conversation_id):
    try:
        if not is_valid_object_id(conversation_id):
            return jsonify({"error": "Invalid conversation_id"}), 400

        user_id = get_jwt_identity()
        _, err, status = _get_chat_service().delete_conversation(conversation_id, user_id)
        if err:
            return jsonify({"error": err}), status
        return jsonify({"message": "Conversation deleted"}), 200
    except Exception as exc:
        logger.error("delete_conversation error: %s", type(exc).__name__)
        return jsonify({"error": "Failed to delete conversation"}), 500


@chat_bp.route("/messages/<message_id>/feedback", methods=["POST"])
@jwt_required()
def submit_feedback(message_id):
    try:
        if not is_valid_object_id(message_id):
            return jsonify({"error": "Invalid message_id"}), 400

        user_id = get_jwt_identity()
        data = request.get_json(silent=True) or {}
        feedback, fb_err = validate_feedback(data.get("feedback"))
        if fb_err:
            return jsonify({"error": fb_err}), 400

        updated, err, status = _get_chat_service().submit_feedback(message_id, user_id, feedback)
        if err:
            return jsonify({"error": err}), status
        return jsonify({"message": updated}), 200
    except Exception as exc:
        logger.error("submit_feedback error: %s", type(exc).__name__)
        return jsonify({"error": "Failed to save feedback"}), 500


@chat_bp.route("/suggestions", methods=["GET"])
@jwt_required()
def get_suggestions():
    try:
        user_id = get_jwt_identity()
        language, lang_err = validate_language(request.args.get("language"), default="en")
        if lang_err:
            return jsonify({"error": lang_err}), 400

        scan_id = request.args.get("scan_id")
        if scan_id is not None and str(scan_id).strip() == "":
            scan_id = None

        result, err, status = _get_chat_service().get_suggestions(
            user_id=user_id,
            scan_id=scan_id,
            language=language,
        )
        if err:
            return jsonify({"error": err}), status
        return jsonify(result), 200
    except Exception as exc:
        logger.error("get_suggestions error: %s", type(exc).__name__)
        return jsonify({"error": "Failed to fetch suggestions"}), 500


@chat_bp.route("/knowledge/ingest", methods=["POST"])
@jwt_required()
def ingest_knowledge_endpoint():
    """Admin-only endpoint to ingest verified agricultural knowledge documents."""
    try:
        user_id = get_jwt_identity()
        user = User(current_app.db).get_user_by_id(user_id)
        if not user or user.get("role") != "admin":
            return jsonify({"error": "Admin access required for knowledge ingestion"}), 403

        data = request.get_json(silent=True) or {}
        docs = data.get("documents")
        if not isinstance(docs, list) or not docs:
            return jsonify({"error": "'documents' must be a non-empty list"}), 400

        from ingest_knowledge import ingest_documents

        stats = ingest_documents(current_app.db, docs)
        return jsonify({"status": "success", "stats": stats}), 200
    except Exception as exc:
        logger.error("ingest_knowledge_endpoint error: %s", type(exc).__name__)
        return jsonify({"error": "Knowledge ingestion failed"}), 500
