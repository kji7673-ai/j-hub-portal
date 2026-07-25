import json
import sqlite3
import unicodedata
import hashlib
import os

DB_PATH = 'edu_data.db'
USERS_JSON_PATH = '/Users/joongilkim/Desktop/03_업무자료/법규관련/tools/journal_platform/installer/JinyangJournal_Installer/journal_platform/data/users.json'

def _hash(text):
    normalized = unicodedata.normalize('NFC', text.strip())
    return hashlib.sha256(normalized.encode('utf-8')).hexdigest()

def sync():
    with open(USERS_JSON_PATH, 'r', encoding='utf-8') as f:
        users = json.load(f)
    
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    cursor = conn.cursor()
    
    updated_count = 0
    inserted_count = 0
    
    for username, data in users.items():
        if username == "김중일":
            continue
            
        name = data.get('name')
        department = data.get('department', '')
        position = data.get('position', '')
        phone_masked = data.get('phone', '')
        
        # Extract last 4 digits from masked phone (e.g., 010-****-4913 -> 4913)
        if '-' in phone_masked:
            password = phone_masked.split('-')[-1].strip()
        else:
            password = phone_masked.strip()
            
        username_hash = _hash(name)
        password_hash = _hash(password)
        
        # Check if user exists
        cursor.execute("SELECT id FROM user_accounts WHERE username = ?", (name,))
        row = cursor.fetchone()
        
        if row:
            # Update password
            cursor.execute(
                "UPDATE user_accounts SET password_hash = ? WHERE id = ?",
                (password_hash, row['id'])
            )
            updated_count += 1
        else:
            # Insert
            cursor.execute(
                """INSERT INTO user_accounts
                   (username, username_hash, password_hash, display_name, department, position)
                   VALUES (?, ?, ?, ?, ?, ?)""",
                (name, username_hash, password_hash, name, department, position)
            )
            inserted_count += 1
            
    conn.commit()
    conn.close()
    
    print(f"Sync complete. Updated: {updated_count}, Inserted: {inserted_count}")

if __name__ == "__main__":
    sync()
