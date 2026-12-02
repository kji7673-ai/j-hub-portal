"""
[양대 플랫폼 100% 공통 · SHA-256 동일]
스캔(이미지) PDF · 도면집 · 사업설명서 2단계 고속 멀티모달(Gemini Vision) 정밀 해체 엔진.

1단계(Triage): 전체 페이지(최대 40쪽)를 2x2 썸네일 시트로 묶어 표지·상위계획·계획기준·총괄표·블록표·지침도/배치도 페이지를 선별.
2단계(High-Res JSON): 선별된 핵심 페이지(최대 10쪽)만 고해상도 렌더링하여
  - project_meta (사업명·대지위치·구역명·주변 도로/학교 랜드마크)
  - upper_plan_guidelines (상위 지구단위계획·용도지역·기준/허용/상한 용적률·높이·인센티브)
  - plan_variants (총괄 1순위 기본 + 4-2 BL, 4-3 BL 등 블록별 분리 · 토지이용 · 건축개요 · 평형배분)
  - map_overlays (지침도/배치도 PNG/JPEG Data URL, 주변 여백 자동 정리)
  를 JSON으로 정밀 추출하고 SHA-256 해시로 영구 캐싱한다.

※ 주의: Gemini 모델명은 반드시 "gemini-flash-latest" 를 유지한다.
"""
import base64
import hashlib
import io
import json
import logging
import os
import re
from typing import Any, Dict, List, Optional, Tuple

logger = logging.getLogger(__name__)
VISION_MODEL_NAME = "gemini-flash-latest"


def _to_num(val: Any) -> Optional[float]:
    if val is None or isinstance(val, bool):
        return None
    if isinstance(val, (int, float)):
        return float(val)
    s = re.sub(r"[^0-9.\-]", "", str(val).replace(",", ""))
    if not s or s in (".", "-", "-."):
        return None
    try:
        return float(s)
    except Exception:
        return None


def _to_int(val: Any) -> Optional[int]:
    n = _to_num(val)
    return int(round(n)) if n is not None else None


def _strip_code_fence(text: str) -> str:
    txt = str(text or "").strip()
    if txt.startswith("```"):
        txt = re.sub(r"^```(?:json)?\s*", "", txt)
        txt = re.sub(r"\s*```$", "", txt)
    return txt.strip()


def _trim_white_margin(img: Any, threshold: int = 243) -> Any:
    """스캔 도면 외곽의 순백 여백만 살짝 정리해 지도 오버레이 정합도를 높인다."""
    try:
        from PIL import Image, ImageChops
        rgb = img.convert("RGB")
        bg = Image.new("RGB", rgb.size, (255, 255, 255))
        diff = ImageChops.difference(rgb, bg).point(lambda p: 255 if p > (255 - threshold) else 0)
        bbox = diff.getbbox()
        if not bbox:
            return rgb
        x0, y0, x1, y1 = bbox
        w, h = rgb.size
        if (x1 - x0) < w * 0.25 or (y1 - y0) < h * 0.25:
            return rgb
        pad_x = int(w * 0.015)
        pad_y = int(h * 0.015)
        return rgb.crop((max(0, x0 - pad_x), max(0, y0 - pad_y), min(w, x1 + pad_x), min(h, y1 + pad_y)))
    except Exception:
        return img


def _render_page_pil(doc: Any, page_idx: int, max_dim: int = 1600, trim_margin: bool = False) -> Any:
    from PIL import Image
    page = doc.load_page(page_idx)
    rect = page.rect
    long_side = max(float(rect.width), float(rect.height), 1.0)
    scale = min(3.0, max(0.4, max_dim / long_side))
    pix = page.get_pixmap(matrix=page.parent.Matrix(scale, scale) if hasattr(page.parent, "Matrix") else __import__("fitz").Matrix(scale, scale), alpha=False)
    img = Image.frombytes("RGB", [pix.width, pix.height], pix.samples)
    if trim_margin:
        img = _trim_white_margin(img)
    return img


