import datetime
import math

def get_week_of_month_old(dt):
    first_day = dt.replace(day=1)
    dom = dt.day
    adjusted_dom = dom + first_day.weekday()
    return int(math.ceil(adjusted_dom/7.0))

def get_week_of_month_new(dt):
    # 한국 기술표준원(ISO 8601) 기준: 그 달의 첫 번째 목요일이 포함된 주가 1주차
    # 1. 주어진 날짜의 목요일 날짜를 구함
    thursday = dt + datetime.timedelta(days=(3 - dt.weekday()))

    # 2. 그 목요일이 속한 달이 기준 월이 됨
    month = thursday.month

    # 3. 그 달의 1일의 목요일을 구함
    first_day_of_month = thursday.replace(day=1)
    first_thursday = first_day_of_month + datetime.timedelta(days=(3 - first_day_of_month.weekday()))
    if first_day_of_month.weekday() > 3: # 1일이 금,토,일이면 다음주 목요일이 첫 목요일
        first_thursday += datetime.timedelta(days=7)

    # 4. 주차 차이 계산
    week_num = ((thursday - first_thursday).days // 7) + 1
    return month, week_num

dts = [datetime.datetime(2026, 7, 30), datetime.datetime(2026, 7, 31), datetime.datetime(2026, 8, 3), datetime.datetime(2026, 8, 7)]
for d in dts:
    old_m = d.month
    old_w = get_week_of_month_old(d)
    new_m, new_w = get_week_of_month_new(d)
    print(f"{d.strftime('%Y-%m-%d')}: Old = {old_m}월 {old_w}주차, New = {new_m}월 {new_w}주차")
