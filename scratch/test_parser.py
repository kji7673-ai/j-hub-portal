import json
from parse_to_template import _parse_item

with open('reports/weekly/uploads/manifest.json', 'r') as f:
    manifest = json.load(f)

# Pick an item that is approved
item_to_test = next((item for item in manifest if item.get('status') == 'approved' and item.get('ocr_text')), None)

if item_to_test:
    # clear parsed data to force reparse
    item_to_test['parsed_data'] = {}
    print(f"Testing item: {item_to_test.get('original_name')}")
    # We will call _parse_item manually
    # But wait, _parse_item is a nested function inside run_parsing!
