import hashlib
import unicodedata

def get_hash(text):
    normalized_text = unicodedata.normalize('NFC', text.strip())
    return hashlib.sha256(normalized_text.encode('utf-8')).hexdigest()

print("0000 ->", get_hash("0000"))
print("김중일 ->", get_hash("김중일"))
