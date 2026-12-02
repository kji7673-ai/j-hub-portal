import os
import re
import copy
import math
import json
import uuid
import time
import hmac
import hashlib
import base64
import logging
import datetime
import threading
import requests
from flask import render_template, request, jsonify, session, make_response, send_from_directory
from google import genai
from google.genai import types
from core.file_lock import file_lock, atomic_save_json
from core.gcs_utils import get_gcs_client
from core.external_api_registry import ensure_dotenv_loaded, mask_secret_value

ensure_dotenv_loaded()
from core.document_store import (
    load_documents,
    save_documents,
    sync_document_to_vector_db,
    _trigger_comment_vector_sync,
    DOCS_DIR,
    HARD_LAW_GRAPH_TENSOR,
    SOFT_PRECEDENT_GRAPH_TENSOR,
    PROJECT_SANDBOX_TENSOR,
    hotswap_law_graph_tensor,
    hotswap_cover_chunk_only,
    _build_cover_chunk_text,
)

logger = logging.getLogger('jhub.api_scale_review')

_DATA_JSON_MTIME_CACHE = {}
_SCALE_STATE_VERSION = 1
_DERIVE_CONCLUSION_CACHE = {}
_DERIVE_CACHE_MAX_SIZE = 32
_DERIVE_CACHE_TTL_SEC = 60.0


def get_scale_state_version() -> int:
    return _SCALE_STATE_VERSION


def _bump_scale_state_version():
    """결론 규칙·협력업체 기준·심의DB·지식자산 변경 시 즉시 역산 캐시 무효화"""
    global _SCALE_STATE_VERSION
    _SCALE_STATE_VERSION += 1
    _DERIVE_CONCLUSION_CACHE.clear()
    _DATA_JSON_MTIME_CACHE.clear()


DEPARTMENTS = [
    "디자인본부 1소", "디자인본부 2소", "디자인본부 3소", "디자인본부 4소",
    "도시개발본부 1소", "도시개발본부 2소", "도시개발본부 3소",
    "도시재생본부 1소", "도시재생본부 2소", "도시재생본부 3소",
    "전략계획본부", "삼정건축", "도시계획본부", "전략기획본부",
    "QC팀", "CM및감리본부", "경영관리본부"
]

MILESTONE_STEPS = [
    {"step": 1, "code": "scale_review", "label": "① 사전규모검토"},
    {"step": 2, "code": "gov_consult", "label": "② 구청·유관협의"},
    {"step": 3, "code": "zone_plan", "label": "③ 구역지정·지구단위"},
    {"step": 4, "code": "arch_delib", "label": "④ 건축·통합심의"},
    {"step": 5, "code": "project_approval", "label": "⑤ 사업시행·착공"}
]

import urllib.request
import urllib.parse

_BUNDLED_VWORLD_API_KEY = "00AA4DF9-F063-386C-82CF-4A0D48FF3310"
_BUNDLED_VWORLD_BACKUP_KEY = "EEC0F056-38B4-3831-951A-CFBAE2653EF9"
_BUNDLED_VWORLD_SEARCH_KEY = "CE1CE339-4E61-39E4-A15A-92864C699CB9"
_LEGACY_PORTAL_VWORLD_KEY = "82680E61-ACF2-3CDF-95C0-6A9FE898B114"
_PORTAL_VWORLD_DOMAIN = "https://j-hub-portal-594445124894.asia-northeast3.run.app"
_SHOWROOM_VWORLD_DOMAIN = "https://jhub-b2b-showroom-594445124894.asia-northeast3.run.app"
_REDEV_VWORLD_DOMAIN = "https://redev-platform-594445124894.asia-northeast3.run.app"
_DEFAULT_VWORLD_DOMAIN = _SHOWROOM_VWORLD_DOMAIN


def resolve_vworld_runtime_config():
    """VWorld API Key 및 등록 Referer 도메인을 런타임 환경변수 우선순위로 해석한다 (7a95807a 3-Key 동기화)."""
    api_key = (os.environ.get("VWORLD_API_KEY") or _BUNDLED_VWORLD_API_KEY).strip()
    domain = (
        os.environ.get("VWORLD_REGISTERED_DOMAIN")
        or os.environ.get("VWORLD_PRIMARY_DOMAIN")
        or os.environ.get("VWORLD_DOMAIN")
        or _DEFAULT_VWORLD_DOMAIN
    ).strip().rstrip("/")
    if not domain:
        domain = _DEFAULT_VWORLD_DOMAIN
    return api_key, domain


def build_vworld_request(target_url: str, domain: str = ""):
    """VWorld 호출용 urllib Request 객체를 생성한다."""
    _, default_domain = resolve_vworld_runtime_config()
    effective_domain = (domain or default_domain or _DEFAULT_VWORLD_DOMAIN).strip().rstrip("/")
    return urllib.request.Request(
        target_url,
        headers={
            "User-Agent": "Mozilla/5.0 (J-HUB PropTech Platform)",
            "Referer": effective_domain,
        },
    )


def resolve_vworld_key_chain(purpose: str = "data") -> list:
    """목적(search/data)에 따른 VWorld 3중 API Key 페일오버 체인을 반환한다."""
    primary = (os.environ.get("VWORLD_API_KEY") or _BUNDLED_VWORLD_API_KEY).strip()
    backup = (
        os.environ.get("VWORLD_BACKUP_KEY")
        or os.environ.get("VWORLD_SECONDARY_KEY")
        or _BUNDLED_VWORLD_BACKUP_KEY
    ).strip()
    search = (os.environ.get("VWORLD_SEARCH_KEY") or _BUNDLED_VWORLD_SEARCH_KEY).strip()
    extra_raw = (os.environ.get("VWORLD_EXTRA_KEYS") or "").strip()
    extras = [x.strip() for x in extra_raw.split(",") if x.strip()]

    candidates = (
        [search, primary, backup, _LEGACY_PORTAL_VWORLD_KEY] + extras
        if str(purpose or "data").strip().lower() == "search"
        else [primary, backup, _LEGACY_PORTAL_VWORLD_KEY] + extras
    )
    chain = []
    for k in candidates:
        if k and k not in chain:
            chain.append(k)
    return chain


def resolve_vworld_domain_chain() -> list:
    """VWorld 등록 도메인 페일오버 체인을 반환한다 (7a95807a 및 11485bac 도메인 통합)."""
    _, primary_domain = resolve_vworld_runtime_config()
    extra_primary = (os.environ.get("VWORLD_PRIMARY_DOMAIN") or "").strip().rstrip("/")
    local_domain = (os.environ.get("VWORLD_LOCAL_DOMAIN") or "http://localhost").strip().rstrip("/")
    candidates = [
        _SHOWROOM_VWORLD_DOMAIN,
        _PORTAL_VWORLD_DOMAIN,
        primary_domain.rstrip("/"),
        extra_primary,
        _REDEV_VWORLD_DOMAIN,
        local_domain,
    ]
    chain = []
    for d in candidates:
        if d and d not in chain:
            chain.append(d)
    return chain


_VWORLD_COOLDOWN_LOCK = threading.Lock()
_VWORLD_COOLDOWN_SEC = 60.0
_VWORLD_FAIL_COOLDOWN: dict = {}
_VWORLD_TELEMETRY: dict = {
    "failover_hits": 0,
    "cooldown_skips": 0,
    "last_error": "",
    "last_error_at": 0.0,
}


def reset_vworld_cooldown_cache():
    """테스트 및 수동 복구용 VWorld 60초 쿨다운 캐시·텔레메트리를 초기화한다."""
    with _VWORLD_COOLDOWN_LOCK:
        _VWORLD_FAIL_COOLDOWN.clear()
        _VWORLD_TELEMETRY["failover_hits"] = 0
        _VWORLD_TELEMETRY["cooldown_skips"] = 0
        _VWORLD_TELEMETRY["last_error"] = ""
        _VWORLD_TELEMETRY["last_error_at"] = 0.0


