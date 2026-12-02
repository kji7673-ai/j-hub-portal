"""[11485bac & 7a95807a 공통] 정밀 구역계 지오메트리(Shapely 합집합·제척 홀, 분할편입 교차면적 클리핑, WFS 격자 분할, CAD .DXF 양방향) 엔진."""
import io
import math
from typing import Any, Dict, List, Optional, Tuple
from xml.sax.saxutils import escape as _xml_escape

import ezdxf
from pyproj import Transformer
from shapely.geometry import MultiPolygon, Polygon, box
from shapely.ops import unary_union
from shapely.validation import make_valid

_TRANSFORMERS: Dict[Tuple[str, str], Transformer] = {}


def _get_transformer(src: str, dst: str) -> Transformer:
    key = (src, dst)
    if key not in _TRANSFORMERS:
        _TRANSFORMERS[key] = Transformer.from_crs(src, dst, always_xy=True)
    return _TRANSFORMERS[key]


def _normalize_ring(raw_pts: Any) -> List[Tuple[float, float]]:
    ring: List[Tuple[float, float]] = []
    if not isinstance(raw_pts, (list, tuple)):
        return ring
    for pt in raw_pts:
        if isinstance(pt, dict):
            x = pt.get("lng") if pt.get("lng") is not None else pt.get("lon")
            y = pt.get("lat")
            if x is not None and y is not None:
                ring.append((float(x), float(y)))
        elif isinstance(pt, (list, tuple)) and len(pt) >= 2:
            ring.append((float(pt[0]), float(pt[1])))
    if len(ring) >= 3 and (ring[0][0] != ring[-1][0] or ring[0][1] != ring[-1][1]):
        ring.append(ring[0])
    return ring


def _lonlat_ring_to_5186(ring: List[Tuple[float, float]]) -> List[Tuple[float, float]]:
    tr = _get_transformer("EPSG:4326", "EPSG:5186")
    return [tr.transform(x, y) for x, y in ring]


def _5186_ring_to_lonlat(ring: List[Tuple[float, float]]) -> List[List[float]]:
    tr = _get_transformer("EPSG:5186", "EPSG:4326")
    out: List[List[float]] = []
    for x, y in ring:
        lon, lat = tr.transform(x, y)
        out.append([round(lon, 7), round(lat, 7)])
    return out


def _safe_polygon(coords: List[Tuple[float, float]]) -> Optional[Polygon]:
    if len(coords) < 4:
        return None
    try:
        p = Polygon(coords)
        if not p.is_valid:
            v = make_valid(p)
            if isinstance(v, Polygon):
                p = v
            elif isinstance(v, MultiPolygon) and len(v.geoms) > 0:
                p = max(v.geoms, key=lambda g: g.area)
            else:
                p = p.buffer(0)
        return p if (isinstance(p, Polygon) and p.area > 0.1) else None
    except Exception:
        return None


def _extract_polygons_5186(geom: Any) -> List[Polygon]:
    if geom is None or geom.is_empty:
        return []
    if isinstance(geom, Polygon):
        return [geom] if geom.area >= 1.0 else []
    if isinstance(geom, MultiPolygon):
        return [g for g in geom.geoms if isinstance(g, Polygon) and g.area >= 1.0]
    if hasattr(geom, "geoms"):
        out: List[Polygon] = []
        for g in geom.geoms:
            out.extend(_extract_polygons_5186(g))
        return out
    return []


def compute_parcel_union_boundary(parcels: List[Dict[str, Any]]) -> Dict[str, Any]:
    """선택된 다수의 필지를 EPSG:5186에서 정밀 합집합(Union)하여 오목 형상과 내부 제척 홀(Hole)을 유지한 외곽선을 생성한다."""
    polys_5186: List[Polygon] = []
    for p in parcels or []:
        if not isinstance(p, dict) or p.get("selected") is False:
            continue
        ring_ll = _normalize_ring(p.get("coords") or p.get("coordinates") or [])
        if len(ring_ll) < 4:
            continue
        poly = _safe_polygon(_lonlat_ring_to_5186(ring_ll))
        if poly is not None:
            polys_5186.append(poly)

    if not polys_5186:
        return {
            "geometry_mode": "EMPTY",
            "polygons": [],
            "outer_ring_lonlat": [],
            "polygon_count": 0,
            "hole_count": 0,
            "union_area_sqm": 0.0,
            "convex_hull_area_sqm": 0.0,
            "concavity_ratio": 1.0,
            "vertex_count": 0,
            "center_lonlat": None,
            "bbox_lonlat": None,
        }

    # 미세 지적 틈새(sliver <= 0.7m) 병합 후 원위치 복원으로 내부 제척 홀(3m+) 보존
    buffered = [p.buffer(0.35, join_style=2) for p in polys_5186]
    merged = unary_union(buffered).buffer(-0.35, join_style=2)
    if not merged.is_valid:
        merged = make_valid(merged)

    parts = _extract_polygons_5186(merged)
    if not parts:
        # 극소 필지 폴백
        merged = unary_union(polys_5186)
        parts = _extract_polygons_5186(merged)

    parts.sort(key=lambda g: g.area, reverse=True)
    polygons_lonlat: List[List[List[List[float]]]] = []
    total_holes = 0
    total_vertices = 0
    union_area = 0.0

    for poly in parts:
        union_area += poly.area
        ext_ll = _5186_ring_to_lonlat(list(poly.exterior.coords))
        total_vertices += len(ext_ll)
        rings = [ext_ll]
        for interior in poly.interiors:
            if Polygon(interior).area >= 4.0:
                hole_ll = _5186_ring_to_lonlat(list(interior.coords))
                rings.append(hole_ll)
                total_holes += 1
                total_vertices += len(hole_ll)
        polygons_lonlat.append(rings)

    hull_area = unary_union(parts).convex_hull.area if parts else union_area
    concavity_ratio = round(union_area / max(1.0, hull_area), 4)
    outer_primary = polygons_lonlat[0][0] if polygons_lonlat else []

    all_lons = [pt[0] for poly_r in polygons_lonlat for r in poly_r for pt in r]
    all_lats = [pt[1] for poly_r in polygons_lonlat for r in poly_r for pt in r]
    bbox_ll = [min(all_lons), min(all_lats), max(all_lons), max(all_lats)] if all_lons else None
    center_ll = [round((bbox_ll[0] + bbox_ll[2]) / 2.0, 7), round((bbox_ll[1] + bbox_ll[3]) / 2.0, 7)] if bbox_ll else None

    return {
        "geometry_mode": "SHAPELY_EXACT_UNION",
        "polygons": polygons_lonlat,
        "outer_ring_lonlat": outer_primary,
        "polygon_count": len(polygons_lonlat),
        "hole_count": total_holes,
        "union_area_sqm": round(union_area, 2),
        "convex_hull_area_sqm": round(hull_area, 2),
        "concavity_ratio": concavity_ratio,
        "vertex_count": total_vertices,
        "center_lonlat": center_ll,
        "bbox_lonlat": bbox_ll,
    }


