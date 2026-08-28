#!/usr/bin/env python3
"""
parse_to_template.py
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
승인 완료된 OCR 텍스트를 LLM(Gemini)을 사용하여 정형화된 JSON 데이터로 변환합니다.
"""

import os
import json
import time
import base64
from dotenv import load_dotenv

load_dotenv()

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
PROJECT_ROOT = os.path.join(BASE_DIR, '..')
MANIFEST_FILE = os.path.join(PROJECT_ROOT, 'reports', 'weekly', 'uploads', 'manifest.json')
GCS_BUCKET = os.environ.get('GCS_BUCKET_NAME', 'jinyang-hub-documents')

def get_image_base64(path):
    if not GCS_BUCKET:
        return ""
    try:
        from google.cloud import storage
        storage_client = storage.Client()
        bucket = storage_client.bucket(GCS_BUCKET)
        blob = bucket.blob(path)
        img_bytes = blob.download_as_bytes()
        return base64.b64encode(img_bytes).decode('utf-8')
    except Exception as e:
        print(f"[Warn] Failed to fetch image from GCS ({GCS_BUCKET}/{path}): {e}")
        return ""

def parse_with_gemini_vlm(ocr_text: str, filename: str, path: str = None) -> dict:
    prompt = f"""
다음은 주간업무보고에 사용되는 부서별/팀별 현황 이미지와 OCR 텍스트입니다. (파일명: {filename})
아래의 [스키마 구조]에 맞추어 JSON 형식으로만 추출해주세요.
절대로 마크다운 코드블록(```json)을 씌우지 말고, 순수한 JSON 객체 문자열만 응답하세요.

[요구사항]
1. [가장 중요 - 색상 태그 엄격 적용] 이미지에서 **오직 육안으로 명백하게 붉은색(Red) 계열로 칠해진 글씨만** `<span style="color:red">내용</span>` 처럼 HTML 태그로 감싸서 출력할 것. 내용이 중요해 보이거나 굵은 글씨(Bold)라고 해서 임의로 태그를 추가하는 것은 절대 금지(Color Hallucination 방지). 원본 이미지에 붉은색 글씨가 없다면 절대 태그를 사용하지 마세요.
2. [가장 중요 - 열(Column) 경계 엄수] 표의 세로 경계선을 절대 넘지 말 것. 특히 '고려 사항' 열과 '향후 진행방향' 열의 텍스트를 절대로 섞거나 병합하지 마세요. 각 칸에 해당하는 내용만 정확히 해당 JSON 키(considerations, future_plans)에 넣어야 합니다.
3. 한 이미지 내에 여러 종류의 표(주간업무, 회의록, 계약현황)가 동시에 존재할 수 있습니다. 해당하는 표가 있다면 빠짐없이 추출하여 `schedule_rows`, `meeting_rows`, `contract_rows` 배열 중 알맞은 곳에 넣으세요.
4. OCR 텍스트와 이미지를 대조하여 **단 하나의 행(row)이나 부서명(예: 디자인 본부 1소, 2소 등)도 절대로 누락하지 말고 모두 추출**해야 합니다. 데이터 누락은 치명적인 오류입니다.
5. 장안1구역 설계 계약건 등 **계약 현황**에 대한 별도 표나 텍스트가 있을 경우 반드시 `contract_rows`에 추출하세요.

[스키마 구조]
{{
  "type": "mixed",
  "schedule_rows": [
    {{
      "team": "팀명 (없으면 소속 본부명, 예: 디자인 본부 1소)",
      "no": "순번 (없으면 번호 매기기)",
      "category": "구분 (진행/중점추진/검토/관리/중단 등)",
      "project_name": "프로젝트명",
      "normalized_project_name": "특수기호, 공백, 구역/지구 단어 등을 제거한 핵심 고유명사 (예: 태평24, 신길역세권, 당산1 등)",
      "stakeholders": "발주처/시공사 등",
      "main_tasks": "주요 업무 내용",
      "considerations": "고려사항 또는 리스크",
      "future_plans": "향후 진행방향 및 계획",
      "note": "비고",
      "progress": "진행현황 (인가/실시/심의 등, 없으면 빈칸)"
    }}
  ],
  "meeting_rows": [
    {{
      "project_name": "프로젝트명",
      "normalized_project_name": "핵심 고유명사",
      "date_place": "일시 및 장소",
      "attendees": "참석자",
      "agenda": "주요 안건",
      "contents": "회의 내용 및 논의사항",
    }}
  ],
  "contract_rows": [
    {{
      "project_name": "프로젝트명 (예: 장안1구역)",
      "contract_date": "계약일 (없으면 빈칸)",
      "contract_amount": "계약금액 (없으면 빈칸)",
      "counterparty": "발주처/계약상대방",
      "contract_details": "계약 주요 내용 및 조건",
      "note": "비고"
    }}
  ]
}}

[참고용 OCR 텍스트 (시각적 구조는 반드시 이미지를 우선하여 판단할 것)]
{ocr_text}
"""
    try:
        import requests

        api_key = os.environ.get('GEMINI_API_KEY')
        if not api_key:
            return {"error": "GEMINI_API_KEY is not set", "raw": ocr_text}

        url = f"https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash:generateContent?key={api_key}"
        headers = {"Content-Type": "application/json"}

        parts = [{"text": prompt}]
        if path:
            base64_image = get_image_base64(path)
            if base64_image:
                ext = path.rsplit('.', 1)[-1].lower()
                mime_type = "image/jpeg" if ext in ['jpg', 'jpeg'] else "image/png"
                parts.insert(0, {
                    "inline_data": {
                        "mime_type": mime_type,
                        "data": base64_image
                    }
                })

        payload = {
            "contents": [
                {
                    "parts": parts
                }
            ],
            "generationConfig": {
                "temperature": 0.0,
                "responseMimeType": "application/json"
            }
        }

        response = requests.post(url, headers=headers, json=payload, timeout=90)
        response.raise_for_status()
        result = response.json()

        content = result['candidates'][0]['content']['parts'][0]['text'].strip()

        if content.startswith('```json'):
            content = content[7:]
        elif content.startswith('```'):
            content = content[3:]
        if content.endswith('```'):
            content = content[:-3]
        content = content.strip()

        return json.loads(content)

    except requests.exceptions.RequestException as e:
        print(f"[Gemini API Error] {e}")
        if hasattr(e, 'response') and e.response is not None:
            print(f"Response: {e.response.text}")
        return {"error": str(e), "raw": ocr_text}
    except Exception as e:
        print(f"[Parsing Error] {e}")
        return {"error": str(e), "raw": ocr_text}