def get_vworld_failover_telemetry() -> dict:
    """현재 VWorld 키·도메인 일치 여부 및 페일오버/쿨다운 통계를 반환한다."""
    api_key, dom = resolve_vworld_runtime_config()
    now_ts = time.time()
    with _VWORLD_COOLDOWN_LOCK:
        expired = [k for k, v in _VWORLD_FAIL_COOLDOWN.items() if (now_ts - float(v.get("ts") or 0.0)) >= _VWORLD_COOLDOWN_SEC]
        for k in expired:
            _VWORLD_FAIL_COOLDOWN.pop(k, None)
        active_cd = len(_VWORLD_FAIL_COOLDOWN)
        hits = int(_VWORLD_TELEMETRY.get("failover_hits") or 0)
        skips = int(_VWORLD_TELEMETRY.get("cooldown_skips") or 0)
        last_err = str(_VWORLD_TELEMETRY.get("last_error") or "")
        last_err_at = float(_VWORLD_TELEMETRY.get("last_error_at") or 0.0)
    return {
        "active_key_masked": mask_secret_value(api_key),
        "active_domain": dom,
        "active_cooldown_count": active_cd,
        "cooldown_sec": _VWORLD_COOLDOWN_SEC,
        "failover_hits": hits,
        "cooldown_skips": skips,
        "last_error": last_err,
        "last_error_at": last_err_at,
    }


def _is_vworld_pair_in_cooldown(vw_key: str, vw_domain: str) -> bool:
    now_ts = time.time()
    pair = (str(vw_key or ""), str(vw_domain or ""))
    with _VWORLD_COOLDOWN_LOCK:
        entry = _VWORLD_FAIL_COOLDOWN.get(pair)
        if not entry:
            return False
        if (now_ts - float(entry.get("ts") or 0.0)) < _VWORLD_COOLDOWN_SEC:
            _VWORLD_TELEMETRY["cooldown_skips"] = int(_VWORLD_TELEMETRY.get("cooldown_skips") or 0) + 1
            return True
        _VWORLD_FAIL_COOLDOWN.pop(pair, None)
        return False


def _record_vworld_pair_error(vw_key: str, vw_domain: str, err_msg: str) -> None:
    now_ts = time.time()
    pair = (str(vw_key or ""), str(vw_domain or ""))
    with _VWORLD_COOLDOWN_LOCK:
        _VWORLD_FAIL_COOLDOWN[pair] = {"ts": now_ts, "error": str(err_msg or "")}
        _VWORLD_TELEMETRY["failover_hits"] = int(_VWORLD_TELEMETRY.get("failover_hits") or 0) + 1
        _VWORLD_TELEMETRY["last_error"] = str(err_msg or "")[:160]
        _VWORLD_TELEMETRY["last_error_at"] = now_ts


def _clear_vworld_pair_cooldown(vw_key: str, vw_domain: str) -> None:
    pair = (str(vw_key or ""), str(vw_domain or ""))
    with _VWORLD_COOLDOWN_LOCK:
        _VWORLD_FAIL_COOLDOWN.pop(pair, None)


def fetch_vworld_json_with_failover(
    url_builder,
    purpose: str = "data",
    timeout: float = 3.5,
):
    """VWorld JSON API를 3중 키·도메인 페일오버 및 60초 쿨다운 체인으로 안전 호출한다."""
    key_chain = resolve_vworld_key_chain(purpose=purpose) or [_BUNDLED_VWORLD_API_KEY]
    domain_chain = resolve_vworld_domain_chain() or [_DEFAULT_VWORLD_DOMAIN]

    for k in key_chain:
        for dom in domain_chain:
            if _is_vworld_pair_in_cooldown(k, dom):
                continue
            target_url = url_builder(k, dom) if callable(url_builder) else str(url_builder)
            try:
                req = build_vworld_request(target_url, dom)
                with urllib.request.urlopen(req, timeout=timeout) as resp:
                    raw_bytes = resp.read()
                data = json.loads(raw_bytes.decode("utf-8", errors="replace"))
                if not isinstance(data, dict):
                    continue
                vw_resp = data.get("response")
                if isinstance(vw_resp, dict):
                    st = str(vw_resp.get("status") or "").upper()
                    if st in ("OK", "NOT_FOUND"):
                        _clear_vworld_pair_cooldown(k, dom)
                        return data
                    if st == "ERROR":
                        err = vw_resp.get("error") or {}
                        err_msg = err.get("text", "VWorld ERROR") if isinstance(err, dict) else str(err)
                        _record_vworld_pair_error(k, dom, err_msg)
                        logger.debug(f"[VWorld failover] ERROR for domain={dom}: {err}")
                        continue
                _clear_vworld_pair_cooldown(k, dom)
                return data
            except Exception as exc:
                logger.debug(f"[VWorld failover] request error domain={dom}: {exc}")
                continue
    return None


VWORLD_API_KEY, VWORLD_DOMAIN = resolve_vworld_runtime_config()


def _get_base_data_dir():
    if os.path.exists("/mnt/gcs_db/data"):
        return "/mnt/gcs_db/data"
    # [경로 정합화 2026-11-10] core/scale_review/ 기준 상위 2단계(core/)가 아닌 프로젝트 루트의 data/를 사용
    # (B2B 에디션·shared_ai_context와 동일한 단일 데이터 창고. 기존 core/data는 core/data_backup_*로 보존)
    _root = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
    local_dir = os.path.join(_root, 'data')
    os.makedirs(local_dir, exist_ok=True)
    return local_dir


def _get_projects_dir():
    d = os.path.join(_get_base_data_dir(), 'scale_projects')
    os.makedirs(d, exist_ok=True)
    return d


def _get_assets_dir():
    d = os.path.join(_get_projects_dir(), 'assets')
    os.makedirs(d, exist_ok=True)
    return d


def _get_index_path():
    return os.path.join(_get_base_data_dir(), 'scale_projects_index.json')


def _get_project_shard_path(project_id: str):
    safe_id = re.sub(r'[^a-zA-Z0-9가-힣_\-]', '_', project_id.strip())
    return os.path.join(_get_projects_dir(), f"{safe_id}.json")


def _get_law_db():
    path = os.path.join(_get_base_data_dir(), 'law_db.json')
    if os.path.exists(path):
        try:
            with open(path, 'r', encoding='utf-8') as f:
                return json.load(f)
        except Exception:
            pass
    return {}


def _get_cert_master():
    path = os.path.join(_get_base_data_dir(), 'housing_certification_master.json')
    if os.path.exists(path):
        try:
            with open(path, 'r', encoding='utf-8') as f:
                return json.load(f)
        except Exception:
            pass
    return {}


def _get_transit_rules():
    path = os.path.join(_get_base_data_dir(), 'transit_upzoning_seoul.json')
    if os.path.exists(path):
        try:
            with open(path, 'r', encoding='utf-8') as f:
                return json.load(f)
        except Exception:
            pass
    return {}


def _get_normative_hierarchy_db():
    candidates = [
        os.path.join(_get_base_data_dir(), 'normative_hierarchy_4tier_db.json'),
        os.path.join(os.path.dirname(os.path.dirname(__file__)), 'data', 'normative_hierarchy_4tier_db.json')
    ]
    for path in candidates:
        if os.path.exists(path):
            try:
                with open(path, 'r', encoding='utf-8') as f:
                    return json.load(f)
            except Exception:
                pass
    return {}


def _safe_float(val, default=0.0):
    if val is None or val == "":
        return float(default)
    if isinstance(val, (int, float)):
        return float(val)
    try:
        cleaned = re.sub(r'[^0-9.\-]', '', str(val).replace(',', ''))
        return float(cleaned) if cleaned and cleaned not in ('-', '.', '-.') else float(default)
    except Exception:
        return float(default)


def _safe_int(val, default=0):
    try:
        return int(round(_safe_float(val, default)))
    except Exception:
        return int(default)


