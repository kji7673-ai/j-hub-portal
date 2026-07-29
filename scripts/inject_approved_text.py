#!/usr/bin/env python3
import json
import os
import re
import sys
import glob
import unicodedata
from datetime import datetime
from typing import Optional
import html as html_lib

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
PROJECT_ROOT = os.path.join(BASE_DIR, '..')
MANIFEST_FILE = os.path.join(PROJECT_ROOT, 'reports', 'weekly', 'uploads', 'manifest.json')
WORKSPACE_JSON = os.path.join(PROJECT_ROOT, 'src', 'data', 'workspace.json')
REPORTS_DIR = os.path.join(PROJECT_ROOT, 'reports')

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
    """파일명 + OCR 텍스트에서 본부명 추론. 파일명 최우선."""
    fname = unicodedata.normalize('NFC', item.get('original_name', item.get('filename', '')))
    ocr = unicodedata.normalize('NFC', item.get('ocr_text', '') or item.get('text', '') or '')
    dept = item.get('department', '')

    # 1) 파일명에서 본부명 추출 (최우선)
    for keyword, dept_name in DEPT_KEYWORDS.items():
        if keyword in fname:
            return dept_name

    # 2) 회의록 확인 (파일명)
    for mk in MEETING_KEYWORDS:
        if mk in fname:
            return '회의록'

    # 3) manifest department 필드 (무의미한 값 제외)
    if dept and dept not in ('임원', '대표이사', '미지정본부', '기타'):
        return dept

    # 4) OCR 텍스트 앞부분
    ocr_head = ocr[:300]
    for keyword, dept_name in DEPT_KEYWORDS.items():
        if keyword in ocr_head:
            return dept_name

    # 5) OCR 회의록
    for mk in MEETING_KEYWORDS:
        if mk in ocr_head:
            return '회의록'

    return dept if dept else '기타'

def load_approved_items() -> list:
    if not os.path.exists(MANIFEST_FILE):
        return []
    with open(MANIFEST_FILE, 'r', encoding='utf-8') as f:
        try:
            manifest = json.load(f)
        except json.JSONDecodeError:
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
    return approved

def group_by_department(items: list) -> dict:
    groups = {}
    for item in items:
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

def find_latest_report() -> Optional[str]:
    pattern = os.path.join(REPORTS_DIR, '*주간*보고*.html')
    files = glob.glob(pattern)
    if not files:
        return None
    files.sort(reverse=True)
    return files[0]

def _extract_so_number(ocr_text: str) -> int:
    """본부 텍스트에서 'X소'를 찾아 X 반환. (없으면 1)"""
    if not ocr_text: return 1
    ocr_text = unicodedata.normalize('NFC', ocr_text)
    # Pattern 1: (2소), (3소)
    m = re.search(r'[\(（](\d+)\s*소[\)）]', ocr_text)
    if m: return int(m.group(1))
    # Pattern 2: 본부명 뒤의 숫자+소
    m = re.search(r'(?:본부|소장|부서명)[\s\(（\:：]*(\d+)\s*소', ocr_text)
    if m: return int(m.group(1))
    return 1

def _extract_personnel(ocr_text: str) -> list:
    lines = ocr_text.split('\n')
    personnel = []
    collecting = False
    start_kws = ['연차계획', '[인원 현황]', '인원 / 연차계획']
    stop_kws = ['구분', '순번', '진행', '검토', '프로젝트', 'PROJ']
    
    for line in lines:
        line = line.strip()
        if not line:
            continue
            
        if any(kw in line for kw in start_kws):
            collecting = True
            continue
            
        if collecting:
            if any(kw in line for kw in stop_kws):
                collecting = False
                break
                
            if line.startswith('담당자'):
                continue
                
            m = re.search(r'([가-힣]{2,8})\s*(소장|부장|차장|과장|대리|사원|전무|상무|이사)', line)
            if m:
                personnel.append(line)
                
    return personnel

