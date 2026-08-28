"""
본부별 차등 테이블 빌더 모듈.
이 파일의 내용을 inject_approved_text.py의 build_injection_html 함수 자리에 삽입합니다.
"""

# ═══════════════════════════════════════════════════════════
# 본부별 테이블 그룹 정의
# ═══════════════════════════════════════════════════════════
DESIGN_DEPTS = ['디자인본부', '도시개발본부', '도시재생본부', '전략계획본부',
                '삼정건축', '도시계획본부', '전략기획본부']

# 공통 테이블 스타일
TH_STYLE = 'background:#0066cc; color:#fff; padding:8px 10px; text-align:center; font-weight:600; font-size:12px; border:1px solid #005bb5;'
TD_STYLE = 'padding:8px 10px; vertical-align:top; font-size:12px; border:1px solid #e0e0e0; line-height:1.5;'
TABLE_STYLE = 'width:100%; border-collapse:collapse; font-size:12px; margin-bottom:20px;'


def _extract_ocr_text(item: dict) -> str:
    """아이템에서 OCR 텍스트를 안전하게 추출."""
    return (item.get('text', '') or '').strip()


def _clean_html(text: str) -> str:
    """텍스트를 HTML-safe하게 변환."""
    return text.replace('<', '&lt;').replace('>', '&gt;').replace('\n', '<br>')


