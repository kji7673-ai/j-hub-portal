#!/usr/bin/env python3
"""
inject_approved_text.py
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
승인 완료된 OCR 텍스트를 주간 보고서 HTML 및 workspace.json에 주입하는 스크립트.

■ 역할 (파이프라인 ④번 다리):
  manifest.json (status=approved) → 주간 보고서 HTML에 본부별 섹션 주입
                                   → workspace.json에 본부별 일정/회의록 데이터 병합

■ 사용법:
  python3 inject_approved_text.py              # 자동 실행
  python3 inject_approved_text.py --dry-run    # 실제 저장 없이 미리보기만

작성일: 2026-07-19
"""

import json
import os
import re
import sys
import glob
from datetime import datetime
from typing import Optional

# ── 경로 설정 ──────────────────────────────────────────────
BASE_DIR = os.path.dirname(os.path.abspath(__file__))
PROJECT_ROOT = os.path.join(BASE_DIR, '..')
MANIFEST_FILE = os.path.join(PROJECT_ROOT, 'reports', 'weekly', 'uploads', 'manifest.json')
WORKSPACE_JSON = os.path.join(PROJECT_ROOT, 'src', 'data', 'workspace.json')
REPORTS_DIR = os.path.join(PROJECT_ROOT, 'reports')


# ── 본부명 추론 ──────────────────────────────────────────────
DEPT_KEYWORDS = {
    '디자인': '디자인본부',
    '도시개발': '도시개발본부',
    '도시재생': '도시재생본부',
    '전략계획': '전략계획본부',
    '전략기획': '전략기획본부',
    '전략': '전략계획본부',
    '삼정': '삼정건축',
    '도시계획': '도시계획본부',
    'QC': 'QC팀',
    'CM': 'CM및감리본부',
    '감리': 'CM및감리본부',
    '경영관리': '경영관리본부',
    '경영': '경영관리본부',
}
MEETING_KEYWORDS = ['회의록', '업무회의', '미팅', 'meeting']

def infer_department(item: dict) -> str:
    """파일명 + OCR 텍스트에서 본부명 추론."""
    dept = item.get('department', '')
    if dept and dept not in ('임원', '대표이사', '미지정본부', '기타'):
        return dept

    fname = item.get('original_name', item.get('filename', ''))
    ocr = item.get('ocr_text', '') or item.get('text', '') or ''

    # 파일명 검색 (우선)
    for keyword, dept_name in DEPT_KEYWORDS.items():
        if keyword in fname:
            return dept_name

    # OCR 텍스트 검색 (보조)
    ocr_head = ocr[:200]
    for keyword, dept_name in DEPT_KEYWORDS.items():
        if keyword in ocr_head:
            return dept_name

    # 회의록 확인
    for mk in MEETING_KEYWORDS:
        if mk in fname:
            return '회의록'

    return dept if dept else '기타'

# ═══════════════════════════════════════════════════════════
# 1. manifest.json에서 승인 완료된 항목 수집
# ═══════════════════════════════════════════════════════════

def load_approved_items() -> list:
    """manifest.json에서 status=approved이고 ocr_text가 있는 항목만 반환."""
    if not os.path.exists(MANIFEST_FILE):
        print("⚠️  manifest.json이 존재하지 않습니다.")
        return []

    with open(MANIFEST_FILE, 'r', encoding='utf-8') as f:
        try:
            manifest = json.load(f)
        except json.JSONDecodeError:
            print("⚠️  manifest.json 파싱 실패.")
            return []

    approved = [
        item for item in manifest
        if item.get('status') == 'approved'
        and (
            (item.get('ocr_text') and item.get('ocr_text', '').strip())
            or item.get('parsed_data')
            or item.get('text')
        )
    ]

    print(f"📋 승인 완료 항목: {len(approved)}건 / 전체 {len(manifest)}건")
    return approved


# ═══════════════════════════════════════════════════════════
# 2. 승인 텍스트를 본부별로 그룹핑
# ═══════════════════════════════════════════════════════════