def _parse_design_ocr(ocr_text: str, initial_cat='진행') -> tuple:
    """설계본부 OCR 텍스트를 프로젝트별 dict 리스트로 파싱. 섹션 상태 머신 v3.0 (Red Team Patched)."""
    projects = []
    lines = ocr_text.split('\n')
    current_proj = None
    current_section = None  # 'tasks' | 'considerations' | 'future' | 'note' | None

    cat_kws = ['진행 Proj', '진행 프로젝트', '진행프로젝트', '검토 Proj', '검토프로젝트',
               '관리 Proj', '중단 Proj', '중점 추진', '중점추진']
    current_cat = initial_cat

    # 헤더/직원 라인 스킵
    skip_kws = ['주간업무계획표', '부서명', '주 간 업 무', '구분 / 순번', '구분  순번',
                '소속직원', '잔여일수', '구 분']
    
    # 무의미한 이름 필터 (이게 이름에 할당되려 하면 무시)
    invalid_names = ['[프로젝트]', '[프로젝트명]', '기 타', '문제 Proj.', '프로젝트']

    def finalize_proj():
        if current_proj:
            projects.append(current_proj)

    for i, line in enumerate(lines):
        line = line.strip()
        if not line:
            continue

        # 스킵 대상
        if any(kw in line for kw in skip_kws):
            continue
        # 직원 연차 라인 스킵 (이름 직급 / 연차 / 잔여)
        if re.match(r'^[가-힣]{2,4}\s*(소장|부장|차장|과장|대리|사원|전무|상무|이사)\s*/', line):
            continue


        # ── 새 프로젝트 번호 (숫자 단독 or [숫자]) ──
        m = re.match(r'^\[?(\d{1,2})\]?\s*$', line)
        if m:
            finalize_proj()
            current_proj = {
                'no': m.group(1), 'name': '', 'category': current_cat,
                'tasks': '', 'considerations': '', 'future': '', 'note': '',
                'stakeholders': '', '_client': '', '_builder': '', '_manager': ''
            }
            current_section = None
            continue

        # ── "진행 Proj. 13" (카테고리 + 번호 동시) ──
        cat_num = re.match(r'^(진행|검토|중점\s*추진|중점|관리|중단|문제)\s*(Proj\.?|Pro\.j|Pro\.?|프로젝트)[^\d]*(\d{1,2})', line, re.IGNORECASE)
        if cat_num:
            finalize_proj()
            cat_text = cat_num.group(1)
            if '진행' in cat_text: current_cat = '진행'
            elif '중점' in cat_text: current_cat = '중점추진'
            elif '검토' in cat_text: current_cat = '검토'
            elif '관리' in cat_text: current_cat = '관리'
            elif '중단' in cat_text: current_cat = '중단'
            elif '문제' in cat_text: current_cat = '문제'
            current_proj = {
                'no': cat_num.group(3), 'name': '', 'category': current_cat,
                'tasks': '', 'considerations': '', 'future': '', 'note': '',
                'stakeholders': '', '_client': '', '_builder': '', '_manager': ''
            }
            current_section = None
            continue

        # ── "검토" 또는 "중점 추진 Proj." (카테고리 단독 헤더) ──
        cat_alone = re.match(r'^\s*\[?(진행|검토|중점\s*추진|중점|관리|중단|문제).*?(Proj\.?|Pro\.j|Pro\.?|프로젝트)?\]?\s*$', line, re.IGNORECASE)
        if cat_alone:
            cat_text = cat_alone.group(1)
            if '진행' in cat_text: current_cat = '진행'
            elif '중점' in cat_text: current_cat = '중점추진'
            elif '검토' in cat_text: current_cat = '검토'
            elif '관리' in cat_text: current_cat = '관리'
            elif '중단' in cat_text: current_cat = '중단'
            elif '문제' in cat_text: current_cat = '문제'
            continue

        # ── "순번: 4" 레이블 형태 번호 ──
        label_num = re.match(r'^(?:순번|연번)\s*[:：]\s*(\d{1,2})', line)
        if label_num:
            finalize_proj()
            current_proj = {
                'no': label_num.group(1), 'name': '', 'category': current_cat,
                'tasks': '', 'considerations': '', 'future': '', 'note': '',
                'stakeholders': '', '_client': '', '_builder': '', '_manager': ''
            }
            current_section = None
            continue

        # ── PROJ.N 프로젝트명 ──
        m_proj = re.search(r'PROJ\.?\s*\d*\s*(.*)', line, re.IGNORECASE)
        if m_proj and m_proj.group(1):
            if not current_proj:
                current_proj = {
                    'no': '-', 'name': '', 'category': current_cat,
                    'tasks': '', 'considerations': '', 'future': '', 'note': '',
                    'stakeholders': '', '_client': '', '_builder': '', '_manager': ''
                }
            current_proj['name'] = m_proj.group(1).strip()
            current_section = None
            continue

        # ── "프로젝트:" 레이블 ──
        if re.match(r'^프로젝트\s*[:：]', line):
            val = re.sub(r'^프로젝트\s*[:：]\s*', '', line).strip()
            if not current_proj:
                current_proj = {
                    'no': '-', 'name': '', 'category': current_cat,
                    'tasks': '', 'considerations': '', 'future': '', 'note': '',
                    'stakeholders': '', '_client': '', '_builder': '', '_manager': ''
                }
            if val and val not in invalid_names:
                current_proj['name'] = val
            current_section = None
            continue

        if not current_proj:
            continue

        # ═══ 발주처/시공사/담당자/정비 필드 (느슨하게 매칭) ═══
        if re.match(r'^[-·•*>ㆍ\s]*발주처\s*[:：]?(.*)', line):
            val = re.sub(r'^[-·•*>ㆍ\s]*발주처\s*[:：]?\s*', '', line).strip()
            # 만약 한 줄에 시공사/담당자가 같이 있으면 분리 시도
            if '시공사' in val or '담당자' in val:
                current_proj['stakeholders'] += f'발주처: {val}<br>'
            else:
                current_proj['_client'] = val
            current_section = None
            continue
        if re.match(r'^[-·•*>ㆍ\s]*시공사\s*[:：]?(.*)', line):
            val = re.sub(r'^[-·•*>ㆍ\s]*시공사\s*[:：]?\s*', '', line).strip()
            current_proj['_builder'] = val
            current_section = None
            continue
        if re.match(r'^[-·•*>ㆍ\s]*담당자?\s*[:：]?(.*)', line):
            val = re.sub(r'^[-·•*>ㆍ\s]*담당자?\s*[:：]?\s*', '', line).strip()
            current_proj['_manager'] = val
            current_section = None
            continue
        if re.match(r'^[-·•*>ㆍ\s]*정비\s*[:：]?(.*)', line):
            val = re.sub(r'^[-·•*>ㆍ\s]*정비\s*[:：]?\s*', '', line).strip()
            current_proj['stakeholders'] += f'정비: {val}<br>'
            current_section = None
            continue

        # ═══ 섹션 헤더 감지 → current_section 전환 ═══
        if re.match(r'^(?:주요\s*)?업무\s*(?:내용|계획)?\s*[:：]', line) or '주요업무' in line or '업무내용' in line or re.match(r'^진행\s*사항\s*[:：]', line):
            current_section = 'tasks'
            val = re.sub(r'^(?:주요\s*)?업무\s*(?:내용|계획)?\s*[:：]\s*', '', line).strip()
            # 남은 내용이 섹션헤더 단어 자체가 아니면 추가
            if val and not any(kw == val for kw in ['주요업무', '업무내용', '진행사항', '주요 업무내용']):
                current_proj['tasks'] += val + '<br>'
            continue

        if re.match(r'^고\s*려\s*(?:사\s*항)?\s*[:：]', line) or '고려사항' in line:
            current_section = 'considerations'
            val = re.sub(r'^고\s*려\s*(?:사\s*항)?\s*[:：]\s*', '', line).strip()
            if val and not (val == '고려사항' or val == '고려 사항'):
                current_proj['considerations'] += val + '<br>'
            continue

        if re.match(r'^향후\s*(?:진행)?\s*(?:방향|계획)?\s*[:：]', line) or '향후' in line or re.match(r'^예정\s*사항', line):
            current_section = 'future'
            val = re.sub(r'^향후\s*(?:진행)?\s*(?:방향|계획)?\s*[:：]\s*', '', line).strip()
            if val and '향후' not in val:
                current_proj['future'] += val + '<br>'
            continue

        if re.match(r'^비\s*고\s*[:：]', line):
            current_section = 'note'
            val = re.sub(r'^비\s*고\s*[:：]\s*', '', line).strip()
            if val:
                current_proj['note'] += val + '<br>'
            continue

        # ═══ 현재 섹션에 내용 추가 ═══
        if current_section == 'tasks':
            current_proj['tasks'] += line + '<br>'
            continue
        if current_section == 'considerations':
            current_proj['considerations'] += line + '<br>'
            continue
        if current_section == 'future':
            current_proj['future'] += line + '<br>'
            continue
        if current_section == 'note':
            current_proj['note'] += line + '<br>'
            continue

        # ═══ 섹션 미지정 — 컨텍스트 추론 ═══
        # 프로젝트명이 공란이거나 무의미한 단어인 경우 이름 할당
        if not current_proj['name'] or current_proj['name'] in invalid_names:
            if line not in invalid_names and not line.startswith(('·', '-', '•', '*', '>', '–', 'ㆍ', '※')):
                current_proj['name'] = line
                continue

        # 불릿 분기 처리 (> 및 ※는 향후 진행방향으로 이동)
        if line.startswith(('>', '※')):
            current_proj['future'] += line + '<br>'
            continue

        if line.startswith(('·', '-', '•', '*', '–', 'ㆍ')) or re.match(r'^\d{2}/', line):
            current_proj['tasks'] += line + '<br>'
            continue

        # 사업유형 키워드 → 비고
        biz_kws = ['재개발사업', '재건축사업', '가로주택', '도심복합', '공공재개발', '모아타운',
                   '계약완료', '계약미체결', '리모델링', '역세권', '소규모재건축', '정비사업',
                   '직무대행', '도시정비형', '활성화사업', '주택사업', '선정 완료', '기 타', '문제 Proj.',
                   '주택건설사업', '지구단위계획']
        if any(kw in line for kw in biz_kws) and len(line) < 40:
            current_proj['note'] += line + '<br>'
            continue

        # 그래도 남으면 tasks로 기본 할당
        current_proj['tasks'] += line + '<br>'

    finalize_proj()

    # stakeholders 조합
    for p in projects:
        parts = []
        if p.get('_client'): parts.append(f"발주처: {p['_client']}")
        if p.get('_builder'): parts.append(f"시공사: {p['_builder']}")
        if p.get('_manager'): parts.append(f"담당자: {p['_manager']}")
        
        existing = p.get('stakeholders', '')
        # 기존에 한 줄에 쓰여진 stakeholders가 있으면 붙임
        if existing:
            p['stakeholders'] = existing + '<br>' + '<br>'.join(parts)
        elif parts:
            p['stakeholders'] = '<br>'.join(parts)
            
        for k in ('_client', '_builder', '_manager'):
            p.pop(k, None)

    return projects, current_cat

