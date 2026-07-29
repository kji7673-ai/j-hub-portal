import os
import glob
import json
import datetime
import math
import re

REPORTS_DIR = os.path.join(os.path.dirname(__file__), '..', 'reports')
JOURNALS_DIR = os.path.join(REPORTS_DIR, 'weekly', 'journals')

# 1. 영문(Enum) -> 한글(Header) 매핑 테이블
COLUMN_MAPPING = {
    # 기획/설계 등 일반 본부
    "key_tasks": "주요 업무 내용",
    "considerations": "고려사항",
    "next_plans": "향후 계획/진행방향",
    "issues": "문제점 및 대책",
    "note": "비고",
    
    # 경영관리본부 등 재무 본부
    "contract_amount": "계약금액",
    "expected_collection": "당월수금예정",
    "actual_collection": "수금완료액",
    
    # 회의록 등
    "meeting_date": "일시/장소",
    "attendees": "참석자",
    "agenda": "회의 안건",
    "decisions": "결정 사항"
}

# 부서명 한글 매핑
DEPT_MAPPING = {
    "planning": "기획본부",
    "design": "디자인본부",
    "urban_dev": "도시개발본부",
    "urban_regen": "도시재생본부",
    "strategy_plan": "전략계획본부",
    "samjung": "삼정건축",
    "strategy_biz": "전략기획본부",
    "qc": "QC팀",
    "cm": "CM/감리본부",
    "management": "경영관리본부",
    "meeting": "회의록"
}

def get_current_target_week():
    now = datetime.datetime.now()
    # (단순화) 현재 연월주차 반환 - 실제 로직은 generate_weekly_report 참고
    first_day = now.replace(day=1)
    dom = now.day
    adjusted_dom = dom + first_day.weekday()
    week_of_month = int(math.ceil(adjusted_dom/7.0))
    return f"{now.year}-W{now.month:02d}-{week_of_month}"

def build_html_for_dept(dept_en, items, current_week):
    dept_ko = DEPT_MAPPING.get(dept_en, dept_en.upper())
    
    html = f"""
<section class="dept-section">
    <h2 class="dept-heading" id="dept-heading-{dept_ko}">■ {dept_ko}</h2>
    <div class="table-container">
        <table class="report-table">
"""
    # 컬럼 결정 (첫 번째 아이템의 data 키를 기준)
    if not items:
        return ""
        
    all_keys = []
    for item in items:
        for k in item.get('data', {}).keys():
            if k not in all_keys:
                all_keys.append(k)
                
    headers_html = "<tr><th>상태</th><th>프로젝트명</th><th>작성자</th>"
    for k in all_keys:
        headers_html += f"<th>{COLUMN_MAPPING.get(k, k)}</th>"
    headers_html += "</tr>"
    
    html += f"<thead>{headers_html}</thead><tbody>"
    
    for item in items:
        # TTL 로직: 상태가 'done'(완료)이고, target_week가 현재 생성하는 주차보다 과거이면 Soft Delete(스킵)
        status = item.get('status', 'in_progress')
        target_week = item.get('target_week', '')
        
        # 간단한 TTL 검증: 문자열 비교로 과거 주차 식별 (예: 2026-W07-1 < 2026-W07-2)
        if status == 'done' and target_week != current_week:
            continue
            
        # 상태 색상 및 한글 표시
        status_ko = {"in_progress": "진행", "focus": "중점", "issue": "문제", "done": "완료"}.get(status, status)
        
        row_html = f"<tr>"
        row_html += f"<td style='text-align:center;'>{status_ko}</td>"
        row_html += f"<td style='font-weight:bold;'>{item.get('project_name', '')}</td>"
        row_html += f"<td style='text-align:center;'>{item.get('author', '')}</td>"
        
        data_dict = item.get('data', {})
        for k in all_keys:
            val = data_dict.get(k, "")
            # 간단한 이스케이프 및 줄바꿈 처리
            val_escaped = str(val).replace("<", "&lt;").replace(">", "&gt;").replace("\n", "<br>")
            row_html += f"<td class='pre'>{val_escaped}</td>"
        
        row_html += "</tr>"
        html += row_html
        
    html += "</tbody></table></div></section>"
    return html