# ═══════════════════════════════════════════════════════════
# ① 설계본부 그룹 테이블 (8열)
# ═══════════════════════════════════════════════════════════
def build_design_table(dept_name: str, items: list) -> str:
    """디자인/도시개발/도시재생/전략기획/삼정/도시계획/전략계획 본부용 8열 테이블."""
    import re as _re

    html = f'''<div style="overflow-x:auto; margin-top:16px;">
    <table style="{TABLE_STYLE}">
        <thead><tr>
            <th style="{TH_STYLE} width:5%;">구분</th>
            <th style="{TH_STYLE} width:4%;">순번</th>
            <th style="{TH_STYLE} width:13%;">프로젝트명</th>
            <th style="{TH_STYLE} width:14%;">발주처/시공사/담당자</th>
            <th style="{TH_STYLE} width:25%;">주요 업무 내용</th>
            <th style="{TH_STYLE} width:14%;">고려사항</th>
            <th style="{TH_STYLE} width:15%;">향후 진행방향</th>
            <th style="{TH_STYLE} width:10%;">비고</th>
        </tr></thead>
        <tbody>'''

    row_num = 0
    for item in items:
        raw = _extract_ocr_text(item)
        if not raw:
            continue

        # 파일명에서 소(팀) 이름 추출
        fname = item.get('filename', '')
        sub_header = ''
        sub_match = _re.search(r'(\d+:\d+)', fname)  # e.g. "1:5" → page indicator

        # OCR 텍스트를 라인별로 파싱하여 프로젝트 추출
        lines = raw.split('\n')
        projects = []
        current_proj = None
        category = '진행 Proj.'

        for line in lines:
            line = line.strip()
            if not line or len(line) < 2:
                continue

            # 카테고리 감지
            if '진행' in line and ('Proj' in line or 'PJ' in line or 'proj' in line):
                category = '진행 Proj.'
                continue
            if '검토' in line and ('Proj' in line or 'PJ' in line or 'proj' in line):
                category = '검토 Proj.'
                continue
            if '중점' in line and ('추진' in line or 'Proj' in line):
                category = '중점추진'
                continue

            # 순번 감지 (숫자로 시작하고 프로젝트명이 같은 줄 또는 다음 줄)
            num_match = _re.match(r'^(\d{1,2})\s*$', line)
            if num_match:
                if current_proj:
                    projects.append(current_proj)
                current_proj = {
                    'category': category,
                    'no': num_match.group(1),
                    'name': '',
                    'stakeholders': '',
                    'tasks': '',
                    'considerations': '',
                    'future': '',
                    'note': ''
                }
                continue

            # 프로젝트명 감지 (정비사업 키워드)
            proj_keywords = ['구역', '재개발', '재건축', '모아타운', '리모델링', '정비사업',
                           '도시개발', '역세권', '가로주택', '도심복합', '공동주택', '주상복합',
                           '소규모', '주택조합', '관리계획', '정비계획', '재정비']
            has_proj_kw = any(kw in line for kw in proj_keywords)

            if has_proj_kw and current_proj and not current_proj['name']:
                current_proj['name'] = line
                continue

            if current_proj:
                # 발주처/시공사/담당자 감지
                if '발주처' in line or '시공사' in line or '담당자' in line:
                    current_proj['stakeholders'] += (line + '\n')
                # 고려사항
                elif '고려' in line or '유의' in line or '리스크' in line:
                    current_proj['considerations'] += (line + '<br>')
                # 향후 / 예정 / 계획
                elif '예정' in line or '향후' in line or '계획' in line:
                    current_proj['future'] += (line + '<br>')
                # 비고 (사업방식, 계약)
                elif '계약' in line and ('완료' in line or '미체결' in line or '진행' in line):
                    current_proj['note'] += (line + '<br>')
                elif any(kw in line for kw in ['재개발사업', '재건축사업', '가로주택', '도심복합', '공공재개발']):
                    if not current_proj['note']:
                        current_proj['note'] = line
                # 주요 업무 내용 (기본)
                elif line.startswith(('·', '-', '•', '*', '>', '–')) or _re.match(r'^\d{2}/', line):
                    current_proj['tasks'] += (line + '<br>')
                elif not current_proj['name']:
                    current_proj['name'] = line
                else:
                    current_proj['tasks'] += (line + '<br>')

        if current_proj:
            projects.append(current_proj)

        # 프로젝트가 없으면 원문 그대로 표시
        if not projects:
            row_num += 1
            bg = '#fff' if row_num % 2 == 1 else 'rgba(0,0,0,0.02)'
            text_html = _clean_html(raw[:500])
            html += f'''<tr style="background:{bg};"><td style="{TD_STYLE}">—</td><td style="{TD_STYLE} text-align:center;">{row_num}</td>
            <td colspan="6" style="{TD_STYLE}">{text_html}</td></tr>'''
            continue

        for p in projects:
            row_num += 1
            bg = '#fff' if row_num % 2 == 1 else 'rgba(0,0,0,0.02)'
            stakeholders = p['stakeholders'].replace('\n', '<br>').strip()
            html += f'''<tr style="background:{bg};">
                <td style="{TD_STYLE} text-align:center; font-weight:600;">{p['category']}</td>
                <td style="{TD_STYLE} text-align:center;">{p['no']}</td>
                <td style="{TD_STYLE} font-weight:600;">{p['name']}</td>
                <td style="{TD_STYLE} white-space:pre-line; font-size:11px;">{stakeholders}</td>
                <td style="{TD_STYLE}">{p['tasks']}</td>
                <td style="{TD_STYLE}">{p['considerations']}</td>
                <td style="{TD_STYLE}">{p['future']}</td>
                <td style="{TD_STYLE} font-size:11px;">{p['note']}</td>
            </tr>'''

    html += '</tbody></table></div>'
    return html


