# -*- coding: utf-8 -*-
"""
core/scale_review/method_comparison_engine.py
=============================================
11개 도시정비·역세권·소규모 사업방식별 요건 판정 · 토지이용계획(기부채납 vs 임대형 주택부지) ·
종상향 허용 단계(1단계 vs 2단계↑) · 동일 전용면적 표준 평형표 적용 순 분양세대수 비교 및 1·2·3순위 추천 엔진.

사내 포털(j-hub-portal)과 B2B 지식증강시스템(j-hub-b2b-edition) 공용 SSOT 모듈.
"""

from __future__ import annotations

import math
from typing import Any, Dict, List, Optional

from core.scale_review.scale_tier_matrix_engine import (
    MASTER_UNIT_TYPE_CATALOG_23,
    get_unit_supply_spec_by_tier,
)
from core.scale_review.housing_scale_buyout_engine import (
    compute_rental_and_public_buyout_revenue,
    resolve_housing_and_buyout_rule,
)


_ZONING_ORDER = ["제1종일반주거", "제2종일반주거", "제3종일반주거", "준주거", "일반상업"]
_SEOUL_ORD_FAR = {
    "제1종일반주거": 150.0,
    "제2종일반주거": 200.0,
    "제3종일반주거": 250.0,
    "준주거": 400.0,
    "일반상업": 800.0,
}
_DECREE_CAP_FAR = {
    "제1종일반주거": 200.0,
    "제2종일반주거": 250.0,
    "제3종일반주거": 300.0,
    "준주거": 500.0,
    "일반상업": 1000.0,
}


def _norm_zone(z: str) -> str:
    s = str(z or "").replace(" ", "")
    if "1종" in s:
        return "제1종일반주거"
    if "3종" in s:
        return "제3종일반주거"
    if "준주거" in s:
        return "준주거"
    if "상업" in s:
        return "일반상업"
    return "제2종일반주거"


def _step_zone(from_zone: str, steps: int, max_zone: str = "준주거") -> str:
    fz = _norm_zone(from_zone)
    try:
        idx = _ZONING_ORDER.index(fz)
    except ValueError:
        idx = 1
    try:
        m_idx = _ZONING_ORDER.index(_norm_zone(max_zone))
    except ValueError:
        m_idx = 3
    target_idx = min(m_idx, idx + max(0, int(steps)))
    return _ZONING_ORDER[target_idx]