def _load_data_json_safe(filename: str, default_val=None):
    base_dir = _get_base_data_dir()
    local_fallback_dir = os.path.join(os.path.dirname(os.path.dirname(__file__)), 'data')
    search_dirs = (local_fallback_dir, base_dir) if filename in ('scale_review_qa_taxonomy_db.json', 'building_overview_master_db.json') else (base_dir, local_fallback_dir)
    for d in search_dirs:
        p = os.path.join(d, filename)
        if os.path.exists(p):
            try:
                abs_p = os.path.abspath(p)
                st = os.stat(abs_p)
                cache_key = (abs_p, st.st_mtime_ns, st.st_size)
                cached = _DATA_JSON_MTIME_CACHE.get(abs_p)
                if cached is not None and cached[0] == cache_key:
                    return copy.deepcopy(cached[1])
                with open(abs_p, 'r', encoding='utf-8') as f:
                    loaded = json.load(f)
                if len(_DATA_JSON_MTIME_CACHE) > 64:
                    _DATA_JSON_MTIME_CACHE.clear()
                _DATA_JSON_MTIME_CACHE[abs_p] = (cache_key, loaded)
                return copy.deepcopy(loaded)
            except Exception as e:
                logger.warning(f"Failed loading {p}: {e}")
    return copy.deepcopy(default_val) if default_val is not None else {}


_SEED_PROJECTS_CHECKED_PATHS = set()


def _ensure_seed_projects():
    idx_path = _get_index_path()
    if idx_path in _SEED_PROJECTS_CHECKED_PATHS and os.path.exists(idx_path):
        return []
    if os.path.exists(idx_path):
        try:
            with open(idx_path, 'r', encoding='utf-8') as f:
                items = json.load(f)
                if items and len(items) > 0:
                    _SEED_PROJECTS_CHECKED_PATHS.add(idx_path)
                    return items
        except Exception:
            pass

    now_str = datetime.datetime.now().strftime("%Y-%m-%d %H:%M")

    # 1. 양평동6가 92-3 오피스텔 (083c4e61 정밀 검토 건)
    yp_id = "PRJ-양평동6가-92-3"
    yp_shard = {
        "project_id": yp_id,
        "title": "영등포구 양평동6가 92-3번지 오피스텔 신축계획",
        "aliases": ["양평동6가", "양평동 92-3", "선유로 258", "양평동 오피스텔"],
        "track": "pool",          # active (본계약 진행현장) | pool (사전검토·수주추진) | archived (보류·완료)
        "signal": "yellow",       # red (이슈/미결이월) | yellow (협의/보완중) | green (정상)
        "milestone_step": 2,      # 1~6
        "department": "디자인본부 1소",
        "pm_name": "김중일",
        "staff_name": "설계1팀",
        "law_db_version": "v2.0 (2026-07-19)",
        "rev": 2,
        "updated_at": now_str,
        "created_at": "2026-10-19 09:00",
        "current_issue": "남서측 도시계획도로(86-1도, 폭 14.7m) 전면도로 인정 범위(3W=41.8m) 영등포구청 건축과 사전협의 진행",
        "next_action": "10/25 구청 건축과·도시계획과 도로폭원 유권해석 확인 및 제1안(10층)/제2안(14층) 건축주 브리핑",
        "active_alt": "alt1",
        "inputs": {
            "address": "서울특별시 영등포구 양평동6가 92-3번지 (선유로 258)",
            "short_jibun": "양평동6가 92-3번지",
            "pnu": "1156013000100920003",
            "biz_type": "undecided_compare",
            "main_use": "업무시설(오피스텔)",
            "site_area": 669.80,
            "land_price": 4780000,
            "depth_m": 48.59,
            "perimeter_m": 124.90,
            "front1_m": 13.93,
            "front2_m": 13.80,
            "zone1_name": "준공업지역",
            "zone1_area": 668.50,
            "zone1_far": 250.0,
            "zone1_far_alt": 400.0,
            "zone2_name": "제2종일반주거(7층이하)",
            "zone2_area": 1.30,
            "zone2_far": 200.0,
            "bcr_limit": 60.0,
            "plan_bcr": 50.0,
            "donation_ratio": 0.0,
            "biz_corr_factor": 1.25,
            "upzoning_target": "준공업지역 유지 (오피스텔 250% vs 비주거 400%)",
            "road1_name": "남서측 도시계획도로(86-1도)",
            "road1_w": 14.7,
            "road1_w_min": 12.0,
            "road1_l": 43.0,
            "road2_name": "북동측 도로(양평로30길 계통)",
            "road2_w": 6.0,
            "road2_l_min": 36.0,
            "road2_l_max": 40.0,
            "chk_street_h": True,
            "chk_dist_plan": False,
            "chk_air_def": True,
            "chk_landscape": True,
            "comm_ratio_pct": 6.0,
            "unit_avg_area": 61.0,
            "underground_floors": 2,
            "plan_floors": 14,
            "lat": 37.54015,
            "lng": 126.89385,
            "parcel_count": 1,
            "vworld_raw_area": 669.80,
            "public_exclude_area": 0.0,
            "aging_ratio_pct": 100.0,
            "aging_area_ratio_pct": 100.0,
            "map_opinion": "남서측 14.7m 도시계획도로(86-1도)와 북동측 6m 도로에 양면 접도한 세장형(종심 48.6m) 준공업지역 필지임. 광역 주변현황 확인 결과 남서측 인접 94번지(지상 14층·42.8m 오피스텔) 및 남측 82-1번지(지상 12층·53.95m 지식산업센터)가 이미 고층 준공되어 스카이라인 형성 및 가로구역 최고높이(43.2m) 확보에 매우 유리함.",
            "cert_img": "/static/scale_assets/yangpyeong_cert.png",
            "crop_img": "/static/scale_assets/yangpyeong_crop.png",
            "road_img": "",
            "surrounding_img": "/static/scale_assets/yangpyeong_wide_context.svg"
        },
        "overview_card": {
            "location": "서울특별시 영등포구 양평동6가 92-3번지",
            "site_area_sqm": 669.80,
            "zoning_summary": "준공업지역(99.8%) + 제2종일반주거(7층이하, 0.2%) [330㎡ 이하 과반특례]",
            "main_use": "업무시설(오피스텔) 및 근린생활시설",
            "bldg_area_sqm": 334.90,
            "bcr_pct": 50.00,
            "gfa_above_sqm": 1673.83,
            "gfa_below_sqm": 799.74,
            "gfa_total_sqm": 2473.57,
            "far_pct": 249.90,
            "floors_str": "지하 2~3층 / 지상 10~14층",
            "max_height_m": 43.20,
            "units_str": "오피스텔 27~28실 (비주거 전환시 2,676.6㎡)",
            "parking_str": "법정 23대 / 계획 24대"
        },
        "alternatives": {
            "alt1": {
                "name": "Alt 1: 오피스텔 10층 (31m 이하 실무최적안)",
                "main_use": "업무시설(오피스텔)",
                "applied_far": 249.90,
                "gfa_above": 1673.83,
                "floors": "B2 / 지상 10층",
                "height_m": 30.8,
                "note": "비상용승강기(31m)·전층스프링클러(11층) 면제로 전용률 및 시공성 극대화"
            },
            "alt2": {
                "name": "Alt 2: 오피스텔 14층 (가로구역 최고층 조망안)",
                "main_use": "업무시설(오피스텔)",
                "applied_far": 249.90,
                "gfa_above": 1673.83,
                "floors": "B3 / 지상 14층",
                "height_m": 43.2,
                "note": "인접 94번지(14층·42.8m) 스카이라인 일치 및 한강변 조망 확보 (16층 다중이용 회피)"
            },
            "alt3": {
                "name": "Alt 3: 일반업무(사옥)·지식산업센터 (400% 대안)",
                "main_use": "일반업무시설/지식산업센터",
                "applied_far": 399.61,
                "gfa_above": 2676.59,
                "floors": "B3 / 지상 12~14층",
                "height_m": 43.2,
                "note": "조례 제50조② 오피스텔 250% 캡 배제 시 지상연면적 +1,002.8㎡(+303평) 순증"
            }
        },
        "notes_log": [
            {
                "id": "n_yp_1",
                "author": "김중일",
                "role": "대표이사",
                "created_at": "2026-10-19 14:20",
                "is_lesson": True,
                "text": "[법규 판독 확정] 1:1200 토지이용계획확인서 픽셀 정합 결과 동북측 도로경계선 2종(7층이하) 편입면적은 약 1.3㎡(0.2%)로 330㎡ 이하 특례가 적용됨. 따라서 7층 제한 및 정북 일조사선은 전면 배제되고 준공업지역 기준이 적용됨."
            },
            {
                "id": "n_yp_2",
                "author": "김중일",
                "role": "대표이사",
                "created_at": "2026-10-19 16:40",
                "is_lesson": True,
                "text": "[주변 171개 건축물대장 전수 실증] 남서측 인접지 양평동6가 94번지(준공업지역)가 오피스텔 지상 14층(42.8m, 용적률 249.87%)으로 기허가·준공되었고, 남측 82-1번지(선유로53길 10)는 지식산업센터 지상 12층(53.95m, 용적률 399.45%)으로 준공된 선례를 확보함. 남서측 86-1도(폭 14.7m) 전면도로 인정 시 당해 대지도 H=(W+L/2)×1.5 산식에 따라 최대 43.2m(지상 14층) 계획이 법리적·실증적으로 성립함."
            },
            {
                "id": "n_yp_3",
                "author": "김중일",
                "role": "대표이사",
                "created_at": "2026-10-20 09:15",
                "is_lesson": True,
                "text": "[레드팀 보완지시 — 법규 변곡점 비교] 서울시 도시계획조례 제50조②에 따라 준공업지역 내 오피스텔 용적률은 250%(지상 1,674㎡)로 캡이 씌워짐. 동일 연면적에서 14층으로 올리면 31m 초과 비상용승강기 추가 및 11층 이상 전층 스프링클러·제연설비 의무로 코어 손실이 발생하므로, [Alt 1] 10층(30.8m) 실무 최적안, [Alt 2] 14층(43.2m) 한강조망안, [Alt 3] 일반업무·지식산업센터(용적률 400%, 지상 2,676㎡, +303평 순증) 대안을 A4 보고서에 3트랙으로 동시 제시할 것."
            }
        ],
        "rev_history": [
            {
                "rev": 1,
                "saved_at": "2026-10-19 18:00",
                "author": "김중일",
                "summary": "초기 토지이용계획확인원 판독 및 가로구역 최고높이(43.2m, 14층) 1차 산출",
                "far_pct": 249.90,
                "floors": 14,
                "gfa_above": 1673.83
            },
            {
                "rev": 2,
                "saved_at": now_str,
                "author": "김중일",
                "summary": "제1안(10층 30.8m 최적안)·제2안(14층 조망안)·제3안(비주거 400% 대안) 3트랙 비교 및 주변 171개 건축물대장 실증 완료",
                "far_pct": 249.90,
                "floors": 14,
                "gfa_above": 1673.83
            }
        ],
        "attachments": [
            {
                "slot": "cert_img",
                "title": "토지이용계획확인원 원본",
                "url": "/static/scale_assets/yangpyeong_cert.png",
                "scale": "공적공부 (1:1200)"
            },
            {
                "slot": "crop_img",
                "title": "VWorld 근경 구역계 정합도",
                "url": "/static/scale_assets/yangpyeong_crop.png",
                "scale": "근경 구역계 (Zoom 19 · 669.8㎡)"
            },
            {
                "slot": "surrounding_img",
                "title": "VWorld 광역 주변현황 구역계도",
                "url": "/static/scale_assets/yangpyeong_wide_context.svg",
                "scale": "광역 맥락 (Zoom 16 · 반경 250m)"
            }
        ]
    }

    shards = [yp_shard]
    index_list = []
    for sh in shards:
        s_path = _get_project_shard_path(sh["project_id"])
        atomic_save_json(s_path, sh, indent=2)
        index_list.append(_build_index_entry(sh))

    atomic_save_json(idx_path, index_list, indent=2)
    return index_list