def group_by_department(items: list) -> dict:
    """승인 항목들을 본부별로 그룹핑."""
    groups = {}
    for item in items:
        # Use native department if present, else fallback
        dept = infer_department(item)
        if dept not in groups:
            groups[dept] = []
        groups[dept].append({
            'filename': item.get('original_name', item.get('filename', '')),
            'uploader': item.get('uploader', ''),
            'text': item.get('ocr_text') or item.get('text') or '',
            'timestamp': item.get('timestamp', ''),
            'approved_at': item.get('approved_at', ''),
            'week': item.get('week', ''),
            'parsed_data': item.get('parsed_data'),
            'category': item.get('category', ''),
            'department': dept,
        })
    return groups


# ═══════════════════════════════════════════════════════════
# 3. 주간 보고서 HTML에 승인 텍스트 섹션 주입
# ═══════════════════════════════════════════════════════════

def find_latest_report() -> Optional[str]:
    """reports/ 디렉토리에서 최신 주간 보고서 HTML을 찾는다."""
    pattern = os.path.join(REPORTS_DIR, '*주간*보고*.html')
    files = glob.glob(pattern)
    if not files:
        return None
    files.sort(reverse=True)
    return files[0]



# ═══════════════════════════════════════════════════════════
# 서버사이드 미정형 텍스트 → 5열 표 자동 변환 (패치 ①)
# ═══════════════════════════════════════════════════════════

PROJ_KEYWORDS = ['구역', '재개발', '재건축', '모아타운', '모아주택', '리모델링',
                 '정비사업', '도시개발', '관리계획', '정비계획', '역세권',
                 '가로주택', '주택조합', '도심복합', '소규모재건축']
RISK_KEYWORDS = ['지연', '미충족', '불참', '보류', '재자문', '반려']
WARN_KEYWORDS = ['협의', '예정', '검토', '변경', '조정', '연기', '대기']


def parse_raw_to_table(raw_text: str) -> list:
    """미정형 OCR 텍스트를 프로젝트별 dict 리스트로 분해."""
    if not raw_text or len(raw_text) < 20:
        return []

    projects = []
    lines = raw_text.split('\n')
    current = None

    for line in lines:
        line = line.strip()
        if not line or len(line) < 3:
            continue

        has_kw = any(kw in line for kw in PROJ_KEYWORDS)
        is_new = has_kw and (line[0].isalpha() or line[0] >= '\uAC00')

        if is_new:
            if current:
                projects.append(current)

            # 상태 판별
            status_icon, status_color = '🟢', '#38a169'
            if any(k in line for k in RISK_KEYWORDS):
                status_icon, status_color = '🔴', '#e53e3e'
            elif any(k in line for k in WARN_KEYWORDS):
                status_icon, status_color = '🟡', '#d69e2e'

            # 프로젝트명 추출
            import re as _re
            name_end = _re.search(r'[\-\—\:·,;]', line)
            if name_end and name_end.start() >= 3:
                p_name = line[:name_end.start()].strip()
                rest = line[name_end.end():].strip()
            else:
                p_name = line[:25].strip()
                rest = line[25:].strip() if len(line) > 25 else ''

            current = {
                'name': p_name,
                'this_week': rest or '—',
                'changes': '—',
                'next_week': '—',
                'status_icon': status_icon,
                'status_color': status_color,
            }
        elif current:
            if '예정' in line or '계획' in line or '목표' in line:
                current['next_week'] = line if current['next_week'] == '—' else current['next_week'] + '<br>' + line
            elif '변경' in line or '이슈' in line or '리스크' in line:
                current['changes'] = line if current['changes'] == '—' else current['changes'] + '<br>' + line
            else:
                current['this_week'] = line if current['this_week'] == '—' else current['this_week'] + '<br>' + line

            if any(k in line for k in RISK_KEYWORDS):
                current['status_icon'], current['status_color'] = '🔴', '#e53e3e'
            elif any(k in line for k in WARN_KEYWORDS) and current['status_icon'] != '🔴':
                current['status_icon'], current['status_color'] = '🟡', '#d69e2e'

    if current:
        projects.append(current)
    return projects


