import json
import os
from datetime import datetime

file_path = "/Users/joongilkim/Desktop/03_업무자료/법규관련/.agents/지식베이스/redteam_insights.json"
new_insight = {
    "id": "RT-2026-0726-005",
    "timestamp": datetime.utcnow().isoformat() + "Z",
    "chat_id": "93c19705",
    "chat_name": "다이어리 채팅방 오류 점검",
    "type": "레드팀 의견",
    "category": "아키텍처",
    "severity": "low",
    "title": "주간보고서 템플릿 복제 시 이전 주차 데이터 중복 우려",
    "problem": "사용자가 7월 5주차 보고서 생성 시, 7월 4주차의 기존 OCR 텍스트(각 본부 업무 및 회의록)가 지워지지 않고 그대로 딸려오며 껍데기(주차)만 바뀌는 것이 아닌지 우려함.",
    "redteam_opinion": "시스템이 과거 템플릿을 복제하여 사용할 때 이전 데이터를 완벽히 삭제(Scrubbing)하는 로직이 없으면 심각한 데이터 오염(Data Pollution)이 발생할 수 있음. 이는 자동화 시스템에서 가장 빈번하게 발생하는 논리적 취약점임.",
    "resolution": "현재 아키텍처는 generate_weekly_report.py에서 정규식(re.sub)을 통해 이전 주차에 주입된 <!-- 📷 OCR 승인 텍스트 자동 주입 섹션 --> 이하 전체를 완벽하게 삭제(멱등성 보장)한 뒤, inject_approved_text.py가 순수하게 7월 5주차의 새로운 데이터(회의록 포함)만 새로 주입하도록 설계되어 있음을 확인 및 검증함.",
    "lesson": "사용자는 시스템의 백엔드 처리(Scrubbing & Re-inject) 과정을 볼 수 없으므로, 이러한 멱등성(Idempotency) 로직이 존재한다는 점을 선제적으로 시각화하거나 알림으로 제공하여 불안감을 해소해야 한다.",
    "is_public": True,
    "tags": ["Data integrity", "Architecture", "Idempotency"],
    "track": ["education"],
    "is_safe_for_employees": True,
    "story_arc": "의문 제기→구조 분석→설계 검증",
    "episode_title": "복제된 템플릿과 멱등성(Idempotency)의 마법",
    "evidence_uri": None,
    "aftermath": "아키텍처 무결성 확인 후 사용자에게 작동 원리를 투명하게 설명하여 우려 불식"
}

with open(file_path, 'r', encoding='utf-8') as f:
    data = json.load(f)

data.append(new_insight)

with open(file_path, 'w', encoding='utf-8') as f:
    json.dump(data, f, ensure_ascii=False, indent=2)

print("Insight added!")