def clip_parcels_against_boundary(
    boundary_ring_lonlat: Any,
    parcels: List[Dict[str, Any]],
    holes_lonlat: Optional[List[Any]] = None,
    include_boundary: bool = True,
) -> Dict[str, Any]:
    """구역계 외곽선(+제척 홀)과 개별 필지의 EPSG:5186 교차 면적을 계산해 완전편입·분할편입·구역외를 정밀 판별한다."""
    shell_ll = _normalize_ring(boundary_ring_lonlat)
    if len(shell_ll) < 4:
        return {
            "parcels": parcels,
            "selected_count": sum(1 for p in parcels if p.get("selected") is not False),
            "full_inside_count": 0,
            "partial_split_count": 0,
            "total_clipped_area_sqm": 0.0,
            "total_original_area_sqm": 0.0,
            "boundary_area_sqm": 0.0,
        }

    shell_m = _lonlat_ring_to_5186(shell_ll)
    holes_m: List[List[Tuple[float, float]]] = []
    for h in holes_lonlat or []:
        h_ll = _normalize_ring(h)
        if len(h_ll) >= 4:
            holes_m.append(_lonlat_ring_to_5186(h_ll))

    try:
        boundary_poly = Polygon(shell=shell_m, holes=holes_m)
        if not boundary_poly.is_valid:
            v = make_valid(boundary_poly)
            boundary_poly = v if isinstance(v, Polygon) else boundary_poly.buffer(0)
    except Exception:
        return {
            "parcels": parcels,
            "selected_count": sum(1 for p in parcels if p.get("selected") is not False),
            "full_inside_count": 0,
            "partial_split_count": 0,
            "total_clipped_area_sqm": 0.0,
            "total_original_area_sqm": 0.0,
            "boundary_area_sqm": 0.0,
        }

    full_cnt = 0
    split_cnt = 0
    touch_only_cnt = 0
    outside_cnt = 0
    selected_cnt = 0
    total_clipped = 0.0
    total_orig = 0.0
    total_reg = 0.0
    reg_known_cnt = 0
    reg_missing_cnt = 0
    road_included_area = 0.0
    seen_road_keys = set()
    clipped_geoms: List[Any] = []

    for p in parcels or []:
        if not isinstance(p, dict):
            continue
        raw_reg = p.get("register_area_sqm")
        reg_area: Optional[float] = None
        if raw_reg is not None and float(raw_reg) > 0:
            reg_area = round(float(raw_reg), 1)
        elif float(p.get("parea") or 0.0) > 0:
            reg_area = round(float(p.get("parea")), 1)
        elif p.get("ledger_verified") and float(p.get("area") or 0.0) > 0:
            reg_area = round(float(p.get("area")), 1)
        p["register_area_sqm"] = reg_area

        orig_area = float(reg_area if reg_area else (p.get("original_area_sqm") or p.get("area") or 0.0))
        if orig_area > 0:
            p["original_area_sqm"] = round(orig_area, 1)

        is_road_parcel = (str(p.get("jimok") or "").strip() == "도") or bool(p.get("is_road"))
        road_key = str(p.get("pnu") or p.get("jibun") or p.get("addr") or id(p)).strip()

        ring_ll = _normalize_ring(p.get("coords") or p.get("coordinates") or [])
        parcel_poly = _safe_polygon(_lonlat_ring_to_5186(ring_ll)) if len(ring_ll) >= 4 else None
        if parcel_poly is None:
            p["split_mode"] = "FULL_INSIDE" if p.get("selected") else "OUTSIDE"
            p["overlap_ratio"] = 1.0 if p.get("selected") else 0.0
            p["included_area_sqm"] = round(orig_area, 1) if p.get("selected") else 0.0
            if p.get("selected"):
                if is_road_parcel and road_key in seen_road_keys:
                    p["road_duplicate_excluded"] = True
                    p["selected"] = False
                    p["included_area_sqm"] = 0.0
                    continue
                if is_road_parcel:
                    seen_road_keys.add(road_key)
                    road_included_area += p["included_area_sqm"]
                selected_cnt += 1
                total_clipped += p["included_area_sqm"]
                total_orig += orig_area
                if reg_area:
                    total_reg += reg_area
                    reg_known_cnt += 1
                else:
                    reg_missing_cnt += 1
            else:
                outside_cnt += 1
            continue

        try:
            inter = boundary_poly.intersection(parcel_poly)
            inter_area = float(inter.area)
        except Exception:
            inter = None
            inter_area = 0.0

        ratio = min(1.0, max(0.0, inter_area / max(1e-6, parcel_poly.area)))
        p["overlap_ratio"] = round(ratio, 4)

        touches_only = False
        if inter_area < 0.5:
            try:
                touches_only = (
                    inter_area > 0.0
                    or boundary_poly.touches(parcel_poly)
                    or (inter is not None and not inter.is_empty)
                )
            except Exception:
                touches_only = inter_area > 0.0

        if inter_area >= 0.5 and ratio >= 0.95:
            if is_road_parcel and road_key in seen_road_keys:
                p["split_mode"] = "FULL_INSIDE"
                p["is_boundary_parcel"] = False
                p["road_duplicate_excluded"] = True
                p["selected"] = False
                p["included_area_sqm"] = 0.0
                continue
            p["split_mode"] = "FULL_INSIDE"
            p["is_boundary_parcel"] = False
            p["selected"] = True
            inc_area = round(orig_area if orig_area > 0 else parcel_poly.area, 1)
            p["included_area_sqm"] = inc_area
            if is_road_parcel:
                seen_road_keys.add(road_key)
                road_included_area += inc_area
            full_cnt += 1
            selected_cnt += 1
            total_clipped += inc_area
            total_orig += orig_area
            if reg_area:
                total_reg += reg_area
                reg_known_cnt += 1
            else:
                reg_missing_cnt += 1
            if inter is not None and inter_area > 0:
                clipped_geoms.append(inter)
        elif inter_area >= 0.5 and ratio >= 0.05:
            p["split_mode"] = "PARTIAL_SPLIT"
            p["is_boundary_parcel"] = True
            base_for_split = orig_area if orig_area > 0 else parcel_poly.area
            inc_area = round(base_for_split * ratio, 1)
            p["included_area_sqm"] = inc_area
            if include_boundary:
                if is_road_parcel and road_key in seen_road_keys:
                    p["road_duplicate_excluded"] = True
                    p["selected"] = False
                    p["included_area_sqm"] = 0.0
                    continue
                p["selected"] = True
                note_base = str(p.get("note") or p.get("build_type") or "")
                split_tag = f" (분할편입 {ratio * 100.0:.1f}% · 원필지 {base_for_split:,.1f}㎡)"
                if "분할편입" not in note_base:
                    p["note"] = note_base + split_tag
                if is_road_parcel:
                    seen_road_keys.add(road_key)
                    road_included_area += inc_area
                split_cnt += 1
                selected_cnt += 1
                total_clipped += inc_area
                total_orig += orig_area
                if reg_area:
                    total_reg += round(reg_area * ratio, 1)
                    reg_known_cnt += 1
                else:
                    reg_missing_cnt += 1
                if inter is not None and inter_area > 0:
                    clipped_geoms.append(inter)
            else:
                p["selected"] = False
        elif touches_only or inter_area > 0.0:
            p["split_mode"] = "TOUCH_ONLY"
            p["is_boundary_parcel"] = False
            p["selected"] = False
            p["included_area_sqm"] = 0.0
            touch_only_cnt += 1
        else:
            p["split_mode"] = "OUTSIDE"
            p["is_boundary_parcel"] = False
            p["selected"] = False
            p["included_area_sqm"] = 0.0
            outside_cnt += 1

    boundary_area_val = float(boundary_poly.area)
    if clipped_geoms:
        try:
            covered_union = unary_union(clipped_geoms)
            covered_area = float(covered_union.area)
            geom_sum = sum(float(g.area) for g in clipped_geoms)
            overlap_area = round(max(0.0, geom_sum - covered_area), 1)
            uncovered_area = round(max(0.0, boundary_area_val - covered_area), 1)
        except Exception:
            overlap_area = 0.0
            uncovered_area = round(max(0.0, boundary_area_val - total_clipped), 1)
    else:
        overlap_area = 0.0
        uncovered_area = round(max(0.0, boundary_area_val), 1)

    return {
        "parcels": parcels,
        "selected_count": selected_cnt,
        "full_inside_count": full_cnt,
        "partial_split_count": split_cnt,
        "touch_only_count": touch_only_cnt,
        "outside_count": outside_cnt,
        "total_clipped_area_sqm": round(total_clipped, 1),
        "total_original_area_sqm": round(total_orig, 1),
        "total_register_area_sqm": round(total_reg, 1) if reg_known_cnt > 0 else None,
        "register_known_count": reg_known_cnt,
        "register_missing_count": reg_missing_cnt,
        "road_included_area_sqm": round(road_included_area, 1),
        "uncovered_area_sqm": uncovered_area,
        "overlap_area_sqm": overlap_area,
        "boundary_area_sqm": round(boundary_area_val, 1),
    }


