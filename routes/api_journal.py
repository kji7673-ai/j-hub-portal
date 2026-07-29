from flask import Blueprint, request, jsonify, session
import os
import json

api_journal_bp = Blueprint('api_journal', __name__)

@api_journal_bp.route('/api/journal/submit', methods=['POST'])
def submit_journal():
    """
    J-Journal 앱에서 생성된 Zero-Reporting JSON 데이터를 수신하여 저장하는 Webhook API
    """
    if not session.get('logged_in') and request.headers.get('Authorization') != os.environ.get('GEMINI_API_KEY'):
        # J-Journal (다른 서비스)에서 쏠 때는 API Key 인증 방식도 지원
        return jsonify({"success": False, "message": "Unauthorized"}), 401

    data = request.get_json()
    if not data:
        return jsonify({"success": False, "message": "No JSON payload provided"}), 400

    required_keys = ['project_id', 'department', 'status', 'target_week', 'data']
    for key in required_keys:
        if key not in data:
            return jsonify({"success": False, "message": f"Missing required key: {key}"}), 400

    target_week = data['target_week']
    department = data['department']
    project_id = data['project_id']

    try:
        from user_db import upsert_weekly_journal
        author = data.get('author', '시스템')
        status = data.get('status', 'in_progress')
        journal_data = data.get('data', {})

        success = upsert_weekly_journal(target_week, department, project_id, author, status, journal_data)

        if success:
            return jsonify({"success": True, "message": "Journal saved to SQLite successfully"}), 200
        else:
            return jsonify({"success": False, "message": "Database upsert failed"}), 500
    except Exception as e:
        print(f"Error saving journal: {e}")
        return jsonify({"success": False, "message": str(e)}), 500
