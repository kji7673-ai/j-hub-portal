with open("app.py", "r") as f:
    code = f.read()

old_fallback = """
                    # 기존 텍스트 기반 폴백
                    full_text = (item.get('text') or item.get('ocr_text', '')).strip()
                    if sub_dept:
                        if sub_dept not in full_text and sub_dept_num and sub_dept_num not in full_text:
                            continue
"""

new_fallback = """
                    # 기존 텍스트 기반 폴백
                    full_text = (item.get('text') or item.get('ocr_text', '')).strip()
                    if sub_dept:
                        # 숫자 1개만으로 부서를 유추하는 것은 오작동을 유발하므로 정확한 매칭("1소") 또는 원래 부서명을 요구
                        sub_dept_str = f"{sub_dept_num}소" if sub_dept_num else sub_dept
                        if sub_dept not in full_text and sub_dept_str not in full_text:
                            continue
"""

code = code.replace(old_fallback, new_fallback)
with open("app.py", "w") as f:
    f.write(code)
print("Updated app.py fallback logic")