def _build_design_table(dept_name, so_items, TH, TD, TBL):
    """설계본부 그룹 7열 테이블. 모든 아이템 통합 정렬 (Red Team Patched)."""
    html = f'''<div style="overflow-x:auto; margin-top:16px;">
    <table style="{TBL}">
        <thead><tr>
            <th style="{TH} width:5%;">구분</th>
            <th style="{TH} width:4%;">순번</th>
            <th style="{TH} width:15%;">프로젝트명</th>
            <th style="{TH} width:32%;">주요 업무 내용</th>
            <th style="{TH} width:17%;">고려사항</th>
            <th style="{TH} width:17%;">향후 진행방향</th>
            <th style="{TH} width:10%;">비고</th>
        </tr></thead>
        <tbody>'''

    all_projs = []
    current_cat_state = '진행'
    so_items = sorted(so_items, key=lambda x: x.get('filename', ''))
    for item in so_items:
        parsed_data = item.get('parsed_data')
        if isinstance(parsed_data, dict) and parsed_data.get('type') == 'schedule' and parsed_data.get('rows'):
            for row in parsed_data['rows']:
                all_projs.append({
                    'no': html_lib.escape(str(row.get('no', ''))),
                    'name': html_lib.escape(str(row.get('project_name', ''))),
                    'norm_name': html_lib.escape(str(row.get('normalized_project_name', ''))),
                    'category': html_lib.escape(str(row.get('category', current_cat_state))),
                    'tasks': html_lib.escape(str(row.get('main_tasks', ''))).replace('\n', '<br>').replace('\\n', '<br>'),
                    'considerations': html_lib.escape(str(row.get('considerations', ''))).replace('\n', '<br>').replace('\\n', '<br>'),
                    'future': html_lib.escape(str(row.get('future_plans', ''))).replace('\n', '<br>').replace('\\n', '<br>'),
                    'note': html_lib.escape(str(row.get('note', ''))).replace('\n', '<br>').replace('\\n', '<br>'),
                    'stakeholders': html_lib.escape(str(row.get('stakeholders', ''))).replace('\n', '<br>').replace('\\n', '<br>')
                })
            continue

        projs, current_cat_state = _parse_design_ocr(item['text'], current_cat_state)
        # Escape OCR text too
        for p in projs:
            for k in p.keys():
                if isinstance(p[k], str):
                    p[k] = html_lib.escape(p[k]).replace('\n', '<br>')
        all_projs.extend(projs)

    # 카테고리 우선순위 + 순번 통합 정렬
    CAT_PRIORITY = {'진행': 0, '중점추진': 1, '중점': 1, '검토': 2, '관리': 3, '중단': 5}
    def sort_key(p):
        cat_rank = 5
        for key, rank in CAT_PRIORITY.items():
            if key in p.get('category', ''):
                cat_rank = rank
                break
        try: num = int(p['no'])
        except: num = 999
        return (cat_rank, num)
    
    all_projs.sort(key=sort_key)

    import itertools
    row_num = 0
    for cat_name, group in itertools.groupby(all_projs, key=lambda x: x.get('category', '')):
        group_list = list(group)
        rowspan = len(group_list)
        for i, p in enumerate(group_list):
            row_num += 1
            bg = '#fff' if row_num % 2 == 1 else 'rgba(0,0,0,0.02)'
            html += f'''<tr style="background:{bg};">'''
            if i == 0:
                html += f'''\n            <td rowspan="{rowspan}" style="{TD} text-align:center; font-weight:600; vertical-align:middle; background:#fff; border-bottom:2px solid #ccc;">{cat_name}</td>'''
            # 원문 번호 복원 (사용자가 직접 쓴 번호 존중)
            orig_no = p.get('no', '')
            norm_name = p.get('norm_name', '')
            if norm_name:
                name_html = f'<div style="font-weight:600; margin-bottom:6px; cursor:pointer; color:#0066cc; text-decoration:underline;" onclick="openHistoryModal(\'{norm_name}\')">{p.get("name","")}</div>'
            else:
                name_html = f'<div style="font-weight:600; margin-bottom:6px;">{p.get("name","")}</div>'
            html += f'''\n            <td style="{TD} text-align:center;">{orig_no}</td>
            <td style="{TD}">
                {name_html}
                <div style="font-size:11px; color:#555; line-height:1.4; margin-top:4px; white-space:normal;">{p.get('stakeholders','')}</div>
            </td>
            <td style="{TD}">{p.get('tasks','')}</td>
            <td style="{TD}">{p.get('considerations','')}</td>
            <td style="{TD}">{p.get('future','')}</td>
            <td style="{TD} font-size:11px;">{p.get('note','')}</td>
        </tr>'''

    html += '</tbody></table></div>'
    return html

