import json
import sys
sys.path.append('scripts')
from parse_to_template import verify_and_correct_with_gemini_vlm

with open('reports/weekly/uploads/manifest.json', 'r') as f:
    manifest = json.load(f)

item = next((i for i in manifest if i.get('status') == 'approved' and i.get('parsed_data')), None)
if item:
    print(f"Testing item: {item.get('original_name')}")
    # Introduce a typo in the parsed data for testing
    if 'schedule_rows' in item['parsed_data'] and item['parsed_data']['schedule_rows']:
        item['parsed_data']['schedule_rows'][0]['project_name'] = '테스트 오타 구역'

    corrected = verify_and_correct_with_gemini_vlm(item['parsed_data'], item.get('ocr_text', ''), item.get('original_name', ''), item.get('path', ''))

    print("\n[Corrected Output]")
    print(json.dumps(corrected, ensure_ascii=False, indent=2))