# ═══════════════════════════════════════════════════════════
# ② CM및감리본부 — 주간 업무 테이블 (7열)
# ═══════════════════════════════════════════════════════════
def build_cm_table(items: list) -> str:
    """CM및감리본부 주간 업무 계획표 (순번/프로젝트·기간/계약금액/수금금액/당월예정/잔여기성/진행사항)."""
    import re as _re

    html = f'''<h3 style="font-size:15px; color:#0066cc; margin-top:20px; margin-bottom:10px; border-left:4px solid #0066cc; padding-left:10px;">주간 업무 계획표</h3>
    <div style="overflow-x:auto;">
    <table style="{TABLE_STYLE}">
        <thead><tr>
            <th style="{TH_STYLE} width:4%;">순번</th>
            <th style="{TH_STYLE} width:20%;">프로젝트 및 기간</th>
            <th style="{TH_STYLE} width:10%;">계약금액</th>
            <th style="{TH_STYLE} width:10%;">수금금액</th>
            <th style="{TH_STYLE} width:10%;">당월(예정)</th>
            <th style="{TH_STYLE} width:10%;">잔여 기성</th>
            <th style="{TH_STYLE} width:30%;">진행사항 및 추진현황</th>
        </tr></thead>
        <tbody>'''

    for item in items:
        raw = _extract_ocr_text(item)
        fname = item.get('filename', '')
        # 입찰 보고 파일은 건너뜀
        if '입찰' in raw[:100] or '입찰' in fname:
            continue

        # 프로젝트 블록 파싱
        lines = raw.split('\n')
        projects = []
        current = None
        row_num = 0

        for line in lines:
            line = line.strip()
            if not line:
                continue

            # 번호로 시작하는 새 프로젝트
            num_match = _re.match(r'^(\d{1,2})\s*$', line)
            if num_match:
                if current:
                    projects.append(current)
                row_num += 1
                current = {'no': str(row_num), 'project': '', 'contract': '', 'received': '',
                          'monthly': '', 'remaining': '', 'progress': ''}
                continue

            if current:
                # 프로젝트명/기간
                if not current['project'] and len(line) > 5 and not line.startswith(('계약', '수금', '당월', '잔여')):
                    current['project'] = line
                    continue
                # 기간 패턴
                period_match = _re.match(r'(\d{2}\.\d{2}\.\d{2}\s*~\s*\d{2}\.\d{2}\.\d{2})', line)
                if period_match:
                    current['project'] += '<br>' + period_match.group(1)
                    continue
                # 금액 패턴
                if '계약금액' in line:
                    amt = _re.search(r'[\d,]+', line.split('계약금액')[-1])
                    if amt:
                        current['contract'] = amt.group()
                    continue
                if '수금금액' in line:
                    amt = _re.search(r'[\d,]+', line.split('수금금액')[-1])
                    if amt:
                        current['received'] = amt.group()
                    continue
                if '당월' in line:
                    amt = _re.search(r'[\d,]+', line.split('당월')[-1])
                    if amt:
                        current['monthly'] = amt.group()
                    continue
                if '잔여' in line:
                    amt = _re.search(r'[\d,]+', line.split('잔여')[-1])
                    if amt:
                        current['remaining'] = amt.group()
                    continue
                # 진행사항
                if line.startswith(('-', '·', '•', '*')):
                    current['progress'] += line + '<br>'
                    continue
                # 합계 행
                if '합계' in line:
                    if current:
                        projects.append(current)
                    current = {'no': '합계', 'project': '', 'contract': '', 'received': '',
                              'monthly': '', 'remaining': '', 'progress': ''}
                    continue

        if current:
            projects.append(current)

        if not projects:
            # 원문 표시
            text_html = _clean_html(raw[:800])
            html += f'<tr><td colspan="7" style="{TD_STYLE}">{text_html}</td></tr>'
            continue

        for idx, p in enumerate(projects):
            bg = '#fff' if idx % 2 == 0 else 'rgba(0,0,0,0.02)'
            is_total = p['no'] == '합계'
            total_style = 'font-weight:600; background-color:#fafafc; border-top:2px solid #d2d2d7;' if is_total else ''
            html += f'''<tr style="background:{bg}; {total_style}">
                <td style="{TD_STYLE} text-align:center; {'font-weight:600;' if is_total else ''}">{p['no']}</td>
                <td style="{TD_STYLE} font-weight:600; white-space:pre-line;">{p['project']}</td>
                <td style="{TD_STYLE} text-align:right;">{p['contract']}</td>
                <td style="{TD_STYLE} text-align:right;">{p['received']}</td>
                <td style="{TD_STYLE} text-align:right;">{p['monthly']}</td>
                <td style="{TD_STYLE} text-align:right;">{p['remaining']}</td>
                <td style="{TD_STYLE}">{p['progress']}</td>
            </tr>'''

    html += '</tbody></table></div>'
    return html


