import os
import json
import datetime
from flask import Blueprint, render_template, request, jsonify
import google.generativeai as genai

# These functions are imported from app.py at runtime to avoid circular imports if necessary, 
# but it's better to import them directly here if they are global

api_knowledge_bp = Blueprint('api_knowledge', __name__)


def _raw_load_kdb():
    from app import get_gcs_client, gcs_bucket

    is_cloud_run = os.environ.get('K_SERVICE') is not None
    use_gcs_api = is_cloud_run and bool(gcs_bucket)

    if use_gcs_api:
        try:
            storage_client = get_gcs_client()
            bucket = storage_client.bucket(gcs_bucket)
            blob = bucket.blob("knowledge_db.json")
            if blob.exists():
                return json.loads(blob.download_as_string())
        except Exception as e:
            print(f"GCS load error: {e}")
            pass
            
    # Fallback local
    local_path = os.path.join(os.path.dirname(os.path.dirname(__file__)), 'src', 'data', 'knowledge_db.json')
    if os.path.exists(local_path):
        with open(local_path, 'r', encoding='utf-8') as f:
            try:
                return json.load(f)
            except:
                return []
    return []


def load_kdb():
    from app import get_cached_data

    return get_cached_data("knowledge_db", _raw_load_kdb)


def _raw_load_master_legal():
    from app import get_gcs_client, gcs_bucket

    is_cloud_run = os.environ.get('K_SERVICE') is not None
    use_gcs_api = is_cloud_run and bool(gcs_bucket)
    
    master_data = ""
    if use_gcs_api:
        try:
            storage_client = get_gcs_client()
            bucket = storage_client.bucket(gcs_bucket)
            # Try JSON first
            blob = bucket.blob("legal_base.json")
            if blob.exists():
                return blob.download_as_string().decode('utf-8')
            # Try CSV
            blob_csv = bucket.blob("legal_base.csv")
            if blob_csv.exists():
                return blob_csv.download_as_string().decode('utf-8')
        except Exception as e:
            print(f"Master legal GCS load error: {e}")
            pass
            
    # Fallback local
    local_json = os.path.join(os.path.dirname(os.path.dirname(__file__)), 'src', 'data', 'legal_base.json')
    local_csv = os.path.join(os.path.dirname(os.path.dirname(__file__)), 'src', 'data', 'legal_base.csv')
    if os.path.exists(local_json):
        with open(local_json, 'r', encoding='utf-8') as f:
            return f.read()
    if os.path.exists(local_csv):
        with open(local_csv, 'r', encoding='utf-8') as f:
            return f.read()
    return ""


def load_master_legal():
    from app import get_cached_data

    return get_cached_data("master_legal", _raw_load_master_legal)


@api_knowledge_bp.route('/knowledge')
def serve_knowledge():
    kdb = load_kdb()
    # Extract all unique tags
    all_tags = set()
    for item in kdb:
        for tag in item.get('tags', []):
            all_tags.add(tag)
    
    tags = sorted(list(all_tags))
    return render_template('knowledge.html', active_tab='knowledge', kdb=kdb, tags=tags)

@api_knowledge_bp.route('/api/knowledge/chat', methods=['POST'])
def knowledge_chat():
    data = request.get_json()
    question = data.get('question', '')
    if not question:
        return jsonify({"error": "No question provided"}), 400
        
    kdb = load_kdb()
    
    # We will pass a compressed version of KDB to the AI
    # Only title, date, and tags to save tokens, up to 100 recent items
    context_items = []
    for item in kdb[:150]:
        context_items.append(f"[{item.get('date', '')}] {item.get('title', '')} (Tags: {', '.join(item.get('tags', []))})")
    
    context_str = "\\n".join(context_items)
    
    prompt = f"""당신은 설계사무소의 사내 법규/지침 전문 AI 비서입니다.
다음은 사내 지식DB에 누적된 최근 법규 및 업계 동향 기사 목록입니다.

[지식DB 컨텍스트]
{context_str}

사용자의 질문: "{question}"

위 컨텍스트를 바탕으로 답변을 작성해주세요. 컨텍스트에 없는 내용은 "사내 지식DB 최신 내역에서는 해당 내용을 찾을 수 없습니다"라고 정직하게 답변하세요.
관련 기사 제목이 있다면 답변에 포함하여 근거를 제시해주세요. 포맷은 마크다운을 사용하여 깔끔하게 작성하세요.
"""

    try:
        genai.configure(api_key=os.environ.get("GEMINI_API_KEY"))
        model = genai.GenerativeModel("gemini-flash-latest")
        response = model.generate_content(prompt)
        return jsonify({"answer": response.text})
    except Exception as e:
        return jsonify({"error": str(e)}), 500
