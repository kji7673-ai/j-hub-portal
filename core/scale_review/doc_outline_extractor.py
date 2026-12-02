"""
[11485bac & 7a95807a 공통] 심의서·사업시행계획(안) PDF에서 건축개요 핵심 수치를 추출하는 모듈.

- 텍스트형 PDF(pypdf)에서 정규식 + 페이지 근거로 후보값을 뽑고, 못 찾은 항목은 missing 으로 돌려
  화면이 "토지이용현황 수치를 입력해 주세요"를 안내할 수 있게 한다.
- 이미지(스캔) PDF 는 텍스트가 없으므로 text_found=False 로 돌려 AI 비전/수동입력 경로로 안내한다.
- 추출값은 '후보'이며, 화면의 확인/수정 표에서 사용자가 확정한 값만 엔진에 반영한다.
"""
import io
import re
from typing import Any, Dict, List, Optional

NUM = r"([0-9]{1,3}(?:,[0-9]{3})+(?:\.[0-9]+)?|[0-9]+(?:\.[0-9]+)?)"

# (key, label, unit, [(regex, group_weight)...])
_FIELD_SPECS = [
    ("site_area_sqm", "대지면적(사업면적)", "㎡", [
        (r"대\s*지\s*면\s*적\s*[:：=/]?\s*" + NUM + r"\s*(?:㎡|m2|m²)?", 3),
        (r"사\s*업\s*(?:시\s*행\s*)?면\s*적\s*[:：=/]?\s*" + NUM + r"\s*(?:㎡|m2|m²)", 3),
        (r"구\s*역\s*면\s*적\s*[:：=/]?\s*" + NUM + r"\s*(?:㎡|m2|m²)", 2),
    ]),
    ("net_usable_area_sqm", "실사용면적(주택부지)", "㎡", [
        (r"실\s*사\s*용\s*면\s*적\s*[:：=]?\s*" + NUM, 4),
    ]),
    ("net_burden_area_sqm", "순부담(기부채납) 면적", "㎡", [
        (r"순\s*부\s*담\s*면\s*적\s*[:：=/]?\s*" + NUM, 3),
        (r"기\s*부\s*채\s*납\s*면\s*적\s*[:：=/]?\s*" + NUM, 3),
    ]),
    ("plan_far_pct", "계획 용적률(건축개요표)", "%", [
        (r"용\s*적\s*률\s*" + NUM + r"\s*%\s*\(\s*법\s*정\s*" + NUM + r"\s*%", 4),
    ]),
    ("upper_limit_far_pct", "상한(허용) 용적률", "%", [
        (r"상\s*한\s*용\s*적\s*률\s*[:：=]?[^=\n]{0,80}?=\s*" + NUM + r"\s*%", 3),
        (r"계\s*획\s*용\s*적\s*률\s*[:：=]?\s*" + NUM + r"\s*%", 3),
        (r"용\s*적\s*률\s*[:：=]?\s*" + NUM + r"\s*%", 1),
    ]),
    ("base_far_pct", "기준용적률", "%", [
        (r"기\s*준\s*용\s*적\s*률\s*[:：=]?[^=\n]{0,160}?=\s*" + NUM + r"\s*%", 3),
        (r"기\s*준\s*용\s*적\s*률\s*[:：=]?\s*" + NUM + r"\s*%", 2),
    ]),
    ("business_coefficient", "사업성 보정계수", "", [
        (r"사\s*업\s*성\s*보\s*정\s*계\s*수\s*[:：=]?\s*([0-9]\.[0-9]{1,3})", 3),
    ]),
    ("total_units", "총 세대수", "세대", [
        (r"세\s*대\s*수\s*" + NUM + r"\s*세\s*대\s*\(", 4),
        (r"총\s*세\s*대\s*수\s*[:：=]?\s*" + NUM + r"\s*세\s*대", 3),
        (r"(?:건립|계획)\s*세\s*대\s*수?\s*[:：=]?\s*" + NUM + r"\s*세\s*대", 3),
    ]),
    ("rental_units", "임대주택 세대수", "세대", [
        (r"임\s*대\s*(?:주\s*택\s*)?세\s*대\s*수\s*[:：=]?\s*[0-9,]*\s*세?\s*대?\s*(?:→|->|⇒)\s*" + NUM + r"\s*세\s*대", 3),
        (r"임\s*대\s*(?:주\s*택\s*)?세\s*대\s*수?\s*[:：=]?\s*" + NUM + r"\s*세\s*대", 2),
    ]),
    ("parking_total", "주차대수", "대", [
        (r"주\s*차\s*대\s*수\s*총\s*" + NUM + r"\s*대", 4),
        (r"(?:총\s*)?주\s*차\s*(?:대\s*수|면\s*수)\s*[:：=]?\s*" + NUM + r"\s*대", 3),
    ]),
    ("above_gfa_sqm", "지상 연면적", "㎡", [
        (r"연\s*면\s*적\s*지\s*상\s*" + NUM + r"\s*㎡", 4),
    ]),
    ("below_gfa_sqm", "지하 연면적", "㎡", [
        (r"지\s*하\s*" + NUM + r"\s*㎡\s*합\s*계", 3),
    ]),
    ("max_floors", "최고층수", "층", [
        (r"건\s*축\s*규\s*모\s*지\s*하\s*[0-9]+\s*층\s*,\s*지\s*상\s*" + NUM + r"\s*층", 4),
        (r"지\s*상\s*" + NUM + r"\s*층", 1),
        (r"최\s*고\s*층\s*수\s*[:：=]?\s*" + NUM, 3),
    ]),
    ("basement_floors", "지하층수", "층", [
        (r"건\s*축\s*규\s*모\s*지\s*하\s*" + NUM + r"\s*층", 4),
        (r"지\s*하\s*" + NUM + r"\s*층", 1),
    ]),
]


