import json, time, os, sys
sys.path.append("/Users/joongilkim/Desktop/03_업무자료/법규관련/j-hub-portal")
sys.path.append("/Users/joongilkim/Desktop/03_업무자료/법규관련/j-hub-portal/scripts")
from scripts.weekly_parser import extract_text_from_image

os.system("gcloud storage cp gs://jinyang-hub-documents/reports/weekly/uploads/manifest.json .")

with open("manifest.json", "r") as f:
    manifest = json.load(f)

changed = False
for item in manifest:
    if not item.get("ocr_text") and not item["filename"].lower().endswith(".pdf"):
        print(f"Processing {item['filename']}...")
        os.system(f"gcloud storage cp gs://jinyang-hub-documents/{item['path']} .")
        fname = os.path.basename(item['path'])
        if os.path.exists(fname):
            text = extract_text_from_image(fname)
            if not text.startswith("[Error]"):
                item["ocr_text"] = text
                item["status"] = "승인 대기중"
                changed = True
                print("Success")
            else:
                print("Error:", text)
            time.sleep(4.5)

if changed:
    with open("manifest.json", "w") as f:
        json.dump(manifest, f, ensure_ascii=False, indent=2)
    os.system("gcloud storage cp manifest.json gs://jinyang-hub-documents/reports/weekly/uploads/manifest.json")
    print("Done and uploaded!")
else:
    print("No changes made.")
