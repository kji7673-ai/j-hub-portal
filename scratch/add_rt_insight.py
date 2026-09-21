import json
import os
from datetime import datetime

file_path = "/Users/joongilkim/Desktop/03_업무자료/법규관련/.agents/지식베이스/redteam_insights.json"
new_insight = {
    "id": "RT-2026-0726-004",
    "timestamp": datetime.utcnow().isoformat() + "Z",
    "chat_id": "93c19705",
    "chat_name": "다이어리 채팅방 오류 점검",
    "type": "레드팀 의견",
    "category": "프로세스",
    "severity": "high",
    "title": "로컬 개발환경과 운영 클라우드 환경 데이터의 혼동",
    "problem": "AI 에이전트가 로컬 샌드박스의 manifest.json이 비어있는 것을 운영 GCS 스토리지의 데이터 초기화로 오판하여 사용자에게 기 승인된 데이터를 처음부터 다시 재입력(업로드/추출/승인)하도록 요구함.",
    "redteam_opinion": "개발 서버와 운영 서버의 상태를 엄격히 분리하여 인식해야 하며, 상태 검증 없이 사용자에게 데이터 재구축을 지시하는 것은 치명적인 업무 지연과 신뢰 하락을 초래함.",
    "resolution": "즉각적인 상황 파악 및 정정 보고 후, 클라우드 서버로 최신 소스코드(Sticky Navigation)만 배포(deploy)하고 사용자는 기존 데이터를 그대로 활용해 발행(Publish)만 클릭하도록 가이드함.",
    "lesson": "사용자의 '삭제' 요청이 없는 상태에서 DB가 비어있는 것으로 보인다면, 환경 변수나 접속 위치(로컬 vs GCS)를 최우선으로 검증해야 한다.",
    "is_public": True,
    "tags": ["DevOps", "Data integrity", "Cloud Run"],
    "track": ["education"],
    "is_safe_for_employees": True,
    "story_arc": "실패→극복→완성",
    "episode_title": "사라지지 않은 34개의 데이터와 섣부른 초기화",
    "evidence_uri": None,
    "aftermath": "불필요한 작업 지시 철회 및 클라우드 배포 완료 후 정상 발행 안내"
}

with open(file_path, 'r', encoding='utf-8') as f:
    data = json.load(f)

data.append(new_insight)

with open(file_path, 'w', encoding='utf-8') as f:
    json.dump(data, f, ensure_ascii=False, indent=2)

print("Insight added!")