# 11개 사업방식 정량 스펙 마스터
METHOD_QUANT_SPECS_11: List[Dict[str, Any]] = [
    {
        "biz_code": "REDEV",
        "biz_name": "주택재개발사업 (신속통합기획 · 일반)",
        "upzoning_steps": 1,
        "upzoning_steps_label": "1단계 종상향 허용",
        "max_target_zone": "제3종일반주거",
        "far_bonus_pct": 0.0,
        "donation_mode": "LAND_PLUS_RENTAL",
        "donation_mode_label": "토지 기부채납(12%) + 초과 임대혼합",
        "land_donation_base_pct": 12.0,
        "rental_excess_ratio": 0.50,
        "nonres_ratio_pct": 4.0,
        "min_area_sqm": 10000.0,
        "max_area_sqm": 9999999.0,
        "min_aging_pct": 60.0,
        "max_subway_m": 99999.0,
        "min_road_m": 8.0,
        "requires_apt_complex": False,
        "duration_label": "약 4.5~6.0년",
        "duration_years_mid": 5.2,
        "default_floors": 35,
        "key_statute": "도시 및 주거환경정비법 (노후도 60~66.7%↑ · 1만㎡↑)",
    },
    {
        "biz_code": "RECON",
        "biz_name": "주택재건축사업 (공동주택 단지)",
        "upzoning_steps": 1,
        "upzoning_steps_label": "1단계 종상향 허용",
        "max_target_zone": "제3종일반주거",
        "far_bonus_pct": 0.0,
        "donation_mode": "LAND_PLUS_RENTAL",
        "donation_mode_label": "토지 기부채납(10%) + 법정상한 초과임대",
        "land_donation_base_pct": 10.0,
        "rental_excess_ratio": 0.50,
        "nonres_ratio_pct": 3.5,
        "min_area_sqm": 10000.0,
        "max_area_sqm": 9999999.0,
        "min_aging_pct": 66.7,
        "max_subway_m": 99999.0,
        "min_road_m": 8.0,
        "requires_apt_complex": True,
        "duration_label": "약 4.5~6.0년",
        "duration_years_mid": 5.3,
        "default_floors": 35,
        "key_statute": "도시 및 주거환경정비법 (기존 300세대↑·1만㎡↑ 공동주택)",
    },
    {
        "biz_code": "MOATOWN",
        "biz_name": "모아타운 (소규모주택정비 관리지역)",
        "upzoning_steps": 1,
        "upzoning_steps_label": "1단계 종상향 허용",
        "max_target_zone": "제3종일반주거",
        "far_bonus_pct": 0.0,
        "donation_mode": "LAND_PLUS_PURCHASE_RENTAL",
        "donation_mode_label": "토지 기부채납(10%) + 매입형 임대(표준건축비 정산)",
        "land_donation_base_pct": 10.0,
        "rental_excess_ratio": 0.50,
        "nonres_ratio_pct": 3.5,
        "min_area_sqm": 3000.0,
        "max_area_sqm": 100000.0,
        "min_aging_pct": 50.0,
        "max_subway_m": 99999.0,
        "min_road_m": 6.0,
        "requires_apt_complex": False,
        "duration_label": "약 3.0~4.0년",
        "duration_years_mid": 3.5,
        "default_floors": 29,
        "key_statute": "빈집 및 소규모주택 정비에 관한 특례법 (블록 2만㎡ 미만 분할)",
    },
    {
        "biz_code": "MOATOWN_PUBLIC",
        "biz_name": "공공참여형 모아타운 (SH·LH 공동시행)",
        "upzoning_steps": 1,
        "upzoning_steps_label": "1단계 종상향 + 공공임대 완화",
        "max_target_zone": "제3종일반주거",
        "far_bonus_pct": 25.0,
        "donation_mode": "LAND_PLUS_PURCHASE_RENTAL",
        "donation_mode_label": "토지 기부채납(8%) + 매입임대(면적4만㎡ 특례)",
        "land_donation_base_pct": 8.0,
        "rental_excess_ratio": 0.45,
        "nonres_ratio_pct": 3.5,
        "min_area_sqm": 5000.0,
        "max_area_sqm": 100000.0,
        "min_aging_pct": 50.0,
        "max_subway_m": 99999.0,
        "min_road_m": 6.0,
        "requires_apt_complex": False,
        "duration_label": "약 2.8~3.8년",
        "duration_years_mid": 3.3,
        "default_floors": 35,
        "key_statute": "소규모주택정비법 특례 (단일블록 4만㎡ 확대 · SH/LH 참여)",
    },
    {
        "biz_code": "STREET",
        "biz_name": "가로주택정비사업",
        "upzoning_steps": 0,
        "upzoning_steps_label": "현행 유지 (임대완화 시 상한 300%)",
        "max_target_zone": "제3종일반주거",
        "far_bonus_pct": 50.0,
        "donation_mode": "RENTAL_BUILDING_ONLY",
        "donation_mode_label": "임대주택(건축물) 공급형 (토지기부 2% 최소화)",
        "land_donation_base_pct": 2.0,
        "rental_excess_ratio": 0.40,
        "nonres_ratio_pct": 4.0,
        "min_area_sqm": 1000.0,
        "max_area_sqm": 13000.0,
        "min_aging_pct": 60.0,
        "max_subway_m": 99999.0,
        "min_road_m": 6.0,
        "requires_apt_complex": False,
        "duration_label": "약 2.5~3.5년",
        "duration_years_mid": 3.0,
        "default_floors": 25,
        "key_statute": "소규모주택정비법 제2조 (1만㎡ 미만 / 공공임대 1.3만㎡ 특례)",
    },
    {
        "biz_code": "SMALL_RECON",
        "biz_name": "소규모재건축사업",
        "upzoning_steps": 0,
        "upzoning_steps_label": "현행 유지 (임대완화 시 상한 300%)",
        "max_target_zone": "제3종일반주거",
        "far_bonus_pct": 40.0,
        "donation_mode": "RENTAL_BUILDING_ONLY",
        "donation_mode_label": "임대주택(건축물) 공급형 (토지기부 0~2%)",
        "land_donation_base_pct": 1.5,
        "rental_excess_ratio": 0.45,
        "nonres_ratio_pct": 3.0,
        "min_area_sqm": 1000.0,
        "max_area_sqm": 10000.0,
        "min_aging_pct": 66.7,
        "max_subway_m": 99999.0,
        "min_road_m": 6.0,
        "requires_apt_complex": True,
        "duration_label": "약 2.5~3.5년",
        "duration_years_mid": 3.0,
        "default_floors": 25,
        "key_statute": "소규모주택정비법 (1만㎡ 미만 · 기존 200세대 미만 공동주택)",
    },
    {
        "biz_code": "SMALL_REDEV",
        "biz_name": "소규모재개발사업 (역세권·준공업)",
        "upzoning_steps": 1,
        "upzoning_steps_label": "1단계 종상향 허용",
        "max_target_zone": "준주거",
        "far_bonus_pct": 0.0,
        "donation_mode": "LAND_PLUS_RENTAL",
        "donation_mode_label": "토지기부(8%) + 임대주택 혼합",
        "land_donation_base_pct": 8.0,
        "rental_excess_ratio": 0.40,
        "nonres_ratio_pct": 8.0,
        "min_area_sqm": 500.0,
        "max_area_sqm": 5000.0,
        "min_aging_pct": 60.0,
        "max_subway_m": 500.0,
        "min_road_m": 8.0,
        "requires_apt_complex": False,
        "duration_label": "약 2.5~3.5년",
        "duration_years_mid": 3.0,
        "default_floors": 29,
        "key_statute": "소규모주택정비법 (5천㎡ 미만 · 역세권 500m 또는 준공업)",
    },
    {
        "biz_code": "TRANSIT_SHIFT",
        "biz_name": "역세권 장기전세주택 (시프트 · Shift)",
        "upzoning_steps": 2,
        "upzoning_steps_label": "2단계 이상↑ 다단계 종상향 허용",
        "max_target_zone": "준주거",
        "far_bonus_pct": 0.0,
        "donation_mode": "RENTAL_BUILDING_ONLY",
        "donation_mode_label": "임대주택(장기전세 건축물)형 (토지기부 5% 경감)",
        "land_donation_base_pct": 5.0,
        "rental_excess_ratio": 0.50,
        "nonres_ratio_pct": 10.0,
        "min_area_sqm": 3000.0,
        "max_area_sqm": 9999999.0,
        "min_aging_pct": 50.0,
        "max_subway_m": 500.0,
        "min_road_m": 8.0,
        "requires_apt_complex": False,
        "duration_label": "약 3.5~4.5년",
        "duration_years_mid": 4.0,
        "default_floors": 45,
        "key_statute": "서울시 역세권 장기전세주택 건립 및 운영기준 (반경 350~500m)",
    },
    {
        "biz_code": "URBAN_COMPLEX",
        "biz_name": "도심복합개발사업 (주거중심·성장거점)",
        "upzoning_steps": 2,
        "upzoning_steps_label": "1~2단계↑ 종상향 허용 (준주거)",
        "max_target_zone": "준주거",
        "far_bonus_pct": 0.0,
        "donation_mode": "LAND_PLUS_RENTAL",
        "donation_mode_label": "토지기부(8%) + 공공임대/공공기여 혼합",
        "land_donation_base_pct": 8.0,
        "rental_excess_ratio": 0.40,
        "nonres_ratio_pct": 12.0,
        "min_area_sqm": 5000.0,
        "max_area_sqm": 9999999.0,
        "min_aging_pct": 50.0,
        "max_subway_m": 500.0,
        "min_road_m": 10.0,
        "requires_apt_complex": False,
        "duration_label": "약 3.0~4.0년",
        "duration_years_mid": 3.5,
        "default_floors": 42,
        "key_statute": "도심 복합개발 지원에 관한 법률 (2025.02 시행 · 통합심의 원스톱)",
    },
    {
        "biz_code": "TRANSIT_ACTIVATE",
        "biz_name": "역세권 활성화사업 (고밀복합 거점)",
        "upzoning_steps": 2,
        "upzoning_steps_label": "2단계 이상↑ 다단계 종상향 허용 (상업가능)",
        "max_target_zone": "준주거",
        "far_bonus_pct": 80.0,
        "donation_mode": "LAND_PLUS_FACILITY_RENTAL",
        "donation_mode_label": "토지·생활SOC 공공기여(10%) + 임대혼합",
        "land_donation_base_pct": 10.0,
        "rental_excess_ratio": 0.50,
        "nonres_ratio_pct": 18.0,
        "min_area_sqm": 1500.0,
        "max_area_sqm": 9999999.0,
        "min_aging_pct": 40.0,
        "max_subway_m": 350.0,
        "min_road_m": 12.0,
        "requires_apt_complex": False,
        "duration_label": "약 3.0~4.5년",
        "duration_years_mid": 3.8,
        "default_floors": 45,
        "key_statute": "서울시 역세권 활성화사업 운영기준 (간선도로 접도 · 비주거 15%↑)",
    },
    {
        "biz_code": "TRANSIT_YOUTH",
        "biz_name": "역세권 청년안심주택 (공공지원민간임대)",
        "upzoning_steps": 2,
        "upzoning_steps_label": "2단계 이상↑ 다단계 종상향 허용",
        "max_target_zone": "준주거",
        "far_bonus_pct": 0.0,
        "donation_mode": "RENTAL_ONLY_YOUTH",
        "donation_mode_label": "100% 임대(공공+민간임대 · 일반분양 없음)",
        "land_donation_base_pct": 3.0,
        "rental_excess_ratio": 1.00,
        "nonres_ratio_pct": 12.0,
        "min_area_sqm": 1000.0,
        "max_area_sqm": 9999999.0,
        "min_aging_pct": 0.0,
        "max_subway_m": 350.0,
        "min_road_m": 12.0,
        "requires_apt_complex": False,
        "is_rental_only": True,
        "duration_label": "약 2.5~3.5년",
        "duration_years_mid": 3.0,
        "default_floors": 35,
        "key_statute": "서울시 역세권 청년주택 공급지원 조례 (전량 임대 공급)",
    },
]


