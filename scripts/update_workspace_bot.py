import os
import json
import datetime
import time
import feedparser
import urllib.parse
from google.cloud import storage
import google.generativeai as genai
from dotenv import load_dotenv
load_dotenv(os.path.join(os.path.dirname(os.path.dirname(__file__)), '.env'))

# --- 1. 설정 및 환경변수 로드 ---
GCS_BUCKET = os.environ.get("GCS_BUCKET_NAME", "j-hub-portal-db-bucket-jyeng-ai")
GEMINI_API_KEY = os.environ.get("GEMINI_API_KEY", "")

if GEMINI_API_KEY:
    genai.configure(api_key=GEMINI_API_KEY)
    
    model = genai.GenerativeModel("gemini-flash-latest")
    print("✅ 사용 모델: gemini-flash-latest")

else:
    print("❌ [오류] GEMINI_API_KEY가 없습니다.")
    exit(1)

def get_latest_week_ocr_texts(bucket):
    try:
        blob = bucket.blob("reports/weekly/uploads/manifest.json")
        if not blob.exists():
            return ""
        manifest = json.loads(blob.download_as_string())
        weeks = sorted(list(set([m.get("week") for m in manifest if m.get("week")])), reverse=True)
        if not weeks: return ""
        latest_week = weeks[0]
        texts = []
        for m in manifest:
            if m.get("week") == latest_week and m.get("full_text"):
                texts.append(m.get("full_text"))
        return "\n\n".join(texts)
    except:
        return ""

def extract_project_names_with_ai(full_text):
    if not full_text.strip(): return []
    prompt = f"""다음 주간업무보고서 텍스트에서 '현재 진행 중이거나 검토 중인 정비사업 현장 이름'들을 모두 추출하세요. 결과는 오직 쉼표(,)로 구분해서 한 줄로 출력하세요.
텍스트: {full_text[:30000]}"""
    try:
        response = model.generate_content(prompt)
        return [p.strip() for p in response.text.split(",") if p.strip()]
    except:
        return []

def fetch_naver_news_rss(query, max_days=30):
    # 구글 뉴스 RSS로 대체 (네이버 RSS 서비스 종료됨)
    enc_query = urllib.parse.quote(query)
    url = f"https://news.google.com/rss/search?q={enc_query}&hl=ko&gl=KR&ceid=KR:ko"
    try:
        feed = feedparser.parse(url)
        articles = []
        for entry in feed.entries[:5]: # 최대 5개 추출
            try:
                # Google News RSS uses RFC 822 format (e.g. Thu, 10 Aug 2023 15:30:00 GMT)
                published_tuple = entry.published_parsed
                if not published_tuple: continue
                published_dt = datetime.datetime.fromtimestamp(time.mktime(published_tuple))
                now = datetime.datetime.now()
                if (now - published_dt).total_seconds() <= max_days * 24 * 3600:
                    # Google News description is usually HTML, remove tags if necessary or keep it
                    articles.append({"title": entry.title, "link": entry.link, "desc": getattr(entry, 'description', '')})
            except Exception as e:
                pass
        return articles
    except Exception as e:
        print(f"❌ 뉴스 검색 실패 ({query}): {e}")
        return []

def summarize_project_news_with_ai(project_name, articles):
    if not articles: return None
    articles_text = "\n".join([f"- {a['title']}: {a['desc']}" for a in articles])
    prompt = f"다음 '{project_name}' 정비사업 관련 최근 뉴스들을 종합하여 딱 1~2줄로 요약하세요.\n기사:\n{articles_text}"
    try:
        response = model.generate_content(prompt)
        return response.text.strip()
    except:
        return articles[0]['title']

