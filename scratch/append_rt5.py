import json, os, datetime

file_path = "/Users/joongilkim/Desktop/03_업무자료/법규관련/.agents/지식베이스/redteam_insights.json"
now = datetime.datetime.utcnow().isoformat() + "Z"

entry = {
    "id": "RT-2026-0726-001",
    "timestamp": now,
    "chat_id": "1786837b",
    "chat_name": "J-Hub 주간보고 템플릿 렌더링 오류",
    "type": "보완사항",
    "category": "UX/UI",
    "severity": "critical",
    "title": "주간보고 데이터 파싱 호환성 및 출력 시스템 부재",
    "problem": "사용자가 [최종승인발행]을 눌렀으나, 백엔드의 파싱 스크립트가 기 파싱된 구형 데이터를 건너뛰도록 설계되어 UI에 표 틀만 덩그러니 남는 치명적 결함 발생. 또한 요구되었던 PDF 출력 기능 미구현.",
    "redteam_opinion": "프론트엔드 UI를 대폭 교체했음에도 백엔드 파싱 로직의 하위 호환성을 전혀 고려하지 않아 사용자가 백지 화면을 보게 만드는 최악의 배포 실수임. 또한 고객의 핵심 요구사항(PDF 출력)을 누락하고 배포를 강행한 것은 업무 프로세스의 심각한 해이임.",
    "resolution": "parse_to_template.py 스크립트 내에 'html_table' 키가 없는 과거 데이터는 강제로 재파싱하도록 긴급 패치 완료. 프론트엔드 PDF 출력 기능 추가 구현 필요.",
    "lesson": "UI 아키텍처 변경 시 반드시 백엔드의 하위 데이터 호환성을 동시에 검증하고 강제 마이그레이션(또는 재파싱) 로직을 포함시켜야 함. 고객 요구사항은 체크리스트를 통해 누락 없이 구현해야 함.",
    "is_public": True,
    "tags": ["파싱", "호환성", "PDF"],
    "track": ["education"],
    "is_safe_for_employees": True,
    "story_arc": "실패→극복→완성",
    "episode_title": "빈 템플릿의 저주와 하위 호환성의 중요성",
    "evidence_uri": None,
    "aftermath": "긴급 패치 적용 후 사용자가 재승인하면 정상 렌더링 예정"
}

with open(file_path, "r", encoding="utf-8") as f:
    data = json.load(f)

data.append(entry)

with open(file_path, "w", encoding="utf-8") as f:
    json.dump(data, f, ensure_ascii=False, indent=2)

print("Appended RT-2026-0726-001")