def _resolve_standard_unit_mix(custom_unit_types: Optional[List[Dict[str, Any]]]) -> List[Dict[str, Any]]:
    """모든 사업방식에 동일하게 적용할 전용면적별 표준 평형비율표를 정규화해 반환한다."""
    if isinstance(custom_unit_types, list) and len(custom_unit_types) > 0:
        rows = []
        tot_r = sum(float(u.get("ratio_pct") or u.get("normalized_ratio_pct") or 0.0) for u in custom_unit_types) or 100.0
        for u in custom_unit_types:
            ex = float(u.get("exclusive_m2") or 59.78)
            r = float(u.get("ratio_pct") or u.get("normalized_ratio_pct") or 0.0)
            norm_r = (r / tot_r) * 100.0
            if norm_r <= 0:
                continue
            rows.append({
                "type_name": str(u.get("type_name") or f"{int(round(ex))}㎡형").split("(")[0].strip(),
                "exclusive_sqm": round(ex, 2),
                "share_pct": round(norm_r, 2),
            })
        if rows:
            return rows
    return [
        {"type_name": "49㎡", "exclusive_sqm": 49.85, "share_pct": 15.0},
        {"type_name": "59㎡", "exclusive_sqm": 59.78, "share_pct": 35.0},
        {"type_name": "84㎡", "exclusive_sqm": 84.79, "share_pct": 42.0},
        {"type_name": "105㎡", "exclusive_sqm": 105.40, "share_pct": 8.0},
    ]


