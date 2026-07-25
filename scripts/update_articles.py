#!/usr/bin/env python3
"""
update_articles.py
LLM (OpenAI)을 사용하여 기사 본문을 10줄 이상으로 심층 확장하고, 용어 설명(glossary)을 생성하며,
새로운 논어(한자 뜻풀이 포함)를 생성하여 Supabase DB에 직접 적재합니다.
"""

import os
import json
import sys
from pydantic import BaseModel
from typing import List, Optional
from openai import OpenAI
from dotenv import load_dotenv
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from db.supabase_client import get_supabase_client

load_dotenv()

client = OpenAI(api_key=os.environ.get("OPENAI_API_KEY"))

# -----------------
# 1. Pydantic 스키마 정의 (강제화)
# -----------------

class GlossaryItem(BaseModel):
    term: str
    desc: str

class ArticleEnrichment(BaseModel):
    excerpt: str
    glossary: List[GlossaryItem]

class CharacterItem(BaseModel):
    char: str
    reading: str
    color: str

class AnalectGeneration(BaseModel):
    hanja: str
    korean: str
    characters: List[CharacterItem]


def enrich_article(title: str, category: str, publisher: str) -> ArticleEnrichment:
    """단순 제목만 있는 기사를 10줄 이상의 심층 분석 본문과 용어 설명으로 확장합니다."""
    prompt = f"""
    당신은 건축, 부동산, 도시 정책 전문 에디터입니다.
    다음 기사 제목을 바탕으로 10줄 이상의 상세하고 깊이 있는 본문(excerpt)을 작성하고,
    본문에 등장하는 전문 용어 3개 이상의 뜻풀이(glossary)를 작성해 주세요.
    
    기사 카테고리: {category}
    언론사: {publisher}
    기사 제목: {title}
    
    반드시 다음 사항을 지켜주세요:
    1. 본문(excerpt)은 절대로 1~2줄로 요약하지 마시고, 최소 10문장 이상으로 풍부한 배경지식과 분석을 덧붙여 작성하세요. (치명적 결함 방지)
    2. 용어 설명(glossary)은 실무자에게 도움되는 수준으로 명확히 작성하세요.
    """
    
    completion = client.beta.chat.completions.parse(
        model="gpt-4o-mini",
        messages=[
            {"role": "system", "content": "You are a professional editor. Always output in the required JSON schema."},
            {"role": "user", "content": prompt}
        ],
        response_format=ArticleEnrichment,
        temperature=0.7,
    )
    return completion.choices[0].message.parsed


def generate_daily_analect() -> AnalectGeneration:
    """매일 새로운 논어 구절과 한자 뜻풀이를 생성합니다."""
    prompt = """
    건축사 및 임원진이 아침에 읽기 좋은 지혜가 담긴 '논어' 또는 고사성어 구절 1개를 선정해 주세요.
    반드시 다음 사항을 지켜주세요:
    1. hanja: 한문 원문 (띄어쓰기 포함)
    2. korean: 한국어 해석 (따옴표로 감싸서)
    3. characters: 문장에 포함된 주요 한자들의 개별 음과 뜻. color는 기본적으로 "#1d1d1f"를 사용하되, 강조하고 싶은 핵심 한자 1~2개는 "#0066cc" (파란색)으로 지정하세요.
    """
    
    completion = client.beta.chat.completions.parse(
        model="gpt-4o-mini",
        messages=[
            {"role": "system", "content": "You are a classical literature expert. Output strictly according to the JSON schema."},
            {"role": "user", "content": prompt}
        ],
        response_format=AnalectGeneration,
        temperature=0.8,
    )
    return completion.choices[0].message.parsed


def main():
    if not os.environ.get("OPENAI_API_KEY"):
        print("❌ OPENAI_API_KEY 환경 변수가 설정되어 있지 않습니다.")
        sys.exit(1)
        
    supabase = get_supabase_client()
    if not supabase:
        print("❌ Supabase 클라이언트 연결 실패.")
        sys.exit(1)

    print("🚀 [1/3] 오늘의 논어 생성 중...")
    try:
        analect_data = generate_daily_analect()
        supabase.table('analects').insert({
            "hanja": analect_data.hanja,
            "korean": analect_data.korean,
            "characters": [c.model_dump() for c in analect_data.characters]
        }).execute()
        print(f"✅ 논어 DB 적재 완료: {analect_data.hanja}")
    except Exception as e:
        print(f"❌ 논어 생성 및 적재 실패: {e}")

    print("\n🚀 [2/3] 로컬 기사 데이터(daily_articles.json) 읽기 및 LLM 심층 확장...")
    data_path = os.path.join(os.path.dirname(__file__), '../data/daily_articles.json')
    if not os.path.exists(data_path):
        print(f"❌ {data_path} 파일이 없습니다. pipeline_daily.py를 먼저 실행하세요.")
        sys.exit(1)
        
    with open(data_path, 'r', encoding='utf-8') as f:
        articles = json.load(f)
        
    # 시연을 위해 상위 5개의 기사만 심층 확장 처리 (전체 처리 시 토큰/시간 과다 소모 방지)
    top_n = 5
    print(f"총 {len(articles)}개 기사 중 상위 {top_n}개를 심층 확장하여 DB에 적재합니다.")
    
    for i, article in enumerate(articles[:top_n]):
        title = article.get("title", "")
        cat = article.get("category", "")
        meta = article.get("meta", "")
        publisher = meta.split("|")[0].strip() if "|" in meta else "알 수 없음"
        
        print(f"   ({i+1}/{top_n}) 기사 분석 중: {title[:30]}...")
        
        try:
            enriched = enrich_article(title, cat, publisher)
            
            # DB 삽입
            supabase.table('articles').insert({
                "category": cat,
                "title": title,
                "excerpt": enriched.excerpt,
                "meta": meta,
                "glossary": [g.model_dump() for g in enriched.glossary]
            }).execute()
            print(f"     ✅ DB 적재 완료 (본문 길이: {len(enriched.excerpt)}자, 용어 설명: {len(enriched.glossary)}개)")
        except Exception as e:
            print(f"     ❌ 에러 발생: {e}")
            
    print("\n🚀 [3/3] 작업 완료!")
    print("프론트엔드 연동을 위해 /api/articles 및 /api/analects 엔드포인트를 호출하여 결과를 확인하세요.")

if __name__ == "__main__":
    main()
