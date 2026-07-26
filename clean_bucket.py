import os
from google.cloud import storage
import json

gcs_bucket = 'jinyang-hub-documents'

def clean_bucket():
    storage_client = storage.Client()
    bucket = storage_client.bucket(gcs_bucket)
    
    # Empty manifest
    blob = bucket.blob("reports/weekly/uploads/manifest.json")
    blob.upload_from_string("[]", content_type="application/json")
    print("Manifest reset to []")
    
    # Delete all other files in uploads folder
    blobs = bucket.list_blobs(prefix="reports/weekly/uploads/")
    for b in blobs:
        if b.name != "reports/weekly/uploads/manifest.json":
            b.delete()
            print(f"Deleted {b.name}")
            
if __name__ == "__main__":
    clean_bucket()
