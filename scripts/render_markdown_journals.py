#!/usr/bin/env python3
import os
import glob
import re
import datetime
import markdown
import html

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
PROJECT_ROOT = os.path.dirname(SCRIPT_DIR)
JOURNAL_ROOT = os.path.join(os.path.dirname(PROJECT_ROOT), '업무저널')
REPORTS_DIR = os.path.join(PROJECT_ROOT, 'reports')

def parse_frontmatter(text):
    """Parse YAML frontmatter and return (metadata_dict, body_text)"""
    match = re.match(r'^---\s*(.*?)\s*---\s*(.*)', text, re.DOTALL)
    if not match:
        return {}, text.strip()

    yaml_text, body = match.groups()
    meta = {}
    for line in yaml_text.splitlines():
        if ':' in line:
            k, v = line.split(':', 1)
            # Remove quotes and brackets
            val = v.strip().strip('"\'').strip('[]')
            meta[k.strip()] = val.strip()
    return meta, body.strip()

def get_current_week_folder():
    """Finds the most recent week folder in 업무저널"""
    # Simply glob all W* folders and sort them to get the latest
    pattern = os.path.join(JOURNAL_ROOT, '**', 'W*')
    folders = glob.glob(pattern, recursive=True)
    valid_folders = [f for f in folders if os.path.isdir(f)]
    if not valid_folders:
        return None
    # Sort by folder name (e.g., W31_0727-0731)
    valid_folders.sort(reverse=True)
    return valid_folders[0]

def render_markdown_section():
    target_folder = get_current_week_folder()
    if not target_folder:
        print("❌ 마크다운 주간 폴더를 찾을 수 없습니다.")
        return ""

    md_files = glob.glob(os.path.join(target_folder, '*.md'))
    if not md_files:
        print(f"⚠️ {target_folder} 에 마크다운 파일이 없습니다.")
        return ""

    print(f"✅ 주간업무보고직접입력 폴더 식별: {os.path.basename(target_folder)} ({len(md_files)}개 파일)")

    html_blocks = []

    # CSS/HTML for the CEO Journal section
    html_blocks.append('''
<section class="ceo-journal-section" style="margin-bottom: 40px; background: #fdfbf7; padding: 24px; border-radius: 12px; border: 1px solid #e0dcd3; box-shadow: 0 4px 12px rgba(0,0,0,0.05);">
    <h2 style="color: #2c3e50; border-bottom: 2px solid #3498db; padding-bottom: 10px; margin-top: 0;">
        <i class="fas fa-book-open"></i> 주간업무보고 직접입력 (J-Journal)
    </h2>
    <div class="journal-cards" style="display: flex; flex-direction: column; gap: 20px; margin-top: 20px;">
''')

    for filepath in md_files:
        filename = os.path.basename(filepath)
        if filename.lower() == 'readme.md' or filename.startswith('_'):
            continue

        with open(filepath, 'r', encoding='utf-8') as f:
            content = f.read()

        meta, body = parse_frontmatter(content)
        title = meta.get('title', filename.replace('.md', ''))
        author = meta.get('author', '대표이사')
        date_str = meta.get('date', '')

        # Highlight memos
        # Example: ### 📝 수정 메모 (2026-07-29 09:01)
        body = re.sub(
            r'(### 📝 수정 메모.*?)\n(.*?)(?=\n### 📝|\Z)',
            r'<div style="background-color: #fff3cd; border-left: 4px solid #ffc107; padding: 12px; margin-top: 12px; border-radius: 4px;"><strong>\1</strong><br>\2</div>',
            body,
            flags=re.DOTALL
        )

        md = markdown.Markdown(extensions=['tables', 'fenced_code'])
        body_html = md.convert(body)

        card_html = f'''
        <div class="journal-card" style="background: #ffffff; padding: 20px; border-radius: 8px; border: 1px solid #eaeaea;">
            <div class="journal-header" style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 15px; border-bottom: 1px solid #f0f0f0; padding-bottom: 10px;">
                <h3 style="margin: 0; color: #2980b9; font-size: 1.2rem;">{html.escape(title)}</h3>
                <span style="color: #7f8c8d; font-size: 0.9rem;">{html.escape(date_str)} | {html.escape(author)}</span>
            </div>
            <div class="journal-body" style="color: #34495e; line-height: 1.6; font-size: 0.95rem;">
                {body_html}
            </div>
        </div>
        '''
        html_blocks.append(card_html)

    html_blocks.append('''
    </div>
</section>
''')

    return "\n".join(html_blocks)

def main():
    print("=" * 60)
    print("🚀 마크다운 J-Journal 렌더링 주입 가동")

    pattern = os.path.join(REPORTS_DIR, '*주간*보고*.html')
    files = glob.glob(pattern)
    if not files:
        print("❌ 기존 보고서를 찾을 수 없습니다.")
        return

    files.sort(reverse=True)
    target_path = files[0]

    injection_html = "<!-- ========================================== -->\n"
    injection_html += "<!-- 📝 마크다운 J-Journal 렌더링 섹션 -->\n"
    injection_html += render_markdown_section()
    injection_html += "<!-- ========================================== -->\n"

    with open(target_path, 'r', encoding='utf-8') as f:
        content = f.read()

    # 기존 주입 블록 제거 (멱등성 보장)
    content = re.sub(
        r'<!-- ========================================== -->\n<!-- 📝 마크다운 J-Journal 렌더링 섹션 -->.*?<!-- ========================================== -->\n',
        '',
        content,
        flags=re.DOTALL
    )

    # 본부별 섹션이 시작되기 전(예: <section class="dept-section"> 이전)이나,
    # Zero-Reporting 주입 직전(혹은 직후)에 삽입합니다.
    # 가장 안전한 곳은 <body> 직후의 특정 헤더 아래 또는 Zero-Reporting 블록 직전입니다.
    # 여기서는 Zero-Reporting 섹션 주석 바로 앞에 삽입합니다.

    # 정규식을 이용해 Zero-Reporting 시작 위치를 유연하게 탐색
    zero_report_pattern = r'(<!-- ========================================== -->\s*<!-- 📝 Zero-Reporting JSON 자동 주입 섹션 -->)'

    if re.search(zero_report_pattern, content):
        content = re.sub(zero_report_pattern, lambda m: injection_html + '\n' + m.group(1), content, count=1)
    else:
        # Fallback: </body> 바로 앞
        idx = content.rfind('</body>')
        if idx != -1:
            content = content[:idx] + injection_html + "\n</body>"

    with open(target_path, 'w', encoding='utf-8') as f:
        f.write(content)

    print(f"✅ 주간업무보고직접입력(마크다운) 주입 성공: {target_path}")

if __name__ == "__main__":
    main()
