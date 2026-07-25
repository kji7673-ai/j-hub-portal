import json
import os
from google.cloud import storage

gcs_bucket = "jyeng-ai-jhub-uploads"
client = storage.Client()
bucket = client.bucket(gcs_bucket)
blob = bucket.blob("reports/weekly/uploads/manifest.json")

if blob.exists():
    manifest_str = blob.download_as_text()
    manifest = json.loads(manifest_str)
    
    changed = False
    for item in manifest:
        if item.get("ocr_text") and "[Error] OPENAI_API_KEY is not set." in item.get("ocr_text", ""):
            item["ocr_text"] = ""
            changed = True
            print(f"Cleared error for {item.get('filename')}")
            
    if changed:
        blob.upload_from_string(json.dumps(manifest, ensure_ascii=False, indent=2), content_type="application/json")
        print("Updated manifest in GCS.")
    else:
        print("No errors found.")
else:
    print("Manifest not found on GCS.")
