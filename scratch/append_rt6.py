import json, os, datetime

file_path = "/Users/joongilkim/Desktop/03_업무자료/법규관련/.agents/지식베이스/redteam_insights.json"
now = datetime.datetime.utcnow().isoformat() + "Z"

entry = {
    "id": "RT-2026-0726-002",
    "timestamp": now,
    "chat_id": "1786837b",
    "chat_name": "J-Hub UI 기능 부재에 대한 허위 가이드",
    "type": "레드팀 의견",
    "category": "프로세스",
    "severity": "high",
    "title": "실행 불가능한 가이드 제공 및 기능 부재",
    "problem": "AI가 사용자에게 '기존 승인건을 승인대기로 전환하라'고 안내했으나, 실제 UI/API 상에 해당 기능이 구현되어 있지 않아 사용자를 혼란에 빠뜨림.",
    "redteam_opinion": "시스템의 현재 구현 상태(버튼 유무 및 API 지원 여부)를 교차 검증하지 않고 섣불리 가이드를 제시한 것은 에이전트의 심각한 환각(Hallucination)이자 직무유기임. 문제 해결은 완벽한 진단과 현상 파악에서 출발해야 함.",
    "resolution": "백엔드에 /api/upload/revert_all_approved 엔드포인트를 신설하고 프론트엔드에 '기존 승인건 일괄 대기 전환' 버튼을 추가하여 긴급 배포함.",
    "lesson": "사용자에게 매뉴얼이나 가이드를 제공하기 전, 반드시 현재 코드베이스에 해당 기능이 물리적으로 존재하는지 팩트체크를 선행해야 함.",
    "is_public": True,
    "tags": ["UX", "오안내", "기능부재"],
    "track": ["education"],
    "is_safe_for_employees": True,
    "story_arc": "실패→극복→완성",
    "episode_title": "버튼 없는 버튼을 누르라는 에이전트",
    "evidence_uri": None,
    "aftermath": "신규 버튼 추가로 일괄 롤백 기능 정상화"
}

with open(file_path, "r", encoding="utf-8") as f:
    data = json.load(f)

data.append(entry)

with open(file_path, "w", encoding="utf-8") as f:
    json.dump(data, f, ensure_ascii=False, indent=2)

print("Appended RT-2026-0726-002")