def build_vworld_wfs_grid_bboxes(
    min_lng: float,
    min_lat: float,
    max_lng: float,
    max_lat: float,
    max_span_deg: float = 0.0028,
    max_grid: int = 4,
) -> List[str]:
    """300필지 제한 초과를 방지하기 위해 대형 구역의 BBox를 최대 4×4 격자로 분할해 WFS BOX 리스트를 반환한다."""
    span_x = max(1e-6, max_lng - min_lng)
    span_y = max(1e-6, max_lat - min_lat)
    nx = min(max_grid, max(1, int(math.ceil(span_x / max_span_deg))))
    ny = min(max_grid, max(1, int(math.ceil(span_y / max_span_deg))))
    step_x = span_x / nx
    step_y = span_y / ny
    bboxes: List[str] = []
    for ix in range(nx):
        for iy in range(ny):
            x0 = min_lng + ix * step_x
            y0 = min_lat + iy * step_y
            x1 = min_lng + (ix + 1) * step_x
            y1 = min_lat + (iy + 1) * step_y
            bboxes.append(f"{x0:.7f},{y0:.7f},{x1:.7f},{y1:.7f}")
    return bboxes


def _detect_dxf_crs(pts: List[Tuple[float, float]], crs_hint: str = "AUTO") -> str:
    hint = str(crs_hint or "AUTO").strip().upper()
    if hint in ("EPSG:4326", "EPSG:5186", "EPSG:5174", "EPSG:5179"):
        return hint
    if not pts:
        return "EPSG:5186"
    xs = [p[0] for p in pts]
    ys = [p[1] for p in pts]
    avg_x = sum(xs) / len(xs)
    avg_y = sum(ys) / len(ys)
    span_x = max(xs) - min(xs)
    span_y = max(ys) - min(ys)

    if 124.0 <= avg_x <= 132.0 and 33.0 <= avg_y <= 39.0:
        return "EPSG:4326"
    if 850000.0 <= avg_x <= 1250000.0 and 1400000.0 <= avg_y <= 2150000.0:
        return "EPSG:5179"
    if 100000.0 <= avg_x <= 350000.0:
        if 480000.0 <= avg_y <= 700000.0:
            return "EPSG:5186"
        if 350000.0 <= avg_y < 480000.0:
            return "EPSG:5174"
    if span_x > 2500.0 or span_y > 2500.0:
        return "LOCAL_MM"
    return "LOCAL_METERS"


def _dxf_ring_to_5186(
    pts: List[Tuple[float, float]],
    detected_crs: str,
    anchor_lonlat: Tuple[float, float],
    origin_xy: Tuple[float, float],
) -> List[Tuple[float, float]]:
    if detected_crs == "EPSG:5186":
        out = [(float(x), float(y)) for x, y in pts]
    elif detected_crs == "EPSG:4326":
        tr = _get_transformer("EPSG:4326", "EPSG:5186")
        out = [tr.transform(x, y) for x, y in pts]
    elif detected_crs in ("EPSG:5174", "EPSG:5179"):
        tr = _get_transformer(detected_crs, "EPSG:5186")
        out = [tr.transform(x, y) for x, y in pts]
    else:
        scale = 0.001 if detected_crs == "LOCAL_MM" else 1.0
        tr = _get_transformer("EPSG:4326", "EPSG:5186")
        ax, ay = tr.transform(anchor_lonlat[0], anchor_lonlat[1])
        ox, oy = origin_xy
        out = [(ax + (x - ox) * scale, ay + (y - oy) * scale) for x, y in pts]
    if len(out) >= 3 and (out[0][0] != out[-1][0] or out[0][1] != out[-1][1]):
        out.append(out[0])
    return out