def _build_design_4so_table(so_items, TH, TD, TBL):
    """디자인본부 4소 전용 6열 테이블. 통합 정렬 추가 (Red Team Patched)."""
    html = f'''<div style="overflow-x:auto; margin-top:16px;">
    <table style="{TBL}">
        <thead><tr>
            <th style="{TH} width:5%;">순번</th>
            <th style="{TH} width:20%;">프로젝트</th>
            <th style="{TH} width:30%;">주요 업무내용</th>
            <th style="{TH} width:15%;">고려사항</th>
            <th style="{TH} width:15%;">향후 진행방향</th>
            <th style="{TH} width:15%;">비고</th>
        </tr></thead>
        <tbody>'''

    all_projs = []
    current_cat_state = '진행'
    so_items = sorted(so_items, key=lambda x: x.get('filename', ''))
    for item in so_items:
        parsed_data = item.get('parsed_data')
        if isinstance(parsed_data, dict) and parsed_data.get('type') == 'schedule' and parsed_data.get('rows'):
            for row in parsed_data['rows']:
                all_projs.append({
                    'no': html_lib.escape(str(row.get('no', ''))),
                    'name': html_lib.escape(str(row.get('project_name', ''))),
                    'norm_name': html_lib.escape(str(row.get('normalized_project_name', ''))),
                    'category': html_lib.escape(str(row.get('category', current_cat_state))),
                    'tasks': html_lib.escape(str(row.get('main_tasks', ''))).replace('\n', '<br>').replace('\\n', '<br>'),
                    'considerations': html_lib.escape(str(row.get('considerations', ''))).replace('\n', '<br>').replace('\\n', '<br>'),
                    'future': html_lib.escape(str(row.get('future_plans', ''))).replace('\n', '<br>').replace('\\n', '<br>'),
                    'note': html_lib.escape(str(row.get('note', ''))).replace('\n', '<br>').replace('\\n', '<br>'),
                    'stakeholders': html_lib.escape(str(row.get('stakeholders', ''))).replace('\n', '<br>').replace('\\n', '<br>')
                })
            continue

        projs, current_cat_state = _parse_design_ocr(item['text'], current_cat_state)
        # Escape OCR text too
        for p in projs:
            for k in p.keys():
                if isinstance(p[k], str):
                    p[k] = html_lib.escape(p[k]).replace('\n', '<br>')
        all_projs.extend(projs)

    # 카테고리 우선순위 + 순번 통합 정렬
    CAT_PRIORITY = {'진행': 0, '중점추진': 1, '중점': 1, '검토': 2, '관리': 3, '중단': 5}
    def sort_key(p):
        cat_rank = 5
        for key, rank in CAT_PRIORITY.items():
            if key in p.get('category', ''):
                cat_rank = rank
                break
        try: num = int(p['no'])
        except: num = 999
        return (cat_rank, num)
    
    all_projs.sort(key=sort_key)

    row_num = 0
    for p in all_projs:
        row_num += 1
        bg = '#fff' if row_num % 2 == 1 else 'rgba(0,0,0,0.02)'
        # 4소는 발주처/시공사 정보가 stakeholders에 담겨있음. 이걸 프로젝트명 밑에 출력.
        norm_name = p.get('norm_name', '')
        if norm_name:
            name_html = f'<div style="font-weight:600; margin-bottom:6px; cursor:pointer; color:#0066cc; text-decoration:underline;" onclick="openHistoryModal(\'{norm_name}\')">{p.get("name","")}</div>'
        else:
            name_html = f'<div style="font-weight:600; margin-bottom:6px;">{p.get("name","")}</div>'
            
        html += f'''<tr style="background:{bg};">
            <td style="{TD} text-align:center;">{row_num}</td>
            <td style="{TD}">
                {name_html}
                <div style="font-size:11px; color:#555; line-height:1.4; margin-top:4px; white-space:normal;">{p.get('stakeholders','')}</div>
            </td>
            <td style="{TD}">{p.get('tasks','')}</td>
            <td style="{TD}">{p.get('considerations','')}</td>
            <td style="{TD}">{p.get('future','')}</td>
            <td style="{TD} font-size:11px;">{p.get('note','')}</td>
        </tr>'''

    html += '</tbody></table></div>'
    return html

