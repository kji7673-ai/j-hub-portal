import json
import os
import sys

portal_dir = "/Users/joongilkim/Desktop/03_업무자료/법규관련/j-hub-portal"
sys.path.append(portal_dir)
sys.path.append(os.path.join(portal_dir, 'scripts'))
os.chdir(portal_dir)

# Override environment BEFORE importing app
os.environ['GCS_BUCKET_NAME'] = 'jinyang-hub-documents'

from app import load_manifest, save_manifest, gcs_bucket
from google.cloud import storage
from scripts.weekly_parser import extract_text_from_image
from dotenv import load_dotenv

load_dotenv()

def main():
    print(f"Loading manifest from GCS... (Bucket: {os.environ.get('GCS_BUCKET_NAME')})")
    manifest = load_manifest()
    
    if not manifest:
        print("Manifest is empty or could not be loaded")
        return
        
    print(f"Loaded {len(manifest)} items from manifest.")
    storage_client = storage.Client()
    
    changed = False
    for item in manifest:
        if not item.get("ocr_text") and not item["filename"].lower().endswith(".pdf"):
            print(f"Extracting for {item['filename']}...")
            
            path = item.get("path")
            
            if not os.path.exists(path):
                print(f"Downloading {item['filename']} from GCS...")
                try:
                    bucket = storage_client.bucket(os.environ.get('GCS_BUCKET_NAME'))
                    blob_path = f"reports/weekly/uploads/{item['filename']}"
                    blob = bucket.blob(blob_path)
                    if blob.exists():
                        os.makedirs(os.path.dirname(path), exist_ok=True)
                        blob.download_to_filename(path)
                    else:
                        print(f"File not found in GCS: {blob_path}")
                        continue
                except Exception as e:
                    print(f"Error downloading {item['filename']}: {e}")
                    continue
                    
            text = extract_text_from_image(path)
            if not text.startswith("[Error]"):
                item["ocr_text"] = text
                item["status"] = "승인완료"
                changed = True
                print(f"Success for {item['filename']}")
            else:
                print(f"Error for {item['filename']}: {text}")
                
    if changed:
        save_manifest(manifest)
        print("Updated manifest.json and synced to GCS.")
    else:
        print("No changes were needed.")

if __name__ == '__main__':
    main()
