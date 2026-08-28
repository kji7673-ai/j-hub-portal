import os
import requests
import pandas as pd
import json
import datetime

# ========================================================
# [설정] 구글 스프레드시트 연동 설정
# ========================================================
# 사용자가 구글 스프레드시트를 생성하고 '링크가 있는 모든 사용자에게 공개'로 설정한 후,
# 아래 SHEET_ID를 해당 시트의 ID로 변경해야 합니다.
SHEET_ID = '여기에_구글_스프레드시트_ID를_입력하세요' 

# 가져올 탭(Sheet) 이름들
SHEETS = [
    '법규 및 기타공유',
    '디자인본부',
    '도시개발본부',
    '도시재생본부',
    '전략계획본부',
    '삼정건축',
    '도시계획본부',
    '전략기획본부',
    'QC팀',
    'CM및감리본부',
    '경영관리본부'
]

# 저장될 JSON 데이터 경로
OUTPUT_DIR = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'data')
OUTPUT_FILE = os.path.join(OUTPUT_DIR, 'weekly_gsheets_data.json')

def fetch_sheet_data(sheet_id, sheet_name):
    """
    구글 스프레드시트의 특정 탭 데이터를 CSV 형태로 가져옵니다.
    """
    url = f"https://docs.google.com/spreadsheets/d/{sheet_id}/gviz/tq?tqx=out:csv&sheet={sheet_name}"
    try:
        df = pd.read_csv(url)
        # NaN(빈 칸)을 빈 문자열('')로 변환 후 dictionary로 변환
        df = df.fillna('')
        return df.to_dict(orient='records')
    except Exception as e:
        print(f"[{datetime.datetime.now()}] '{sheet_name}' 탭을 가져오는 데 실패했습니다: {e}")
        return []

def main():
    if SHEET_ID == '여기에_구글_스프레드시트_ID를_입력하세요':
        print(f"[{datetime.datetime.now()}] SHEET_ID가 설정되지 않았습니다. 시트 연동을 건너뜁니다.")
        return

    if not os.path.exists(OUTPUT_DIR):
        os.makedirs(OUTPUT_DIR)

    all_data = {}
    print(f"[{datetime.datetime.now()}] 구글 스프레드시트 데이터 수집을 시작합니다...")

    for sheet_name in SHEETS:
        data = fetch_sheet_data(SHEET_ID, sheet_name)
        all_data[sheet_name] = data
        print(f"[{datetime.datetime.now()}] '{sheet_name}' 탭에서 {len(data)}건의 데이터를 가져왔습니다.")

    # JSON 형식으로 저장
    with open(OUTPUT_FILE, 'w', encoding='utf-8') as f:
        json.dump(all_data, f, ensure_ascii=False, indent=4)
    
    print(f"[{datetime.datetime.now()}] 데이터 수집 완료. 저장 경로: {OUTPUT_FILE}")

if __name__ == "__main__":
    main()