def _build_cm_table(so_items, TH, TD, TBL):
    return _build_design_table('CM및감리본부', so_items, TH, TD, TBL)

def _build_bid_table(so_items, TH, TD, TBL):
    html = f"<table style='{TBL}'><thead><tr>"
    cols = ['구분', '순번', '공사명', '발주처', '투찰일', '결과(낙찰금액/1순위업체/당사순위/참여사)', '비고']
    for c in cols:
        html += f"<th style='{TH}'>{c}</th>"
    html += "</tr></thead><tbody>"
    for item in so_items:
        html += f"<tr><td colspan='7' style='{TD}'>원문 내용:<br>{item['text'].replace(chr(10), '<br>')}</td></tr>"
    html += "</tbody></table>"
    return html

def _build_qc_table(so_items, TH, TD, TBL):
    return _build_design_table('QC팀', so_items, TH, TD, TBL)

def _build_admin_table(so_items, TH, TD, TBL):
    return _build_design_table('경영관리본부', so_items, TH, TD, TBL)

def _parse_meeting_ocr(ocr_text: str) -> dict:
    meeting = {
        'project_name': '',
        'datetime_loc': '',
        'attendees': '',
        'author': '',
        'agenda': '',
        'contents': '',
        'note': ''
    }
    
    # 0. 프로젝트명 추출 시도
    proj_match = re.search(r'(?:프로젝트\s*명|Project)\s*[:：]?\s*(.*)', ocr_text, re.IGNORECASE)
    if proj_match and proj_match.group(1).strip():
        meeting['project_name'] = proj_match.group(1).strip()
    else:
        # 첫 번째 유효한 줄을 프로젝트명으로 간주
        for line in ocr_text.split('\n'):
            ls = line.strip()
            if ls and not any(kw in ls.lower() for kw in ['회의록', '원문 내용', 'contents', '회의 일시', '일시', 'date', 'location', 'attendant']):
                meeting['project_name'] = ls
                break
    
    # 1. 누락된 개행 복구 (가로로 한 줄에 뭉쳐서 인식된 OCR 텍스트 처리)
    text = ocr_text
    keywords = [r'회의\s*일\s*시', r'일\s*시', r'Date', r'회의\s*장\s*소', r'장\s*소', r'Location', r'참\s*석\s*자', r'소속회사\s*참석자', r'Attendant', r'작\s*성\s*자', r'Author', 
                r'주\s*제', r'안\s*건', r'회의안건', r'주요안건', 
                r'Contents', r'회의\s*내\s*용', r'내\s*용', r'주요\s*논\s*의', r'구역\s*/\s*진행사항', r'비\s*고']
    
    # 키워드 뒤에 콜론, 스페이스, 혹은 바로 내용이 올 수 있으므로 정규식 보강 (개행 강제 삽입)
    for kw in keywords:
        text = re.sub(r'(?<!\n)(' + kw + r')\s*(?:[:：]|\s+(?=\d|한국|광교|김|진양|한화))', r'\n\1: ', text, flags=re.IGNORECASE)
        
    text = re.sub(r'(?<!\n)(Contents\s*|구역\s*/\s*진행사항.*|주요\s*논의.*|주요\s*회의\s*내용.*)', r'\n\1', text, flags=re.IGNORECASE)
    
    lines = text.split('\n')
    current_section = 'contents'
    
    for line in lines:
        line_s = line.strip()
        if not line_s: continue
        
        # 쓰레기 텍스트(표 머리글 등) 무시
        if '원문 내용' in line_s or '회의 록' in line_s or '회의록' == line_s.replace(' ', ''):
            continue
            
        # 2. 섹션 매칭 및 전환
        if re.match(r'^(회의\s*일\s*시|일\s*시|일\s*자|Date)\s*[:：]?', line_s, re.IGNORECASE):
            val = re.sub(r'^(회의\s*일\s*시|일\s*시|일\s*자|Date)\s*[:：]?\s*', '', line_s, flags=re.IGNORECASE)
            if val: meeting['datetime_loc'] += f"일시: {val}<br>"
            current_section = 'datetime_loc'
            continue
        elif re.match(r'^(회의\s*장\s*소|장\s*소|Location)\s*[:：]?', line_s, re.IGNORECASE):
            val = re.sub(r'^(회의\s*장\s*소|장\s*소|Location)\s*[:：]?\s*', '', line_s, flags=re.IGNORECASE)
            if val: meeting['datetime_loc'] += f"장소: {val}<br>"
            current_section = 'datetime_loc'
            continue
        elif re.match(r'^(참\s*석\s*자|참\s*석|소속회사\s*참석자|Attendant)\s*[:：]?', line_s, re.IGNORECASE):
            val = re.sub(r'^(참\s*석\s*자|참\s*석|소속회사\s*참석자|Attendant)\s*[:：]?\s*', '', line_s, flags=re.IGNORECASE)
            val = re.sub(r'^참석자\s*[:：]?\s*', '', val) # 중복 제거
            if '성 명 / 직 급' in val: val = val.replace('(성 명 / 직 급) 비 고', '').strip()
            if val: meeting['attendees'] += val + '<br>'
            current_section = 'attendees'
            continue
        elif re.match(r'^(작\s*성\s*자|Author)\s*[:：]?', line_s, re.IGNORECASE):
            val = re.sub(r'^(작\s*성\s*자|Author)\s*[:：]?\s*', '', line_s, flags=re.IGNORECASE)
            if val: meeting['author'] = val
            current_section = 'author'
            continue
        elif re.match(r'^(주\s*제|안\s*건|회의안건|주요안건)\s*[:：]?', line_s, re.IGNORECASE):
            val = re.sub(r'^(주\s*제|안\s*건|회의안건|주요안건)\s*[:：]?\s*', '', line_s, flags=re.IGNORECASE)
            if val: meeting['agenda'] += val + '<br>'
            current_section = 'agenda'
            continue
        elif re.match(r'^(비\s*고)\s*[:：]?', line_s, re.IGNORECASE):
            val = re.sub(r'^(비\s*고)\s*[:：]?\s*', '', line_s, flags=re.IGNORECASE)
            if val: meeting['note'] += val + '<br>'
            current_section = 'note'
            continue
        elif re.match(r'^(Contents|회의\s*내\s*용|내\s*용|주요\s*논\s*의|구역\s*/\s*진행사항|주요\s*회의\s*내용)', line_s, re.IGNORECASE):
            header_match = re.match(r'^(Contents|회의\s*내\s*용|내\s*용|주요\s*논\s*의\s*및\s*협의\s*사항|주요\s*논\s*의|구역\s*/\s*진행사항\s*및\s*일정\s*/\s*비고|구역\s*/\s*진행사항|주요\s*회의\s*내용)\s*[:：]?\s*(.*)', line_s, re.IGNORECASE)
            if header_match and header_match.group(2).strip():
                meeting['contents'] += header_match.group(2).strip() + '<br>'
            current_section = 'contents'
            continue
            
        # 3. 현재 활성화된 섹션에 내용 누적
        if current_section == 'datetime_loc':
            meeting['datetime_loc'] += line_s + '<br>'
        elif current_section == 'attendees':
            meeting['attendees'] += line_s + '<br>'
        elif current_section == 'author':
            meeting['author'] += line_s
            current_section = 'contents' # 보통 작성자는 1줄이므로 바로 본문으로 넘김
        elif current_section == 'agenda':
            meeting['agenda'] += line_s + '<br>'
        elif current_section == 'contents':
            meeting['contents'] += line_s + '<br>'
        elif current_section == 'note':
            meeting['note'] += line_s + '<br>'
            
    return meeting

