import re

with open('app.py', 'r') as f:
    content = f.read()

# Replace load_manifest
load_manifest_pattern = r"def load_manifest\(\):.*?return \[\]\n"
new_load_manifest = """def load_manifest():
    import os, json
    # Cloud Run 환경이거나 GCS_BUCKET_NAME이 명시적으로 설정된 경우 항상 GCS API 사용
    is_cloud_run = os.environ.get('K_SERVICE') is not None
    use_gcs_api = is_cloud_run and gcs_bucket
    
    if use_gcs_api:
        try:
            from google.cloud import storage
            storage_client = storage.Client()
            bucket = storage_client.bucket(gcs_bucket)
            blob = bucket.blob("reports/weekly/uploads/manifest.json")
            if blob.exists():
                return json.loads(blob.download_as_string())
            else:
                return []
        except Exception as e:
            print(f"GCS manifest load error: {e}")
            return []
    else:
        # 로컬 환경
        if os.path.exists(MANIFEST_FILE):
            with open(MANIFEST_FILE, 'r', encoding='utf-8', errors='replace') as f:
                try:
                    return json.load(f)
                except json.JSONDecodeError:
                    return []
        return []
"""
content = re.sub(load_manifest_pattern, new_load_manifest, content, flags=re.DOTALL)

# Replace save_manifest
save_manifest_pattern = r"def save_manifest\(data\):.*?print\(f\"GCS manifest save error: \{e\}\"\)\n"
new_save_manifest = """def save_manifest(data):
    import os, json
    
    is_cloud_run = os.environ.get('K_SERVICE') is not None
    use_gcs_api = is_cloud_run and gcs_bucket
    
    if use_gcs_api:
        try:
            from google.cloud import storage
            storage_client = storage.Client()
            bucket = storage_client.bucket(gcs_bucket)
            blob = bucket.blob("reports/weekly/uploads/manifest.json")
            
            # GCS에 직접 업로드 (디스크 안 거침)
            blob.upload_from_string(
                data=json.dumps(data, ensure_ascii=False, indent=2),
                content_type='application/json'
            )
            print("Successfully saved manifest to GCS via API.")
        except Exception as e:
            print(f"GCS manifest save error: {e}")
    else:
        # 로컬 환경 저장 로직
        os.makedirs(os.path.dirname(MANIFEST_FILE), exist_ok=True)
        import fcntl
        with open(MANIFEST_FILE, 'w', encoding='utf-8') as f:
            try:
                fcntl.flock(f, fcntl.LOCK_EX)
                json.dump(data, f, ensure_ascii=False, indent=2)
                fcntl.flock(f, fcntl.LOCK_UN)
            except Exception as e:
                print(f"Local file lock error: {e}")
                json.dump(data, f, ensure_ascii=False, indent=2)
"""
content = re.sub(save_manifest_pattern, new_save_manifest, content, flags=re.DOTALL)

with open('app.py', 'w') as f:
    f.write(content)

print("Patch applied.")
