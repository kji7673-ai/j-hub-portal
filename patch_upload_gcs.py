import re

with open('app.py', 'r') as f:
    content = f.read()

# Replace upload to GCS API
upload_pattern = r"if gcs_bucket and not os.path.exists\(\"/mnt/gcs_db\"\):.*?print\(f\"GCS upload error: \{e\}\"\)\n"
new_upload = """    is_cloud_run = os.environ.get('K_SERVICE') is not None
    if gcs_bucket and is_cloud_run:
        try:
            from google.cloud import storage
            storage_client = storage.Client()
            bucket = storage_client.bucket(gcs_bucket)
            blob = bucket.blob(f"reports/weekly/uploads/{week_folder}/{safe_name}")
            blob.upload_from_filename(save_path)
        except Exception as e:
            print(f"GCS upload error: {e}")
"""
content = re.sub(upload_pattern, new_upload, content, flags=re.DOTALL)

with open('app.py', 'w') as f:
    f.write(content)

print("Upload Patch applied.")