def build_5col_table(filename: str, projects: list) -> str:
    """프로젝트 리스트를 5열 HTML 표로 렌더링."""
    import re as _re
    fn_clean = _re.sub(r'\.[^/.]+$', '', filename)
    html = f"""<div class="report-card" style="background:#fff; border:1px solid #e0e0e0; border-radius:12px; padding:16px; margin-bottom:16px;">
        <div style="font-weight:600; color:#0066cc; font-size:15px; margin-bottom:12px;">📋 {fn_clean} <span style="font-size:11px; color:#38a169;">({len(projects)}개 프로젝트 자동 분류)</span></div>
        <div style="overflow-x:auto;">
        <table style="width:100%; border-collapse:collapse; font-size:13px;">
            <thead><tr>
                <th style="width:22%; background:#0066cc; color:#fff; padding:8px 10px; text-align:center; font-weight:600;">프로젝트</th>
                <th style="width:28%; background:#0066cc; color:#fff; padding:8px 10px; text-align:center; font-weight:600;">금주 실적</th>
                <th style="width:20%; background:#0066cc; color:#fff; padding:8px 10px; text-align:center; font-weight:600;">주요 변경 / 이슈</th>
                <th style="width:20%; background:#0066cc; color:#fff; padding:8px 10px; text-align:center; font-weight:600;">차주 계획</th>
                <th style="width:10%; background:#0066cc; color:#fff; padding:8px 10px; text-align:center; font-weight:600;">상태</th>
            </tr></thead><tbody>"""

    for idx, p in enumerate(projects):
        bg = '#fff' if idx % 2 == 0 else 'rgba(0,0,0,0.02)'
        html += f"""<tr style="background:{bg}; border-bottom:1px solid #e2e8f0;">
                <td style="padding:8px 10px; font-weight:600; vertical-align:top;">{p['name']}</td>
                <td style="padding:8px 10px; vertical-align:top; line-height:1.5;">{p['this_week']}</td>
                <td style="padding:8px 10px; vertical-align:top; line-height:1.5;">{p['changes']}</td>
                <td style="padding:8px 10px; vertical-align:top; line-height:1.5;">{p['next_week']}</td>
                <td style="padding:8px 10px; text-align:center; font-size:16px; font-weight:700; color:{p['status_color']};">{p['status_icon']}</td>
            </tr>"""

    html += "</tbody></table></div></div>"
    return html


def parse_meeting_raw(raw_text: str) -> list:
    """미정형 회의록 텍스트를 행 단위로 분해."""
    if not raw_text or len(raw_text) < 20:
        return []

    meetings = []
    lines = raw_text.split('\n')
    current = None
    meeting_kw = ['회의', '미팅', '안건', '결정', '조치', '참석', '심의', '위원회']

    for line in lines:
        line = line.strip()
        if not line or len(line) < 3:
            continue

        has_meeting_kw = any(kw in line for kw in meeting_kw)

        if has_meeting_kw and (not current or len(line) < 40):
            if current:
                meetings.append(current)
            current = {
                'agenda': line,
                'decisions': '',
                'date_place': '—',
                'attendees': '—',
            }
        elif current:
            if '참석' in line or '위원' in line:
                current['attendees'] = line if current['attendees'] == '—' else current['attendees'] + '<br>' + line
            elif '일시' in line or '장소' in line or '/' in line[:10]:
                current['date_place'] = line if current['date_place'] == '—' else current['date_place'] + '<br>' + line
            else:
                current['decisions'] = line if not current['decisions'] else current['decisions'] + '<br>' + line

    if current:
        meetings.append(current)
    return meetings


