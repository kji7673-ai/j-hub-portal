#!/usr/bin/env python3
import os
import sys
import json
import re
from datetime import datetime
from google import genai
from google.genai import types

def load_env():
    env_path = os.path.join(os.path.dirname(os.path.dirname(__file__)), '.env')
    if os.path.exists(env_path):
        with open(env_path, 'r', encoding='utf-8') as f:
            for line in f:
                line = line.strip()
                if line and not line.startswith('#') and '=' in line:
                    key, val = line.split('=', 1)
                    os.environ[key.strip()] = val.strip()

def fetch_ai_news():
    load_env()
    api_key = os.environ.get('GEMINI_API_KEY')
    if not api_key:
        print("⚠️ No GEMINI_API_KEY found. Skipping AI fetch.")
        return

    print("🚀 AI 기반 실시간 리서치(Gemini Search Grounding) 시작...")

    # We will instantiate the client
    client = genai.Client()

    # Load workspace.json to extract active projects
    ws_path = os.path.join(os.path.dirname(os.path.dirname(__file__)), 'src', 'data', 'workspace.json')
    queries = [
        "서울시 정비사업 예산 삭감 및 인허가 지연 이슈",
        "종로구청장 재개발 전면 재검토 및 정책 변화",
        "인천 중구청 (송월동 등) 정비사업 관련 주요 논란",
        "서울시 재개발 재건축 정비사업 정책 동향, 변경, 완화사항, 조례 개정",
        "경기도 재개발 재건축 정비사업 정책 동향, 변경, 완화사항, 조례 개정",
        "부산시 정비사업 정책 동향, 변경, 완화사항, 조례 개정",
        "대구시 정비사업 정책 동향, 변경, 완화사항, 조례 개정",
        "인천시 정비사업 정책 동향, 변경, 완화사항, 조례 개정",
        "광주시 정비사업 정책 동향, 변경, 완화사항, 조례 개정",
        "대전시 정비사업 정책 동향, 변경, 완화사항, 조례 개정",
        "모아타운, 신속통합기획, 역세권개발 주요 사업방식 정책 동향 및 완화사항"
    ]

    try:
        if os.path.exists(ws_path):
            with open(ws_path, 'r', encoding='utf-8') as f:
                ws_data = json.load(f)

            projects = []
            proj_data = ws_data.get('projects', {})
            for dept in ['design_dept', 'urban_dev_dept', 'urban_plan_dept', 'strategy_bids']:
                projects.extend(proj_data.get(dept, []))

            # 모든 프로젝트 추출 (전수 모니터링)
            target_projects = [p['name'] for p in projects if 'name' in p]
            if "창신10구역" not in [p.replace(" ", "") for p in target_projects]:
                target_projects.append("창신10구역")

            import re
            regions_set = set()
            types_set = set()

            for proj in target_projects:
                queries.append(f"{proj} 재개발 재건축 인허가 동향 및 주요 이슈")

                # 지자체명 자동 추출 (예: 서울시, 종로구, 광진구 등)
                match_region = re.findall(r'([가-힣]+[시도구군])', proj)
                for m in match_region:
                    if m not in ["신도시"]: # 제외어
                        regions_set.add(m)

                # 사업방식 자동 추출
                biz_types = ["모아타운", "신속통합", "공공재개발", "역세권", "도심복합", "재개발", "재건축", "리모델링"]
                for b in biz_types:
                    if b in proj:
                        types_set.add(b)

            # 핀셋 쿼리 추가
            for r in regions_set:
                queries.append(f"{r}청장 정비사업 정책 동향 및 조례개정 완화사항")
            for t in types_set:
                queries.append(f"{t} 사업방식 특례 완화 및 최신 법규 동향")

            project_names_str = ", ".join(target_projects)
    except Exception as e:
        print(f"⚠️ workspace.json 읽기 실패: {e}")

    # Deduplicate while preserving order
    queries = list(dict.fromkeys(queries))
    all_articles = []
    today_str = datetime.now().strftime("%Y.%m.%d")

    for query in queries:
        print(f"   🔍 AI 리서치 진행 중: '{query}'")
        try:
            prompt = (
                f"최신 인터넷을 검색하여 '{query}'에 대한 가장 중요한 핵심 사실 3~4가지를 한국어로 정리해주세요.\n"
                f"당사의 주요 프로젝트 리스트는 다음과 같습니다: [{project_names_str}]\n\n"
                "해당 내용이 다음 중 어디에 속하는지 명확히 문맥을 분석하세요:\n"
                "1. 긴급 리스크: 정비사업(재개발/재건축) 인허가 지연, 사업성 악화, 구청장/시장의 정책 기조 부정적 변화(전면 재검토, 예산 삭감 등), 주민 반대 및 집단 소송 등.\n"
                "2. 정책/조례 개정: 기준 완화, 조례 개정, 정비사업 활성화 정책 발표 등.\n"
                "3. 일반 동향: 위 두 가지에 속하지 않는 단순 지역 소식이나 일반 정보.\n"
                "분석 후 `classification` 필드에 '긴급 리스크', '정책/조례 개정', '일반 동향' 중 하나를 정확히 출력하세요.\n"
                "또한, 검색된 뉴스가 위 주요 프로젝트 리스트 중 어떤 현장에 영향을 미치거나 직접 연관이 있는지 딥 매핑하여 `related_tags` 배열에 관련 프로젝트명들을 담아주세요 (관련 현장이 전혀 없으면 빈 배열 []).\n"
                "응답은 반드시 아래 JSON 형식만 반환해야 합니다(백틱 생략 가능, 순수 JSON만):\n"
                "{\n"
                '  "title": "[핵심을 요약한 한 줄 제목]",\n'
                '  "excerpt": "[1. ~\\n2. ~\\n3. ~ 형식의 3~4줄 요약 문장]",\n'
                '  "source": "[가장 많이 참고한 언론사 또는 출처명]",\n'
                '  "url": "[참고한 가장 중요한 원문 기사 실제 URL 링크]",\n'
                '  "classification": "긴급 리스크 또는 정책/조례 개정 또는 일반 동향",\n'
                '  "related_tags": ["관련프로젝트명1", "관련프로젝트명2"]\n'
                "}"
            )

            response = client.models.generate_content(
                model='gemini-3.5-flash',
                contents=prompt,
                config=types.GenerateContentConfig(
                    temperature=0.0
                )
            )

            text = response.text.strip()
            # Clean markdown JSON block if present
            text = re.sub(r'^```json\s*', '', text)
            text = re.sub(r'```$', '', text).strip()

            try:
                parsed = json.loads(text)
                title = parsed.get('title', f"{query} 동향")
                excerpt = parsed.get('excerpt', text[:200])
                source = parsed.get('source', 'Google 검색')
                url = parsed.get('url', f"https://www.google.com/search?q={query.replace(' ', '+')}")
                classification = parsed.get('classification', '일반 동향')
                related_tags = parsed.get('related_tags', [])

                # Semantic Risk/Policy Injection Logic is handled by update_workspace_api.py now
                # We just pass the clean classification

                all_articles.append({
                    "category": "AI 리서치 동향",
                    "title": title,
                    "excerpt": excerpt.replace('\n', '<br>'),
                    "meta": f"Gemini & {source} | {today_str}",
                    "url": url,
                    "classification": classification,
                    "related_tags": related_tags
                })
                print(f"   ✅ [성공] '{title}' 요약 완료")
            except Exception as e:
                print(f"   ⚠️ [JSON 파싱 실패] 원본 텍스트 일부: {text[:100]}... / Error: {e}")

        except Exception as e:
            print(f"   ⚠️ [AI 리서치 실패] '{query}': {e}")

    data_dir = os.path.join(os.path.dirname(os.path.dirname(__file__)), 'data')
    os.makedirs(data_dir, exist_ok=True)
    out_path = os.path.join(data_dir, 'ai_articles.json')

    with open(out_path, 'w', encoding='utf-8') as f:
        json.dump(all_articles, f, ensure_ascii=False, indent=4)

    print(f"\n✅ AI 리서치 총 {len(all_articles)}건 저장 완료: {out_path}")

if __name__ == "__main__":
    fetch_ai_news()
