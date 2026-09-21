#!/usr/bin/env python3
"""
reparse_4_files.py
파싱 실패한 4개 파일을 Gemini LLM으로 재파싱하여 manifest에 반영합니다.
"""
import os, sys, json, time
sys.path.insert(0, '/Users/joongilkim/Desktop/03_업무자료/J-HUB/j-hub-portal')

MANIFEST_FILE = '/Users/joongilkim/Desktop/03_업무자료/J-HUB/j-hub-portal/reports/weekly/uploads/manifest.json'

# 재파싱 대상 파일 ID
TARGET_IDS = {
    'db49e79f': '359839b1_8.png',   # 전략계획본부
    '1d6d010d': 'bee9766f_13.jpg',  # 삼정건축
    'df96bb0f': '84459f77_15.jpg',  # 도시계획본부
    '9cc60d6c': '10125903_25.jpg',  # 도시개발본부(1소)
}

def main():
    import importlib.util
    script_path = '/Users/joongilkim/Desktop/03_업무자료/J-HUB/j-hub-portal/scripts/parse_to_template.py'
    spec = importlib.util.spec_from_file_location("parse_to_template", script_path)
    parser_module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(parser_module)

    with open(MANIFEST_FILE, 'r', encoding='utf-8') as f:
        manifest = json.load(f)

    updated = 0
    for idx, item in enumerate(manifest):
        item_id = item.get('id', '')
        if item_id not in TARGET_IDS:
            continue

        fname = TARGET_IDS[item_id]
        ocr_text = item.get('ocr_text') or item.get('text', '')
        if not ocr_text.strip():
            print(f'⚠️  [{fname}] OCR 텍스트 없음 — 건너뜀')
            continue

        print(f'🔄 [{fname}] 재파싱 중... (OCR 길이={len(ocr_text)})')
        try:
            parsed = parser_module.parse_with_gemini_vlm(ocr_text, item.get('original_name', fname))
            if 'error' not in parsed:
                manifest[idx]['parsed_data'] = parsed
                ptype = parsed.get('type', '?')
                sr = len(parsed.get('schedule_rows', []))
                pr = len(parsed.get('project_rows', []))
                mr = len(parsed.get('meeting_rows', []))
                print(f'   ✅ 성공: type={ptype}, schedule={sr}, project={pr}, meeting={mr}')
                updated += 1
            else:
                print(f'   ❌ 파싱 실패: {parsed.get("error")}')
        except Exception as e:
            print(f'   ❌ 오류: {e}')

        time.sleep(2)  # API 속도 제한 방지

    if updated > 0:
        with open(MANIFEST_FILE, 'w', encoding='utf-8') as f:
            json.dump(manifest, f, ensure_ascii=False, indent=2)
        print(f'\n✅ manifest.json 저장 완료 ({updated}개 업데이트)')
    else:
        print('\n⚠️  업데이트된 항목 없음')

if __name__ == '__main__':
    main()
