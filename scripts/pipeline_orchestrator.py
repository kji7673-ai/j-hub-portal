#!/usr/bin/env python3
import os
import sys
import subprocess
import logging
import traceback
from datetime import datetime

# Logging setup
LOG_DIR = os.path.join(os.path.dirname(os.path.dirname(__file__)), 'data')
os.makedirs(LOG_DIR, exist_ok=True)
LOG_FILE = os.path.join(LOG_DIR, 'pipeline.log')

logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s [%(levelname)s] %(message)s',
    handlers=[
        logging.FileHandler(LOG_FILE, encoding='utf-8'),
        logging.StreamHandler(sys.stdout)
    ]
)
logger = logging.getLogger(__name__)

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
PROJECT_ROOT = os.path.dirname(SCRIPT_DIR)

def run_step(step_name, script_name, *args):
    logger.info(f"Starting: {step_name} ({script_name})")
    script_path = os.path.join(SCRIPT_DIR, script_name) if not script_name.startswith('..') else os.path.join(PROJECT_ROOT, os.path.basename(script_name))

    cmd = [sys.executable, script_path] + list(args)
    try:
        result = subprocess.run(cmd, check=True, capture_output=True, text=True)
        logger.info(f"✅ Success: {step_name}")
        for line in result.stdout.splitlines():
            if line.strip(): logger.debug(line)
        return True
    except subprocess.CalledProcessError as e:
        logger.error(f"❌ Failed: {step_name} (Exit {e.returncode})")
        logger.error(e.stderr)
        return False

def main():
    logger.info("==========================================")
    logger.info("🔄 J-Hub Python Pipeline Orchestrator Started")

    success = True

    # STEP 0: Generate weekly template
    success &= run_step("[0/7] 주간 보고서 템플릿 생성", "generate_weekly_report.py")

    # STEP 1: Law crawler
    success &= run_step("[1/7] 법규/정책 동향 크롤링", "crawl_law_updates.py", "--days", "14")

    # STEP 1.5: Zero-Reporting Injection (Disabled by user request)
    # success &= run_step("[1.5/7] Zero-Reporting JSON 렌더링 주입", "render_journals.py")

    # STEP 1.6: Markdown Journal Injection
    # success &= run_step("[1.6/7] 주간업무보고직접입력(마크다운) 주입", "render_markdown_journals.py")

    # STEP 2: Parse weekly report
    import glob
    reports = glob.glob(os.path.join(PROJECT_ROOT, 'reports', '*주간 보고.html'))
    reports.sort(key=os.path.getmtime, reverse=True)
    if reports:
        success &= run_step("[2/7] 주간 보고서 파싱", "parse_weekly_report.py", reports[0])
    else:
        logger.warning("⚠️ 주간 보고서 미발견 - 건너뜀")

    # STEP 3: Seoul API
    seoul_api_key = os.environ.get('SEOUL_API_KEY', '')
    if seoul_api_key:
        success &= run_step("[3/7] 서울시 공고 연동", "update_workspace_api.py", seoul_api_key)
    else:
        logger.warning("⚠️ SEOUL_API_KEY 미설정 - 더미 데이터 사용")
        success &= run_step("[3/7] 서울시 공고 연동", "update_workspace_api.py")

    # STEP 4: Daily pipeline (Disabled by user request)
    # success &= run_step("[4/7] 시사 기사 100선 크롤링", "pipeline_daily.py")

    # STEP 4.5: AI Search (Gemini Grounding) (Disabled by user request)
    # success &= run_step("[4.5/7] AI 실시간 검색 및 요약", "fetch_ai_news.py")

    # STEP 5: Compile articles
    success &= run_step("[5/7] 기사 컴파일", "compile_articles.py")

    # STEP 6: Rebuild index.html
    success &= run_step("[6/7] index.html 재빌드", "../build_jhub.py")

    # STEP 7: Smoke Test
    smoke_pass = run_step("[7/7] 빌드 검증 (Smoke Test)", "validate_build.py")
    success &= smoke_pass
    if not smoke_pass:
        logger.critical("🚨 CRITICAL: Smoke Test 실패! 백업에서 롤백합니다.")
        idx = os.path.join(PROJECT_ROOT, 'index.html')
        bak = os.path.join(PROJECT_ROOT, 'index.html.bak')
        if os.path.exists(bak):
            import shutil
            shutil.copy2(bak, idx)
            logger.info("🔄 롤백 완료: index.html.bak -> index.html")

    # STEP 8: Supabase Sync
    success &= run_step("[8/8] Supabase 동기화", "sync_workspace_to_supabase.py")

    logger.info(f"✅ Pipeline Finished. Overall Success: {success}")
    logger.info("==========================================")

    if not success:
        sys.exit(1)

if __name__ == '__main__':
    main()
