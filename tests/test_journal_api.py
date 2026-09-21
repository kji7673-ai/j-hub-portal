import pytest
import json
from unittest.mock import patch

@patch('google.cloud.storage.Client')
def test_journal_submit_success(mock_storage_client, client):
    # 유효한 JSON 페이로드 테스트
    payload = {
        'project_id': 'PRJ-TEST-001',
        'project_name': '테스트 프로젝트',
        'department': 'planning',
        'status': 'in_progress',
        'target_week': '2026-W99-1',
        'author': '테스터',
        'timestamp': '2026-07-28T10:00:00Z',
        'data': {
            'key_tasks': '테스트 코드 작성'
        }
    }

    with client.session_transaction() as sess:
        sess['logged_in'] = True

    response = client.post('/api/journal/submit',
                           data=json.dumps(payload),
                           content_type='application/json')

    assert response.status_code == 200
    data = json.loads(response.data)
    assert data['success'] is True

def test_journal_submit_missing_keys(client):
    # 필수 키가 누락된 경우 테스트
    payload = {
        'project_id': 'PRJ-TEST-001',
        # target_week 누락
        'department': 'planning',
        'status': 'in_progress',
        'data': {}
    }

    with client.session_transaction() as sess:
        sess['logged_in'] = True

    response = client.post('/api/journal/submit',
                           data=json.dumps(payload),
                           content_type='application/json')

    assert response.status_code == 400
    data = json.loads(response.data)
    assert data['success'] is False
    assert 'Missing required key' in data['message']
