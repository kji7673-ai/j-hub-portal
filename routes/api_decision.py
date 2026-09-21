import os
import uuid
import datetime
from flask import Blueprint, request, jsonify, session
from werkzeug.utils import secure_filename
from user_db import get_db

api_decision_bp = Blueprint('api_decision', __name__, url_prefix='/api/decisions')

# 업로드 경로 (app.py와 동일하게 사용하도록 유도하거나 자체 경로)
UPLOAD_FOLDER = os.environ.get('UPLOAD_FOLDER', os.path.join(os.path.dirname(os.path.dirname(__file__)), 'reports', 'weekly', 'uploads'))
os.makedirs(UPLOAD_FOLDER, exist_ok=True)

@api_decision_bp.route('/', methods=['GET'])
def get_decisions():
    """게시글 목록 반환"""
    # 세션에서 권한 등 체크가 필요하면 추가
    conn = get_db()
    rows = conn.execute("SELECT * FROM decision_topics ORDER BY created_at DESC").fetchall()
    conn.close()

    topics = []
    for r in rows:
        topics.append({
            'id': r['id'],
            'author': r['author'],
            'department': r['department'],
            'title': r['title'],
            'content': r['content'],
            'status': r['status'],
            'created_at': r['created_at'],
            'updated_at': r['updated_at']
        })
    return jsonify(topics)

@api_decision_bp.route('/<topic_id>', methods=['GET'])
def get_decision_detail(topic_id):
    """특정 게시글 및 관련 댓글, 첨부파일 반환"""
    conn = get_db()
    topic = conn.execute("SELECT * FROM decision_topics WHERE id = ?", (topic_id,)).fetchone()
    if not topic:
        conn.close()
        return jsonify({"error": "Not found"}), 404

    comments = conn.execute("SELECT * FROM decision_comments WHERE topic_id = ? ORDER BY created_at ASC", (topic_id,)).fetchall()
    attachments = conn.execute("SELECT * FROM decision_attachments WHERE topic_id = ? ORDER BY created_at ASC", (topic_id,)).fetchall()
    conn.close()

    result = {
        'topic': dict(topic),
        'comments': [dict(c) for c in comments],
        'attachments': [dict(a) for a in attachments]
    }
    return jsonify(result)

@api_decision_bp.route('/new', methods=['POST'])
def create_decision():
    """신규 안건 생성 (멀티파트 폼 데이터: title, content, files)"""
    if not session.get('logged_in'):
        return jsonify({"error": "Unauthorized"}), 401

    title = request.form.get('title')
    content = request.form.get('content')
    author = session.get('display_name', 'Unknown')
    department = session.get('department', 'Unknown')

    if not title or not content:
        return jsonify({"error": "Missing title or content"}), 400

    topic_id = str(uuid.uuid4())
    now = datetime.datetime.now().strftime("%Y-%m-%d %H:%M:%S")

    conn = get_db()
    conn.execute(
        "INSERT INTO decision_topics (id, author, department, title, content, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
        (topic_id, author, department, title, content, now, now)
    )

    files = request.files.getlist('files')
    for file in files:
        if file and file.filename:
            filename = secure_filename(file.filename)
            unique_filename = f"dec_{uuid.uuid4().hex[:8]}_{filename}"
            filepath = os.path.join(UPLOAD_FOLDER, unique_filename)
            file.save(filepath)

            ext = filename.rsplit('.', 1)[-1].lower() if '.' in filename else ''
            file_type = 'pdf' if ext == 'pdf' else 'image' if ext in ['png', 'jpg', 'jpeg', 'gif'] else 'other'

            # 여기서 file_url을 /api/download/ 형태로 쓰거나 정적 파일 경로로 씁니다.
            # J-HUB 기존 다운로드 로직 /api/upload/download/<filename> 활용을 위해 파일명만 저장
            file_url = f"/api/uploads/{unique_filename}"

            conn.execute(
                "INSERT INTO decision_attachments (id, topic_id, file_name, file_url, file_type, created_at) VALUES (?, ?, ?, ?, ?, ?)",
                (str(uuid.uuid4()), topic_id, filename, file_url, file_type, now)
            )

    conn.commit()
    conn.close()

    return jsonify({"success": True, "topic_id": topic_id})

@api_decision_bp.route('/<topic_id>/comment', methods=['POST'])
def add_comment(topic_id):
    if not session.get('logged_in'):
        return jsonify({"error": "Unauthorized"}), 401

    data = request.json
    content = data.get('content')
    if not content:
        return jsonify({"error": "Missing content"}), 400

    author = session.get('display_name', 'Unknown')
    comment_id = str(uuid.uuid4())
    now = datetime.datetime.now().strftime("%Y-%m-%d %H:%M:%S")

    conn = get_db()
    conn.execute(
        "INSERT INTO decision_comments (id, topic_id, author, content, created_at) VALUES (?, ?, ?, ?, ?)",
        (comment_id, topic_id, author, content, now)
    )
    conn.commit()
    conn.close()

    return jsonify({"success": True, "comment_id": comment_id, "author": author, "created_at": now})

@api_decision_bp.route('/<topic_id>/status', methods=['POST'])
def update_status(topic_id):
    if not session.get('logged_in'):
        return jsonify({"error": "Unauthorized"}), 401

    # 권한 체크 필요 시 여기에 추가 (예: is_master)

    data = request.json
    new_status = data.get('status')

    if not new_status:
        return jsonify({"error": "Missing status"}), 400

    now = datetime.datetime.now().strftime("%Y-%m-%d %H:%M:%S")

    conn = get_db()
    conn.execute(
        "UPDATE decision_topics SET status = ?, updated_at = ? WHERE id = ?",
        (new_status, now, topic_id)
    )
    conn.commit()
    conn.close()

    return jsonify({"success": True, "status": new_status})
