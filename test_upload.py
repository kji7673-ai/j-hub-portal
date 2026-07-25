import requests

url = "http://localhost:15000/api/upload"

session = requests.Session()
login_data = {"name": "김중일", "password": "Our family"}
login_res = session.post("http://localhost:15000/api/login", json=login_data)
print("Login Text:", login_res.text)

try:
    print("Login JSON:", login_res.json())
except Exception as e:
    print("Login JSON Error:", e)

# Now upload a dummy pdf
files = {'files': ('dummy.pdf', b'%PDF-1.4 dummy content', 'application/pdf')}
res = session.post(url, files=files)
print("Upload Text:", res.text)