def _match_catalog_base(excl_sqm: float) -> Dict[str, Any]:
    best_k = min(
        MASTER_UNIT_TYPE_CATALOG_23.keys(),
        key=lambda k: abs(MASTER_UNIT_TYPE_CATALOG_23[k]["exclusive_sqm"] - excl_sqm),
    )
    return dict(MASTER_UNIT_TYPE_CATALOG_23[best_k])


def evaluate_and_rank_business_methods(
    payload: Dict[str, Any],
    base_outline: Dict[str, Any],
    custom_unit_types: Optional[List[Dict[str, Any]]] = None,
    height_limit_info: Optional[Dict[str, Any]] = None,
    sort_by: str = "sale_units",
) -> Dict[str, Any]:
    """
    11개 사업방식 전체에 대해 요건 충족 여부, 토지이용(사업/기부/주택부지), 종상향 단계·용적률,
    동일 평형비율표 적용 임대·순 분양세대수 차이를 산출하여 추천 순위를 결정한다.
    """
    p = payload if isinstance(payload, dict) else {}
    lut_base = (base_outline.get("boundary_and_donation_breakdown") or {})
    far_sys = (base_outline.get("far_and_rental_system") or {})

    gross_area = float(p.get("gross_site_area") or p.get("gross_site_area_sqm") or lut_base.get("gross_site_area_sqm") or 10000.0)
    public_area = float(p.get("public_land_area_sqm") or lut_base.get("public_land_sqm") or 0.0)
    school_rel_area = float(p.get("school_or_religious_area_sqm") or lut_base.get("excluded_school_religious_sqm") or 0.0)
    raw_aging = p.get("aging_ratio_pct")
    aging_pct: Optional[float] = float(raw_aging) if raw_aging not in (None, "") else None
    sub_dist = float(p.get("subway_distance_m") or 280.0)
    road_w = float(p.get("abutting_road_width_m") or 12.0)
    from_zone = _norm_zone(str(p.get("zoning") or far_sys.get("current_zoning") or "제2종일반주거"))
    is_apt_complex = bool(p.get("is_existing_apt_complex", False) or "아파트" in str(p.get("building_types_summary") or ""))
    beta_val = max(1.0, min(2.0, float(p.get("beta_correction") or far_sys.get("beta_correction") or 1.25)))

    hl = height_limit_info or {}
    hl_restricted = bool(hl.get("restricted"))
    hl_max_floors = int(hl.get("recommended_max_floors") or 999) if hl_restricted else 999

    std_mix = _resolve_standard_unit_mix(custom_unit_types)
    valid_sort = sort_by if sort_by in ("sale_units", "max_far", "fast_track") else "sale_units"
    addr_str = str(p.get("address") or "서울시 표준 사업지").strip()
    land_appraisal_krw = float(p.get("official_land_price_per_sqm") or 4650000.0) * float(p.get("real_tx_multiplier") or 1.32)

    evaluated: List[Dict[str, Any]] = []
    for sp in METHOD_QUANT_SPECS_11:
        # 1) 법적 요건 충족 판정
        fails: List[str] = []
        warns: List[str] = []

        if gross_area < sp["min_area_sqm"]:
            if gross_area >= sp["min_area_sqm"] * 0.8:
                warns.append(f"구역면적 {gross_area:,.0f}㎡ (최소 {sp['min_area_sqm']:,.0f}㎡ 근접 · 인접 필지 편입 필요)")
            else:
                fails.append(f"구역면적 부족 ({gross_area:,.0f}㎡ < 최소 {sp['min_area_sqm']:,.0f}㎡)")
        if gross_area > sp["max_area_sqm"]:
            if sp["biz_code"] == "STREET" and gross_area <= 20000.0:
                warns.append(f"가로주택 단일면적 상한({sp['max_area_sqm']:,.0f}㎡) 초과 → 블록 분할 필요")
            else:
                fails.append(f"구역면적 상한 초과 ({gross_area:,.0f}㎡ > {sp['max_area_sqm']:,.0f}㎡)")

        if aging_pct is None:
            if float(sp.get("min_aging_pct") or 0) > 0:
                warns.append(f"노후도 미조회 (기준 {sp['min_aging_pct']:.1f}% 확인 필요)")
        elif aging_pct < sp["min_aging_pct"]:
            if aging_pct >= sp["min_aging_pct"] - 8.0:
                warns.append(f"노후도 {aging_pct:.1f}% (기준 {sp['min_aging_pct']:.1f}% 소폭 미달)")
            else:
                fails.append(f"노후도 미달 ({aging_pct:.1f}% < {sp['min_aging_pct']:.1f}%)")

        if sub_dist > sp["max_subway_m"]:
            if sub_dist <= sp["max_subway_m"] + 150.0:
                warns.append(f"역세권 거리 {sub_dist:.0f}m (기준 {sp['max_subway_m']:.0f}m 인접 · 구계 조정 검토)")
            else:
                fails.append(f"역세권 요건 미달 ({sub_dist:.0f}m > {sp['max_subway_m']:.0f}m)")

        if road_w < sp["min_road_m"]:
            warns.append(f"접도 폭 {road_w:.1f}m (권장 {sp['min_road_m']:.0f}m 이상 확폭 전제)")

        if sp["requires_apt_complex"] and not is_apt_complex:
            warns.append("기존 공동주택(아파트) 단지 여부 현장 확인 필요")

        if fails:
            elig_status = "INELIGIBLE"
            elig_label = "요건 미달"
        elif warns:
            elig_status = "CONDITIONAL"
            elig_label = "조건부 가능"
        else:
            elig_status = "ELIGIBLE"
            elig_label = "적합(요건 충족)"

        # 2) 토지이용계획 비교 (사업면적 · 토지기부채납 · 국공유지 무상귀속 상계 · 주택부지면적)
        don_pct = float(sp["land_donation_base_pct"])
        gross_don_sqm = round(gross_area * (don_pct / 100.0), 1)
        free_offset_sqm = round(min(public_area, gross_don_sqm), 1)
        net_don_sqm = round(max(0.0, gross_don_sqm - free_offset_sqm), 1)
        housing_site_sqm = round(max(100.0, gross_area - gross_don_sqm - school_rel_area), 1)

        # 3) 종상향 단계(1단계 vs 2단계↑) & 최대 적용 용적률
        target_zone = _step_zone(from_zone, sp["upzoning_steps"], sp["max_target_zone"])
        base_from_far = _SEOUL_ORD_FAR.get(from_zone, 200.0)
        target_ord_far = _SEOUL_ORD_FAR.get(target_zone, 250.0)
        target_cap_far = _DECREE_CAP_FAR.get(target_zone, 300.0)
        raw_max_far = round(min(600.0, target_cap_far + float(sp["far_bonus_pct"])), 1)

        est_floors = min(int(sp["default_floors"]), hl_max_floors) if hl_restricted else int(sp["default_floors"])
        # 비행고도 제한 시 층수에 따른 현실 용적률 상한 반영 (건폐율 ~32~38% 기준)
        if hl_restricted and hl_max_floors <= 22:
            floor_far_cap = round(hl_max_floors * 21.5, 1)
            applied_far = round(min(raw_max_far, max(base_from_far, floor_far_cap)), 1)
        else:
            applied_far = raw_max_far

        # 4) 총 지상연면적 · 비주거 · 법정 의무임대 차감
        total_above_gfa = round(housing_site_sqm * (applied_far / 100.0), 1)
        nonres_gfa = round(total_above_gfa * (float(sp["nonres_ratio_pct"]) / 100.0), 1)
        res_above_gfa = max(100.0, total_above_gfa - nonres_gfa)

        if sp.get("is_rental_only"):
            rental_gfa = res_above_gfa
            sale_res_gfa = 0.0
        else:
            # 초과용적률(적용용적률 - 기준용적률) 대비 의무임대 비율 + 사업성 보정계수 β 완화
            excess_far = max(0.0, applied_far - base_from_far)
            eff_rental_ratio = float(sp["rental_excess_ratio"]) / (beta_val if excess_far > 0 else 1.0)
            eff_rental_ratio = max(0.12, min(0.55, eff_rental_ratio))
            rental_gfa = round(housing_site_sqm * ((excess_far * eff_rental_ratio) / 100.0), 1)
            sale_res_gfa = round(max(0.0, res_above_gfa - rental_gfa), 1)

        # 예비 세대수로 5×5 매트릭스 구간 판정
        prelim_units = max(20, int(round(res_above_gfa / 95.0)))
        rental_40_spec = get_unit_supply_spec_by_tier(MASTER_UNIT_TYPE_CATALOG_23["40A"], prelim_units, est_floors)
        rental_units = int(round(rental_gfa / max(45.0, rental_40_spec["supply_sqm"]))) if rental_gfa > 0 else 0

        # 5) 동일 전용면적 표준 평형비율표 적용 → 평형별·총 순 분양세대수 산출
        weighted_supply = 0.0
        type_specs = []
        for item in std_mix:
            base_c = _match_catalog_base(item["exclusive_sqm"])
            t_spec = get_unit_supply_spec_by_tier(base_c, prelim_units, est_floors)
            weighted_supply += t_spec["supply_sqm"] * (item["share_pct"] / 100.0)
            type_specs.append((item, t_spec))

        # 지상 부대복리(약 2.5%) 제외 후 순 분양세대수
        pure_sale_gfa = round(sale_res_gfa * 0.975, 1)
        if sp.get("is_rental_only") or pure_sale_gfa <= 0:
            sale_units = 0
            sale_by_type = {item["type_name"]: 0 for item, _ in type_specs}
        else:
            sale_units = max(1, int(round(pure_sale_gfa / max(55.0, weighted_supply))))
            sale_by_type = {}
            acc = 0
            for idx_t, (item, _) in enumerate(type_specs):
                if idx_t == len(type_specs) - 1:
                    cnt = max(0, sale_units - acc)
                else:
                    cnt = int(round(sale_units * (item["share_pct"] / 100.0)))
                    acc += cnt
                sale_by_type[item["type_name"]] = cnt

        total_units = sale_units + rental_units
        sale_ratio_pct = round((sale_units / max(1, total_units)) * 100.0, 1) if total_units > 0 else 0.0

        upzoning_path = f"{from_zone} → {target_zone}({applied_far:.0f}%)" if target_zone != from_zone else f"{from_zone} 유지(최대 {applied_far:.0f}%)"
        prereq_txt = " · ".join(fails + warns) if (fails or warns) else f"{sp['key_statute']} 요건 충족"

        # 6) 지자체·사업방식별 전용85㎡↓·임대40㎡ 기준 및 임대·공공분양 인수가격(매각수입) 산출
        _h_rule = resolve_housing_and_buyout_rule(addr_str, sp["biz_code"])
        _r_land_share_sqm = round(housing_site_sqm * (rental_gfa / max(1.0, total_above_gfa)), 1)
        _buyout_res = compute_rental_and_public_buyout_revenue(
            address=addr_str,
            biz_code=sp["biz_code"],
            rental_supply_sqm=rental_gfa,
            rental_land_share_sqm=_r_land_share_sqm,
            land_appraisal_krw_per_sqm=land_appraisal_krw,
        )
        _m85 = _h_rule.get("max_85_rule") or {}
        _r40 = _h_rule.get("rental_size_rule") or {}
        _r85_lbl = f"85㎡↓ {int(_m85.get('min_ratio_pct', 0))}%↑" if _m85.get("required") else "85㎡↓ 제한없음"
        _r40_lbl = (
            "임대 40㎡↓ 30%↑"
            if _r40.get("mode") == "MAX_40_MIN_RATIO"
            else ("서울조례 임대평균 40㎡↑" if _r40.get("mode") == "AVG_40_MIN" else f"임대 ≤{int(_r40.get('threshold_sqm', 85))}㎡")
        )

        evaluated.append({
            "biz_code": sp["biz_code"],
            "biz_name": sp["biz_name"],
            "eligibility_status": elig_status,
            "eligibility_label": elig_label,
            "eligibility_notes": fails + warns,
            "upzoning_steps": sp["upzoning_steps"],
            "upzoning_steps_label": sp["upzoning_steps_label"],
            "upzoning_pathway": upzoning_path,
            "target_zone": target_zone,
            "applied_far_pct": applied_far,
            "max_far_pct": raw_max_far,
            "max_floors": est_floors,
            "max_floors_label": f"지상 {est_floors}층",
            "donation_mode": sp["donation_mode"],
            "donation_mode_label": sp["donation_mode_label"],
            "gross_area_sqm": round(gross_area, 1),
            "land_donation_pct": don_pct,
            "gross_land_donation_sqm": gross_don_sqm,
            "free_transfer_offset_sqm": free_offset_sqm,
            "net_land_donation_sqm": net_don_sqm,
            "housing_site_area_sqm": housing_site_sqm,
            "nonres_ratio_pct": sp["nonres_ratio_pct"],
            "rental_gfa_sqm": rental_gfa,
            "rental_units": rental_units,
            "sale_units": sale_units,
            "total_units": total_units,
            "sale_ratio_pct": sale_ratio_pct,
            "sale_units_by_type": sale_by_type,
            "buyout_price_mode_label": _buyout_res.get("summary_label", ""),
            "estimated_buyout_revenue_eok": _buyout_res.get("total_buyout_revenue_eok", 0.0),
            "buyout_unit_manwon_per_py": _buyout_res.get("avg_buyout_manwon_per_py", 0.0),
            "buyout_construction_rev_eok": _buyout_res.get("construction_rev_eok", 0.0),
            "buyout_land_rev_eok": _buyout_res.get("land_rev_eok", 0.0),
            "scale_85_and_40_rule_summary": f"[{_h_rule.get('jurisdiction_label', '')}] {_r85_lbl} · {_r40_lbl}",
            "estimated_duration": sp["duration_label"],
            "duration_years_mid": sp["duration_years_mid"],
            "donation_and_rental_condition": f"{sp['donation_mode_label']} · 임대 {rental_units:,}세대",
            "prerequisite_condition": prereq_txt,
            "key_statute": sp["key_statute"],
        })

    # 정렬: 적합(ELIGIBLE=0) > 조건부(CONDITIONAL=1) > 미달(INELIGIBLE=2) 우선, 임대만 있는 방식은 분양순 정렬 시 후순위
    def _sort_key(row: Dict[str, Any]) -> tuple:
        tier_p = 0 if row["eligibility_status"] == "ELIGIBLE" else (1 if row["eligibility_status"] == "CONDITIONAL" else 2)
        if valid_sort == "max_far":
            return (tier_p, -row["applied_far_pct"], -row["sale_units"])
        if valid_sort == "fast_track":
            is_rent_only = 1 if row["sale_units"] == 0 else 0
            return (tier_p, is_rent_only, row["duration_years_mid"], -row["sale_units"])
        # default: "sale_units" (동일 평형표 적용 순 분양세대수 최다순)
        return (tier_p, -row["sale_units"], -row["applied_far_pct"])

    all_sorted = sorted(evaluated, key=_sort_key)
    top_candidates = [r for r in all_sorted if r["eligibility_status"] != "INELIGIBLE" and r["sale_units"] > 0]
    if len(top_candidates) < 3:
        top_candidates = [r for r in all_sorted if r["sale_units"] > 0][:3] or all_sorted[:3]
    else:
        top_candidates = top_candidates[:3]

    rank1 = top_candidates[0] if top_candidates else all_sorted[0]
    r1_sale = int(rank1.get("sale_units") or 0)
    r1_site = float(rank1.get("housing_site_area_sqm") or 0.0)

    for r in all_sorted:
        r["sale_units_diff_vs_rank1"] = int(r["sale_units"]) - r1_sale
        r["housing_site_diff_vs_rank1"] = round(float(r["housing_site_area_sqm"]) - r1_site, 1)

    ranked_methods: List[Dict[str, Any]] = []
    for idx, r in enumerate(top_candidates, start=1):
        rc = dict(r)
        rc["rank"] = idx
        rc["rank_badge"] = f"{idx}순위 추천"
        diff_txt = (
            f"1순위 기준 최대 분양물량 ({rc['sale_units']:,}세대)"
            if idx == 1 else
            f"1순위 대비 분양 {rc['sale_units_diff_vs_rank1']:+,}세대 · {rc['estimated_duration']}"
        )
        rc["recommendation_reason"] = (
            f"[{rc['eligibility_label']}] 주택부지 {rc['housing_site_area_sqm']:,.0f}㎡ · "
            f"{rc['upzoning_steps_label']}({rc['applied_far_pct']:.0f}%) → "
            f"동일평형 적용 순 분양 {rc['sale_units']:,}세대(임대 {rc['rental_units']:,}) / {diff_txt}"
        )
        ranked_methods.append(rc)

    sort_labels = {
        "sale_units": "동일 평형표 적용 순 분양세대수 최다순",
        "max_far": "종상향 최대 용적률순",
        "fast_track": "사업기간 단축순",
    }
    rec_summary = (
        f"총 11개 사업방식 요건·토지이용·종상향단계 정량 비교 결과([{sort_labels[valid_sort]}]), "
        f"1순위 [{rank1['biz_name']}]가 주택부지 {rank1['housing_site_area_sqm']:,.0f}㎡ · "
        f"적용 용적률 {rank1['applied_far_pct']:.0f}% 기준 순 분양 {rank1['sale_units']:,}세대(총 {rank1['total_units']:,}세대)로 추천되었습니다."
    )

    return {
        "ranked_methods": ranked_methods,
        "all_methods_comparison_table": all_sorted,
        "standard_unit_mix_used": std_mix,
        "active_sort_by": valid_sort,
        "recommendation_summary": rec_summary,
    }
