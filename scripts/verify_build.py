#!/usr/bin/env python3
import os
import sys
import re

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
import glob

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
PROJECT_ROOT = os.path.join(BASE_DIR, '..')
REPORTS_DIR = os.path.join(PROJECT_ROOT, 'reports')

def find_latest_report():
    pattern = os.path.join(REPORTS_DIR, '*주간*보고*.html')
    files = glob.glob(pattern)
    if not files:
        return None
    files.sort(reverse=True)
    return files[0]

INDEX_PATH = find_latest_report()

REQUIRED_KEYWORDS = [
    "디자인본부",
    "1소",
    "도시재생본부",
    "전략기획본부",
    "도시개발본부"
]

def verify_build():
    if not INDEX_PATH or not os.path.exists(INDEX_PATH):
        print("🚨 [Verify] FAIL: Latest report HTML not found.")
        return False

    print(f"🔍 [Verify] Checking file: {os.path.basename(INDEX_PATH)}")
    with open(INDEX_PATH, 'r', encoding='utf-8') as f:
        html = f.read()

    all_passed = True

    # 1. 필수 본부명 렌더링 확인
    print("🔍 [Verify] Checking required department names...")
    # Normalize html to remove excess spaces for keyword matching
    normalized_html = re.sub(r'\s+', ' ', html)
    for kw in REQUIRED_KEYWORDS:
        # Check either exact match or without spaces if they are typed differently
        kw_compact = kw.replace(" ", "")
        if kw in html or kw_compact in normalized_html:
            print(f"  ✅ Found: {kw}")
        else:
            print(f"  🚨 MISSING: {kw}")
            all_passed = False

    # 2. 빨간색 강조 텍스트 마크업 확인
    print("🔍 [Verify] Checking red text markup...")
    red_tags = re.findall(r'color:\s*red;?', html, re.IGNORECASE)
    if red_tags:
        print(f"  ✅ Found {len(red_tags)} red text markers.")
    else:
        print(f"  🚨 MISSING: No red text formatting found in the report.")
        # Sometimes there just might not be red text in a week's report,
        # but the prompt specifically wants us to flag this as a critical check
        all_passed = False

    # 3. 빈 <td> 태그 과다 감지
    print("🔍 [Verify] Checking for empty cells...")
    empty_tds = re.findall(r'<td>\s*(?:<br>)?\s*</td>', html, re.IGNORECASE)
    empty_td_count = len(empty_tds)
    print(f"  ℹ️ Found {empty_td_count} empty <td> tags.")
    if empty_td_count > 50:
        print("  🚨 FAIL: Too many empty <td> tags. Parsing might have failed.")
        all_passed = False
    else:
        print("  ✅ Empty cell count is within acceptable limits.")

    if all_passed:
        print("\n✅ [Verify] SUCCESS: Build verification passed!")
    else:
        print("\n🚨 [Verify] FAIL: Build verification failed! Rollback recommended.")

    return all_passed

if __name__ == '__main__':
    success = verify_build()
    sys.exit(0 if success else 1)
