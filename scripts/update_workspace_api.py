#!/usr/bin/env python3
"""
update_workspace_api.py
서울시 오픈 API 크롤러(fetch_seoul_notices.py) 결과를 J-Hub의 workspace.json에 주입하는 스크립트
"""

import json
import os
import sys
from datetime import datetime

# EXT-02 FIX: scripts/ 디렉토리를 모듈 탐색 경로에 추가
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

WORKSPACE_JSON = os.path.join(os.path.dirname(__file__), '../src/data/workspace.json')

def load_workspace():
    with open(WORKSPACE_JSON, 'r', encoding='utf-8') as f:
        return json.load(f)

def save_workspace(data):
    with open(WORKSPACE_JSON, 'w', encoding='utf-8') as f:
        json.dump(data, f, ensure_ascii=False, indent=2)

def generate_dummy_api_data():
    """API Key가 제공되지 않았을 때 사용하는 더미 데이터"""
    return [
        { "name": "갈현1구역", "status": "등록", "desc": "[테스트] 사업시행계획 변경 인가", "active": True },
        { "name": "한남3구역", "status": "등록", "desc": "[테스트] 관리처분계획 인가 고시", "active": True },
        { "name": "노량진1구역", "status": "미지정", "desc": "[테스트] 건축심의 상정 전", "active": False },
        { "name": "상계주공5단지", "status": "등록", "desc": "[테스트] 정비계획 결정 고시", "active": True }
    ]

def fetch_real_data(api_key):
    """fetch_seoul_notices.py를 실행하여 JSON 파싱"""
    print(f"API Key {api_key}를 사용하여 fetch_seoul_notices.py를 실행합니다...")
    try:
        import fetch_seoul_notices
        xml_content = fetch_seoul_notices.fetch_from_api(api_key, 1, 100)
        notices = fetch_seoul_notices.parse_xml(xml_content)
        filtered = fetch_seoul_notices.filter_notices(notices, days=7)

        api_data = []
        for n in filtered[:5]:
            api_data.append({
                "name": n['organ'][:10],
                "status": "신규공고",
                "desc": n['title'][:50] + ("..." if len(n['title']) > 50 else ""),
                "active": True
            })
        if not api_data:
            return generate_dummy_api_data()
        return api_data
    except Exception as e:
        print(f"Error fetching API data: {e}")
        return generate_dummy_api_data()

def load_ai_articles():
    ai_path = os.path.join(os.path.dirname(__file__), '../data/ai_articles.json')
    if not os.path.exists(ai_path):
        return []
    with open(ai_path, 'r', encoding='utf-8') as f:
        try:
            return json.load(f)
        except json.JSONDecodeError:
            return []