def download_journals_from_gcs():
    """
    Cloud Run의 비영구적(Ephemeral) 컨테이너 스토리지를 대비하여,
    GCS 버킷에 저장된 Journal JSON 파일들을 로컬로 일괄 다운로드(동기화)합니다.
    """
    try:
        from google.cloud import storage
        client = storage.Client()
        # 기본 버킷명 지정 (환경변수 또는 jinyang-hub-documents)
        bucket_name = os.environ.get('GCS_BUCKET_NAME', 'jinyang-hub-documents')
        bucket = client.bucket(bucket_name)
        prefix = 'reports/weekly/journals/'
        blobs = bucket.list_blobs(prefix=prefix)
        
        download_count = 0
        for blob in blobs:
            if blob.name.endswith('.json'):
                # blob.name 예시: reports/weekly/journals/2026-W07-5/planning_PRJ.json
                # REPORTS_DIR는 'reports' 상위 폴더까지 가리키므로 경로 계산 필요
                local_path = os.path.join(os.path.dirname(__file__), '..', blob.name)
                os.makedirs(os.path.dirname(local_path), exist_ok=True)
                blob.download_to_filename(local_path)
                download_count += 1
        print(f"✅ GCS 버킷({bucket_name})에서 {download_count}개의 Journal 동기화 완료")
    except Exception as e:
        print(f"⚠️ GCS 동기화 생략 또는 오류 발생: {e} (로컬 파일만 사용합니다)")

def main():
    print("=" * 60)
    print("🚀 Zero-Reporting JSON 렌더링 엔진 가동")
    
    # 0. Cloud Run 휘발성 스토리지 대비 GCS 동기화
    download_journals_from_gcs()
    
    pattern = os.path.join(REPORTS_DIR, '*주간*보고*.html')
    files = glob.glob(pattern)
    if not files:
        print("❌ 기존 보고서를 찾을 수 없습니다.")
        return
        
    files.sort(reverse=True)
    target_path = files[0]
    
    # 보고서 파일명에서 현재 주차 유추 (간략히)
    # 실제 시스템에선 파라미터나 환경변수로 주입받는 것이 안전
    current_week = get_current_target_week()
    print(f"📅 Target Week (추정): {current_week}")
    
    # 1. 모든 JSON 수집 (과거 주차 폴더 포함)
    json_files = glob.glob(os.path.join(JOURNALS_DIR, '**', '*.json'), recursive=True)
    
    dept_items = {}
    for jf in json_files:
        try:
            with open(jf, 'r', encoding='utf-8') as f:
                item = json.load(f)
                d = item.get('department', '기타')
                if d not in dept_items:
                    dept_items[d] = []
                dept_items[d].append(item)
        except Exception as e:
            print(f"Error reading JSON {jf}: {e}")
            
    # 2. HTML 렌더링
    injection_html = "<!-- ========================================== -->\n"
    injection_html += "<!-- 📝 Zero-Reporting JSON 자동 주입 섹션 -->\n"
    injection_html += "<!-- ========================================== -->\n"
    
    for dept_en, items in dept_items.items():
        # 프로젝트 ID 기준으로 최신 항목만 남기는 로직(De-duplication)이 필요
        # timestamp 기준 최신본 추출
        latest_items = {}
        for it in items:
            pid = it.get('project_id')
            if pid not in latest_items:
                latest_items[pid] = it
            else:
                if it.get('timestamp', '') > latest_items[pid].get('timestamp', ''):
                    latest_items[pid] = it
                    
        sorted_items = list(latest_items.values())
        # 최신 항목으로 HTML 빌드
        html_chunk = build_html_for_dept(dept_en, sorted_items, current_week)
        injection_html += html_chunk
        
    # 3. HTML 파일에 주입
    with open(target_path, 'r', encoding='utf-8') as f:
        content = f.read()
        
    # 기존 주입 블록 제거 (멱등성 보장)
    content = re.sub(
        r'<!-- ========================================== -->\n<!-- 📝 Zero-Reporting JSON 자동 주입 섹션 -->.*?</body></html>',
        '</body></html>',
        content,
        flags=re.DOTALL
    )
        
    # 닫는 태그 직전에 삽입
    idx = content.rfind('</body>')
    if idx != -1:
        content = content[:idx] + injection_html + "\n</body></html>"
        with open(target_path, 'w', encoding='utf-8') as f:
            f.write(content)
        print(f"✅ 주입 성공: {target_path}")
    else:
        print("❌ </body> 태그를 찾을 수 없습니다.")

if __name__ == "__main__":
    main()