# ═══════════════════════════════════════════════════════════
# ③ CM및감리본부 — 입찰 업무 보고 (12열: 결과 4하위)
# ═══════════════════════════════════════════════════════════
def build_bid_table(items: list) -> str:
    """CM및감리본부 입찰 업무 보고 테이블 (결과를 4개 하위 컬럼으로 분리)."""
    import re as _re

    html = f'''<h3 style="font-size:15px; color:#0066cc; margin-top:30px; margin-bottom:10px; border-left:4px solid #0066cc; padding-left:10px;">입찰 업무 보고</h3>
    <div style="overflow-x:auto;">
    <table style="{TABLE_STYLE}">
        <thead>
            <tr>
                <th rowspan="2" style="{TH_STYLE} width:3%;">순번</th>
                <th rowspan="2" style="{TH_STYLE} width:6%;">구분</th>
                <th rowspan="2" style="{TH_STYLE} width:14%;">용역명</th>
                <th rowspan="2" style="{TH_STYLE} width:6%;">규모<br>세대수</th>
                <th rowspan="2" style="{TH_STYLE} width:8%;">발주처</th>
                <th rowspan="2" style="{TH_STYLE} width:7%;">발주금액<br>(억원)</th>
                <th rowspan="2" style="{TH_STYLE} width:7%;">입찰일</th>
                <th colspan="4" style="{TH_STYLE}">결과</th>
                <th rowspan="2" style="{TH_STYLE} width:8%;">비고</th>
            </tr>
            <tr>
                <th style="{TH_STYLE} width:7%;">낙찰금액</th>
                <th style="{TH_STYLE} width:8%;">1순위업체</th>
                <th style="{TH_STYLE} width:6%;">당사순위</th>
                <th style="{TH_STYLE} width:5%;">참여사</th>
            </tr>
        </thead>
        <tbody>'''

    for item in items:
        raw = _extract_ocr_text(item)
        fname = item.get('filename', '')
        # 입찰 보고가 아닌 파일은 건너뜀
        if '입찰' not in raw[:100] and '입찰' not in fname:
            continue

        # OCR 텍스트에서 입찰 행 파싱
        lines = raw.split('\n')
        bids = []
        for line in lines:
            line = line.strip()
            if not line:
                continue
            # 번호로 시작하는 입찰 행 감지
            bid_match = _re.match(r'^(\d{1,2})\s+(주택법|공공|건진법|도정법|빈집법)', line)
            if bid_match:
                rest = line[bid_match.end():].strip()
                # 금액과 날짜 패턴 추출
                amounts = _re.findall(r'([\d,.]+억?)', rest)
                date_match = _re.search(r'(\d{1,2}/\d{1,2}(?:\([월화수목금토일]\))?)', rest)

                # 프로젝트명 추출 (구분 뒤 ~ 금액 전)
                proj_name = rest
                if amounts:
                    proj_name = rest[:rest.find(amounts[0])].strip()

                bid = {
                    'no': bid_match.group(1),
                    'type': bid_match.group(2),
                    'name': proj_name.rstrip('0123456789, '),
                    'scale': '',
                    'client': '',
                    'amount': amounts[0] if amounts else '',
                    'date': date_match.group(1) if date_match else '',
                    'win_amount': amounts[1] if len(amounts) > 1 else '',
                    'winner': '',
                    'our_rank': '',
                    'participants': '',
                    'note': ''
                }

                # 세대수 추출
                scale_match = _re.search(r'(\d{2,5})\s', rest)
                if scale_match and int(scale_match.group(1)) < 10000:
                    bid['scale'] = scale_match.group(1)

                # 발주처 추출 (도시명/구청명 등)
                client_match = _re.search(r'([\w]+시|[\w]+구|[\w]+군)', rest)
                if client_match:
                    bid['client'] = client_match.group(1)

                # 결과 세부 파싱
                parts = rest.split()
                for j, p in enumerate(parts):
                    if '순위' in p or ('당사' in p):
                        bid['our_rank'] = p
                    if _re.match(r'^-?\d+$', p) and j > len(parts)//2:
                        if not bid['our_rank']:
                            bid['our_rank'] = p

                bids.append(bid)

        if not bids:
            text_html = _clean_html(raw[:600])
            html += f'<tr><td colspan="12" style="{TD_STYLE}">{text_html}</td></tr>'
            continue

        for idx, b in enumerate(bids):
            bg = '#fff' if idx % 2 == 0 else 'rgba(0,0,0,0.02)'
            html += f'''<tr style="background:{bg};">
                <td style="{TD_STYLE} text-align:center;">{b['no']}</td>
                <td style="{TD_STYLE} text-align:center; font-size:11px;">{b['type']}</td>
                <td style="{TD_STYLE} font-weight:600;">{b['name']}</td>
                <td style="{TD_STYLE} text-align:center;">{b['scale']}</td>
                <td style="{TD_STYLE} text-align:center;">{b['client']}</td>
                <td style="{TD_STYLE} text-align:right;">{b['amount']}</td>
                <td style="{TD_STYLE} text-align:center;">{b['date']}</td>
                <td style="{TD_STYLE} text-align:right;">{b['win_amount']}</td>
                <td style="{TD_STYLE} text-align:center;">{b['winner']}</td>
                <td style="{TD_STYLE} text-align:center;">{b['our_rank']}</td>
                <td style="{TD_STYLE} text-align:center;">{b['participants']}</td>
                <td style="{TD_STYLE} font-size:11px;">{b['note']}</td>
            </tr>'''

    html += '</tbody></table></div>'
    return html