def _build_index_entry(shard: dict) -> dict:
    ov = shard.get("overview_card", {})
    inp = shard.get("inputs", {})
    return {
        "project_id": shard.get("project_id"),
        "title": shard.get("title", ""),
        "aliases": shard.get("aliases", []),
        "track": shard.get("track", "pool"),
        "signal": shard.get("signal", "yellow"),
        "milestone_step": int(shard.get("milestone_step", 1)),
        "department": shard.get("department", "미지정"),
        "pm_name": shard.get("pm_name", "김중일"),
        "staff_name": shard.get("staff_name", ""),
        "rev": int(shard.get("rev", 1)),
        "updated_at": shard.get("updated_at", ""),
        "current_issue": shard.get("current_issue", ""),
        "next_action": shard.get("next_action", ""),
        "address": inp.get("address", ov.get("location", "")),
        "short_jibun": inp.get("short_jibun", ""),
        "site_area": float(inp.get("site_area") or ov.get("site_area_sqm") or 0),
        "zone1_name": inp.get("zone1_name", ""),
        "main_use": inp.get("main_use", ov.get("main_use", "")),
        "far_pct": float(ov.get("far_pct") or inp.get("zone1_far") or 0),
        "gfa_above_sqm": float(ov.get("gfa_above_sqm") or 0),
        "floors_str": ov.get("floors_str", ""),
        "max_height_m": float(ov.get("max_height_m") or 0),
        "units_str": ov.get("units_str", ""),
        "notes_count": len(shard.get("notes_log", []))
    }


def load_projects_index():
    _ensure_seed_projects()
    idx_path = _get_index_path()
    try:
        with open(idx_path, 'r', encoding='utf-8') as f:
            return json.load(f)
    except Exception as e:
        logger.error(f"Error loading scale_projects_index: {e}")
        return []


def save_projects_index(index_list):
    idx_path = _get_index_path()
    with file_lock(idx_path + ".lock"):
        atomic_save_json(idx_path, index_list, indent=2)


def load_project_shard(project_id: str):
    _ensure_seed_projects()
    s_path = _get_project_shard_path(project_id)
    if not os.path.exists(s_path):
        return None
    try:
        with open(s_path, 'r', encoding='utf-8') as f:
            return json.load(f)
    except Exception as e:
        logger.error(f"Error loading project shard {project_id}: {e}")
        return None


def save_project_shard(shard: dict):
    pid = shard.get("project_id")
    if not pid:
        return False
    shard.setdefault("doc_baseline", {})
    shard.setdefault("revisions", [])
    shard.setdefault("geometry_versions", [])
    shard.setdefault("area_decisions", [])
    s_path = _get_project_shard_path(pid)
    with file_lock(s_path + ".lock"):
        atomic_save_json(s_path, shard, indent=2)

    # Update lightweight index atomically
    idx_list = load_projects_index()
    entry = _build_index_entry(shard)
    replaced = False
    for i, item in enumerate(idx_list):
        if item.get("project_id") == pid:
            idx_list[i] = entry
            replaced = True
            break
    if not replaced:
        idx_list.insert(0, entry)
    save_projects_index(idx_list)
    return True


def _match_project_keywords(text_to_check: str, shard: dict) -> bool:
    if not text_to_check:
        return False
    t_norm = re.sub(r'\s+', '', text_to_check).lower()
    candidates = [shard.get("title", ""), shard.get("inputs", {}).get("short_jibun", "")] + (shard.get("aliases") or [])
    for c in candidates:
        c_clean = re.sub(r'\s+', '', (c or '')).lower()
        if len(c_clean) >= 2 and (c_clean in t_norm or t_norm in c_clean):
            return True
    return False


def _gather_cross_step_history(shard: dict) -> dict:
    """주간회의 의견(project_meeting_notes.json) + 주간보고/캘린더 일정 히스토리 자동 연동"""
    from routes.api_calendar import load_notes, load_events, _extract_weekly_report_events

    now = datetime.datetime.now()
    week_num = (now.day - 1) // 7 + 1
    current_week_str = f"{now.year}년 {now.month}월 {week_num}주차"
    today_str = now.strftime("%Y-%m-%d")

    # 1. 주간회의 노트/지시사항 매칭
    all_notes = load_notes()
    matched_notes = []
    for n in all_notes:
        p_name = n.get("project_name", "")
        content = n.get("content", "")
        if _match_project_keywords(p_name, shard) or _match_project_keywords(content, shard):
            is_pending = (n.get("status", "pending") == "pending")
            n_week = n.get("week", "")
            n_due = n.get("due_date", "")
            n_copy = dict(n)
            n_copy["is_rollover"] = is_pending and bool((n_week and n_week != current_week_str) or (n_due and n_due < today_str))
            matched_notes.append(n_copy)

    # 2. 캘린더 일정 + 주간회의록 자동추출 일정 매칭
    cal_events = load_events() + _extract_weekly_report_events(now.year)
    matched_events = []
    seen_ev_keys = set()
    for ev in cal_events:
        ev_title = ev.get("title", "")
        ev_proj = ev.get("project_name", "")
        if _match_project_keywords(ev_proj, shard) or _match_project_keywords(ev_title, shard):
            k = f"{ev.get('start_date')}_{ev_title[:25]}"
            if k not in seen_ev_keys:
                seen_ev_keys.add(k)
                matched_events.append(ev)

    matched_events.sort(key=lambda x: x.get("start_date", ""), reverse=True)
    return {
        "weekly_meeting_notes": matched_notes,
        "schedule_history": matched_events[:25]
    }


