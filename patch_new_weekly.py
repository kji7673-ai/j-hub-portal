import re

with open('app.py', 'r') as f:
    content = f.read()

# Replace new_weekly_session logic to WIPE EVERYTHING
wipe_pattern = r"def new_weekly_session\(\):.*?return jsonify\(\{\"success\": True, \"message\": \"이번 주.*?\}\)\n"
new_wipe = """def new_weekly_session():
    if not session.get('logged_in') or not session.get('is_master'):
        return jsonify({"success": False, "message": "대표이사 권한이 필요합니다."}), 401

    try:
        # 완전히 백지화
        save_manifest([])
        
        # GCS API를 통한 삭제 (모든 uploads 하위 파일 삭제)
        if gcs_bucket:
            try:
                from google.cloud import storage
                storage_client = storage.Client()
                bucket = storage_client.bucket(gcs_bucket)
                blobs = bucket.list_blobs(prefix="reports/weekly/uploads/")
                for blob in blobs:
                    if blob.name != "reports/weekly/uploads/manifest.json":
                        blob.delete()
            except Exception as e:
                print(f"GCS wipe error: {e}")

        # 로컬 폴더도 완전히 비움
        upload_dir = UPLOAD_DIR
        import shutil, os
        for root, dirs, files in os.walk(upload_dir, topdown=False):
            for name in files:
                if name != 'manifest.json':
                    try: os.remove(os.path.join(root, name))
                    except: pass
            for name in dirs:
                try: os.rmdir(os.path.join(root, name))
                except: pass

        return jsonify({"success": True, "message": "모든 주간보고 데이터가 완전히 백지화되었습니다."})
"""
content = re.sub(wipe_pattern, new_wipe, content, flags=re.DOTALL)

with open('app.py', 'w') as f:
    f.write(content)

print("Patch applied.")
