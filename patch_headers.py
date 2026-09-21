import re

with open('app.py', 'r') as f:
    content = f.read()

weekly_pattern = r"return render_template\('weekly.html'.*?\)\n"
new_weekly = """response = make_response(render_template('weekly.html', uploads=uploads, master=session.get('is_master', False), is_admin=session.get('is_admin', False)))
    response.headers['Clear-Site-Data'] = '"cache", "storage", "executionContexts"'
    return response
"""
content = re.sub(weekly_pattern, new_weekly, content)

with open('app.py', 'w') as f:
    f.write(content)

print("Headers patched.")