def parse_dxf_boundary_bytes(
    file_bytes: bytes,
    file_name: str = "",
    crs_hint: str = "AUTO",
    anchor_lonlat: Optional[Tuple[float, float]] = None,
) -> Dict[str, Any]:
    """실제 CAD(.DXF) 파일의 LWPOLYLINE/POLYLINE/SPLINE 벡터 좌표를 파싱해 EPSG:4326 구역계와 실측 면적을 반환한다."""
    text_data: Optional[str] = None
    for enc in ("utf-8", "cp949", "euc-kr", "latin1"):
        try:
            text_data = file_bytes.decode(enc)
            break
        except Exception:
            continue
    if text_data is None:
        return {"ok": False, "error": "DXF 텍스트 디코딩 실패"}

    doc = ezdxf.read(io.StringIO(text_data))
    msp = doc.modelspace()
    anchor = anchor_lonlat or (126.9780, 37.5665)

    raw_entities: List[Dict[str, Any]] = []
    all_raw_pts: List[Tuple[float, float]] = []

    for ent in msp:
        etype = ent.dxftype()
        layer = str(getattr(ent.dxf, "layer", "0") or "0")
        pts: List[Tuple[float, float]] = []
        is_closed = False

        if etype == "LWPOLYLINE":
            is_closed = bool(getattr(ent, "closed", False))
            pts = [(float(p[0]), float(p[1])) for p in ent.get_points("xy")]
        elif etype == "POLYLINE":
            is_closed = bool(getattr(ent, "is_closed", False))
            pts = [(float(v.dxf.location.x), float(v.dxf.location.y)) for v in ent.vertices]
        elif etype == "SPLINE":
            try:
                pts = [(float(p.x), float(p.y)) for p in ent.flattening(distance=0.2)]
                is_closed = len(pts) >= 3
            except Exception:
                pts = []

        if len(pts) >= 3:
            dist_ends = math.hypot(pts[0][0] - pts[-1][0], pts[0][1] - pts[-1][1])
            if is_closed or dist_ends <= 1.0 or etype == "SPLINE":
                raw_entities.append({"layer": layer, "pts": pts})
                all_raw_pts.extend(pts)

    if not raw_entities:
        return {"ok": False, "error": "DXF 모델스페이스에서 닫힌 폴리선(LWPOLYLINE/POLYLINE)을 찾지 못했습니다."}

    detected_crs = _detect_dxf_crs(all_raw_pts, crs_hint=crs_hint)
    ox = sum(p[0] for p in all_raw_pts) / len(all_raw_pts)
    oy = sum(p[1] for p in all_raw_pts) / len(all_raw_pts)

    layer_summary: Dict[str, Dict[str, Any]] = {}
    zone_polys: List[Tuple[str, Polygon]] = []
    road_area_sqm = 0.0
    park_area_sqm = 0.0

    for item in raw_entities:
        ring_m = _dxf_ring_to_5186(item["pts"], detected_crs, anchor, (ox, oy))
        poly = _safe_polygon(ring_m)
        if poly is None:
            continue
        lay_up = item["layer"].upper()
        ls = layer_summary.setdefault(item["layer"], {"count": 0, "area_sqm": 0.0})
        ls["count"] += 1
        ls["area_sqm"] = round(ls["area_sqm"] + poly.area, 2)

        if any(k in lay_up for k in ("SETBACK", "한계", "PARCEL", "필지", "TITLE", "LEGEND", "BLDG", "건물")):
            continue
        if any(k in lay_up for k in ("ROAD", "도로", "기부")):
            road_area_sqm += poly.area
            continue
        if any(k in lay_up for k in ("PARK", "GREEN", "공원", "녹지")):
            park_area_sqm += poly.area
            continue
        zone_polys.append((item["layer"], poly))

    if not zone_polys:
        # 레이어 분류가 안 된 경우 전체 중 최대 면적 폴리곤을 구역계로 채택
        for item in raw_entities:
            poly = _safe_polygon(_dxf_ring_to_5186(item["pts"], detected_crs, anchor, (ox, oy)))
            if poly is not None:
                zone_polys.append((item["layer"], poly))

    zone_polys.sort(key=lambda x: x[1].area, reverse=True)
    primary_layer, primary_poly = zone_polys[0]
    # 동일 레이어 내 구역계 내 외곽+홀 또는 분리 구역이 있으면 통합
    same_layer_polys = [p for lay, p in zone_polys if lay == primary_layer]
    if len(same_layer_polys) > 1:
        # 외곽 링 안에 다른 폴리곤이 완전히 포함되면 제척 홀로 간주
        outer = max(same_layer_polys, key=lambda g: g.area)
        holes = [g for g in same_layer_polys if g is not outer and outer.contains(g.representative_point())]
        if holes:
            union_holes = unary_union(holes)
            diff_poly = outer.difference(union_holes)
            merged_parts = _extract_polygons_5186(diff_poly) or [outer]
        else:
            merged_parts = _extract_polygons_5186(unary_union(same_layer_polys)) or [outer]
    else:
        merged_parts = [primary_poly]

    boundary_polygons_ll: List[List[List[List[float]]]] = []
    gross_area = 0.0
    for mp in merged_parts:
        gross_area += mp.area
        rings = [_5186_ring_to_lonlat(list(mp.exterior.coords))]
        for interior in mp.interiors:
            if Polygon(interior).area >= 4.0:
                rings.append(_5186_ring_to_lonlat(list(interior.coords)))
        boundary_polygons_ll.append(rings)

    outer_ll = boundary_polygons_ll[0][0] if boundary_polygons_ll else []
    donation_sqm = round(road_area_sqm + park_area_sqm, 2) if (road_area_sqm + park_area_sqm) > 0 else round(gross_area * 0.115, 2)
    apt_site_sqm = round(max(0.0, gross_area - donation_sqm), 2)

    all_lons = [pt[0] for pr in boundary_polygons_ll for r in pr for pt in r]
    all_lats = [pt[1] for pr in boundary_polygons_ll for r in pr for pt in r]
    center_ll = [round((min(all_lons) + max(all_lons)) / 2.0, 7), round((min(all_lats) + max(all_lats)) / 2.0, 7)] if all_lons else list(anchor)

    return {
        "ok": True,
        "file_name": file_name,
        "detected_crs": detected_crs,
        "primary_layer": primary_layer,
        "boundary_polygons": boundary_polygons_ll,
        "outer_ring_lonlat": outer_ll,
        "center_lonlat": center_ll,
        "gross_site_area": round(gross_area, 2),
        "donation_area_sqm": donation_sqm,
        "apartment_site_area_sqm": apt_site_sqm,
        "road_layer_area_sqm": round(road_area_sqm, 2),
        "park_layer_area_sqm": round(park_area_sqm, 2),
        "layer_summary": layer_summary,
    }


def _normalize_boundary_polygons_5186(boundary_polygons: Any) -> Tuple[List[Polygon], List[List[Tuple[float, float]]]]:
    """[[[outer], [hole]...], ...], [[outer], [hole]...], [[lng, lat], ...] 입력을 EPSG:5186 Polygon 리스트로 정규화한다."""
    norm_polys = boundary_polygons or []
    if (
        norm_polys
        and isinstance(norm_polys[0], (list, tuple))
        and len(norm_polys[0]) >= 2
        and isinstance(norm_polys[0][0], (int, float))
    ):
        norm_polys = [[norm_polys]]
    elif (
        norm_polys
        and isinstance(norm_polys[0], (list, tuple))
        and norm_polys[0]
        and isinstance(norm_polys[0][0], (list, tuple))
        and len(norm_polys[0][0]) >= 2
        and isinstance(norm_polys[0][0][0], (int, float))
    ):
        norm_polys = [norm_polys]

    zone_polys_m: List[Polygon] = []
    outer_rings_m: List[List[Tuple[float, float]]] = []
    for poly_rings in norm_polys:
        if not poly_rings:
            continue
        outer_ll = _normalize_ring(poly_rings[0])
        if len(outer_ll) < 4:
            continue
        outer_m = _lonlat_ring_to_5186(outer_ll)
        outer_rings_m.append(outer_m)
        holes_m: List[List[Tuple[float, float]]] = []
        for hr in poly_rings[1:]:
            h_ll = _normalize_ring(hr)
            if len(h_ll) >= 4:
                holes_m.append(_lonlat_ring_to_5186(h_ll))
        try:
            zp = Polygon(shell=outer_m, holes=holes_m)
            if not zp.is_valid:
                zp = make_valid(zp)
            zone_polys_m.extend(_extract_polygons_5186(zp))
        except Exception:
            continue
    return zone_polys_m, outer_rings_m