def update_adjacent_areas(ws_data, ai_articles):
    regions = {
        "① 은평/서대문": ["은평", "불광", "증산", "구산", "갈현", "대조", "개미마을"],
        "② 강남/서초": ["강남", "은마", "대치", "개포", "삼성", "압구정", "역삼", "논현", "서초", "양재"],
        "③ 강북/성북/노원": ["강북", "미아", "성북", "신월곡", "노원", "상계", "중계", "하계", "월계"],
        "④ 도심권(종로/중구)": ["종로", "창신", "숭인", "중구", "을지로", "세운"],
        "⑤ 인천/경기": ["인천", "제물포", "송월", "부평", "경기", "과천", "분당", "일산", "구리", "수택"]
    }

    adj_map = {k: [] for k in regions.keys()}

    if "dashboard" not in ws_data: ws_data["dashboard"] = {}
    if "field_updates" not in ws_data["dashboard"]: ws_data["dashboard"]["field_updates"] = []
    if "policy_updates" not in ws_data["dashboard"]: ws_data["dashboard"]["policy_updates"] = []

    today_str = datetime.now().strftime("%m.%d")

    for article in ai_articles:
        title = article.get('title', '')
        excerpt = article.get('excerpt', '')
        text = title + " " + excerpt
        url = article.get('url', '#')
        classification = article.get('classification', '일반 동향')
        related_tags = article.get('related_tags', [])

        tags_html = ""
        if related_tags:
            tags_list = "".join([f"<span style='display:inline-block; margin-right:4px; padding:2px 6px; background-color:#e0f2fe; color:#0066cc; border-radius:4px; font-size:11px; font-weight:600;'>{tag}</span>" for tag in related_tags])
            tags_html = f"<div style='margin-top:6px;'>{tags_list}</div>"

        if classification == "긴급 리스크":
            hijack_item = {
                "name": f"🚨 [긴급 리스크] {title}",
                "content": f"{excerpt} <a href='{url}' target='_blank' style='color:#0066cc; font-weight:bold; text-decoration:underline;'>[원문보기]</a>{tags_html}"
            }
            if not any(x.get("name") == hijack_item["name"] for x in ws_data["dashboard"]["field_updates"]):
                ws_data["dashboard"]["field_updates"].insert(0, hijack_item)
            continue

        elif classification == "정책/조례 개정":
            policy_item = {
                "badge": f"AI 정책감지 ({today_str})",
                "badgeClass": "orange",
                "title": f"📢 [정책/조례] {title}",
                "desc": f"{excerpt} <a href='{url}' target='_blank' style='color:#0066cc; font-weight:bold; text-decoration:underline;'>[원문보기]</a>{tags_html}"
            }
            if not any(x.get("title") == policy_item["title"] for x in ws_data["dashboard"]["policy_updates"]):
                ws_data["dashboard"]["policy_updates"].insert(0, policy_item)
            continue

        # 일반 동향 처리
        matched_region = None
        for region, kws in regions.items():
            if any(kw in text for kw in kws):
                matched_region = region
                break

        desc = excerpt.replace('<br>', ' ')
        if len(desc) > 80: desc = desc[:80] + "..."
        formatted_str = f"<strong>{title}</strong><br><span style='color:var(--text-secondary); font-size:13px;'>{desc}</span> <a href='{url}' target='_blank' style='color:#0066cc; font-size:12px;'>[원문보기]</a>{tags_html}"

        if matched_region:
            adj_map[matched_region].append(formatted_str)
        else:
            if "⑥ 기타 주요 및 정책 동향" not in adj_map:
                adj_map["⑥ 기타 주요 및 정책 동향"] = []
            adj_map["⑥ 기타 주요 및 정책 동향"].append(formatted_str)

    # 3. 새로운 adjacent_areas 생성
    new_adjacent = []
    for region, items in adj_map.items():
        if items:
            new_adjacent.append({
                "region": region,
                "items": items
            })

    # 만약 뉴스 데이터가 1개도 없다면 기존 데이터 유지
    if new_adjacent:
        if "projects" not in ws_data: ws_data["projects"] = {}
        ws_data["projects"]["adjacent_areas"] = new_adjacent

def main():
    # EXT-01/EXT-02 FIX: 환경변수에서도 API Key 탐색
    api_key = sys.argv[1] if len(sys.argv) > 1 else os.environ.get('SEOUL_API_KEY', None)

    print("🚀 J-Workspace API 연동 파이프라인 시작...")

    ws_data = load_workspace()

    if api_key:
        api_data = fetch_real_data(api_key)
    else:
        print("⚠️ API Key가 제공되지 않았습니다. 테스트 모드(더미 데이터)로 작동합니다.")
        api_data = generate_dummy_api_data()

    # 데이터 병합 (v2 schema)
    if "projects" not in ws_data:
        ws_data["projects"] = {}

    # v2 schema의 projects.api_crawling 에 추가
    ws_data["projects"]["api_crawling"] = api_data

    # AI 뉴스 데이터를 adjacent_areas에 병합
    ai_articles = load_ai_articles()
    if ai_articles:
        update_adjacent_areas(ws_data, ai_articles)
        print(f"✅ AI 기사 {len(ai_articles)}건을 인접지 동향에 병합 완료.")

    # 최종 업데이트 시간 변경
    now_str = datetime.now().strftime("%Y.%m.%d %H:%M (API 자동 동기화)")
    ws_data["updated_at"] = now_str

    save_workspace(ws_data)
    print(f"✅ {WORKSPACE_JSON} 업데이트 성공!")

if __name__ == '__main__':
    main()