def _pil_to_jpeg_bytes(img: Any, quality: int = 82) -> bytes:
    buf = io.BytesIO()
    img.convert("RGB").save(buf, format="JPEG", quality=quality, optimize=True)
    return buf.getvalue()


def _build_contact_sheets(doc: Any, max_pages: int = 40) -> List[Tuple[List[int], bytes]]:
    """최대 40쪽을 2x2 썸네일 시트로 묶고 좌상단에 'PAGE N' 라벨을 찍어 1단계 페이지 선별 효율을 극대화한다."""
    from PIL import Image, ImageDraw
    import fitz

    n_scan = min(len(doc), max_pages)
    sheets: List[Tuple[List[int], bytes]] = []
    tile_w, tile_h = 580, 410
    gap = 12
    canvas_w = tile_w * 2 + gap * 3
    canvas_h = tile_h * 2 + gap * 3

    for start in range(0, n_scan, 4):
        batch_pages = list(range(start, min(n_scan, start + 4)))
        canvas = Image.new("RGB", (canvas_w, canvas_h), (242, 244, 247))
        draw = ImageDraw.Draw(canvas)
        for pos, pidx in enumerate(batch_pages):
            page = doc.load_page(pidx)
            rect = page.rect
            scale = min(tile_w / max(rect.width, 1.0), tile_h / max(rect.height, 1.0), 1.5)
            pix = page.get_pixmap(matrix=fitz.Matrix(scale, scale), alpha=False)
            tile = Image.frombytes("RGB", [pix.width, pix.height], pix.samples)
            col = pos % 2
            row = pos // 2
            ox = gap + col * (tile_w + gap)
            oy = gap + row * (tile_h + gap)
            canvas.paste(tile, (ox, oy))
            draw.rectangle([ox, oy, ox + 112, oy + 26], fill=(15, 23, 42))
            draw.text((ox + 10, oy + 6), f"PAGE {pidx + 1}", fill=(255, 255, 255))
        sheets.append(([p + 1 for p in batch_pages], _pil_to_jpeg_bytes(canvas, quality=72)))
    return sheets


def _triage_pages_with_gemini(client: Any, types_mod: Any, doc: Any) -> Dict[str, List[int]]:
    total = len(doc)
    if total <= 9:
        all_p = list(range(1, total + 1))
        return {
            "cover_pages": [1] if total >= 1 else [],
            "upper_plan_pages": all_p,
            "plan_standard_pages": all_p,
            "outline_summary_pages": all_p,
            "outline_block_pages": [],
            "boundary_map_pages": all_p,
        }

    sheets = _build_contact_sheets(doc, max_pages=40)
    parts: List[Any] = [
        "다음은 스캔된 도시정비/건축설계 PDF 문서의 2x2 축소 페이지 목록입니다. 각 칸 좌상단의 `PAGE N` 번호를 보고 아래 6가지 범주에 해당하는 1-based 페이지 번호 배열을 JSON으로만 응답하세요.\n"
        "- cover_pages: 표지(사업명·구역명·작성사·날짜)\n"
        "- upper_plan_pages: 상위 지구단위계획·특별계획구역 계획지침 표(구역별 면적·용도지역·용적률·높이)\n"
        "- plan_standard_pages: 법규/계획기준 검토표(건폐율·용적률·층수·주차·임대비율)\n"
        "- outline_summary_pages: 건축개요(총괄) · 사업면적 표 · 총괄 평형별/시설별 분양면적표\n"
        "- outline_block_pages: 개별 블록/단지 건축개요표(예: 4-2 BL, 4-3 BL 등)\n"
        "- boundary_map_pages: 지구단위계획 지침도 · 높이결정(변경)도 · 배치도 평면(조감도 제외, 도로/구역선이 보이는 도면)\n"
        '응답 JSON: {"cover_pages":[],"upper_plan_pages":[],"plan_standard_pages":[],"outline_summary_pages":[],"outline_block_pages":[],"boundary_map_pages":[]}'
    ]
    for _pnos, jbytes in sheets:
        parts.append(types_mod.Part.from_bytes(data=jbytes, mime_type="image/jpeg"))

    try:
        resp = client.models.generate_content(
            model=VISION_MODEL_NAME,
            contents=parts,
            config=types_mod.GenerateContentConfig(response_mime_type="application/json", temperature=0.05),
        )
        raw_txt = _strip_code_fence(getattr(resp, "text", "") or "{}")
        parsed = json.loads(raw_txt)
        out: Dict[str, List[int]] = {}
        for k in ("cover_pages", "upper_plan_pages", "plan_standard_pages", "outline_summary_pages", "outline_block_pages", "boundary_map_pages"):
            arr = parsed.get(k) if isinstance(parsed, dict) else []
            clean = []
            for v in (arr if isinstance(arr, list) else []):
                iv = _to_int(v)
                if iv and 1 <= iv <= total and iv not in clean:
                    clean.append(iv)
            out[k] = clean
        if any(out.values()):
            return out
    except Exception as exc:
        logger.warning(f"Vision PDF stage-1 triage fallback: {exc}")

    # 실패 시 안전한 균등 샘플링 폴백
    sample = sorted({1, 2, min(4, total), min(5, total), min(6, total), min(7, total), min(9, total), max(1, total - 3), max(1, total - 2)})
    return {
        "cover_pages": [1],
        "upper_plan_pages": [p for p in (4, 5, 9) if p <= total],
        "plan_standard_pages": [p for p in (9, 10, 11) if p <= total],
        "outline_summary_pages": [p for p in sample if p >= 10] or sample,
        "outline_block_pages": [],
        "boundary_map_pages": [p for p in (6, 7, total - 3, total - 2) if 1 <= p <= total][:3],
    }