def _polys_5186_to_lonlat_rings(polys_m: List[Polygon]) -> List[List[List[List[float]]]]:
    out: List[List[List[List[float]]]] = []
    for poly in polys_m or []:
        if not isinstance(poly, Polygon) or poly.area < 1.0:
            continue
        rings = [_5186_ring_to_lonlat(list(poly.exterior.coords))]
        for interior in poly.interiors:
            if Polygon(interior).area >= 2.0:
                rings.append(_5186_ring_to_lonlat(list(interior.coords)))
        out.append(rings)
    return out


def _carve_edge_strip_5186(zone_geom: Any, target_area: float, edge: str) -> Any:
    """구역계 한 변(SOUTH/NORTH/EAST/WEST)에서 목표 면적에 해당하는 띠 영역을 이진탐색으로 절단한다."""
    if zone_geom is None or zone_geom.is_empty or target_area <= 0.5:
        return Polygon()
    minx, miny, maxx, maxy = zone_geom.bounds
    span_x = max(1.0, maxx - minx)
    span_y = max(1.0, maxy - miny)
    edge_u = str(edge or "SOUTH").strip().upper()

    def _clip_box(t: float) -> Any:
        if edge_u == "NORTH":
            return box(minx - 1.0, maxy - t * span_y, maxx + 1.0, maxy + 1.0)
        if edge_u == "EAST":
            return box(maxx - t * span_x, miny - 1.0, maxx + 1.0, maxy + 1.0)
        if edge_u == "WEST":
            return box(minx - 1.0, miny - 1.0, minx + t * span_x, maxy + 1.0)
        # SOUTH default
        return box(minx - 1.0, miny - 1.0, maxx + 1.0, miny + t * span_y)

    lo, hi = 0.0, 1.0
    best_geom = Polygon()
    best_diff = float("inf")
    for _ in range(28):
        mid = (lo + hi) * 0.5
        cand = zone_geom.intersection(_clip_box(mid))
        a = float(cand.area) if (cand is not None and not cand.is_empty) else 0.0
        diff = abs(a - target_area)
        if diff < best_diff:
            best_diff = diff
            best_geom = cand
        if a < target_area:
            lo = mid
        else:
            hi = mid
    if best_geom is not None and not best_geom.is_valid:
        best_geom = make_valid(best_geom)
    return best_geom


def _carve_corner_park_5186(rem_geom: Any, target_area: float, corner: str) -> Any:
    """남은 구역 모서리(NE/NW/SE/SW)에서 목표 면적에 해당하는 공원 획지를 이진탐색으로 절단한다."""
    if rem_geom is None or rem_geom.is_empty or target_area <= 0.5:
        return Polygon()
    minx, miny, maxx, maxy = rem_geom.bounds
    span_x = max(1.0, maxx - minx)
    span_y = max(1.0, maxy - miny)
    c_u = str(corner or "NE").strip().upper()

    def _corner_box(t: float) -> Any:
        # 0.02 ~ 1.0 범위로 정방형에 가깝게 모서리 확장하여 소형·대형 소공원 모두 정밀 절단
        w = max(2.0, span_x * (0.02 + 0.98 * t))
        h = max(2.0, span_y * (0.02 + 0.98 * t))
        if c_u == "NW":
            return box(minx - 1.0, maxy - h, minx + w, maxy + 1.0)
        if c_u == "SE":
            return box(maxx - w, miny - 1.0, maxx + 1.0, miny + h)
        if c_u == "SW":
            return box(minx - 1.0, miny - 1.0, minx + w, miny + h)
        # NE default
        return box(maxx - w, maxy - h, maxx + 1.0, maxy + 1.0)

    lo, hi = 0.0, 1.0
    best_geom = Polygon()
    best_diff = float("inf")
    for _ in range(28):
        mid = (lo + hi) * 0.5
        cand = rem_geom.intersection(_corner_box(mid))
        a = float(cand.area) if (cand is not None and not cand.is_empty) else 0.0
        diff = abs(a - target_area)
        if diff < best_diff:
            best_diff = diff
            best_geom = cand
        if a < target_area:
            lo = mid
        else:
            hi = mid
    if best_geom is not None and not best_geom.is_valid:
        best_geom = make_valid(best_geom)
    return best_geom


def partition_land_use_subzones(
    boundary_polygons: Any,
    road_area_sqm: float = 0.0,
    park_area_sqm: float = 0.0,
    road_edge: str = "SOUTH",
    park_corner: str = "NE",
) -> Dict[str, Any]:
    """확정 구역계(EPSG:5186) 내부를 도로확폭(기부채납) · 소공원(기부채납) · 공동주택 순부지 획지로 정밀 분할한다."""
    zone_polys_m, _ = _normalize_boundary_polygons_5186(boundary_polygons)
    if not zone_polys_m:
        return {"ok": False, "error": "유효한 구역계 폴리곤이 없습니다."}

    zone_union = unary_union(zone_polys_m)
    if not zone_union.is_valid:
        zone_union = make_valid(zone_union)
    gross_area = float(zone_union.area)
    if gross_area < 5.0:
        return {"ok": False, "error": "구역계 면적이 너무 작습니다."}

    target_road = max(0.0, min(gross_area * 0.45, float(road_area_sqm or 0.0)))
    road_geom = _carve_edge_strip_5186(zone_union, target_road, road_edge) if target_road > 1.0 else Polygon()
    rem_after_road = zone_union.difference(road_geom) if not road_geom.is_empty else zone_union
    if not rem_after_road.is_valid:
        rem_after_road = make_valid(rem_after_road)

    rem_area = float(rem_after_road.area)
    target_park = max(0.0, min(rem_area * 0.45, float(park_area_sqm or 0.0)))
    park_geom = _carve_corner_park_5186(rem_after_road, target_park, park_corner) if target_park > 1.0 else Polygon()
    housing_geom = rem_after_road.difference(park_geom) if not park_geom.is_empty else rem_after_road
    if not housing_geom.is_valid:
        housing_geom = make_valid(housing_geom)

    road_polys = _extract_polygons_5186(road_geom)
    park_polys = _extract_polygons_5186(park_geom)
    housing_polys = _extract_polygons_5186(housing_geom)

    actual_road = sum(p.area for p in road_polys)
    actual_park = sum(p.area for p in park_polys)
    actual_housing = sum(p.area for p in housing_polys)
    total_don = actual_road + actual_park
    don_pct = round((total_don / max(1.0, gross_area)) * 100.0, 2)

    return {
        "ok": True,
        "road_edge": str(road_edge or "SOUTH").strip().upper(),
        "park_corner": str(park_corner or "NE").strip().upper(),
        "gross_area_sqm": round(gross_area, 2),
        "road_area_sqm": round(actual_road, 2),
        "park_area_sqm": round(actual_park, 2),
        "housing_site_area_sqm": round(actual_housing, 2),
        "total_donation_sqm": round(total_don, 2),
        "donation_ratio_pct": don_pct,
        "subzones": {
            "road": {
                "code": "ROAD_WIDENING",
                "label": "도로확폭(기부채납)",
                "color": "#f59e0b",
                "area_sqm": round(actual_road, 2),
                "ratio_pct": round((actual_road / max(1.0, gross_area)) * 100.0, 2),
                "polygons": _polys_5186_to_lonlat_rings(road_polys),
            },
            "park": {
                "code": "PARK",
                "label": "소공원(기부채납)",
                "color": "#16a34a",
                "area_sqm": round(actual_park, 2),
                "ratio_pct": round((actual_park / max(1.0, gross_area)) * 100.0, 2),
                "polygons": _polys_5186_to_lonlat_rings(park_polys),
            },
            "housing_site": {
                "code": "HOUSING_SITE",
                "label": "공동주택 획지(순부지)",
                "color": "#0066cc",
                "area_sqm": round(actual_housing, 2),
                "ratio_pct": round((actual_housing / max(1.0, gross_area)) * 100.0, 2),
                "polygons": _polys_5186_to_lonlat_rings(housing_polys),
            },
        },
    }