def _build_knowledge_markdown_from_shard(shard: dict) -> str:
    inp = shard.get("inputs", {})
    ov = shard.get("overview_card", {})
    notes = shard.get("notes_log", [])
    revs = shard.get("rev_history", [])
    alts = shard.get("alternatives", {})

    lines = [
        f"# [법규·규모검토 및 건축개요 마스터] {shard.get('title')} (Rev.{shard.get('rev', 1)})",
        "",
        f"- **프로젝트 ID**: `{shard.get('project_id')}` | **담당 본부**: {shard.get('department')} (책임PM: {shard.get('pm_name')} / 실무: {shard.get('staff_name')})",
        f"- **현재 단계**: 단계 {shard.get('milestone_step', 1)} | **최종 수정일**: {shard.get('updated_at')} | **법규 기준**: {shard.get('law_db_version')}",
        f"- **당면 핵심 문제점(Issue)**: {shard.get('current_issue', '없음')}",
        f"- **금주 진행 및 조치사항**: {shard.get('next_action', '없음')}",
        "",
        "## 1. 표준 개략 건축개요 및 법규·규모검토 핵심 수치",
        f"- **대지위치**: {inp.get('address', ov.get('location', ''))}",
        f"- **구역·대지면적**: 정미 {inp.get('site_area', 0):,.2f} ㎡ (VWorld 공부합계: {inp.get('vworld_raw_area', inp.get('site_area', 0)):,.2f} ㎡ / 국공유지 제척: {inp.get('public_exclude_area', 0):,.2f} ㎡ / 선택필지: {inp.get('parcel_count', 1)}필지 / 개별공시지가: {inp.get('land_price', 0):,} 원/㎡)",
        f"- **건축물 노후도 (18c21d44 기준)**: 동수 기준 {inp.get('aging_ratio_pct', 100.0):.1f}% / 연면적 가중 {inp.get('aging_area_ratio_pct', inp.get('aging_ratio_pct', 100.0)):.1f}%",
        f"- **용도지역·지구**: {ov.get('zoning_summary', inp.get('zone1_name', ''))}",
        f"- **주용도**: {ov.get('main_use', inp.get('main_use', ''))}",
        f"- **건폐율 / 건축면적**: 계획 {ov.get('bcr_pct', 0)}% (법정상한 {inp.get('bcr_limit', 60)}%) / {ov.get('bldg_area_sqm', 0):,.2f} ㎡",
        f"- **용적률 / 지상연면적**: {ov.get('far_pct', 0)}% / 지상 {ov.get('gfa_above_sqm', 0):,.2f} ㎡ (지하 {ov.get('gfa_below_sqm', 0):,.2f} ㎡, 총연면적 {ov.get('gfa_total_sqm', 0):,.2f} ㎡)",
        f"- **규모 (층수 / 최고높이)**: {ov.get('floors_str', '')} / 최고높이 {ov.get('max_height_m', 0)} m",
        f"- **접면도로 및 가로구역 조건**: 도로1({inp.get('road1_name')}) 폭 {inp.get('road1_w')}m, 도로2({inp.get('road2_name')}) 폭 {inp.get('road2_w')}m, 대지종심 {inp.get('depth_m')}m",
        f"- **세대(호)수 및 주차대수**: {ov.get('units_str', '')} / {ov.get('parking_str', '')}",
        f"- **구역계·광역 주변현황 초동 의견**: {inp.get('map_opinion', '기록 없음')}",
        ""
    ]

    if alts:
        lines.append("## 2. 시나리오 대안(Alt) 비교 검토")
        for k, a in alts.items():
            lines.append(f"- **{a.get('name', k)}**: 주용도 `{a.get('main_use')}` | 용적률 `{a.get('applied_far')}%` | 지상연면적 `{a.get('gfa_above')}㎡` | 규모 `{a.get('floors')} ({a.get('height_m')}m)` — {a.get('note')}")
        lines.append("")

    if notes:
        lines.append("## 3. 프로젝트 문제점 해결 기록 및 실무 교훈 (Notes & Red-Team Log)")
        for n in notes:
            tag = "[★핵심교훈]" if n.get("is_lesson") else "[진행기록]"
            lines.append(f"- **{tag}** ({n.get('created_at')} · {n.get('author')}): {n.get('text')}")
        lines.append("")

    if revs:
        lines.append("## 4. 버전별(Revision) 보완 히스토리")
        for r in revs:
            lines.append(f"- **Rev.{r.get('rev')}** ({r.get('saved_at')} · {r.get('author')}): {r.get('summary')} (용적률 {r.get('far_pct')}%, 지상 {r.get('floors')}층)")

    return "\n".join(lines)


def _sync_project_to_knowledge_and_gcs_async(shard: dict, sync_tier: int = 1):
    """
    백그라운드 스레드에서:
    1) 지식DB(knowledge_documents.json)에 DOC-SCALE-{project_id} 문서 Upsert (최신 Rev로 자동 덮어쓰기)
    2) Tier 1(전체 벡터화) 또는 Tier 2(표지 요약 벡터화) 실행
    3) Cloud Run 실운영 GCS 버킷에 프로젝트 샤드, 인덱스, 지식DB 동시 업로드
    """
    def _worker():
        try:
            pid = shard.get("project_id", "UNKNOWN")
            safe_pid = re.sub(r'[^a-zA-Z0-9가-힣_\-]', '_', pid)
            doc_id = f"DOC-SCALE-{safe_pid}"

            if sync_tier in (1, 2):
                md_text = _build_knowledge_markdown_from_shard(shard)
                os.makedirs(DOCS_DIR, exist_ok=True)
                stored_fname = f"{doc_id}.md"
                stored_path = os.path.join(DOCS_DIR, stored_fname)
                full_txt_path = os.path.join(DOCS_DIR, f"{doc_id}_full.txt")

                with open(stored_path, "w", encoding="utf-8") as f:
                    f.write(md_text)
                with open(full_txt_path, "w", encoding="utf-8") as f:
                    f.write(md_text)

                now_str = datetime.datetime.now().strftime("%Y-%m-%d %H:%M")
                docs = load_documents()
                existing_idx = next((i for i, d in enumerate(docs) if d.get("id") == doc_id), None)
                existing_comments = docs[existing_idx].get("comments", []) if existing_idx is not None else []

                inp = shard.get("inputs", {})
                ov = shard.get("overview_card", {})
                tags = ["#규모검토", "#건축개요", f"#{shard.get('department', '설계')}", f"#{inp.get('zone1_name', '법규검토')}"]
                for al in (shard.get("aliases") or [])[:3]:
                    tags.append(f"#{al.replace(' ', '')}")

                doc_entry = {
                    "id": doc_id,
                    "original_name": f"{shard.get('title')}_Rev{shard.get('rev', 1)}.md",
                    "stored_filename": stored_fname,
                    "extension": "md",
                    "file_size": os.path.getsize(stored_path),
                    "uploader": shard.get("pm_name", "김중일"),
                    "department": shard.get("department", "대표이사"),
                    "created_at": now_str,
                    "status": "crystallized",
                    "crystallized_at": now_str,
                    "crystallized_by": shard.get("pm_name", "김중일"),
                    "title": f"[규모검토/건축개요] {shard.get('title')} (Rev.{shard.get('rev', 1)})",
                    "ai_summary": {
                        "title": f"[규모검토/건축개요] {shard.get('title')} (Rev.{shard.get('rev', 1)})",
                        "overview": f"대지 {inp.get('site_area', 0)}㎡ ({ov.get('zoning_summary', '')}), 계획 용적률 {ov.get('far_pct', 0)}%, {ov.get('floors_str', '')}. 핵심 쟁점: {shard.get('current_issue', '')}",
                        "key_points": f"최신 Rev.{shard.get('rev', 1)} 보완사항 및 표준 건축개요, 주간회의 해결 이력이 동기화되었습니다.",
                        "action_items": shard.get("next_action", "실무 법규·규모검토 선례 참조"),
                        "tags": tags
                    },
                    "comments": existing_comments
                }

                if existing_idx is not None:
                    docs[existing_idx] = doc_entry
                else:
                    docs.insert(0, doc_entry)
                save_documents(docs)

                # Tier 1이면 본문 전체 정밀 벡터화, Tier 2이면 표지(Cover) 단일 재임베딩(표지 청크 단독 재임베딩)
                only_cover = (sync_tier == 2)
                sync_document_to_vector_db(doc_entry, is_crystallized=(sync_tier == 1), only_cover_chunk=only_cover)

            # GCS 클라우드 영구 동기화
            client = get_gcs_client()
            if client:
                bucket_name = os.environ.get("GCS_DB_BUCKET", "j-hub-portal-db-bucket-jyeng-ai")
                bucket = client.bucket(bucket_name)
                idx_p = _get_index_path()
                shard_p = _get_project_shard_path(pid)
                if os.path.exists(idx_p):
                    bucket.blob("data/scale_projects_index.json").upload_from_filename(idx_p)
                if os.path.exists(shard_p):
                    bucket.blob(f"data/scale_projects/{os.path.basename(shard_p)}").upload_from_filename(shard_p)
                if sync_tier in (1, 2):
                    for jf in ["knowledge_documents.json", "rag_vector_db.json"]:
                        jp = os.path.join(_get_base_data_dir(), jf)
                        if os.path.exists(jp):
                            bucket.blob(f"data/{jf}").upload_from_filename(jp)
        except Exception as e:
            logger.warning(f"Async knowledge/GCS sync warning: {e}")

    t = threading.Thread(target=_worker, daemon=True)
    t.start()