# ═══════════════════════════════════════════════════════════
# ④ QC팀 테이블 (7열)
# ═══════════════════════════════════════════════════════════
def build_qc_table(items: list) -> str:
    """QC팀 전용 테이블 (순번/프로젝트/발주처/담당/진행현황/세부내용/비고)."""
    import re as _re

    html = f'''<div style="overflow-x:auto; margin-top:16px;">
    <table style="{TABLE_STYLE}">
        <thead><tr>
            <th style="{TH_STYLE} width:5%;">순번</th>
            <th style="{TH_STYLE} width:18%;">프로젝트명</th>
            <th style="{TH_STYLE} width:12%;">발주처</th>
            <th style="{TH_STYLE} width:12%;">담당자</th>
            <th style="{TH_STYLE} width:15%;">진행현황<br>(심의/인가/착공/실시)</th>
            <th style="{TH_STYLE} width:28%;">세부 내용</th>
            <th style="{TH_STYLE} width:10%;">비고</th>
        </tr></thead>
        <tbody>'''

    row_num = 0
    for item in items:
        raw = _extract_ocr_text(item)
        if not raw:
            continue

        lines = raw.split('\n')
        projects = []
        current = None

        for line in lines:
            line = line.strip()
            if not line or len(line) < 2:
                continue

            # 번호로 시작
            num_match = _re.match(r'^(\d{1,2})\s*$', line)
            if num_match:
                if current:
                    projects.append(current)
                current = {'no': num_match.group(1), 'name': '', 'client': '',
                          'manager': '', 'status': '', 'detail': '', 'note': ''}
                continue

            if current:
                proj_keywords = ['구역', '재개발', '재건축', '정비사업', '리모델링', '모아타운']
                if not current['name'] and any(kw in line for kw in proj_keywords):
                    current['name'] = line
                elif '발주처' in line or '조합' in line or '신탁' in line:
                    current['client'] = line.replace('발주처:', '').replace('발주처', '').strip()
                elif '담당' in line or '과장' in line or '이사' in line or '소장' in line or '부장' in line:
                    current['manager'] = line.replace('담당:', '').replace('담당자:', '').strip()
                elif '심' in line and ('인' in line or '착' in line):
                    current['status'] = line
                elif line.startswith(('-', '·', '•', '*')):
                    current['detail'] += line + '<br>'
                elif not current['name']:
                    current['name'] = line
                else:
                    current['detail'] += line + '<br>'

        if current:
            projects.append(current)

        if not projects:
            row_num += 1
            text_html = _clean_html(raw[:500])
            html += f'<tr><td style="{TD_STYLE} text-align:center;">{row_num}</td><td colspan="6" style="{TD_STYLE}">{text_html}</td></tr>'
            continue

        for p in projects:
            row_num += 1
            bg = '#fff' if row_num % 2 == 1 else 'rgba(0,0,0,0.02)'
            # 진행현황 도트 생성
            status_html = p.get('status', '')
            if not status_html:
                status_html = '<span style="color:#999;">—</span>'

            html += f'''<tr style="background:{bg};">
                <td style="{TD_STYLE} text-align:center;">{p['no']}</td>
                <td style="{TD_STYLE} font-weight:600;">{p['name']}</td>
                <td style="{TD_STYLE} font-size:11px;">{p['client']}</td>
                <td style="{TD_STYLE} font-size:11px;">{p['manager']}</td>
                <td style="{TD_STYLE} font-size:11px; text-align:center;">{status_html}</td>
                <td style="{TD_STYLE}">{p['detail']}</td>
                <td style="{TD_STYLE} font-size:11px;">{p['note']}</td>
            </tr>'''

    html += '</tbody></table></div>'
    return html


