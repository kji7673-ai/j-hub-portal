from google.cloud import storage
import json

def fix_manifest_status():
    storage_client = storage.Client()
    bucket = storage_client.bucket("jinyang-hub-documents")
    blob = bucket.blob("reports/weekly/uploads/manifest.json")
    
    if not blob.exists():
        print("manifest.json not found in GCS.")
        return
        
    blob.download_to_filename("manifest_temp.json")
    
    with open("manifest_temp.json", "r", encoding="utf-8") as f:
        data = json.load(f)
        
    changed = False
    for item in data:
        if item.get("status") == "승인 대기중":
            item["status"] = "pending"
            changed = True
            
    if changed:
        with open("manifest_temp.json", "w", encoding="utf-8") as f:
            json.dump(data, f, ensure_ascii=False, indent=2)
        blob.upload_from_filename("manifest_temp.json")
        print("Successfully updated manifest.json in GCS (changed '승인 대기중' to 'pending').")
    else:
        print("No changes needed in manifest.json.")

if __name__ == "__main__":
    fix_manifest_status()
