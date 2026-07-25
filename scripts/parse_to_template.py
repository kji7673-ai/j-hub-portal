#!/usr/import/env python3
"""
parse_to_template.py
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
승인 완료된 OCR 텍스트를 LLM(Gemini)을 사용하여 정형화된 JSON 데이터로 변환합니다.
이 데이터는 프론트엔드에서 템플릿(표 형태)을 렌더링하는 데 사용됩니다.
"""

import os
import json
import time
import requests
from dotenv import load_dotenv

load_dotenv()

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
PROJECT_ROOT = os.path.join(BASE_DIR, '..')
MANIFEST_FILE = os.path.join(PROJECT_ROOT, 'reports', 'weekly', 'uploads', 'manifest.json')

def parse_text_with_gemini(text: str, filename: str) -> dict:
    """Gemini API를 호출하여 OCR 텍스트를 JSON 스키마로 구조화"""
    api_key = os.environ.get("GEMINI_API_KEY")
    if not api_key:
        print("[Error] GEMINI_API_KEY is not set.")
        return {"error": "API Key missing"}

    # Gemini 1.5 Flash 사용
    url = f"https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent?key={api_key}"
    headers = {"Content-Type": "application/json"}
    
    prompt = f"""
다음은 건축/도시계획 업무 주간보고서의 OCR 텍스트입니다. (파일명: {filename})
이 텍스트를 분석하여 아래 JSON 스키마 중 하나에 맞게 정형화된 데이터를 배열로 추출해주세요.
절대로 마크다운 코드블록(```json)을 씌우지 말고, 순수한 JSON 객체 문자열만 응답하세요.

[요구사항]
1. 내용이 '회의 안건'이나 '조치 현황'에 가깝다면 "type": "meeting" 스키마 사용
2. 내용이 '진행 프로젝트'나 '주간 업무 계획'에 가깝다면 "type": "schedule" 스키마 사용
3. 항목이 여러 개면 rows 배열에 여러 개 추가.

[스키마 구조]
{{
  "type": "schedule", // 또는 "meeting" (회의록인 경우)
  "html_table": "<table class='custom-table'><thead>...</thead><tbody>...</tbody></table>"
}}

[HTML 작성 지침]
1. 원본 이미지 표에 있는 모든 열(Column) 개수와 이름(Header)을 100% 동일하게 반영할 것.
2. 병합된 셀(colspan, rowspan)이 있다면 반드시 HTML 태그에 반영하여 원본 모양을 그대로 구현할 것.
3. 표 안의 텍스트 줄바꿈은 <br> 태그로 처리할 것.
4. CSS 스타일이나 width 등은 지정하지 말고, 구조적 태그(table, thead, tbody, tr, th, td)만 사용할 것.

[OCR 텍스트 원문]
{text}
"""

    payload = {
        "contents": [{"parts": [{"text": prompt}]}],
        "generationConfig": {
            "temperature": 0.1,
            "responseMimeType": "application/json"
        }
    }

    try:
        response = requests.post(url, headers=headers, json=payload, timeout=30)
        response.raise_for_status()
        result = response.json()
        content = result['candidates'][0]['content']['parts'][0]['text'].strip()
        
        # 안전한 JSON 파싱
        return json.loads(content)
        
    except Exception as e:
        print(f"[Gemini API Error] {e}")
        return {"error": str(e), "raw": text}


def run_parsing(dry_run=False):
    if not os.path.exists(MANIFEST_FILE):
        print("⚠️ manifest.json이 존재하지 않습니다.")
        return

    with open(MANIFEST_FILE, 'r', encoding='utf-8') as f:
        try:
            manifest = json.load(f)
        except json.JSONDecodeError:
            print("⚠️ manifest.json 파싱 실패.")
            return

    updated_count = 0
    for idx, item in enumerate(manifest):
        if item.get('status') == 'approved' and item.get('ocr_text'):
            parsed_data = item.get('parsed_data', {})
            # Re-parse if no parsed_data, if it has an error, or if it's missing the new 'html_table' field
            if not parsed_data or 'error' in parsed_data or 'html_table' not in parsed_data:
                print(f"🔄 파싱 시작: [{item.get('id')}] {item.get('original_name')}")
                
                if dry_run:
                    print("  [DRY-RUN] API 호출 스킵")
                    continue
                    
                parsed = parse_text_with_gemini(item['ocr_text'], item.get('original_name', ''))
                if "error" not in parsed:
                    manifest[idx]['parsed_data'] = parsed
                    updated_count += 1
                    print(f"  ✅ 파싱 성공 (type: {parsed.get('type')})")
                else:
                    print(f"  ❌ 파싱 실패: {parsed.get('error')}")
                
                # API Limit 방지
                time.sleep(1)

    if updated_count > 0 and not dry_run:
        with open(MANIFEST_FILE, 'w', encoding='utf-8') as f:
            json.dump(manifest, f, ensure_ascii=False, indent=2)
        print(f"\n✅ 총 {updated_count}건의 텍스트가 정형화(JSON) 되어 manifest.json에 저장되었습니다.")
    else:
        print("\n✅ 새로 파싱할 승인된 항목이 없거나 dry-run 모드입니다.")

if __name__ == "__main__":
    import sys
    dry_run = '--dry-run' in sys.argv
    run_parsing(dry_run)