def _build_v36_knowledge_markdown(project_id: str, proj_hist: dict) -> str:
    """
    규모검토(v36/v37) 선택형 문답 분류 체계 · 5칸 간략 흐름도 · 1차 보존~N차 비교 ·
    놓친 법규 보완 · 사업방식 전환 및 3대 밸류업 전략 결과를 지식DB(knowledge_documents.json) 공식 마크다운 문서로 변환
    """
    meta = proj_hist.get("metadata_5_required", {})
    proj_name = meta.get("project_name") or project_id
    author = meta.get("author_name") or "총괄 건축사"
    org = meta.get("organization") or "(주)진양엔지니어링건축사사무소"
    client = meta.get("client_name") or "(가칭)추진준비위원회"
    meeting_dt = meta.get("expected_meeting_date") or "-"
    now_str = datetime.datetime.now().strftime("%Y-%m-%d %H:%M")

    revs = proj_hist.get("overview_revisions", [])
    leg_hist = proj_hist.get("legal_review_history", [])
    biz_hist = proj_hist.get("biz_method_history", [])
    committed_cases = proj_hist.get("committed_flowchart_cases", {})

    lines = [
        f"# [규모검토·선택형문답·흐름도DB] {proj_name}",
        "",
        f"- **문서 구분**: 규모검토 스텝(`/scale-review`) ↔ 지식DB 스텝(`/knowledge`) 실시간 자동 동기화 마스터 기록",
        f"- **프로젝트 ID**: `{project_id}` | **작성자/소속**: {author} ({org})",
        f"- **의뢰자(발주처)**: {client} | **예상 미팅일정**: {meeting_dt} | **최종 DB 보완일시**: {now_str}",
        "",
        "## 1. 5칸 보완형 흐름도 및 5대 분류별 최종 선택 답변 (Choice-Driven Q&A 확정 내역)",
    ]

    if committed_cases and isinstance(committed_cases, dict):
        for cat_code, info in committed_cases.items():
            if isinstance(info, dict):
                lines.append(
                    f"- **[{info.get('title', cat_code)}]** (`{info.get('badge', '확정')}`): "
                    f"{info.get('case_label', '')} — {info.get('metric1', '')} / {info.get('metric2', '')}"
                )
    else:
        lines.append("- **① 대지·초기방향**: 순대지 25,210㎡ (노후도 67.9% 충족 · 신축 3필지 제척 최적화)")
        lines.append("- **② 사업방식·법규**: 모아타운 1순위 + 신속통합기획 재개발 병행 (법적상한 303.8%)")
        lines.append("- **③ 개요·3대 밸류업**: 임대축소(보정계수 1.85)·일반분양 +162세대 / 지상 28층·980세대·주차 38㎡/대")
        lines.append("- **④ 공사비·인증**: 서울시 성능요구서 45개 항목 + 도정법 제29조의2 공사비 검증 + 녹색·에너지·층간소음 반영")
        lines.append("- **⑤ 1~N차 히스토리**: 1차 초안(🔒영구보존) 대비 비례율 108.4%(+5.2%p) 보완 확정")
    lines.append("")

    lines.append("## 2. 건축개요 1차 선택안(🔒영구 보존) vs 2차·3차·N차 누적 비교 히스토리")
    for r in revs:
        sm = r.get("summary_metrics", {})
        imm = "🔒1차영구보존" if r.get("is_immutable") else "🔄보완차수"
        lines.append(
            f"- **[{r.get('rev_label', r.get('rev_id'))} ({imm})]**: "
            f"사업방식 `{sm.get('bizTypeLabel', '-')}` | 순대지 `{sm.get('netSiteAreaSqm', '-')}㎡` | "
            f"용적률 `{sm.get('appliedFarPct', '-')}%` | 최고 `{sm.get('maxFloors', '-')}층` | "
            f"총 `{sm.get('totalUnits', '-')}세대` | 주차 `{sm.get('totalParkingCars', '-')}대({sm.get('sqmPerCar', 38)}㎡/대)` | "
            f"비례율 `{sm.get('proportionalRate', '-')}%` — 사유: {r.get('reason_note', '-')}"
        )
    lines.append("")

    lines.append("## 3. 법규 검토 히스토리 DB (조건 1 초기검토 + 🔧 놓친 법규 발굴·보완 이력)")
    for lh in leg_hist:
        lines.append(
            f"- **[{lh.get('legal_rev_id', '-')}] {lh.get('condition_title', '')}** (`{lh.get('change_category', '')}`): "
            f"발견쟁점: {lh.get('missed_or_changed_issue', '')} ➔ 보완적용: {lh.get('remediation_applied', '')} ({lh.get('impact_summary', '')})"
        )
    lines.append("")

    lines.append("## 4. 사업방식 재검토 보완 히스토리 DB (초기 한계 vs 재검토 보완사항)")
    for bh in biz_hist:
        lines.append(
            f"- **[{bh.get('biz_rev_id', '-')} · {bh.get('review_stage', '')}] {bh.get('biz_method_reviewed', '')}**: "
            f"초기한계: {bh.get('initial_finding', '')} ➔ 보완내용: {bh.get('supplemented_improvement', '')} (`{bh.get('status_badge', '')}`)"
        )
    lines.append("")

    return "\n".join(lines)


