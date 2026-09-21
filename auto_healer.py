import sqlite3
import os
import hashlib
import unicodedata
import datetime

def _hash(text):
    normalized = unicodedata.normalize('NFC', text.strip())
    return hashlib.sha256(normalized.encode('utf-8')).hexdigest()

def heal_passwords(db_path):
    if not os.path.exists(db_path):
        print(f"DB not found at {db_path}, skipping heal.")
        return

    try:
        conn = sqlite3.connect(db_path)
        cursor = conn.cursor()

        # Check 김중일
        target_name = '김중일'
        target_pw = '937610'
        target_hash = _hash(target_pw)

        cursor.execute("SELECT id, password_hash FROM user_accounts WHERE display_name = ?", (target_name,))
        row = cursor.fetchone()

        if row:
            user_id, current_hash = row
            if current_hash != target_hash:
                print(f"Fixing password for {target_name} in {db_path}...")
                cursor.execute("UPDATE user_accounts SET password_hash = ? WHERE id = ?", (target_hash, user_id))
                conn.commit()
                print("Password fixed successfully.")
            else:
                print(f"Password for {target_name} is already correct.")
        else:
            print(f"User {target_name} not found in DB.")

        conn.close()
    except Exception as e:
        print(f"Error while healing {db_path}: {e}")

def main():
    print(f"[{datetime.datetime.now()}] Running Auto-Healer Pipeline...")

    # 1. Local DB
    base_dir = os.path.dirname(os.path.abspath(__file__))
    local_db = os.path.join(base_dir, 'edu_data.db')
    heal_passwords(local_db)

    # 2. Add other healing logic here in the future

    print("Auto-healing complete.")

if __name__ == '__main__':
    main()