def _polygon_to_svg_path(poly_m: Polygon, to_svg_pt: Any) -> str:
    parts: List[str] = []
    ext = list(poly_m.exterior.coords)
    if len(ext) >= 4:
        pts_str = " ".join(
            f"{'M' if idx == 0 else 'L'}{to_svg_pt(x, y)[0]:.2f},{to_svg_pt(x, y)[1]:.2f}"
            for idx, (x, y) in enumerate(ext[:-1])
        )
        parts.append(pts_str + " Z")
    for hole in poly_m.interiors:
        hc = list(hole.coords)
        if len(hc) >= 4:
            h_str = " ".join(
                f"{'M' if idx == 0 else 'L'}{to_svg_pt(x, y)[0]:.2f},{to_svg_pt(x, y)[1]:.2f}"
                for idx, (x, y) in enumerate(hc[:-1])
            )
            parts.append(h_str + " Z")
    return " ".join(parts)


def render_zone_plate_svg(
    boundary_polygons: Any = None,
    parcels: Optional[List[Dict[str, Any]]] = None,
    subzones: Optional[Dict[str, Any]] = None,
    address: str = "",
    meta: Optional[Dict[str, Any]] = None,
    width: int = 760,
    height: int = 440,
) -> str:
    """EPSG:5186 구역계 · 개별 필지 · 토지이용 구획 · 3m 건축한계선 · 방위표 · 축척바가 담긴 A4 인쇄용 벡터 SVG 도판을 생성한다."""
    meta_dict = meta if isinstance(meta, dict) else {}
    w = max(480, min(1400, int(width or 760)))
    h = max(320, min(1000, int(height or 440)))

    zone_polys_m, _ = _normalize_boundary_polygons_5186(boundary_polygons)
    is_schematic_fallback = False

    # 구역계 미지정 시 메타 면적 기반 개략 도판 자동 생성 (A4 도판 공백 방지)
    if not zone_polys_m:
        is_schematic_fallback = True
        gross_m2 = max(1000.0, float(meta_dict.get("gross_site_area") or 12000.0))
        side_w = math.sqrt(gross_m2 * 1.35)
        side_h = gross_m2 / side_w
        cx, cy = 200000.0, 550000.0
        synth_poly = box(cx - side_w * 0.5, cy - side_h * 0.5, cx + side_w * 0.5, cy + side_h * 0.5)
        zone_polys_m = [synth_poly]
        if not subzones:
            road_a = float(meta_dict.get("donation_road_sqm") or meta_dict.get("donation_area_sqm") or gross_m2 * 0.08)
            park_a = float(meta_dict.get("donation_park_sqm") or gross_m2 * 0.04)
            synth_part = partition_land_use_subzones(
                _polys_5186_to_lonlat_rings([synth_poly]),
                road_area_sqm=road_a,
                park_area_sqm=park_a,
                road_edge=str(meta_dict.get("road_edge") or "SOUTH"),
                park_corner=str(meta_dict.get("park_corner") or "NE"),
            )
            if synth_part.get("ok"):
                subzones = synth_part.get("subzones")

    zone_union = unary_union(zone_polys_m)
    minx, miny, maxx, maxy = zone_union.bounds
    span_x = max(10.0, maxx - minx)
    span_y = max(10.0, maxy - miny)

    pad_top, pad_bottom, pad_left, pad_right = 54.0, 58.0, 36.0, 36.0
    draw_w = max(120.0, w - pad_left - pad_right)
    draw_h = max(120.0, h - pad_top - pad_bottom)
    scale = min(draw_w / span_x, draw_h / span_y) * 0.92
    ox = pad_left + (draw_w - span_x * scale) * 0.5
    oy = pad_top + (draw_h - span_y * scale) * 0.5

    def _to_svg(xm: float, ym: float) -> Tuple[float, float]:
        sx = ox + (xm - minx) * scale
        sy = oy + (maxy - ym) * scale  # Y축 반전 (북쪽 상단)
        return (sx, sy)

    svg_elems: List[str] = [
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}" width="100%" style="max-width:{w}px; height:auto; display:block; background:#ffffff; border:1px solid #cbd5e1; border-radius:8px; font-family:Pretendard, -apple-system, sans-serif;">',
        f'<rect x="0" y="0" width="{w}" height="{h}" fill="#ffffff" />',
        f'<rect x="0" y="0" width="{w}" height="42" fill="#f8fafc" />',
        f'<line x1="0" y1="42" x2="{w}" y2="42" stroke="#cbd5e1" stroke-width="1" />',
    ]

    gross_area_disp = round(float(zone_union.area), 1)
    hole_cnt = sum(len(list(p.interiors)) for p in zone_polys_m)
    title_addr = address or str(meta_dict.get("address") or "도시정비 사업예정구역")
    title_mode = "개략 토지이용 도판" if is_schematic_fallback else f"실측 구역계 벡터 도판 · 제척홀 {hole_cnt}개"
    svg_elems.append(
        f'<text x="16" y="19" font-size="13" font-weight="800" fill="#0f172a">{_xml_escape(title_addr)} — {_xml_escape(title_mode)}</text>'
    )
    svg_elems.append(
        f'<text x="16" y="34" font-size="10.5" fill="#475569">구역면적 {gross_area_disp:,.1f}㎡ · EPSG:5186 실측 투영 (방위 북측 상단)</text>'
    )

    # 1) 개별 필지 렌더링 (노후 적격/신축 제척/국공유지)
    for p in parcels or []:
        if not isinstance(p, dict) or p.get("selected") is False:
            continue
        ring_ll = _normalize_ring(p.get("coords") or p.get("coordinates") or [])
        if len(ring_ll) < 4:
            continue
        poly_m = _safe_polygon(_lonlat_ring_to_5186(ring_ll))
        if poly_m is None:
            continue
        is_pub = bool(p.get("is_public")) or str(p.get("jimok") or "") in ("도", "구", "하", "공", "철")
        is_old = p.get("is_old") if p.get("is_old") is not None else ("노후" in str(p.get("build_type") or "") or float(p.get("elapsed_years") or 0) >= 20)
        if is_pub:
            fill_c, stroke_c = "#e2e8f0", "#94a3b8"
        elif is_old:
            fill_c, stroke_c = "#fecaca", "#ef4444"
        else:
            fill_c, stroke_c = "#bfdbfe", "#3b82f6"
        d_attr = _polygon_to_svg_path(poly_m, _to_svg)
        if d_attr:
            svg_elems.append(
                f'<path d="{d_attr}" fill="{fill_c}" fill-opacity="0.55" stroke="{stroke_c}" stroke-width="0.7" fill-rule="evenodd" />'
            )

    # 2) 토지이용계획 구획 (도로확폭 · 소공원 · 공동주택 획지)
    sz_dict = (subzones.get("subzones") if isinstance(subzones, dict) and "subzones" in subzones else subzones) or {}
    sz_styles = [
        ("housing_site", "#0066cc", 0.12, "#0066cc", "4,3", "공동주택 획지"),
        ("road", "#f59e0b", 0.45, "#b45309", "", "도로확폭"),
        ("park", "#16a34a", 0.45, "#15803d", "", "소공원"),
    ]
    for key, f_col, f_op, s_col, dash, fallback_lbl in sz_styles:
        item = sz_dict.get(key)
        if not isinstance(item, dict):
            continue
        sz_polys_m, _ = _normalize_boundary_polygons_5186(item.get("polygons") or [])
        if not sz_polys_m:
            continue
        dash_attr = f' stroke-dasharray="{dash}"' if dash else ""
        largest_p = max(sz_polys_m, key=lambda g: g.area)
        for sp in sz_polys_m:
            d_attr = _polygon_to_svg_path(sp, _to_svg)
            if d_attr:
                svg_elems.append(
                    f'<path d="{d_attr}" fill="{f_col}" fill-opacity="{f_op}" stroke="{s_col}" stroke-width="1.4"{dash_attr} fill-rule="evenodd" />'
                )
        rp = largest_p.representative_point()
        lx, ly = _to_svg(rp.x, rp.y)
        area_v = float(item.get("area_sqm") or largest_p.area)
        lbl_txt = f"{fallback_lbl} {area_v:,.0f}㎡"
        svg_elems.append(
            f'<rect x="{lx - 46:.1f}" y="{ly - 9:.1f}" width="92" height="16" rx="4" fill="#ffffff" fill-opacity="0.88" stroke="{s_col}" stroke-width="0.7" />'
        )
        svg_elems.append(
            f'<text x="{lx:.1f}" y="{ly + 2.5:.1f}" font-size="9.5" font-weight="800" fill="{s_col}" text-anchor="middle">{_xml_escape(lbl_txt)}</text>'
        )

    # 3) 3m 건축한계선
    for zp in zone_polys_m:
        sb = zp.buffer(-3.0, join_style=2)
        for sbp in _extract_polygons_5186(sb):
            d_sb = _polygon_to_svg_path(sbp, _to_svg)
            if d_sb:
                svg_elems.append(
                    f'<path d="{d_sb}" fill="none" stroke="#16a34a" stroke-width="1.1" stroke-dasharray="5,3" fill-rule="evenodd" />'
                )

    # 4) 구역계 외곽선 (+ 제척 홀)
    for zp in zone_polys_m:
        d_z = _polygon_to_svg_path(zp, _to_svg)
        if d_z:
            svg_elems.append(
                f'<path d="{d_z}" fill="none" stroke="#dc2626" stroke-width="2.4" fill-rule="evenodd" />'
            )

    # 5) 우상단 방위표 (N)
    nx_pos, ny_pos = w - 34, 76
    svg_elems.append(f'<circle cx="{nx_pos}" cy="{ny_pos}" r="16" fill="#ffffff" fill-opacity="0.9" stroke="#334155" stroke-width="1" />')
    svg_elems.append(f'<polygon points="{nx_pos},{ny_pos - 12} {nx_pos - 5},{ny_pos + 3} {nx_pos},{ny_pos - 1} {nx_pos + 5},{ny_pos + 3}" fill="#dc2626" />')
    svg_elems.append(f'<text x="{nx_pos}" y="{ny_pos + 12}" font-size="9" font-weight="800" fill="#0f172a" text-anchor="middle">N</text>')

    # 6) 좌하단 실측 축척바 (Scale Bar)
    bar_candidates_m = [500, 200, 100, 50, 25, 20, 10, 5]
    chosen_m = 50
    for cand in bar_candidates_m:
        px_len = cand * scale
        if 48.0 <= px_len <= 140.0:
            chosen_m = cand
            break
    bar_px = max(30.0, chosen_m * scale)
    bx, by = 18, h - 38
    svg_elems.append(f'<rect x="{bx}" y="{by}" width="{bar_px:.1f}" height="5" fill="#0f172a" />')
    svg_elems.append(f'<rect x="{bx}" y="{by}" width="{bar_px * 0.5:.1f}" height="5" fill="#ffffff" stroke="#0f172a" stroke-width="1" />')
    svg_elems.append(f'<text x="{bx}" y="{by - 4}" font-size="9.5" font-weight="700" fill="#0f172a">0</text>')
    svg_elems.append(f'<text x="{bx + bar_px:.1f}" y="{by - 4}" font-size="9.5" font-weight="700" fill="#0f172a" text-anchor="middle">{chosen_m}m</text>')

    # 7) 하단 범례 바
    ly_bar = h - 22
    svg_elems.append(f'<rect x="0" y="{ly_bar - 4}" width="{w}" height="26" fill="#f8fafc" />')
    svg_elems.append(f'<line x1="0" y1="{ly_bar - 4}" x2="{w}" y2="{ly_bar - 4}" stroke="#e2e8f0" stroke-width="1" />')
    legend_items = [
        ("#dc2626", "확정 구역계"),
        ("#16a34a", "3m 한계선/소공원"),
        ("#f59e0b", "도로확폭(기부채납)"),
        ("#0066cc", "공동주택 순부지"),
        ("#fecaca", "노후 적격"),
        ("#bfdbfe", "신축 제척"),
        ("#e2e8f0", "국공유지"),
    ]
    lx_cur = 14
    for col, txt in legend_items:
        svg_elems.append(f'<rect x="{lx_cur}" y="{ly_bar + 3}" width="10" height="10" rx="2" fill="{col}" stroke="#64748b" stroke-width="0.6" />')
        svg_elems.append(f'<text x="{lx_cur + 14}" y="{ly_bar + 12}" font-size="9.5" fill="#334155">{_xml_escape(txt)}</text>')
        lx_cur += 14 + len(txt) * 8 + 14

    svg_elems.append("</svg>")
    return "\n".join(svg_elems)