def _to_float(s: str) -> Optional[float]:
    try:
        return float(str(s).replace(",", ""))
    except Exception:
        return None


def _plausible(key: str, v: float) -> bool:
    ranges = {
        "site_area_sqm": (100.0, 3_000_000.0),
        "net_burden_area_sqm": (1.0, 500_000.0),
        "net_usable_area_sqm": (100.0, 3_000_000.0),
        "plan_far_pct": (50.0, 1500.0),
        "above_gfa_sqm": (100.0, 5_000_000.0),
        "below_gfa_sqm": (100.0, 5_000_000.0),
        "upper_limit_far_pct": (50.0, 1500.0),
        "base_far_pct": (50.0, 1500.0),
        "business_coefficient": (1.0, 2.0),
        "total_units": (3, 20000),
        "rental_units": (0, 10000),
        "parking_total": (1, 40000),
        "max_floors": (3, 70),
        "basement_floors": (1, 9),
    }
    lo, hi = ranges.get(key, (0, 1e12))
    return lo <= v <= hi


def extract_outline_from_pdf_bytes(
    raw: bytes,
    filename: str = "",
    max_pages: int = 120,
    api_key: Optional[str] = None,
    genai_module: Any = None,
    cache_dir: Optional[str] = None,
) -> Dict[str, Any]:
    try:
        from pypdf import PdfReader
    except Exception as exc:  # pragma: no cover
        return {"success": False, "message": f"PDF 판독 모듈을 불러오지 못했습니다: {exc}"}

    try:
        reader = PdfReader(io.BytesIO(raw))
    except Exception as exc:
        return {"success": False, "message": f"PDF 파일을 열 수 없습니다: {exc}"}

    total_pages = len(reader.pages)
    scan_n = min(total_pages, max_pages)
    page_texts: List[str] = []
    chars = 0
    for i in range(scan_n):
        try:
            t = reader.pages[i].extract_text() or ""
        except Exception:
            t = ""
        page_texts.append(t)
        chars += len(t)

    text_found = chars > 200
    candidates: Dict[str, List[Dict[str, Any]]] = {k: [] for k, *_ in _FIELD_SPECS}

    if text_found:
        for pno, txt in enumerate(page_texts, start=1):
            flat = re.sub(r"[ \t]+", " ", txt)
            for key, _label, _unit, patterns in _FIELD_SPECS:
                for pat, weight in patterns:
                    for m in re.finditer(pat, flat):
                        v = _to_float(m.group(1))
                        if v is None or not _plausible(key, v):
                            continue
                        s0, s1 = max(0, m.start() - 25), min(len(flat), m.end() + 25)
                        candidates[key].append({
                            "value": v,
                            "page": pno,
                            "weight": weight,
                            "snippet": flat[s0:s1].replace("\n", " ").strip(),
                        })

    fields: List[Dict[str, Any]] = []
    missing: List[Dict[str, str]] = []
    for key, label, unit, _p in _FIELD_SPECS:
        cands = candidates.get(key) or []
        if not cands:
            missing.append({"key": key, "label": label})
            continue
        # 같은 값이 여러 번 등장할수록, 패턴 가중치가 높을수록 신뢰
        tally: Dict[float, Dict[str, Any]] = {}
        for c in cands:
            e = tally.setdefault(c["value"], {"score": 0, "first": c, "count": 0})
            e["score"] += c["weight"]
            e["count"] += 1
            if c["weight"] > e["first"]["weight"]:
                e["first"] = c
        best_val, best = max(tally.items(), key=lambda kv: (kv[1]["score"], kv[1]["count"]))
        total_score = sum(e["score"] for e in tally.values()) or 1
        conf = round(min(0.99, best["score"] / total_score), 2)
        alt = sorted(
            [v for v in tally.keys() if v != best_val],
            key=lambda x: -tally[x]["score"],
        )[:3]
        fields.append({
            "key": key,
            "label": label,
            "unit": unit,
            "value": best_val,
            "page": best["first"]["page"],
            "snippet": best["first"]["snippet"],
            "occurrences": best["count"],
            "confidence": conf,
            "alternatives": alt,
        })

    by_key = {f["key"]: f for f in fields}
    derived: Dict[str, Any] = {}
    site = by_key.get("site_area_sqm", {}).get("value")
    burden = by_key.get("net_burden_area_sqm", {}).get("value")
    usable = by_key.get("net_usable_area_sqm", {}).get("value")
    if site and burden and burden < site:
        derived["apartment_site_area_sqm"] = round(usable if usable else (site - burden), 2)
        derived["donation_ratio_pct"] = round(burden / site * 100.0, 2)
    units = by_key.get("total_units", {}).get("value")
    park = by_key.get("parking_total", {}).get("value")
    if units and park:
        derived["parking_per_unit"] = round(park / units, 2)
    # 주민공동시설 소계·근린생활시설 면적(세대당 ㎡ 환산) — 실제 심의 사례 기반 추천값의 기초
    if text_found and units:
        _up = by_key.get("total_units", {}).get("page")
        flat_all = page_texts[_up - 1] if _up and 1 <= _up <= len(page_texts) else "\n".join(page_texts)
        mc = re.search(r"소\s*계\s*" + NUM + r"\s*㎡\s*공동이용시설", flat_all)
        if mc and _to_float(mc.group(1)):
            derived["community_total_sqm"] = _to_float(mc.group(1))
            derived["community_sqm_per_unit"] = round(_to_float(mc.group(1)) / units, 2)
        rt = [(_to_float(x) or 0.0) for x in re.findall(r"근\s*린\s*생\s*활\s*시\s*설\s*[0-9]\s*-\s*" + NUM + r"\s*㎡", flat_all)]
        if rt:
            derived["retail_total_sqm"] = round(sum(rt[:2]), 2)
            derived["retail_sqm_per_unit"] = round(sum(rt[:2]) / units, 2)

    vision_result: Dict[str, Any] = {}
    if (not text_found or len(fields) < 4) and api_key:
        try:
            from core.scale_review.vision_pdf_doc_analyzer import analyze_scanned_pdf_with_vision
            vision_result = analyze_scanned_pdf_with_vision(
                raw=raw,
                filename=filename,
                api_key=api_key,
                genai_module=genai_module,
                cache_dir=cache_dir,
            )
        except Exception:
            vision_result = {}

    if vision_result.get("success") and vision_result.get("plan_variants"):
        variants = vision_result.get("plan_variants") or []
        primary = next((v for v in variants if v.get("is_summary")), variants[0])
        lu = primary.get("land_use") or {}
        ol = primary.get("outline") or {}
        up = vision_result.get("upper_plan_guidelines") or {}
        p0 = int((primary.get("source_pages") or [1])[0] or 1)
        kv_map = {
            "site_area_sqm": lu.get("gross_zone_area_sqm") or lu.get("apartment_site_area_sqm"),
            "net_usable_area_sqm": lu.get("apartment_site_area_sqm"),
            "net_burden_area_sqm": lu.get("donation_area_sqm"),
            "plan_far_pct": ol.get("far_pct"),
            "upper_limit_far_pct": up.get("far_upper_pct"),
            "base_far_pct": up.get("far_base_pct"),
            "total_units": ol.get("total_units"),
            "rental_units": ol.get("rental_units"),
            "parking_total": ol.get("parking_planned") or ol.get("parking_legal"),
            "above_gfa_sqm": ol.get("above_gfa_sqm"),
            "below_gfa_sqm": ol.get("below_gfa_sqm"),
            "max_floors": ol.get("max_floors") or up.get("height_integrated_max_floors"),
            "basement_floors": ol.get("basement_floors"),
        }
        existing_by_key = {f["key"]: f for f in fields}
        for key, label, unit, _p in _FIELD_SPECS:
            val = kv_map.get(key)
            if val is not None and _plausible(key, float(val)):
                existing_by_key[key] = {
                    "key": key,
                    "label": label,
                    "unit": unit,
                    "value": round(float(val), 2),
                    "page": p0,
                    "snippet": f"AI 멀티모달 비전 판독 ({primary.get('label')}, {p0}쪽)",
                    "occurrences": 1,
                    "confidence": 0.94,
                    "alternatives": [],
                }
        fields = [existing_by_key[k] for k, *_ in _FIELD_SPECS if k in existing_by_key]
        missing = [{"key": k, "label": lbl} for k, lbl, *_ in _FIELD_SPECS if k not in existing_by_key]
        by_key = existing_by_key
        derived = {}
        site = by_key.get("site_area_sqm", {}).get("value")
        burden = by_key.get("net_burden_area_sqm", {}).get("value")
        usable = by_key.get("net_usable_area_sqm", {}).get("value")
        non_housing_sub = lu.get("non_housing_subtotal_sqm") if lu.get("non_housing_subtotal_sqm") is not None else lu.get("non_housing_total_sqm")
        doc_road = lu.get("doc_road_area_sqm") if lu.get("doc_road_area_sqm") is not None else lu.get("road_area_sqm")
        if usable:
            derived["apartment_site_area_sqm"] = round(float(usable), 2)
        if non_housing_sub is not None:
            derived["non_housing_subtotal_sqm"] = round(float(non_housing_sub), 2)
        if doc_road is not None:
            derived["doc_road_area_sqm"] = round(float(doc_road), 2)
        if site and burden and float(site) > 0:
            derived["donation_ratio_pct"] = round(float(burden) / float(site) * 100.0, 2)
        elif lu.get("donation_ratio_pct") is not None:
            derived["donation_ratio_pct"] = round(float(lu["donation_ratio_pct"]), 2)
        units = by_key.get("total_units", {}).get("value")
        park = by_key.get("parking_total", {}).get("value")
        if units and park:
            derived["parking_per_unit"] = round(float(park) / float(units), 2)

        return {
            "success": True,
            "filename": filename,
            "total_pages": total_pages,
            "scanned_pages": int(vision_result.get("scanned_pages") or scan_n),
            "text_found": True,
            "vision_used": True,
            "fields": fields,
            "missing": missing,
            "derived": derived,
            "project_meta": vision_result.get("project_meta") or {},
            "upper_plan_guidelines": up,
            "plan_variants": variants,
            "map_overlays": vision_result.get("map_overlays") or [],
            "message": (
                f"스캔(이미지) PDF를 AI 멀티모달 비전으로 정밀 판독했습니다 "
                f"(총 {len(variants)}개 안 · 기본 [{primary.get('label')}] 반영)."
            ),
        }

    return {
        "success": True,
        "filename": filename,
        "total_pages": total_pages,
        "scanned_pages": scan_n,
        "text_found": text_found,
        "vision_used": False,
        "fields": fields,
        "missing": missing,
        "derived": derived,
        "message": (
            "PDF에서 텍스트를 읽었습니다. 아래 표의 값은 후보이며, 맞는지 확인·수정한 뒤 적용하세요."
            if text_found else
            "이 PDF는 스캔(이미지)형이라 글자를 읽지 못했습니다. 토지이용현황 수치를 직접 입력하거나 이미지로 올려 주세요."
        ),
    }