def _build_meeting_ocr_table(items, TH, TD, TBL):
    html = "<div style='display:flex; flex-direction:column; gap:24px; margin-bottom: 20px;'>"
    
    for item in items:
        parsed_data = item.get('parsed_data')
        if parsed_data and parsed_data.get('type') == 'meeting' and parsed_data.get('rows'):
            for row in parsed_data['rows']:
                title = html_lib.escape(str(row.get('project_name') or '업무 회의록'))
                norm_name = html_lib.escape(str(row.get('normalized_project_name', '')))
                date_place = html_lib.escape(str(row.get('date_place', '-')))
                attendees = html_lib.escape(str(row.get('attendees', '-')))
                agenda = html_lib.escape(str(row.get('agenda', '-')))
                decisions = html_lib.escape(str(row.get('decisions', '내용 없음'))).replace('\n', '<br>').replace('\\n', '<br>')
                
                title_html = f"<h3 style='margin:0; font-size:18px; font-weight:700; letter-spacing:-0.5px; cursor:pointer; text-decoration:underline;' onclick=\"openHistoryModal('{norm_name}')\">{title} (AI 정형화)</h3>" if norm_name else f"<h3 style='margin:0; font-size:18px; font-weight:700; letter-spacing:-0.5px;'>{title} (AI 정형화)</h3>"
                
                html += f"""
                <div style='border:1px solid #e0e0e0; border-radius:12px; overflow:hidden; box-shadow:0 4px 16px rgba(0,0,0,0.06); background:#fff;'>
                    <div style='background:#1d1d1f; padding:18px 24px; color:#fff;'>
                        {title_html}
                    </div>
                    <div style='padding:20px 24px; background:#fafafc; border-bottom:1px solid #e0e0e0; display:grid; grid-template-columns:1fr 1fr; gap:16px; font-size:14px;'>
                        <div>
                            <div style='color:#7a7a7a; font-weight:600; font-size:12px; margin-bottom:4px;'>일시/장소</div>
                            <div style='color:#1d1d1f; line-height:1.5;'>{date_place}</div>
                        </div>
                        <div>
                            <div style='color:#7a7a7a; font-weight:600; font-size:12px; margin-bottom:4px;'>참석자</div>
                            <div style='color:#1d1d1f; line-height:1.5;'>{attendees}</div>
                        </div>
                        <div style='grid-column: span 2;'>
                            <div style='color:#7a7a7a; font-weight:600; font-size:12px; margin-bottom:4px;'>주요 안건</div>
                            <div style='color:#1d1d1f; line-height:1.5;'>{agenda}</div>
                        </div>
                    </div>
                    <div style='padding:24px; font-size:14px; line-height:1.7; color:#1d1d1f;'>
                        <div style='font-weight:700; font-size:15px; margin-bottom:16px; color:#0066cc; display:flex; align-items:center; gap:8px;'>
                            <span style='font-size:18px;'>📝</span> 회의 내용 및 결정사항
                        </div>
                        <div>{decisions}</div>
                    </div>
                </div>
                """
            continue
            
        meeting = _parse_meeting_ocr(item['text'])
        # Escape OCR meeting text
        for k in meeting.keys():
            if isinstance(meeting[k], str):
                meeting[k] = html_lib.escape(meeting[k]).replace('\n', '<br>')
                
        title = meeting.get('project_name') or '업무 회의록'
        
        html += f"""
        <div style='border:1px solid #e0e0e0; border-radius:12px; overflow:hidden; box-shadow:0 4px 16px rgba(0,0,0,0.06); background:#fff;'>
            <!-- 1. Header (프로젝트명) -->
            <div style='background:#1d1d1f; padding:18px 24px; color:#fff;'>
                <h3 style='margin:0; font-size:18px; font-weight:700; letter-spacing:-0.5px;'>{title}</h3>
            </div>
            
            <!-- 2. Metadata Grid (일시, 장소, 작성자, 참석자) -->
            <div style='padding:20px 24px; background:#fafafc; border-bottom:1px solid #e0e0e0; display:grid; grid-template-columns:1fr 1fr; gap:16px; font-size:14px;'>
                <div>
                    <div style='color:#7a7a7a; font-weight:600; font-size:12px; margin-bottom:4px;'>일시/장소</div>
                    <div style='color:#1d1d1f; line-height:1.5;'>{meeting['datetime_loc'] or '-'}</div>
                </div>
                <div>
                    <div style='color:#7a7a7a; font-weight:600; font-size:12px; margin-bottom:4px;'>작성자</div>
                    <div style='color:#1d1d1f; line-height:1.5;'>{meeting.get('author') or '-'}</div>
                </div>
                <div style='grid-column: span 2;'>
                    <div style='color:#7a7a7a; font-weight:600; font-size:12px; margin-bottom:4px;'>참석자</div>
                    <div style='color:#1d1d1f; line-height:1.5;'>{meeting['attendees'] or '-'}</div>
                </div>
                <div style='grid-column: span 2;'>
                    <div style='color:#7a7a7a; font-weight:600; font-size:12px; margin-bottom:4px;'>주요 안건</div>
                    <div style='color:#1d1d1f; line-height:1.5;'>{meeting['agenda'] or '-'}</div>
                </div>
            </div>
            
            <!-- 3. Contents (회의 내용 및 향후 추진방향) -->
            <div style='padding:24px; font-size:14px; line-height:1.7; color:#1d1d1f;'>
                <div style='font-weight:700; font-size:15px; margin-bottom:16px; color:#0066cc; display:flex; align-items:center; gap:8px;'>
                    <span style='font-size:18px;'>📝</span> 회의 내용 및 향후 추진방향
                </div>
                <div>{meeting['contents'] or '내용 없음'}</div>
                
                <!-- 비고 -->
                <div style='margin-top:24px; padding:12px 16px; background:#f5f5f7; border-left:4px solid #0066cc; font-size:13px; color:#515154; border-radius:4px;'>
                    <strong style='color:#1d1d1f;'>비고:</strong> {meeting['note'] or '-'}
                </div>
            </div>
        </div>
        """
        
    html += "</div>"
    return html