def build_meeting_table(filename: str, meetings: list) -> str:
    """회의록 리스트를 5열 표로 렌더링."""
    import re as _re
    fn_clean = _re.sub(r'\.[^/.]+$', '', filename)
    html = f"""<div class="report-card" style="background:#fff; border:1px solid #e0e0e0; border-radius:12px; padding:16px; margin-bottom:16px;">
        <div style="font-weight:600; color:#0066cc; font-size:15px; margin-bottom:12px;">📝 {fn_clean} <span style="font-size:11px; color:#38a169;">({len(meetings)}건 자동 분류)</span></div>
        <div style="overflow-x:auto;">
        <table style="width:100%; border-collapse:collapse; font-size:13px;">
            <thead><tr>
                <th style="width:15%; background:#1d1d1f; color:#fff; padding:8px 10px; text-align:center; font-weight:600;">일시/장소</th>
                <th style="width:15%; background:#1d1d1f; color:#fff; padding:8px 10px; text-align:center; font-weight:600;">참석자</th>
                <th style="width:25%; background:#1d1d1f; color:#fff; padding:8px 10px; text-align:center; font-weight:600;">주요 안건</th>
                <th style="width:35%; background:#1d1d1f; color:#fff; padding:8px 10px; text-align:center; font-weight:600;">회의 내용 및 결정사항</th>
                <th style="width:10%; background:#1d1d1f; color:#fff; padding:8px 10px; text-align:center; font-weight:600;">비고</th>
            </tr></thead><tbody>"""

    for idx, m in enumerate(meetings):
        bg = '#fff' if idx % 2 == 0 else 'rgba(0,0,0,0.02)'
        html += f"""<tr style="background:{bg}; border-bottom:1px solid #e2e8f0;">
                <td style="padding:8px 10px; text-align:center; vertical-align:top;">{m['date_place']}</td>
                <td style="padding:8px 10px; text-align:center; vertical-align:top;">{m['attendees']}</td>
                <td style="padding:8px 10px; font-weight:600; vertical-align:top;">{m['agenda']}</td>
                <td style="padding:8px 10px; vertical-align:top; line-height:1.5;">{m['decisions']}</td>
                <td style="padding:8px 10px; text-align:center; vertical-align:top;">—</td>
            </tr>"""

    html += "</tbody></table></div></div>"
    return html


