import os
import subprocess
import pypdf
from db.supabase_client import get_supabase_client

def extract_text_from_pdf(pdf_path: str) -> str:
    try:
        reader = pypdf.PdfReader(pdf_path)
        text_chunks = []
        for page in reader.pages:
            chunk = page.extract_text()
            if chunk:
                text_chunks.append(chunk)
        return "\n".join(text_chunks)
    except Exception as e:
        print(f"[PDF Extract Error] {e}")
        return ""

import base64
import requests
import sys
from dotenv import load_dotenv

load_dotenv()

def extract_text_from_image(image_path: str) -> str:
    try:
        api_key = os.environ.get("GEMINI_API_KEY")
        if not api_key:
            return "[Error] GEMINI_API_KEY is not set."
            
        with open(image_path, "rb") as image_file:
            base64_image = base64.b64encode(image_file.read()).decode('utf-8')
        
        ext = image_path.lower().split('.')[-1]
        mime_type = "image/jpeg"
        if ext in ['png']: mime_type = "image/png"
        elif ext in ['gif']: mime_type = "image/gif"
        elif ext in ['webp']: mime_type = "image/webp"

        url = f"https://generativelanguage.googleapis.com/v1beta/models/gemini-flash-latest:generateContent?key={api_key}"
        headers = {"Content-Type": "application/json"}
        payload = {
            "contents": [
                {
                    "parts": [
                        {"text": "Extract all text from this image accurately. Return only the extracted text without markdown formatting."},
                        {
                            "inline_data": {
                                "mime_type": mime_type,
                                "data": base64_image
                            }
                        }
                    ]
                }
            ]
        }

        response = requests.post(url, headers=headers, json=payload, timeout=30)
        response.raise_for_status()
        result = response.json()
        
        try:
            return result['candidates'][0]['content']['parts'][0]['text'].strip()
        except KeyError:
            return f"[Error] Gemini API 응답 형식 오류: {result}"
            
    except Exception as e:
        print(f"[Image Extract Error] {e}")
        return f"[Error] Gemini API 실패: {str(e)}"

def process_and_save_upload(file_id: str, file_path: str, uploader: str, original_name: str, department: str, week: str):
    """백그라운드에서 파일 파싱 후 DB에 업데이트"""
    print(f"[{file_id}] Background processing started: {file_path}")
    
    extracted_text = ""
    lower_path = file_path.lower()
    
    if lower_path.endswith(".pdf"):
        extracted_text = extract_text_from_pdf(file_path)
    elif lower_path.endswith(('.jpg', '.jpeg', '.png', '.gif', '.bmp', '.webp')):
        extracted_text = extract_text_from_image(file_path)
    else:
        extracted_text = "[지원되지 않는 파일 형식]"

    # 로컬 메타데이터 파일에 OCR 결과 업데이트 (Supabase 탈피)
    import json
    import os
    import datetime

    # manifest.json 경로 계산 (app.py 기준)
    base_dir = os.path.dirname(os.path.dirname(__file__))
    manifest_path = os.path.join(base_dir, 'reports', 'weekly', 'uploads', 'manifest.json')
    
    # 3번 재시도 (파일 락 방지)
    import time
    max_retries = 3
    for attempt in range(max_retries):
        try:
            manifest = []
            if os.path.exists(manifest_path):
                with open(manifest_path, 'r', encoding='utf-8') as f:
                    manifest = json.load(f)
            
            # 대상 찾기 (업로드 시 app.py에서 먼저 생성함)
            found = False
            for entry in manifest:
                if entry.get('id') == file_id:
                    entry['ocr_text'] = extracted_text
                    entry['status'] = 'pending'
                    entry['updated_at'] = datetime.datetime.now().isoformat()
                    found = True
                    break
                    
            if not found:
                # 못 찾았을 경우 새로 추가 (Fall back)
                manifest.append({
                    "id": file_id,
                    "filename": original_name,
                    "uploader": uploader,
                    "department": department,
                    "week": week,
                    "ocr_text": extracted_text,
                    "status": "pending",
                    "timestamp": datetime.datetime.now().isoformat()
                })
                
            # 쓰기
            with open(manifest_path, 'w', encoding='utf-8') as f:
                json.dump(manifest, f, ensure_ascii=False, indent=2)
                
            print(f"[{file_id}] Successfully saved to manifest.json")
            break
        except Exception as e:
            print(f"[{file_id}] Local Manifest Update failed (Attempt {attempt+1}/{max_retries}): {e}")
            if attempt < max_retries - 1:
                time.sleep(1)
            else:
                print(f"[{file_id}] ❌ Manifest Update final failure.")