TH_STYLE = 'background:#0066cc; color:#fff; padding:8px 10px; text-align:center; font-weight:600; font-size:12px; border:1px solid #005bb5;'
TD_STYLE = 'padding:8px 10px; vertical-align:top; font-size:12px; line-height:1.6; border:1px solid #e0e0e0;'
TABLE_STYLE = 'width:100%; border-collapse:collapse; font-size:12px; margin-bottom:20px;'

def build_injection_html(dept_groups: dict) -> str:
    now = datetime.now().strftime("%Y-%m-%d %H:%M")
    
    FIXED_DEPTS = ['디자인본부', '도시개발본부', '도시재생본부', '전략계획본부', '삼정건축', '도시계획본부', '전략기획본부', 'QC팀', 'CM및감리본부', '경영관리본부']
    DESIGN_DEPTS = ['디자인본부', '도시재생본부', '도시개발본부', '도시계획본부', '전략계획본부', '삼정건축']
    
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
    
    <div style="position:sticky; top:0; background:#fff; z-index:100; padding:10px; border-bottom:1px solid #e0e0e0; display:flex; flex-wrap:wrap; gap:5px;">
"""
    for d in FIXED_DEPTS:
        if d in dept_groups or any(i.get('department') == d for items in dept_groups.values() for i in items):
            html += f"<a href='#dept-heading-{d}' style='padding:5px 10px; background:#f0f0f0; border-radius:5px; text-decoration:none; color:#333; font-size:12px;'>{d}</a>"
    html += "<a href='#dept-heading-회의록' style='padding:5px 10px; background:#f0f0f0; border-radius:5px; text-decoration:none; color:#333; font-size:12px;'>회의록</a>"
    html += "</div><div class='page-table' style='background: #fff; padding: 20px; margin-top: 20px;'>"

    grouped = {}
    meetings = []
    
    for dept_items in dept_groups.values():
        for item in dept_items:
            uploader = item.get('uploader', '')
            category = item.get('category', '')
            dept = item.get('department', '미지정본부')
            
            if uploader == '회의록' or category == '회의록' or uploader == '통합 회의록' or dept == '회의록':
                meetings.append(item)
            else:
                grouped.setdefault(dept, []).append(item)
                
    for dept_name in FIXED_DEPTS:
        dept_items = grouped.get(dept_name)
        if not dept_items: continue
        
        def get_page(fn):
            # 1:7.jpg 또는 1-5.png 패턴의 첫 번째 숫자 (페이지 번호) 추출
            m = re.search(r'(\d+)\s*[:_-]\s*\d+\.\w+$', fn)
            if m: return int(m.group(1))
            m = re.search(r'(\d+)\.\w+$', fn)
            if m: return int(m.group(1))
            return 999
        dept_items.sort(key=lambda x: get_page(x.get('filename', '')))
        
        so_groups = {}
        last_so = 1
        for item in dept_items:
            so = _extract_so_number(item.get('text', ''))
            if so != 1: last_so = so
            else: so = last_so
            so_groups.setdefault(so, []).append(item)
            
        html += f"<div id='dept-section-{dept_name}' style='margin-bottom:40px;'>"
        html += f"<h2 id='dept-heading-{dept_name}' style='font-size:20px; font-weight:700; color:#1d1d1f; border-bottom:2px solid #1d1d1f; padding-bottom:8px; margin-bottom:20px; scroll-margin-top:120px;'>{dept_name} <span style='font-size:13px; color:#7a7a7a; font-weight:400;'>({len(dept_items)}건)</span></h2>"
        
        for so, items in sorted(so_groups.items()):
            if len(so_groups) > 1:
                html += f"<h3 style='font-size:16px; margin:15px 0 10px 0; color:#005bb5;'>{so}소</h3>"
                
            personnel = []
            for it in items: personnel.extend(_extract_personnel(it['text']))
            if personnel:
                html += "<div style='display:flex; flex-wrap:wrap; gap:10px; margin-bottom:15px;'>"
                for p in set(personnel):
                    html += f"<div style='background:#f9f9f9; padding:5px 10px; border:1px solid #ddd; border-radius:4px; font-size:12px;'>{p}</div>"
                html += "</div>"
                
            if dept_name in DESIGN_DEPTS:
                if so == 4:
                    html += _build_design_4so_table(items, TH_STYLE, TD_STYLE, TABLE_STYLE)
                else:
                    html += _build_design_table(dept_name, items, TH_STYLE, TD_STYLE, TABLE_STYLE)
            elif dept_name == 'CM및감리본부':
                html += _build_cm_table(items, TH_STYLE, TD_STYLE, TABLE_STYLE)
            elif dept_name == 'QC팀':
                html += _build_qc_table(items, TH_STYLE, TD_STYLE, TABLE_STYLE)
            elif dept_name == '경영관리본부':
                html += _build_admin_table(items, TH_STYLE, TD_STYLE, TABLE_STYLE)
            else:
                html += _build_design_table(dept_name, items, TH_STYLE, TD_STYLE, TABLE_STYLE)
                
        html += "<div style='text-align:right; margin-top:10px;'><a href='#ocr-approved-section' style='color:#0066cc; text-decoration:none; font-size:12px;'>↑ 본부 목차로</a></div></div>"
        
    if meetings:
        html += f"<div id='dept-section-회의록' style='margin-bottom:40px;'>"
        html += f"<h2 id='dept-heading-회의록' style='font-size:20px; font-weight:700; color:#1d1d1f; border-bottom:2px solid #1d1d1f; padding-bottom:8px; margin-bottom:20px; scroll-margin-top:120px;'>📝 통합 회의록 <span style='font-size:13px; color:#7a7a7a; font-weight:400;'>({len(meetings)}건)</span></h2>"
        html += _build_meeting_ocr_table(meetings, TH_STYLE, TD_STYLE, TABLE_STYLE)
        html += "<div style='text-align:right; margin-top:10px;'><a href='#ocr-approved-section' style='color:#0066cc; text-decoration:none; font-size:12px;'>↑ 본부 목차로</a></div></div>"
        
    html += "</div></section>"
    return html

def inject_into_report(report_path: str, injection_html: str, dry_run: bool = False) -> bool:
    with open(report_path, 'r', encoding='utf-8') as f:
        content = f.read()

    content = re.sub(
        r'<!-- ═+\s*-->\s*<!-- 📷 OCR 승인 텍스트 자동 주입 섹션.*?</section>\s*',
        '',
        content,
        flags=re.DOTALL
    )

    if '</body>' in content:
        content = content.replace('</body>', injection_html + '\n</body>')
    else:
        content += '\n' + injection_html

    if dry_run:
        return True

    with open(report_path, 'w', encoding='utf-8') as f:
        f.write(content)

    return True

def update_workspace(dept_groups: dict, dry_run: bool = False) -> bool:
    ws_data = {}
    if os.path.exists(WORKSPACE_JSON):
        try:
            with open(WORKSPACE_JSON, 'r', encoding='utf-8') as f:
                ws_data = json.load(f)
        except (json.JSONDecodeError, IOError):
            ws_data = {}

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
    ws_data['updated_at'] = datetime.now().strftime("%Y.%m.%d %H:%M (API 자동 동기화)")

    submission_status = {}
    for dept_name, items in dept_groups.items():
        submission_status[dept_name] = {
            'submitted': True,
            'count': len(items),
            'latest': max(item['approved_at'] for item in items) if items else '',
        }
    ws_data['weekly_submission'] = submission_status

    if dry_run:
        return True

    os.makedirs(os.path.dirname(WORKSPACE_JSON), exist_ok=True)
    with open(WORKSPACE_JSON, 'w', encoding='utf-8') as f:
        json.dump(ws_data, f, ensure_ascii=False, indent=2)

    return True

def main():
    dry_run = '--dry-run' in sys.argv

    approved_items = load_approved_items()
    if not approved_items:
        return

    dept_groups = group_by_department(approved_items)

    report_path = find_latest_report()
    if report_path:
        injection_html = build_injection_html(dept_groups)
        inject_into_report(report_path, injection_html, dry_run)

    update_workspace(dept_groups, dry_run)

if __name__ == '__main__':
    main()
