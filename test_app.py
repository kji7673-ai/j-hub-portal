
from app import app
with app.test_request_context('/api/weekly/load_manual?week=current&dept=디자인본부+1소'):
    from flask import session
    session['logged_in'] = True
    session['user_name'] = 'test'
    from app import load_manual_weekly
    import json
    res = load_manual_weekly()
    if isinstance(res, tuple):
        print(json.dumps(res[0].get_json(), ensure_ascii=False, indent=2))
    else:
        print(json.dumps(res.get_json(), ensure_ascii=False, indent=2))

