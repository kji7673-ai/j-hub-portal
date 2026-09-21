import os
import json
import datetime
import time
import feedparser
from google.cloud import storage
import google.generativeai as genai

# --- 1. 설정 및 환경변수 로드 ---
GCS_BUCKET = os.environ.get("GCS_BUCKET_NAME", "j-hub-portal-db-bucket-jyeng-ai")
GEMINI_API_KEY = os.environ.get("GEMINI_API_KEY", "")

if GEMINI_API_KEY:
    genai.configure(api_key=GEMINI_API_KEY)
    model = genai.GenerativeModel("gemini-1.5-flash")
else:
    print("❌ [오류] GEMINI_API_KEY가 없습니다.")
    exit(1)

def get_latest_week_ocr_texts(bucket):
    """GCS의 manifest.json을 읽고 최신 주차의 full_text를 모두 합쳐서 반환"""
    try:
        blob = bucket.blob("reports/weekly/uploads/manifest.json")
        if not blob.exists():
            print("⚠️ manifest.json이 없습니다.")
            return ""
        manifest = json.loads(blob.download_as_string())
        
        # 최신 주차 찾기
        weeks = sorted(list(set([m.get("week") for m in manifest if m.get("week")])), reverse=True)
        if not weeks:
            return ""
        
        latest_week = weeks[0]
        texts = []
        for m in manifest:
            if m.get("week") == latest_week and m.get("full_text"):
                texts.append(m.get("full_text"))
                
        return "\n\n".join(texts)
    except Exception as e:
        print(f"❌ OCR 텍스트 로드 실패: {e}")
        return ""

def extract_project_names_with_ai(full_text):
    """Gemini를 사용해 OCR 텍스트에서 진행 중인 프로젝트 이름들을 추출"""
    if not full_text.strip():
        return []
    
    prompt = f"""
다음은 여러 부서의 주간업무보고서 텍스트입니다.
이 텍스트 안에서 '프로젝트', '재개발', '재건축', '모아타운', '도심복합' 등과 관련된 **현재 진행 중이거나 검토 중인 정비사업 현장 이름들**을 모두 찾아내세요.
결과는 오직 프로젝트 이름만 쉼표(,)로 구분해서 한 줄로 출력하세요. 다른 말은 절대 덧붙이지 마세요.

예시 출력: 수택동 재개발, 창신10구역 재개발, 마천5구역 재개발

텍스트:
{full_text[:30000]}
"""
    try:
        response = model.generate_content(prompt)
        text = response.text.strip()
        projects = [p.strip() for p in text.split(",") if p.strip()]
        return projects
    except Exception as e:
        print(f"❌ AI 프로젝트 추출 실패: {e}")
        return []

def fetch_naver_news_rss(query):
    """네이버 뉴스 RSS 검색"""
    url = f"https://newssearch.naver.com/search.naver?where=rss&query={query}"
    try:
        feed = feedparser.parse(url)
        articles = []
        for entry in feed.entries[:3]: # 상위 3개만
            # 날짜 비교 (24시간 이내)
            try:
                # RSS 날짜 형식 파싱
                published_tuple = feedparser._parse_date(entry.published)
                published_dt = datetime.datetime.fromtimestamp(time.mktime(published_tuple))
                now = datetime.datetime.now()
                if (now - published_dt).total_seconds() <= 48 * 3600: # 48시간 이내
                    articles.append({
                        "title": entry.title,
                        "link": entry.link,
                        "desc": entry.description
                    })
            except:
                pass
        return articles
    except Exception as e:
        print(f"❌ 뉴스 검색 실패 ({query}): {e}")
        return []

def summarize_news_with_ai(project_name, articles):
    """Gemini를 사용해 기사들을 1~2줄로 요약"""
    if not articles:
        return None
        
    articles_text = "\n".join([f"- {a['title']}: {a['desc']}" for a in articles])
    prompt = f"""
다음은 '{project_name}' 정비사업 관련 최신 뉴스 기사들입니다.
이 기사들의 핵심 이슈(선정, 심의, 이슈, 갈등 등)를 종합하여 딱 1~2줄로 간결하고 명확하게 요약하세요.
뉴스 앵커가 브리핑하듯 전문가적이고 건조한 톤으로 작성하세요.

기사:
{articles_text}
"""
    try:
        response = model.generate_content(prompt)
        return response.text.strip()
    except:
        return articles[0]['title'] # 실패 시 첫 번째 기사 제목 반환

def main():
    print(f"[{datetime.datetime.now()}] 🤖 AI 뉴스 수집 봇 시작...")
    
    storage_client = storage.Client()
    bucket = storage_client.bucket(GCS_BUCKET)
    
    print("1. 주간보고서 OCR 텍스트 로드 중...")
    full_text = get_latest_week_ocr_texts(bucket)
    
    print("2. AI로 프로젝트 이름 추출 중...")
    projects = extract_project_names_with_ai(full_text)
    # 중복 제거 및 필터링
    projects = list(set([p for p in projects if len(p) >= 3]))
    print(f"-> {len(projects)}개 프로젝트 추출 완료: {projects}")
    
    print("3. 각 프로젝트별 최신 네이버 뉴스 검색 및 AI 요약 중...")
    news_updates = []
    
    for proj in projects:
        print(f"  - 검색 중: {proj}")
        articles = fetch_naver_news_rss(proj)
        if articles:
            summary = summarize_news_with_ai(proj, articles)
            if summary:
                news_updates.append({
                    "name": proj,
                    "content": summary,
                    "articles": articles
                })
        time.sleep(1) # API Rate limit 방지
        
    print(f"-> 총 {len(news_updates)}건의 주요 뉴스 업데이트 생성됨.")
    
    # 4. workspace.json 다운로드 및 병합
    workspace_blob = bucket.blob("workspace.json")
    ws_data = {}
    if workspace_blob.exists():
        ws_data = json.loads(workspace_blob.download_as_string())
    
    # 데이터 구조 업데이트
    ws_data["updated_at"] = f"{datetime.datetime.now().strftime('%Y.%m.%d %H:%M')} (AI 네이버 뉴스 봇 자동 동기화)"
    if "dashboard" not in ws_data:
        ws_data["dashboard"] = {}
        
    ws_data["dashboard"]["news_updates"] = news_updates
    
    # 5. 다시 GCS에 업로드
    workspace_blob.upload_from_string(json.dumps(ws_data, ensure_ascii=False, indent=2))
    print(f"✅ GCS workspace.json 업데이트 완료! (gs://{GCS_BUCKET}/workspace.json)")
    print("🎉 AI 현장 뉴스 크롤링 파이프라인 종료.")

if __name__ == "__main__":
    main()
