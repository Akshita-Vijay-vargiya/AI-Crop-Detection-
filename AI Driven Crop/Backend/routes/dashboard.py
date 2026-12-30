from flask import Blueprint, jsonify, current_app, request
from flask_jwt_extended import jwt_required, get_jwt_identity
from models.scan import Scan
from utils.validators import validate_pagination

dashboard_bp = Blueprint('dashboard', __name__)

@dashboard_bp.route('/stats', methods=['GET'])
@jwt_required()
def get_dashboard_stats():
    try:
        user_id = get_jwt_identity()
        scan_model = Scan(current_app.db)
        stats = scan_model.get_user_dashboard_stats(user_id)
        
        return jsonify(stats), 200
        
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@dashboard_bp.route('/scans', methods=['GET'])
@jwt_required()
def get_all_user_scans():
    try:
        page, limit, page_err = validate_pagination(
            request.args.get('page'),
            request.args.get('limit'),
            default_limit=50,
            max_limit=100,
        )
        if page_err:
            return jsonify({'error': page_err}), 400

        user_id = get_jwt_identity()
        scan_model = Scan(current_app.db)
        data = scan_model.get_user_scans(user_id, page=page, limit=limit)
        return jsonify(data), 200
    except Exception as e:
        return jsonify({'error': str(e)}), 500
