import os
import requests

api_key = os.environ.get('GEMINI_API_KEY')
if not api_key:
    from dotenv import load_dotenv
    load_dotenv()
    api_key = os.environ.get('GEMINI_API_KEY')

url = f"https://generativelanguage.googleapis.com/v1beta/models?key={api_key}"
resp = requests.get(url)
if resp.status_code == 200:
    models = resp.json().get('models', [])
    for m in models:
        print(m.get('name'))
else:
    print(resp.text)
