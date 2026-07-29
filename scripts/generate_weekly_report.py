import os
import glob
import datetime
import math
import shutil
import re

REPORTS_DIR = os.path.join(os.path.dirname(__file__), '..', 'reports')

# ── 비즈니스 주차 전환 기준 ──────────────────────────────
# 금요일(weekday=4) 18시 이후 → 다음 주차로 전환
CUTOFF_WEEKDAY = 4   # 금요일
CUTOFF_HOUR = 18     # 오후 6시

def get_business_date(dt=None):
    """비즈니스 주차 기준 날짜를 반환.
    금요일 18시 이후 ~ 일요일은 '다음 주 월요일'로 간주."""
    if dt is None:
        dt = datetime.datetime.now()
    weekday = dt.weekday()  # 0=월, 4=금, 5=토, 6=일
    if weekday == CUTOFF_WEEKDAY and dt.hour >= CUTOFF_HOUR:
        # 금요일 18시 이후 → +3일 (월요일)
        dt = dt + datetime.timedelta(days=3)
    elif weekday == 5:  # 토요일 → +2일
        dt = dt + datetime.timedelta(days=2)
    elif weekday == 6:  # 일요일 → +1일
        dt = dt + datetime.timedelta(days=1)
    return dt

def get_week_of_month(dt):
    """주어진 날짜의 월 기준 주차를 반환합니다."""
    first_day = dt.replace(day=1)
    dom = dt.day
    adjusted_dom = dom + first_day.weekday()
    return int(math.ceil(adjusted_dom/7.0))

def main():
    print("=" * 60)
    print("🚀 주간 보고서 자동 생성기 (generate_weekly_report.py)")
    print("=" * 60)
    
    now = datetime.datetime.now()
    biz_date = get_business_date(now)
    year = biz_date.year
    month = biz_date.month
    week_of_month = get_week_of_month(biz_date)
    
    print(f"📅 현재 시각: {now.strftime('%Y-%m-%d %H:%M (%A)')}")
    print(f"📅 비즈니스 주차 기준: {biz_date.strftime('%Y-%m-%d (%A)')} → {month}월 {week_of_month}주차")
    
    target_filename = f"{year}년 {month}월 {week_of_month}주차 주간 보고.html"
    target_path = os.path.join(REPORTS_DIR, target_filename)
    
    if os.path.exists(target_path):
        print(f"✅ 이번 주 보고서가 이미 존재합니다: {target_filename}")
        return
        
    print(f"🔍 최신 보고서 템플릿 검색 중...")
    pattern = os.path.join(REPORTS_DIR, '*주간*보고*.html')
    files = glob.glob(pattern)
    if not files:
        print("❌ 기존 보고서를 찾을 수 없습니다. 템플릿 복제가 불가능합니다.")
        return
        
    # 이름 정렬하면 대충 최근순이 됨 (연/월/주차 패턴이므로)
    files.sort(reverse=True)
    latest_report = files[0]
    
    print(f"📄 복제 대상: {os.path.basename(latest_report)}")
    print(f"✨ 생성 대상: {target_filename}")
    
    # 1. 파일 복사
    shutil.copy2(latest_report, target_path)
    
    with open(target_path, 'r', encoding='utf-8') as f:
        content = f.read()
        
    print("🧹 이전 주차 정적 데이터(하드코딩 HTML)를 삭제하고 Cover Page만 남깁니다.")
    cover_end_marker = '<div class="page page-intro">'
    idx = content.find(cover_end_marker)
    if idx != -1:
        content = content[:idx] + '</body>\n</html>'
    else:
        print("⚠️ 주의: Cover Page 끝을 찾지 못했습니다.")

    # 2. 내용 일부 수정 (제목 업데이트 등)
    try:
        # 기존 주입 블록 제거 (멱등성 보장 및 찌꺼기 방지)
        content = re.sub(
            r'<!-- ═+\s*-->\s*<!-- 📷 OCR 승인 텍스트 자동 주입 섹션.*?</section>\s*',
            '',
            content,
            flags=re.DOTALL
        )
            
        # 간단한 정규식으로 title 태그나 h1/h2 제목의 주차 교체 시도
        old_pattern = re.search(r'(\d{4})년\s*(\d{1,2})월\s*(\d{1,2})주차', content)
        if old_pattern:
            old_str = old_pattern.group(0)
            new_str = f"{year}년 {month}월 {week_of_month}주차"
            content = content.replace(old_str, new_str)
            
        with open(target_path, 'w', encoding='utf-8') as f:
            f.write(content)
            
        print(f"✅ 보고서 생성 성공: {target_filename}")
    except Exception as e:
        print(f"⚠️ 보고서 내용 업데이트 중 오류 발생: {e}")

if __name__ == '__main__':
    main()
