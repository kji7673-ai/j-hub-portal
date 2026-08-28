import os
import json
from google.cloud import storage

def main():
    client = storage.Client()
    bucket = client.bucket(os.getenv("GCS_BUCKET_NAME", "jinyang-hub-documents"))
    blob = bucket.blob("reports/weekly/uploads/manifest.json")
    if blob.exists():
        data = json.loads(blob.download_as_text())
        with open("manifest_live.json", "w", encoding="utf-8") as f:
            json.dump(data, f, ensure_ascii=False, indent=2)
        print("Downloaded manifest_live.json")
    else:
        print("Not found")

if __name__ == '__main__':
    main()
