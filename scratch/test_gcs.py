from google.cloud import storage
import os
import json

def test_load_manifest():
    gcs_bucket = os.environ.get("GCS_BUCKET_NAME", "jinyang-hub-documents")
    storage_client = storage.Client()
    bucket = storage_client.bucket(gcs_bucket)
    blob = bucket.blob("reports/weekly/uploads/manifest.json")
    print("exists?", blob.exists())
    
    if blob.exists():
        blob.download_to_filename("manifest_test_download.json")
        with open("manifest_test_download.json", "r", encoding="utf-8") as f:
            data = json.load(f)
            # count extracted
            extracted = sum(1 for x in data if x.get("ocr_text"))
            print("Extracted count:", extracted)
            # Find item 1 and 2 to see their status
            print("Item 1 status:", [x for x in data if "7f0bfe26_1" in x.get("filename")][0].get("status"))

if __name__ == "__main__":
    test_load_manifest()