def verify_and_correct_with_gemini_vlm(parsed_json: dict, ocr_text: str, filename: str, path: str = None) -> dict:
    prompt = f"""
다음은 1차적으로 추출된 주간업무보고 JSON 데이터입니다. (파일명: {filename})
제공된 이미지 원본과 대조하여 고유명사 오타(예: '송림' -> '송월', '신림8' -> '신림8구역' 등)나 누락된 항목이 없는지 최종 교차 검증하고 교정(Self-Correction)해주세요.
오타나 누락이 발견되면 JSON을 수정하여 반환하고, 수정할 내용이 없으면 원본 그대로 반환해주세요.
절대로 마크다운 코드블록(```json)을 씌우지 말고, 순수한 JSON 객체 문자열만 응답하세요.

[1차 추출된 JSON 데이터]
{json.dumps(parsed_json, ensure_ascii=False, indent=2)}

[요구사항]
1. 이미지 내의 텍스트(특히 프로젝트명, 지역명, 발주처 등 고유명사)와 JSON의 `project_name`, `normalized_project_name`이 정확히 일치하는지 시각적으로 집중 검증하세요. (예: 인천 송월 재개발이 송림 재개발로 오타가 났는지 확인)
2. 각 항목이 누락되거나 다른 열(예: main_tasks, considerations, future_plans)끼리 내용이 섞이지 않았는지 교정하세요.
3. 스키마 구조(type, schedule_rows, meeting_rows)는 완벽하게 그대로 유지해야 합니다.
"""
    try:
        import requests
        api_key = os.environ.get('GEMINI_API_KEY')
        if not api_key:
            return parsed_json

        url = f"https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash:generateContent?key={api_key}"
        headers = {"Content-Type": "application/json"}

        parts = [{"text": prompt}]
        if path:
            base64_image = get_image_base64(path)
            if base64_image:
                ext = path.rsplit('.', 1)[-1].lower()
                mime_type = "image/jpeg" if ext in ['jpg', 'jpeg'] else "image/png"
                parts.insert(0, {
                    "inline_data": {
                        "mime_type": mime_type,
                        "data": base64_image
                    }
                })

        payload = {
            "contents": [{"parts": parts}],
            "generationConfig": {
                "temperature": 0.0,
                "responseMimeType": "application/json"
            }
        }

        response = requests.post(url, headers=headers, json=payload, timeout=90)
        response.raise_for_status()
        result = response.json()

        content = result['candidates'][0]['content']['parts'][0]['text'].strip()

        if content.startswith('```json'): content = content[7:]
        elif content.startswith('```'): content = content[3:]
        if content.endswith('```'): content = content[:-3]
        content = content.strip()

        return json.loads(content)

    except Exception as e:
        print(f"[Verification Error] {e}")
        return parsed_json # 에러 발생시 원본 그대로 반환

