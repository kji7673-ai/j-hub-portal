-- 4. 위클리 리포트 (Weekly Reports) 테이블
CREATE TABLE IF NOT EXISTS public.weekly_reports (
    id SERIAL PRIMARY KEY,
    file_id VARCHAR(50) UNIQUE NOT NULL,
    original_name TEXT NOT NULL,
    uploader VARCHAR(255) NOT NULL,
    department VARCHAR(255) NOT NULL,
    week VARCHAR(50) NOT NULL,
    ocr_text TEXT,
    status VARCHAR(50) DEFAULT 'pending',
    created_at TIMESTAMPTZ DEFAULT NOW()
);
