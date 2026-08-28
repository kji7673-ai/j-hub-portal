import sys, re

with open("scripts/inject_approved_text.py", "r") as f:
    code = f.read()

# 1. Insert _extract_personnel after _extract_so_number
personnel_func = '''
def _extract_personnel(ocr_text: str) -> list:
    """OCR 텍스트에서 인원/휴가/연차 현황 블록을 추출"""
    lines = (ocr_text or '').split('\\n')
    personnel = []
    in_block = False
    for line in lines:
        line = line.strip()
        if not line: continue

        # 시작 조건
        if any(kw in line for kw in ['연차계획', '[인원 현황]', '소속 인원', '직원 이름', '해당 직원', '인원 / 연차계획']):
            in_block = True
            continue

        # 종료 조건 (표의 시작이나 다른 섹션)
        if in_block and any(line.startswith(kw) for kw in ['구분', '순번', '진행', '검토', '프로젝트', '주간업무', '업무']):
            in_block = False
            continue

        # 블록 내에서 인원 추출
        if in_block:
            if line.startswith('담당자'): continue
            # 이름(공백 포함 가능) + 직급 패턴
            if re.match(r'^[-*·\\s]*[가-힣A-Za-z\\s]{2,8}\\s*(소장|부장|차장|과장|대리|사원|전무|상무|이사)\\b', line):
                # 불릿 등 잡음 제거
                clean_line = re.sub(r'^[-*·\\s]*', '', line)
                personnel.append(clean_line)

    return personnel
'''
code = code.replace("    return 1\n\n\n#", "    return 1\n\n" + personnel_func + "\n#")

# 2. Add personnel rendering logic
render_logic = '''
            # 인원/휴가 정보 추출
            so_p = []
            for item in so_items:
                so_p.extend(_extract_personnel(item.get('text', '') or ''))

            # 소 서브헤더 (다중 소일 때만)
            if has_multi_so:
                html += f\'\'\'<h3 style="font-size:15px; font-weight:600; color:#0066cc; margin:24px 0 12px; padding:8px 16px; background:#f0f7ff; border-left:4px solid #0066cc; border-radius:0 8px 8px 0;">── {so_num}소 ──</h3>\'\'\'

            if so_p:
                html += f"""
                <div style="background:#f5f5f7; border-radius:12px; padding:16px; margin-bottom:16px; border:1px solid #e0e0e0;">
                    <h4 style="font-size:14px; font-weight:700; margin-bottom:12px; color:#1d1d1f; display:flex; align-items:center; gap:6px;">
                        <span style="font-size:16px;">👥</span> {so_num}소 인원 및 휴가/연차 계획
                    </h4>
                    <div style="display:grid; grid-template-columns:repeat(auto-fill, minmax(280px, 1fr)); gap:8px;">
                """
                for p in so_p:
                    html += f'<div style="font-size:13px; color:#333; padding:6px 12px; background:#ffffff; border-radius:6px; box-shadow:0 1px 2px rgba(0,0,0,0.04);"><span style="font-weight:600; color:#1d1d1f;">{p.split("/")[0].strip()}</span>{" / " + " / ".join(p.split("/")[1:]) if "/" in p else p.replace(p.split(" ")[0], "", 1)}</div>'
                html += "</div></div>"
'''
old_render = '''            # 소 서브헤더 (다중 소일 때만)
            if has_multi_so:
                html += f\'\'\'<h3 style="font-size:15px; font-weight:600; color:#0066cc; margin:24px 0 12px; padding:8px 16px; background:#f0f7ff; border-left:4px solid #0066cc; border-radius:0 8px 8px 0;">── {so_num}소 ──</h3>\'\'\''''

code = code.replace(old_render, render_logic)

# 3. Fix pattern 4
old_pattern = "num_match = re.match(r'^(\\d{1,2})\\s*$', line)"
new_pattern = "num_match = re.match(r'^\\[?(\\d{1,2})\\]?\\s*$', line)"
code = code.replace(old_pattern, new_pattern)

with open("scripts/inject_approved_text.py", "w") as f:
    f.write(code)

print("Updated script successfully.")