def run_parsing(dry_run=False, force_reparse=False):
    if not os.path.exists(MANIFEST_FILE):
        print("⚠️ manifest.json이 존재하지 않습니다.")
        return

    with open(MANIFEST_FILE, 'r', encoding='utf-8', errors='replace') as f:
        try:
            manifest = json.load(f)
        except json.JSONDecodeError:
            print("⚠️ manifest.json 파싱 실패.")
            return

    updated_count = 0

    def _parse_item(idx, item):
        parsed_data = item.get('parsed_data', {})
        needs_parse = force_reparse or not parsed_data or 'error' in parsed_data or ('schedule_rows' not in parsed_data and 'meeting_rows' not in parsed_data and 'rows' not in parsed_data) or 'html_table' in parsed_data

        if needs_parse:
            print(f"🔄 파싱 시작 (VLM): [{item.get('id')}] {item.get('original_name')}")
            if dry_run:
                return idx, {"dry_run": True}

            ocr_text = item.get('ocr_text', '')
            original_name = item.get('original_name', '')
            path = item.get('path', '')

            max_retries = 2
            parsed = None
            for attempt in range(max_retries + 1):
                parsed = parse_with_gemini_vlm(ocr_text, original_name, path)
                if "error" in parsed:
                    print(f"  ❌ [Retry {attempt}] API 에러: {parsed.get('error')}")
                    time.sleep(2)
                    continue

                # [Auto-Healer] 누락 방지 교차 검증 (Cross-validation)
                missing = False
                parsed_str = json.dumps(parsed, ensure_ascii=False)
                critical_keywords = ["디자인 본부 1소", "디자인 본부 2소", "디자인본부", "경영관리"]
                for keyword in critical_keywords:
                    if keyword in ocr_text and keyword not in parsed_str:
                        missing = True
                        print(f"  ❌ [Auto-Healer] 중요 부서명 '{keyword}' 누락 감지됨! 재시도 중... ({attempt+1}/{max_retries+1})")
                        break

                if missing and attempt < max_retries:
                    time.sleep(2)
                    continue

                # --- [Self-Correction: 2차 검증(VLM) 로직 추가] ---
                print(f"  🔍 [Self-Correction] {item.get('original_name')} 교차 검증 중...")
                parsed = verify_and_correct_with_gemini_vlm(parsed, ocr_text, original_name, path)

                break # 통과

            return idx, parsed
        return idx, None

    items_to_parse = []
    for idx, item in enumerate(manifest):
        if item.get('status') == 'approved' and item.get('ocr_text'):
            items_to_parse.append((idx, item))

    if items_to_parse:
        import concurrent.futures
        with concurrent.futures.ThreadPoolExecutor(max_workers=10) as executor:
            futures = [executor.submit(_parse_item, idx, item) for idx, item in items_to_parse]
            for future in concurrent.futures.as_completed(futures):
                try:
                    idx, parsed = future.result()
                    if parsed:
                        if dry_run:
                            print("  [DRY-RUN] API 호출 스킵")
                        else:
                            if "error" not in parsed:
                                manifest[idx]['parsed_data'] = parsed
                                updated_count += 1
                                print(f"  ✅ 파싱 성공 (type: {parsed.get('type')})")
                            else:
                                print(f"  ❌ 파싱 실패: {parsed.get('error')}")
                except Exception as e:
                    print(f"  ❌ 병렬 파싱 예외 발생: {e}")

    if updated_count > 0 and not dry_run:
        with open(MANIFEST_FILE, 'w', encoding='utf-8') as f:
            json.dump(manifest, f, ensure_ascii=False, indent=2)

        # Sync to GCS
        if GCS_BUCKET:
            try:
                from google.cloud import storage
                storage_client = storage.Client()
                bucket = storage_client.bucket(GCS_BUCKET)
                blob = bucket.blob("reports/weekly/uploads/manifest.json")
                blob.upload_from_filename(MANIFEST_FILE)
                print(f"✅ GCS({GCS_BUCKET})에 manifest.json 동기화 완료.")
            except Exception as e:
                print(f"⚠️ GCS 동기화 실패: {e}")

        print(f"\n✅ 총 {updated_count}건의 텍스트가 정형화(JSON) 되어 manifest.json에 저장되었습니다.")
    else:
        print("\n✅ 새로 파싱할 승인된 항목이 없거나 dry-run 모드입니다.")

if __name__ == "__main__":
    import sys
    dry_run = '--dry-run' in sys.argv
    force_reparse = '--force' in sys.argv
    run_parsing(dry_run, force_reparse)