def build_injection_html(dept_groups: dict) -> str:
    """본부별 그룹 데이터로 주입할 HTML 블록을 생성 (표 형태 템플릿)."""
    now = datetime.now().strftime("%Y-%m-%d %H:%M")

    html = f"""
<!-- ═══════════════════════════════════════════════════════════ -->
<!-- 📷 OCR 승인 텍스트 자동 주입 섹션 (inject_approved_text.py) -->
<!-- 주입 시각: {now} -->
<!-- ═══════════════════════════════════════════════════════════ -->
<div class="page-break" style="page-break-before: always;"></div>
<section id="ocr-approved-section" class="page page-table" style="position: relative;">
    <div class="page-header" style="border-bottom: 2px solid #0066cc; display: flex; justify-content: space-between; align-items: flex-end; padding-bottom: 8px;">
        <div>
            <div class="title" style="color: #0066cc; font-size: 16px; font-weight: 600;">📷 본부별 주간업무 및 회의록 (OCR 승인 반영분)</div>
            <div class="date" style="font-size: 12px; color: #7a7a7a; margin-top: 4px;">{now} 자동 주입</div>
        </div>
    </div>
    
    <div class="page-table" style="background: #fff; padding: 20px; margin-top: 20px;">
"""

    FIXED_DEPTS = ['디자인본부', '도시개발본부', '도시재생본부', '전략계획본부', '삼정건축', '도시계획본부', '전략기획본부', 'QC팀', 'CM및감리본부', '경영관리본부']

    grouped = {}
    global_meetings = []
    
    # Flatten all items
    all_items = []
    for items in dept_groups.values():
        all_items.extend(items)
        
    for item in all_items:
        uploader = item.get('uploader', '')
        category = item.get('category', '')
        dept = item.get('department', '미지정본부')
        
        if uploader == '회의록' or category == '회의록' or uploader == '통합 회의록' or dept == '회의록':
            global_meetings.append(item)
        else:
            if dept not in grouped:
                grouped[dept] = []
            grouped[dept].append(item)

    for dept_name in FIXED_DEPTS:
        dept_items = grouped.get(dept_name)
        if not dept_items:
            continue
            
        html += f"""
        <div id="dept-section-{dept_name}" style="margin-bottom:40px;">
            <h2 id="dept-heading-{dept_name}" style="font-size:20px; font-weight:700; color:#1d1d1f; border-bottom:2px solid #1d1d1f; padding-bottom:8px; margin-bottom:20px; scroll-margin-top:120px;">
                {dept_name} <span style="font-size:13px; color:#7a7a7a; font-weight:400;">({len(dept_items)}건)</span>
            </h2>"""
            
        schedule_rows = ''
        custom_html_tables = ''
        unparsed_cards = ''
        
        for item in dept_items:
            parsed = item.get('parsed_data')
            if not parsed or parsed.get('error'):
                # ═══ 패치 ①: 미정형 텍스트 → 5열 표 자동 변환 ═══
                raw_text = item.get('text', '')
                projects = parse_raw_to_table(raw_text)
                if projects:
                    unparsed_cards += build_5col_table(item.get('filename', ''), projects)
                else:
                    text = raw_text.replace('<', '&lt;').replace('>', '&gt;').replace('\\n', '<br>').replace('\n', '<br>')
                    unparsed_cards += f"""<div class="report-card" style="background:#fafafc; border:1px solid #e0e0e0; border-radius:12px; padding:16px; margin-bottom:10px;">
                    <div style="font-weight:600; color:#0066cc; margin-bottom:8px;">📄 {item.get('filename')} <span style="color:#e53e3e; font-size:12px;">(표 자동 변환 실패 - 원문)</span></div>
                    <div style="font-size:13px; line-height:1.7;">{text}</div>
                </div>"""
                continue
                
            if parsed.get('html_table'):
                filename_clean = re.sub(r'\\.[^/.]+$', '', item.get('filename', ''))
                custom_html_tables += f"""<h3 style="font-size:15px; color:#0066cc; margin-top:20px; margin-bottom:10px; border-left:4px solid #0066cc; padding-left:10px;">{filename_clean}</h3>"""
                custom_html_tables += f"""<div class="custom-injected-table" style="margin-bottom:20px; overflow-x:auto;">{parsed.get('html_table')}</div>"""
            elif parsed.get('rows'):
                for r in parsed.get('rows', []):
                    # handle possible missing keys safely
                    team = r.get('team', '')
                    no = r.get('no', '-')
                    cat = r.get('category', '')
                    proj = r.get('project_name', '')
                    stake = str(r.get('stakeholders', ''))
                    tasks = str(r.get('main_tasks', '')).replace('\\n', '<br>').replace('\n', '<br>')
                    cons = str(r.get('considerations', '')).replace('\\n', '<br>').replace('\n', '<br>')
                    plans = str(r.get('future_plans', '')).replace('\\n', '<br>').replace('\n', '<br>')
                    note = str(r.get('note', ''))
                    
                    schedule_rows += f"""<tr>
                        <td style="text-align:center;">{team}</td>
                        <td style="text-align:center;">{no}</td>
                        <td style="text-align:center;">{cat}</td>
                        <td style="font-weight:600;">{proj}</td>
                        <td style="white-space:pre-line;">{stake}</td>
                        <td>{tasks}</td>
                        <td>{cons}</td>
                        <td>{plans}</td>
                        <td style="white-space:pre-line;">{note}</td>
                    </tr>"""

        if custom_html_tables:
            html += custom_html_tables
            
        if schedule_rows:
            html += f"""<h3 style="font-size:15px; color:#0066cc; margin-top:20px; margin-bottom:10px; border-left:4px solid #0066cc; padding-left:10px;">주간 업무 계획 (구버전 양식)</h3>
            <table style="width:100%; border-collapse:collapse; font-size:12px; margin-bottom:20px;">
                <thead>
                    <tr>
                        <th style="width:7%; background:#fafafc; padding:8px; border-top:1px solid #e0e0e0; border-bottom:1px solid #d2d2d7;">팀명</th>
                        <th style="width:4%; background:#fafafc; padding:8px; border-top:1px solid #e0e0e0; border-bottom:1px solid #d2d2d7;">순번</th>
                        <th style="width:7%; background:#fafafc; padding:8px; border-top:1px solid #e0e0e0; border-bottom:1px solid #d2d2d7;">구분</th>
                        <th style="width:13%; background:#fafafc; padding:8px; border-top:1px solid #e0e0e0; border-bottom:1px solid #d2d2d7;">프로젝트명</th>
                        <th style="width:13%; background:#fafafc; padding:8px; border-top:1px solid #e0e0e0; border-bottom:1px solid #d2d2d7;">발주처/시공사</th>
                        <th style="width:23%; background:#fafafc; padding:8px; border-top:1px solid #e0e0e0; border-bottom:1px solid #d2d2d7;">주요 업무 내용</th>
                        <th style="width:12%; background:#fafafc; padding:8px; border-top:1px solid #e0e0e0; border-bottom:1px solid #d2d2d7;">고려사항</th>
                        <th style="width:15%; background:#fafafc; padding:8px; border-top:1px solid #e0e0e0; border-bottom:1px solid #d2d2d7;">향후 진행방향</th>
                        <th style="width:6%; background:#fafafc; padding:8px; border-top:1px solid #e0e0e0; border-bottom:1px solid #d2d2d7;">비고</th>
                    </tr>
                </thead>
                <tbody>
                    {schedule_rows}
                </tbody>
            </table>"""
            
        if unparsed_cards:
            html += f"""<div style="margin-top:20px;">{unparsed_cards}</div>"""
            
        html += "</div>"

    if global_meetings:
        html += f"""
        <div id="dept-section-통합 회의록" style="margin-bottom:40px; margin-top: 40px;">
            <h2 id="dept-heading-통합 회의록" style="font-size:20px; font-weight:700; color:#1d1d1f; border-bottom:2px solid #1d1d1f; padding-bottom:8px; margin-bottom:20px; scroll-margin-top:120px;">
                📝 통합 회의록 <span style="font-size:13px; color:#7a7a7a; font-weight:400;">({len(global_meetings)}건)</span>
            </h2>"""
            
        global_meeting_html_table = ''
        global_meeting_rows = ''

        for item in global_meetings:
            parsed = item.get('parsed_data')
            if parsed and parsed.get('html_table'):
                filename_clean = re.sub(r'\\.[^/.]+$', '', item.get('filename', ''))
                global_meeting_html_table += f"""<h3 style="font-size:15px; color:#0066cc; margin-top:20px; margin-bottom:10px; border-left:4px solid #0066cc; padding-left:10px;">{item.get('department', '회의록')} - {filename_clean}</h3>"""
                global_meeting_html_table += f"""<div class="custom-injected-table" style="margin-bottom:20px; overflow-x:auto;">{parsed.get('html_table')}</div>"""
            elif parsed and parsed.get('rows'):
                for r in parsed.get('rows', []):
                    date_place = r.get('date_place', '')
                    attendees = str(r.get('attendees', '')).replace('\\n', '<br>').replace('\n', '<br>')
                    agenda = str(r.get('agenda', '')).replace('\\n', '<br>').replace('\n', '<br>')
                    decisions = str(r.get('decisions', '')).replace('\\n', '<br>').replace('\n', '<br>')
                    
                    global_meeting_rows += f"""<tr>
                        <td style="font-weight:600; text-align:center;">{date_place}</td>
                        <td style="text-align:center;">{attendees}</td>
                        <td style="color:#1d1d1f; font-weight:600;">{agenda}</td>
                        <td>{decisions}</td>
                        <td style="font-size:11px; color:#888; text-align:center;">{item.get('department', '회의록')}</td>
                    </tr>"""
                    
        # ═══ 패치 ③: 회의록 미파싱 → 표 변환 ═══
        unparsed_meeting_cards = ''
        for item in global_meetings:
            parsed = item.get('parsed_data')
            if not parsed or (not parsed.get('html_table') and not parsed.get('rows')):
                raw_text = item.get('text', '')
                meetings_parsed = parse_meeting_raw(raw_text)
                if meetings_parsed:
                    unparsed_meeting_cards += build_meeting_table(item.get('filename', ''), meetings_parsed)
                else:
                    text = raw_text.replace('<', '&lt;').replace('>', '&gt;').replace('\n', '<br>')
                    fn = item.get('filename', '회의록')
                    unparsed_meeting_cards += '<div class="report-card" style="background:#fafafc; border:1px solid #e0e0e0; border-radius:12px; padding:16px; margin-bottom:10px;">' \
                        + '<div style="font-weight:600; color:#0066cc; margin-bottom:8px;">📝 ' + fn + ' <span style="color:#e53e3e; font-size:12px;">(표 자동 변환 실패 - 원문)</span></div>' \
                        + '<div style="font-size:13px; line-height:1.7;">' + text + '</div></div>'

        if global_meeting_html_table:
            html += global_meeting_html_table
            
        if global_meeting_rows:
            html += f"""<h3 style="font-size:15px; color:#0066cc; margin-top:20px; margin-bottom:10px; border-left:4px solid #0066cc; padding-left:10px;">통합 회의록 (구버전 양식)</h3>
            <table style="width:100%; border-collapse:collapse; font-size:12px; margin-bottom:20px;">
                <thead>
                    <tr>
                        <th style="width:15%; background:#fafafc; padding:8px; border-top:1px solid #e0e0e0; border-bottom:1px solid #d2d2d7;">일시 / 장소</th>
                        <th style="width:15%; background:#fafafc; padding:8px; border-top:1px solid #e0e0e0; border-bottom:1px solid #d2d2d7;">참석자</th>
                        <th style="width:25%; background:#fafafc; padding:8px; border-top:1px solid #e0e0e0; border-bottom:1px solid #d2d2d7;">주요 안건</th>
                        <th style="width:35%; background:#fafafc; padding:8px; border-top:1px solid #e0e0e0; border-bottom:1px solid #d2d2d7;">회의 내용 및 결정(특기)사항</th>
                        <th style="width:10%; background:#fafafc; padding:8px; border-top:1px solid #e0e0e0; border-bottom:1px solid #d2d2d7;">제출처</th>
                    </tr>
                </thead>
                <tbody>
                    {global_meeting_rows}
                </tbody>
            </table>"""
            
        if unparsed_meeting_cards:
            html += f'<div style="margin-top:20px;">{unparsed_meeting_cards}</div>'
            
        html += "</div>"

    html += """
    </div>
</section>
"""
    return html