# ═══════════════════════════════════════════════════════════
# ⑤ 경영관리본부 테이블 (전회/금회)
# ═══════════════════════════════════════════════════════════
def build_admin_table(items: list) -> str:
    """경영관리본부 전용 (구분/전회 업무보고/금회 업무계획/비고)."""
    import re as _re

    html = f'''<div style="overflow-x:auto; margin-top:16px;">
    <table style="{TABLE_STYLE}">
        <thead><tr>
            <th style="{TH_STYLE} width:12%;">구분</th>
            <th style="{TH_STYLE} width:40%;">전회 업무보고</th>
            <th style="{TH_STYLE} width:38%;">금회 업무계획</th>
            <th style="{TH_STYLE} width:10%;">비고</th>
        </tr></thead>
        <tbody>'''

    for item in items:
        raw = _extract_ocr_text(item)
        if not raw:
            continue

        # 섹션별 분리: [수주 계약 수금 지불], [인사], [총무], [기타] 등
        lines = raw.split('\n')
        sections = []
        current_section = None
        current_field = None  # 'prev' or 'next'

        for line in lines:
            line = line.strip()
            if not line:
                continue

            # 섹션 제목 감지 [...]
            section_match = _re.match(r'^\[(.+?)\]', line)
            if section_match:
                if current_section:
                    sections.append(current_section)
                current_section = {
                    'category': section_match.group(1),
                    'prev': '',
                    'next': '',
                    'note': ''
                }
                current_field = None
                continue

            # 전회/금회 구분
            if '전회' in line and ('업무보고' in line or '업무' in line):
                current_field = 'prev'
                continue
            if '금회' in line and ('업무계획' in line or '업무' in line):
                current_field = 'next'
                continue

            # 구분/전회/금회 헤더 라인 스킵
            if line.startswith('구분') and '전회' in line:
                continue

            if current_section and current_field:
                current_section[current_field] += line + '<br>'
            elif current_section:
                # field가 없으면 전회로 기본
                current_section['prev'] += line + '<br>'

        if current_section:
            sections.append(current_section)

        if not sections:
            # 원문 표시
            text_html = _clean_html(raw[:800])
            html += f'<tr><td colspan="4" style="{TD_STYLE}">{text_html}</td></tr>'
            continue

        for idx, s in enumerate(sections):
            bg = '#fff' if idx % 2 == 0 else 'rgba(0,0,0,0.02)'
            html += f'''<tr style="background:{bg};">
                <td style="{TD_STYLE} font-weight:600; text-align:center; color:#0066cc;">{s['category']}</td>
                <td style="{TD_STYLE}">{s['prev']}</td>
                <td style="{TD_STYLE}">{s['next']}</td>
                <td style="{TD_STYLE} font-size:11px;">{s['note']}</td>
            </tr>'''

    html += '</tbody></table></div>'
    return html
