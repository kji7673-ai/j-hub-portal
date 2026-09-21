#!/usr/bin/env python3
"""
sync_workspace_to_supabase.py
로컬에서 갱신된 src/data/workspace.json 파일을 읽어
Supabase의 workspace_data 테이블에 upsert 하는 스크립트.
크롤링 파이프라인의 가장 마지막 단계에 실행되어야 합니다.
"""

import json
import os
import sys
from datetime import datetime
from dotenv import load_dotenv

# 환경변수 강제 로드
load_dotenv(os.path.join(os.path.dirname(__file__), '../.env'))

# scripts 디렉토리에서 실행될 경우를 대비해 모듈 경로 추가
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from db.supabase_client import get_supabase_client

WORKSPACE_JSON = os.path.join(os.path.dirname(__file__), '../src/data/workspace.json')

def push_to_supabase():
    print(f"[{datetime.now().strftime('%Y-%m-%d %H:%M:%S')}] 🚀 Supabase 동기화 시작...")

    if not os.path.exists(WORKSPACE_JSON):
        print(f"❌ 오류: {WORKSPACE_JSON} 파일이 존재하지 않습니다.")
        sys.exit(1)

    try:
        with open(WORKSPACE_JSON, 'r', encoding='utf-8') as f:
            data = json.load(f)
    except Exception as e:
        print(f"❌ JSON 파싱 오류: {e}")
        sys.exit(1)

    try:
        supabase = get_supabase_client()
        if not supabase:
            print("⚠️ Supabase 클라이언트가 초기화되지 않았습니다 (인증 정보 누락). 동기화를 건너뜁니다.")
            sys.exit(0)

        # payload를 단일 JSONB 로우로 upsert
        payload_data = {
            "id": "latest",
            "payload": data,
            "updated_at": datetime.now().isoformat()
        }

        response = supabase.table('workspace_data').upsert(payload_data).execute()
        print(f"✅ Supabase workspace_data 업데이트 성공!")
        print(f"응답 데이터 ID: {response.data[0]['id']}")

    except Exception as e:
        print(f"❌ Supabase 전송 중 오류 발생: {e}")
        sys.exit(1)

if __name__ == '__main__':
    push_to_supabase()