def _sync_v36_to_knowledge_and_cross_steps(project_id: str, proj_hist: dict, body: dict = None) -> dict:
    """
    규모검토 스텝에서 확정·보완된 내용을
    1) 지식DB 스텝의 공식 문서(`knowledge_documents.json` + `data/documents/DOC-SCALE-V36-*.md`)에 즉시 저장·유지하고,
    2) 지식DB의 공식 Q&A 아카이브(`knowledge_history.json`) 및 레드팀 실무교훈(`redteam_insights.json`)에 누적하며,
    3) 주간회의 노트(`project_meeting_notes.json`) 및 클라우드 GCS 버킷과 동기화합니다.
    """
    body = body or {}
    now_str = datetime.datetime.now().strftime("%Y-%m-%d %H:%M")
    meta = proj_hist.get("metadata_5_required", {})
    proj_name = meta.get("project_name") or project_id
    author = meta.get("author_name") or "김중일"
    org = meta.get("organization") or "전략기획본부"
    safe_pid = re.sub(r'[^a-zA-Z0-9가-힣_\-]', '_', project_id)
    doc_id = f"DOC-SCALE-V36-{safe_pid}"

    # 1. 지식DB 공식 문서(knowledge_documents.json + data/documents/*.md)에 즉시 저장 (지식DB 스텝에서 영구 조회 가능)
    md_text = _build_v36_knowledge_markdown(project_id, proj_hist)
    os.makedirs(DOCS_DIR, exist_ok=True)
    stored_fname = f"{doc_id}.md"
    stored_path = os.path.join(DOCS_DIR, stored_fname)
    full_txt_path = os.path.join(DOCS_DIR, f"{doc_id}_full.txt")

    with open(stored_path, "w", encoding="utf-8") as f:
        f.write(md_text)
    with open(full_txt_path, "w", encoding="utf-8") as f:
        f.write(md_text)

    revs = proj_hist.get("overview_revisions", [])
    latest_rev = revs[-1] if revs else {}
    latest_sm = latest_rev.get("summary_metrics", {})
    rev_cnt = len(revs)
    leg_cnt = len(proj_hist.get("legal_review_history", []))
    biz_cnt = len(proj_hist.get("biz_method_history", []))

    docs = load_documents()
    existing_idx = next((i for i, d in enumerate(docs) if d.get("id") == doc_id), None)
    existing_comments = docs[existing_idx].get("comments", []) if existing_idx is not None else []

    doc_entry = {
        "id": doc_id,
        "original_name": f"{proj_name}_규모검토_문답흐름도DB_Rev{rev_cnt}.md",
        "stored_filename": stored_fname,
        "extension": "md",
        "file_size": os.path.getsize(stored_path),
        "uploader": author,
        "department": org,
        "created_at": now_str,
        "status": "crystallized",
        "crystallized_at": now_str,
        "crystallized_by": author,
        "title": f"[규모검토·문답흐름도DB] {proj_name} (1차🔒보존 ~ {rev_cnt}차 보완)",
        "ai_summary": {
            "title": f"[규모검토·문답흐름도DB] {proj_name} (1차🔒보존 ~ {rev_cnt}차 보완)",
            "overview": (
                f"의뢰자: {meta.get('client_name', '-')} | 미팅일정: {meta.get('expected_meeting_date', '-')} | "
                f"최신채택안: {latest_sm.get('bizTypeLabel', '모아타운·신통 병행')} "
                f"(용적률 {latest_sm.get('appliedFarPct', 303.8)}%, 최고 {latest_sm.get('maxFloors', 28)}층, "
                f"총 {latest_sm.get('totalUnits', 980)}세대, 비례율 {latest_sm.get('proportionalRate', 108.4)}%)"
            ),
            "key_points": (
                f"• 5대 분류 선택형 Q&A 최종 답변 및 5칸 간략 흐름도 보완 내역 영구 보존\n"
                f"• 건축개요 차수 비교({rev_cnt}개 차수) · 놓친 법규 보완({leg_cnt}건) · 사업방식 재검토({biz_cnt}건) 통합 기록\n"
                f"• 초기 사업방향 설정 및 기존 데이터 분석 3대 밸류업(임대축소·분양성↑ / 용적률 종상향 / 사업방식 전환) 전략 포함"
            ),
            "action_items": "규모검토 스텝(/scale-review) 및 지식DB 스텝(/knowledge) 양방향 실시간 연동 문서",
            "tags": ["#규모검토", "#선택형문답DB", "#보완형흐름도", "#3대밸류업전략", "#건축개요히스토리", "#법규검토"]
        },
        "comments": existing_comments
    }

    if existing_idx is not None:
        docs.pop(existing_idx)
    docs.insert(0, doc_entry)
    save_documents(docs)

    # 2. 확정된 질문/답변(committed_qa)이 있으면 지식DB 공식 Q&A 아카이브(knowledge_history.json)에도 영구 축적
    if isinstance(body.get("committed_qa"), dict):
        cqa = body["committed_qa"]
        q_title = (cqa.get("question_title") or "").strip()
        c_label = (cqa.get("case_label") or "").strip()
        c_lines = cqa.get("three_key_lines") or []
        if q_title and c_label:
            kh_path = os.path.join(_get_base_data_dir(), "knowledge_history.json")
            kh_list = _load_data_json_safe("knowledge_history.json", [])
            if not isinstance(kh_list, list):
                kh_list = []
            qa_id = f"QA-SCALE-{cqa.get('question_id', 'GEN')}-{cqa.get('case_id', 'C1')}"
            ans_md = (
                f"### ✅ [{proj_name}] 규모검토 최종 채택 답변: **{c_label}**\n\n"
                + "\n".join(f"- {line}" for line in c_lines)
                + f"\n\n> 📁 **연동 출처**: `규모검토 스텝(/scale-review)` ➔ `지식DB 스텝(/knowledge)` 공식 연동 문서 (`{doc_id}`)"
            )
            qa_entry = {
                "id": qa_id,
                "question": f"[규모검토] {q_title}",
                "answer": ans_md,
                "user": author,
                "department": org,
                "created_at": now_str,
                "is_verified": True,
                "verified_by": author,
                "verified_role": "총괄검토/PM",
                "verified_at": now_str,
                "cert_code": f"SCALE-{datetime.datetime.now().strftime('%Y%m%d')}"
            }
            kh_list = [item for item in kh_list if item.get("id") != qa_id]
            kh_list.insert(0, qa_entry)
            atomic_save_json(kh_path, kh_list, indent=2)

    # 3. 놓친 법규 보완(new_legal_patch) 또는 사업방식 보완(new_biz_supplement) 기록 시 redteam_insights.json에도 영구 축적
    if isinstance(body.get("new_legal_patch"), dict) or isinstance(body.get("new_biz_supplement"), dict):
        rt_path = os.path.join(_get_base_data_dir(), "redteam_insights.json")
        rt_data = _load_data_json_safe("redteam_insights.json", {"insights": []})
        rt_list = rt_data.get("insights", []) if isinstance(rt_data, dict) else (rt_data if isinstance(rt_data, list) else [])
        if isinstance(body.get("new_legal_patch"), dict):
            lp = body["new_legal_patch"]
            rt_item = {
                "id": f"RT-SCALE-LAW-{int(time.time())}",
                "category": "규모검토 놓친법규 보완",
                "title": f"[{proj_name}] {lp.get('condition_title', '법규 보완')}",
                "risk": lp.get("missed_or_changed_issue", ""),
                "solution": lp.get("remediation_applied", ""),
                "impact": lp.get("impact_summary", ""),
                "created_at": now_str
            }
            rt_list.insert(0, rt_item)
        if isinstance(body.get("new_biz_supplement"), dict):
            bs = body["new_biz_supplement"]
            rt_item = {
                "id": f"RT-SCALE-BIZ-{int(time.time())}",
                "category": "규모검토 사업방식 재검토",
                "title": f"[{proj_name}] {bs.get('biz_method_reviewed', '사업방식 보완')}",
                "risk": bs.get("initial_finding", ""),
                "solution": bs.get("supplemented_improvement", ""),
                "impact": bs.get("status_badge", "보완 확정"),
                "created_at": now_str
            }
            rt_list.insert(0, rt_item)
        if isinstance(rt_data, dict):
            rt_data["insights"] = rt_list
            atomic_save_json(rt_path, rt_data, indent=2)
        else:
            atomic_save_json(rt_path, rt_list, indent=2)

    # 4. 주간회의 노트(project_meeting_notes.json) 파이프라인 연동
    try:
        from routes.api_calendar import load_notes, save_notes
        all_notes = load_notes()
        now_dt = datetime.datetime.now()
        w_num = (now_dt.day - 1) // 7 + 1
        week_str = f"{now_dt.year}년 {now_dt.month}월 {w_num}주차"
        note_id = f"SCALE-V36-{safe_pid}"
        note_content = (
            f"[규모검토·흐름도DB 연동] {proj_name} — 최신 {rev_cnt}차 보완 "
            f"({latest_sm.get('bizTypeLabel', '모아타운·신통')}, 용적률 {latest_sm.get('appliedFarPct', 303.8)}%, "
            f"{latest_sm.get('totalUnits', 980)}세대, 비례율 {latest_sm.get('proportionalRate', 108.4)}%) → 지식DB({doc_id}) 영구저장 완료"
        )
        updated_existing = False
        for n in all_notes:
            if n.get("id") == note_id:
                n["content"] = note_content
                n["updated_at"] = now_str
                updated_existing = True
                break
        if not updated_existing:
            all_notes.insert(0, {
                "id": note_id,
                "project_name": proj_name,
                "department": org,
                "assignee": author,
                "content": note_content,
                "week": week_str,
                "due_date": (now_dt + datetime.timedelta(days=7)).strftime("%Y-%m-%d"),
                "status": "pending",
                "created_at": now_str,
                "author": author
            })
        save_notes(all_notes)
    except Exception as e:
        logger.warning(f"Weekly note sync warning: {e}")

    # 5. 백그라운드로 표지 벡터화(Tier 2, API 부하 최소화) 및 Cloud Run GCS 업로드
    def _bg_sync():
        try:
            sync_document_to_vector_db(doc_entry, is_crystallized=True, only_cover_chunk=True)
            client = get_gcs_client()
            if client:
                bucket_name = os.environ.get("GCS_DB_BUCKET", "j-hub-portal-db-bucket-jyeng-ai")
                bucket = client.bucket(bucket_name)
                for jf in [
                    "knowledge_documents.json",
                    "knowledge_history.json",
                    "redteam_insights.json",
                    "scale_review_unified_history_db.json",
                    "project_meeting_notes.json",
                    "rag_vector_db.json"
                ]:
                    jp = os.path.join(_get_base_data_dir(), jf)
                    if os.path.exists(jp):
                        bucket.blob(f"data/{jf}").upload_from_filename(jp)
        except Exception as e:
            logger.warning(f"BG vector/GCS sync warning: {e}")

    threading.Thread(target=_bg_sync, daemon=True).start()
    return doc_entry


