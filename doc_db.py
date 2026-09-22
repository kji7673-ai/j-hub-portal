"""
J-Hub 포털 — 업로드된 문서 관리 데이터베이스
직원이 업로드한 회의록/자료의 상태(pending, approved) 및 추출/비교 결과를 저장합니다.
"""
import sqlite3
import os
import datetime

import os
# Cloud Run 환경변수 (deploy_to_cloud_run.sh 에서 설정한 /mnt/gcs_db/edu_data.db) 최우선
if os.getenv('SQLITE_DB_PATH'):
    DB_PATH = os.getenv('SQLITE_DB_PATH')
# 구버전 호환용 (data 폴더)
elif os.path.exists('/mnt/gcs_db/data'):
    DB_PATH = '/mnt/gcs_db/data/edu_data.db'
# 로컬 개발 환경용
else:
    DB_PATH = os.path.join(os.path.dirname(__file__), 'src', 'data', 'edu_data.db')

def get_db():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA journal_mode=TRUNCATE")
    return conn

def init_doc_tables():
    """문서 관리 테이블을 생성합니다. 서버 시작 시 1회 호출."""
    conn = get_db()
    conn.executescript("""
        CREATE TABLE IF NOT EXISTS uploaded_documents (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            original_filename TEXT NOT NULL,
            stored_filename TEXT NOT NULL,
            uploader_username TEXT NOT NULL,
            status TEXT DEFAULT 'pending', -- pending, approved, merged, rejected
            extracted_text TEXT,
            delta_draft TEXT, -- AI가 제안한 변경 사항 (대표이사 인라인 편집 대상)
            uploaded_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP
        );
        CREATE INDEX IF NOT EXISTS idx_doc_status ON uploaded_documents(status);
    """)
    conn.close()

def save_document(original_filename, stored_filename, uploader_username):
    """새로운 문서를 저장합니다."""
    conn = get_db()
    try:
        cursor = conn.execute(
            """INSERT INTO uploaded_documents (original_filename, stored_filename, uploader_username)
               VALUES (?, ?, ?)""",
            (original_filename, stored_filename, uploader_username)
        )
        conn.commit()
        return cursor.lastrowid
    except Exception as e:
        print(f"[doc_db] save_document error: {e}")
        return None
    finally:
        conn.close()

def get_documents_by_status(status):
    """특정 상태의 문서 목록을 반환합니다."""
    conn = get_db()
    try:
        rows = conn.execute(
            "SELECT * FROM uploaded_documents WHERE status = ? ORDER BY uploaded_at DESC", (status,)
        ).fetchall()
        return [dict(r) for r in rows]
    finally:
        conn.close()

def get_document(doc_id):
    conn = get_db()
    try:
        row = conn.execute("SELECT * FROM uploaded_documents WHERE id = ?", (doc_id,)).fetchone()
        return dict(row) if row else None
    finally:
        conn.close()

def update_document_status(doc_id, status, delta_draft=None, extracted_text=None):
    """문서 상태 및 AI 분석 결과를 업데이트합니다."""
    conn = get_db()
    try:
        query = "UPDATE uploaded_documents SET status = ?, updated_at = ?"
        params = [status, datetime.datetime.now().isoformat()]
        if delta_draft is not None:
            query += ", delta_draft = ?"
            params.append(delta_draft)
        if extracted_text is not None:
            query += ", extracted_text = ?"
            params.append(extracted_text)

        query += " WHERE id = ?"
        params.append(doc_id)

        conn.execute(query, tuple(params))
        conn.commit()
        return True
    except Exception as e:
        print(f"[doc_db] update_document_status error: {e}")
        return False
    finally:
        conn.close()
