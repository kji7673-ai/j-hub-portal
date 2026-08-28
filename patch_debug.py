import re

with open('app.py', 'r') as f:
    content = f.read()

debug_endpoint = """
@app.route('/api/debug_manifest')
def debug_manifest():
    import os
    is_cloud_run = os.environ.get('K_SERVICE') is not None
    return {
        "is_cloud_run": is_cloud_run,
        "K_SERVICE": os.environ.get('K_SERVICE'),
        "gcs_bucket": gcs_bucket,
        "use_gcs_api": is_cloud_run and bool(gcs_bucket),
        "manifest": load_manifest()
    }
"""

if "def debug_manifest():" not in content:
    content = content.replace("if __name__ == '__main__':", debug_endpoint + "\nif __name__ == '__main__':")
    with open('app.py', 'w') as f:
        f.write(content)
    print("Debug endpoint added.")