def inject_into_report(report_path: str, injection_html: str, dry_run: bool = False) -> bool:
    """주간 보고서 HTML 파일 끝(</body> 앞)에 승인 텍스트를 주입."""
    with open(report_path, 'r', encoding='utf-8') as f:
        content = f.read()

    # 기존 주입 블록이 있으면 제거 (멱등성 보장)
    content = re.sub(
        r'<!-- ═+\s*-->\s*<!-- 📷 OCR 승인 텍스트 자동 주입 섹션.*?</section>\s*',
        '',
        content,
        flags=re.DOTALL
    )

    # </body> 직전에 삽입
    if '</body>' in content:
        content = content.replace('</body>', injection_html + '\n</body>')
    else:
        # </body>가 없는 경우 맨 끝에 추가
        content += '\n' + injection_html

    if dry_run:
        print(f"\n[DRY-RUN] 주입 HTML 미리보기 (처음 500자):")
        print(injection_html[:500])
        return True

    with open(report_path, 'w', encoding='utf-8') as f:
        f.write(content)

    print(f"✅ 주간 보고서에 승인 텍스트 주입 완료: {os.path.basename(report_path)}")
    return True


# ═══════════════════════════════════════════════════════════
# 4. workspace.json에 승인 데이터 병합
# ═══════════════════════════════════════════════════════════
import json
from datetime import datetime
WORKSPACE_JSON = os.path.join(os.path.dirname(__file__), '../src/data/workspace.json')