def export_zone_boundary_to_dxf_bytes(
    boundary_polygons: List[Any],
    parcels: Optional[List[Dict[str, Any]]] = None,
    address: str = "",
    crs: str = "EPSG:5186",
    setback_m: float = 3.0,
    subzones: Optional[Dict[str, Any]] = None,
) -> bytes:
    """확정 구역계(외곽선+제척 홀), 사유지/국공유지 지적선, 3m 건축한계선, 토지이용 구획(도로/공원/획지), 주기를 8개 레이어 DXF(R2010, 미터)로 내보낸다."""
    doc = ezdxf.new("R2010")
    doc.header["$INSUNITS"] = 6  # Meters
    msp = doc.modelspace()

    layers_spec = [
        ("01_ZONE_BOUNDARY", 1),
        ("02_PARCELS_PRIVATE", 5),
        ("03_PARCELS_PUBLIC", 2),
        ("04_BUILDING_SETBACK_3M", 3),
        ("05_TITLE_LEGEND", 7),
        ("06_SUBZONE_ROAD", 30),
        ("07_SUBZONE_PARK", 3),
        ("08_SUBZONE_HOUSING", 4),
    ]
    for lname, color_idx in layers_spec:
        if lname not in doc.layers:
            doc.layers.add(lname, color=color_idx)

    zone_polys_m: List[Polygon] = []
    # boundary_polygons 형태 정규화: [[[outer], [hole], ...], ...] 또는 [[lng, lat], ...]
    norm_polys = boundary_polygons or []
    if norm_polys and isinstance(norm_polys[0], (list, tuple)) and len(norm_polys[0]) >= 2 and isinstance(norm_polys[0][0], (int, float)):
        norm_polys = [[norm_polys]]
    elif norm_polys and isinstance(norm_polys[0], (list, tuple)) and norm_polys[0] and isinstance(norm_polys[0][0], (list, tuple)) and len(norm_polys[0][0]) >= 2 and isinstance(norm_polys[0][0][0], (int, float)):
        norm_polys = [norm_polys]

    for poly_rings in norm_polys:
        if not poly_rings:
            continue
        outer_ll = _normalize_ring(poly_rings[0])
        if len(outer_ll) < 4:
            continue
        outer_m = _lonlat_ring_to_5186(outer_ll)
        msp.add_lwpolyline(outer_m[:-1], close=True, dxfattribs={"layer": "01_ZONE_BOUNDARY", "const_width": 0.4})

        holes_m: List[List[Tuple[float, float]]] = []
        for hr in poly_rings[1:]:
            h_ll = _normalize_ring(hr)
            if len(h_ll) >= 4:
                hm = _lonlat_ring_to_5186(h_ll)
                holes_m.append(hm)
                msp.add_lwpolyline(hm[:-1], close=True, dxfattribs={"layer": "01_ZONE_BOUNDARY", "const_width": 0.25})

        zp = Polygon(shell=outer_m, holes=holes_m)
        if not zp.is_valid:
            zp = make_valid(zp)
        zone_polys_m.extend(_extract_polygons_5186(zp))

    # 3m 건축한계선 (04_BUILDING_SETBACK_3M)
    if setback_m > 0:
        for zp in zone_polys_m:
            sb = zp.buffer(-float(setback_m), join_style=2)
            for sbp in _extract_polygons_5186(sb):
                pts = list(sbp.exterior.coords)
                if len(pts) >= 4:
                    msp.add_lwpolyline(pts[:-1], close=True, dxfattribs={"layer": "04_BUILDING_SETBACK_3M"})

    # 토지이용계획 구획 (06_SUBZONE_ROAD / 07_SUBZONE_PARK / 08_SUBZONE_HOUSING)
    sz_map = (subzones.get("subzones") if isinstance(subzones, dict) and "subzones" in subzones else subzones) or {}
    for skey, lname, label_prefix in (
        ("road", "06_SUBZONE_ROAD", "ROAD_WIDENING"),
        ("park", "07_SUBZONE_PARK", "PARK"),
        ("housing_site", "08_SUBZONE_HOUSING", "HOUSING_SITE"),
    ):
        s_item = sz_map.get(skey)
        if not isinstance(s_item, dict):
            continue
        sz_polys, _ = _normalize_boundary_polygons_5186(s_item.get("polygons") or [])
        for sp in sz_polys:
            pts = list(sp.exterior.coords)
            if len(pts) >= 4:
                msp.add_lwpolyline(pts[:-1], close=True, dxfattribs={"layer": lname, "const_width": 0.2})
            rp = sp.representative_point()
            msp.add_text(f"{label_prefix} {sp.area:,.1f}m2", dxfattribs={"layer": lname, "height": 1.8}).set_placement((rp.x, rp.y))

    # 개별 필지 (사유지 02_PARCELS_PRIVATE / 국공유지 03_PARCELS_PUBLIC)
    selected_count = 0
    for p in parcels or []:
        if not isinstance(p, dict) or p.get("selected") is False:
            continue
        selected_count += 1
        ring_ll = _normalize_ring(p.get("coords") or p.get("coordinates") or [])
        if len(ring_ll) < 4:
            continue
        ring_m = _lonlat_ring_to_5186(ring_ll)
        is_pub = bool(p.get("is_public")) or str(p.get("jimok") or "") in ("도", "구", "하", "공", "철")
        lname = "03_PARCELS_PUBLIC" if is_pub else "02_PARCELS_PRIVATE"
        msp.add_lwpolyline(ring_m[:-1], close=True, dxfattribs={"layer": lname})
        jibun = str(p.get("jibun") or "").strip()
        if jibun:
            cx = sum(pt[0] for pt in ring_m[:-1]) / max(1, len(ring_m) - 1)
            cy = sum(pt[1] for pt in ring_m[:-1]) / max(1, len(ring_m) - 1)
            msp.add_text(jibun, dxfattribs={"layer": lname, "height": 1.6}).set_placement((cx, cy))

    # 도면 주기 (05_TITLE_LEGEND)
    total_area_m2 = round(sum(z.area for z in zone_polys_m), 2)
    if zone_polys_m:
        all_b = unary_union(zone_polys_m).bounds
        lx, ly = all_b[0], all_b[3] + 8.0
    else:
        lx, ly = 200000.0, 550000.0
    legend_text = f"[J-HUB CAD] {address or '도시정비 구역계'} | 구역면적 {total_area_m2:,.2f} m2 | 편입 {selected_count}필지 | {crs} (단위: m)"
    msp.add_text(legend_text, dxfattribs={"layer": "05_TITLE_LEGEND", "height": 2.5}).set_placement((lx, ly))

    buf = io.StringIO()
    doc.write(buf)
    return buf.getvalue().encode("utf-8")
