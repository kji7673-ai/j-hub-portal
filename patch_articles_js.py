import re

with open('app.py', 'r') as f:
    content = f.read()

route_code = """
@app.route('/articles.js')
def serve_articles_js():
    import json
    try:
        with open('data/weekly_articles.json', 'r', encoding='utf-8') as f:
            data = f.read()
    except Exception as e:
        print(f"Failed to read weekly_articles.json: {e}")
        data = "[]"
    
    js_content = f"const articlesData = {data};"
    response = make_response(js_content)
    response.headers['Content-Type'] = 'application/javascript'
    return response

@app.route('/api/articles', methods=['GET'])"""

if "def serve_articles_js():" not in content:
    content = content.replace("@app.route('/api/articles', methods=['GET'])", route_code)
    with open('app.py', 'w') as f:
        f.write(content)
    print("Patched app.py")
else:
    print("Already patched.")