def generate_morning_briefing():
    keywords = [
        "건축 법규 정책 지침", "용적률 완화", "부동산 대책", 
        "정비사업 시공사 선정", "정비계획 신통기획", "설계자 입찰 신탁사지정", 
        "건축심의 사업시행인가 당선",
        "해안건축", "ANU", "토문건축", "건원건축", "하우드", 
        "삼하건축", "AB라인", "삼우종합건축사사무소", "진양엔지니어링"
    ]
    all_articles = []
    print("  - 브리핑용 기사 수집 중...")
    for kw in keywords:
        # 업계 동향은 최근 2일(48시간) 이내 뉴스만
        articles = fetch_naver_news_rss(kw, max_days=2)
        all_articles.extend(articles)
        time.sleep(0.5)
        
    if not all_articles:
        return "<p>금일 수집된 주요 업계 동향 뉴스가 없습니다.</p>", all_articles
        
    articles_text = "\n".join([f"- {a['title']}" for a in all_articles[:40]]) # 최대 40개 제목만
    prompt = f"""
다음은 오늘자 건축/부동산/정비사업 관련 최신 뉴스 기사 제목들입니다.
이 기사들을 분석하여 가장 중요한 트렌드를 파악하고, 다음 3가지 카테고리로 묶어서 '모닝 브리핑' 형태의 HTML 코드로 작성하세요.

[카테고리]
1. 정책 및 법규 동향 (용적률, 부동산 대책, 지침 등)
2. 주요 수주 및 인허가 (시공사 선정, 신통기획, 심의 통과 등)
3. 경쟁사 및 업계 동향 (주요 설계사무소 소식 등)

각 카테고리별로 핵심 내용을 2~3개의 글머리 기호(<li>)로 요약하세요. 
출력은 반드시 <div> 태그로 시작하는 HTML 형식이어야 합니다. (마크다운 백틱 쓰지 말것)

형식 예시:
<div>
  <h4 style="color:#0066cc; font-weight:700; margin-bottom:8px;">🏛️ 정책 및 법규 동향</h4>
  <ul style="margin-bottom:16px;">
    <li>서울시, 재개발 용적률 완화 ...</li>
  </ul>
  <h4 style="color:#0066cc; font-weight:700; margin-bottom:8px;">🏗️ 주요 수주 및 인허가</h4>
  ...
</div>

기사 제목들:
{articles_text}
"""
    try:
        response = model.generate_content(prompt)
        html = response.text.strip()
        if html.startswith("```html"): html = html[7:]
        if html.endswith("```"): html = html[:-3]
        
        # 40개 기사 원본 링크를 스크롤 가능한 UI로 추가
        links_html = f'''
        <div style="margin-top:24px; padding-top:16px; border-top:1px solid #e0e0e0;">
            <h4 style="color:#1d1d1f; font-weight:600; margin-bottom:12px; font-size:16px;">📰 오늘의 주요 뉴스 원본 링크 (총 {min(40, len(all_articles))}건)</h4>
            <div style="max-height:400px; overflow-y:auto; padding-right:8px; border: 1px solid #f0f0f0; border-radius: 8px; padding: 12px; background: #fafafc;">
                <ul style="list-style-type:none; padding-left:0; margin:0; display:flex; flex-direction:column; gap:10px;">
        '''
        
        # Sort articles by title to slightly randomize or just take top 40 (we can just take top 40 as they were fetched)
        for a in all_articles[:40]:
            links_html += f"<li><a href='{a['link']}' target='_blank' style='color:#0066cc; text-decoration:none; font-size:14px; line-height:1.4;'>🔗 {a['title']}</a></li>"
        
        links_html += '''
                </ul>
            </div>
        </div>
        '''
        
        return html.strip() + links_html, all_articles
    except Exception as e:
        print(f"❌ 브리핑 생성 실패: {e}")
        return "<p>AI 브리핑 생성 중 오류가 발생했습니다.</p>", all_articles