def _normalize_variant(v: Dict[str, Any], idx: int) -> Dict[str, Any]:
    lu = v.get("land_use") if isinstance(v.get("land_use"), dict) else {}
    ol = v.get("outline") if isinstance(v.get("outline"), dict) else {}
    um = v.get("unit_mix") if isinstance(v.get("unit_mix"), list) else []

    label = str(v.get("label") or f"안 #{idx + 1}").strip()
    is_summary = bool(v.get("is_summary")) or ("총괄" in label) or ("전체" in label) or ("합계" in label)

    gross_zone = _to_num(lu.get("gross_zone_area_sqm"))
    apt_site = _to_num(lu.get("apartment_site_area_sqm"))
    school_sqm = _to_num(lu.get("school_area_sqm")) or 0.0
    park_sqm = _to_num(lu.get("park_area_sqm")) or 0.0
    road_sqm = _to_num(lu.get("road_area_sqm")) or 0.0
    green_other = _to_num(lu.get("green_or_other_sqm")) or 0.0
    non_housing = _to_num(lu.get("non_housing_subtotal_sqm") if lu.get("non_housing_subtotal_sqm") is not None else lu.get("non_housing_total_sqm"))
    if non_housing is None and (school_sqm + park_sqm + road_sqm + green_other) > 0:
        non_housing = round(school_sqm + park_sqm + road_sqm + green_other, 2)
    if non_housing is None and gross_zone and apt_site and gross_zone >= apt_site:
        non_housing = round(gross_zone - apt_site, 2)
    if gross_zone is None and apt_site is not None:
        gross_zone = round(apt_site + (non_housing or 0.0), 2)
    # A2: 공동주택 외 소계(non_housing)를 순부담 기부채납률로 자동 산정하지 않는다.
    don_ratio = _to_num(lu.get("donation_ratio_pct"))
    doc_road_sqm = round(road_sqm, 2) if road_sqm else None
    non_housing_sub_sqm = round(non_housing, 2) if non_housing is not None else None

    clean_mix: List[Dict[str, Any]] = []
    rental_from_mix = 0
    total_from_mix = 0
    for m in um:
        if not isinstance(m, dict):
            continue
        tlabel = str(m.get("type_label") or "").strip()
        if not tlabel:
            continue
        u_cnt = _to_int(m.get("units")) or 0
        note = str(m.get("note") or "")
        is_rent = bool(m.get("is_rental")) or ("임대" in tlabel) or ("임대" in note)
        if is_rent:
            rental_from_mix += u_cnt
        total_from_mix += u_cnt
        clean_mix.append({
            "type_label": tlabel,
            "exclusive_sqm": _to_num(m.get("exclusive_sqm")),
            "supply_sqm": _to_num(m.get("supply_sqm")),
            "units": u_cnt,
            "ratio_pct": _to_num(m.get("ratio_pct")),
            "is_rental": is_rent,
            "note": note,
        })

    total_units = _to_int(ol.get("total_units")) or (total_from_mix if total_from_mix > 0 else None)
    rental_units = _to_int(ol.get("rental_units"))
    if rental_units is None and rental_from_mix > 0:
        rental_units = rental_from_mix
    sale_units = _to_int(ol.get("sale_units"))
    if sale_units is None and total_units is not None and rental_units is not None and total_units >= rental_units:
        sale_units = total_units - rental_units

    park_plan = _to_int(ol.get("parking_planned")) or _to_int(ol.get("parking_legal"))
    park_per_unit = _to_num(ol.get("parking_per_unit"))
    if park_per_unit is None and park_plan and total_units and total_units > 0:
        park_per_unit = round(park_plan / total_units, 2)

    src_pages = [p for p in (_to_int(x) for x in (v.get("source_pages") or [])) if p]
    default_src_page = src_pages[0] if src_pages else None
    raw_fs = v.get("field_sources") if isinstance(v.get("field_sources"), dict) else {}
    norm_field_sources: Dict[str, Dict[str, Any]] = {}
    for fk in ("gross_zone_area_sqm", "apartment_site_area_sqm", "non_housing_subtotal_sqm", "doc_road_area_sqm", "far_pct"):
        item = raw_fs.get(fk) if isinstance(raw_fs.get(fk), dict) else {}
        norm_field_sources[fk] = {
            "source_page": _to_int(item.get("source_page")) or default_src_page,
            "raw_field_name": str(item.get("raw_field_name") or "").strip(),
        }
    return {
        "id": str(v.get("id") or ("summary" if is_summary else f"block_{idx+1}")),
        "label": label,
        "is_summary": is_summary,
        "source_pages": src_pages or [1],
        "field_sources": norm_field_sources,
        "land_use": {
            "gross_zone_area_sqm": gross_zone,
            "apartment_site_area_sqm": apt_site,
            "non_housing_subtotal_sqm": non_housing_sub_sqm,
            "non_housing_subtotal_label": "공동주택 외 소계",
            "non_housing_total_sqm": non_housing_sub_sqm,
            "school_area_sqm": round(school_sqm, 2) if school_sqm else None,
            "park_area_sqm": round(park_sqm, 2) if park_sqm else None,
            "doc_road_area_sqm": doc_road_sqm,
            "doc_road_area_label": "문서 기재 도로면적",
            "road_area_sqm": doc_road_sqm,
            "green_or_other_sqm": round(green_other, 2) if green_other else None,
            "donation_ratio_pct": don_ratio,
        },
        "outline": {
            "building_area_sqm": _to_num(ol.get("building_area_sqm")),
            "bcr_pct": _to_num(ol.get("bcr_pct")),
            "above_gfa_sqm": _to_num(ol.get("above_gfa_sqm")),
            "below_gfa_sqm": _to_num(ol.get("below_gfa_sqm")),
            "total_gfa_sqm": _to_num(ol.get("total_gfa_sqm")),
            "far_gfa_sqm": _to_num(ol.get("far_gfa_sqm")),
            "far_pct": _to_num(ol.get("far_pct")),
            "max_floors": _to_int(ol.get("max_floors")),
            "basement_floors": _to_int(ol.get("basement_floors")),
            "total_units": total_units,
            "sale_units": sale_units,
            "rental_units": rental_units,
            "parking_legal": _to_int(ol.get("parking_legal")),
            "parking_planned": park_plan,
            "parking_per_unit": park_per_unit,
            "landscape_area_sqm": _to_num(ol.get("landscape_area_sqm")),
            "landscape_ratio_pct": _to_num(ol.get("landscape_ratio_pct")),
            "retail_supply_sqm": _to_num(ol.get("retail_supply_sqm")),
            "community_sqm": _to_num(ol.get("community_sqm")),
        },
        "unit_mix": clean_mix,
    }


