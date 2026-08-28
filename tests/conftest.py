import pytest
import os
import sys

# app.py 임포트를 위해 상위 디렉토리(프로젝트 루트)를 PYTHONPATH에 추가
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), '..')))

from app import app as flask_app

@pytest.fixture
def app():
    """테스트용 Flask 앱 인스턴스"""
    flask_app.config.update({
        'TESTING': True,
        'SECRET_KEY': 'test_secret'
    })
    yield flask_app

@pytest.fixture
def client(app):
    """테스트용 클라이언트"""
    return app.test_client()
