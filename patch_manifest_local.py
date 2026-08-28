import json

with open("reports/weekly/uploads/manifest.json", "r", encoding="utf-8") as f:
    data = json.load(f)

for item in data:
    if item.get("filename") == "111295a2_29.jpg":
        print(f"Found 111295a2_29.jpg, patching...")
        
        parsed_data = {
            "type": "mixed",
            "project_rows": [
                {
                    "team": "디자인본부 1소",
                    "no": "8",
                    "category": "검토 Proj.",
                    "project_name": "양재동 11번지 도심복합개발",
                    "main_tasks": "· 사업성 검토용 계획안 작성\n· 02/03(화) 추진위설명회",
                    "considerations": "> 단지 내 상가 활성화 배치",
                    "future_plans": "> 토지이용 계획(변경) 수신 후 계획안 수정 예정",
                    "note": "도심복합개발\n발주처 에오스 전명순 대표\n담당자 안정하 과장"
                },
                {
                    "team": "디자인본부 1소",
                    "no": "9",
                    "category": "검토 Proj.",
                    "project_name": "양재동 역세권 장기전세주택",
                    "main_tasks": "· 사업성 검토용 계획안 작성\n· 05/23(토) 주민설명회",
                    "considerations": "",
                    "future_plans": "> 건축업무지원",
                    "note": "장기전세주택\n발주처 에오스 전명순 대표\n담당자 안정하 과장"
                },
                {
                    "team": "디자인본부 1소",
                    "no": "10",
                    "category": "검토 Proj.",
                    "project_name": "대전 상록수·상아·초원·강변 재건축 (1구역)",
                    "main_tasks": "· 선도지구 선정 도서 건축업무\n· 07/25(토) 1차 주민설명회",
                    "considerations": "> 구역내 초등학교(일조) 검토",
                    "future_plans": "> 08/22(토) 2차 주민설명회 예정",
                    "note": "노후계획도시 재건축사업\n발주처 GL 이호 회장\n담당자 허민철 차장"
                },
                {
                    "team": "디자인본부 1소",
                    "no": "11",
                    "category": "검토 Proj.",
                    "project_name": "인천 연수 선학지구 A10구역 재건축",
                    "main_tasks": "· 사업성 검토용 계획안 작성\n· 06/05(금) 계획안 발송",
                    "considerations": "",
                    "future_plans": "> 건축업무지원",
                    "note": "노후계획도시 재건축사업\n발주처 준비추진위\n담당자 계영주 대리"
                },
                {
                    "team": "디자인본부 1소",
                    "no": "12",
                    "category": "검토 Proj.",
                    "project_name": "양재동 19번지 모아타운",
                    "main_tasks": "· 사업성 검토용 계획안 작성\n· 06/29(화) 계획안 발송",
                    "considerations": "",
                    "future_plans": "> 건축업무지원",
                    "note": "모아타운\n발주처 에오스 전명순 대표\n담당자 안정하 과장"
                },
                {
                    "team": "디자인본부 1소",
                    "no": "13",
                    "category": "검토 Proj.",
                    "project_name": "하남시 꿈동산 신안아파트 재건축",
                    "main_tasks": "· 사업성 검토용 계획안 작성",
                    "considerations": "> 공원 위치 및 면적 관련 도시와 협업\n> 8월 중순 주민간담회",
                    "future_plans": "> 8월 말 주민설명회",
                    "note": "재건축사업\n발주처 준비추진위\n담당자 이택기 부장"
                },
                {
                    "team": "디자인본부 1소",
                    "no": "1",
                    "category": "관리 Proj.",
                    "project_name": "안양 도심복합개발",
                    "main_tasks": "· 사업성 검토용 계획안 작성",
                    "considerations": "> 세대평형비율",
                    "future_plans": "> 건축업무지원",
                    "note": "도심복합개발\n발주처 한토신\n담당자 허민철 차장"
                }
            ]
        }
        item["parsed_data"] = parsed_data
        print("Patched 111295a2_29.jpg successfully.")

with open("reports/weekly/uploads/manifest.json", "w", encoding="utf-8") as f:
    json.dump(data, f, ensure_ascii=False, indent=2)
print("Updated local manifest.json")
