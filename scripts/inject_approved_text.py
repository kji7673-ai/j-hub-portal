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

# ── 업로더(본부장) → 본부명 매핑 ──────────────────────────
# app.py에서 session['user_name']이 업로더로 기록되므로,
# 업로더 이름에 포함된 키워드로 본부를 추론한다.
UPLOADER_TO_DEPT = {
    '디자인': '디자인본부',
    '도시개발': '도시개발본부',
    '도시재생': '도시재생본부',
    '전략계획': '전략 계획본부',
    '전략기획': '전략기획본부',
    '전략': '전략 계획본부',
    '삼정': '삼정건축',
    '도시계획': '도시계획본부',
    'QC': 'QC팀',
    'CM': 'CM및감리본부',
    '감리': 'CM및감리본부',
    '경영': '경영관리본부',
}


def guess_dept_from_uploader(uploader: str) -> str:
    """업로더 이름에서 본부명을 추론. 매칭 안 되면 '기타' 반환."""
    for keyword, dept in UPLOADER_TO_DEPT.items():
        if keyword in uploader:
            return dept
    return f'기타 ({uploader})'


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
        and item.get('ocr_text')
        and item.get('ocr_text', '').strip()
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
        dept = guess_dept_from_uploader(item.get('uploader', ''))
        if dept not in groups:
            groups[dept] = []
        groups[dept].append({
            'filename': item.get('original_name', item.get('filename', '')),
            'uploader': item.get('uploader', ''),
            'text': item.get('ocr_text', ''),
            'timestamp': item.get('timestamp', ''),
            'approved_at': item.get('approved_at', ''),
            'week': item.get('week', ''),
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


def build_injection_html(dept_groups: dict) -> str:
    """본부별 그룹 데이터로 주입할 HTML 블록을 생성 (Card Grid UI)."""
    now = datetime.now().strftime("%Y-%m-%d %H:%M")

    # Quick Navigation (바로가기 탭) 생성
    nav_links = "".join([
        f'<a href="#dept-{idx}" style="display: inline-block; padding: 6px 12px; margin: 4px; background: #eef2f5; color: #0066cc; border-radius: 16px; text-decoration: none; font-size: 13px; font-weight: 500; transition: background 0.2s;" onmouseover="this.style.background=\'#dce5ed\'" onmouseout="this.style.background=\'#eef2f5\'">{dept}</a>'
        for idx, dept in enumerate(dept_groups.keys())
    ])

    html = f"""
<!-- ═══════════════════════════════════════════════════════════ -->
<!-- 📷 OCR 승인 텍스트 자동 주입 섹션 (inject_approved_text.py) -->
<!-- 주입 시각: {now} -->
<!-- ═══════════════════════════════════════════════════════════ -->
<div class="page-break" style="page-break-before: always;"></div>
<section id="ocr-approved-section" class="page page-table" style="position: relative;">
    <div class="page-header" style="border-bottom: 2px solid #0066cc; display: flex; justify-content: space-between; align-items: flex-end; padding-bottom: 8px;">
        <div>
            <div class="title" style="color: #0066cc; font-size: 16px; font-weight: 600;">📷 본부별 주간일정 · 회의록 (OCR 승인 반영분)</div>
            <div class="date" style="font-size: 12px; color: #7a7a7a; margin-top: 4px;">{now} 자동 주입</div>
        </div>
        
        <!-- Live Search -->
        <div class="search-box" style="position: relative;">
            <input type="text" id="ocr-search-input" placeholder="프로젝트명 검색 (예: 당산1구역)" style="padding: 8px 12px 8px 30px; border: 1px solid #d2d2d7; border-radius: 20px; font-size: 13px; width: 220px; outline: none;" onkeyup="filterOcrCards()">
            <span style="position: absolute; left: 10px; top: 9px; font-size: 12px; color: #999;">🔍</span>
        </div>
    </div>
    
    <!-- Quick Navigation -->
    <div style="margin-top: 15px; margin-bottom: 5px;">
        <span style="font-size: 12px; color: #7a7a7a; margin-right: 8px;">바로가기:</span>
        {nav_links}
    </div>
    
    <div class="employee-container" style="display: flex; flex-direction: row; flex-wrap: wrap; gap: 15px; margin-top: 10px; width: 100%;">
"""

    for idx, (dept_name, items) in enumerate(dept_groups.items()):
        html += f"""
        <!-- {dept_name} Section -->
        <div id="dept-{idx}" class="ocr-dept-section" style="width: 100%; margin-top: 10px; margin-bottom: 10px; scroll-margin-top: 80px;">
            <h3 style="font-size: 18px; font-weight: 600; color: #1d1d1f; border-left: 4px solid #0066cc; padding-left: 12px; margin-bottom: 15px;">
                {dept_name}
            </h3>
            <div style="display: flex; flex-direction: row; flex-wrap: wrap; gap: 15px;">
"""
        for item in items:
            text_html = item['text'].replace('\n', '<br>')
            html += f"""
                <div class="employee-card ocr-card" style="background-color: #fafafc; border: 1px solid #e0e0e0; border-radius: 12px; padding: 15px; box-shadow: 0 2px 6px rgba(0, 0, 0, 0.02); flex: 1 1 calc(33.333% - 15px); min-width: 280px; display: flex; flex-direction: column;">
                    <div class="employee-card-header" style="font-size: 13px; font-weight: 600; color: #0066cc; border-bottom: 1px solid #e8e8ed; padding-bottom: 8px; margin-bottom: 12px; display: flex; justify-content: space-between;">
                        <span>📄 <span class="ocr-card-title">{item['filename']}</span></span>
                        <span style="font-size: 11px; color: #7a7a7a;">{item['uploader']}</span>
                    </div>
                    <div class="ocr-card-content" style="font-size: 13px; color: #1d1d1f; line-height: 1.6;">
                        {text_html}
                    </div>
                    <div style="margin-top: auto; padding-top: 12px; font-size: 10px; color: #999; text-align: right;">
                        승인: {item['approved_at']}
                    </div>
                </div>
"""
        html += """
            </div>
        </div>
"""

    html += """
    </div>
</section>

<script>
let searchTimeout;
function filterOcrCards() {
    clearTimeout(searchTimeout);
    searchTimeout = setTimeout(() => {
        const input = document.getElementById('ocr-search-input').value.toLowerCase().replace(/\s+/g, '');
        const sections = document.querySelectorAll('.ocr-dept-section');
        
        sections.forEach(section => {
            const cards = section.querySelectorAll('.ocr-card');
            let visibleCount = 0;
            
            cards.forEach(card => {
                const title = card.querySelector('.ocr-card-title').textContent.toLowerCase().replace(/\s+/g, '');
                const content = card.querySelector('.ocr-card-content').textContent.toLowerCase().replace(/\s+/g, '');
                
                if (title.includes(input) || content.includes(input)) {
                    card.style.display = 'flex';
                    visibleCount++;
                } else {
                    card.style.display = 'none';
                }
            });
            
            // 검색 결과가 없는 본부 섹션 전체 숨김 처리
            if (visibleCount === 0 && input !== '') {
                section.style.display = 'none';
            } else {
                section.style.display = 'block';
            }
        });
    }, 250); // 250ms Debouncing
}
</script>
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

    # 4) workspace.json 갱신 로직 (복구됨: 스텝2-스텝3 동기화 원칙에 따름)
    print(f"\n📄 대상 워크스페이스: workspace.json")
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
