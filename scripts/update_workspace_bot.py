import os
import json
import datetime
import urllib.parse
import xml.etree.ElementTree as ET
import glob
from bs4 import BeautifulSoup
import requests
import google.generativeai as genai
import sys

# Add parent directory to path for db imports
sys.path.append(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

def setup_gemini():
    api_key = os.environ.get("GEMINI_API_KEY")
    if not api_key:
        from dotenv import load_dotenv
        load_dotenv(os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), '.env'))
        api_key = os.environ.get("GEMINI_API_KEY")
    if api_key:
        genai.configure(api_key=api_key)
        return True
    return False

PROJECTS = [
    "창신10구역 재개발",
    "수택동 재개발",
    "마천5구역 재개발",
    "하계 현대 우성 재건축",
    "인천 임학역 서측 재개발",
    "분당신도시 목련마을2 재건축",
    "양재동 역세권 장기전세주택"
]

def fetch_google_news(query):
    url = f"https://news.google.com/rss/search?q={urllib.parse.quote(query)}&hl=ko&gl=KR&ceid=KR:ko"
    try:
        headers = {'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)'}
        response = requests.get(url, headers=headers, timeout=10)
        root = ET.fromstring(response.text)
        news = []
        for item in root.findall('.//item')[:3]:
            news.append({
                'title': item.find('title').text,
                'link': item.find('link').text,
                'date': item.find('pubDate').text
            })
        return news
    except Exception as e:
        print(f"News fetch error for {query}: {e}")
        return []

def summarize_with_gemini(news_list, project_name):
    if not news_list:
        return ""
    prompt = f"다음은 '{project_name}'에 대한 최신 뉴스 헤드라인입니다.\n"
    for n in news_list:
        prompt += f"- {n['title']}\n"
    prompt += "\n이 현장의 가장 중요한 핵심 변동 사항을 1~2줄 이내로 간결하게 요약해주세요. 특별한 뉴스가 없다면 '특이동향 없음'이라고 해주세요."
    
    try:
        model = genai.GenerativeModel('gemini-1.5-flash')
        response = model.generate_content(prompt)
        res = response.text.strip()
        if "특이동향 없음" in res:
            return ""
        return res
    except Exception as e:
        print(f"Gemini error: {e}")
        return ""

def update_workspace():
    print(f"[{datetime.datetime.now()}] Starting Workspace Auto-Updater Bot...")
    
    has_gemini = setup_gemini()
    if not has_gemini:
        print("GEMINI_API_KEY not found. Skipping AI summarization.")
        return

    # 1. 뉴스 크롤링 및 현장 변동사항 생성
    field_updates = []
    for proj in PROJECTS:
        print(f"Crawling news for {proj}...")
        news = fetch_google_news(proj)
        if news:
            summary = summarize_with_gemini(news, proj)
            if summary:
                link_html = f" <a href='{news[0]['link']}' target='_blank' style='color:#0066cc; font-size:12px;'>[원문보기]</a>"
                field_updates.append({
                    "name": proj,
                    "content": summary.replace('\n', '<br>') + link_html
                })

    if not field_updates:
        field_updates.append({
            "name": "금일 특이 변동사항 없음",
            "content": "주요 현장 관련 새로운 뉴스 기사가 없습니다."
        })

    # 2. 기존 workspace.json 읽어오기
    base_dir = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    ws_path = os.path.join(base_dir, 'src', 'data', 'workspace.json')
    
    with open(ws_path, 'r', encoding='utf-8') as f:
        ws_data = json.load(f)

    # 3. 데이터 업데이트
    now_str = datetime.datetime.now().strftime('%Y.%m.%d %H:%M')
    ws_data['updated_at'] = f"{now_str} (AI 뉴스 크롤링 자동 동기화)"
    
    if 'dashboard' not in ws_data:
        ws_data['dashboard'] = {}
        
    ws_data['dashboard']['field_updates'] = field_updates

    # 4. 저장 (로컬 JSON에 저장하면 나중에 Supabase로도 Sync됨)
    with open(ws_path, 'w', encoding='utf-8') as f:
        json.dump(ws_data, f, ensure_ascii=False, indent=2)
        
    # 5. Supabase가 켜져 있다면 Supabase에도 Push
    try:
        from db.supabase_client import get_supabase_client
        supabase = get_supabase_client()
        if supabase:
            # Upsert into workspace_data table
            supabase.table('workspace_data').upsert({'id': 'latest', 'payload': ws_data}).execute()
            print("Successfully pushed latest workspace_data to Supabase!")
    except Exception as e:
        print(f"Supabase push skipped: {e}")
        
    print(f"[{datetime.datetime.now()}] Workspace update complete! Updated {len(field_updates)} field news.")

if __name__ == '__main__':
    update_workspace()