def update_workspace(dept_groups: dict, dry_run: bool = False) -> bool:
    """workspace.json에 승인된 OCR 텍스트 데이터를 병합하고 최신 업데이트 시간을 갱신."""
    ws_data = {}
    if os.path.exists(WORKSPACE_JSON):
        try:
            with open(WORKSPACE_JSON, 'r', encoding='utf-8') as f:
                ws_data = json.load(f)
        except (json.JSONDecodeError, IOError):
            ws_data = {}

    # ocr_approved 섹션 추가/갱신
    ocr_section = []
    for dept_name, items in dept_groups.items():
        dept_entry = {
            'department': dept_name,
            'items': []
        }
        for item in items:
            dept_entry['items'].append({
                'filename': item['filename'],
                'uploader': item['uploader'],
                'text_preview': item['text'][:200] + ('...' if len(item['text']) > 200 else ''),
                'full_text': item['text'],
                'approved_at': item['approved_at'],
                'week': item['week'],
            })
        ocr_section.append(dept_entry)

    ws_data['ocr_approved'] = ocr_section
    ws_data['ocr_last_injected'] = datetime.now().strftime("%Y-%m-%d %H:%M:%S")

    # [수정] 스텝2 현장의 '최종 업데이트 시간' 동기화
    ws_data['updated_at'] = datetime.now().strftime("%Y.%m.%d %H:%M (API 자동 동기화)")

    # 본부별 제출 현황도 갱신
    submission_status = {}
    for dept_name, items in dept_groups.items():
        submission_status[dept_name] = {
            'submitted': True,
            'count': len(items),
            'latest': max(item['approved_at'] for item in items) if items else '',
        }
    ws_data['weekly_submission'] = submission_status

    if dry_run:
        print(f"\n[DRY-RUN] workspace.json 갱신 미리보기:")
        print(f"  ocr_approved: {len(ocr_section)}개 본부")
        print(f"  updated_at: {ws_data['updated_at']}")
        return True

    os.makedirs(os.path.dirname(WORKSPACE_JSON), exist_ok=True)
    with open(WORKSPACE_JSON, 'w', encoding='utf-8') as f:
        json.dump(ws_data, f, ensure_ascii=False, indent=2)

    print(f"✅ workspace.json 갱신 완료: {len(ocr_section)}개 본부 데이터 병합")
    return True


