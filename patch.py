import re

with open('app.py', 'r') as f:
    content = f.read()

# In load_manifest
content = re.sub(
    r'(def load_manifest\(\):\n\s*)(if gcs_bucket:)',
    r'\1if gcs_bucket and not os.path.exists("/mnt/gcs_db"):',
    content
)

# In save_manifest
content = re.sub(
    r'(def save_manifest\(data\):.*?)(if gcs_bucket:)',
    r'\1if gcs_bucket and not os.path.exists("/mnt/gcs_db"):',
    content,
    flags=re.DOTALL
)

with open('app.py', 'w') as f:
    f.write(content)