def update_knowledge_db(articles, bucket):
    if not articles: return
    print("5. 지식DB(아카이브) AI 태깅 및 업데이트 중...")
    
    # 중복 제거 (링크 기준)
    unique_articles = []
    seen = set()
    for a in articles:
        if a['link'] not in seen:
            seen.add(a['link'])
            unique_articles.append(a)
            
    # Load existing kdb
    kdb_blob = bucket.blob("knowledge_db.json")
    kdb = []
    if kdb_blob.exists():
        try:
            kdb = json.loads(kdb_blob.download_as_string())
        except:
            pass
            
    existing_links = {item['link'] for item in kdb}
    new_articles = [a for a in unique_articles if a['link'] not in existing_links][:40] # 최근 것만
    
    if not new_articles:
        print(" -> 새로 추가할 지식DB 데이터가 없습니다.")
        return
        
    titles = [a['title'] for a in new_articles]
    titles_text = "\n".join([f"{i}. {t}" for i, t in enumerate(titles)])
    
    prompt = f"""다음 기사 제목들을 읽고, 건축/정비사업/부동산 관점에서 핵심 해시태그(예: #모아타운, #신속통합기획, #용적률, #건축법, #시공사선정 등)를 1~3개씩 추출하세요.
반드시 아래의 JSON 형식으로만 응답하세요. (마크다운 백틱 없이 순수 JSON만 출력)
{{
  "0": ["#태그1", "#태그2"],
  "1": ["#태그3"]
}}

기사 제목:
{titles_text}
"""
    try:
        response = model.generate_content(prompt)
        res_text = response.text.strip()
        if res_text.startswith("```json"): res_text = res_text[7:]
        if res_text.startswith("```"): res_text = res_text[3:]
        if res_text.endswith("```"): res_text = res_text[:-3]
        
        tags_dict = json.loads(res_text.strip())
        
        today_str = datetime.datetime.now().strftime("%Y-%m-%d")
        
        for i, article in enumerate(new_articles):
            idx_str = str(i)
            tags = tags_dict.get(idx_str, ["#건축/부동산"])
            kdb.insert(0, {
                "title": article['title'],
                "link": article['link'],
                "desc": article['desc'],
                "date": today_str,
                "tags": tags
            })
            
        # 유지할 최대 아카이브 개수 (예: 1000개)
        kdb = kdb[:1000]
        
        kdb_blob.upload_from_string(json.dumps(kdb, ensure_ascii=False, indent=2))
        print(f" -> 지식DB에 {len(new_articles)}개 항목 추가 완료!")
        
    except Exception as e:
        print(f"❌ 지식DB 업데이트 실패: {e}")


def main():
    print(f"[{datetime.datetime.now()}] 🤖 AI 뉴스 수집 봇 시작...")
    storage_client = storage.Client()
    bucket = storage_client.bucket(GCS_BUCKET)
    
    print("1. 주간보고서 OCR 텍스트 로드 중...")
    full_text = get_latest_week_ocr_texts(bucket)
    
    print("2. AI로 프로젝트 이름 추출 중...")
    projects = extract_project_names_with_ai(full_text)
    projects = list(set([p for p in projects if len(p) >= 3]))
    print(f"-> {len(projects)}개 프로젝트 추출 완료: {projects}")
    
    print("3. 우리 사업지 30일 기준 뉴스 수집 중...")
    news_updates = []
    for proj in projects:
        articles = fetch_naver_news_rss(proj, max_days=30)
        if articles:
            summary = summarize_project_news_with_ai(proj, articles)
            if summary:
                news_updates.append({"name": proj, "content": summary, "articles": articles})
        time.sleep(1)
        
    print("4. 업계 동향 모닝 브리핑 생성 중...")
    briefing_html, all_articles = generate_morning_briefing()
    update_knowledge_db(all_articles, bucket)
    
    print("6. workspace.json 업데이트 중...")
    workspace_blob = bucket.blob("workspace.json")
    ws_data = {}
    if workspace_blob.exists():
        ws_data = json.loads(workspace_blob.download_as_string())
    
    ws_data["updated_at"] = f"{datetime.datetime.now().strftime('%Y.%m.%d %H:%M')} (AI 모닝 브리핑 자동 동기화)"
    if "dashboard" not in ws_data: ws_data["dashboard"] = {}
        
    ws_data["dashboard"]["news_updates"] = news_updates
    ws_data["dashboard"]["morning_briefing"] = briefing_html
    
    workspace_blob.upload_from_string(json.dumps(ws_data, ensure_ascii=False, indent=2))
    print(f"✅ GCS 업데이트 완료! (gs://{GCS_BUCKET}/workspace.json)")

if __name__ == "__main__":
    main()
