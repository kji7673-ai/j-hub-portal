import json
import re

with open("manifest_current.json", "rb") as f:
    content = f.read().decode('utf-8', errors='ignore')

# Find the first valid array end
match = re.search(r'\}\s*\]', content)
if match:
    valid_content = content[:match.end()]
    try:
        data = json.loads(valid_content)
        with open("manifest_current.json", "w", encoding="utf-8") as f:
            json.dump(data, f, ensure_ascii=False, indent=2)
        print("Fixed manifest_current.json successfully.")
        print("Departments found:", set(item.get('department') for item in data))
    except Exception as e:
        print("Still error:", e)
else:
    print("Could not find }]")