# ═══════════════════════════════════════════════════════════
# 5. 메인
# ═══════════════════════════════════════════════════════════

def main():
    dry_run = '--dry-run' in sys.argv

    print("=" * 60)
    print("📷 OCR 승인 텍스트 → 주간 보고서/workspace.json 주입 스크립트")
    print("=" * 60)

    # 1) 승인 항목 수집
    approved_items = load_approved_items()
    if not approved_items:
        print("\n⏭️  승인 완료된 항목이 없습니다. 건너뜁니다.")
        return

    # 2) 본부별 그룹핑
    dept_groups = group_by_department(approved_items)
    print(f"\n📁 본부별 분류:")
    for dept, items in dept_groups.items():
        print(f"   • {dept}: {len(items)}건")

    # 3) 주간 보고서 HTML 주입
    report_path = find_latest_report()
    if report_path:
        print(f"\n📄 대상 보고서: {os.path.basename(report_path)}")
        injection_html = build_injection_html(dept_groups)
        inject_into_report(report_path, injection_html, dry_run)
    else:
        print("\n⚠️  주간 보고서 HTML 파일을 찾지 못했습니다. HTML 주입은 건너뜁니다.")

    # 4) workspace.json 갱신 (패치 ④: 주석 해제하여 동기화 복구)
    print(f"\n📄 workspace.json 동기화 실행...")
    update_workspace(dept_groups, dry_run)

    print()
    print("=" * 60)
    if dry_run:
        print("🔍 [DRY-RUN 모드] 실제 파일 변경은 없었습니다.")
    else:
        print("✨ 승인 텍스트 주입 파이프라인 완료!")
    print("=" * 60)

if __name__ == '__main__':
    main()
