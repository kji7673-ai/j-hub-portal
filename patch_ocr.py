import json

with open("temp_manifest2_fixed.json", "r", encoding="utf-8") as f:
    data = json.load(f)

for item in data:
    if item.get("week") == "2026_08_W32" and "디자인" in item.get("original_name", "") and "수택동" in item.get("ocr_text", ""):
        text = item["ocr_text"]

        # 1 수택동
        text = text.replace("> 03/13(금) 「구리시", "고려사항:\n> 03/13(금) 「구리시")
        text = text.replace("> 정비계획 변경안 관련", "향후 진행방향:\n> 정비계획 변경안 관련")

        # 2 마천
        text = text.replace("> 학교 일조 검토", "고려사항:\n> 학교 일조 검토")
        text = text.replace("> 8월중 촉진계획", "향후 진행방향:\n> 8월중 촉진계획")

        # 3 하계
        text = text.replace("> 복합정비구역 준주거", "고려사항:\n> 복합정비구역 준주거")
        text = text.replace("> 1차 전문가 자문회의 의견", "향후 진행방향:\n> 1차 전문가 자문회의 의견")

        # 4 분당 (no 고려사항)
        text = text.replace("> 07/31(금) 유관부서", "향후 진행방향:\n> 07/31(금) 유관부서")

        # 5 당산
        text = text.replace("> 정비계획도서 확인 필요", "고려사항:\n> 정비계획도서 확인 필요")
        text = text.replace("> 12월 시공사 선정용", "향후 진행방향:\n> 12월 시공사 선정용")

        # 검토 1 창신
        text = text.replace("> 문화유산 (한양도성", "고려사항:\n> 문화유산 (한양도성")
        text = text.replace("> 12월 통합심의 접수", "향후 진행방향:\n> 12월 통합심의 접수")

        # 검토 2 대전
        text = text.replace("> 26.07.15 선도지구", "고려사항:\n> 26.07.15 선도지구")
        text = text.replace("> 특별정비구역지정 업무", "향후 진행방향:\n> 특별정비구역지정 업무")

        # 검토 3 삼성
        text = text.replace("> SH 공모방식", "고려사항:\n> SH 공모방식")
        text = text.replace("> 건축업무 지원\n모아타운\n\n4", "향후 진행방향:\n> 건축업무 지원\n모아타운\n\n4")

        # 검토 4 성내
        text = text.replace("> 주민제안방식 추진", "고려사항:\n> 주민제안방식 추진")
        text = text.replace("> 건축업무 지원\n모아타운\n\n5", "향후 진행방향:\n> 건축업무 지원\n모아타운\n\n5")

        # 검토 5 고려
        text = text.replace("> 도심복합개발사업(주거", "고려사항:\n> 도심복합개발사업(주거")
        text = text.replace("> 건축업무 지원\n도심복합", "향후 진행방향:\n> 건축업무 지원\n도심복합")

        # 검토 6 양재
        text = text.replace("> 기존 구역계로 진행", "고려사항:\n> 기존 구역계로 진행")
        text = text.replace("> 소규모 주택 정비 관리지역 주민제안 서류 보완중", "향후 진행방향:\n> 소규모 주택 정비 관리지역 주민제안 서류 보완중")

        # 검토 7 인천
        text = text.replace("> 기존 조합원 3755세대", "고려사항:\n> 기존 조합원 3755세대")
        text = text.replace("> 건축업무지원\n재개발사업", "향후 진행방향:\n> 건축업무지원\n재개발사업")

        item["ocr_text"] = text
        print("Updated OCR text for 디자인본부(1소)!")

with open("temp_manifest2_patched.json", "w", encoding="utf-8") as f:
    json.dump(data, f, ensure_ascii=False, indent=4)