def analyze_scanned_pdf_with_vision(
    raw: bytes,
    filename: str,
    api_key: str,
    genai_module: Any = None,
    cache_dir: Optional[str] = None,
) -> Dict[str, Any]:
    """스캔 PDF를 2단계 멀티모달(gemini-flash-latest)로 정밀 추출하고 SHA-256 캐시를 활용한다."""
    if not raw or not api_key:
        return {"success": False, "reason": "MISSING_RAW_OR_KEY"}

    file_hash = hashlib.sha256(raw).hexdigest()[:16]
    cache_path = os.path.join(cache_dir, f"{file_hash}_v2.json") if cache_dir else ""
    if cache_path and os.path.exists(cache_path):
        try:
            with open(cache_path, "r", encoding="utf-8") as fp:
                cached = json.load(fp)
            if isinstance(cached, dict) and cached.get("success") and cached.get("plan_variants"):
                cached["from_cache"] = True
                return cached
        except Exception:
            pass

    try:
        import fitz
        from google import genai
        from google.genai import types
    except Exception as exc:
        return {"success": False, "reason": f"DEPENDENCY_ERROR: {exc}"}

    client = (genai_module.Client(api_key=api_key) if genai_module and hasattr(genai_module, "Client") else genai.Client(api_key=api_key))
    doc = fitz.open(stream=raw, filetype="pdf")
    total_pages = len(doc)

    # Stage 1: Fast contact-sheet page selection
    triage = _triage_pages_with_gemini(client, types, doc)

    ordered_extract: List[int] = []
    for k in ("cover_pages", "upper_plan_pages", "plan_standard_pages", "outline_summary_pages", "outline_block_pages"):
        cap = 1 if k == "cover_pages" else 4
        for p in triage.get(k) or []:
            if p not in ordered_extract:
                ordered_extract.append(p)
            if len([x for x in ordered_extract]) >= 10:
                break
        if len(ordered_extract) >= 10:
            break
    if not ordered_extract:
        ordered_extract = list(range(1, min(total_pages, 8) + 1))
    ordered_extract = sorted(set(ordered_extract))[:10]

    # Stage 2: High-res structured JSON extraction
    prompt_parts: List[Any] = [
        "당신은 도시정비사업·건축설계 도서 정밀 해체 AI입니다.\n"
        "첨부된 PDF 페이지 이미지를 모두 정밀 판독하여 사업지 정보, 상위 지구단위계획 지침, 토지이용 세부(공동주택·학교·공원·도로), 건축개요(총괄 및 각 블록별 BL/단지 분리), 평형별 세대수(분양/임대 구분)를 누락 없이 순수 JSON 하나로 추출하세요.\n"
        "규칙:\n"
        "1) 문서에 '총괄(합계)' 개요표와 개별 블록(예: A블록, B블록 등) 개요표가 함께 있으면 반드시 `plan_variants` 배열의 첫 번째 항목을 `총괄 (합계)`(`is_summary: true`)로 넣고, 그 뒤에 블록별 항목(`is_summary: false`)을 분리 수록하세요.\n"
        "2) 사업면적(구역면적) 표(예: <구역면적 합계> = <공동주택 부지> + <학교> + <공원> + <도로> 등)와 공동주택 대지면적이 다르면 각각 `gross_zone_area_sqm`과 `apartment_site_area_sqm`에 정확히 구분해 적고, 공동주택 외 합계는 `non_housing_subtotal_sqm`, 도로는 `doc_road_area_sqm`에 별도 보존하세요.\n"
        "3) `landmarks` 배열에는 지도 위 위치 정합에 쓸 주변 <학교명>·<인접 도로명>·<지하철역명>을 도면/표에서 직접 읽어 3~6개 넣으세요.\n"
        "4) 숫자는 콤마/단위 제거한 순수 숫자(소수 포함)로 적고, 표에 없는 값만 null로 두세요.\n"
        "5) 항목별 출처 페이지(`source_page`)와 원문 항목명(`raw_field_name`)을 `field_sources`에 보존하고, 상위계획에 용도지역 구간이 여러 개이면 `upper_plan_guidelines.far_tiers` 배열에 모두 분리 기록하세요.\n"
        "반환 JSON 구조:\n"
        "{\n"
        '  "project_meta": {"project_name":"", "address":"", "district":"", "dong":"", "zone_name":"", "biz_type":"", "author_firm":"", "doc_date":"", "landmarks":[]},\n'
        '  "upper_plan_guidelines": {"plan_name":"", "notice_no":"", "source_page":null, "zoning_before":"", "zoning_after":"", "bcr_limit_pct":null, "far_base_pct":null, "far_allowed_pct":null, "far_upper_pct":null, "far_tiers":[{"from_zone":"","to_zone":"","base":null,"allowed":null,"upper":null}], "height_integrated_avg_floors":null, "height_integrated_max_floors":null, "height_solo_max_floors":null, "road_height_rules":"", "rental_rule":"", "parking_rule":"", "sub_zones":[{"name":"","area_sqm":null,"note":""}]},\n'
        '  "plan_variants": [{\n'
        '    "id":"summary", "label":"총괄 (전체 합계)", "is_summary":true, "source_pages":[],\n'
        '    "field_sources":{"gross_zone_area_sqm":{"source_page":null,"raw_field_name":""},"apartment_site_area_sqm":{"source_page":null,"raw_field_name":""},"non_housing_subtotal_sqm":{"source_page":null,"raw_field_name":""},"doc_road_area_sqm":{"source_page":null,"raw_field_name":""},"far_pct":{"source_page":null,"raw_field_name":""}},\n'
        '    "land_use":{"gross_zone_area_sqm":null,"apartment_site_area_sqm":null,"non_housing_subtotal_sqm":null,"non_housing_total_sqm":null,"school_area_sqm":null,"park_area_sqm":null,"doc_road_area_sqm":null,"road_area_sqm":null,"green_or_other_sqm":null,"donation_ratio_pct":null},\n'
        '    "outline":{"building_area_sqm":null,"bcr_pct":null,"above_gfa_sqm":null,"below_gfa_sqm":null,"total_gfa_sqm":null,"far_gfa_sqm":null,"far_pct":null,"max_floors":null,"basement_floors":null,"total_units":null,"sale_units":null,"rental_units":null,"parking_legal":null,"parking_planned":null,"parking_per_unit":null,"landscape_area_sqm":null,"landscape_ratio_pct":null,"retail_supply_sqm":null,"community_sqm":null},\n'
        '    "unit_mix":[{"type_label":"","exclusive_sqm":null,"supply_sqm":null,"units":0,"ratio_pct":null,"is_rental":false,"note":""}]\n'
        "  }]\n"
        "}"
    ]
    for pno in ordered_extract:
        pil_img = _render_page_pil(doc, pno - 1, max_dim=1650, trim_margin=False)
        prompt_parts.append(f"[PAGE {pno}]")
        prompt_parts.append(types.Part.from_bytes(data=_pil_to_jpeg_bytes(pil_img, quality=84), mime_type="image/jpeg"))

    try:
        resp = client.models.generate_content(
            model=VISION_MODEL_NAME,
            contents=prompt_parts,
            config=types.GenerateContentConfig(response_mime_type="application/json", temperature=0.1),
        )
        raw_txt = _strip_code_fence(getattr(resp, "text", "") or "{}")
        extracted_json = json.loads(raw_txt)
    except Exception as exc:
        logger.exception("Vision PDF stage-2 extraction failed")
        return {"success": False, "reason": f"VISION_STAGE2_FAILED: {exc}", "triage": triage}

    raw_variants = extracted_json.get("plan_variants") if isinstance(extracted_json, dict) else []
    norm_variants = [_normalize_variant(v, i) for i, v in enumerate(raw_variants if isinstance(raw_variants, list) else []) if isinstance(v, dict)]
    norm_variants.sort(key=lambda x: (0 if x.get("is_summary") else 1))

    # Extract map overlay images (up to 2 highest-priority plan/guideline map sheets)
    map_pages = [p for p in (triage.get("boundary_map_pages") or []) if 1 <= p <= total_pages]
    # 배치도/지침도가 먼저 오도록 우선순위 정렬 (일반적으로 지침도·배치도)
    if len(map_pages) >= 2:
        map_pages = sorted(map_pages, key=lambda p: (0 if p >= total_pages // 2 else 1, -p))[:2]
    map_overlays: List[Dict[str, Any]] = []
    for mpno in map_pages[:2]:
        try:
            oimg = _render_page_pil(doc, mpno - 1, max_dim=1280, trim_margin=True)
            jbytes = _pil_to_jpeg_bytes(oimg, quality=76)
            map_overlays.append({
                "page_no": mpno,
                "label": f"{mpno}쪽 지침도·배치도 도면",
                "width": oimg.width,
                "height": oimg.height,
                "image_data_url": "data:image/jpeg;base64," + base64.b64encode(jbytes).decode("ascii"),
            })
        except Exception:
            pass

    meta = extracted_json.get("project_meta") if isinstance(extracted_json.get("project_meta"), dict) else {}
    up_guide = extracted_json.get("upper_plan_guidelines") if isinstance(extracted_json.get("upper_plan_guidelines"), dict) else {}
    raw_tiers = up_guide.get("far_tiers") if isinstance(up_guide.get("far_tiers"), list) else []
    norm_tiers: List[Dict[str, Any]] = []
    for t in raw_tiers:
        if not isinstance(t, dict):
            continue
        norm_tiers.append({
            "from_zone": str(t.get("from_zone") or "").strip(),
            "to_zone": str(t.get("to_zone") or "").strip(),
            "base": _to_num(t.get("base") if t.get("base") is not None else t.get("far_base_pct")),
            "allowed": _to_num(t.get("allowed") if t.get("allowed") is not None else t.get("far_allowed_pct")),
            "upper": _to_num(t.get("upper") if t.get("upper") is not None else t.get("far_upper_pct")),
        })
    if not norm_tiers and any(up_guide.get(k) is not None for k in ("far_base_pct", "far_allowed_pct", "far_upper_pct")):
        norm_tiers.append({
            "from_zone": str(up_guide.get("zoning_before") or "").strip(),
            "to_zone": str(up_guide.get("zoning_after") or "").strip(),
            "base": _to_num(up_guide.get("far_base_pct")),
            "allowed": _to_num(up_guide.get("far_allowed_pct")),
            "upper": _to_num(up_guide.get("far_upper_pct")),
        })
    up_guide["far_tiers"] = norm_tiers
    result = {
        "success": bool(norm_variants or meta),
        "filename": filename,
        "total_pages": total_pages,
        "scanned_pages": len(ordered_extract),
        "vision_used": True,
        "triage": triage,
        "project_meta": meta,
        "upper_plan_guidelines": up_guide,
        "plan_variants": norm_variants,
        "map_overlays": map_overlays,
        "from_cache": False,
    }
    if cache_path and result["success"]:
        try:
            os.makedirs(os.path.dirname(cache_path), exist_ok=True)
            tmp = f"{cache_path}.{os.getpid()}.tmp"
            with open(tmp, "w", encoding="utf-8") as fp:
                json.dump(result, fp, ensure_ascii=False)
            os.replace(tmp, cache_path)
        except Exception:
            pass
    return result