def _load_conclusion_correction_rules() -> list:
    """
    프론트엔드 검증 과정에서 초기 백엔드 결론이 틀렸을 때 전문가가 패치한 '백엔드 결론 도출 교정 공식 DB' 로드
    """
    data = _load_data_json_safe("conclusion_correction_rules.json", [])
    if not isinstance(data, list):
        return []
    return data


def _find_matching_conclusion_correction_rule(address: str, zoning: str):
    rules = _load_conclusion_correction_rules()
    for r in rules:
        r_addr = str(r.get("address") or "").strip()
        r_dist = str(r.get("district") or "").strip()
        r_zone = str(r.get("zoning") or "").strip()
        if r_addr and r_addr in address:
            return r
        if r_dist and r_dist in address and r_zone and (r_zone in zoning or zoning in r_zone):
            return r
    return None


def _load_conclusion_knowledge_db() -> list:
    """
    사내 규모검토 결론·도출과정·전문가의견 마스터 DB 로드 (초기 기동 시 대표 실무 레퍼런스 자동 시드)
    """
    default_seeds = [
        {
            "asset_id": "ASSET-SCALE-SEED-001",
            "title": "[영등포구 양평동 · 제2종일반] 모아타운 종상향(300%) + 사업성 보정계수 전문가 검증 사례",
            "address": "서울특별시 영등포구 양평동6가 72-1 일대",
            "district": "영등포구",
            "zoning": "제2종일반주거",
            "site_area": 9925.0,
            "aging_rate": 71.4,
            "selected_scenario": "MAX_VALUE",
            "scenario_title": "모아타운 · 종상향 특례 최대치 도출안",
            "initial_far": 300.0,
            "verified_far": 318.0,
            "total_units": 288,
            "sale_units": 256,
            "rental_units": 32,
            "max_floors": 29,
            "layer_expert_notes": {
                "L1_ZONING": "남측 6m 도로 접도 구간에 구유지 골목길 폐도 편입 시 정형 구역계 및 제3종 종상향 심의 요건 완벽 충족",
                "L2_SPECIAL_ACT": "서울시 2030 기본계획 사업성 보정계수(1.85) 적용으로 공공임대 의무비율을 15% ➔ 11%로 절감",
                "L3_INCENTIVES": "장수명 우수등급 대신 ZEB 5등급 + 개방형 공동이용시설 입체기여 조합이 공사비 대비 용적률 가성비 최적",
                "L4_PHYSICAL_LIMITS": "특별건축구역 병행 지정으로 북측 15m 도로 사선 및 인동거리(0.8H) 완화 통과"
            },
            "revision_timeline": [
                {
                    "request_text": "사업성 보정계수 반영해서 임대비율을 11%로 낮추고 용적률 318%로 재도출",
                    "applied_resolution": "2030 기본계획 사업성 보정계수 특례 반영 (+18.0%p · 일반분양 +25세대 증가)",
                    "before_far": 300.0,
                    "after_far": 318.0,
                    "before_units": 272,
                    "after_units": 288,
                    "timestamp": "2026-11-01 14:20"
                }
            ],
            "expert_final_opinion": "제2종일반주거 노후 저층주거지(1만㎡ 내외)에서는 나홀로 가로주택보다 모아타운 관리계획을 통한 제3종 종상향 + 사업성 보정계수 결합이 일반분양 세대수를 극대화하는 핵심 표준 모델임.",
            "expert_name": "김중일",
            "department": "임원실 / 전략기획본부",
            "created_at": "2026-11-01 14:25",
            "kb_doc_id": "DOC-SCALE-V36-PRJ_양평동6가_모아타운_표준"
        },
        {
            "asset_id": "ASSET-SCALE-SEED-002",
            "title": "[영등포구 대림동 · 역세권] 역세권 장기전세(Shift) 준주거 종상향(400%) 전문가 검증 사례",
            "address": "서울특별시 영등포구 대림동 855-1 일대",
            "district": "영등포구",
            "zoning": "준주거",
            "site_area": 14200.0,
            "aging_rate": 68.5,
            "selected_scenario": "MAX_VALUE",
            "scenario_title": "신속통합 · 역세권 종상향 최대치 도출안",
            "initial_far": 399.5,
            "verified_far": 425.0,
            "total_units": 552,
            "sale_units": 420,
            "rental_units": 132,
            "max_floors": 35,
            "layer_expert_notes": {
                "L1_ZONING": "승강장 경계 350m 이내 1차 역세권 요건 부합 · 준주거 종상향 적격",
                "L2_SPECIAL_ACT": "장기전세주택 표준건축비 인상분 및 상가 비주거 비율(10% 완화) 동시 적용",
                "L3_INCENTIVES": "녹색건축 그린2등급 + 지능형건축물 2등급 반영",
                "L4_PHYSICAL_LIMITS": "35층 타워형 주동 배치로 통경축 20m 확보 및 일조사선 통과"
            },
            "revision_timeline": [],
            "expert_final_opinion": "역세권 350m 이내 대지는 준주거 종상향(용적률 400%↑)을 선제안으로 제시하되, 비주거 의무비율 완화(10%)와 공공임대 표준건축비 가산을 L2 레이어에서 반드시 함께 검증해야 조합원 분담금이 최소화됨.",
            "expert_name": "김중일",
            "department": "임원실 / 전략기획본부",
            "created_at": "2026-10-29 16:10",
            "kb_doc_id": "DOC-SCALE-V36-PRJ_대림동855_역세권_표준"
        }
    ]
    data = _load_data_json_safe("scale_conclusion_knowledge_db.json", default_seeds)
    if not isinstance(data, list) or len(data) == 0:
        return default_seeds
    return data


def _get_matched_conclusion_knowledge_assets(address: str, zoning: str) -> list:
    assets = _load_conclusion_knowledge_db()
    scored = []
    for a in assets:
        score = 0
        dist = str(a.get("district") or "")
        az = str(a.get("zoning") or "")
        if dist and dist in address:
            score += 50
        if az and (az in zoning or zoning in az):
            score += 40
        if any(tok in address for tok in str(a.get("address") or "").split()[:3]):
            score += 30
        scored.append((score, a))
    scored.sort(key=lambda x: x[0], reverse=True)
    return [item[1] for item in scored[:5]]

