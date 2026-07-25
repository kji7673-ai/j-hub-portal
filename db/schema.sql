-- J-Hub 컨텐츠 (논어 및 읽을거리) Supabase 스키마 

-- 1. 읽을거리 (Articles) 테이블
CREATE TABLE IF NOT EXISTS public.articles (
    id SERIAL PRIMARY KEY,
    category VARCHAR(255) NOT NULL,
    title TEXT NOT NULL,
    excerpt TEXT NOT NULL,          -- 10줄 이상 심층 본문
    meta VARCHAR(255),              -- 언론사 | 날짜
    glossary JSONB DEFAULT '[]',    -- 용어 설명 객체 배열 [{"term": "...", "desc": "..."}]
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 2. 논어 (Analects) 테이블
CREATE TABLE IF NOT EXISTS public.analects (
    id SERIAL PRIMARY KEY,
    hanja TEXT NOT NULL,
    korean TEXT NOT NULL,
    characters JSONB DEFAULT '[]',  -- 한자 뜻풀이 배열 [{"char": "溫", "reading": "익힐 온", "color": "#1d1d1f"}]
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 3. 기존 user_credentials 테이블 확장 (사번, 부서명, 직급)
-- 이미 테이블이 존재한다면 ALTER TABLE 구문만 실행하세요.
ALTER TABLE public.user_credentials 
ADD COLUMN IF NOT EXISTS department VARCHAR(255),
ADD COLUMN IF NOT EXISTS position VARCHAR(255),
ADD COLUMN IF NOT EXISTS employee_id VARCHAR(255);
