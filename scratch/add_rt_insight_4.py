import json
import os
from datetime import datetime

file_path = "/Users/joongilkim/Desktop/03_업무자료/법규관련/.agents/지식베이스/redteam_insights.json"
new_insight = {
    "id": "RT-2026-0726-007",
    "timestamp": datetime.now().isoformat(),
    "chat_id": "93c19705",
    "chat_name": "J-Hub 주간보고서 스크러빙 버그 수정",
    "type": "보완사항",
    "category": "프로세스",
    "severity": "high",
    "title": "주간보고서 생성 시 이전 주차 정적 데이터(하드코딩 HTML) 잔존 버그 수정",
    "problem": "generate_weekly_report.py가 이전 주차의 보고서를 복사할 때, OCR 주입 섹션 이외의 모든 본문 내용(이전 주차의 본부별 하드코딩된 HTML 테이블 등)이 그대로 유지되어 새 보고서에 섞이는 데이터 오염(Data Pollution) 문제가 발생함. 이로 인해 5주차 보고서임에도 4주차 내용이 그대로 노출됨.",
    "redteam_opinion": "OCR 텍스트를 주입하는 기능만 만들었을 뿐, 보고서의 전체 구조(생애주기)를 관리하는 관점이 부족했음. 새 보고서 생성 시에는 이전 템플릿의 커버 페이지만 남기고 껍데기를 초기화하는 과정(Scrubbing)이 반드시 선행되어야 함.",
    "resolution": "generate_weekly_report.py 파일 복사 직후, HTML 내 Cover Page의 끝을 식별하고 그 이후의 모든 body 콘텐츠를 초기화(`</body></html>`로 닫음)하도록 스크립트를 수정함.",
    "lesson": "템플릿 기반 데이터 주입 시스템 설계 시, 주입(Inject) 이전에 초기화(Scrub) 로직을 완벽히 구축해야 과거 데이터 유출/오염을 방지할 수 있음.",
    "is_public": True,
    "tags": ["데이터오염방지", "스크러빙", "아키텍처설계"],
    "track": ["education", "book"],
    "is_safe_for_employees": True,
    "story_arc": "과거 데이터 잔존 취약점 식별→템플릿 초기화 아키텍처 재설계→완전 자동화 달성",
    "episode_title": "새 술은 새 부대에: 템플릿 기반 자동화의 '초기화(Scrub)' 설계 원칙",
    "evidence_uri": "/scripts/generate_weekly_report.py",
    "aftermath": "이전 주차의 하드코딩된 데이터가 완벽히 제거되고 OCR 승인된 최신 데이터만 렌더링됨."
}

if os.path.exists(file_path):
    with open(file_path, 'r', encoding='utf-8') as f:
        data = json.load(f)
else:
    data = []

data.append(new_insight)

with open(file_path, 'w', encoding='utf-8') as f:
    json.dump(data, f, ensure_ascii=False, indent=2)