def build_document_candidate_bundle(
    raw: bytes = b"",
    filename: str = "",
    raw_text: str = "",
    precomputed_extract: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    """[Phase 2 · 양쪽 공통] PDF/텍스트 정밀 해체 후 구역계·건축개요 후보(총괄 1순위 + 블록별 분리)와 확정 게이트 상태를 산출한다."""
    fname = str(filename or "업로드_문서").strip() or "업로드_문서"
    res: Dict[str, Any] = dict(precomputed_extract) if isinstance(precomputed_extract, dict) else {}
    if not res:
        is_pdf = bool(raw) and (fname.lower().endswith(".pdf") or raw.lstrip().startswith(b"%PDF"))
        if is_pdf:
            res = extract_outline_from_pdf_bytes(raw, fname)
    fields = res.get("fields") if isinstance(res.get("fields"), list) else []
    total_pages = int(res.get("total_pages") or 1)
    text_found = bool(res.get("text_found"))
    variants = res.get("plan_variants") if isinstance(res.get("plan_variants"), list) else []
    meta = res.get("project_meta") if isinstance(res.get("project_meta"), dict) else {}
    up_guide = res.get("upper_plan_guidelines") if isinstance(res.get("upper_plan_guidelines"), dict) else {}

    detected_sections: List[Dict[str, Any]] = []
    boundary_candidates: List[Dict[str, Any]] = []
    outline_candidates: List[Dict[str, Any]] = []

    if variants:
        for idx, var in enumerate(variants):
            lu = var.get("land_use") if isinstance(var.get("land_use"), dict) else {}
            ol = var.get("outline") if isinstance(var.get("outline"), dict) else {}
            um = var.get("unit_mix") if isinstance(var.get("unit_mix"), list) else []
            src_pages = var.get("source_pages") if isinstance(var.get("source_pages"), list) else [1]
            pno = int(src_pages[0] or 1) if src_pages else 1
            lbl = str(var.get("label") or f"후보 #{idx + 1}")
            is_sum = bool(var.get("is_summary"))
            gross_sqm = float(lu.get("gross_zone_area_sqm") or lu.get("apartment_site_area_sqm") or 0.0)
            apt_sqm = float(lu.get("apartment_site_area_sqm") or gross_sqm or 0.0)

            lu_parts = []
            if gross_sqm:
                lu_parts.append(f"구역면적 {gross_sqm:,.2f}㎡")
            if lu.get("apartment_site_area_sqm") and abs(float(lu["apartment_site_area_sqm"]) - gross_sqm) > 1.0:
                lu_parts.append(f"공동주택 {float(lu['apartment_site_area_sqm']):,.2f}㎡")
            if lu.get("school_area_sqm"):
                lu_parts.append(f"학교 {float(lu['school_area_sqm']):,.2f}㎡")
            if lu.get("park_area_sqm"):
                lu_parts.append(f"공원 {float(lu['park_area_sqm']):,.2f}㎡")
            if lu.get("road_area_sqm"):
                lu_parts.append(f"도로 {float(lu['road_area_sqm']):,.2f}㎡")
            lu_snip = " · ".join(lu_parts) or "토지이용 내역 판독 완료"

            boundary_candidates.append({
                "id": str(var.get("id") or f"var_{idx+1}"),
                "file_name": fname,
                "page_no": pno,
                "region_label": f"[{'1순위 기본' if idx == 0 else '블록 분리'}] {lbl}",
                "label": lbl,
                "is_summary": is_sum,
                "snippet": lu_snip,
                "area_sqm": gross_sqm,
                "apartment_site_area_sqm": apt_sqm,
                "confidence": 0.95 if is_sum else 0.90,
                "land_use": lu,
                "outline": ol,
                "unit_mix": um,
                "upper_plan_guidelines": up_guide,
                "project_meta": meta,
            })
            detected_sections.append({"page_no": pno, "kind": lbl, "snippet": lu_snip[:90]})

            ol_parts = []
            if ol.get("far_pct"):
                ol_parts.append(f"용적률 {ol['far_pct']}%")
            if ol.get("bcr_pct"):
                ol_parts.append(f"건폐율 {ol['bcr_pct']}%")
            if ol.get("total_units"):
                ol_parts.append(f"{ol['total_units']}세대" + (f"(임대 {ol['rental_units']})" if ol.get("rental_units") else ""))
            if ol.get("max_floors"):
                ol_parts.append(f"지상 {ol['max_floors']}층" + (f"/지하 {ol['basement_floors']}층" if ol.get("basement_floors") else ""))
            if ol.get("parking_planned"):
                ol_parts.append(f"주차 {ol['parking_planned']}대")
            ol_snip = " · ".join(ol_parts) or "건축개요 판독"
            outline_candidates.append({
                "id": f"out_{var.get('id') or idx}",
                "file_name": fname,
                "page_no": pno,
                "region_label": f"{lbl} 건축개요",
                "snippet": ol_snip,
                "fields": {
                    "far_pct": ol.get("far_pct"),
                    "total_units": ol.get("total_units"),
                    "max_floors": ol.get("max_floors"),
                    "basement_floors": ol.get("basement_floors"),
                    "parking_total": ol.get("parking_planned"),
                    "above_gfa_sqm": ol.get("above_gfa_sqm"),
                    "below_gfa_sqm": ol.get("below_gfa_sqm"),
                },
                "confidence": 0.94,
            })

        return {
            "doc_dissection_summary": {
                "file_name": fname,
                "total_pages": total_pages,
                "text_found": True,
                "vision_used": bool(res.get("vision_used")),
                "detected_sections": detected_sections[:12],
            },
            "boundary_candidates": boundary_candidates,
            "outline_candidates": outline_candidates,
            "requires_user_confirmation": True,
            "confirmation_state": "UNCONFIRMED_BOUNDARY",
        }

    site_field = next((f for f in fields if f.get("key") == "site_area_sqm"), None)
    if site_field:
        pno = int(site_field.get("page") or 1)
        val = float(site_field.get("value") or 0.0)
        conf = float(site_field.get("confidence") or 0.65)
        snip = str(site_field.get("snippet") or f"대지면적 {val:,.1f}㎡")
        boundary_candidates.append({
            "id": f"bnd_p{pno}_01",
            "file_name": fname,
            "page_no": pno,
            "region_label": "구역계·대지면적 후보",
            "snippet": snip,
            "area_sqm": val,
            "confidence": conf,
        })
        detected_sections.append({"page_no": pno, "kind": "구역계·대지면적 후보", "snippet": snip[:80]})
        for idx, alt_val in enumerate(site_field.get("alternatives") or [], start=2):
            boundary_candidates.append({
                "id": f"bnd_p{pno}_0{idx}",
                "file_name": fname,
                "page_no": pno,
                "region_label": f"대체 구역면적 후보 #{idx}",
                "snippet": f"대체 판독 면적 {float(alt_val):,.1f}㎡",
                "area_sqm": float(alt_val),
                "confidence": round(max(0.25, conf * 0.65), 2),
            })

    if not boundary_candidates and raw_text:
        for idx, m in enumerate(re.finditer(r"([0-9]{1,3}(?:,[0-9]{3})+(?:\.[0-9]+)?|[0-9]{3,7}(?:\.[0-9]+)?)\s*(?:㎡|m2|m²)", raw_text), start=1):
            v = _to_float(m.group(1))
            if v and _plausible("site_area_sqm", v):
                s0, s1 = max(0, m.start() - 20), min(len(raw_text), m.end() + 20)
                snip = raw_text[s0:s1].replace("\n", " ").strip()
                boundary_candidates.append({
                    "id": f"bnd_txt_{idx:02d}",
                    "file_name": fname,
                    "page_no": 1,
                    "region_label": f"본문 추출 면적 후보 #{idx}",
                    "snippet": snip,
                    "area_sqm": v,
                    "confidence": 0.62 if idx == 1 else 0.41,
                })
                if idx >= 3:
                    break

    outline_fields = [f for f in fields if f.get("key") != "site_area_sqm"]
    if outline_fields:
        pages_map: Dict[int, List[Dict[str, Any]]] = {}
        for f in outline_fields:
            pages_map.setdefault(int(f.get("page") or 1), []).append(f)
        for pno, pfields in sorted(pages_map.items())[:4]:
            kv = {pf["key"]: pf["value"] for pf in pfields}
            snip = " · ".join(f"{pf['label']} {pf['value']}{pf['unit']}" for pf in pfields[:5])
            avg_conf = round(sum(float(pf.get("confidence") or 0.6) for pf in pfields) / len(pfields), 2)
            outline_candidates.append({
                "id": f"out_p{pno:02d}",
                "file_name": fname,
                "page_no": pno,
                "region_label": f"{pno}쪽 건축개요표 후보",
                "snippet": snip,
                "fields": kv,
                "confidence": avg_conf,
            })
            detected_sections.append({"page_no": pno, "kind": "건축개요표 후보", "snippet": snip[:80]})

    top_conf = max([float(c.get("confidence") or 0.0) for c in boundary_candidates], default=0.0)
    confident_single = (len(boundary_candidates) == 1 and top_conf >= 0.85)
    return {
        "doc_dissection_summary": {
            "file_name": fname,
            "total_pages": total_pages,
            "text_found": text_found,
            "detected_sections": detected_sections[:12],
        },
        "boundary_candidates": boundary_candidates,
        "outline_candidates": outline_candidates,
        "requires_user_confirmation": not confident_single,
        "confirmation_state": "CONFIRMED_BOUNDARY" if confident_single else "UNCONFIRMED_BOUNDARY",
    }
