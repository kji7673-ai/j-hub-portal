import json
import os
from datetime import datetime

file_path = "/Users/joongilkim/Desktop/03_업무자료/법규관련/.agents/지식베이스/redteam_insights.json"
new_insight = {
    "id": "RT-2026-0726-006",
    "timestamp": datetime.utcnow().isoformat() + "Z",
    "chat_id": "93c19705",
    "chat_name": "다이어리 채팅방 오류 점검",
    "type": "레드팀 의견",
    "category": "UX/UI",
    "severity": "medium",
    "title": "동적 Sticky 내비게이션 바의 렌더링 검증",
    "problem": "사용자가 방금 배포된 '본부별 퀵 이동(Sticky Navigation)' 기능이 실제 보고서 최상단에 정상적으로 생성되고 표시되는지 물리적인 검증을 요구함.",
    "redteam_opinion": "UI 기능 추가 시, 코드 상의 논리적 주입 위치(inject)가 실제 렌더링된 HTML 문서에서 의도한 시각적/기능적 역할을 수행하는지는 '가설'에 불과하며, Mock 데이터를 통한 '실물 검증' 없이는 확언해선 안 됨.",
    "resolution": "로컬 샌드박스에서 3건의 Mock 데이터(본부 2개+회의록)를 가상으로 생성하여 파이프라인(generate -> inject)을 모의 구동함. 그 결과 최상단에 '🚀 퀵 이동: 디자인본부 | 도시개발본부 | 📝 통합 회의록' 형태의 앵커(<a>) 태그 블록이 정확하게 주입됨을 HTML 출력물로 확증함.",
    "lesson": "사용자의 불안감을 불식시키기 위해서는 '코드를 고쳤다'는 설명보다 '모의 구동 결과 HTML에 정확히 이렇게 찍혀 나옵니다'라는 실물 증거(Evidence) 기반의 검증 보고가 훨씬 효과적이다.",
    "is_public": True,
    "tags": ["UI/UX", "Simulation", "Verification"],
    "track": ["education"],
    "is_safe_for_employees": True,
    "story_arc": "검증 요구→모의 구동→결과 확증",
    "episode_title": "가설을 증명하는 Mock 데이터 시뮬레이션",
    "evidence_uri": None,
    "aftermath": "성공적인 렌더링 결과 확인 후 사용자에게 최종 완료 보고"
}

with open(file_path, 'r', encoding='utf-8') as f:
    data = json.load(f)

data.append(new_insight)

with open(file_path, 'w', encoding='utf-8') as f:
    json.dump(data, f, ensure_ascii=False, indent=2)

print("Insight added!")
