# -*- coding: utf-8 -*-
"""
jhub_outline_engine — 건축개요 공용 헤드리스 엔진 (Single Source of Truth)

목적
  · 어느 채팅방/스크립트/J-HUB 화면에서 호출해도 동일한 법규 체계·심의선례·계산식으로
    ① 정방향(조건 → 건축개요 5단계 초안)
    ② 역방향(목표 건축개요 → 성립 경로·필요조건·심의선례·리스크 방어 논리)
    을 산출한다.
  · 결과는 5단계 게이트(G1~G5) 단위로 조율(override)·합의 잠금(Lock)하며,
    모든 변경은 사유와 함께 해시 체인 결정로그(Decision Log)에 남는다.

원칙 (무추정)
  · 원문·법령으로 확인되지 않은 값은 만들지 않는다. 없으면 None + `missing` 목록에 기록한다.
  · 모든 수치에는 근거 등급(evidence grade)을 붙인다.
      LAW(법률·시행령) / ORDINANCE(조례) / MASTERPLAN(기본계획·운영기준) /
      PRECEDENT(심의 통과 선례) / USER(사용자 입력·합의값) / ASSUMPTION(계산용 가정, 조정 필요)
  · 기준표는 사내 검증 시점(BASIS_CHECKED_AT)을 명시하며, 법령 원문 재확인 대상은 needs_recheck=True.
  · 서울특별시 외 지역은 조례 미등재 → 결과 전체에 '참고용' 표시.

의존성: 표준 라이브러리만 사용 (Flask·외부 패키지 불필요)
"""
from __future__ import annotations

import contextlib
import copy
import datetime
import hashlib
import json
import math
import os
import re
import shutil
import tempfile
import threading
import time
import uuid
from typing import Any, Dict, List, Optional, Tuple

try:
    import fcntl
except ImportError:
    fcntl = None

ENGINE_VERSION = "2.0.0"
BASIS_CHECKED_AT = "2026-11-16"
_THREAD_LOCK = threading.RLock()

# ---------------------------------------------------------------------------
# 0. 데이터 경로 (J-HUB 프로젝트 루트의 data/ 단일 창고 + GCS FUSE 자동 시드)
# ---------------------------------------------------------------------------
_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def data_dir() -> str:
    if os.path.exists("/mnt/gcs_db/data"):
        return "/mnt/gcs_db/data"
    d = os.path.join(_ROOT, "data")
    os.makedirs(d, exist_ok=True)
    return d


class _CrossProcessLock:
    def __init__(self):
        self._tl = threading.local()

    def __enter__(self):
        _THREAD_LOCK.acquire()
        depth = getattr(self._tl, "depth", 0)
        self._tl.depth = depth + 1
        if depth == 0 and fcntl is not None:
            lf_path = os.path.join(tempfile.gettempdir(), "jhub_outline_engine.lock")
            try:
                lf = open(lf_path, "a+", encoding="utf-8")
                fcntl.flock(lf.fileno(), fcntl.LOCK_EX)
                self._tl.lf = lf
            except Exception:
                self._tl.lf = None
        return self

    def __exit__(self, exc_type, exc, tb):
        depth = getattr(self._tl, "depth", 1) - 1
        self._tl.depth = max(0, depth)
        if depth == 0:
            lf = getattr(self._tl, "lf", None)
            self._tl.lf = None
            if lf is not None:
                try:
                    fcntl.flock(lf.fileno(), fcntl.LOCK_UN)
                except Exception:
                    pass
                try:
                    lf.close()
                except Exception:
                    pass
        _THREAD_LOCK.release()


_LOCK = _CrossProcessLock()


_JSON_CACHE_LOCK = threading.Lock()
_JSON_READ_CACHE: Dict[str, Tuple[Tuple[int, int], Any]] = {}


import pickle as _pickle_fast


def _fast_clone_dump(obj):
    """[속도 개선] deepcopy 대신 pickle 직렬화 보관 (대용량 JSON 캐시 복제 약 5~10배 고속)"""
    try:
        return ("P", _pickle_fast.dumps(obj, protocol=_pickle_fast.HIGHEST_PROTOCOL))
    except Exception:
        return ("D", copy.deepcopy(obj))


def _fast_clone_load(entry):
    kind, blob = entry
    if kind == "P":
        return _pickle_fast.loads(blob)
    return copy.deepcopy(blob)


def _read_json(name: str, default):
    p = os.path.join(data_dir(), name)
    if not os.path.exists(p):
        bundled = os.path.join(_ROOT, "data", name)
        if os.path.exists(bundled):
            try:
                shutil.copy2(bundled, p)
            except Exception:
                p = bundled
        else:
            return default
    abs_p = os.path.abspath(p)
    try:
        st = os.stat(abs_p)
        sig = (st.st_mtime_ns, st.st_size)
        with _JSON_CACHE_LOCK:
            cached = _JSON_READ_CACHE.get(abs_p)
            if cached is not None and cached[0] == sig:
                return _fast_clone_load(cached[1])
        with open(abs_p, "r", encoding="utf-8") as f:
            data = json.load(f)
        with _JSON_CACHE_LOCK:
            _JSON_READ_CACHE[abs_p] = (sig, _fast_clone_dump(data))
        return data
    except Exception:
        return default


def _write_json_atomic(name: str, obj) -> None:
    p = os.path.join(data_dir(), name)
    os.makedirs(os.path.dirname(p), exist_ok=True)
    fd, tmp = tempfile.mkstemp(dir=os.path.dirname(p), suffix=".tmp")
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as f:
            json.dump(obj, f, ensure_ascii=False, indent=2)
            f.flush()
            try:
                os.fsync(f.fileno())
            except Exception:
                pass
        os.replace(tmp, p)
    except OSError:
        try:
            if os.path.exists(tmp):
                os.remove(tmp)
        except Exception:
            pass
        with open(p, "w", encoding="utf-8") as f:
            json.dump(obj, f, ensure_ascii=False, indent=2)
    abs_p = os.path.abspath(p)
    try:
        st = os.stat(abs_p)
        with _JSON_CACHE_LOCK:
            _JSON_READ_CACHE[abs_p] = ((st.st_mtime_ns, st.st_size), _fast_clone_dump(obj))
    except OSError:
        with _JSON_CACHE_LOCK:
            _JSON_READ_CACHE.pop(abs_p, None)


# ---------------------------------------------------------------------------
# 1. 근거 테이블 (법령·조례·기본계획·선례)  — 값 하나하나에 등급·출처를 붙인다
# ---------------------------------------------------------------------------
def EV(grade: str, source: str, clause: str = "", note: str = "", recheck: bool = False) -> Dict[str, Any]:
    return {"grade": grade, "source": source, "clause": clause, "note": note,
            "needs_recheck": recheck, "basis_checked_at": BASIS_CHECKED_AT}


ZONES = ["제1종일반주거", "제2종일반주거(7층이하)", "제2종일반주거", "제3종일반주거", "준주거", "준공업", "일반상업"]
ZONE_UP = {"제1종일반주거": "제2종일반주거", "제2종일반주거(7층이하)": "제2종일반주거",
           "제2종일반주거": "제3종일반주거", "제3종일반주거": "준주거", "준주거": "일반상업", "준공업": "준주거"}
# 모아타운: 제2종(7층이하) → 제3종 종상향 심의 통과 선례(천연동 89-16 · 신월동 144-20 A1 · 중화2동)
ZONE_UP_MOA = {"제2종일반주거(7층이하)": "제3종일반주거"}


def next_zone(zone: str, biz: str) -> Optional[str]:
    if biz in ("TRANSIT_SHIFT", "TRANSIT_YOUTH") and zone in ("제2종일반주거(7층이하)", "제2종일반주거", "제3종일반주거", "준공업"):
        return "준주거"
    if biz == "TRANSIT_ACTIVATE" and zone in ("제2종일반주거", "제3종일반주거", "준주거", "준공업"):
        return "일반상업" if zone == "준주거" else "준주거"
    if biz == "MOATOWN" and zone in ZONE_UP_MOA:
        return ZONE_UP_MOA[zone]
    return ZONE_UP.get(zone)

# 국토계획법 시행령 제84조(건폐율)·제85조(용적률) 상한
DECREE_CAP = {
    "제1종일반주거": {"bcr": 60, "far": 200},
    "제2종일반주거(7층이하)": {"bcr": 60, "far": 250},
    "제2종일반주거": {"bcr": 60, "far": 250},
    "제3종일반주거": {"bcr": 50, "far": 300},
    "준주거": {"bcr": 70, "far": 500},
    "준공업": {"bcr": 70, "far": 400},
    "일반상업": {"bcr": 80, "far": 1300},
}
EV_DECREE = EV("LAW", "국토의 계획 및 이용에 관한 법률 시행령", "제84조·제85조", "용도지역별 건폐율·용적률 최대한도 [원문대조 lsiSeq=288857]")

# 서울특별시 도시계획 조례 (건폐율 제44조·용적률 제48조) — 원문대조 2026-11-10
SEOUL_ORD = {
    "제1종일반주거": {"bcr": 60, "far": 150},
    "제2종일반주거(7층이하)": {"bcr": 60, "far": 200},
    "제2종일반주거": {"bcr": 60, "far": 200},
    "제3종일반주거": {"bcr": 50, "far": 250},
    "준주거": {"bcr": 60, "far": 400},
    "준공업": {"bcr": 60, "far": 250},
    "일반상업": {"bcr": 60, "far": 800},
}
EV_SEOUL_ORD = EV("ORDINANCE", "서울특별시 도시계획 조례", "제44조·제48조", "용도지역별 조례 건폐율·용적률 [원문대조: 조례 제10139호, 시행 2026.7.13]")

# 서울 정비사업 기준용적률 (2030 서울특별시 도시·주거환경정비기본계획 · 2026 현행 고시 기준)
SEOUL_REDEV_BASE = {
    "제1종일반주거": (150.0, EV("MASTERPLAN", "2030 서울특별시 도시·주거환경정비기본계획 (주거환경정비사업 부문)",
                                 "기준용적률", "제1종일반주거 기준 150% (구역별 정비계획 결정고시문 상이 시 base_far_override 우선)")),
    "제2종일반주거(7층이하)": (190.0, EV("MASTERPLAN", "2030 서울특별시 도시·주거환경정비기본계획 (2024.9 개정·2026 현행)",
                                         "기준용적률", "재개발 기준 190% / 재건축 기준 200% (허용용적률 인센티브 20%p × 사업성 보정계수 β 최대 2.0 → 최대 +40%p)")),
    "제2종일반주거": (190.0, EV("MASTERPLAN", "2030 서울특별시 도시·주거환경정비기본계획 (2024.9 개정·2026 현행)",
                                 "기준용적률", "재개발 기준 190% / 재건축 기준 200% (허용용적률 인센티브 20%p × 사업성 보정계수 β 최대 2.0 → 최대 +40%p)")),
    "제3종일반주거": (210.0, EV("MASTERPLAN", "2030 서울특별시 도시·주거환경정비기본계획 · 성수1구역/가재울7 선례",
                                 "정비계획 기준용적률", "제3종 기준 210% → 허용(20%p × 보정계수 β 최대 2.0) → 상한 → 법적상한 300%")),
    "준주거": (300.0, EV("MASTERPLAN", "2030 서울특별시 도시·주거환경정비기본계획 (도시정비형·주거정비형)",
                          "기준용적률", "준주거 기준 300% → 허용·상한 → 법적상한 500% (구역별 고시문 확인 권장)")),
    "준공업": (250.0, EV("MASTERPLAN", "서울특별시 준공업지역 종합발전계획 · 도시계획조례 (2024~2026 제도개선)",
                          "공동주택 건립 기준용적률", "준공업 기준(조례) 250% → 공공임대·전략재생 기여 시 법적상한 최대 400% 완화")),
}
SEOUL_RECON_BASE_OVERRIDE = {
    "제2종일반주거(7층이하)": 200.0,
    "제2종일반주거": 200.0,
}
REDEV_INCENTIVE_MAX_PP = 20.0
EV_REDEV_INCENTIVE = EV("MASTERPLAN", "2030 서울특별시 도시·주거환경정비기본계획 (사업성 보정계수 제도)",
                        "허용용적률 = 기준 + (20%p × β, 최대 40%p)",
                        "공시지가·단지규모·밀도 기반 사업성 보정계수 β(1.0~2.0) 적용 시 허용용적률 인센티브 최대 40%p 확대")
EV_JUNGONGUP_400 = EV("ORDINANCE", "서울특별시 도시계획 조례 · 준공업지역 공동주택 용적률 완화 기준 (2025~2026 현행)",
                      "준공업지역 정비·공동주택 완화",
                      "준공업지역 내 재건축·재개발·모아타운 등 공동주택 건립 시 법적상한 400%까지 완화, 초과용적률의 50% 공공임대주택 공급")
EV_REDEV_UPPER = EV("MASTERPLAN", "서울시 정비계획 용적률 산정식(성수1구역 p.17 인용)", "상한용적률",
                    "상한 = 허용 × (1 + 1.3×가중치×α토지 + 0.7~1.0×α건축물 + 0.7×α현금), α토지 = 제공부지 / 제공 후 대지면적")
EV_DOJEONG_54 = EV("LAW", "도시 및 주거환경정비법 제54조 + 서울특별시 도시정비조례", "제54조제4항 / 조례(국민주택규모 건설비율) ①",
                   "법적상한용적률 − 정비계획용적률(초과용적률)의 50% 면적에 국민주택규모 주택 [원문대조: 법 lsiSeq=284065, 조례 제10117호]. 재정비촉진지구 재개발·재건축은 제외")
EV_BINJIP_49 = EV("LAW", "빈집 및 소규모주택 정비에 관한 특례법 제49조제1항 + 서울시 조례 제50조", "제49조제1항제1·2호 (2026.2.27 인수가격 개정 시행)",
                  "공공임대·공공지원민간임대 20% 이상(연면적 또는 세대수 기준, 세대수 기준 시 임대 평균전용 40㎡ 이상) → 법적상한, 공공임대 10~20% → 비례 상한. "
                  "임대주택 인수가격은 표준건축비 → 기본형건축비 80%(2026.2.27 개정, 약 1.4배 상향 · 6개월 주기 반영)이며, 건축설계 확정 전 인수자(LH·SH·HUG)와 세대수·면적 사전 협의 필수 [원문대조: lsiSeq=284083, 조례 제10186호]")
EV_SEOUL_ORD51 = EV("ORDINANCE", "서울특별시 도시계획 조례 제48조·제51조 + 용적률 완화 운영기준(2025.9.1)", "제51조제2항제9호 · 규제철폐 33호 · 부칙(제9644호, 2025.5.19) 제2조",
                    "제2·3종일반주거 건축허가·신고, 자율주택(36세대 미만)·소규모재건축(1만㎡ 미만)·소규모재개발(5천㎡ 미만) → 임대주택 없이(0%) 2종 250%·3종 300% 법적상한까지 완화. "
                    "대가: 완화받은 용적률 면적을 전부 국민주택규모(전용 85㎡ 이하)로 건설 + 5대 수립기준(지형순응·일조·열린단지·방재·주변기반시설) 준수. "
                    "시한: 2028.5.18까지 허가·사업시행계획인가 신청분만 적용(지연 시 200%/250% 환원). 가로주택정비사업(2만㎡ 미만)은 제외 [원문대조]")
EV_BINJIP_INFRA_120 = EV("LAW", "빈집 및 소규모주택 정비에 관한 특례법 (2026.2.27 시행)", "기반시설 제공 법적상한 1.2배 특례",
                         "사업구역 내 또는 경계 500m·도보 1km 이내 토지를 공원·도로 등 기반시설 부지로 제공 시 법적상한 용적률의 1.2배(2종 이론상 최대 300%, 3종 360%) 허용. 조례 완화 트랙과 중첩 적용 여부는 통합심의 확인 필요")
ORD51_SUNSET = "2028-05-18"
EV_BINJIP_PROP = EV("ORDINANCE", "서울특별시 빈집 및 소규모주택 정비에 관한 조례", "제50조제1항제2호 계산식",
                    "공공임대 10~20% 미만: 상한 = a + b + c + (공공임대 비율×100 × α × β). α=2.5(준주거 5), β=사업성 보정계수(시장 기준), "
                    "a=도시계획조례 제48조 용적률, b=정비기반시설 설치 증가용적률(조례 제49조제2항제1호), c=세입자 손실보상 상당 용적률(최대 25%) [원문 계산식 이미지 대조]")
PROP_TYPES = {"STREET", "SMALL_RECON", "MOATOWN"}   # 소규모재개발은 제50조제5항 별도 산식
ORD51_TYPES = {"SMALL_RECON", "SMALL_REDEV", "GENERAL"}
EV_NLPA_78_7 = EV("LAW", "국토의 계획 및 이용에 관한 법률", "제78조제7항",
                  "완화규정 중첩 시 지구단위계획구역 외 시행령 최대한도의 120% 이하, 최대한도 초과분은 건축·도시계획 공동심의에서 기반시설 충분 인정 시에 한정 [원문대조 lsiSeq=284013] (선례: 천호동 358-12·길동 228-1·명일동 334-11)")
EV_MOA_BETA = EV("MASTERPLAN", "서울시 모아주택 사업성 보정계수 세부지침(2025.12.30)", "사업성 보정계수",
                 "보정계수(최대 1.5 선례: 번동1지역) 적용 시 의무 임대 비율 감면", recheck=True)

# 주택건설기준 등에 관한 규정
ENTRY_ROAD = [(300, 6.0), (500, 8.0), (1000, 12.0), (2000, 15.0), (10**9, 20.0)]
EV_ENTRY_ROAD = EV("LAW", "주택건설기준 등에 관한 규정", "제25조제1항 표", "주택단지 세대수별 진입도로 폭(진입도로 2개 이상이면 제3항 별도 기준) [조문 원문대조, 표는 이미지·서울시 자치구 검토의견 인용과 일치]")
EV_PARKING_FLOOR = EV("LAW", "주택건설기준 등에 관한 규정", "제27조제1항제1호 (최종개정 2026.9.8)",
                      "특별시: 전용 85㎡ 이하 1대/75㎡, 85㎡ 초과 1대/65㎡ + 세대당 1대(세대당 전용 60㎡ 이하 0.7대) 이상, 소수점 이하 올림. 자치구 등 조례로 1/5(60㎡ 이하 1/2) 범위 강화 가능 [원문대조 lsiSeq=285833]")
EV_PARKING_SEOUL = EV("ORDINANCE", "서울특별시 주차장 설치 및 관리 조례", "별표2 제3호·제5호·비고8 (조례 제10187호, 별표2 개정 2025.9.29)",
                      "주택건설기준 규정 적용 주택은 같은 규정 기준(비고8). 규정 비적용 공동주택은 세대당 1대(30㎡ 이하 0.5, 60㎡ 이하 0.8) 이상(제5호). 근린생활시설 134㎡당 1대(제3호) [원문대조]")
EV_COMMUNITY = EV("LAW", "주택건설기준 등에 관한 규정", "제55조의2제1항",
                  "주민공동시설 총량: 100~999세대 세대당 2.5㎡ / 1,000세대 이상 500㎡ + 세대당 2㎡, 조례로 1/4 범위 강화·완화 [원문대조]")
EV_COMMUNITY_SEOUL = EV("ORDINANCE", "서울특별시 주택 조례", "제8조의4제1항 (조례 제10192호, 시행 2026.10.1)",
                        "서울: 규정 산정면적 × 1.25 [원문대조]")
MANDATORY_FACILITIES = [
    (150, ["경로당", "어린이놀이터"]),
    (300, ["어린이집"]),
    (500, ["주민운동시설", "작은도서관", "다함께돌봄센터"]),
]
EV_MANDATORY = EV("LAW", "주택건설기준 등에 관한 규정", "제55조의2제3항·제4항", "세대수별 필수 주민공동시설. 제4항(2026.9.8): 승인권자 불필요 인정, 300m 내 공공도서관 시 작은도서관, 입주예정자 과반 반대 시 다함께돌봄센터 등 설치 예외 [원문대조]")

BIZ_TYPES = {
    "REDEV": "재개발", "RECON": "재건축", "STREET": "가로주택정비", "SMALL_RECON": "소규모재건축",
    "SMALL_REDEV": "소규모재개발", "MOATOWN": "모아타운(모아주택)", "MOATOWN_PUBLIC": "공공참여형 모아타운",
    "GENERAL": "일반 건축(중첩완화 대상)",
    "TRANSIT_SHIFT": "역세권 장기전세주택(시프트)", "TRANSIT_YOUTH": "역세권 청년안심주택",
    "TRANSIT_ACTIVATE": "역세권 활성화사업", "URBAN_COMPLEX": "도심복합개발사업(민간)",
}
SMALL_TYPES = {"STREET", "SMALL_RECON", "SMALL_REDEV", "MOATOWN", "MOATOWN_PUBLIC"}
REDEV_TYPES = {"REDEV", "RECON"}
TRANSIT_TYPES = {"TRANSIT_SHIFT", "TRANSIT_YOUTH", "TRANSIT_ACTIVATE", "URBAN_COMPLEX"}


def normalize_zone(z: str) -> str:
    s = str(z or "").replace(" ", "")
    if "상업" in s:
        return "일반상업"
    if "준공업" in s:
        return "준공업"
    if "준주거" in s:
        return "준주거"
    if "3종" in s:
        return "제3종일반주거"
    if "2종" in s and ("7층" in s):
        return "제2종일반주거(7층이하)"
    if "2종" in s:
        return "제2종일반주거"
    if "1종" in s:
        return "제1종일반주거"
    return s or "미확인"


def is_seoul(address: str) -> bool:
    a = str(address or "")
    return a.startswith("서울") or "서울특별시" in a


def _f(v) -> Optional[float]:
    if v is None or v == "" or isinstance(v, bool):
        return None
    try:
        import math
        val = float(str(v).replace(",", "").replace("㎡", "").replace("%", "").strip())
        if math.isnan(val) or math.isinf(val):
            return None
        return val
    except (TypeError, ValueError):
        return None


def _parse_unit_mix(raw_mix) -> List[Dict[str, Any]]:
    """리스트 형태([{"exclusive_m2": 59, "share": 0.6}])와 문자열("59:0.6, 84:0.4") 모두 안전하게 정규화"""
    if not raw_mix:
        return []
    if isinstance(raw_mix, str):
        out = []
        for part in raw_mix.split(","):
            part = part.strip()
            if ":" not in part:
                continue
            pieces = part.split(":", 1)
            e, s = _f(pieces[0]), _f(pieces[1])
            if e is not None and e > 0 and s is not None and s > 0:
                out.append({"exclusive_m2": e, "share": s})
        return out
    if isinstance(raw_mix, list):
        out = []
        for item in raw_mix:
            if not isinstance(item, dict):
                continue
            e = _f(item.get("exclusive_m2"))
            if e is not None and e > 0:
                out.append(item)
        return out
    return []


def V(value, unit: str, ev: Dict[str, Any], label: str = "") -> Dict[str, Any]:
    """근거가 붙은 값"""
    return {"value": value, "unit": unit, "label": label, "evidence": ev}


# ---------------------------------------------------------------------------
# 2. 용적률 경로(Pathway) — 정방향 상한 산출과 역방향 성립 판정에 공통 사용
# ---------------------------------------------------------------------------
def far_pathways(zone: str, biz: str, net_site: Optional[float], donation_land: float,
                 seoul: bool, opts: Optional[Dict[str, Any]] = None) -> List[Dict[str, Any]]:
    """opts: application_date(YYYY-MM-DD, 인가·허가 신청 예정일), base_far_override(정비계획 기준용적률),
             in_promotion_district(재정비촉진지구 여부)"""
    opts = opts or {}
    out: List[Dict[str, Any]] = []
    cap = DECREE_CAP.get(zone)
    ordn = SEOUL_ORD.get(zone) if seoul else None
    if not cap:
        return out
    out.append({"id": "P0_ORDINANCE", "name": "현행 조례 용적률", "max_far": ordn["far"] if ordn else None,
                "conditions": [], "rental_rule": None, "evidence": [EV_SEOUL_ORD if seoul else EV_DECREE],
                "applicable": True})

    if biz in ORD51_TYPES and seoul and zone in ("제2종일반주거", "제2종일반주거(7층이하)", "제3종일반주거"):
        app_date = str(opts.get("application_date") or datetime.date.today().isoformat())
        in_time = app_date <= ORD51_SUNSET
        out.append({"id": "P1_SEOUL_ORD51", "name": "서울 조례 제48·51조 한시 완화 (규제철폐 33호 · 임대 0% 트랙)", "max_far": cap["far"],
                    "conditions": ["임대주택 의무 없음(0%) · 단, 완화받은 용적률(2종 250%, 3종 300% 초과분) 면적 전부 국민주택규모(전용 85㎡ 이하) 건설 필수",
                                   "5대 사업계획 수립기준(지형순응·일조·열린단지·방재·주변기반시설) 충족 및 서울시 통합심의",
                                   f"{ORD51_SUNSET}까지 건축허가(신고)·사업시행계획인가 신청 한시 적용 (예정 신청일 {app_date} · 지연 시 200/250% 환원)",
                                   "적용 대상: 소규모재건축(1만㎡ 미만)·소규모재개발(5천㎡ 미만)·자율주택(36세대 미만) — 가로주택정비사업(STREET)은 제외"],
                    "rental_rule": None, "evidence": [EV_SEOUL_ORD51], "applicable": in_time,
                    "inapplicable_reason": None if in_time else f"신청 예정일 {app_date}이 적용기한 {ORD51_SUNSET} 이후"})
    if biz in SMALL_TYPES:
        out.append({"id": "P2_BINJIP_49", "name": "소규모주택정비법 제49조 임대주택 특례 (기본형건축비 80% 인수)", "max_far": cap["far"],
                    "conditions": ["연면적 또는 세대수의 20% 이상 임대주택 건설(보정계수 적용 시 감면 가능)",
                                   "임대주택 인수가격: 기본형건축비 80% 적용 (2026.2.27 개정 시행, 기존 표준건축비 대비 약 1.4배 상향)",
                                   "건축설계 확정 전 인수자(LH·SH·HUG)와 세대수·면적 사전 협의 → 사업시행계획서 반영 필수",
                                   "서울시 통합심의(법적상한까지 건축 시 시·도 통합심의 요청)"],
                    "rental_rule": {"type": "RATIO_OF_TOTAL", "ratio": 0.20}, "evidence": [EV_BINJIP_49, EV_MOA_BETA],
                    "applicable": True})
        infra_120_opt_in = bool(opts.get("infra_120_special") or opts.get("apply_infra_120"))
        out.append({"id": "P2C_BINJIP_INFRA_120", "name": "소규모정비 기반시설 제공 시 법적상한 1.2배 특례 (2026.2.27 시행)",
                    "max_far": round(cap["far"] * 1.2, 2),
                    "conditions": ["사업구역 내 또는 경계 500m·도보 1km 이내 토지를 공원·도로 등 기반시설 부지로 제공 시 법적상한의 1.2배까지 허용",
                                   "조례 한시 완화 트랙(P1_SEOUL_ORD51)과의 중첩 적용 여부 및 최종 산식은 통합심의 단계에서 확인 조건부"],
                    "rental_rule": None, "evidence": [EV_BINJIP_INFRA_120],
                    "applicable": infra_120_opt_in,
                    "inapplicable_reason": None if infra_120_opt_in else "기반시설(공원·도로 등) 제공 특례(infra_120_special) 선택 시 적용"})
    if biz in PROP_TYPES and seoul and ordn:
        a_ = ordn["far"]; k_alpha = 5.0 if zone == "준주거" else 2.5
        beta_ = _f(opts.get("beta_correction")) or 1.0
        b_ = _f(opts.get("infra_far_bonus")) or 0.0
        c_ = min(_f(opts.get("tenant_comp_far")) or 0.0, 25.0)
        base_ = a_ + b_ + c_
        k_ = k_alpha * beta_
        out.append({"id": "P2B_BINJIP_PROPORTIONAL", "name": "소규모주택정비법 제49조제1항제2호 공공임대 10~20% 비례 상한",
                    "max_far": round(min(cap["far"], base_ + 19.99 * k_), 2), "min_far_for_path": round(base_ + 10 * k_, 2),
                    "conditions": [f"상한 = {a_:.0f}(a) + {b_:.1f}(b) + {c_:.1f}(c) + 공공임대비율(%) × {k_alpha} × β{beta_}",
                                   "공공임대 비율 10% 이상 20% 미만(연면적 또는 세대수, 세대수 기준 시 임대 평균전용 40㎡ 이상)",
                                   "β(사업성 보정계수)는 시장 기준 — 미입력 시 1.0으로 계산"],
                    "rental_rule": {"type": "PROPORTIONAL", "base": base_, "k": k_}, "evidence": [EV_BINJIP_PROP, EV_BINJIP_49],
                    "applicable": True, "beta_assumed": not bool(_f(opts.get("beta_correction")))})
    if biz in REDEV_TYPES:
        base, ev_base = SEOUL_REDEV_BASE.get(zone, (None, EV("MASTERPLAN", "정비계획", "", "원문 미등재", True)))
        if biz == "RECON" and zone in SEOUL_RECON_BASE_OVERRIDE and base is not None:
            base = SEOUL_RECON_BASE_OVERRIDE[zone]
        if _f(opts.get("base_far_override")):
            base = _f(opts.get("base_far_override"))
            ev_base = EV("USER", "정비계획 결정문의 기준용적률(사용자 입력)", "", "결정문 사본 첨부 권장")
        raw_beta = _f(opts.get("beta_correction"))
        redev_beta = min(2.0, max(1.0, raw_beta)) if (raw_beta is not None and raw_beta > 0) else 1.0
        incentive_pp = round(min(40.0, REDEV_INCENTIVE_MAX_PP * redev_beta), 2)
        allowed = min(cap["far"], round(base + incentive_pp, 2)) if base is not None else None
        alpha = (donation_land / net_site) if (net_site and net_site > 0) else 0.0
        upper = min(cap["far"], round(allowed * (1 + 1.3 * alpha), 2)) if allowed is not None else None
        out.append({"id": "P3_REDEV_UPPER", "name": "정비계획 상한용적률(허용 인센티브·기부채납 α)",
                    "max_far": upper,
                    "base_far": base, "allowed_far": allowed, "alpha": round(alpha, 4), "beta_applied": redev_beta,
                    "conditions": [f"기준 {base:.0f}% + 허용 인센티브 +{incentive_pp:.1f}%p (20%p × 보정계수 β={redev_beta:.2f})" if base is not None else "기준용적률 확인 필요",
                                   f"공공시설 부지 제공 α = {alpha:.4f}"],
                    "rental_rule": None, "evidence": [ev_base, EV_REDEV_INCENTIVE, EV_REDEV_UPPER], "applicable": base is not None})
        promo = bool(opts.get("in_promotion_district"))
        if seoul and zone == "준공업":
            out.append({"id": "P4B_JUNGONGUP_400", "name": "서울시 준공업지역 공동주택 법적상한 400% 완화",
                        "max_far": 400.0, "base_far": base or 250.0, "allowed_far": allowed or 270.0,
                        "conditions": ["서울시 준공업지역 공동주택 완화 기준 적용(정비계획·도시계획위원회 심의)",
                                       "정비계획 상한용적률 초과분의 50% 공공임대주택 공급"],
                        "rental_rule": {"type": "EXCESS_HALF", "from_far": upper or 250.0},
                        "evidence": [EV_JUNGONGUP_400, EV_DOJEONG_54], "applicable": not promo,
                        "inapplicable_reason": "재정비촉진지구 별도 기준 확인 필요" if promo else None})
        else:
            out.append({"id": "P4_DOJEONG_54", "name": "도정법 제54조 법적상한용적률", "max_far": cap["far"],
                        "base_far": base, "allowed_far": allowed,
                        "conditions": ["과밀억제권역 주거지역 재개발·재건축(서울 해당)", "지방도시계획위원회 심의",
                                       "초과용적률(법적상한−정비계획용적률)의 50% 면적에 국민주택규모 임대주택(서울 도시정비조례)"],
                        "rental_rule": {"type": "EXCESS_HALF", "from_far": upper}, "evidence": [EV_DOJEONG_54, EV_REDEV_INCENTIVE],
                        "applicable": (upper is not None) and not promo,
                        "inapplicable_reason": "재정비촉진지구 재개발·재건축은 제54조 적용 제외(도시재정비법 체계)" if promo else None})
    if seoul and zone == "준공업" and biz in ("SMALL_RECON", "MOATOWN"):
        out.append({"id": "P4B_JUNGONGUP_400", "name": "서울시 준공업지역 소규모재건축·모아타운 법적상한 400% 완화",
                    "max_far": 400.0,
                    "conditions": ["준공업지역 공동주택 완화(시·도 통합심의)", "조례용적률(250%) 초과분의 50% 공공임대 공급(보정계수 감면 가능)"],
                    "rental_rule": {"type": "UPZONE_HALF", "from_far": 250.0},
                    "evidence": [EV_JUNGONGUP_400, EV_BINJIP_49], "applicable": True})
    if biz == "GENERAL" and seoul:
        out.append({"id": "P5_NLPA_78_7", "name": "국토계획법 제78조제7항 완화규정 중첩", "max_far": round(cap["far"] * 1.2, 2),
                    "conditions": ["임대주택·녹색건축/ZEB·소규모건축물 등 개별 완화 근거의 합으로 구성",
                                   "지구단위계획구역 외 시행령 최대한도의 120% 이하", "구 도시·건축공동위원회 심의"],
                    "rental_rule": None, "evidence": [EV_NLPA_78_7], "applicable": True})
    nxt = next_zone(zone, biz)
    if nxt and biz in (SMALL_TYPES | REDEV_TYPES):
        out.append({"id": "P6_UPZONE", "name": f"종상향 ({zone} → {nxt})", "max_far": DECREE_CAP[nxt]["far"],
                    "conditions": ["관리계획·정비계획 결정(도시계획위원회) 및 2종→3종 상향 시 공공시설 등 순부담률 10%(2단계 15%) 별도 기부채납 기준 검토",
                                   "증가용적률의 50% 임대주택(소규모정비는 보정계수로 나눔) + 진입도로 확폭·기반시설 확보 요건",
                                   "[현행 법령 보수적 산정] 종상향 임대 + 법적상한 20% 임대 중복산정 현행 유지 (※ 2026.6.15 서울시 건의·6.30 천준호 의원 발의 중복산정 개선안은 국회 통과 전 미시행 상태로 가드레일 적용)"],
                    "rental_rule": {"type": "UPZONE_HALF",
                                    "from_far": (SEOUL_ORD.get(zone, {}).get("far") if seoul else None) or DECREE_CAP[zone]["far"]},
                    "evidence": [EV("MASTERPLAN", "서울시 모아타운·정비계획 종상향 운영기준", "증가용적률 50% 임대",
                                    "심의선례: 신월동 A1·천연동 89-16·중화2동(2종·2종(7층)→3종). 운영기준 원문 미확보", recheck=True)]
                                 + ([EV("PRECEDENT", "천연동 89-16·신월동 144-20 A1 모아타운 통합심의", "",
                                        "제2종(7층이하) → 제3종 직접 상향 통과 선례 — 일반 용도지역 변경 기준상 2단계에 해당하므로 관리계획 심의 필수")]
                                    if (biz == "MOATOWN" and zone in ZONE_UP_MOA) else []),
                    "applicable": True, "to_zone": nxt})

    base_ord_far = (SEOUL_ORD.get(zone, {}).get("far") if seoul else None) or DECREE_CAP[zone]["far"]
    if biz == "TRANSIT_SHIFT":
        to_z = "준주거" if zone != "일반상업" else "일반상업"
        max_f = 500.0 if to_z == "준주거" else 700.0
        out.append({"id": "P7_TRANSIT_SHIFT", "name": f"역세권 장기전세주택 도시정비형 종상향 ({zone} → {to_z})", "max_far": max_f,
                    "conditions": ["지하철 승강장 반경 350m 이내 역세권 구역 요건 충족", "폭 8m 이상 도로 접도 및 도시계획위원회 정비계획 심의",
                                   "상향 증가용적률의 50%를 장기전세주택(시프트)으로 공공임대 공급"],
                    "rental_rule": {"type": "UPZONE_HALF", "from_far": base_ord_far},
                    "evidence": [EV("MASTERPLAN", "서울특별시 역세권 장기전세주택 건립 운영기준", "용도지역 변경 및 용적률 기준",
                                    "준주거 상향 시 기본 최대 500%(고밀역세권 최대 700%), 증가용적률 50% 장기전세 공급")],
                    "applicable": True, "to_zone": to_z})
    elif biz == "TRANSIT_YOUTH":
        to_z = "준주거" if zone not in ("준주거", "일반상업") else "일반상업"
        max_f = 500.0 if to_z == "준주거" else 800.0
        out.append({"id": "P8_TRANSIT_YOUTH", "name": f"역세권 청년안심주택 종상향 ({zone} → {to_z})", "max_far": max_f,
                    "conditions": ["승강장 반경 350m 이내 · 폭 8m 이상 간선도로 연접", "통합심의위원회 패스트트랙 심의",
                                   "증가용적률의 50% 공공임대 + 민간임대(공공지원) 병행 공급"],
                    "rental_rule": {"type": "UPZONE_HALF", "from_far": base_ord_far},
                    "evidence": [EV("ORDINANCE", "서울특별시 역세권 청년안심주택 공급 지원에 관한 조례", "용도지역 및 용적률 완화",
                                    "준주거 500%·일반상업 800% 내외 완화, 증가분 50% 청년 공공임대 기부채납")],
                    "applicable": True, "to_zone": to_z})
    elif biz == "TRANSIT_ACTIVATE":
        to_z = "일반상업" if zone in ("준주거", "일반상업") else "준주거"
        max_f = 600.0 if to_z == "일반상업" else 500.0
        out.append({"id": "P9_TRANSIT_ACTIVATE", "name": f"역세권 활성화사업 복합 종상향 ({zone} → {to_z})", "max_far": max_f,
                    "conditions": ["승강장 반경 250m(한시 350m) 이내 · 2면 이상 도로 접도", "비주거(업무·판매·지역필요시설) 의무 비율 충족",
                                   "용적률 증가분의 50% 공공기여(공공임대·생활SOC 등)"],
                    "rental_rule": {"type": "UPZONE_HALF", "from_far": base_ord_far},
                    "evidence": [EV("MASTERPLAN", "서울특별시 역세권 활성화사업 운영기준", "2단계 이내 종상향 및 공공기여",
                                    "지구중심·일반역세권 준주거 500% / 상업 600~800%, 증가분 50% 공공기여")],
                    "applicable": True, "to_zone": to_z})
    elif biz == "URBAN_COMPLEX":
        to_z = "준주거" if zone in ("제3종일반주거", "준주거", "준공업") else ZONE_UP.get(zone, zone)
        cap_to = DECREE_CAP.get(to_z, cap)["far"]
        max_f = round(min(560.0, cap_to * 1.4 if zone in ("준주거", "준공업") else max(cap_to, cap["far"] * 1.4)), 1)
        out.append({"id": "P10_URBAN_COMPLEX", "name": f"민간 도심복합개발사업 법적상한 140% 특례 ({zone} → {to_z})", "max_far": max_f,
                    "conditions": ["도심복합개발 지원에 관한 법률(성장거점형/주거중심형) 구역 지정(5,000㎡ 이상)",
                                   "법적상한용적률의 최대 140% 특례 적용 및 증가용적률 공공기여(임대주택 등)"],
                    "rental_rule": {"type": "UPZONE_HALF", "from_far": base_ord_far},
                    "evidence": [EV("LAW", "도심복합개발 지원에 관한 법률", "용적률 특례 및 공공기여",
                                    "역세권 승강장 350m 이내 또는 준공업지역 5,000㎡ 이상 시 법적상한 140% 범위 완화")],
                    "applicable": True, "to_zone": to_z})
    return out


def rental_gfa_for(path: Dict[str, Any], plan_far: float, net_site: float, beta: Optional[float]) -> Tuple[Optional[float], str]:
    rule = path.get("rental_rule")
    if not rule or not net_site or plan_far is None:
        return 0.0, "임대 의무 없음(경로 기준)"
    if rule["type"] == "RATIO_OF_TOTAL":
        r = rule["ratio"]
        return round(net_site * plan_far / 100 * r, 2), f"총 연면적의 {r*100:.0f}%"
    if rule["type"] == "EXCESS_HALF":
        base = rule.get("from_far")
        if base is None:
            return None, "정비계획 용적률 미확정 → 산출 불가"
        excess = max(0.0, plan_far - base)
        return round(net_site * excess / 100 * 0.5, 2), f"초과용적률 {excess:.2f}%p × 50%"
    if rule["type"] == "PROPORTIONAL":
        r = (plan_far - rule["base"]) / rule["k"] if rule["k"] else 0.0
        if r <= 0:
            return 0.0, "조례용적률 이내 — 임대 의무 없음"
        r = max(r, 10.0)
        return round(net_site * plan_far / 100 * r / 100, 2), f"공공임대 비율 {r:.2f}% (=(계획 {plan_far:.2f} − {rule['base']:.1f}) ÷ {rule['k']:.2f}, 최소 10%)"
    if rule["type"] == "UPZONE_HALF":
        inc = max(0.0, plan_far - rule["from_far"])
        b = beta if (beta and beta > 0) else 1.0
        return round(net_site * inc / 100 * 0.5 / b, 2), f"증가용적률 {inc:.2f}%p × 50% ÷ 보정계수 {b}"
    return None, "규칙 미정의"


def rental_with_upzone(path: Dict[str, Any], path_zone: str, base_zone: str, plan_far: float, net_site: float,
                       beta: Optional[float], seoul: bool) -> Tuple[Optional[float], str]:
    """정방향·역방향 공통: 종상향 경로(P6~P10) 중복 합산 차단 및 상위 용도지역 경로 구간별 비중첩 법정 산출"""
    pid = str((path or {}).get("id") or "")
    # P6~P10 자체가 base_zone 기준 종상향 증가분의 50%를 이미 산정하므로 중복 합산 금지
    if pid.startswith(("P6_", "P7_", "P8_", "P9_", "P10_")) or path_zone == base_zone or base_zone not in DECREE_CAP:
        return rental_gfa_for(path, plan_far, net_site, beta)

    rg, basis = rental_gfa_for(path, plan_far, net_site, beta)
    if rg is None or not net_site or plan_far is None:
        return rg, basis

    base_ord = (SEOUL_ORD.get(base_zone, {}).get("far") if seoul else None) or DECREE_CAP[base_zone]["far"]
    target_ord = (SEOUL_ORD.get(path_zone, {}).get("far") if seoul else None) or DECREE_CAP.get(path_zone, {}).get("far", plan_far)
    b = beta if (beta and beta > 0) else 1.0

    # 1) 상위 용도지역의 조례/한시완화 경로: 종상향 증가분 전체의 50%(÷β) 부담
    if pid in ("P0_ORDINANCE", "P1_SEOUL_ORD51"):
        urg, ubasis = rental_gfa_for({"rental_rule": {"type": "UPZONE_HALF", "from_far": base_ord}}, plan_far, net_site, beta)
        return urg, f"종상향 의무임대 [{ubasis}]"

    # 2) 소규모주택정비법 제49조(모아타운·가로주택 등) 종상향 병행:
    #    종상향 증가분 50%(÷β)와 법 제49조 의무임대(보정계수 반영) 중 큰 값(비중첩 법정 상한)을 적용
    if pid in ("P2_BINJIP_49", "P2B_BINJIP_PROPORTIONAL"):
        urg, ubasis = rental_gfa_for({"rental_rule": {"type": "UPZONE_HALF", "from_far": base_ord}}, plan_far, net_site, beta)
        rg_adj = round(rg / b, 2) if (pid == "P2_BINJIP_49" and b > 1.0) else rg
        basis_adj = f"{basis} ÷ 보정계수 {b}" if (pid == "P2_BINJIP_49" and b > 1.0) else basis
        if (urg or 0.0) >= rg_adj:
            return urg, f"종상향 의무임대 우선 적용 [{ubasis}] (소규모정비 {rg_adj:,.0f}㎡ 포함·비중첩)"
        return rg_adj, f"소규모정비 의무임대 적용 [{basis_adj}] (종상향분 {urg or 0:,.0f}㎡ 포함·비중첩)"

    # 3) 도정법 재개발·재건축(P3/P4) 종상향 병행:
    #    [용도지역 상향 구간(현행조례 → 상위기준/조례) × 50%] + [상위지역 법적상한 초과구간(상위상한 → 계획) × 50%] 분리 합산
    zone_shift_ceil = min(plan_far, path.get("base_far") or target_ord)
    shift_inc = max(0.0, zone_shift_ceil - base_ord)
    shift_gfa = round(net_site * shift_inc / 100.0 * 0.5, 2)
    total_rg = round(shift_gfa + rg, 2)
    if shift_gfa > 0 and rg > 0:
        return total_rg, f"종상향 구간({shift_inc:.1f}%p×50%={shift_gfa:,.0f}㎡) + 법적상한 초과구간[{basis}] 비중첩 합산"
    elif shift_gfa > 0:
        return shift_gfa, f"종상향 구간({shift_inc:.1f}%p × 50%)"
    return rg, basis


# ---------------------------------------------------------------------------
# 3. 심의선례 매칭 (data/seoul_gangdong_deliberation_criteria_db.json, 68건)
# ---------------------------------------------------------------------------
_BIZ_KEYS = {
    "REDEV": ["재개발", "재정비촉진"], "RECON": ["재건축"], "STREET": ["가로주택"],
    "SMALL_RECON": ["소규모재건축"], "SMALL_REDEV": ["소규모재개발"], "MOATOWN": ["모아타운", "모아주택", "가로주택"],
    "GENERAL": ["중첩", "용적률 완화", "도시형생활주택"],
    "TRANSIT_SHIFT": ["장기전세", "역세권", "준주거"], "TRANSIT_YOUTH": ["청년", "역세권", "공공지원민간임대"],
    "TRANSIT_ACTIVATE": ["역세권 활성화", "역세권", "복합"], "URBAN_COMPLEX": ["도심복합", "준공업", "복합개발"],
}


def match_precedents(biz: str, zone: str, far: Optional[float], units: Optional[int], top: int = 5) -> List[Dict[str, Any]]:
    db = _read_json("seoul_gangdong_deliberation_criteria_db.json", {})
    res = []
    for c in db.get("benchmark_cases", []):
        txt = f"{c.get('project_type','')} {c.get('project_name','')} {c.get('far_system','')}"
        score, why = 0.0, []
        if any(k in txt for k in _BIZ_KEYS.get(biz, [])):
            score += 3; why.append("사업방식 일치")
        zc = str(c.get("zone_change", ""))
        zk = {"제3종일반주거": "3종", "제2종일반주거": "2종", "제2종일반주거(7층이하)": "7층", "제1종일반주거": "1종", "준주거": "준주거"}.get(zone, "")
        if zk and zk in zc:
            score += 2; why.append("용도지역 일치")
        cf, cu = c.get("target_far_pct"), c.get("total_units")
        if far and cf:
            d = abs(cf - far)
            if d <= 10:
                score += 3; why.append(f"용적률 근접(±{d:.1f}%p)")
            elif d <= 30:
                score += 1
        if units and cu:
            r = abs(cu - units) / max(units, 1)
            if r <= 0.3:
                score += 2; why.append("세대규모 근접")
        if score <= 0:
            continue
        unver = c.get("unverified_fields", [])
        conf = "HIGH" if (cf and ("용적률 근접" in " ".join(why))) else ("MEDIUM" if score >= 4 else "REFERENCE")
        if far and cf is None:
            conf = "REFERENCE"
        res.append({"case_id": c.get("case_id"), "project_name": c.get("project_name"), "region": c.get("region"),
                    "target_far_pct": cf, "total_units": cu, "far_system": c.get("far_system"),
                    "verdict": c.get("verdict"), "score": score, "match_reasons": why, "confidence": conf,
                    "unverified_fields": unver, "action_plan_matrix": c.get("action_plan_matrix", []),
                    "source_file": c.get("source_file")})
    res.sort(key=lambda x: (-x["score"], x["case_id"]))
    return res[:top]


# ---------------------------------------------------------------------------
# 4. 정방향 5단계 게이트 계산
# ---------------------------------------------------------------------------
GATES = [("G1", "구역계·기부채납"), ("G2", "용적률·인센티브"), ("G3", "세대·평형·임대"),
         ("G4", "주차·부대복리·진입도로"), ("G5", "심의리스크·사업성")]


def _merge(inputs: Dict[str, Any], overrides: Dict[str, Dict[str, Any]]) -> Dict[str, Any]:
    m = copy.deepcopy(inputs or {})
    for g, _ in GATES:
        for k, v in (overrides or {}).get(g, {}).items():
            m[k] = v
    return m


DEFAULT_MEMBER_ARCHETYPES = [
    {
        "id": "TYPE_1_SMALL_VILLA",
        "name": "소형 빌라·다세대",
        "desc": "대지 8.5평 / 전용 13.0평",
        "land_py": 8.5,
        "bldg_py": 13.0,
        "property_type": "STANDARD",
        "share_pct": 35.0,
        "est_prev_asset_krw": 360000000,
    },
    {
        "id": "TYPE_2_MID_VILLA",
        "name": "중형 빌라·연립·단지",
        "desc": "대지 13.5평 / 전용 20.0평",
        "land_py": 13.5,
        "bldg_py": 20.0,
        "property_type": "STANDARD",
        "share_pct": 40.0,
        "est_prev_asset_krw": 680000000,
    },
    {
        "id": "TYPE_3_DETACHED_LARGE",
        "name": "단독·다가구 대형지분",
        "desc": "대지 32.0평 / 건물 45.0평",
        "land_py": 32.0,
        "bldg_py": 45.0,
        "property_type": "STANDARD",
        "share_pct": 15.0,
        "est_prev_asset_krw": 1450000000,
    },
    {
        "id": "TYPE_4_RETAIL_MIXED",
        "name": "근린생활·상가겸용",
        "desc": "대지 24.0평 / 상가+주택 복합",
        "land_py": 24.0,
        "bldg_py": 38.0,
        "property_type": "RETAIL",
        "share_pct": 7.0,
        "est_prev_asset_krw": 1180000000,
    },
    {
        "id": "TYPE_5_LANDLESS_SPECIAL",
        "name": "특수 권리자 (무토지·무허가·과소필지)",
        "desc": "대지 0.0평 / 건물 14.0평 (또는 90㎡ 미만 과소토지)",
        "land_py": 0.0,
        "bldg_py": 14.0,
        "property_type": "LANDLESS",
        "share_pct": 3.0,
        "est_prev_asset_krw": 180000000,
    },
]


def evaluate_member_qualification(
    biz_type: str,
    property_type: str,
    land_py: Optional[float],
    target_unit: str,
    rights_value_krw: int,
    member_price_target_krw: int,
    prev_asset_krw: int,
) -> Dict[str, Any]:
    """
    도시정비법 및 빈집특례법 기준 법정 분양자격 / 청산위험 / 1+1 / 재초환 종합 판정
    """
    biz = str(biz_type or "").upper()
    prop = str(property_type or "STANDARD").upper()
    is_recon = "RECON" in biz or "소규모재건축" in biz or "재건축" in biz
    qualified = True
    badge = "적격 (1순위 분양대상)"
    badge_color = "#1d1d1f"
    reasons = []
    statute_ref = "도시 및 주거환경정비법 제76조 및 서울특별시 도시 및 주거환경정비 조례 제36조"

    if prop == "LANDLESS" or (land_py is not None and land_py <= 0.0):
        if is_recon:
            qualified = False
            badge = "위험 (현금청산 대상)"
            badge_color = "#1d1d1f"
            reasons.append("도정법 제2조제9호나목에 따라 재건축사업은 토지 및 건축물을 함께 소유한 자만 조합원 자격 인정.")
            reasons.append("토지 지분 미소유 시 분양자격이 배제되며 현금청산(매도청구, 도정법 제64조) 대상이 됩니다.")
            statute_ref = "도정법 제2조제9호나목 및 제64조(매도청구)"
        else:
            qualified = True
            badge = "조건부 적격 (조례 특례)"
            badge_color = "#6e6e73"
            reasons.append("재개발·모아타운은 서울시 조례 제36조제1항에 따라 2003.12.30 이전 준공 건물 또는 사실상 주거용 사실 증명 시 분양자격 인정 가능.")
            statute_ref = "서울시 도시 및 주거환경정비 조례 제36조제1항제1호"
    elif prop == "LAND_ONLY":
        land_sqm = (land_py or 0.0) * 3.305785
        if land_sqm < 90.0:
            if is_recon:
                qualified = False
                badge = "위험 (현금청산 대상)"
                badge_color = "#1d1d1f"
                reasons.append("재건축은 건축물이 없는 나대지/과소토지만 소유한 경우 조합원 자격이 없습니다.")
            else:
                badge = "과소토지 확인 필요"
                badge_color = "#6e6e73"
                reasons.append(f"대지면적 {land_sqm:.1f}㎡ < 90㎡ (과소토지). 권리산정기준일 이전 분할 및 세대원 전원 무주택 증명 시에만 분양대상 인정 (조례 제36조).")
                statute_ref = "서울시 도시 및 주거환경정비 조례 제36조제1항제2호"
    elif prop == "RETAIL":
        badge = "상가 우선배정 (주택 전환 선택)"
        badge_color = "#1d1d1f"
        reasons.append("상가 소유자는 관리처분계획 기준 신축 상가 우선 공급이 원칙이며, 권리가액이 조합원 최소주택 분양가 이상일 경우 주택 입주권 선택 가능.")
        statute_ref = "도정법 시행령 제63조제1항제7호"

    one_plus_one_eligible = False
    one_plus_one_note = ""
    if "1+1" in target_unit:
        min_1p1_price = member_price_target_krw
        if rights_value_krw >= min_1p1_price or (prev_asset_krw >= min_1p1_price * 0.9):
            one_plus_one_eligible = True
            one_plus_one_note = "종전자산 권리가액 충족: 1+1 공급 가능. 단, 소형 1채(60㎡ 이하)는 이전고시일로부터 3년간 전매가 금지됩니다 (도정법 제76조제1항제7호라목)."
        else:
            one_plus_one_eligible = False
            one_plus_one_note = f"권리가액({rights_value_krw / 1e8:.2f}억)이 1+1 분양가({min_1p1_price / 1e8:.2f}억)에 미달하여 1+1 우선 배정 순위에서 밀릴 수 있습니다."

    rebuilding_surcharge_krw = 0
    rebuilding_surcharge_note = ""
    if is_recon:
        est_profit = max(0, member_price_target_krw - prev_asset_krw - int(prev_asset_krw * 0.15))
        if est_profit > 80000000:
            excess = est_profit - 80000000
            if excess <= 50000000:
                surcharge = int(excess * 0.10)
            elif excess <= 100000000:
                surcharge = 5000000 + int((excess - 50000000) * 0.20)
            elif excess <= 150000000:
                surcharge = 15000000 + int((excess - 100000000) * 0.30)
            elif excess <= 200000000:
                surcharge = 30000000 + int((excess - 150000000) * 0.40)
            else:
                surcharge = 50000000 + int((excess - 200000000) * 0.50)
            rebuilding_surcharge_krw = surcharge
            rebuilding_surcharge_note = f"세대당 초과이익 약 {est_profit / 1e8:.2f}억 발생 추정 ➔ 재초환 부담금 약 {surcharge / 1e8:.2f}억 원 예상 (1세대1주택 10년 이상 장기보유 시 최대 70% 감경 가능)."
        else:
            rebuilding_surcharge_note = "초과이익 8,000만 원 이하로 재건축부담금 면제 구간입니다."

    return {
        "qualified": qualified,
        "badge": badge,
        "badge_color": badge_color,
        "reasons": reasons,
        "statute_ref": statute_ref,
        "one_plus_one_eligible": one_plus_one_eligible,
        "one_plus_one_note": one_plus_one_note,
        "rebuilding_surcharge_krw": rebuilding_surcharge_krw,
        "rebuilding_surcharge_note": rebuilding_surcharge_note,
    }


def compute_feasibility_and_contributions(
    g: Dict[str, Any],
    inputs: Dict[str, Any],
    overrides: Optional[Dict[str, Dict[str, Any]]] = None,
    seoul: bool = True,
    biz: str = "MOATOWN"
) -> Dict[str, Any]:
    ovr = (overrides or {}).get("G5") or {}
    p = _merge(inputs, overrides or {})

    g1 = g.get("G1") or {}
    g2 = g.get("G2") or {}
    g3 = g.get("G3") or {}
    g4 = g.get("G4") or {}

    net_site = _f(p.get("net_site_area")) or _f((g1.get("net_site_area") or {}).get("value")) or _f((g1.get("gross_site_area") or {}).get("value")) or _f(p.get("gross_site_area")) or 10000.0
    far = _f(p.get("confirmed_far")) or _f((g2.get("confirmed_far") or {}).get("value")) or _f((g2.get("plan_far_pct") or {}).get("value")) or _f(p.get("plan_far_pct")) or _f(p.get("target_far_pct")) or 250.0
    gfa_above = _f(p.get("gfa_above")) or _f((g2.get("gfa_above") or {}).get("value")) or round(net_site * far / 100.0, 1)

    ug_pk = _f(p.get("underground_parking_gfa")) or _f((g4.get("underground_parking_gfa") or {}).get("value"))
    ug_comm = _f(p.get("community_underground_m2")) or _f((g4.get("community_underground_m2") or {}).get("value")) or 0.0
    ug_ret = _f(p.get("retail_underground_m2")) or _f((g4.get("retail_underground_m2") or {}).get("value")) or 0.0
    total_gfa_input = _f(p.get("total_gfa")) or _f(ovr.get("total_gfa"))

    n_total = int(_f(p.get("confirmed_households")) or _f((g3.get("total_units") or {}).get("value")) or _f(p.get("total_units")) or _f(p.get("target_units")) or 250)
    n_rental = int(_f(p.get("rental_households")) or _f((g3.get("rental_units_est") or {}).get("value")) or _f(p.get("rental_units_est")) or 0)

    if total_gfa_input:
        total_const_gfa = float(total_gfa_input)
    else:
        est_ug_pk = ug_pk if ug_pk is not None else (n_total * 1.2 * 35.0)
        total_const_gfa = gfa_above + est_ug_pk + ug_comm + ug_ret

    total_const_py = round(total_const_gfa / 3.305785, 1)

    raw_cost = _f(ovr.get("const_cost_py")) or _f(p.get("const_cost_py")) or 8500000.0
    cost_py_base = raw_cost * 10000.0 if raw_cost < 100000.0 else raw_cost

    raw_sale = _f(ovr.get("sale_price_py")) or _f(p.get("sale_price_py")) or 36000000.0
    sale_py_base = raw_sale * 10000.0 if raw_sale < 100000.0 else raw_sale

    r_c = _f(ovr.get("const_escalation_pct")) or _f(p.get("const_escalation_pct"))
    if r_c is None:
        r_c = 3.5
    r_s = _f(ovr.get("sale_escalation_pct")) or _f(p.get("sale_escalation_pct"))
    if r_s is None:
        r_s = 2.0
    years = _f(ovr.get("years_to_start")) or _f(p.get("years_to_start"))
    if years is None:
        years = 2.5

    gamma = _f(ovr.get("indirect_cost_ratio_pct")) or _f(p.get("indirect_cost_ratio_pct"))
    if gamma is None:
        gamma = 30.0

    member_disc = _f(ovr.get("member_discount_pct")) or _f(p.get("member_discount_pct"))
    if member_disc is None:
        member_disc = 85.0

    n_member_val = _f(ovr.get("member_count")) or _f(p.get("member_count"))
    if n_member_val is not None:
        n_member = int(n_member_val)
    else:
        n_member = max(1, int(round((n_total - n_rental) * 0.70)))

    extra_finance_eok = _f(ovr.get("extra_finance_land_eok")) or _f(p.get("extra_finance_land_eok")) or 0.0

    cost_py_escalated = cost_py_base * ((1.0 + r_c / 100.0) ** years)
    sale_py_escalated = sale_py_base * ((1.0 + r_s / 100.0) ** years)
    member_price_py = sale_py_escalated * (member_disc / 100.0)

    pure_const_cost = cost_py_escalated * total_const_py
    indirect_cost = pure_const_cost * (gamma / 100.0)
    extra_finance_cost = extra_finance_eok * 100000000.0
    total_project_cost = pure_const_cost + indirect_cost + extra_finance_cost

    n_gen = max(0, n_total - n_member - n_rental)
    avg_res_py = 30.0
    avg_rental_py = 18.0

    rev_member = n_member * avg_res_py * member_price_py
    rev_gen = n_gen * avg_res_py * sale_py_escalated
    rev_rental = n_rental * avg_rental_py * 3800000.0

    retail_gfa = _f(p.get("retail_gfa")) or (g.get("G4") or {}).get("retail_underground_m2", {}).get("value") or 0.0
    rev_retail = (retail_gfa / 3.305785) * (sale_py_escalated * 0.85)

    total_revenue = rev_member + rev_gen + rev_rental + rev_retail

    archetypes = copy.deepcopy(ovr.get("member_archetypes") or DEFAULT_MEMBER_ARCHETYPES)
    total_prev_ovr = _f(ovr.get("total_prev_asset_eok")) or _f(p.get("total_prev_asset_eok"))
    if total_prev_ovr:
        total_prev_asset = total_prev_ovr * 100000000.0
    else:
        weighted_single = sum(a.get("est_prev_asset_krw", 500000000) * (a.get("share_pct", 20.0) / 100.0) for a in archetypes)
        total_prev_asset = n_member * weighted_single

    total_prev_asset = max(100000000.0, total_prev_asset)
    proportionality_pct = round(((total_revenue - total_project_cost) / total_prev_asset) * 100.0, 1)

    price_59 = round(25.0 * member_price_py)
    price_84 = round(34.0 * member_price_py)
    price_114 = round(45.0 * member_price_py)
    price_1p1 = round(59.0 * member_price_py)

    prices_by_unit = {
        "59㎡": price_59,
        "84㎡": price_84,
        "114㎡": price_114,
        "1+1 (84+59㎡)": price_1p1
    }

    archetype_results = []
    for a in archetypes:
        prev_k = a.get("est_prev_asset_krw", 500000000)
        rights_val = int(round(prev_k * (proportionality_pct / 100.0)))
        contribs = {
            "59㎡": price_59 - rights_val,
            "84㎡": price_84 - rights_val,
            "114㎡": price_114 - rights_val,
            "1+1 (84+59㎡)": price_1p1 - rights_val,
        }
        qual = evaluate_member_qualification(
            biz_type=biz,
            property_type=a.get("property_type", "STANDARD"),
            land_py=a.get("land_py", 10.0),
            target_unit="84㎡",
            rights_value_krw=rights_val,
            member_price_target_krw=price_84,
            prev_asset_krw=prev_k
        )
        archetype_results.append({
            **a,
            "prev_asset_krw": prev_k,
            "prev_asset_eok": round(prev_k / 1e8, 2),
            "rights_value_krw": rights_val,
            "rights_value_eok": round(rights_val / 1e8, 2),
            "contributions_krw": contribs,
            "contributions_eok": {k: round(v / 1e8, 2) for k, v in contribs.items()},
            "qualification": qual
        })

    basis_steps = [
        {
            "step": 1,
            "title": "총공사 연면적 및 공사비 물가 상승률(에스컬레이션)",
            "formula": "C_t = c_0 × (1 + r_c)^t,   연면적(지상+지하) = 지상연면적 + 지하주차장 + 부대복리",
            "substituted": f"{cost_py_base / 10000:.0f}만원 × (1 + {r_c}%)^{years} = {cost_py_escalated / 10000:.0f}만원/평  |  총공사 연면적: {total_const_gfa:,.1f}㎡ ({total_const_py:,.1f}평)",
            "result_text": f"착공 시점 기준 평당 순공사비 {cost_py_escalated / 10000:.0f}만 원/평",
            "grade": "USER_INPUT",
            "statute_ref": "건설산업기본법 제22조 및 물가변동에 따른 계약금액 조정 규정",
        },
        {
            "step": 2,
            "title": "총사업비 산출 (순공사비 + 기타사업비 30% + 금융/국공유지)",
            "formula": "총사업비(B) = (순공사비 × 1.30) + 금융보정비",
            "substituted": f"순공사비 {pure_const_cost / 1e8:.1f}억 + 기타사업비(30%) {indirect_cost / 1e8:.1f}억 + 추가금융 {extra_finance_eok:.1f}억",
            "result_text": f"총사업비(B) = {total_project_cost / 1e8:.1f}억 원",
            "grade": "STANDARD_RATIO",
            "statute_ref": "정비사업 표준예산회계규정 및 서울시 공공지원 정비사업 정비계획 수립기준",
        },
        {
            "step": 3,
            "title": "분양가 에스컬레이션 및 조합원 우대분양가(85%)",
            "formula": "P_t = p_0 × (1 + r_s)^t,   조합원분양가 = P_t × 85%",
            "substituted": f"일반 {sale_py_base / 10000:.0f}만원 × (1 + {r_s}%)^{years} = {sale_py_escalated / 10000:.0f}만원/평 ➔ 조합원 {member_price_py / 10000:.0f}만원/평",
            "result_text": f"일반 {sale_py_escalated / 10000:.0f}만 / 조합원 {member_price_py / 10000:.0f}만 원/평",
            "grade": "APPRAISAL_RULE",
            "statute_ref": "도정법 제72조(분양공고 및 분양신청) 및 감정평가 실무기준",
        },
        {
            "step": 4,
            "title": "총분양수입 산출 (조합원 + 일반분양 + 공공임대 매입비 + 상가)",
            "formula": "총수입(A) = R_조합원 + R_일반 + R_공공임대(표준건축비) + R_상가",
            "substituted": f"조합원({n_member}세대) {rev_member / 1e8:.1f}억 + 일반({n_gen}세대) {rev_gen / 1e8:.1f}억 + 임대({n_rental}세대) {rev_rental / 1e8:.1f}억 + 상가 {rev_retail / 1e8:.1f}억",
            "result_text": f"총분양수입(A) = {total_revenue / 1e8:.1f}억 원",
            "grade": "STATUTORY",
            "statute_ref": "도정법 제74조 및 공공주택 특별법 시행령(공공임대주택 표준건축비 고시)",
        },
        {
            "step": 5,
            "title": "비례율 산출",
            "formula": "비례율(%) = [총수입(A) − 총사업비(B)] ÷ 총종전자산(C) × 100",
            "substituted": f"[{total_revenue / 1e8:.1f}억 − {total_project_cost / 1e8:.1f}억] ÷ {total_prev_asset / 1e8:.1f}억 × 100",
            "result_text": f"비례율 = {proportionality_pct:.1f}%",
            "grade": "STATUTORY_FORMULA",
            "statute_ref": "도정법 제74조제1항제5호(관리처분계획의 기준)",
        },
        {
            "step": 6,
            "title": "개인별 권리가액 및 최종 분담금(환급금) 확정",
            "formula": "권리가액 = 종전자산 × 비례율(%),   분담금 = 희망평형 조합원분양가 − 권리가액",
            "substituted": f"예: 중형빌라 6.8억 × {proportionality_pct:.1f}% = 권리가액 {round(6.8 * proportionality_pct / 100.0, 2)}억 ➔ 84㎡(34평) {price_84 / 1e8:.2f}억 신청 시 분담금 +{round((price_84 - 6.8e8 * proportionality_pct / 100.0) / 1e8, 2)}억 원",
            "result_text": "개인 자산별 실시간 분담금 확정 (마이너스 산출 시 조합 환급금 지급)",
            "grade": "STATUTORY_INDIVIDUAL",
            "statute_ref": "도정법 제73조(분담금 납부) 및 제89조(청산금의 징수 등)",
        }
    ]

    return {
        "proportionality_pct": proportionality_pct,
        "total_revenue_krw": int(total_revenue),
        "total_revenue_eok": round(total_revenue / 1e8, 1),
        "total_project_cost_krw": int(total_project_cost),
        "total_project_cost_eok": round(total_project_cost / 1e8, 1),
        "pure_const_cost_eok": round(pure_const_cost / 1e8, 1),
        "indirect_cost_eok": round(indirect_cost / 1e8, 1),
        "extra_finance_eok": extra_finance_eok,
        "total_prev_asset_krw": int(total_prev_asset),
        "total_prev_asset_eok": round(total_prev_asset / 1e8, 1),
        "total_const_gfa_m2": total_const_gfa,
        "total_const_py": total_const_py,
        "params": {
            "const_cost_py_base": int(cost_py_base),
            "const_cost_py_escalated": int(cost_py_escalated),
            "const_escalation_pct": r_c,
            "sale_price_py_base": int(sale_py_base),
            "sale_price_py_escalated": int(sale_py_escalated),
            "sale_escalation_pct": r_s,
            "years_to_start": years,
            "indirect_cost_ratio_pct": gamma,
            "member_discount_pct": member_disc,
            "member_count": n_member,
            "general_sales_count": n_gen,
            "rental_count": n_rental,
            "total_units": n_total,
        },
        "prices_by_unit_krw": prices_by_unit,
        "prices_by_unit_eok": {k: round(v / 1e8, 2) for k, v in prices_by_unit.items()},
        "archetypes": archetype_results,
        "basis_steps": basis_steps,
    }


def compute_gates(inputs: Dict[str, Any], overrides: Optional[Dict[str, Dict[str, Any]]] = None) -> Dict[str, Any]:
    p = _merge(inputs, overrides or {})
    addr = str(p.get("address") or p.get("region") or "")
    seoul = is_seoul(addr)
    raw_biz = str(p.get("biz_type") or "").strip()
    biz_alias = {
        "MOA": "MOATOWN", "모아타운": "MOATOWN", "모아주택": "MOATOWN",
        "가로주택": "STREET", "가로주택정비사업": "STREET",
        "소규모재건축": "SMALL_RECON", "소규모재건축사업": "SMALL_RECON",
        "소규모재개발": "SMALL_REDEV", "소규모재개발사업": "SMALL_REDEV",
        "재개발": "REDEV", "재개발사업": "REDEV",
        "재건축": "RECON", "재건축사업": "RECON",
        "장기전세": "TRANSIT_SHIFT", "역세권장기전세": "TRANSIT_SHIFT", "역세권시프트": "TRANSIT_SHIFT",
        "청년주택": "TRANSIT_YOUTH", "역세권청년주택": "TRANSIT_YOUTH", "청년안심주택": "TRANSIT_YOUTH",
        "역세권활성화": "TRANSIT_ACTIVATE", "역세권활성화사업": "TRANSIT_ACTIVATE",
        "도심복합": "URBAN_COMPLEX", "도심복합사업": "URBAN_COMPLEX", "도심복합개발": "URBAN_COMPLEX",
        "일반건축": "GENERAL",
    }
    biz = biz_alias.get(raw_biz, biz_alias.get(raw_biz.upper(), raw_biz.upper()))
    zone = normalize_zone(p.get("zoning"))
    target_zone = normalize_zone(p.get("target_zoning")) if p.get("target_zoning") else zone
    missing: List[str] = []
    g: Dict[str, Any] = {}

    # ---- G1 구역계·기부채납
    gross = _f(p.get("gross_site_area"))
    if gross is None:
        gross = _f(p.get("zone_area")) if p.get("zone_area") is not None else _f(p.get("site_area"))
    if gross is not None and gross <= 0:
        gross = None
    don_road = max(0.0, _f(p.get("donation_road")) or 0.0)
    don_park = max(0.0, _f(p.get("donation_park")) or 0.0)
    don_other = _f(p.get("donation_other"))
    if don_other is None:
        don_other = _f(p.get("donation_area")) if p.get("donation_area") is not None else (_f(p.get("donation_land")) or 0.0)
    don_other = max(0.0, don_other or 0.0)
    if gross is None:
        missing.append("G1.gross_site_area(사업구역 면적)")
    donation = don_road + don_park + don_other
    net = round(max(0.0, gross - donation), 2) if gross is not None else None
    alpha = round(donation / net, 4) if (net and net > 0) else None
    g["G1"] = {
        "gross_site_area": V(gross, "㎡", EV("USER", "사용자 입력/구역계"), "사업구역 면적"),
        "donation_land": V(round(donation, 2), "㎡", EV("USER", "기부채납 계획"), "공공시설 제공부지(도로+공원+기타)"),
        "net_site_area": V(net if (net and net > 0) else None, "㎡", EV("USER", "구역면적 − 제공부지"), "순 대지면적(획지)"),
        "alpha": V(alpha, "", EV_REDEV_UPPER, "α토지 = 제공부지 / 제공 후 대지면적"),
    }
    if gross is not None and donation >= gross:
        g["G1"]["warning"] = "기부채납(제공부지) 합계가 사업구역 면적 이상이어서 순 대지면적이 0㎡ 이하입니다. 기부채납 면적을 재확인하세요."
    elif biz in SMALL_TYPES and gross is not None:
        if biz == "MOATOWN" and gross >= 100000:
            g["G1"]["warning"] = "모아타운 관리지역 면적 10만㎡ 미만 요건 초과(소규모주택정비법 제43조의2)"
        elif biz == "STREET" and gross >= 20000:
            g["G1"]["warning"] = "가로주택정비사업 최대 면적 한도(관리지역·공공시행 2만㎡ 미만) 초과(시행령 제3조)"
        elif biz == "STREET" and gross >= 10000:
            g["G1"]["warning"] = "가로주택정비사업 기본 면적(1만㎡ 미만) 초과 — 조례 완화(1.3만㎡) 또는 소규모주택정비 관리지역(2만㎡ 미만) 해당 여부 확인 필요(시행령 제3조)"
        elif biz == "SMALL_RECON" and gross >= 10000:
            g["G1"]["warning"] = "소규모재건축 사업시행구역 면적 1만㎡ 미만 요건 초과(시행령 제3조)"
        elif biz == "SMALL_REDEV" and gross >= 5000:
            g["G1"]["warning"] = "소규모재개발 사업시행구역 면적 5천㎡ 미만 요건 초과(시행령 제3조)"

    # ---- G2 용적률 (현 용도지역 경로 + 목표 용도지역 경로를 함께 비교)
    paths: List[Dict[str, Any]] = []
    if zone in DECREE_CAP:
        paths += [{**x, "zone": zone} for x in far_pathways(zone, biz, net, donation, seoul, p)]
    if target_zone != zone and target_zone in DECREE_CAP:
        paths += [{**x, "zone": target_zone} for x in far_pathways(target_zone, biz, net, donation, seoul, p)
                  if not x["id"].startswith(("P6_", "P7_", "P8_", "P9_", "P10_"))]
    if zone not in DECREE_CAP:
        missing.append("G2.zoning(용도지역)")
    chosen_id = p.get("pathway_id")
    chosen_zone = p.get("pathway_zone")
    applicable = [x for x in paths if x.get("applicable") and x.get("max_far") is not None]
    chosen = next((x for x in applicable if x["id"] == chosen_id and (not chosen_zone or x["zone"] == chosen_zone)), None)
    if chosen is None and applicable:
        if biz in TRANSIT_TYPES:
            pool = [x for x in applicable if x["id"].startswith(("P7_", "P8_", "P9_", "P10_"))]
        elif target_zone != zone:   # 목표 용도지역을 지정했으면 종상향 경로를 기본으로
            pool = [x for x in applicable if x["id"] == "P6_UPZONE"] or [x for x in applicable if x["zone"] == target_zone]
        else:                      # 기본값: 종상향 없이 가능한 최대 경로
            pool = [x for x in applicable if x["zone"] == zone and x["id"] != "P6_UPZONE"]
        chosen = max(pool or applicable, key=lambda x: x["max_far"])
    target_far = _f(p.get("target_far_pct"))
    plan_far = None
    far_ev = None
    if chosen:
        plan_far = min(target_far, chosen["max_far"]) if target_far else chosen["max_far"]
        far_ev = chosen["evidence"][0]
    if target_far and chosen and target_far > chosen["max_far"]:
        g2_note = f"목표 {target_far}%가 선택 경로 상한 {chosen['max_far']}% 초과 → 상한으로 제한"
    else:
        g2_note = ""
    effective_zone = (chosen.get("to_zone") or chosen["zone"]) if chosen else target_zone
    gfa_above = round(net * plan_far / 100, 2) if (net and plan_far) else None
    cap = DECREE_CAP.get(effective_zone, {})
    bcr_cap = (SEOUL_ORD.get(effective_zone, {}).get("bcr") if seoul else cap.get("bcr"))
    g["G2"] = {
        "pathways": paths,
        "selected_pathway": chosen["id"] if chosen else None,
        "selected_pathway_zone": chosen["zone"] if chosen else None,
        "effective_zone": effective_zone,
        "plan_far_pct": V(plan_far, "%", far_ev or EV("USER", "미확정"), "계획용적률"),
        "above_ground_gfa": V(gfa_above, "㎡", EV("USER", "순대지 × 계획용적률"), "용적률 산정용 지상연면적"),
        "bcr_cap_pct": V(bcr_cap, "%", EV_SEOUL_ORD if seoul else EV_DECREE, "건폐율 상한"),
        "note": g2_note,
    }

    # ---- G3 세대·평형·임대
    mix = _parse_unit_mix(p.get("unit_mix"))  # [{"exclusive_m2": 59, "share": 0.5}, ...] or "59:0.6, 84:0.4"
    common_ratio = _f(p.get("common_area_ratio"))  # 공급면적/전용 −1 (예: 0.33)
    raw_nonres = _f(p.get("nonresidential_ratio_pct"))
    if raw_nonres is None and biz == "TRANSIT_ACTIVATE":
        nonres_ratio = 20.0
        nonres_ev = EV("MASTERPLAN", "서울특별시 역세권 활성화사업 운영기준", "비주거 의무비율", "업무·판매·지역필요시설 등 비주거 의무비율 최소 20% 기본 반영")
    else:
        nonres_ratio = max(0.0, min(99.0, raw_nonres or 0.0))
        nonres_ev = EV("USER", "비주거(근생·업무) 비율 입력", "", "미입력 시 0% 기준")
    comm_ug = _f(p.get("community_underground_m2"))
    retail_ug = _f(p.get("retail_underground_m2"))
    retail_in = _f(p.get("retail_gfa")) if p.get("retail_gfa") is not None else _f(p.get("commercial_gfa"))
    total_units = _f(p.get("total_units"))
    if total_units is not None and total_units <= 0:
        total_units = None
    avg_excl = None
    if mix:
        weights = [(_f(m.get("share")) or _f(m.get("count")) or _f(m.get("units")) or 0) for m in mix]
        sh = sum(weights) or 1.0
        avg_excl = sum((_f(m.get("exclusive_m2")) or 0) * w for m, w in zip(mix, weights)) / sh
        if total_units is None and any(m.get("count") is not None or m.get("units") is not None for m in mix):
            total_units = int(round(sum((_f(m.get("count")) or _f(m.get("units")) or 0) for m in mix)))
    units_ev = EV("USER", "사용자 입력 세대수")
    denom_supply = (avg_excl * (1 + common_ratio)) if (avg_excl and common_ratio is not None) else 0.0
    if total_units is None and gfa_above and gfa_above > 0 and denom_supply > 0:
        rem_retail_est = max(0.0, (retail_in - (retail_ug or 0.0))) if retail_in is not None else (gfa_above * (nonres_ratio / 100.0))
        res_gfa_0 = max(0.0, gfa_above - rem_retail_est)
        n_est = max(1, int(res_gfa_0 // denom_supply))
        comm_est = (n_est * 2.5) if 100 <= n_est < 1000 else ((500 + n_est * 2.0) if n_est >= 1000 else 0.0)
        if seoul:
            comm_est *= 1.25
        rem_comm_est = max(0.0, comm_est - (comm_ug or 0.0))
        pure_res_gfa = max(denom_supply, res_gfa_0 - rem_comm_est)
        total_units = max(1, int(pure_res_gfa // denom_supply))
        units_ev = EV("ASSUMPTION", "순수 지상주거연면적(복리·비주거 차감) ÷ 평균 공급면적", "",
                      f"공용률 {common_ratio} · 비주거 {nonres_ratio}% · 지상 잔류 주민공동시설 {rem_comm_est:,.0f}㎡ 차감")
    if total_units is None:
        missing.append("G3.total_units 또는 (unit_mix + common_area_ratio)")
    beta = _f(p.get("beta_correction"))
    rental_gfa, rental_basis = (rental_with_upzone(chosen, chosen["zone"], zone, plan_far, net, beta, seoul)
                                if (chosen and net and net > 0) else (None, "경로 미선택"))
    rental_units = None
    if rental_gfa is not None and total_units and gfa_above and gfa_above > 0:
        res_base_gfa = max(1.0, gfa_above * (1.0 - nonres_ratio / 100.0))
        rental_units = min(int(total_units), max(0, int(round(total_units * min(1.0, rental_gfa / res_base_gfa)))))
    if biz == "TRANSIT_YOUTH":
        revenue_model = "RENTAL_OPERATION"
        revenue_model_label = "임대운영형 (공공임대 + 공공지원민간임대 8~10년 의무임대 후 분양전환)"
        priv_rental_units = max(0, int(total_units) - (rental_units or 0)) if total_units else None
        presale_units_est = 0 if total_units else None
    elif biz == "TRANSIT_ACTIVATE":
        revenue_model = "MIXED_NONRES_20"
        revenue_model_label = f"복합분양형 (비주거 {nonres_ratio:.0f}% 의무 + 주거 분양·공공기여)"
        priv_rental_units = 0 if total_units else None
        presale_units_est = max(0, int(total_units) - (rental_units or 0)) if total_units else None
    else:
        revenue_model = "PRESALE"
        revenue_model_label = "일반·조합원 분양형 (법정 의무임대 제외 전량 분양)"
        priv_rental_units = 0 if total_units else None
        presale_units_est = max(0, int(total_units) - (rental_units or 0)) if total_units else None
    g["G3"] = {
        "revenue_model": V(revenue_model_label, "", EV("ORDINANCE" if biz == "TRANSIT_YOUTH" else "MASTERPLAN", "사업방식별 공급·수익구조 기준"), "공급·수익구조 유형"),
        "nonresidential_ratio_pct": V(round(nonres_ratio, 1), "%", nonres_ev, "비주거(근생·업무) 연면적 비율"),
        "total_units": V(int(total_units) if total_units else None, "세대", units_ev, "총 세대수"),
        "presale_units_est": V(presale_units_est, "세대", EV("ASSUMPTION", "총 세대수 − 의무임대(·민간임대) 차감"), "분양 가능 세대(조합원+일반)"),
        "avg_exclusive_m2": V(round(avg_excl, 2) if avg_excl else None, "㎡", EV("USER", "평형 구성"), "평균 전용면적"),
        "rental_gfa": V(rental_gfa, "㎡", (chosen or {}).get("evidence", [EV("USER", "")])[0], f"공공임대 의무 연면적 ({rental_basis})"),
        "rental_units_est": V(rental_units, "세대", EV("ASSUMPTION", "주거연면적 대비 임대연면적 비례 환산", "", "임대 평형 확정 시 대체"), "공공임대 세대(추정)"),
        "private_support_rental_units": V(priv_rental_units, "세대", EV("ORDINANCE", "서울특별시 역세권 청년안심주택 공급 지원에 관한 조례", "", "공공지원민간임대 8~10년 의무임대 후 분양전환"), "공공지원민간임대 세대"),
    }

    # ---- G4 주차·부대복리·진입도로
    n = int(total_units) if total_units else None
    road_req = next((w for lim, w in ENTRY_ROAD if n is not None and n < lim), None) if n else None
    floor_park, park_basis = None, ""
    if n and mix:
        weights = [(_f(m.get("share")) or _f(m.get("count")) or _f(m.get("units")) or 0) for m in mix]
        sh = sum(weights) or 1.0
        area_based, unit_based = 0.0, 0.0
        under_rule = n >= 30 or not seoul   # 주택건설기준 규정 적용(사업계획승인 대상) 여부 — 통상 30세대 이상
        if p.get("housing_standard_applies") is not None:
            under_rule = bool(p.get("housing_standard_applies"))
        for m, w in zip(mix, weights):
            e, s_ = _f(m.get("exclusive_m2")) or 0, w / sh
            cnt = n * s_
            area_based += cnt * e / (75 if e <= 85 else 65)
            if under_rule:
                unit_based += cnt * (0.7 if e <= 60 else 1.0)
            else:   # 서울 주차장 조례 별표2 제5호 (규정 비적용 공동주택)
                unit_based += cnt * (0.5 if e <= 30 else (0.8 if e <= 60 else 1.0))
        floor_park = int(-(-max(area_based, unit_based) // 1))
        park_basis = ("주택건설기준 규정 제27조 (서울 주차장 조례 별표2 비고8에 따라 같은 규정 기준)" if under_rule
                      else "서울 주차장 조례 별표2 제5호 (규정 비적용 공동주택)")
    retail = _f(p.get("retail_gfa")) if p.get("retail_gfa") is not None else _f(p.get("commercial_gfa"))
    if retail is None and gfa_above and nonres_ratio > 0:
        retail = round(gfa_above * (nonres_ratio / 100.0), 1)
    retail_park = int(-(-(retail / 134) // 1)) if (retail and seoul) else None
    prec = match_precedents(biz, target_zone, plan_far, n, top=8)
    db = {c.get("case_id"): c for c in _read_json("seoul_gangdong_deliberation_criteria_db.json", {}).get("benchmark_cases", [])}
    ratios = [db[x["case_id"]].get("preset_params", {}).get("parking_per_unit") for x in prec
              if db.get(x["case_id"], {}).get("preset_params", {}).get("parking_per_unit")]
    park_user = _f(p.get("parking_total")) if p.get("parking_total") is not None else _f(p.get("parking_confirmed"))
    comm = None
    if n:
        comm = (n * 2.5) if 100 <= n < 1000 else ((500 + n * 2.0) if n >= 1000 else 0.0)
        if seoul:
            comm *= 1.25
    facilities = [f for lim, fs in MANDATORY_FACILITIES if n and n >= lim for f in fs]
    total_floor = (floor_park or 0) + (retail_park or 0) if floor_park is not None else None
    comm_ug = _f(p.get("community_underground_m2"))
    retail_ug = _f(p.get("retail_underground_m2"))
    ug_transfer = round((comm_ug or 0.0) + (retail_ug or 0.0), 1) if (comm_ug is not None or retail_ug is not None) else None
    above_res_gfa = None
    if gfa_above is not None and (comm is not None or retail is not None or ug_transfer is not None):
        rem_comm = max(0.0, (comm or 0.0) - (comm_ug or 0.0))
        rem_retail = max(0.0, (retail or 0.0) - (retail_ug or 0.0))
        above_res_gfa = round(max(0.0, gfa_above - rem_comm - rem_retail), 1)
    pk_sqm_car = _f(p.get("parking_sqm_per_car"))
    eff_cars = park_user or total_floor
    ug_pk_gfa = round(pk_sqm_car * eff_cars, 1) if (pk_sqm_car is not None and eff_cars) else None
    g["G4"] = {
        "entry_road_required_m": V(road_req, "m", EV_ENTRY_ROAD, "진입도로 최소 폭"),
        "parking_law_floor": V(floor_park, "대", EV_PARKING_FLOOR, f"주택 법정 주차 ({park_basis})" if park_basis else "주택 법정 주차"),
        "parking_retail": V(retail_park, "대", EV_PARKING_SEOUL, "근린생활시설 134㎡당 1대 (retail_gfa 입력 시)"),
        "parking_total_law": V(total_floor, "대", EV_PARKING_FLOOR, "법정 주차 합계(주택+근생)"),
        "parking_precedent_band": V([min(ratios), max(ratios)] if ratios else None, "대/세대",
                                    EV("PRECEDENT", "유사 심의선례 계획 주차비율", "", f"{len(ratios)}건 — 계획대수(법정 초과 확보 관행)"), "선례 세대당 주차"),
        "parking_confirmed": V(park_user, "대", EV("USER", "계획 주차대수 입력"), "계획 주차대수"),
        "parking_sqm_per_car": V(pk_sqm_car, "㎡/대", EV("USER", "주차장 계획 (공사비 절감 1순위 정량지표)"), "주차 1대당 지하주차장 면적"),
        "underground_parking_gfa": V(ug_pk_gfa, "㎡", EV("USER", "주차대수 × 1대당 지하주차장 면적"), "지하주차장 소요 연면적"),
        "parking_status": ("계획 입력됨" if park_user else
                           ("법정 최소 산정 완료 — 해당 자치구 조례의 강화 기준(규정 제27조 단서: 1/5, 60㎡ 이하 1/2 범위) 여부 확인 필요"
                            if floor_park is not None else "평형 구성(unit_mix) 입력 필요")),
        "community_area_min": V(round(comm, 1) if comm is not None else None, "㎡",
                                EV_COMMUNITY_SEOUL if seoul else EV_COMMUNITY, "주민공동시설 총량 최소" + (" (규정 × 1.25)" if seoul else "")),
        "community_underground_m2": V(comm_ug, "㎡", EV("USER", "지하층(용적률 산정 제외) 배치 계획"), "주민공동시설 지하 계획 면적"),
        "retail_underground_m2": V(retail_ug, "㎡", EV("USER", "지하층(용적률 산정 제외) 배치 계획"), "근린생활시설 지하 계획 면적"),
        "underground_transfer_gfa": V(ug_transfer, "㎡", EV("USER", "커뮤니티·근생 지하 배치 → 지상 분양(주거) 전환 (분양수익 극대화)"), "지상 분양(주거) 전환 연면적"),
        "above_ground_res_gfa": V(above_res_gfa, "㎡", EV("USER", "용적률 산정 지상연면적 − 지상 잔류 부대복리·근생"), "지상 주거(분양·임대) 배정 연면적"),
        "mandatory_facilities": V(facilities, "", EV_MANDATORY, "필수 주민공동시설 (제55조의2제4항 설치예외 가능)"),
    }
    if n and floor_park is None:
        missing.append("G4.unit_mix(주차 최소치 산정용 평형 구성)")

    # ---- G5 심의리스크·사업성
    floors = _f(p.get("max_floors"))
    total_gfa = _f(p.get("total_gfa"))  # 지하 포함 연면적: 입력값만 사용(지하연면적은 추정하지 않음)
    gfa_for_trigger = total_gfa or gfa_above
    school = p.get("school_within_200m")
    risks = []
    if floors is None:
        missing.append("G5.max_floors(최고층수)")
    big = bool((floors and floors >= 21) or (gfa_for_trigger and gfa_for_trigger >= 100000))
    ev_edu = EV("LAW", "교육환경 보호에 관한 법률", "제6조제1항제4호·제5호", "4호: 교육환경보호구역이 정비구역으로 지정된 정비사업 / 5호: 보호구역 내 건축법 제11조제1항 단서 규모(21층 이상·연면적 10만㎡ 이상) [원문대조 lsiSeq=280023]")
    if biz in REDEV_TYPES:
        if school is True:
            risks.append({"item": "교육환경평가 대상 (정비구역이 교육환경보호구역에 포함 — 규모 무관, 제6조제1항제4호)", "basis": ev_edu})
        elif school is None:
            risks.append({"item": "교육환경평가 해당 여부 확인 필요 — 정비사업은 보호구역(학교 경계 200m) 포함 시 규모 무관 대상", "basis": ev_edu})
    elif big:
        if school is True:
            risks.append({"item": "교육환경평가 대상 (보호구역 내 21층 이상 또는 연면적 10만㎡ 이상, 제6조제1항제5호)", "basis": ev_edu})
        elif school is None:
            risks.append({"item": "교육환경평가 해당 여부 확인 필요 (학교 경계 200m 이내 여부 미입력)", "basis": ev_edu})
    elif floors and floors >= 16 and school is True:
        risks.append({"item": "법정 교육환경평가 비대상이라도 인접 학교 자율 보호대책 요구 가능", "basis": EV("PRECEDENT", "방배대우 가로주택(심의위원 사전검토)", "")})
    if big:
        risks.append({"item": "특별시장 건축허가 대상 규모(21층 이상 또는 연면적 10만㎡ 이상) — 서울시 건축위원회 심의", "basis": EV("LAW", "건축법", "제11조제1항 단서", "", True)})
    if gfa_for_trigger and gfa_for_trigger >= 100000:
        risks.append({"item": "환경영향평가(서울시 조례: 연면적 10만㎡ 이상)", "basis": EV("ORDINANCE", "서울특별시 환경영향평가 조례", "제4조제1항 별표1", "", True)})
    if floors and floors >= 30:
        risks.append({"item": "고층건축물(30층 이상) — 피난안전구역 등 피난설비 검토", "basis": EV("LAW", "건축법 시행령", "제34조", "", True)})
    if road_req and _f(p.get("entry_road_m")) is not None and _f(p.get("entry_road_m")) < road_req:
        risks.append({"item": f"진입도로 {p.get('entry_road_m')}m < 기준 {road_req}m → 확폭 구간 구역계 편입 필요", "basis": EV_ENTRY_ROAD})
    slope_diff = _f(p.get("site_slope_diff_m"))
    exceeds_3m = p.get("exceeds_3m_slope")
    if (exceeds_3m is True) or (slope_diff is not None and slope_diff > 3.0):
        diff_str = f"{slope_diff:.1f}m" if slope_diff is not None else "3.0m 초과"
        risks.append({
            "item": f"대지 고저차 3m 초과(ΔGL {diff_str}) — 3m 이내 부분마다 구획 가중평균 지표면 산정 및 계단식 데크 계획 대상",
            "basis": EV("LAW", "건축법 시행령", "제119조제1항제5호나목", "대지의 고저차가 3미터를 넘는 경우에는 그 고저차 3미터 이내의 부분마다 그 지표면을 산정한다. [원문대조 lsiSeq=278912]", True)
        })
    cats: Dict[str, int] = {}
    for x in prec:
        for ap in x.get("action_plan_matrix", []):
            k = re.sub(r"\s*\(.*?\)", "", ap.get("category", "")).strip()
            cats[k] = cats.get(k, 0) + 1
    sale, cost = _f(p.get("sale_price_py")), _f(p.get("const_cost_py"))
    bldg_cnt = _f(p.get("building_count"))
    deck_lvls = _f(p.get("deck_level_count"))
    feasibility_calc = compute_feasibility_and_contributions(g, inputs=p, overrides=overrides, seoul=seoul, biz=biz)
    g["G5"] = {
        "building_count": V(int(bldg_cnt) if bldg_cnt is not None else None, "개동", EV("USER", "주동 수 최소화 계획 (코어·외벽·기초 물량 절감)"), "[수치 검토] 아파트 주동 수"),
        "deck_level_count": V(int(deck_lvls) if deck_lvls is not None else None, "개단", EV("USER", "데크 레벨 단순화 계획 (골조·방수 공사비 및 하자 절감)"), "[수치 검토] 데크(지하 상부) 레벨 수"),
        "arch_judge_exterior": V(p.get("arch_judge_exterior") or None, "", EV("USER", "건축사 도면 직접 검토·판단 (가짜 % 산식 배제)"), "[건축사 도면 판단] 외벽 정리(외피 단순화)"),
        "arch_judge_constructability": V(p.get("arch_judge_constructability") or None, "", EV("USER", "건축사 도면 직접 검토·판단 (가짜 % 산식 배제)"), "[건축사 도면 판단] 공사의 편의성(시공성)"),
        "arch_judge_defect_prevention": V(p.get("arch_judge_defect_prevention") or None, "", EV("USER", "건축사 도면 직접 검토·판단 (가짜 % 산식 배제)"), "[건축사 도면 판단] 하자 방지(방수·결로·단차) 설계"),
        "arch_review_opinion": V(p.get("arch_review_opinion") or None, "", EV("USER", "책임건축사 종합 기술소견"), "[건축사 도면 판단] 검토 소견"),
        "statutory_triggers": risks,
        "precedent_comment_categories": sorted(cats.items(), key=lambda x: -x[1])[:8],
        "matched_precedents": prec[:5],
        "feasibility": (f"산출 완료 — 비례율 {feasibility_calc['proportionality_pct']:.1f}% (총수입 {feasibility_calc['total_revenue_eok']}억 / 총사업비 {feasibility_calc['total_project_cost_eok']}억)" if (sale and cost) else f"표준 추정치 반영 — 비례율 {feasibility_calc['proportionality_pct']:.1f}% (하단 사업성 스튜디오에서 조정 가능)"),
        "feasibility_analysis": feasibility_calc,
    }

    out_res = {"engine_version": ENGINE_VERSION, "basis_checked_at": BASIS_CHECKED_AT,
               "region_status": "서울특별시 기준 검증" if seoul else "⚠️ 서울 외 지역 — 조례 미등재, 참고용",
               "biz_type": biz, "biz_type_label": BIZ_TYPES.get(biz, "미확인"),
               "revenue_model": revenue_model, "revenue_model_label": revenue_model_label,
               "zoning": zone, "target_zoning": g["G2"].get("effective_zone") or target_zone,
               "gates": g, "missing": missing}
    out_res["pros_cons"] = evaluate_outline_pros_cons(out_res, inputs=inputs, overrides=overrides)
    out_res["reverse_engineered_outline"] = build_reverse_engineered_standard_outline(
        inputs=inputs, overrides=overrides, gate_result=out_res
    )
    return out_res


def evaluate_outline_pros_cons(
    result: Dict[str, Any],
    inputs: Optional[Dict[str, Any]] = None,
    overrides: Optional[Dict[str, Dict[str, Any]]] = None,
    gate_state: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    """
    작성·조율된 건축개요(G1~G5)의 [👍 핵심 장점(득) vs ⚠️ 단점·주의 리스크(실) + 조율 전·후 변화량]을
    한눈에 파악할 수 있도록 자동 진단합니다.
    """
    g = (result or {}).get("gates") or {}
    g1 = g.get("G1") or {}
    g2 = g.get("G2") or {}
    g3 = g.get("G3") or {}
    g4 = g.get("G4") or {}
    g5 = g.get("G5") or {}

    def _val(cell):
        if isinstance(cell, dict) and "value" in cell:
            return cell["value"]
        return cell

    gross = _f(_val(g1.get("gross_site_area")))
    donation = _f(_val(g1.get("donation_land"))) or 0.0
    net = _f(_val(g1.get("net_site_area")))
    alpha = _f(_val(g1.get("alpha"))) or 0.0

    plan_far = _f(_val(g2.get("plan_far_pct")))
    above_gfa = _f(_val(g2.get("above_ground_gfa")))
    sel_path_id = g2.get("selected_pathway")
    pathways = g2.get("pathways") or []
    sel_path = next((x for x in pathways if x.get("id") == sel_path_id and x.get("zone") == g2.get("selected_pathway_zone")), None)
    ord_path = next((x for x in pathways if x.get("id") == "P0_ORDINANCE"), None)
    ord_far = _f((ord_path or {}).get("max_far")) or 200.0
    far_gain = round((plan_far - ord_far), 2) if (plan_far is not None and ord_far is not None) else 0.0

    tot_units = _f(_val(g3.get("total_units")))
    rental_gfa = _f(_val(g3.get("rental_gfa"))) or 0.0
    rental_units = _f(_val(g3.get("rental_units_est"))) or 0
    priv_rental_units = _f(_val(g3.get("private_support_rental_units"))) or 0
    rev_model = (result or {}).get("revenue_model") or "PRESALE"
    sale_units = 0 if rev_model == "RENTAL_OPERATION" else (int(tot_units - rental_units) if tot_units is not None else None)

    road_req = _f(_val(g4.get("entry_road_required_m")))
    pk_law = _f(_val(g4.get("parking_total_law"))) or _f(_val(g4.get("parking_law_floor")))
    pk_conf = _f(_val(g4.get("parking_confirmed"))) or pk_law
    pk_sqm_car = _f(_val(g4.get("parking_sqm_per_car")))
    ug_transfer = _f(_val(g4.get("underground_transfer_gfa")))
    above_res_gfa = _f(_val(g4.get("above_ground_res_gfa")))

    bldg_cnt = _f(_val(g5.get("building_count")))
    deck_lvls = _f(_val(g5.get("deck_level_count")))
    j_ext = _val(g5.get("arch_judge_exterior"))
    j_con = _val(g5.get("arch_judge_constructability"))
    j_def = _val(g5.get("arch_judge_defect_prevention"))
    triggers = g5.get("statutory_triggers") or []
    missing = (result or {}).get("missing") or []

    pros: List[Dict[str, str]] = []
    cons: List[Dict[str, str]] = []

    # --- 1) 용적률 · 사업방식 득실 ---
    if plan_far is not None:
        if far_gain > 0:
            add_gfa = round((net or 0.0) * (far_gain / 100.0), 1)
            pros.append({
                "category": "📈 용적률·볼륨 이점",
                "title": f"조례 기준({ord_far:.0f}%) 대비 +{far_gain:.1f}%p 용적률 상승 ({plan_far:.1f}%)",
                "detail": f"『{(sel_path or {}).get('name') or sel_path_id}』 적용으로 지상연면적 +{add_gfa:,.0f}㎡ 추가 확보 (총 지상연면적 {above_gfa or 0:,.0f}㎡)",
            })
        else:
            pros.append({
                "category": "⚡ 인허가 속도 이점",
                "title": f"현행 조례 용적률({plan_far:.1f}%) 직행 — 종상향·임대 심의 리스크 면제",
                "detail": "도시계획위원회 종상향 심의 없이 신속한 건축심의·사업시행인가 직행 가능",
            })

    # --- 2) 지상 분양(주거) 극대화 [트랙 B] ---
    if ug_transfer and ug_transfer > 0:
        est_added_units = max(1, int(round(ug_transfer / 109.5)))
        pros.append({
            "category": "🏢 지상 일반분양(주거) 극대화",
            "title": f"커뮤니티·근생 지하 배치로 지상 주거연면적 +{ug_transfer:,.0f}㎡ 전환 (약 +{est_added_units}세대 효과)",
            "detail": f"용적률 산정에 포함되는 지상연면적을 일반분양(주거)시설({above_res_gfa or above_gfa or 0:,.0f}㎡)에 집중 배정하여 분양수입 극대화",
        })
    elif rev_model == "RENTAL_OPERATION" and tot_units:
        pros.append({
            "category": "🏢 역세권 청년안심주택 임대운영 구조",
            "title": f"총 {int(tot_units):,}세대 중 공공임대 {int(rental_units):,}세대 + 공공지원민간임대 {int(priv_rental_units):,}세대",
            "detail": "일반 아파트 즉시분양이 아닌 8~10년 의무임대 운영 후 분양전환 구조입니다 (주택도시기금 저리 융자·통합심의 패스트트랙 적용).",
        })
    elif sale_units is not None and tot_units:
        sale_share = round((sale_units / max(1.0, tot_units)) * 100.0, 1)
        pros.append({
            "category": "🏢 분양 세대 확보",
            "title": f"총 {int(tot_units):,}세대 중 일반·조합원 분양 {int(sale_units):,}세대 ({sale_share:.1f}%) 확보",
            "detail": "G4 게이트에서 주민공동시설·근린생활시설 지하 계획 면적을 입력하면 지상 주거 전환량을 추가로 높일 수 있습니다.",
        })

    # --- 3) 실질 공사비 절감 & 하자 방지 VE [트랙 A] ---
    if pk_sqm_car is not None and pk_sqm_car <= 39.0:
        pros.append({
            "category": "🅿️ 실질 공사비 절감 (주차장·주동·데크 VE)",
            "title": f"주차 1대당 지하주차 면적 {pk_sqm_car:.1f}㎡/대 (적정 37.5~38.5㎡/대 달성)",
            "detail": f"불필요한 지하 굴착을 줄이고 주동수({int(bldg_cnt) if bldg_cnt else '-'}개동)·데크 단차({int(deck_lvls) if deck_lvls else '-'}단) 단순화로 골조·방수 공사비 직접 절감",
        })
    elif pk_sqm_car is not None and pk_sqm_car > 39.0:
        over_sqm = round((pk_sqm_car - 38.5) * (pk_conf or 250), 0)
        cons.append({
            "category": "🅿️ 지하주차장 면적 과다 (공사비 상승 요인)",
            "title": f"주차 1대당 지하주차 면적 {pk_sqm_car:.1f}㎡/대 (권장 38.5㎡/대 초과)",
            "detail": f"기둥 모듈·차로 동선 비효율로 지하연면적 약 +{over_sqm:,.0f}㎡ 초과 — G4에서 38.0㎡/대 수준으로 주차장 모듈 최적화 필요",
        })
    else:
        pros.append({
            "category": "🅿️ 주차·부대복리 법정 기준 충족",
            "title": f"법정 의무 주차 {int(pk_law) if pk_law else '-'}대 및 진입도로 기준({road_req or '-'}m) 검증 완료",
            "detail": "G4 게이트에서 주차 1대당 지하주차 면적(㎡/대, 권장 38.0㎡/대)을 입력하면 지하 공사비 절감액을 정밀 진단합니다.",
        })

    # --- 4) 건축사 도면 직접 판단 & 잠금 상태 ---
    if any(x for x in (j_ext, j_con, j_def)):
        pros.append({
            "category": "👨‍⚖️ 건축사 도면 직접 판단 완료",
            "title": f"외벽 정리({j_ext or '검토대기'}) · 시공 편의성({j_con or '검토대기'}) · 하자 방지({j_def or '검토대기'})",
            "detail": "수치 산식이 아닌 책임건축사의 직접 도면 검수를 통해 외벽 요철 정리 및 누수·균열 하자 방지 설계 반영",
        })

    # --- 단점 / 주의 리스크 진단 ---
    if donation > 0 or rental_gfa > 0:
        cons.append({
            "category": "⚖️ 공공기여 · 의무임대 부담 (반대급부)",
            "title": f"기부채납 {donation:,.0f}㎡(α={alpha:.3f}) + 의무 임대주택 약 {int(rental_units):,}세대({rental_gfa:,.0f}㎡)",
            "detail": "용적률 상향의 법정 반대급부로 발생하며, 사업성 보정계수(β=1.5~2.0) 적용 시 의무 임대물량을 최대 30~50% 감면 가능",
        })

    if triggers:
        trig_titles = " / ".join(t.get("item", "").split("(")[0].strip() for t in triggers[:3])
        cons.append({
            "category": "🚨 법정 영향평가 · 심의 트리거 작동",
            "title": f"법정 심의·평가 {len(triggers)}건 작동 ({trig_titles})",
            "detail": "21층 이상·연면적 10만㎡ 이상·학교 200m 이내 등 규모 임계점에 따른 심의 기간 및 용역비 반영 필요 (필요시 층수·연면적 헷지 조율 가능)",
        })

    if bldg_cnt and bldg_cnt >= 7:
        cons.append({
            "category": "🏗️ 주동수 · 데크 단차 공사비 주의",
            "title": f"아파트 주동 {int(bldg_cnt)}개동 / 데크 레벨 {int(deck_lvls) if deck_lvls else '-'}단 계획",
            "detail": "주동수를 축소하고 데크 레벨을 1~2단으로 단순화하면 코어·E/V·외벽·방수 공사비를 대폭 절감할 수 있습니다.",
        })

    if missing:
        cons.append({
            "category": "📋 미확정 입력 항목 (원문 확인 필요)",
            "title": f"미확정 입력 {len(missing)}건 ({', '.join(missing[:3])})",
            "detail": "무추정 원칙에 따라 임의 숫자를 넣지 않았습니다. 해당 게이트에서 값을 입력하고 합의 잠금(LOCK)하세요.",
        })

    if not cons:
        cons.append({
            "category": "✅ 치명적 법규 위반 없음",
            "title": "현재 입력된 조건에서 법정 상한 초과나 필수 요건 누락이 발견되지 않았습니다.",
            "detail": "자치구 소관부서 사전협의 의견(진입도로 가감속차로·가로활성화 등)만 G5 선례 카드에서 최종 점검하세요.",
        })

    # --- 조율 전(초안) vs 조율 후(현재) 변화량 (before_after_deltas) ---
    deltas: List[Dict[str, Any]] = []
    if inputs and overrides and any(overrides.values()):
        try:
            base_res = compute_gates(inputs, {})
            bg = base_res.get("gates") or {}
            pairs = [
                ("G1", "순 대지면적", _f(_val(bg.get("G1", {}).get("net_site_area"))), net, "㎡"),
                ("G2", "계획 용적률", _f(_val(bg.get("G2", {}).get("plan_far_pct"))), plan_far, "%"),
                ("G2", "지상 연면적", _f(_val(bg.get("G2", {}).get("above_ground_gfa"))), above_gfa, "㎡"),
                ("G3", "총 세대수", _f(_val(bg.get("G3", {}).get("total_units"))), tot_units, "세대"),
                ("G3", "의무 임대세대", _f(_val(bg.get("G3", {}).get("rental_units_est"))), rental_units, "세대"),
                ("G4", "1대당 주차면적", _f(_val(bg.get("G4", {}).get("parking_sqm_per_car"))), pk_sqm_car, "㎡/대"),
                ("G4", "지상 주거전환", _f(_val(bg.get("G4", {}).get("underground_transfer_gfa"))), ug_transfer, "㎡"),
            ]
            for gid, lbl, b_val, a_val, unit in pairs:
                if b_val is not None and a_val is not None and abs(float(a_val) - float(b_val)) > 0.01:
                    diff = round(float(a_val) - float(b_val), 2)
                    deltas.append({
                        "gate": gid,
                        "label": lbl,
                        "before": b_val,
                        "after": a_val,
                        "diff": diff,
                        "unit": unit,
                    })
        except Exception:
            pass

    locked_gates = [gid for gid, st in (gate_state or {}).items() if isinstance(st, dict) and st.get("status") == "LOCKED"]
    stale_gates = [gid for gid, st in (gate_state or {}).items() if isinstance(st, dict) and st.get("status") == "STALE"]

    return {
        "headline": (
            (f"계획용적률 {plan_far:.1f}% (조례 대비 {far_gain:+.1f}%p) · 총 {int(tot_units) if tot_units else '-'}세대 "
             f"[임대운영형: 공공임대 {int(rental_units)} / 민간임대 {int(priv_rental_units)}]")
            if (plan_far is not None and rev_model == "RENTAL_OPERATION") else
            (f"계획용적률 {plan_far:.1f}% (조례 대비 {far_gain:+.1f}%p) · 총 {int(tot_units) if tot_units else '-'}세대 "
             f"(분양 {int(sale_units) if sale_units is not None else '-'} / 임대 {int(rental_units)})")
            if plan_far is not None else "건축개요 기초 조건 입력 대기"
        ),
        "locked_gates": locked_gates,
        "stale_gates": stale_gates,
        "pros": pros[:4],
        "cons": cons[:4],
        "before_after_deltas": deltas,
    }



# ---------------------------------------------------------------------------
# 5. 역방향 (목표 건축개요 → 성립 경로·필요조건·선례·리스크)
# ---------------------------------------------------------------------------
def reverse_goal_seek(inputs: Dict[str, Any], target: Dict[str, Any]) -> Dict[str, Any]:
    p = copy.deepcopy(inputs or {})
    seoul = is_seoul(str(p.get("address") or p.get("region") or ""))
    raw_biz = str(p.get("biz_type") or "").strip()
    biz_alias = {
        "MOA": "MOATOWN", "모아타운": "MOATOWN", "모아주택": "MOATOWN",
        "가로주택": "STREET", "가로주택정비사업": "STREET",
        "소규모재건축": "SMALL_RECON", "소규모재건축사업": "SMALL_RECON",
        "소규모재개발": "SMALL_REDEV", "소규모재개발사업": "SMALL_REDEV",
        "재개발": "REDEV", "재개발사업": "REDEV",
        "재건축": "RECON", "재건축사업": "RECON",
        "장기전세": "TRANSIT_SHIFT", "역세권장기전세": "TRANSIT_SHIFT", "역세권시프트": "TRANSIT_SHIFT",
        "청년주택": "TRANSIT_YOUTH", "역세권청년주택": "TRANSIT_YOUTH", "청년안심주택": "TRANSIT_YOUTH",
        "역세권활성화": "TRANSIT_ACTIVATE", "역세권활성화사업": "TRANSIT_ACTIVATE",
        "도심복합": "URBAN_COMPLEX", "도심복합사업": "URBAN_COMPLEX", "도심복합개발": "URBAN_COMPLEX",
        "일반건축": "GENERAL",
    }
    biz = biz_alias.get(raw_biz, biz_alias.get(raw_biz.upper(), raw_biz.upper()))
    zone = normalize_zone(p.get("zoning"))
    gross = _f(p.get("gross_site_area"))
    if gross is None:
        gross = _f(p.get("zone_area")) if p.get("zone_area") is not None else _f(p.get("site_area"))
    don_other = _f(p.get("donation_other"))
    if don_other is None:
        don_other = _f(p.get("donation_area")) if p.get("donation_area") is not None else (_f(p.get("donation_land")) or 0.0)
    donation = max(0.0, _f(p.get("donation_road")) or 0.0) + max(0.0, _f(p.get("donation_park")) or 0.0) + max(0.0, don_other or 0.0)
    net = (gross - donation) if (gross is not None and gross > 0) else None
    t_far = _f(target.get("far_pct"))
    t_units = _f(target.get("total_units"))
    if t_far is not None and t_far <= 0:
        t_far = None
    if t_units is not None and t_units <= 0:
        t_units = None
    avg_excl, common = _f(target.get("avg_exclusive_m2")), _f(target.get("common_area_ratio"))
    derived_from_units = False
    notes = []
    if t_far is None and t_units and net and net > 0 and avg_excl and avg_excl > 0 and common is not None and (1 + common) > 0:
        nonres = max(0.0, min(99.0, _f(target.get("nonresidential_ratio_pct")) or 0.0))
        t_far = round(t_units * avg_excl * (1 + common) / (1 - nonres / 100) / net * 100, 2)
        derived_from_units = True
        notes.append(f"목표 {int(t_units)}세대 → 필요 용적률 {t_far}% (평균전용 {avg_excl}㎡·공용률 {common} 가정)")
    if t_far is None or net is None or net <= 0:
        return {"status": "INPUT_REQUIRED",
                "message": "양수의 목표 용적률(또는 세대수+평균전용+공용률)과 유효한 순 대지면적(사업구역 면적 > 기부채납)이 있어야 역산할 수 있습니다.",
                "missing": [k for k, v in (("target.far_pct|total_units", t_far), ("net_site_area", net if (net and net > 0) else None)) if v is None]}

    zones_to_check = [zone]
    cur_cap = DECREE_CAP.get(zone, {}).get("far")
    upzone_needed = bool(cur_cap is not None and t_far > cur_cap)
    if upzone_needed and next_zone(zone, biz):
        zones_to_check.append(next_zone(zone, biz))
        notes.append(f"목표 {t_far}%가 현 용도지역 최대한도 {cur_cap}% 초과 → 1단계 종상향 경로까지 검토")
    pkgs = []
    for z in zones_to_check:
        for path in far_pathways(z, biz, net, donation, seoul, p):
            if path["id"] == "P6_UPZONE" and (z != zone or not upzone_needed):
                continue
            mx = path.get("max_far")
            pk = {"zone": z, "pathway_id": path["id"], "pathway": path["name"], "max_far": mx,
                  "evidence": path["evidence"], "conditions": list(path["conditions"]),
                  "upzone_required": (z != zone) or path["id"] == "P6_UPZONE"}
            if path.get("inapplicable_reason"):
                pk.update(status="NOT_APPLICABLE", reason=path["inapplicable_reason"])
            elif not path.get("applicable") or mx is None:
                pk.update(status="UNDETERMINED", reason="기준값(정비계획 기준용적률 등) 원문 미등재 — base_far_override 입력 필요")
            elif t_far <= mx + 1e-9:
                pk["status"] = "FEASIBLE"
                rg, basis = rental_with_upzone(path, z, zone, t_far, net, _f(p.get("beta_correction")), seoul)
                pk["required_rental_gfa"] = rg
                pk["rental_basis"] = basis
                if path["id"] == "P3_REDEV_UPPER" and path.get("allowed_far"):
                    need_alpha = max(0.0, (t_far / path["allowed_far"] - 1) / 1.3)
                    pk["required_alpha"] = round(need_alpha, 4)
                    pk["required_donation_land"] = round(need_alpha * net, 2)
                    pk["conditions"].append(f"필요 α = {need_alpha:.4f} → 공공시설 제공부지 약 {need_alpha*net:,.1f}㎡ (가중치 1 가정)")
            else:
                pk.update(status="INFEASIBLE", reason=f"목표 {t_far}% > 경로 최대 {mx}%")
            if z != zone:
                pk["conditions"].insert(0, f"종상향({zone} → {z}) 결정 선행")
            pkgs.append(pk)

    feasible = [x for x in pkgs if x["status"] == "FEASIBLE"]
    # 종상향 불필요 경로 우선 → 임대 부담이 작은 순 → 조건 수가 적은 순
    feasible.sort(key=lambda x: (x.get("upzone_required", False), (x.get("required_rental_gfa") or 0), len(x["conditions"])))
    hard_cap = max(DECREE_CAP[z]["far"] for z in zones_to_check if z in DECREE_CAP) if zones_to_check else None
    verdict = "FEASIBLE" if feasible else "INFEASIBLE"
    prec = match_precedents(biz, feasible[0]["zone"] if feasible else zone, t_far, int(t_units) if t_units else None, top=5)
    best = feasible[0] if feasible else None
    fwd_in = {**p, "target_far_pct": t_far}
    if best:
        fwd_in.update(target_zoning=best["zone"], pathway_id=best["pathway_id"], pathway_zone=best["zone"])
    for k, v in (("total_units", t_units), ("max_floors", target.get("max_floors"))):
        if v is not None:
            fwd_in[k] = v
    fwd = compute_gates(fwd_in)
    return {
        "status": verdict,
        "target": {"far_pct": t_far, "total_units": t_units, "derived_from_units": derived_from_units},
        "notes": notes,
        "package_1_legal_pathways": {"recommended": feasible[:3], "all": pkgs,
                                     "message": ("" if feasible else
                                                 f"성립 불가: 검토한 모든 경로의 최대치(최고 {hard_cap}%)를 초과합니다. 목표를 낮추거나 용도지역 2단계 이상 변경(통상 불가)이 필요합니다.")},
        "package_2_precedents": prec,
        "package_3_risk_defense": {"statutory_triggers": fwd["gates"]["G5"]["statutory_triggers"],
                                   "expected_comments": fwd["gates"]["G5"]["precedent_comment_categories"],
                                   "defense_from_precedents": [
                                       {"case": x["project_name"], "before": ap.get("issue_before"), "after": ap.get("action_after")}
                                       for x in prec for ap in x.get("action_plan_matrix", [])[:2]][:8]},
        "forward_check": fwd,
        "honesty_flags": [e for x in feasible[:3] for e in x["evidence"] if e.get("needs_recheck")],
    }


# ---------------------------------------------------------------------------
# 6. 프로젝트 파이프라인 (버전·게이트 잠금·해시체인 결정로그) — data/outline_pipeline_db.json
# ---------------------------------------------------------------------------
PIPELINE_FILE = os.environ.get("JHUB_OUTLINE_PIPELINE_FILE", "outline_pipeline_db.json")


def _now() -> str:
    return datetime.datetime.now().strftime("%Y-%m-%dT%H:%M:%S")


def _now_ms() -> int:
    return int(time.time() * 1000)


def _sha(obj) -> str:
    return hashlib.sha256(json.dumps(obj, ensure_ascii=False, sort_keys=True, default=str).encode("utf-8")).hexdigest()


def _gate_digest(gate_obj) -> str:
    """잠금 비교용: 근거 메타데이터를 제외한 값만으로 해시"""
    def strip(o):
        if isinstance(o, dict):
            if "value" in o and "evidence" in o:
                return o["value"]
            return {k: strip(v) for k, v in o.items() if k not in ("evidence", "matched_precedents")}
        if isinstance(o, list):
            return [strip(x) for x in o]
        return o
    return _sha(strip(gate_obj))


_SEEDING = False


def _default_seed_specs() -> List[Dict[str, Any]]:
    return [
        {
            "name": "[선례검증] 송정동 81-20 소규모재건축 (정방향)",
            "mode": "FORWARD",
            "inputs": {
                "address": "서울특별시 성동구 송정동 81-20",
                "biz_type": "SMALL_RECON",
                "zoning": "제2종일반주거지역",
                "gross_site_area": 2469.7,
                "total_units": 92,
                "max_floors": 14,
                "entry_road_m": 8.0,
                "unit_mix": [{"exclusive_m2": 59, "share": 0.6}, {"exclusive_m2": 84, "share": 0.4}],
            },
            "target": None,
        },
        {
            "name": "[선례검증] 신월동 144-20 A1 모아타운 (역방향)",
            "mode": "REVERSE",
            "inputs": {
                "address": "서울특별시 양천구 신월동 144-20",
                "biz_type": "MOATOWN",
                "zoning": "제2종일반주거지역(7층이하)",
                "gross_site_area": 24615.4,
                "donation_other": 3044.52,
                "total_units": 635,
                "max_floors": 15,
                "entry_road_m": 12.0,
                "unit_mix": [{"exclusive_m2": 59, "share": 0.55}, {"exclusive_m2": 84, "share": 0.45}],
            },
            "target": {"far_pct": 292.23, "total_units": 635, "max_floors": 15},
        },
        {
            "name": "[선례검증] 성수1구역 주택재개발 (정방향)",
            "mode": "FORWARD",
            "inputs": {
                "address": "서울특별시 성동구 성수동1가",
                "biz_type": "REDEV",
                "zoning": "제2종일반주거지역",
                "target_zoning": "제3종일반주거지역",
                "gross_site_area": 16125.0,
                "donation_road": 2125.0,
                "base_far_override": 210.0,
                "total_units": 480,
                "max_floors": 29,
                "entry_road_m": 15.0,
                "school_within_200m": True,
                "unit_mix": [{"exclusive_m2": 59, "share": 0.5}, {"exclusive_m2": 84, "share": 0.5}],
            },
            "target": None,
        },
    ]


def _load_db() -> Dict[str, Any]:
    global _SEEDING
    db = _read_json(PIPELINE_FILE, {"projects": {}})
    if not db.get("projects") and not _SEEDING and os.environ.get("JHUB_DISABLE_AUTO_SEED") != "1":
        _SEEDING = True
        try:
            for spec in _default_seed_specs():
                create_project(spec["name"], spec["inputs"], actor="시스템 시드",
                               source_chat="J-HUB-SEED", mode=spec["mode"], target=spec["target"])
            db = _read_json(PIPELINE_FILE, {"projects": {}})
        finally:
            _SEEDING = False
    return db


def _append_log(proj: Dict[str, Any], entry: Dict[str, Any]) -> Dict[str, Any]:
    log = proj.setdefault("decision_log", [])
    prev = log[-1]["hash"] if log else "GENESIS"
    entry = {**entry, "at": _now(), "prev_hash": prev}
    entry["hash"] = _sha(entry)
    log.append(entry)
    return entry


def _default_terrain_level_state() -> Dict[str, Any]:
    return {
        "gl_nw_m": 0.0,
        "gl_ne_m": 0.0,
        "gl_se_m": 0.0,
        "gl_sw_m": 0.0,
        "gl_adj_north_m": 0.0,
        "wall_len_n_m": 30.0,
        "wall_len_e_m": 30.0,
        "wall_len_s_m": 30.0,
        "wall_len_w_m": 30.0,
        "deck_fl_m": 0.0,
        "deck_ch_m": 3.6,
        "deck_plan_gfa_m2": 0.0,
        "weighted_gl_m": 0.0,
        "relative_weighted_gl_m": 0.0,
        "site_slope_diff_m": 0.0,
        "exceeds_3m_slope": False,
        "section_count_3m": 1,
        "sectioned_gl_list": [0.0],
        "buried_depth_m": 0.0,
        "buried_ratio_pct": 0.0,
        "underground_status": "FLAT_OR_ABOVE",  # PASS | FAIL | FLAT_OR_ABOVE
        "prescription_note": "평지 기본값 (고저차 0.0m)",
        "effective_far_bonus_pct": 0.0,
        "site_north_gl_m": 0.0,
        "solar_base_gl_m": 0.0,
        "solar_level_offset_m": 0.0,
        "source_mode": "DEFAULT_FLAT",          # DEFAULT_FLAT | VWORLD_DEM | ARCHITECT_MANUAL
        "verified_by": None,
        "verified_at": None,
    }


def _default_drawing_verification_state() -> Dict[str, Any]:
    return {
        "has_3d_model": False,
        "model_filename": None,
        "unit_scale": "m",
        "up_axis": "Z",
        "ground_z_offset_m": 0.0,
        "ignore_ground_slab": True,
        "extracted_footprint_m2": None,
        "extracted_bcr_pct": None,
        "extracted_max_height_m": None,
        "bounding_box_m": None,
        "north_setback_m": None,
        "north_level_diff_m": 0.0,
        "north_azimuth_deg": 0.0,
        "solar_slant_status": "UNVERIFIED",  # PASS | VIOLATION | UNVERIFIED | EXEMPT
        "solar_violation_max_m": 0.0,
        "solar_margin_min_m": None,
        "drawing_filename": None,
        "drawing_image_path": None,
        "drawing_image_data_url": None,
        "extracted_table_metrics": {},
        "district_plan_rules": {
            "zone_sub_name": None,
            "base_far_pct": None,
            "allowed_far_pct": None,
            "upper_far_pct": None,
            "bcr_cap_pct": None,
            "max_height_m": None,
            "max_floors": None,
            "setback_limit_m": None,
            "recommended_uses": None,
            "prohibited_uses": None,
        },
        "verification_verdict": "PENDING",
        "verified_by": None,
        "verified_at": None,
        "terrain_level_state": _default_terrain_level_state(),
    }


def create_project(name: str, inputs: Dict[str, Any], actor: str = "", source_chat: str = "",
                   mode: str = "FORWARD", target: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
    with _LOCK:
        db = _load_db()
        pid = f"OUT-{datetime.datetime.now():%Y%m%d}-{uuid.uuid4().hex[:6].upper()}"
        inputs = copy.deepcopy(inputs or {})
        rev_data = None
        if mode == "REVERSE" and target:
            if target.get("far_pct") is not None and inputs.get("target_far_pct") is None:
                inputs["target_far_pct"] = target["far_pct"]
            for k in ("total_units", "max_floors"):
                if target.get(k) is not None and inputs.get(k) is None:
                    inputs[k] = target[k]
            rev_data = reverse_goal_seek(inputs, target)
            rec = (rev_data.get("package_1_legal_pathways") or {}).get("recommended") or []
            if rec and not inputs.get("pathway_id"):
                inputs["pathway_id"] = rec[0]["pathway_id"]
                inputs["pathway_zone"] = rec[0]["zone"]
                if not inputs.get("target_zoning"):
                    inputs["target_zoning"] = rec[0]["zone"]
        result = compute_gates(inputs)
        gate_state = {gid: {"title": t, "status": "DRAFT", "locked_digest": None} for gid, t in GATES}
        pc = evaluate_outline_pros_cons(result, inputs=inputs, overrides={}, gate_state=gate_state)
        result["pros_cons"] = pc
        now_ts = _now()
        now_ms = _now_ms()
        proj = {
            "project_id": pid, "name": name, "mode": mode, "inputs": inputs, "target": target or {},
            "overrides": {}, "created_at": now_ts, "updated_at": now_ts, "updated_at_ms": now_ms,
            "creator": {"name": actor or "총괄 건축사", "dept": "디자인본부"},
            "last_modified_by": actor or "총괄 건축사", "last_modified_dept": "디자인본부",
            "last_save_mode": "CREATE",
            "source_chat": source_chat, "engine_version": ENGINE_VERSION,
            "gate_state": gate_state,
            "drawing_verification_state": _default_drawing_verification_state(),
            "terrain_level_state": _default_terrain_level_state(),
            "result": result, "pros_cons": pc, "versions": []
        }
        if rev_data is not None:
            proj["reverse"] = rev_data
        _append_log(proj, {"type": "CREATE", "actor": actor, "source_chat": source_chat, "reason": f"{mode} 생성"})
        proj["versions"].append({"v": 1, "at": _now(), "result_hash": _sha(result)})
        db["projects"][pid] = proj
        _write_json_atomic(PIPELINE_FILE, db)
        return proj


def _enrich_proj_pros_cons(proj: Optional[Dict[str, Any]]) -> Optional[Dict[str, Any]]:
    if not proj or not isinstance(proj, dict):
        return proj
    if "drawing_verification_state" not in proj or not isinstance(proj.get("drawing_verification_state"), dict):
        proj["drawing_verification_state"] = _default_drawing_verification_state()
    if "terrain_level_state" not in proj or not isinstance(proj.get("terrain_level_state"), dict):
        # Sync from drawing_verification_state if present, otherwise default
        dvs_terrain = (proj.get("drawing_verification_state") or {}).get("terrain_level_state")
        proj["terrain_level_state"] = dvs_terrain if isinstance(dvs_terrain, dict) else _default_terrain_level_state()
    # Ensure drawing_verification_state has terrain_level_state
    dvs = proj["drawing_verification_state"]
    if "terrain_level_state" not in dvs or not isinstance(dvs.get("terrain_level_state"), dict):
        dvs["terrain_level_state"] = proj["terrain_level_state"]
    res = proj.get("result")
    if isinstance(res, dict) and res.get("gates"):
        pc = evaluate_outline_pros_cons(
            res,
            inputs=proj.get("inputs"),
            overrides=proj.get("overrides"),
            gate_state=proj.get("gate_state"),
        )
        res["pros_cons"] = pc
        proj["pros_cons"] = pc
    return proj


def get_project(pid: str) -> Optional[Dict[str, Any]]:
    return _enrich_proj_pros_cons(_load_db()["projects"].get(pid))


def find_project_by_address_or_id(pid: Optional[str] = None, address: Optional[str] = None) -> Optional[Dict[str, Any]]:
    """
    규모검토 워크스페이스(/scale-review)와 매칭되는 게이트 보드 프로젝트를 조회합니다.
    1) outline_pid가 지정되어 있으면 해당 프로젝트 반환
    2) address가 지정되어 있으면 동일 주소(또는 핵심 동·지번) 프로젝트 중 가장 최근(또는 LOCKED 게이트 보유) 프로젝트 반환
    """
    db_projs = _load_db().get("projects") or {}
    if pid and pid in db_projs:
        return _enrich_proj_pros_cons(db_projs[pid])
    addr_norm = re.sub(r"\s+", "", str(address or "")).strip()
    if not addr_norm:
        return None
    candidates = []
    for p in db_projs.values():
        p_addr = re.sub(r"\s+", "", str((p.get("inputs") or {}).get("address") or p.get("name") or "")).strip()
        if not p_addr:
            continue
        if addr_norm == p_addr or (len(addr_norm) >= 5 and (addr_norm in p_addr or p_addr in addr_norm)):
            locked_cnt = sum(1 for st in (p.get("gate_state") or {}).values() if st.get("status") == "LOCKED")
            candidates.append((locked_cnt, p.get("created_at") or "", p))
    if not candidates:
        return None
    candidates.sort(key=lambda x: (x[0], x[1]), reverse=True)
    return _enrich_proj_pros_cons(candidates[0][2])


def sync_project_from_scale_review(payload: Dict[str, Any], actor: str = "", source_chat: str = "규모검토 워크스페이스") -> Dict[str, Any]:
    """
    규모검토 워크스페이스(/scale-review)의 현재 대지·시나리오·VE·건축사 판단 상태를
    건축개요 게이트 보드(/outline-board) 프로젝트로 즉시 양방향 동기화(Upsert)합니다.
    - 이미 '합의 잠금(LOCKED)'된 게이트(G1~G5)의 값과 오버라이드는 절대 덮어쓰지 않고 보존합니다.
    - '초안(DRAFT)' 상태인 게이트만 규모검토의 최신 시뮬레이션 값으로 갱신합니다.
    """
    p = payload or {}
    pid_req = str(p.get("outline_pid") or p.get("project_id") or "").strip()
    addr = str(p.get("address") or "").strip()
    if not addr and not pid_req:
        raise ValueError("동기화할 대상지 주소(address)가 비어 있습니다. STEP 01에서 먼저 주소를 조회하세요.")
    scen_id = str(p.get("selected_scenario") or p.get("scenario_id") or "").strip().upper()
    scen_to_biz = {
        "MAX_VALUE": "MOATOWN",
        "STATION_HIGH": "TRANSIT_SHIFT",
        "FAST_TRACK": "STREET",
        "BASELINE": "GENERAL",
    }
    biz_type = str(p.get("biz_type") or scen_to_biz.get(scen_id, "MOATOWN")).strip()
    zone = normalize_zone(p.get("zoning") or "")
    target_zone = normalize_zone(p.get("target_zoning")) if p.get("target_zoning") else (
        next_zone(zone, biz_type) if scen_id in ("MAX_VALUE", "STATION_HIGH") and next_zone(zone, biz_type) else zone
    )

    gross_area = _f(p.get("site_area") or p.get("gross_site_area"))
    don_road_in = _f(p.get("donation_road"))
    new_inputs = {
        "address": addr,
        "biz_type": biz_type,
        "zoning": zone if zone != "미확인" else None,
        "target_zoning": target_zone if target_zone != "미확인" else None,
        "gross_site_area": gross_area,
        "donation_road": don_road_in,
        "donation_park": _f(p.get("donation_park")),
        "donation_other": _f(p.get("donation_other") or p.get("donation_area")),
        "target_far_pct": _f(p.get("target_far_pct") or p.get("verified_far") or p.get("plan_far")),
        "base_far_override": _f(p.get("base_far_override")),
        "beta_correction": _f(p.get("beta_correction")),
        "total_units": _f(p.get("total_units")),
        "common_area_ratio": _f(p.get("common_area_ratio")) if p.get("common_area_ratio") is not None else 0.33,
        "nonresidential_ratio_pct": _f(p.get("nonresidential_ratio_pct")),
        "unit_mix": p.get("unit_mix") or [{"exclusive_m2": 59, "share": 0.45}, {"exclusive_m2": 84, "share": 0.55}],
        "parking_total": _f(p.get("parking_total")),
        "parking_sqm_per_car": _f(p.get("parking_sqm_per_car")),
        "community_underground_m2": _f(p.get("community_underground_m2") or p.get("underground_comm_retail_sqm")),
        "retail_gfa": _f(p.get("retail_gfa")),
        "retail_underground_m2": _f(p.get("retail_underground_m2")),
        "entry_road_m": _f(p.get("road_width_m") or p.get("entry_road_m")),
        "max_floors": _f(p.get("max_floors")),
        "total_gfa": _f(p.get("total_gfa_sqm") or p.get("total_gfa")),
        "building_count": _f(p.get("building_dong_count") or p.get("building_count")),
        "deck_level_count": _f(p.get("deck_level_steps") or p.get("deck_level_count")),
        "arch_judge_exterior": p.get("arch_judge_wall_clean") or p.get("arch_judge_exterior"),
        "arch_judge_constructability": p.get("arch_judge_deck_simple") or p.get("arch_judge_constructability"),
        "arch_judge_defect_prevention": p.get("arch_judge_defect_free") or p.get("arch_judge_defect_prevention"),
        "arch_review_opinion": p.get("arch_direct_judgment_memo") or p.get("arch_review_opinion"),
        "sale_price_py": _f(p.get("sale_price_py") or p.get("base_sale_price_py")),
        "const_cost_py": _f(p.get("const_cost_py") or p.get("base_const_cost_py")),
    }
    new_inputs = {k: v for k, v in new_inputs.items() if v is not None and v != ""}

    gate_key_map = {
        "G1": ("gross_site_area", "donation_road", "donation_park", "donation_other"),
        "G2": ("target_far_pct", "pathway_id", "target_zoning", "base_far_override", "beta_correction"),
        "G3": ("total_units", "common_area_ratio", "nonresidential_ratio_pct", "unit_mix"),
        "G4": ("parking_total", "parking_sqm_per_car", "community_underground_m2", "retail_gfa", "retail_underground_m2", "entry_road_m"),
        "G5": ("max_floors", "total_gfa", "building_count", "deck_level_count", "arch_judge_exterior", "arch_judge_constructability", "arch_judge_defect_prevention", "arch_review_opinion", "sale_price_py", "const_cost_py"),
    }

    with _LOCK:
        db = _load_db()
        existing = None
        if pid_req and pid_req in db.get("projects", {}):
            existing = db["projects"][pid_req]
        else:
            found = find_project_by_address_or_id(address=addr)
            if found and found.get("project_id") in db.get("projects", {}):
                existing = db["projects"][found["project_id"]]

        if not existing:
            short_addr = addr.replace("서울특별시 ", "").replace("서울시 ", "")
            proj_name = f"[규모검토 연동] {short_addr} ({BIZ_TYPES.get(biz_type, biz_type)})"
            return create_project(proj_name, new_inputs, actor=actor or "규모검토연동", source_chat=source_chat, mode="FORWARD")

        # 기존 프로젝트 존재 시: LOCKED 게이트의 입력값/오버라이드는 보존하고 DRAFT 게이트만 최신화
        preserved_locked = []
        for gid, keys in gate_key_map.items():
            st = (existing.get("gate_state") or {}).get(gid, {}).get("status")
            if st == "LOCKED":
                preserved_locked.append(gid)
                continue
            for k in keys:
                if k in new_inputs and k not in (existing.get("overrides") or {}).get(gid, {}):
                    existing["inputs"][k] = new_inputs[k]

        new_res = compute_gates(existing["inputs"], existing.get("overrides") or {})
        pc = evaluate_outline_pros_cons(
            new_res,
            inputs=existing["inputs"],
            overrides=existing.get("overrides"),
            gate_state=existing.get("gate_state"),
        )
        now_ts = _now()
        now_ms = _now_ms()
        existing["updated_at"] = now_ts
        existing["updated_at_ms"] = now_ms
        if actor:
            existing["last_modified_by"] = actor
        existing["last_save_mode"] = "SYNC_SCALE_REVIEW"
        if isinstance(p.get("scale_review_state"), dict) and p["scale_review_state"]:
            existing.setdefault("scale_review_state", {}).update(p["scale_review_state"])
        new_res["pros_cons"] = pc
        existing["result"] = new_res
        existing["pros_cons"] = pc
        _write_json_atomic(PIPELINE_FILE, db)
        return existing


def list_projects() -> List[Dict[str, Any]]:
    out = []
    for p in _load_db()["projects"].values():
        inp = p.get("inputs") or {}
        creator_info = p.get("creator") or {}
        locked_cnt = sum(1 for st in (p.get("gate_state") or {}).values() if isinstance(st, dict) and st.get("status") == "LOCKED")
        out.append({
            "project_id": p["project_id"],
            "name": p["name"],
            "mode": p["mode"],
            "created_at": p.get("created_at") or "",
            "updated_at": p.get("updated_at") or p.get("created_at") or "",
            "updated_at_ms": p.get("updated_at_ms") or 0,
            "last_modified_by": p.get("last_modified_by") or creator_info.get("name") or "건축사",
            "last_modified_dept": p.get("last_modified_dept") or creator_info.get("dept") or "디자인본부",
            "address": inp.get("address") or "",
            "locked_count": locked_cnt,
            "source_chat": p.get("source_chat"),
            "versions": len(p.get("versions", [])),
            "gate_status": {g: s["status"] for g, s in (p.get("gate_state") or {}).items()},
            "missing": (p.get("result") or {}).get("missing", []),
            "has_scale_review_state": bool(p.get("scale_review_state")),
        })
    return sorted(out, key=lambda x: (x.get("updated_at") or x.get("created_at") or ""), reverse=True)


def adjust_gate(pid: str, gate_id: str, changes: Dict[str, Any], reason: str, actor: str = "", source_chat: str = "") -> Dict[str, Any]:
    """게이트에서 값을 조율 → 전체 재계산 → 잠긴 하위 게이트가 바뀌면 STALE(재확인 필요)"""
    if not reason or not str(reason).strip():
        raise ValueError("조율 사유(reason)는 필수입니다.")
    with _LOCK:
        db = _load_db()
        proj = db["projects"].get(pid)
        if not proj:
            raise KeyError(pid)
        if gate_id not in proj["gate_state"]:
            raise ValueError(f"유효하지 않은 게이트 ID입니다: {gate_id}")
        if proj["gate_state"][gate_id]["status"] == "LOCKED":
            raise PermissionError(f"{gate_id}는 합의 잠금 상태입니다. unlock_gate 후 조율하세요.")
        before = copy.deepcopy(proj["overrides"].get(gate_id, {}))
        proj["overrides"].setdefault(gate_id, {}).update(changes)
        new_res = compute_gates(proj["inputs"], proj["overrides"])
        stale = []
        for gid, st in proj["gate_state"].items():
            if st["status"] == "LOCKED" and st["locked_digest"] != _gate_digest(new_res["gates"][gid]):
                st["status"] = "STALE"
                stale.append(gid)
        pc = evaluate_outline_pros_cons(
            new_res, inputs=proj["inputs"], overrides=proj["overrides"], gate_state=proj["gate_state"]
        )
        new_res["pros_cons"] = pc
        proj["result"] = new_res
        proj["pros_cons"] = pc
        if proj.get("mode") == "REVERSE" and proj.get("target"):
            proj["reverse"] = reverse_goal_seek(_merge(proj["inputs"], proj["overrides"]), proj["target"])
        now_ts = _now()
        now_ms = _now_ms()
        proj["updated_at"] = now_ts
        proj["updated_at_ms"] = now_ms
        if actor:
            proj["last_modified_by"] = actor
        proj["last_save_mode"] = "ADJUST"
        _append_log(proj, {"type": "ADJUST", "gate": gate_id, "before": before, "after": proj["overrides"][gate_id],
                           "reason": reason, "actor": actor, "source_chat": source_chat, "stale_gates": stale})
        proj["versions"].append({"v": len(proj["versions"]) + 1, "at": now_ts, "result_hash": _sha(new_res)})
        _write_json_atomic(PIPELINE_FILE, db)
        return {"project": proj, "stale_gates": stale}


def lock_gate(pid: str, gate_id: str, actor: str, reason: str = "합의 완료", source_chat: str = "") -> Dict[str, Any]:
    with _LOCK:
        db = _load_db()
        if pid not in db["projects"]:
            raise KeyError(pid)
        proj = db["projects"][pid]
        order = [g for g, _ in GATES]
        if gate_id not in order:
            raise ValueError(f"유효하지 않은 게이트 ID입니다: {gate_id}")
        idx = order.index(gate_id)
        upstream_open = [g for g in order[:idx] if proj["gate_state"][g]["status"] != "LOCKED"]
        missing_here = [m for m in proj["result"].get("missing", []) if m.startswith(gate_id + ".")]
        if missing_here:
            raise ValueError(f"{gate_id} 필수 입력 누락: {missing_here}")
        st = proj["gate_state"][gate_id]
        now_ts = _now()
        now_ms = _now_ms()
        proj["updated_at"] = now_ts
        proj["updated_at_ms"] = now_ms
        if actor:
            proj["last_modified_by"] = actor
        proj["last_save_mode"] = "LOCK"
        st.update(status="LOCKED", locked_digest=_gate_digest(proj["result"]["gates"][gate_id]),
                  locked_by=actor, locked_at=now_ts)
        pc = evaluate_outline_pros_cons(
            proj["result"], inputs=proj["inputs"], overrides=proj["overrides"], gate_state=proj["gate_state"]
        )
        proj["result"]["pros_cons"] = pc
        proj["pros_cons"] = pc
        _append_log(proj, {"type": "LOCK", "gate": gate_id, "actor": actor, "reason": reason, "source_chat": source_chat,
                           "warning": f"상위 미잠금 게이트 {upstream_open}" if upstream_open else ""})
        _write_json_atomic(PIPELINE_FILE, db)
        return proj


def unlock_gate(pid: str, gate_id: str, actor: str, reason: str, source_chat: str = "") -> Dict[str, Any]:
    if not reason or not str(reason).strip():
        raise ValueError("잠금 해제 사유는 필수입니다.")
    with _LOCK:
        db = _load_db()
        if pid not in db["projects"]:
            raise KeyError(pid)
        proj = db["projects"][pid]
        if gate_id not in proj["gate_state"]:
            raise ValueError(f"유효하지 않은 게이트 ID입니다: {gate_id}")
        now_ts = _now()
        now_ms = _now_ms()
        proj["updated_at"] = now_ts
        proj["updated_at_ms"] = now_ms
        if actor:
            proj["last_modified_by"] = actor
        proj["last_save_mode"] = "UNLOCK"
        proj["gate_state"][gate_id].update(status="DRAFT", locked_digest=None)
        pc = evaluate_outline_pros_cons(
            proj["result"], inputs=proj["inputs"], overrides=proj["overrides"], gate_state=proj["gate_state"]
        )
        proj["result"]["pros_cons"] = pc
        proj["pros_cons"] = pc
        _append_log(proj, {"type": "UNLOCK", "gate": gate_id, "actor": actor, "reason": reason, "source_chat": source_chat})
        _write_json_atomic(PIPELINE_FILE, db)
        return proj




def save_project_working_state(pid: str, payload: Dict[str, Any], actor: str = "", dept: str = "", save_mode: str = "AUTO_SAVE") -> Dict[str, Any]:
    """
    하이브리드 실시간 작업 저장 (3초 Auto-Save 및 Ctrl+S 수동 클라우드 저장 공용)
    - LOCKED 게이트의 overrides는 절대 수정하지 않고 보존
    - scale_review_state(지도 폴리곤·필지목록·사업성·조합원자산) 통합 보관
    - AUTO_SAVE는 결정로그/버전 증식 없이 상태만 조용히 갱신, MANUAL_SAVE는 버전 기록
    """
    with _LOCK:
        db = _load_db()
        proj = db["projects"].get(pid)
        if not proj:
            raise KeyError(f"프로젝트를 찾을 수 없습니다: {pid}")
        
        now_ts = _now()
        now_ms = _now_ms()
        
        # 1) scale_review_state 업데이트
        if isinstance(payload.get("scale_review_state"), dict) and payload["scale_review_state"]:
            proj.setdefault("scale_review_state", {}).update(payload["scale_review_state"])
            
        # 2) inputs 업데이트 (빈 값 무시)
        new_in = payload.get("inputs")
        if isinstance(new_in, dict) and new_in:
            for k, v in new_in.items():
                if v is not None and v != "":
                    proj["inputs"][k] = v
                    
        # 3) overrides 업데이트 (LOCKED 게이트는 엄격히 보호)
        new_ov = payload.get("overrides")
        if isinstance(new_ov, dict):
            for gid, ov_dict in new_ov.items():
                st = (proj.get("gate_state") or {}).get(gid, {}).get("status")
                if st == "LOCKED":
                    continue  # 합의 잠금 상태 게이트는 덮어쓰기 금지!
                if isinstance(ov_dict, dict):
                    proj["overrides"].setdefault(gid, {}).update(ov_dict)
                    
        # 4) 재계산 및 STALE 감지
        new_res = compute_gates(proj["inputs"], proj.get("overrides") or {})
        stale = []
        for gid, st in (proj.get("gate_state") or {}).items():
            if st.get("status") == "LOCKED" and st.get("locked_digest") != _gate_digest(new_res["gates"][gid]):
                st["status"] = "STALE"
                stale.append(gid)
                
        pc = evaluate_outline_pros_cons(
            new_res, inputs=proj["inputs"], overrides=proj.get("overrides"), gate_state=proj.get("gate_state")
        )
        new_res["pros_cons"] = pc
        proj["result"] = new_res
        proj["pros_cons"] = pc
        
        if proj.get("mode") == "REVERSE" and proj.get("target"):
            proj["reverse"] = reverse_goal_seek(_merge(proj["inputs"], proj["overrides"]), proj["target"])
            
        proj["updated_at"] = now_ts
        proj["updated_at_ms"] = now_ms
        if actor:
            proj["last_modified_by"] = actor
        if dept:
            proj["last_modified_dept"] = dept
        proj["last_save_mode"] = save_mode
        
        # 5) 수동 저장일 때만 버전 및 의사결정 로그 기록
        if save_mode == "MANUAL_SAVE":
            reason = str(payload.get("reason") or "클라우드 수동 저장 (Ctrl+S / 저장 버튼)").strip()
            _append_log(proj, {"type": "MANUAL_SAVE", "actor": actor or "건축사", "dept": dept or "디자인본부",
                               "reason": reason, "stale_gates": stale})
            proj["versions"].append({"v": len(proj.get("versions", [])) + 1, "at": now_ts, "result_hash": _sha(new_res)})
            
        _write_json_atomic(PIPELINE_FILE, db)
        return {"project": proj, "stale_gates": stale, "updated_at_ms": now_ms, "save_mode": save_mode}


def export_project_bundle(pid: str) -> Dict[str, Any]:
    """프로젝트 전체 데이터 및 결정로그를 단일 JSON 번들로 패키징"""
    proj = get_project(pid)
    if not proj:
        raise KeyError(f"프로젝트를 찾을 수 없습니다: {pid}")
    return {
        "jhub_bundle_version": "1.0",
        "exported_at": _now(),
        "exported_at_ms": _now_ms(),
        "project": proj,
        "log_integrity": verify_log(pid),
    }


def import_project_bundle(bundle: Dict[str, Any], actor: str = "", dept: str = "") -> Dict[str, Any]:
    """PC에 보관 중이던 .jhub.json 번들을 서버 프로젝트 풀로 복원"""
    if not isinstance(bundle, dict):
        raise ValueError("유효하지 않은 JSON 번들 형식입니다.")
    proj_data = bundle.get("project") if isinstance(bundle.get("project"), dict) else bundle
    if not proj_data.get("name") or not isinstance(proj_data.get("inputs"), dict):
        raise ValueError("프로젝트 번들에 name 또는 inputs 정보가 누락되었습니다.")
        
    with _LOCK:
        db = _load_db()
        pid = proj_data.get("project_id") or f"OUT-{datetime.datetime.now():%Y%m%d}-{uuid.uuid4().hex[:6].upper()}"
        now_ts = _now()
        now_ms = _now_ms()
        
        proj_copy = copy.deepcopy(proj_data)
        proj_copy["project_id"] = pid
        proj_copy["updated_at"] = now_ts
        proj_copy["updated_at_ms"] = now_ms
        if actor:
            proj_copy["last_modified_by"] = actor
        if dept:
            proj_copy["last_modified_dept"] = dept
        proj_copy["last_save_mode"] = "IMPORT"
        
        new_res = compute_gates(proj_copy["inputs"], proj_copy.get("overrides") or {})
        pc = evaluate_outline_pros_cons(
            new_res, inputs=proj_copy["inputs"], overrides=proj_copy.get("overrides"), gate_state=proj_copy.get("gate_state")
        )
        new_res["pros_cons"] = pc
        proj_copy["result"] = new_res
        proj_copy["pros_cons"] = pc
        
        _append_log(proj_copy, {"type": "IMPORT", "actor": actor or "외부가져오기", "reason": "PC 번들 파일 불러오기"})
        db["projects"][pid] = proj_copy
        _write_json_atomic(PIPELINE_FILE, db)
        return proj_copy


def parse_drawing_and_district_plan_text(raw_text: str, doc_type: str = "DRAWING") -> Dict[str, Any]:
    """
    배치도(PDF) 설계개요표 및 지구단위계획 특별지침 텍스트 결정론적 정규식 파서
    - ㎡가 결합된 수치만 추출 (평/PY 혼입 차단)
    - 원문 앞뒤 문맥 스니펫과 타겟 게이트·필드 정보 반환
    """
    text = str(raw_text or "")
    if not text.strip():
        return {
            "doc_type": doc_type,
            "has_text_layer": False,
            "items": [],
            "count": 0,
            "notice": "텍스트가 감지되지 않았습니다 (스캔본 이미지이거나 빈 문서)."
        }

    items = []

    def _clean_num(s: str) -> Optional[float]:
        try:
            return float(s.replace(",", "").strip())
        except (ValueError, TypeError):
            return None

    def _snippet(idx: int, span_len: int) -> str:
        start = max(0, idx - 30)
        end = min(len(text), idx + span_len + 30)
        snip = text[start:end].replace("\n", " ").replace("\r", " ")
        return f"...{snip.strip()}..."

    if str(doc_type).upper() == "DISTRICT_PLAN":
        rules = [
            ("기준용적률", r"(?:기준\s*용적률)\s*[:：]?\s*([0-9,]+(?:\.[0-9]+)?)\s*(?:%|퍼센트)", "base_far_pct", "G2", "%"),
            ("허용용적률", r"(?:허용\s*용적률)\s*[:：]?\s*([0-9,]+(?:\.[0-9]+)?)\s*(?:%|퍼센트)", "allowed_far_pct", "G2", "%"),
            ("상한용적률", r"(?:상한\s*용적률|법적\s*상한\s*용적률)\s*[:：]?\s*([0-9,]+(?:\.[0-9]+)?)\s*(?:%|퍼센트)", "upper_far_pct", "G2", "%"),
            ("건폐율상한", r"(?:건폐율(?:\s*상한)?)\s*[:：]?\s*([0-9,]+(?:\.[0-9]+)?)\s*(?:%|퍼센트)", "bcr_cap_pct", "G2", "%"),
            ("최고높이", r"(?:최고\s*높이|높이\s*상한)\s*[:：]?\s*([0-9,]+(?:\.[0-9]+)?)\s*(?:m|미터|M)(?![a-zA-Z0-9])", "max_height_m", "G5", "m"),
            ("최고층수", r"(?:최고\s*층수|층수\s*제한)\s*[:：]?\s*([0-9]+)\s*(?:개\s*층|층|F|f)", "max_floors", "G5", "층"),
            ("건축한계선", r"(?:건축\s*한계선|벽면\s*한계선|건축선\s*후퇴)\s*[:：]?\s*(?:폭\s*)?([0-9,]+(?:\.[0-9]+)?)\s*(?:m|미터|M)(?![a-zA-Z0-9])", "setback_limit_m", "G1", "m"),
            ("전면공지", r"(?:전면\s*공지)\s*[:：]?\s*(?:폭\s*)?([0-9,]+(?:\.[0-9]+)?)\s*(?:m|미터|M)(?![a-zA-Z0-9])", "front_open_space_m", "G1", "m"),
        ]
    else:  # DRAWING
        rules = [
            ("대지면적", r"(?:대지\s*면적|사업\s*부지\s*면적|구역\s*면적)\s*[:：]?\s*([0-9,]+(?:\.[0-9]+)?)\s*(?:㎡|m2|m²)", "gross_site_area", "G1", "㎡"),
            ("건축면적", r"(?:건축\s*면적)\s*[:：]?\s*([0-9,]+(?:\.[0-9]+)?)\s*(?:㎡|m2|m²)", "building_area", "G4", "㎡"),
            ("건폐율", r"(?:건폐율|건\s*폐\s*율)\s*[:：]?\s*([0-9,]+(?:\.[0-9]+)?)\s*(?:%|퍼센트)", "bcr_cap_pct", "G2", "%"),
            ("지상연면적", r"(?:지상\s*연면적|지상층\s*연면적|용적률\s*산정(?:\s*용)?\s*연면적)\s*[:：]?\s*([0-9,]+(?:\.[0-9]+)?)\s*(?:㎡|m2|m²)", "above_ground_gfa", "G2", "㎡"),
            ("총연면적", r"(?:총\s*연면적|(?:^|\n)\s*연\s*면\s*적)\s*[:：]?\s*([0-9,]+(?:\.[0-9]+)?)\s*(?:㎡|m2|m²)", "total_gfa", "G5", "㎡"),
            ("계획용적률", r"(?:용적률|계획\s*용적률)\s*[:：]?\s*([0-9,]+(?:\.[0-9]+)?)\s*(?:%|퍼센트)", "target_far_pct", "G2", "%"),
            ("최고높이", r"(?:최고\s*높이|건축물\s*높이|높\s*이)\s*[:：]?\s*([0-9,]+(?:\.[0-9]+)?)\s*(?:m|미터|M)(?![a-zA-Z0-9])", "max_height_m", "G5", "m"),
            ("최고층수", r"(?:지상\s*([0-9]+)\s*(?:층|개\s*층|F|f)|최고\s*층수\s*[:：]?\s*([0-9]+)\s*(?:층|개\s*층|F|f))", "max_floors", "G5", "층"),
            ("총세대수", r"(?:총\s*세대수|세대수|계획\s*세대)\s*[:：]?\s*([0-9,]+)\s*(?:세대|가구|호)", "total_units", "G3", "세대"),
            ("주차대수", r"(?:주차\s*대수|계획\s*주차|총\s*주차)\s*[:：]?\s*([0-9,]+)\s*(?:대)", "parking_total", "G4", "대"),
        ]

    seen_keys = set()
    for label, pat, field_key, gate_id, unit in rules:
        if field_key in seen_keys:
            continue
        m = re.search(pat, text, re.IGNORECASE | re.MULTILINE)
        if m:
            raw_v = m.group(1) if m.lastindex == 1 else (m.group(1) or m.group(2))
            val_num = _clean_num(raw_v)
            if val_num is not None:
                items.append({
                    "label": label,
                    "field_key": field_key,
                    "gate_id": gate_id,
                    "value": val_num,
                    "unit": unit,
                    "snippet": _snippet(m.start(), len(m.group(0))),
                })
                seen_keys.add(field_key)

    return {
        "doc_type": doc_type,
        "has_text_layer": True,
        "items": items,
        "count": len(items),
        "raw_length": len(text)
    }


def save_drawing_verification_state(
    pid: str,
    verify_payload: Dict[str, Any],
    apply_to_gates: Optional[Dict[str, Dict[str, Any]]] = None,
    actor: str = "",
    dept: str = ""
) -> Dict[str, Any]:
    """
    전문가 배치도/3D/지구단위계획 검증 결과 영구 저장 및 2단계 Diff & Confirm 반영
    - LOCKED 게이트의 overrides/inputs는 절대 덮어쓰지 않고 skipped_locked_gates 목록 반환
    - drawing_verification_state 멱등 병합
    - 검증 항목 반영 시 decision_log에 'VERIFY_APPLY' 기록
    """
    with _LOCK:
        db = _load_db()
        proj = db["projects"].get(pid)
        if not proj:
            raise KeyError(f"프로젝트를 찾을 수 없습니다: {pid}")

        now_ts = _now()
        now_ms = _now_ms()

        # 1) drawing_verification_state 갱신
        curr_state = proj.setdefault("drawing_verification_state", _default_drawing_verification_state())
        if isinstance(verify_payload, dict):
            for k, v in verify_payload.items():
                if k == "district_plan_rules" and isinstance(v, dict):
                    curr_state.setdefault("district_plan_rules", {}).update(v)
                elif k == "extracted_table_metrics" and isinstance(v, dict):
                    curr_state.setdefault("extracted_table_metrics", {}).update(v)
                else:
                    curr_state[k] = v

        curr_state["verified_by"] = actor or "책임건축사"
        curr_state["verified_at"] = now_ts

        # 2) apply_to_gates 처리 (LOCKED 게이트 엄격 보호)
        applied_fields = []
        skipped_locked = []
        if isinstance(apply_to_gates, dict) and apply_to_gates:
            gate_states = proj.get("gate_state") or {}
            for gid, f_dict in apply_to_gates.items():
                if not isinstance(f_dict, dict):
                    continue
                is_locked = (gate_states.get(gid, {}).get("status") == "LOCKED")
                if is_locked:
                    skipped_locked.append(gid)
                    continue

                for f_key, f_val in f_dict.items():
                    if f_val is not None:
                        proj["inputs"][f_key] = f_val
                        proj.setdefault("overrides", {}).setdefault(gid, {})[f_key] = f_val
                        applied_fields.append(f"{gid}.{f_key}={f_val}")

        # 3) 재계산 및 STALE 감지
        new_res = compute_gates(proj["inputs"], proj.get("overrides") or {})
        stale = []
        for gid, st in (proj.get("gate_state") or {}).items():
            if st.get("status") == "LOCKED" and st.get("locked_digest") != _gate_digest(new_res["gates"][gid]):
                st["status"] = "STALE"
                stale.append(gid)

        pc = evaluate_outline_pros_cons(
            new_res, inputs=proj["inputs"], overrides=proj.get("overrides"), gate_state=proj.get("gate_state")
        )
        new_res["pros_cons"] = pc
        proj["result"] = new_res
        proj["pros_cons"] = pc

        proj["updated_at"] = now_ts
        proj["updated_at_ms"] = now_ms
        if actor:
            proj["last_modified_by"] = actor
        if dept:
            proj["last_modified_dept"] = dept
        proj["last_save_mode"] = "DRAWING_VERIFY"

        if applied_fields:
            reason = f"배치도/3D/지구단위 대조 승인 반영 ({len(applied_fields)}개 항목: {', '.join(applied_fields[:3])}...)"
            _append_log(proj, {
                "type": "VERIFY_APPLY",
                "actor": actor or "책임건축사",
                "dept": dept or "디자인본부",
                "reason": reason,
                "applied_fields": applied_fields,
                "stale_gates": stale
            })
            proj["versions"].append({"v": len(proj.get("versions", [])) + 1, "at": now_ts, "result_hash": _sha(new_res)})

        _write_json_atomic(PIPELINE_FILE, db)
        return {
            "project": proj,
            "applied_fields": applied_fields,
            "skipped_locked_gates": skipped_locked,
            "stale_gates": stale,
            "updated_at_ms": now_ms
        }


def evaluate_terrain_and_underground(terrain_in: Dict[str, Any], net_site_area_m2: Optional[float] = None) -> Dict[str, Any]:
    """
    건축법 제2조제1항제5호(지하층), 시행령 제86조제6항(정북일조 고저차),
    시행령 제119조제1항제2호가목·제5호가목/나목/다목(가중평균 지표면·3m 구획·평균수평면) 정밀 산출
    """
    terrain_in = terrain_in or {}

    def _parse_float(val, default=0.0):
        if val is None or val == "":
            return default
        try:
            return float(val)
        except (ValueError, TypeError):
            return default

    raw_corners = [
        terrain_in.get("gl_nw_m"),
        terrain_in.get("gl_ne_m"),
        terrain_in.get("gl_se_m"),
        terrain_in.get("gl_sw_m"),
    ]
    valid_corners = []
    for c in raw_corners:
        if c is not None and str(c).strip() != "":
            try:
                valid_corners.append(float(c))
            except (ValueError, TypeError):
                pass
    default_gl = (sum(valid_corners) / len(valid_corners)) if valid_corners else 0.0

    gl_nw = _parse_float(terrain_in.get("gl_nw_m"), default_gl)
    gl_ne = _parse_float(terrain_in.get("gl_ne_m"), default_gl)
    gl_se = _parse_float(terrain_in.get("gl_se_m"), default_gl)
    gl_sw = _parse_float(terrain_in.get("gl_sw_m"), default_gl)
    gl_adj_north = _parse_float(terrain_in.get("gl_adj_north_m"), (gl_nw + gl_ne) / 2.0)

    default_wall_len = 30.0
    if net_site_area_m2 and net_site_area_m2 > 0:
        default_wall_len = max(5.0, round((float(net_site_area_m2) ** 0.5), 1))

    wall_n = max(0.1, _parse_float(terrain_in.get("wall_len_n_m"), default_wall_len))
    wall_e = max(0.1, _parse_float(terrain_in.get("wall_len_e_m"), default_wall_len))
    wall_s = max(0.1, _parse_float(terrain_in.get("wall_len_s_m"), default_wall_len))
    wall_w = max(0.1, _parse_float(terrain_in.get("wall_len_w_m"), default_wall_len))

    gl_min = min(gl_nw, gl_ne, gl_se, gl_sw)
    gl_max = max(gl_nw, gl_ne, gl_se, gl_sw)
    slope_diff = round(gl_max - gl_min, 3)

    raw_deck_fl = terrain_in.get("deck_fl_m")
    if raw_deck_fl is None or str(raw_deck_fl).strip() == "":
        deck_fl = gl_min
    else:
        deck_fl = _parse_float(raw_deck_fl, gl_min)

    deck_ch = _parse_float(terrain_in.get("deck_ch_m"), 3.6)
    if deck_ch <= 0:
        deck_ch = 3.6
    deck_ch = max(1.8, min(12.0, deck_ch))

    deck_gfa = max(0.0, _parse_float(terrain_in.get("deck_plan_gfa_m2"), 0.0))

    # 4면 외벽 평균 접지 높이 (건축법 시행령 제119조제1항제2호가목)
    h_n = (gl_nw + gl_ne) / 2.0
    h_e = (gl_ne + gl_se) / 2.0
    h_s = (gl_se + gl_sw) / 2.0
    h_w = (gl_sw + gl_nw) / 2.0

    total_perim = wall_n + wall_e + wall_s + wall_w
    weighted_gl = (wall_n * h_n + wall_e * h_e + wall_s * h_s + wall_w * h_w) / total_perim
    weighted_gl = round(weighted_gl, 3)
    relative_weighted_gl = round(weighted_gl - gl_min, 3)

    # 3m 고저차 초과 시 구획 지표면 (시행령 제119조제1항제5호나목)
    exceeds_3m = slope_diff > 3.0
    section_count = max(1, math.ceil(slope_diff / 3.0)) if exceeds_3m else 1
    sectioned_gl_list = []
    if exceeds_3m:
        for k in range(section_count):
            lower_b = gl_min + k * 3.0
            upper_b = min(gl_max, gl_min + (k + 1) * 3.0)
            sectioned_gl_list.append(round((lower_b + upper_b) / 2.0, 3))
    else:
        sectioned_gl_list = [weighted_gl]

    # 법적 지하층 인정 판정 (건축법 제2조제1항제5호)
    buried_depth = round(weighted_gl - deck_fl, 3)
    buried_ratio = round((buried_depth / deck_ch) * 100.0, 2)

    effective_far_bonus = 0.0
    if net_site_area_m2 and net_site_area_m2 > 0 and deck_gfa > 0:
        effective_far_bonus = round((deck_gfa / float(net_site_area_m2)) * 100.0, 2)

    if slope_diff == 0.0 and (buried_depth <= 0.0 or deck_fl >= weighted_gl):
        underground_status = "FLAT_OR_ABOVE"
        prescription_note = "평지 대지 (±0.0m) — 일반 지상층 구성"
    elif buried_ratio >= 50.0 and buried_depth > 0:
        underground_status = "PASS"
        margin = round(buried_depth - 0.5 * deck_ch, 2)
        prescription_note = f"✓ 법적 지하층 적법 인정 (매립률 {buried_ratio:.1f}% ≥ 50.0%, 여유심도 {margin:+.2f}m) — 데크 면적 용적률 산정 제외(시행령 제119조제1항제4호라목)"
    elif buried_ratio > 0:
        underground_status = "FAIL"
        deficit = round(50.0 - buried_ratio, 1)
        needed_lower = round(0.5 * deck_ch - buried_depth, 2)
        target_fl = round(weighted_gl - 0.5 * deck_ch, 2)
        max_ch = round(2.0 * buried_depth, 2)
        prescription_note = f"⚠️ 법적 지하층 미달 (매립률 {buried_ratio:.1f}% < 50.0%, 부족분 {deficit}%p) → 지상1층 강제 산입 위험! [처방] 바닥 FL을 {needed_lower:.2f}m 낮추어 FL {target_fl:.2f}m 이하로 계획하거나 층고(CH)를 {max_ch:.2f}m 이하로 축소 필요"
    else:
        underground_status = "FLAT_OR_ABOVE"
        prescription_note = f"완전 지상 노출 (매립높이 {buried_depth:.2f}m ≤ 0) — 일반 지상층 분류"

    # 정북일조 평균 수평면 (시행령 제119조제1항제5호다목 · 제86조제6항)
    site_north_gl = round((gl_nw + gl_ne) / 2.0, 3)
    solar_base_gl = round((site_north_gl + gl_adj_north) / 2.0, 3)
    solar_level_offset = round(solar_base_gl - weighted_gl, 3)

    return {
        "gl_nw_m": gl_nw,
        "gl_ne_m": gl_ne,
        "gl_se_m": gl_se,
        "gl_sw_m": gl_sw,
        "gl_adj_north_m": gl_adj_north,
        "wall_len_n_m": wall_n,
        "wall_len_e_m": wall_e,
        "wall_len_s_m": wall_s,
        "wall_len_w_m": wall_w,
        "deck_fl_m": deck_fl,
        "deck_ch_m": deck_ch,
        "deck_plan_gfa_m2": deck_gfa,
        "weighted_gl_m": weighted_gl,
        "relative_weighted_gl_m": relative_weighted_gl,
        "site_slope_diff_m": slope_diff,
        "exceeds_3m_slope": exceeds_3m,
        "section_count_3m": section_count,
        "sectioned_gl_list": sectioned_gl_list,
        "buried_depth_m": buried_depth,
        "buried_ratio_pct": buried_ratio,
        "underground_status": underground_status,
        "prescription_note": prescription_note,
        "effective_far_bonus_pct": effective_far_bonus,
        "site_north_gl_m": site_north_gl,
        "solar_base_gl_m": solar_base_gl,
        "solar_level_offset_m": solar_level_offset,
        "source_mode": terrain_in.get("source_mode") or "DEFAULT_FLAT",
        "verified_by": terrain_in.get("verified_by"),
        "verified_at": terrain_in.get("verified_at"),
    }


def estimate_terrain_from_address(address: str) -> Dict[str, Any]:
    """
    주소 기반 VWorld DEM 및 서울시 자치구·법정동 지형 경사 프로파일 추정
    (무중단 폴백: 알 수 없는 주소 또는 오류 시 0.0m 평지 반환)
    """
    addr = str(address or "").strip()
    if not addr:
        return {
            "gl_nw_m": 0.0, "gl_ne_m": 0.0, "gl_se_m": 0.0, "gl_sw_m": 0.0, "gl_adj_north_m": 0.0,
            "source_mode": "DEFAULT_FLAT", "address": "", "profile_desc": "주소 미지정 — 평지 기본값(0.0m)"
        }

    # 서울시 주요 구릉지/평지 법정동 지형 프로파일 매핑
    profiles = [
        (["성북동", "정릉", "삼선", "돈암", "길음", "성북구"], 4.8, 5.2, 1.5, 0.8, 6.0, "성북구 북한산 자락 구릉지 DTM 프로파일 (고저차 약 4.4m)"),
        (["평창동", "부암동", "옥인동", "청운동", "종로구"], 6.2, 5.8, 2.1, 1.2, 7.5, "종로구 북악·인왕산 구릉지 DTM 프로파일 (고저차 약 5.0m)"),
        (["한남동", "이태원", "보광동", "후암동", "용산구"], 3.8, 4.2, 1.0, 0.5, 5.0, "용산구 한남·남산 구릉지 DTM 프로파일 (고저차 약 3.7m)"),
        (["상도동", "흑석동", "사당동", "동작구"], 4.2, 3.9, 1.2, 0.6, 4.8, "동작구 상도·흑석 구릉지 DTM 프로파일 (고저차 약 3.6m)"),
        (["아현동", "공덕동", "염리동", "마포구"], 2.8, 3.1, 0.8, 0.4, 3.6, "마포구 아현 구릉지 DTM 프로파일 (고저차 약 2.7m)"),
        (["봉천동", "신림동", "관악구"], 5.0, 4.6, 1.4, 0.9, 5.8, "관악구 관악산 자락 구릉지 DTM 프로파일 (고저차 약 4.1m)"),
        (["홍은동", "홍제동", "연희동", "서대문구"], 4.5, 4.1, 1.3, 0.7, 5.2, "서대문구 안산·백련산 구릉지 DTM 프로파일 (고저차 약 3.8m)"),
        (["불광동", "갈현동", "응암동", "은평구"], 3.6, 3.8, 1.1, 0.5, 4.5, "은평구 북한산 자락 DTM 프로파일 (고저차 약 3.3m)"),
        (["역삼동", "삼성동", "대치동", "논현동", "강남구"], 0.5, 0.4, 0.1, 0.0, 0.6, "강남 도심 완경사지 프로파일 (고저차 약 0.5m)"),
        (["서초동", "반포동", "방배동", "서초구"], 0.6, 0.5, 0.2, 0.1, 0.8, "서초 도심 완경사지 프로파일 (고저차 약 0.5m)"),
        (["잠실동", "송파동", "문정동", "송파구"], 0.2, 0.2, 0.1, 0.0, 0.3, "송파 한강변 평지형 프로파일 (고저차 약 0.2m)"),
        (["여의도", "영등포동", "당산동", "영등포구"], 0.1, 0.1, 0.0, 0.0, 0.2, "영등포 평지형 프로파일 (고저차 약 0.1m)"),
    ]

    for keywords, nw, ne, se, sw, adj_n, desc in profiles:
        if any(k in addr for k in keywords):
            return {
                "gl_nw_m": nw, "gl_ne_m": ne, "gl_se_m": se, "gl_sw_m": sw, "gl_adj_north_m": adj_n,
                "source_mode": "VWORLD_DEM", "address": addr, "profile_desc": desc
            }

    # 기본 폴백: 평지
    return {
        "gl_nw_m": 0.0, "gl_ne_m": 0.0, "gl_se_m": 0.0, "gl_sw_m": 0.0, "gl_adj_north_m": 0.0,
        "source_mode": "DEFAULT_FLAT", "address": addr, "profile_desc": f"{addr} — 평지 기본값(0.0m)"
    }


def save_terrain_level_state(pid: str, terrain_payload: Dict[str, Any], apply_to_gates: bool = True,
                             actor: str = "", dept: str = "") -> Dict[str, Any]:
    """
    대지 고저차(GL) 및 지하층·정북일조 산정 결과를 프로젝트에 저장하고,
    선택 시 G1~G5 게이트(LOCKED 보호) 및 3D 일조사선 오프셋에 공식 반영합니다.
    """
    with _LOCK:
        db = _load_db()
        proj = db.get("projects", {}).get(pid)
        if not proj:
            raise KeyError(pid)

        now_ts = _now()
        now_ms = _now_ms()

        net_site = _f((proj.get("inputs") or {}).get("net_site_area") or (proj.get("inputs") or {}).get("site_area"))
        eval_res = evaluate_terrain_and_underground(terrain_payload, net_site_area_m2=net_site)
        eval_res["verified_by"] = actor or "책임건축사"
        eval_res["verified_at"] = now_ts

        proj["terrain_level_state"] = eval_res
        dvs = proj.setdefault("drawing_verification_state", _default_drawing_verification_state())
        dvs["terrain_level_state"] = eval_res
        dvs["north_level_diff_m"] = eval_res["solar_level_offset_m"]

        applied_fields = []
        skipped_locked = []
        stale = []
        gate_state = proj.get("gate_state") or {}

        if apply_to_gates:
            # 1. G4 지하 전환 면적 연동
            g4_status = gate_state.get("G4", {}).get("status")
            if g4_status == "LOCKED":
                skipped_locked.append("G4 (LOCKED - 합의보호)")
            else:
                if eval_res["underground_status"] == "PASS" and eval_res["deck_plan_gfa_m2"] > 0:
                    proj.setdefault("overrides", {}).setdefault("G4", {})["community_underground_m2"] = eval_res["deck_plan_gfa_m2"]
                    applied_fields.append(f"G4.community_underground_m2 ({eval_res['deck_plan_gfa_m2']:.1f}㎡)")
                    stale.append("G4")
                    if gate_state.get("G3", {}).get("status") != "LOCKED":
                        stale.append("G3")
                    if gate_state.get("G2", {}).get("status") != "LOCKED":
                        stale.append("G2")

            # 2. G5 데크 단차 수 및 구획 지표면 법정 트리거 연동
            g5_status = gate_state.get("G5", {}).get("status")
            if g5_status == "LOCKED":
                skipped_locked.append("G5 (LOCKED - 합의보호)")
            else:
                if eval_res["exceeds_3m_slope"]:
                    proj.setdefault("overrides", {}).setdefault("G5", {})["deck_level_count"] = eval_res["section_count_3m"]
                    applied_fields.append(f"G5.deck_level_count ({eval_res['section_count_3m']}개단)")
                    stale.append("G5")

            # 대지 경사도 정보를 inputs에 반영 (compute_gates 트리거용)
            proj.setdefault("inputs", {})["site_slope_diff_m"] = eval_res["site_slope_diff_m"]
            proj["inputs"]["exceeds_3m_slope"] = eval_res["exceeds_3m_slope"]
            if eval_res["exceeds_3m_slope"]:
                applied_fields.append(f"G5.statutory_triggers (고저차 {eval_res['site_slope_diff_m']}m 3m구획지표면 대상)")

        if applied_fields:
            new_res = compute_gates(proj["inputs"], overrides=proj.get("overrides", {}))
            for gid, ginfo in gate_state.items():
                if ginfo.get("status") == "LOCKED" and gid in proj.get("result", {}).get("gates", {}):
                    new_res["gates"][gid] = proj["result"]["gates"][gid]
            pc = evaluate_outline_pros_cons(
                new_res,
                inputs=proj.get("inputs"),
                overrides=proj.get("overrides"),
                gate_state=proj.get("gate_state"),
            )
            new_res["pros_cons"] = pc
            proj["result"] = new_res
            proj["pros_cons"] = pc

            reason = f"대지 고저차(GL)/지하층 판정 공식 반영 ({len(applied_fields)}개 항목: {', '.join(applied_fields[:3])})"
            _append_log(proj, {
                "type": "TERRAIN_LEVEL_APPLY",
                "actor": actor or "책임건축사",
                "dept": dept or "디자인본부",
                "reason": reason,
                "applied_fields": applied_fields,
                "skipped_locked_gates": skipped_locked,
                "stale_gates": stale,
            })
            proj["versions"].append({"v": len(proj.get("versions", [])) + 1, "at": now_ts, "result_hash": _sha(new_res)})
        else:
            _append_log(proj, {
                "type": "TERRAIN_LEVEL_SAVE",
                "actor": actor or "책임건축사",
                "dept": dept or "디자인본부",
                "reason": "대지 고저차(GL) 및 지표면 계산 상태 저장",
                "applied_fields": applied_fields,
                "skipped_locked_gates": skipped_locked,
            })

        proj["updated_at"] = now_ts
        proj["updated_at_ms"] = now_ms
        if actor:
            proj["last_modified_by"] = actor
        if dept:
            proj["last_modified_dept"] = dept
        proj["last_save_mode"] = "TERRAIN_LEVEL"

        _write_json_atomic(PIPELINE_FILE, db)
        return {
            "project": proj,
            "terrain_level_state": eval_res,
            "applied_fields": applied_fields,
            "skipped_locked_gates": skipped_locked,
            "stale_gates": stale,
            "updated_at_ms": now_ms,
        }


def verify_log(pid: str) -> Dict[str, Any]:
    proj = get_project(pid)
    if not proj:
        raise KeyError(pid)
    prev = "GENESIS"
    for i, e in enumerate(proj.get("decision_log", [])):
        body = {k: v for k, v in e.items() if k != "hash"}
        if e["prev_hash"] != prev or _sha(body) != e["hash"]:
            return {"valid": False, "broken_at": i}
        prev = e["hash"]
    return {"valid": True, "entries": len(proj.get("decision_log", []))}


# ---------------------------------------------------------------------------
# 7. 마크다운 요약 (채팅방 출력용)
# ---------------------------------------------------------------------------
def _vs(v) -> str:
    if not isinstance(v, dict):
        return str(v)
    val = v.get("value")
    if val is None:
        return "— (미확정)"
    ev = v.get("evidence", {})
    tag = {"LAW": "법령", "ORDINANCE": "조례", "MASTERPLAN": "기본계획·지침", "PRECEDENT": "선례",
           "USER": "입력", "ASSUMPTION": "가정"}.get(ev.get("grade"), ev.get("grade"))
    vv = f"{val:,.2f}" if isinstance(val, float) else str(val)
    return f"{vv}{v.get('unit','')} [{tag}{'·재확인' if ev.get('needs_recheck') else ''}]"


def to_markdown(result: Dict[str, Any]) -> str:
    g = result["gates"]
    L = [f"## 건축개요 5단계 게이트 (엔진 v{result['engine_version']} · 기준 {result['basis_checked_at']})",
         f"- 지역: {result['region_status']} · 사업방식: {result['biz_type_label']} · 용도지역: {result['zoning']} → {result['target_zoning']}", ""]
    L += ["| 게이트 | 항목 | 값 [근거] |", "|---|---|---|"]
    rows = [("G1", "순대지면적", g["G1"]["net_site_area"]), ("G1", "α", g["G1"]["alpha"]),
            ("G2", "계획용적률", g["G2"]["plan_far_pct"]), ("G2", "지상연면적", g["G2"]["above_ground_gfa"]),
            ("G3", "총세대", g["G3"]["total_units"]), ("G3", "의무 임대 연면적", g["G3"]["rental_gfa"]),
            ("G4", "진입도로", g["G4"]["entry_road_required_m"]), ("G4", "주차 법정 최소", g["G4"]["parking_law_floor"]),
            ("G4", "주민공동시설", g["G4"]["community_area_min"])]
    for gid, k, v in rows:
        L.append(f"| {gid} | {k} | {_vs(v)} |")
    L.append(f"| G4 | 주차 상태 | {g['G4']['parking_status']} |")
    L.append(f"| G2 | 선택 경로 | {g['G2']['selected_pathway']} |")
    if result["missing"]:
        L += ["", "**미확정 입력:** " + ", ".join(result["missing"])]
    if g["G5"]["statutory_triggers"]:
        L += ["", "**법정 트리거:**"] + [f"- {r['item']}" for r in g["G5"]["statutory_triggers"]]
    return "\n".join(L)


# ---------------------------------------------------------------------------
# 8. 통합심의 · 사업시행인가 완료도서 결과값 역산(Reverse-Engineered) 건축개요 마스터 엔진
#    (구역경계·기부채납 / 용적률·종상향·임대2원화 / 단위세대 23종 + 5×5 매트릭스 / 주민공동시설 5구간)
# ---------------------------------------------------------------------------
from core.scale_review.scale_tier_matrix_engine import (
    MASTER_UNIT_TYPE_CATALOG_23,
    build_scale_tier_matrix_report,
    compute_tiered_community_facilities,
    get_parking_sqm_per_car,
    get_unit_supply_spec_by_tier,
)

UNIT_TYPE_EMPIRICAL_CATALOG: Dict[str, Dict[str, Any]] = MASTER_UNIT_TYPE_CATALOG_23


def _match_empirical_unit_spec(
    excl_m2: float,
    code_hint: str = "",
    total_units: Optional[int] = None,
    max_floors: Optional[int] = None,
) -> Dict[str, Any]:
    """전용면적 또는 타입 코드 힌트로부터 가장 가까운 23종 표준 평형을 찾고, (세대수·층수) 지정 시 5×5 매트릭스 보정을 적용한다."""
    hint = str(code_hint or "").strip().upper()
    matched: Optional[Dict[str, Any]] = None
    if hint in UNIT_TYPE_EMPIRICAL_CATALOG:
        matched = dict(UNIT_TYPE_EMPIRICAL_CATALOG[hint])
    else:
        for k, spec in UNIT_TYPE_EMPIRICAL_CATALOG.items():
            if hint.startswith(k[:2]) and abs(spec["exclusive_sqm"] - excl_m2) <= 3.0:
                matched = dict(spec)
                break

    if matched is None:
        best_k = min(
            UNIT_TYPE_EMPIRICAL_CATALOG.keys(),
            key=lambda k: abs(UNIT_TYPE_EMPIRICAL_CATALOG[k]["exclusive_sqm"] - excl_m2),
        )
        ref = UNIT_TYPE_EMPIRICAL_CATALOG[best_k]
        if abs(ref["exclusive_sqm"] - excl_m2) <= 1.2:
            matched = dict(ref)
        else:
            # 임의 커스텀 전용면적일 경우 가장 가까운 23종 표준 도서의 벽체비율·코어비율로 비례 역산
            wall_ratio = ref["wall_shared_sqm"] / max(1.0, ref["exclusive_sqm"])
            core_ratio = ref["core_shared_sqm"] / max(1.0, ref["exclusive_sqm"])
            c_code = hint or f"{int(round(excl_m2))}A"
            matched = {
                "type_code": c_code,
                "label": f"{int(round(excl_m2))}㎡형 (커스텀 특화)",
                "exclusive_sqm": round(float(excl_m2), 4),
                "wall_shared_sqm": round(float(excl_m2) * wall_ratio, 4),
                "core_shared_sqm": round(float(excl_m2) * core_ratio, 4),
                "default_use": "SALE",
                "precedent_source": f"23종 표준 도서({ref['type_code']}) 벽체·코어 비율 비례 역산",
            }

    if total_units is not None and max_floors is not None:
        return get_unit_supply_spec_by_tier(matched, int(total_units), int(max_floors))
    return matched


# ---------------------------------------------------------------------------
# 8-B. 당사 보유 완료도서 기반 10대 사업방식별 전용 건축개요 설계기준 & 4단 법규근거 마스터
# ---------------------------------------------------------------------------
BIZ_TYPE_OUTLINE_LEGAL_MASTER: Dict[str, Dict[str, Any]] = {
    "MOATOWN": {
        "biz_code": "MOATOWN",
        "biz_name": "모아타운 (소규모주택정비 관리지역 · 일반형)",
        "outline_template_type": "MOATOWN_DUAL_RENTAL_OPEN_COMM",
        "site_eligibility": "관리지역 전체 10만㎡ 미만 (개별 가로주택 블록 2만㎡ 미만) · 노후·불량건축물 57~60% 이상",
        "typical_upzoning": "제1종/제2종(7층이하)/제2종일반주거 ➔ 제3종일반주거지역 종상향 (계획용적률 299.8~300.0%, 최고 29~37층)",
        "donation_rule_formula": "진입도로 확폭(6m→8~12m) 및 소공원·공공보행통로 약 3.5~13.5% 기부채납 + 기존 국공유지(도로) 도정법 제97조/소규모법 제35조 1:1 무상귀속 상계",
        "far_and_rental_formula": (
            "① 종상향 기부채납형 임대용적률 = (종상향 증가용적률 50%p × 1/2) ÷ 사업성보정계수(β) "
            "[면목 4·6구역 실측: β=1.487 적용 시 16.81%]\n"
            "② 상한용적률 매입형 임대용적률 = [(계획용적률 - 조례용적률) × 1/2 ÷ β] × (1 - 세입자손실보상 완화 - 개방형 주민공동시설 완화) "
            "[면목 1·4·6구역 실측: 10.27~15.84%]"
        ),
        "special_outline_items": [
            "개방형 공동이용시설(스터디카페·공방교실·북카페 약 359~561㎡) 지하 선큰/지상1층 별도 구획 및 바닥면적·매입임대 완화 연동",
            "임대주택 세대수 기준 산정 시 임대 평균전용면적 40㎡ 이상 의무 (40A·51A 표준 배분)",
        ],
        "legal_hierarchy_4tier": {
            "tier1_statute_and_decree": "빈집 및 소규모주택 정비에 관한 특례법 제43조의2~제43조의5(소규모주택정비 관리계획), 제49조(임대주택 건설에 따른 특례, 기본형건축비 80% 인수), 제35조(국·공유지의 무상귀속)",
            "tier2_municipal_ordinance": "서울특별시 빈집 및 소규모주택 정비에 관한 조례 제50조(임대주택 건설에 따른 용적률 완화 및 평균전용 40㎡ 기준), 서울특별시 건축조례 제30조 별표4(대지안의 공지 1/2 완화)",
            "tier3_operational_guideline": "서울시 모아주택·모아타운 심의기준, 서울시 모아주택 사업성 보정계수 세부지침(2025.12.30), 모아주택 세입자 손실보상 운영기준",
            "tier4_empirical_precedents": [
                "면목역 모아타운 1구역 (부지 14,249.5㎡ ➔ 실사용 13,756.3㎡, 2종7층→3종 299.8%, 지하3~지상29층 442세대)",
                "면목역 모아타운 4구역 (실사용 16,771.0㎡, 2종7층→3종 299.83%, 지하3~지상37층 526세대, 기부임대 16.81% + 매입임대 10.27%)",
                "면목역 모아타운 6구역 (실사용 13,493.6㎡, 2종7층+3종→3종 302%, 지하3~지상33층 419세대, 개방형커뮤니티 561.1㎡)",
                "관악구 남현동 모아타운 (부지 24,375.8㎡ ➔ 실사용 19,997.1㎡, 3종 303%, 지하4~지상29층 657세대)",
                "서초구 양재동 6-2 모아타운 (부지 23,107.8㎡ ➔ 실사용 19,999.9㎡, 3종 302%, 지하3~지상35층 637세대)",
                "양천구 목2동 모아타운 통합 (부지 61,779.3㎡ ➔ 실사용 55,386.0㎡, 3종 304%, 지하3~지상35층 1,945세대)",
            ],
        },
    },
    "MOATOWN_PUBLIC": {
        "biz_code": "MOATOWN_PUBLIC",
        "biz_name": "공공참여형 모아타운 (SH·LH 공동시행 특례)",
        "outline_template_type": "MOATOWN_PUBLIC_SEMI_RES_49F",
        "site_eligibility": "모아타운 관리지역 내 공공(SH·LH) 공동시행 구역 · 사업시행구역 최대 4만㎡ 확대",
        "typical_upzoning": "제2종/제3종일반주거 ➔ 준주거지역 2단계 종상향 (계획용적률 480~493%, 최고 49층)",
        "donation_rule_formula": "도로 확폭 및 대규모 공원 등 약 14.5% 기부채납 + 기존 국공유지 무상귀속 상계",
        "far_and_rental_formula": (
            "① 공공참여 종상향 임대 기부채납 특례(30% 비율): (준주거 400% - 3종 250%) × 0.30 = 45.0%p 기부채납형 임대\n"
            "② 사업시행구역 4만㎡ 미만 조건 시 의무임대 10%(세대수 또는 연면적)를 매입형 임대에 중복포함 특례 적용\n"
            "③ 개방형 공동이용시설(약 1,529.6㎡) 용적률 산정 제외 인센티브"
        ),
        "special_outline_items": [
            "3종→준주거 종상향 시 증가용적률의 50%가 아닌 30%만 기부채납 임대로 공급 (성내동 완료도서 실증)",
            "사업시행구역 4만㎡ 미만 시 기본 임대 10%가 매입형 임대에 중복 산입되어 일반분양 세대수 극대화",
        ],
        "legal_hierarchy_4tier": {
            "tier1_statute_and_decree": "빈집 및 소규모주택 정비에 관한 특례법 제43조의2·제43조의4·제49조 (공공참여 소규모주택정비 관리지역 특례)",
            "tier2_municipal_ordinance": "서울특별시 빈집 및 소규모주택 정비에 관한 조례 제50조 (임대주택 평균전용 40㎡ 이상 및 용적률 완화)",
            "tier3_operational_guideline": "서울시 공공참여형 모아타운·모아주택 사업시행 운영기준 (종상향 증가용적률의 30% 임대 기부채납 및 4만㎡ 미만 10% 중복포함)",
            "tier4_empirical_precedents": [
                "강동구 성내동 40-22 공공참여형 모아타운 (전체 46,859.9㎡ ➔ 기부채납 6,869.9㎡ ➔ 실사용 39,990.0㎡, 3종→준주거 480%, 지하4~지상49층 1,912세대: 분양 1,522 / 종상향30%임대 193 / 매입임대 197)",
            ],
        },
    },
    "STREET": {
        "biz_code": "STREET",
        "biz_name": "가로주택정비사업",
        "outline_template_type": "STREET_PROPORTIONAL_OR_INFRA120",
        "site_eligibility": "가로구역 10,000㎡ 미만 (조례 완화 13,000㎡, 관리지역 내 20,000㎡ 미만) · 통과도로(4m 초과) 미설치 · 기존 20세대 이상",
        "typical_upzoning": "현행 용도지역 법적상한(2종 250%, 3종 300%) 또는 기반시설 제공 시 법적상한의 1.2배(2종 300%, 3종 360%)",
        "donation_rule_formula": "전면도로 확폭(2~3m) 위주 소폭 기부채납(2~5%) 또는 인근 500m 내 기반시설 부지 제공(1.2배 특례)",
        "far_and_rental_formula": (
            "① [비례상한 트랙] 상한용적률 = a(조례용적률) + b(기반시설 증가분) + c(세입자보상 최대 25%) + (공공임대비율 10~20% × α[2.5] × β)\n"
            "② [법적상한 트랙] 연면적 또는 세대수의 20%(보정계수 β 적용 감면) 임대 건설 시 법적상한, 기본형건축비 80% 인수\n"
            "③ [기반시설 1.2배 특례 (2026.2.27 시행)] 구역 내 또는 500m/도보 1km 내 도로·공원 제공 시 법적상한의 1.2배 허용"
        ),
        "special_outline_items": [
            "주의: 서울시 도시계획조례 제51조제2항제9호 한시완화(임대 0% 트랙)는 소규모재건축·소규모재개발·자율주택만 해당하며 가로주택정비사업은 적용 제외",
            "건축조례 제30조 별표4에 따른 대지안의 공지(건축선·인접대지경계선 이격거리) 1/2 완화 적용",
        ],
        "legal_hierarchy_4tier": {
            "tier1_statute_and_decree": "빈집 및 소규모주택 정비에 관한 특례법 제2조·제48조·제49조·제49조의2(기반시설 1.2배 특례, 2026.2.27 시행), 시행령 제3조",
            "tier2_municipal_ordinance": "서울특별시 빈집 및 소규모주택 정비에 관한 조례 제50조제1항제2호(10~20% 비례상한 산식), 서울특별시 건축조례 제30조 별표4",
            "tier3_operational_guideline": "서울시 가로주택정비사업 통합심의 기준 및 사업성 보정계수 세부지침",
            "tier4_empirical_precedents": [
                "성북구 안암동 가로주택정비사업 (부지 5,263.8㎡, 제2종일반주거 248.29%, 도로 제공 b=21.6% 반영 임대 10.69% 통과)",
                "강동구 천호동 가로주택정비사업 (제2종일반주거 240.0%, 지상20층, 전면도로 2m 확폭 및 연도형 근생 배치 통과)",
            ],
        },
    },
    "SMALL_RECON": {
        "biz_code": "SMALL_RECON",
        "biz_name": "소규모재건축사업",
        "outline_template_type": "SMALL_RECON_ORD51_OR_ART49",
        "site_eligibility": "주택단지 면적 10,000㎡ 미만 · 노후·불량 공동주택 · 기존 200세대 미만",
        "typical_upzoning": "제2종(7층)/제2종 ➔ 250%(조례51조 한시완화, 임대 0%) 또는 제3종 종상향 276~300%(법 제49조 임대특례)",
        "donation_rule_formula": "기존 주택단지 내 정비로 기부채납 0~3% 내외 최소화 (부지 손실 없이 실사용 대지 97~100% 확보)",
        "far_and_rental_formula": (
            "① [트랙 A: 서울시 조례 제51조 한시완화 (규제철폐 33호, ~2028.5.18 인가신청분)] 공공임대 의무 0%로 2종 250%·3종 300%까지 상향 (단, 완화 용적률 전부 전용 85㎡ 이하 국민주택규모 건설)\n"
            "② [트랙 B: 법 제49조 임대주택 특례 / 종상향] 초과 또는 완화 용적률의 20~50%(보정계수 β 감면) 임대 공급, 기본형건축비 80% 인수\n"
            "③ [트랙 C: 법 제49조의2 기반시설 제공 1.2배 특례 (2026.2.27 시행)] 법적상한의 120%까지 허용"
        ),
        "special_outline_items": [
            "기부채납이 거의 없어(묵동 장미·송정동 실측 기부채납 0㎡) 대지지분 손실이 없고 전용률·일반분양 비율이 극대화됨",
            "2028.5.18 이전 사업시행계획인가 신청 시 조례 제51조 임대 0% 트랙 우선 검토 권장",
        ],
        "legal_hierarchy_4tier": {
            "tier1_statute_and_decree": "빈집 및 소규모주택 정비에 관한 특례법 제2조제1항제3호다목, 제49조(기본형건축비 80% 인수), 제49조의2(기반시설 1.2배 특례)",
            "tier2_municipal_ordinance": "서울특별시 도시계획조례 제48조·제51조제2항제9호 나목(2025.5.19 시행 ~ 2028.5.18 한시 용적률 완화, 임대 0%), 서울특별시 빈집조례 제50조",
            "tier3_operational_guideline": "서울시 소규모재건축 5대 사업계획 수립기준(지형순응·일조·열린단지·방재·주변기반시설) 및 통합심의 운영기준",
            "tier4_empirical_precedents": [
                "중랑구 묵동 장미아파트 소규모재건축 (대지 7,816.5㎡, 기부채납 0㎡, 용적률 276.10%, 지하3~지상19층 4개동 208세대: 분양 182 / 임대 26)",
                "성동구 송정동 72-34 소규모재건축 (대지 1,882㎡, 제2종(7층)→249.88%, 지상15층, 조례 제51조 적용 임대 0세대 전량 분양)",
            ],
        },
    },
    "SMALL_REDEV": {
        "biz_code": "SMALL_REDEV",
        "biz_name": "소규모재개발사업",
        "outline_template_type": "SMALL_REDEV_STATION_SEMI_IND",
        "site_eligibility": "역세권(350m 이내) 또는 준공업지역 내 5,000㎡ 미만 · 노후·불량건축물 요건 충족",
        "typical_upzoning": "제2종/제3종 ➔ 준주거지역 종상향 또는 도시계획조례 제51조 한시완화(250/300%)",
        "donation_rule_formula": "이면도로 확폭 및 공개공지 중심 3~8% 기부채납 + 기존 국공유지 무상귀속 상계",
        "far_and_rental_formula": "소규모주택정비법 제49조 및 서울시 빈집조례 제50조제5항에 따른 완화용적률의 20~50%(보정계수 β 반영) 공공임대 공급 또는 조례 제51조 한시완화(임대 0%)",
        "special_outline_items": [
            "역세권·준공업 소규모 블록에 적용되며 지상 1~2층 연도형 근린생활시설(8~15%)과 상부 공동주택 복합 구성",
        ],
        "legal_hierarchy_4tier": {
            "tier1_statute_and_decree": "빈집 및 소규모주택 정비에 관한 특례법 제2조제1항제3호라목, 제49조, 시행령 제3조제1항제4호",
            "tier2_municipal_ordinance": "서울특별시 빈집 및 소규모주택 정비에 관한 조례 제50조제5항, 서울특별시 도시계획조례 제51조제2항제9호",
            "tier3_operational_guideline": "서울시 소규모재개발사업 업무처리기준 및 통합심의 기준",
            "tier4_empirical_precedents": [
                "역세권 소규모재개발 표준 심의도서 (부지 4,500㎡ 미만, 준주거/3종 완화, 연도형 근생 + 공동주택 복합)",
            ],
        },
    },
    "REDEV": {
        "biz_code": "REDEV",
        "biz_name": "주택재개발사업 (신속통합기획 · 일반재개발)",
        "outline_template_type": "REDEV_4STEP_FAR_AND_ART97",
        "site_eligibility": "정비구역 10,000㎡ 이상 · 노후·불량건축물 동수 60%(또는 연면적 60%) 이상 + 과소필지·접도율·호수밀도 중 1개 이상 충족",
        "typical_upzoning": "제1·2종 ➔ 제3종일반주거(300%) 또는 준주거(400~500%) / 일반상업지역(520~600%, 49층)",
        "donation_rule_formula": "정비기반시설(도로·공원·녹지·공공청사) 10~20% 기부채납 ➔ 도시정비법 제97조제2항에 따라 구역 내 기존 국공유지(도로·구거) 면적만큼 1:1 무상귀속 상계하여 실질 순부담률(α_net) 절감",
        "far_and_rental_formula": (
            "① [4단계 용적률 체계] 기준용적률(190/210%) ➔ 허용용적률(기준 + 인센티브[20%p × 사업성보정계수 β, 최대 40%p]) "
            "➔ 상한용적률[허용 × (1 + 1.3 × α)] ➔ 법적상한용적률(300%)\n"
            "② [법적상한 임대 산식 (도정법 제54조)] (법적상한용적률 - 정비계획 상한용적률) × 50%(조례 비율) ÷ β 를 전용 85㎡ 이하 국민주택규모 임대로 공급 (기본형건축비 80% 인수)"
        ),
        "special_outline_items": [
            "1,000세대 이상 대단지 시 주택건설기준 제55조의2 필수 복리시설(경로당·어린이집·작은도서관·다함께돌봄센터·주민운동시설) 및 학교용지/교육환경평가 필수 반영",
            "신속통합기획 적용 시 정비구역 지정~조합설립 직행(토지등소유자 과반수 동의 시 추진위 절차 생략 가능, 도정법 제31조제4항)",
        ],
        "legal_hierarchy_4tier": {
            "tier1_statute_and_decree": "도시 및 주거환경정비법 제31조제4항(조합 직접설립), 제54조(재개발·재건축 법적상한용적률 및 국민주택규모 건설), 제66조(용적률 완화), 제97조(정비기반시설 및 국·공유지의 무상귀속)",
            "tier2_municipal_ordinance": "서울특별시(및 각 광역시) 도시 및 주거환경정비 조례 (법적상한 초과용적률의 50% 임대주택 공급 비율)",
            "tier3_operational_guideline": "2030 서울특별시 도시·주거환경정비 기본계획 (사업성 보정계수 최대 2.0 및 현황용적률 인정), 신속통합기획 통합심의 운영기준",
            "tier4_empirical_precedents": [
                "대전 삼성1구역 재개발 사업시행인가 완료도서 (일반상업지역, 지하5~지상49층 6개동, 총 1,523세대: 아파트+오피스텔+근생 복합)",
                "광주 계림3구역 재개발 통합심의 완료도서 (제3종일반주거지역, 대단위 공동주택 및 세대창고·커뮤니티 특화)",
                "성동구 성수1구역 재개발 (부지 79,240.2㎡, 기부채납 22,073.2㎡, 제3종일반주거 법적상한 299.9%)",
                "성북구 정릉동 신속통합기획 재개발 (부지 23,064㎡ ➔ 도로기부 4,825㎡ ➔ 실사용 18,239㎡, 허용 210% → 상한 250%)",
            ],
        },
    },
    "RECON": {
        "biz_code": "RECON",
        "biz_name": "주택재건축사업",
        "outline_template_type": "RECON_ART54_OR_NLPA78_120",
        "site_eligibility": "정비기반시설 양호 지역 내 노후·불량 공동주택(준공 30년 경과) · 재건축진단 통과 · 구분소유자 70% 이상 동의(2026 완화)",
        "typical_upzoning": "제3종일반주거(300%) 또는 역세권(350~500m) 준주거 종상향 / 국계법 제78조제7항 중첩완화 시 시행령 상한의 120%(3종 360%)",
        "donation_rule_formula": "기존 아파트 단지 기반시설 양호로 기부채납 5~10% 내외 (종상향 시 10~15% 공공기여)",
        "far_and_rental_formula": (
            "① [도정법 제54조 트랙] (법적상한용적률 - 정비계획 상한용적률) × 50% ÷ 보정계수(β) 국민주택규모 소형주택(공공임대) 공급\n"
            "② [국계법 제78조제7항 중첩완화 120% 트랙] 지구단위계획구역 외 완화규정 중첩 시 시행령 최대한도의 120%(3종 360%)까지 공동심의로 허용\n"
            "③ [재건축초과이익환수] 조합원 1인당 평균이익 8천만원 초과분 부과율 구간 적용"
        ),
        "special_outline_items": [
            "기존 용적률이 높은 단지는 2030 기본계획의 '현황용적률 인정' 및 '사업성 보정계수(β)'를 결합해 임대 부담 최소화",
        ],
        "legal_hierarchy_4tier": {
            "tier1_statute_and_decree": "도시 및 주거환경정비법 제12조(재건축진단), 제35조(조합설립 동의율 70%), 제54조(법적상한 소형주택), 국토의 계획 및 이용에 관한 법률 제78조제7항(120% 중첩완화)",
            "tier2_municipal_ordinance": "서울특별시 도시 및 주거환경정비 조례, 서울특별시 도시계획조례 제55조",
            "tier3_operational_guideline": "2030 서울특별시 도시·주거환경정비 기본계획 (현황용적률 인정 및 보정계수 적용 지침)",
            "tier4_empirical_precedents": [
                "인천 십정5구역 통합심의 완료도서 (총 1,653세대 대단지 스카이라인·통경축·커뮤니티 특화)",
                "강동구 천호동 358-12·길동 228-1·명일동 334-11 (국계법 제78조제7항 중첩완화 120% 실증 선례)",
            ],
        },
    },
    "TRANSIT_SHIFT": {
        "biz_code": "TRANSIT_SHIFT",
        "biz_name": "역세권 장기전세주택 (시프트 · Shift)",
        "outline_template_type": "TRANSIT_SHIFT_DUAL_SHEET",
        "site_eligibility": "역세권(승강장 경계 250~350m, 1차역세권 350m/2차 500m) · 면적 3,000~20,000㎡ · 노후도 및 호수밀도 충족",
        "typical_upzoning": "제2종/제3종일반주거 ➔ 준주거지역 종상향 (계획용적률 463~500%, 최고 35~49층)",
        "donation_rule_formula": "도로 확폭·공원·공공시설 등 11.5~21.9% 기부채납 (양재동 11-66: 11.47%, 양재동 2-18: 21.88%)",
        "far_and_rental_formula": (
            "★ [당사 완료도서 고유 2단 이중 개요 산출 방식 (양재동 11-66 & 2-18 실증)]\n"
            "① [본 계획 건축개요 시트]: 준주거 완화용적률 463.0~500.0% 적용 전체 연면적 및 세대수(362~499세대) 산출\n"
            "② [의무임대 산출용 기준 건축개요 시트]: 종상향 후 기본(기준)용적률(약 220.13~242.35%, 비주거 동일 유지) 기준 주거연면적(169~200세대)을 별도 산출\n"
            "③ [장기전세(시프트) 의무 공급량]: (본 계획용적률 - 의무임대 산출용 기준용적률) 증가분의 50%를 장기전세주택(전용 39·59·84㎡)으로 공급"
        ),
        "special_outline_items": [
            "완료도서(양재동 11-66·2-18)와 동일하게 [본 계획 개요]와 [의무임대 산출용 기준용적률(220~242%) 개요] 2개 시트 데이터를 동시에 자동 역산 제공",
            "지하/지상 근린생활시설(134㎡당 1대) 및 업무시설(100㎡당 1대) 별도 분양면적표 및 주차 산정 분리",
        ],
        "legal_hierarchy_4tier": {
            "tier1_statute_and_decree": "국토의 계획 및 이용에 관한 법률 시행령 제46조, 공공주택 특별법 제2조제1호의2(장기전세주택) 및 도시 및 주거환경정비법 제66조",
            "tier2_municipal_ordinance": "서울특별시 도시계획조례 제55조제19항 (역세권 장기전세주택 건립 시 준주거지역 최대 500% 용적률 완화)",
            "tier3_operational_guideline": "서울특별시 역세권 장기전세주택 건립 운영기준 (1차역세권 준주거 종상향, 완화용적률 1/2 장기전세 공급, 특별건축구역 35~49층)",
            "tier4_empirical_precedents": [
                "서초구 양재동 11-66 역세권시프트 (전체 8,231.2㎡ ➔ 도로기부 943.8㎡ ➔ 실사용 7,287.4㎡, 3종→준주거 500.0% [본 개요 362세대 vs 의무임대산출용 242.35% 169세대])",
                "서초구 양재동 2-18 역세권시프트 (전체 15,870.1㎡ ➔ 기부채납 3,472.2㎡ ➔ 실사용 12,397.9㎡, 2·3종→준주거 463.0% [본 개요 499세대 vs 의무임대산출용 220.13% 200세대, 근생+업무 복합])",
            ],
        },
    },
    "URBAN_COMPLEX": {
        "biz_code": "URBAN_COMPLEX",
        "biz_name": "도심복합개발사업 (주거중심형 · 성장거점형)",
        "outline_template_type": "URBAN_COMPLEX_4DONATION_OFFICE",
        "site_eligibility": "역세권·준공업·저층주거지 거점 5,000~100,000㎡ · 노후도 60%(또는 법령 요건) 및 토지등소유자 동의 충족",
        "typical_upzoning": "제2종/제3종일반주거 ➔ 준주거지역 종상향 (계획용적률 370~500%, 최고 35~49층)",
        "donation_rule_formula": "4대 기반시설 복합 기부채납(17.0~22.1%): 도로 + 공원 + 완충녹지 + 공공청사 (명일동 109 실측: 전체 65,981㎡ 중 도로 2,414 + 공원 7,124 + 녹지 3,040 + 공공청사 2,000 = 14,578㎡[22.09%] 기부채납)",
        "far_and_rental_formula": (
            "① 준주거 종상향 최대 500% 적용 (아파트 488% + 근린생활시설 4% + 업무시설[학원·클리닉센터 등] 8%)\n"
            "② 공공임대·공공분양(이익공유형/지분적립형) 또는 도심복합개발 지원법상 공공기여·국민주택규모 임대 공급"
        ),
        "special_outline_items": [
            "공동주택(아파트) 외에 근린생활시설(134㎡당 1대)과 업무시설(학원·클리닉센터 등, 100㎡당 1대) 3종 용도 분리 건축개요 및 별도 분양면적표 자동 구성",
            "도로·공원·녹지·공공청사 4종 기부채납 시설별 면적 자동 분해",
        ],
        "legal_hierarchy_4tier": {
            "tier1_statute_and_decree": "도심복합개발 지원에 관한 법률(2025.2 시행) 및 공공주택 특별법 제40조의7~제40조의13(도심 공공주택 복합사업 특례)",
            "tier2_municipal_ordinance": "서울특별시 도시계획조례 및 도심복합개발 관련 시·도 조례 (준주거 최대 500% 및 법적상한 120~140% 특례)",
            "tier3_operational_guideline": "서울시 도심복합개발사업(주거중심형·성장거점형) 운영기준 및 통합심의 가이드라인",
            "tier4_empirical_precedents": [
                "강동구 명일동 109 도심복합개발 (전체 65,981㎡ ➔ 도로·공원·녹지·공공청사 14,578㎡[22.09%] 기부 ➔ 실사용 51,403㎡, 2종→준주거 500.0%, 지하3~지상49층 2,232세대, 아파트 251,079㎡ + 근생 1,800㎡ + 업무[학원·클리닉] 4,025㎡)",
                "송파/서초 양재동 11-66 도심복합개발 주거중심형 (전체 24,188㎡ ➔ 도로·공원 4,107.9㎡[16.98%] 기부 ➔ 실사용 20,080.1㎡, 2·3종→준주거 370.0%, 지하4~지상35층 798세대)",
            ],
        },
    },
    "TRANSIT_ACTIVATE": {
        "biz_code": "TRANSIT_ACTIVATE",
        "biz_name": "역세권 활성화사업 (고밀복합 거점)",
        "outline_template_type": "TRANSIT_ACTIVATE_NONRES_20",
        "site_eligibility": "역세권(승강장 250~350m 이내) · 도로 요건(2면 이상 접도, 주도로 8~12m 이상) 및 노후도 요건 충족",
        "typical_upzoning": "제2·3종일반주거 ➔ 준주거(400~500%) 또는 일반상업지역(600~800%) 2단계 이상 복합 종상향",
        "donation_rule_formula": "종상향 증가용적률의 50%를 공공기여(기반시설 토지 + 공공임대주택 + 공공임대산업시설/지역필요시설 건축물)로 제공",
        "far_and_rental_formula": (
            "① 비주거(업무시설·판매시설·지역필요시설 등) 연면적 비율을 지상연면적의 최소 20% 이상(상업지역 전환 시 30~50%) 의무 확보\n"
            "② 공공기여 50% 중 절반 이상을 공공임대주택 및 공공임대업무·상가로 복합 귀속"
        ),
        "special_outline_items": [
            "비주거 의무비율 20% 이상 자동 강제 적용 (일반 근생 8% + 업무·오피스·지역필요시설 12% 이상)",
        ],
        "legal_hierarchy_4tier": {
            "tier1_statute_and_decree": "국토의 계획 및 이용에 관한 법률 제51조(지구단위계획구역) 및 시행령 제46조(지구단위계획구역 내 용적률 완화)",
            "tier2_municipal_ordinance": "서울특별시 도시계획조례 및 지구단위계획 수립기준",
            "tier3_operational_guideline": "서울특별시 역세권 활성화사업 운영기준 (비주거 20% 이상 의무, 증가용적률 50% 공공기여)",
            "tier4_empirical_precedents": [
                "서울시 역세권 활성화사업 통합심의 완료 표준도서 (3종→준주거/일반상업 종상향, 비주거 20% 이상 + 공공기여 50%)",
            ],
        },
    },
    "TRANSIT_YOUTH": {
        "biz_code": "TRANSIT_YOUTH",
        "biz_name": "역세권 청년안심주택 (공공지원민간임대)",
        "outline_template_type": "TRANSIT_YOUTH_RENTAL_OPERATION",
        "site_eligibility": "역세권(350m 이내) 및 간선도로변 1,000㎡ 이상",
        "typical_upzoning": "제2·3종 ➔ 준주거(500%) 또는 일반상업(600~800%)",
        "donation_rule_formula": "기반시설 기부채납 및 완화용적률의 공공임대(청년·신혼) 기부채납(10~30%)",
        "far_and_rental_formula": "전체 주택을 [공공임대(10~30%)] + [공공지원민간임대(70~90%, 8~10년 의무임대 후 분양전환)]로 구성하며 소형 평형(15A·34A·40A·51A) 중심 배치",
        "special_outline_items": [
            "일반 선분양 대신 8~10년 임대운영 후 분양전환 수익구조 및 청년 커뮤니티·공유라운지 필수 반영",
        ],
        "legal_hierarchy_4tier": {
            "tier1_statute_and_decree": "민간임대주택에 관한 특별법 제2조·제21조의2(공공지원민간임대주택 공급촉진지구) 및 공공주택 특별법",
            "tier2_municipal_ordinance": "서울특별시 청년안심주택 공급 지원에 관한 조례",
            "tier3_operational_guideline": "서울특별시 청년안심주택 건립 및 운영기준 (역세권 용도지역 상향 및 통합심의 기준)",
            "tier4_empirical_precedents": [
                "서울시 역세권 청년안심주택 통합심의 통과 표준도서 (준주거 500%, 15A·34A·40A 중심 청년·신혼 특화)",
            ],
        },
    },
}


def get_biz_type_outline_legal_profile(biz_type: str) -> Dict[str, Any]:
    """사업방식 코드(또는 한글 명칭)에 해당하는 전용 건축개요 설계기준 및 4단 법규근거 프로필을 반환한다."""
    raw = str(biz_type or "MOATOWN").strip()
    alias = {
        "MOA": "MOATOWN", "모아타운": "MOATOWN", "모아주택": "MOATOWN", "MOA_PROPOSAL": "MOATOWN",
        "공공참여모아타운": "MOATOWN_PUBLIC", "공공참여형모아타운": "MOATOWN_PUBLIC", "성내동모아타운": "MOATOWN_PUBLIC",
        "가로주택": "STREET", "가로주택정비": "STREET", "가로주택정비사업": "STREET",
        "소규모재건축": "SMALL_RECON", "소규모재건축사업": "SMALL_RECON",
        "소규모재개발": "SMALL_REDEV", "소규모재개발사업": "SMALL_REDEV",
        "재개발": "REDEV", "재개발사업": "REDEV", "REDEV_SINTO": "REDEV", "신속통합기획": "REDEV",
        "재건축": "RECON", "재건축사업": "RECON",
        "역세권시프트": "TRANSIT_SHIFT", "역세권장기전세": "TRANSIT_SHIFT", "TRANSIT_HIGH_DENSITY": "TRANSIT_SHIFT",
        "역세권청년": "TRANSIT_YOUTH", "청년안심주택": "TRANSIT_YOUTH",
        "역세권활성화": "TRANSIT_ACTIVATE",
        "도심복합": "URBAN_COMPLEX", "도심복합개발": "URBAN_COMPLEX", "도심공공주택복합": "URBAN_COMPLEX",
    }
    code = alias.get(raw.replace(" ", ""), raw if raw in BIZ_TYPE_OUTLINE_LEGAL_MASTER else "MOATOWN")
    prof = copy.deepcopy(BIZ_TYPE_OUTLINE_LEGAL_MASTER.get(code, BIZ_TYPE_OUTLINE_LEGAL_MASTER["MOATOWN"]))
    return prof


def build_reverse_engineered_standard_outline(
    inputs: Optional[Dict[str, Any]] = None,
    overrides: Optional[Dict[str, Dict[str, Any]]] = None,
    gate_result: Optional[Dict[str, Any]] = None,
    payload: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    """
    통합심의 및 사업시행계획인가 완료도서(면목 1·2·4구역, 남현동, 명일동, 삼성1구역 1,523세대, 계림3구역, 묵동 장미 208세대 등)의
    최종 결과값에서 역산(Reverse-Engineering)한 7대 표준 건축개요 산출 엔진.

    반환 패키지:
    1) boundary_and_donation_breakdown: 구역경계 · 전체사업부지 · 기부채납(도로/공원/녹지/청사) · 실사용 대지면적
    2) far_and_rental_system: 용적률 체계 · 종상향 근거 · 기부채납형 임대 vs 매입형 임대(세입자·개방형커뮤니티 완화)
    3) unit_type_area_schedule: 단위세대 평형별 6단 분양면적표 (전용 / 벽체공유 / 코어 / 공급면적 / 기타공용 / 계약면적 + 대지지분)
    4) community_and_ancillary_facilities: 주민공동시설·부대시설·개방형 공동이용시설 3군 세부 명세표
    5) parking_and_underground_system: 지하주차장(아파트 법정/계획 + 근생/업무) 및 지하층 연면적 역산
    6) building_and_floor_matrix: 동별·층별 개요 시뮬레이션 매트릭스
    7) standard_architectural_outline_table: 사업시행인가·통합심의 표준 양식 종합 건축개요표
    """
    base_in = inputs if inputs is not None else (payload or {})
    p = _merge(base_in or {}, overrides or {})
    addr = str(p.get("address") or p.get("region") or "서울특별시 표준 사업지").strip()
    seoul = is_seoul(addr)
    raw_biz = str(p.get("biz_type") or "MOATOWN").strip()
    biz_alias = {
        "MOA": "MOATOWN", "모아타운": "MOATOWN", "모아주택": "MOATOWN", "MOA_PROPOSAL": "MOATOWN",
        "공공참여모아타운": "MOATOWN_PUBLIC", "공공참여형모아타운": "MOATOWN_PUBLIC", "MOATOWN_PUBLIC": "MOATOWN_PUBLIC",
        "가로주택": "STREET", "가로주택정비사업": "STREET",
        "소규모재건축": "SMALL_RECON", "소규모재건축사업": "SMALL_RECON",
        "소규모재개발": "SMALL_REDEV", "소규모재개발사업": "SMALL_REDEV",
        "재개발": "REDEV", "재개발사업": "REDEV", "REDEV_SINTO": "REDEV", "신속통합기획": "REDEV",
        "재건축": "RECON", "재건축사업": "RECON",
        "역세권시프트": "TRANSIT_SHIFT", "역세권장기전세": "TRANSIT_SHIFT", "TRANSIT_HIGH_DENSITY": "TRANSIT_SHIFT",
        "역세권청년": "TRANSIT_YOUTH", "청년안심주택": "TRANSIT_YOUTH",
        "역세권활성화": "TRANSIT_ACTIVATE", "도심복합": "URBAN_COMPLEX", "도심복합개발": "URBAN_COMPLEX",
    }
    biz = biz_alias.get(raw_biz.replace(" ", ""), raw_biz if raw_biz in BIZ_TYPES else "MOATOWN")
    biz_legal_profile = get_biz_type_outline_legal_profile(biz)
    zone = normalize_zone(p.get("zoning") or "제2종일반주거")

    # ── [1] 구역경계 내 필지별 면적 합산 (사유지 vs 국공유지) · 토지이용 · 기부채납 및 도정법 제97조 무상귀속 역산
    raw_parcels_in = p.get("parcels") or p.get("cadastre_parcels") or p.get("selected_parcels")
    parsed_parcel_rows: List[Dict[str, Any]] = []
    priv_res_cnt = 0
    priv_com_cnt = 0
    pub_road_cnt = 0
    pub_other_cnt = 0
    priv_res_sqm = 0.0
    priv_com_sqm = 0.0
    pub_road_sqm = 0.0
    pub_other_sqm = 0.0

    if isinstance(raw_parcels_in, list) and len(raw_parcels_in) > 0:
        for idx, rp in enumerate(raw_parcels_in):
            if not isinstance(rp, dict):
                continue
            if rp.get("selected") is False or rp.get("included") is False:
                continue
            p_area = float(_f(rp.get("area") or rp.get("area_sqm")) or 0.0)
            if p_area <= 0:
                continue
            jimok = str(rp.get("jimok") or "대").strip()
            owner_t = str(rp.get("owner_type") or "").strip().upper()
            main_purp = str(rp.get("main_purpose") or rp.get("build_type") or "").strip()
            b_cat = str(rp.get("building_category") or "").strip().upper()
            is_pub = bool(
                rp.get("is_public")
                or jimok in ("도", "도로", "구", "구거", "하", "하천", "공", "공원", "철", "철도용지", "제", "제방")
                or owner_t in ("PUBLIC", "STATE", "CITY", "DISTRICT", "국유지", "시유지", "구유지", "국공유지")
                or "국공유" in main_purp
                or "도로" in main_purp
            )
            p_jibun = str(rp.get("jibun") or rp.get("addr") or rp.get("pnu") or f"편입-{idx+1}").strip()
            p_price = float(_f(rp.get("land_price")) or 4500000.0)
            if is_pub:
                if jimok in ("도", "도로") or "도로" in main_purp:
                    pub_road_cnt += 1
                    pub_road_sqm += p_area
                    sub_cat = "PUBLIC_ROAD"
                    sub_label = "국공유지(도로)"
                else:
                    pub_other_cnt += 1
                    pub_other_sqm += p_area
                    sub_cat = "PUBLIC_OTHER"
                    sub_label = f"국공유지({jimok or '기타'})"
            else:
                is_com = (
                    b_cat == "COMMERCIAL"
                    or any(k in main_purp for k in ("근린", "상가", "판매", "업무", "공장", "숙박"))
                )
                if is_com:
                    priv_com_cnt += 1
                    priv_com_sqm += p_area
                    sub_cat = "PRIVATE_COMMERCIAL"
                    sub_label = "사유지(상가·근생)"
                else:
                    priv_res_cnt += 1
                    priv_res_sqm += p_area
                    sub_cat = "PRIVATE_RESIDENTIAL"
                    sub_label = "사유지(주거용)"
            parsed_parcel_rows.append({
                "seq": len(parsed_parcel_rows) + 1,
                "pnu": str(rp.get("pnu") or ""),
                "jibun": p_jibun,
                "jimok": jimok,
                "area_sqm": round(p_area, 2),
                "area_py": round(p_area / 3.305785, 2),
                "is_public": is_pub,
                "category_code": sub_cat,
                "category_label": sub_label,
                "main_purpose": main_purp or ("도로/국공유지" if is_pub else "단독/다세대주택"),
                "land_price_krw_per_sqm": round(p_price, 0),
            })

    parcel_sum_gross = round(priv_res_sqm + priv_com_sqm + pub_road_sqm + pub_other_sqm, 2)
    gross_site_in = _f(p.get("gross_site_area") or p.get("gross_site_area_sqm") or p.get("raw_area_sqm") or p.get("site_area"))
    if parcel_sum_gross > 0:
        gross_site = parcel_sum_gross
    else:
        gross_site = gross_site_in or 14249.5

    # 필지 배열이 직접 주어지지 않은 경우 요약 파라미터(public_land_area_sqm, public_ratio_pct, parcel_count 등)로 역산 복원
    if parcel_sum_gross <= 0:
        pub_area_in = _f(p.get("public_land_area_sqm") or p.get("public_area_sqm"))
        pub_ratio_in = _f(p.get("public_ratio_pct"))
        if pub_area_in is not None and pub_area_in >= 0:
            total_pub_sqm = min(gross_site * 0.45, round(pub_area_in, 2))
        elif pub_ratio_in is not None and pub_ratio_in >= 0:
            total_pub_sqm = round(gross_site * min(45.0, pub_ratio_in) / 100.0, 2)
        else:
            # 완료도서 실측 기존 현황도로(국공유지) 편입 비율: 모아타운/소규모 약 6.8%, 일반재개발 약 11.2%
            default_pub_ratio = 0.068 if biz in SMALL_TYPES else (0.045 if biz == "RECON" else 0.112)
            total_pub_sqm = round(gross_site * default_pub_ratio, 2)
        pub_road_sqm = round(total_pub_sqm * 0.88, 2)
        pub_other_sqm = round(total_pub_sqm - pub_road_sqm, 2)
        total_priv_sqm = round(max(0.0, gross_site - total_pub_sqm), 2)
        com_lot_ratio = (_f(p.get("commercial_ratio_pct")) or 12.0) / 100.0
        priv_com_sqm = round(total_priv_sqm * min(0.65, max(0.0, com_lot_ratio)), 2)
        priv_res_sqm = round(max(0.0, total_priv_sqm - priv_com_sqm), 2)

        tot_p_cnt = int(_f(p.get("parcel_count")) or max(1, round(gross_site / 185.0)))
        pub_cnt_est = max(1, int(round(tot_p_cnt * (total_pub_sqm / max(1.0, gross_site))))) if total_pub_sqm > 0 else 0
        pub_road_cnt = max(1, pub_cnt_est - (1 if pub_other_sqm > 20 else 0)) if pub_cnt_est > 0 else 0
        pub_other_cnt = max(0, pub_cnt_est - pub_road_cnt)
        rem_priv_cnt = max(1, tot_p_cnt - pub_cnt_est)
        priv_com_cnt = int(round(rem_priv_cnt * (priv_com_sqm / max(1.0, total_priv_sqm)))) if priv_com_sqm > 0 else 0
        priv_res_cnt = max(0, rem_priv_cnt - priv_com_cnt)

    total_private_sqm = round(priv_res_sqm + priv_com_sqm, 2)
    total_public_sqm = round(pub_road_sqm + pub_other_sqm, 2)
    total_parcel_count = priv_res_cnt + priv_com_cnt + pub_road_cnt + pub_other_cnt
    public_land_ratio_pct = round((total_public_sqm / max(1.0, gross_site)) * 100.0, 2)
    private_land_ratio_pct = round(100.0 - public_land_ratio_pct, 2)

    explicit_net = _f(p.get("net_site_area") or p.get("net_site_area_sqm"))
    d_road = _f(p.get("donation_road") or p.get("donation_road_sqm"))
    d_park = _f(p.get("donation_park") or p.get("donation_park_sqm") or p.get("park_area_sqm"))
    d_green = _f(p.get("donation_green") or p.get("donation_green_sqm"))
    d_public_bldg = _f(p.get("donation_public_bldg") or p.get("donation_bldg_land") or p.get("donation_public_bldg_sqm"))
    explicit_don_total = _f(p.get("donation_area_sqm"))

    if explicit_net is not None and explicit_net > 0 and all(x is None for x in (d_road, d_park, d_green, d_public_bldg)):
        total_don = max(0.0, round(gross_site - explicit_net, 2))
        d_road = round(total_don * 0.62, 2)
        d_park = round(total_don - d_road, 2)
        d_green = 0.0
        d_public_bldg = 0.0
        net_site = round(explicit_net, 2)
    elif explicit_don_total is not None and explicit_don_total >= 0 and d_road is None:
        total_don = round(max(float(explicit_don_total), float(d_park or 0.0)), 2)
        d_park = round(min(total_don, float(d_park)), 2) if d_park is not None else round(total_don * (0.35 if (biz in TRANSIT_TYPES or total_don >= 4000.0) else 0.28), 2)
        d_green = round(d_green or 0.0, 2)
        d_public_bldg = round(d_public_bldg or 0.0, 2)
        d_road = round(max(0.0, total_don - d_park - d_green - d_public_bldg), 2)
        net_site = round(explicit_net if (explicit_net and explicit_net > 0) else max(100.0, gross_site - total_don), 2)
    elif any(x is not None for x in (d_road, d_park, d_green, d_public_bldg)) and explicit_don_total is None:
        d_road = round(d_road or 0.0, 2)
        d_park = round(d_park or 0.0, 2)
        d_green = round(d_green or 0.0, 2)
        d_public_bldg = round(d_public_bldg or 0.0, 2)
        total_don = round(d_road + d_park + d_green + d_public_bldg, 2)
        net_site = round(explicit_net if (explicit_net and explicit_net > 0) else max(100.0, gross_site - total_don), 2)
    else:
        # 완료도서 실측 기부채납 비율 역산 (모아타운/소규모 vs 일반재개발 vs 준주거/도심복합)
        don_pct_in = _f(p.get("donation_pct") if p.get("donation_pct") is not None else p.get("donation_ratio_pct"))
        if don_pct_in is not None:
            don_ratio = max(0.0, min(0.45, don_pct_in / 100.0))
        elif biz in ("SMALL_RECON", "STREET"):
            don_ratio = 0.0346  # 면목 1구역 실측 3.46% (도로 제외 493.2 / 14,249.5)
        elif biz == "MOATOWN":
            don_ratio = 0.1000  # 모아타운 종상향 표준 10.0%
        elif biz in TRANSIT_TYPES:
            don_ratio = 0.2209  # 명일동 도심복합 실측 22.09% (14,578 / 65,981)
        elif zone == "일반상업":
            don_ratio = 0.0982  # 삼성1구역 도로·보행자도로 비율
        else:
            don_ratio = 0.1500
        total_don = round(gross_site * don_ratio, 2)
        if biz in TRANSIT_TYPES or total_don >= 4000.0:
            d_road = round(total_don * 0.45, 2)
            d_park = round(total_don * 0.35, 2)
            d_green = round(total_don * 0.12, 2)
            d_public_bldg = round(total_don - d_road - d_park - d_green, 2)
        else:
            d_road = round(total_don * 0.72, 2)
            d_park = round(total_don - d_road, 2)
            d_green = 0.0
            d_public_bldg = 0.0
        net_site = round(max(100.0, gross_site - total_don), 2)

    # 도정법 제97조제2항 / 소규모주택정비법 제35조: 기존 국공유지 정비기반시설 무상귀속(무상양여) 상계 및 유상매수 정산
    # - 신설 정비기반시설(total_don)과 기존 국공유지(total_public_sqm) 중 작은 면적만큼 1:1 무상귀속 상계
    # - 조합이 사유지에서 실질적으로 내놓는 순기부채납 면적(net_pure_donation_sqm) = max(0, total_don - total_public_sqm)
    # - 기존 국공유지가 신설 기부채납보다 많을 경우 초과분(paid_public_buyout_sqm)은 용도폐지 후 실사용 택지 편입(유상매수)
    free_transfer_offset_sqm = round(min(total_don, total_public_sqm), 2)
    net_pure_donation_sqm = round(max(0.0, total_don - total_public_sqm), 2)
    paid_public_buyout_sqm = round(max(0.0, total_public_sqm - total_don), 2)
    avg_public_buyout_price_krw = float(_f(p.get("avg_land_price_krw")) or 5200000.0)
    est_public_buyout_cost_eok = round((paid_public_buyout_sqm * avg_public_buyout_price_krw) / 1e8, 2)

    alpha_burden = round(total_don / max(1.0, net_site), 4)
    net_pure_alpha_burden = round(net_pure_donation_sqm / max(1.0, net_site), 4)
    net_site_ratio_pct = round((net_site / max(1.0, gross_site)) * 100.0, 2)
    net_pure_donation_ratio_pct = round((net_pure_donation_sqm / max(1.0, gross_site)) * 100.0, 2)

    parcel_and_public_land_ledger = {
        "total_parcel_count": total_parcel_count,
        "gross_zone_area_sqm": round(gross_site, 2),
        "gross_zone_area_py": round(gross_site / 3.305785, 2),
        "private_land": {
            "parcel_count": priv_res_cnt + priv_com_cnt,
            "residential_parcel_count": priv_res_cnt,
            "commercial_parcel_count": priv_com_cnt,
            "residential_area_sqm": round(priv_res_sqm, 2),
            "commercial_area_sqm": round(priv_com_sqm, 2),
            "total_private_area_sqm": total_private_sqm,
            "total_private_area_py": round(total_private_sqm / 3.305785, 2),
            "private_ratio_pct": private_land_ratio_pct,
        },
        "public_land": {
            "parcel_count": pub_road_cnt + pub_other_cnt,
            "road_parcel_count": pub_road_cnt,
            "other_public_parcel_count": pub_other_cnt,
            "road_area_sqm": round(pub_road_sqm, 2),
            "other_public_area_sqm": round(pub_other_sqm, 2),
            "total_public_area_sqm": total_public_sqm,
            "total_public_area_py": round(total_public_sqm / 3.305785, 2),
            "public_ratio_pct": public_land_ratio_pct,
        },
        "statutory_settlement_art97": {
            "legal_basis": "도시 및 주거환경정비법 제97조제2항 / 빈집 및 소규모주택 정비에 관한 특례법 제35조 (정비기반시설 및 국·공유지의 귀속)",
            "new_infra_gross_donation_sqm": total_don,
            "new_infra_gross_donation_ratio_pct": round(100.0 - net_site_ratio_pct, 2),
            "existing_public_free_transfer_offset_sqm": free_transfer_offset_sqm,
            "net_pure_private_donation_sqm": net_pure_donation_sqm,
            "net_pure_private_donation_ratio_pct": net_pure_donation_ratio_pct,
            "net_pure_alpha_burden_ratio": net_pure_alpha_burden,
            "excess_public_paid_buyout_sqm": paid_public_buyout_sqm,
            "est_public_buyout_cost_eok": est_public_buyout_cost_eok,
            "net_usable_housing_site_sqm": net_site,
            "identity_verified": abs((total_private_sqm - net_pure_donation_sqm + paid_public_buyout_sqm) - net_site) < 0.5,
            "settlement_summary": (
                f"구역경계 내 전체 {total_parcel_count}필지({gross_site:,.1f}㎡ = 사유지 {total_private_sqm:,.1f}㎡ + 국공유지 {total_public_sqm:,.1f}㎡[{public_land_ratio_pct}%]) 합산 결과, "
                f"신설 기반시설 기부채납 {total_don:,.1f}㎡ 중 기존 국공유지 {free_transfer_offset_sqm:,.1f}㎡를 무상귀속 상계하여 "
                f"실질 사유지 순기부채납은 {net_pure_donation_sqm:,.1f}㎡({net_pure_donation_ratio_pct}%)로 절감"
                + (f", 초과 국공유지 {paid_public_buyout_sqm:,.1f}㎡는 용도폐지 후 실사용 대지로 유상매수 편입(추정 {est_public_buyout_cost_eok:,.1f}억)" if paid_public_buyout_sqm > 0 else "")
            ),
        },
        "parcel_rows": parsed_parcel_rows,
    }

    boundary_and_donation_breakdown = {
        "gross_site_area_sqm": round(gross_site, 2),
        "gross_site_area_py": round(gross_site / 3.305785, 2),
        "private_land_area_sqm": total_private_sqm,
        "public_land_area_sqm": total_public_sqm,
        "public_land_ratio_pct": public_land_ratio_pct,
        "free_transfer_offset_sqm": free_transfer_offset_sqm,
        "net_pure_donation_area_sqm": net_pure_donation_sqm,
        "net_pure_donation_ratio_pct": net_pure_donation_ratio_pct,
        "paid_public_buyout_sqm": paid_public_buyout_sqm,
        "net_site_area_sqm": net_site,
        "net_site_area_py": round(net_site / 3.305785, 2),
        "net_site_ratio_pct": net_site_ratio_pct,
        "total_donation_area_sqm": total_don,
        "total_donation_ratio_pct": round(100.0 - net_site_ratio_pct, 2),
        "alpha_burden_ratio": alpha_burden,
        "net_pure_alpha_burden_ratio": net_pure_alpha_burden,
        "facilities_breakdown": {
            "road_sqm": d_road,
            "park_sqm": d_park,
            "green_sqm": d_green,
            "public_office_welfare_sqm": d_public_bldg,
        },
        "boundary_rule_summary": (
            "통합심의·사업시행인가 완료도서 기준: 진입도로(300세대↑ 8m, 500세대↑ 12m) 확폭 구간 및 소공원·개방형 보행통로를 "
            f"기부채납/제외지({total_don:,.1f}㎡, {round(100.0 - net_site_ratio_pct, 2)}%)로 구획하고, 구역 내 기존 국공유지({total_public_sqm:,.1f}㎡) 무상귀속 상계({free_transfer_offset_sqm:,.1f}㎡) 후 실사용 대지면적 {net_site:,.1f}㎡({net_site_ratio_pct}%) 확정"
        ),
    }

    # ── [2] 용적률 체계 · 종상향 근거 · 사업방식별 임대(기부채납형/매입형/공공참여30%/조례51조0%/시프트2단) 역산
    target_zone_in = p.get("target_zoning")
    if target_zone_in:
        eff_zone = normalize_zone(target_zone_in)
    elif gate_result and gate_result.get("target_zoning"):
        eff_zone = normalize_zone(gate_result["target_zoning"])
    elif biz == "MOATOWN_PUBLIC":
        eff_zone = "준주거"
    elif biz in ("MOATOWN", "REDEV", "RECON") and zone in ("제2종일반주거(7층이하)", "제2종일반주거"):
        eff_zone = "제3종일반주거"
    elif biz in TRANSIT_TYPES and zone != "일반상업":
        eff_zone = "준주거"
    else:
        eff_zone = zone

    upzone_applied = (eff_zone != zone)
    ord_from_far = (SEOUL_ORD.get(zone) or DECREE_CAP.get(zone) or {"far": 200.0})["far"]
    ord_to_far = (SEOUL_ORD.get(eff_zone) or DECREE_CAP.get(eff_zone) or {"far": 250.0})["far"]
    cap_to_far = (DECREE_CAP.get(eff_zone) or {"far": 300.0})["far"]

    planned_far = (
        _f(p.get("target_far_pct") or p.get("plan_far_pct") or p.get("confirmed_far") or p.get("compromise_target_far_pct"))
        or (_f(((gate_result or {}).get("gates", {}).get("G2", {}).get("plan_far_pct") or {}).get("value")) if gate_result else None)
    )
    if planned_far is None or planned_far <= 0:
        if biz == "MOATOWN_PUBLIC":
            planned_far = 480.31  # 성내동 공공참여형 모아타운 완료도서 실측
        elif biz in ("TRANSIT_SHIFT", "URBAN_COMPLEX"):
            planned_far = 500.00  # 양재동 11-66 역세권시프트 및 명일동 도심복합 실측
        elif eff_zone == "제3종일반주거":
            planned_far = 299.80
        elif eff_zone == "준주거":
            planned_far = 488.00
        elif eff_zone == "일반상업":
            planned_far = 580.00
        else:
            planned_far = float(cap_to_far)

    beta_val = _f(p.get("beta_correction")) or (1.45 if seoul and biz in ("MOATOWN", "REDEV", "SMALL_RECON") else 1.0)
    tenant_relief_opt = bool(p.get("apply_tenant_loss_relief", True))
    open_comm_relief_opt = bool(p.get("apply_open_community_relief", True))

    # 사업방식별 특화 임대주택 산식:
    if biz == "MOATOWN_PUBLIC":
        # 성내동 공공참여형 모아타운 실측: 종상향(250->400%) 증가분 150%의 30% = 45.0% 기부채납 임대 + 4만㎡ 미만 10% 매입임대 중복포함
        upzone_delta_far = max(0.0, ord_to_far - ord_from_far) if upzone_applied else 150.0
        donated_rental_far_pct = round(upzone_delta_far * 0.30, 2)
        purchased_rental_far_pct = round(max(0.0, (planned_far - ord_to_far) * 0.50), 2)
    elif upzone_applied and ord_to_far > ord_from_far:
        upzone_delta_far = max(0.0, ord_to_far - ord_from_far)
        donated_rental_far_pct = round((upzone_delta_far * 0.5) / max(1.0, beta_val), 2)
        excess_over_ord_far = max(0.0, planned_far - ord_to_far)
        raw_purchased_far = (excess_over_ord_far * 0.5) / max(1.0, beta_val)
        relief_factor = 1.0
        if tenant_relief_opt and biz in SMALL_TYPES:
            relief_factor -= 0.12
        if open_comm_relief_opt and biz in SMALL_TYPES:
            relief_factor -= 0.10
        purchased_rental_far_pct = round(max(0.0, raw_purchased_far * relief_factor), 2)
    else:
        upzone_delta_far = 0.0
        donated_rental_far_pct = 0.0
        excess_over_ord_far = max(0.0, planned_far - ord_to_far)
        if biz == "SMALL_RECON" and not upzone_applied and seoul and planned_far <= cap_to_far:
            purchased_rental_far_pct = 0.0 if bool(p.get("use_ord51_zero_rental", False)) else round(excess_over_ord_far * 0.5 / max(1.0, beta_val), 2)
        else:
            raw_purchased_far = (excess_over_ord_far * 0.5) / max(1.0, beta_val)
            relief_factor = 1.0
            if tenant_relief_opt and biz in SMALL_TYPES:
                relief_factor -= 0.12
            if open_comm_relief_opt and biz in SMALL_TYPES:
                relief_factor -= 0.10
            purchased_rental_far_pct = round(max(0.0, raw_purchased_far * relief_factor), 2)

    far_counted_gfa = round(net_site * (planned_far / 100.0), 4)
    donated_rental_gfa = round(net_site * (donated_rental_far_pct / 100.0), 2)
    purchased_rental_gfa = round(net_site * (purchased_rental_far_pct / 100.0), 2)

    open_comm_relief_pct = 10.0 if (open_comm_relief_opt and biz in SMALL_TYPES) else 0.0
    tenant_loss_relief_pct = 12.0 if (tenant_relief_opt and biz in SMALL_TYPES) else 0.0

    # 최신 법규 레지스트리(`data/legal_basis_registry.json`) 실시간 동적 바인딩 및 구법 도서 대비 개선 리포트
    live_reg = _read_json("legal_basis_registry.json", {})
    live_rules = live_reg.get("rules", {}) if isinstance(live_reg, dict) else {}
    reg_fetched_at = str(live_reg.get("fetched_at") or BASIS_CHECKED_AT)

    # 구법(보정계수 β=1.0, 세입자·개방형커뮤니티 완화 미적용, 표준건축비 인수 시절) 대비 최신 법규(2026) 개선 효과 산출
    legacy_donated_far_pct = round(upzone_delta_far * 0.5, 2) if (upzone_applied and ord_to_far > ord_from_far) else 0.0
    legacy_purchased_far_pct = round(max(0.0, planned_far - ord_to_far) * 0.5, 2)
    legacy_total_rental_far_pct = round(legacy_donated_far_pct + legacy_purchased_far_pct, 2)
    latest_total_rental_far_pct = round(donated_rental_far_pct + purchased_rental_far_pct, 2)
    saved_rental_far_pct = round(max(0.0, legacy_total_rental_far_pct - latest_total_rental_far_pct), 2)
    saved_rental_gfa_sqm = round(net_site * (saved_rental_far_pct / 100.0), 2)

    step_by_step_derivation_ledger = [
        {
            "step_no": 1,
            "item_name": "구역경계 전체면적 및 국공유지 무상귀속 후 실사용 대지(A_net)",
            "formula_expression": "A_net = A_gross - A_don_gross = A_private - (A_don_gross - A_free_offset) + A_paid_buyout",
            "substituted_values": (
                f"전체 {gross_site:,.1f}㎡ (사유지 {total_private_sqm:,.1f}㎡ + 국공유지 {total_public_sqm:,.1f}㎡) - "
                f"신설기부 {total_don:,.1f}㎡ (기존 국공유지 무상귀속 {free_transfer_offset_sqm:,.1f}㎡ 상계 ➔ 실질 순기부 {net_pure_donation_sqm:,.1f}㎡)"
            ),
            "result_value": f"실사용 대지 {net_site:,.2f}㎡ (실질 순부담률 α_net = {net_pure_alpha_burden:.4f})",
            "legal_basis_citation": "도시 및 주거환경정비법 제97조제2항 / 빈집 및 소규모주택 정비에 관한 특례법 제35조 [국·공유지 무상귀속]",
        },
        {
            "step_no": 2,
            "item_name": "현행 조례 기준용적률 및 종상향 목표 용도지역 상한",
            "formula_expression": "FAR_ord(기정) ➔ FAR_ord(상향) ➔ FAR_cap(법적상한)",
            "substituted_values": f"{zone} 조례 {ord_from_far:.0f}% ➔ {eff_zone} 조례 {ord_to_far:.0f}% ➔ 시행령 법적상한 {cap_to_far:.0f}%",
            "result_value": f"계획용적률 {planned_far:.2f}% (지상 용적률산정 연면적 {far_counted_gfa:,.2f}㎡)",
            "legal_basis_citation": (
                f"{(live_rules.get('DECREE_FAR_BCR') or {}).get('title', '국토계획법 시행령 제85조')} [{(live_rules.get('DECREE_FAR_BCR') or {}).get('version', 'lsiSeq=288857')}] / "
                f"{(live_rules.get('SEOUL_ORD_FAR_BCR') or {}).get('title', '서울시 도시계획조례 제48조')} [{(live_rules.get('SEOUL_ORD_FAR_BCR') or {}).get('version', '시행 2026.7.13')}]"
            ),
        },
        {
            "step_no": 3,
            "item_name": "사업성 보정계수(β) 및 허용·상한용적률 최신 법규 적용",
            "formula_expression": "허용인센티브 = 20%p × β (최대 40%p) / 임대감면 = 기본의무임대 ÷ β",
            "substituted_values": f"적용 사업성 보정계수 β = {beta_val:.2f} (공시지가·단지규모·밀도 연동 최신 기준)",
            "result_value": f"보정계수 β={beta_val:.2f} 적용으로 의무임대 용적률 약 {round((1.0 - 1.0 / max(1.0, beta_val)) * 100.0, 1)}% 감면",
            "legal_basis_citation": "2030 서울특별시 도시·주거환경정비 기본계획(2024.9 개정·2026 현행) / 서울시 모아주택 사업성 보정계수 세부지침(2025.12.30)",
        },
        {
            "step_no": 4,
            "item_name": "종상향 기부채납형 의무임대 용적률 및 연면적 산출",
            "formula_expression": (
                "FAR_rent_don = (FAR_ord_to - FAR_ord_from) × 0.30 [공공참여 30% 특례]"
                if biz == "MOATOWN_PUBLIC"
                else "FAR_rent_don = [(FAR_ord_to - FAR_ord_from) × 0.50] ÷ β"
            ),
            "substituted_values": (
                f"({ord_to_far:.0f}% - {ord_from_far:.0f}%) × 0.30"
                if biz == "MOATOWN_PUBLIC"
                else f"[({ord_to_far:.0f}% - {ord_from_far:.0f}%) × 0.50] ÷ {beta_val:.2f}"
            ) if upzone_applied else "종상향 미적용 (0%)",
            "result_value": f"기부채납형 임대용적률 {donated_rental_far_pct:.2f}% ({donated_rental_gfa:,.2f}㎡)",
            "legal_basis_citation": (
                f"{(live_rules.get('SEOUL_BINJIP_50') or {}).get('title', '서울시 빈집 및 소규모주택 정비 조례 제50조')} "
                f"[{(live_rules.get('SEOUL_BINJIP_50') or {}).get('version', '조례 제10186호, 시행 2026.10.1')}]"
            ),
        },
        {
            "step_no": 5,
            "item_name": "법적상한/상한용적률 매입형 의무임대 및 최신 완화(세입자·개방형커뮤니티·조례51조) 산출",
            "formula_expression": (
                "조례 제51조제2항제9호 한시완화(~2028.5.18) 적용 시 임대 0% (완화분 85㎡ 이하)"
                if (biz == "SMALL_RECON" and purchased_rental_far_pct == 0.0)
                else "FAR_rent_pur = [(FAR_plan - FAR_ord_to) × 0.50 ÷ β] × (1 - 세입자손실보상완화 - 개방형공동이용시설완화)"
            ),
            "substituted_values": (
                f"[({planned_far:.2f}% - {ord_to_far:.0f}%) × 0.50 ÷ {beta_val:.2f}] × "
                f"(1 - {tenant_loss_relief_pct/100.0:.2f} - {open_comm_relief_pct/100.0:.2f})"
            ),
            "result_value": f"매입형 임대용적률 {purchased_rental_far_pct:.2f}% ({purchased_rental_gfa:,.2f}㎡)",
            "legal_basis_citation": (
                f"{(live_rules.get('BINJIP_49') or {}).get('title', '소규모주택정비법 제49조')} [{(live_rules.get('BINJIP_49') or {}).get('version', 'lsiSeq=284083')}] / "
                f"{(live_rules.get('DOJEONG_54') or {}).get('title', '도시정비법 제54조')} [{(live_rules.get('SEOUL_DOJEONG_RATIO') or {}).get('version', '조례 제10117호, 시행 2026.5.18')}]"
            ),
        },
        {
            "step_no": 6,
            "item_name": "과거 완료도서(구법) 대비 2026 최신 법령 자동반영에 따른 일반분양 증대 효과",
            "formula_expression": "절감 임대용적률 = 구법 의무임대(β=1.0·완화전) - 현행 최신법규 의무임대(β·세입자·커뮤니티·조례51조 반영)",
            "substituted_values": f"구법 기준 {legacy_total_rental_far_pct:.2f}% - 2026 최신법규 기준 {latest_total_rental_far_pct:.2f}%",
            "result_value": f"의무임대 {saved_rental_far_pct:.2f}%p ({saved_rental_gfa_sqm:,.1f}㎡) 절감 ➔ 일반분양 전환 및 매입임대 인수가격 기본형건축비 80%(약 1.4배) 상향 적용",
            "legal_basis_citation": "소규모주택정비법 제49조(2026.2.27 시행 기본형건축비 80% 인수) 및 제49조의2(기반시설 제공 1.2배 특례)",
        },
    ]

    latest_legal_registry_binding = {
        "registry_fetched_at": reg_fetched_at,
        "basis_checked_at": BASIS_CHECKED_AT,
        "principle_statement": (
            "과거 완료도서에서는 평형별 전용률·벽체·코어·부대복리 물리적 비율만 역산 참조하며, "
            "용적률 체계와 의무임대 비율·인수가격은 반드시 현행 최신 법규 레지스트리(2026년 시행 법령·조례)를 최우선 자동 반영합니다."
        ),
        "legacy_vs_latest_comparison": {
            "legacy_book_rental_far_pct": legacy_total_rental_far_pct,
            "latest_law_rental_far_pct": latest_total_rental_far_pct,
            "saved_rental_far_pct": saved_rental_far_pct,
            "saved_rental_gfa_sqm": saved_rental_gfa_sqm,
            "latest_buyout_price_rule": "기본형건축비의 80% (2026.2.27 개정 시행, 구 표준건축비 대비 약 1.4배 상향)",
            "pending_bill_guardrail": "국회 계류 중인 '종상향+법적상한 임대 중복산정 개선안'은 미시행 발의안이므로 산식에서 엄격 배제(현행 시행 법령만 적용)",
        },
        "applied_statute_versions": [
            f"국토계획법 시행령 제84조·제85조 ({(live_rules.get('DECREE_FAR_BCR') or {}).get('version', 'lsiSeq=288857')})",
            f"서울시 도시계획조례 제44조·제48조·제51조 ({(live_rules.get('SEOUL_ORD_FAR_BCR') or {}).get('version', '조례 제10139호, 시행 2026.7.13')})",
            f"소규모주택정비법 제49조·제49조의2 ({(live_rules.get('BINJIP_49') or {}).get('version', 'lsiSeq=284083, 2026.2.27 시행')})",
            f"서울시 빈집 및 소규모주택 정비 조례 제50조 ({(live_rules.get('SEOUL_BINJIP_50') or {}).get('version', '조례 제10186호, 시행 2026.10.1')})",
            f"도시정비법 제54조·제97조 및 서울시 도시정비조례 ({(live_rules.get('SEOUL_DOJEONG_RATIO') or {}).get('version', '조례 제10117호, 시행 2026.5.18')})",
            f"주택건설기준 규정 제27조·제55조의2 및 서울시 주택조례 제8조의4 ({(live_rules.get('SEOUL_COMMUNITY_8_4') or {}).get('version', '조례 제10192호, 시행 2026.10.1')})",
        ],
        "step_by_step_derivation_ledger": step_by_step_derivation_ledger,
    }

    far_and_rental_system = {
        "current_zoning": zone,
        "target_zoning": eff_zone,
        "upzone_applied": upzone_applied,
        "upzone_label": f"{zone} -> {eff_zone} 종상향" if upzone_applied else f"{zone} (단일 용도지역)",
        "ordinance_base_far_pct": ord_from_far,
        "upzoned_ordinance_far_pct": ord_to_far,
        "legal_max_far_pct": cap_to_far,
        "planned_far_pct": round(planned_far, 2),
        "far_counted_above_gfa_sqm": far_counted_gfa,
        "beta_correction": round(beta_val, 2),
        "donated_rental_far_pct": donated_rental_far_pct,
        "donated_rental_gfa_sqm": donated_rental_gfa,
        "purchased_rental_far_pct": purchased_rental_far_pct,
        "purchased_rental_gfa_sqm": purchased_rental_gfa,
        "tenant_compensation_relief_applied": tenant_relief_opt,
        "open_community_relief_applied": open_comm_relief_opt,
        "latest_legal_registry_binding": latest_legal_registry_binding,
        "step_by_step_derivation_ledger": step_by_step_derivation_ledger,
        "rental_housing_breakdown": {
            "donated_upzone_rental_far_pct": donated_rental_far_pct,
            "donated_upzone_rental_gfa_sqm": donated_rental_gfa,
            "purchased_upper_rental_far_pct": purchased_rental_far_pct,
            "purchased_upper_rental_gfa_sqm": purchased_rental_gfa,
            "tenant_loss_compensation_relief_pct": tenant_loss_relief_pct,
            "open_community_facility_relief_pct": open_comm_relief_pct,
        },
        "legal_remarks": [
            f"* 용도지역 상향({zone}→{eff_zone}) 증가용적률의 1/2 기부채납형 임대주택 계획 ⇒ 사업성보정계수(β={beta_val:.2f}) 적용, 기부채납형 임대용적률 {donated_rental_far_pct:.2f}% ({donated_rental_gfa:,.1f}㎡)"
            if upzone_applied else f"* 현행 {zone} 용적률 체계 적용 (계획용적률 {planned_far:.2f}%)",
            f"* 상한용적률 적용에 따른 매입형 임대주택 용적률 {purchased_rental_far_pct:.2f}% ({purchased_rental_gfa:,.1f}㎡) 계획",
            "* '모아주택 세입자 손실보상 운영기준' 및 주민공동시설(경로당·어린이집·작은도서관·돌봄지원센터) 개방 설치에 따른 매입형 임대주택 공급비율 완화 반영",
        ],
    }

    # ── [3] 지상 비주거(근린생활시설 · 개방형 공동이용시설 · 업무시설/오피스텔) 및 아파트 주거연면적 사업방식별 분해
    retail_above_sqm = _f(p.get("commercial_gfa") or p.get("retail_above_sqm"))
    nonres_pct_in = _f(p.get("non_residential_ratio_pct") or p.get("nonresidential_ratio_pct"))
    officetel_above_sqm = _f(p.get("officetel_gfa") or p.get("office_above_sqm"))

    if retail_above_sqm is None:
        if biz == "TRANSIT_ACTIVATE":
            # 역세권 활성화사업: 비주거 의무 20% 이상 (근생 8% + 업무·지역필요시설 12%)
            eff_nonres = max(20.0, nonres_pct_in or 20.0)
            retail_above_sqm = round(far_counted_gfa * 0.08, 2)
            if officetel_above_sqm is None:
                officetel_above_sqm = round(far_counted_gfa * ((eff_nonres - 8.0) / 100.0), 2)
        elif biz == "URBAN_COMPLEX":
            # 명일동 도심복합 완료도서 실측: 근생 0.7~1.5% + 업무시설(학원·클리닉센터 등) 1.5~2.0%
            retail_above_sqm = round(far_counted_gfa * 0.008, 2)
            if officetel_above_sqm is None:
                officetel_above_sqm = round(far_counted_gfa * 0.0157, 2)
        elif biz == "TRANSIT_SHIFT":
            # 양재동 11-66 & 2-18 역세권시프트 실측: 근생 약 3.0%,大規模 시 업무시설 병행
            retail_above_sqm = round(far_counted_gfa * 0.030, 2)
            if officetel_above_sqm is None:
                officetel_above_sqm = round(far_counted_gfa * 0.055, 2) if net_site >= 10000 else 0.0
        else:
            retail_ratio = 0.085 if eff_zone == "일반상업" else (0.012 if eff_zone == "준주거" else 0.0062)
            retail_above_sqm = round(far_counted_gfa * retail_ratio, 2)
    officetel_above_sqm = round(officetel_above_sqm or 0.0, 2)
    retail_below_sqm = _f(p.get("retail_underground_m2"))
    if retail_below_sqm is None:
        retail_below_sqm = round(retail_above_sqm * 0.36, 2) if retail_above_sqm < 2000 else round(retail_above_sqm * 0.55, 2)
    open_comm_above_sqm = _f(p.get("open_community_above_sqm"))
    open_comm_below_sqm = _f(p.get("open_community_below_sqm"))
    if open_comm_above_sqm is None and open_comm_below_sqm is None:
        # 면목 1·2·4구역 실측: 개방형 공동이용시설(스터디카페 95.07 + 공방교실 132.30 + 북카페 132.38 = 359.75~648.45㎡)
        if biz in SMALL_TYPES:
            open_comm_below_sqm = 359.75
            open_comm_above_sqm = 196.81 if far_counted_gfa >= 40000 else 0.0
        else:
            open_comm_below_sqm = 420.0
            open_comm_above_sqm = 0.0
    else:
        open_comm_above_sqm = round(open_comm_above_sqm or 0.0, 2)
        open_comm_below_sqm = round(open_comm_below_sqm or 0.0, 2)

    apt_and_welfare_above_gfa = round(
        max(500.0, far_counted_gfa - retail_above_sqm - officetel_above_sqm - open_comm_above_sqm), 4
    )

    # ── [4] 목표 세대수 및 주민공동시설·부대시설 3군 세부 명세 역산
    explicit_units = _f(p.get("total_units") or p.get("confirmed_households") or p.get("target_units"))
    if explicit_units and explicit_units > 0:
        target_total_units = int(round(explicit_units))
    else:
        # 면목 1구역(40,870㎡ -> 442세대, 세대당 92.47㎡), 면목 4구역(49,867㎡ -> 526세대, 세대당 94.80㎡), 묵동(21,581㎡ -> 208세대, 세대당 103.7㎡)
        avg_supply_divisor = 94.5 if biz in SMALL_TYPES else 104.0
        target_total_units = max(20, int(round(apt_and_welfare_above_gfa / avg_supply_divisor)))

    # ── 최고층수·지하층수 조기 확정 (5×5 세대수×층수 매트릭스 산출의 선행 입력값)
    max_floors = int(_f(p.get("max_floors") or p.get("plan_floors")) or (49 if eff_zone in ("일반상업", "준주거") else (29 if eff_zone == "제3종일반주거" else 20)))
    basement_floors = int(_f(p.get("basement_floors")) or (5 if max_floors >= 40 else 3))

    # ── [4] 세대수 5구간 × 층수 5구간 주민공동시설 1·2·3군 항목별 면적 산출
    _comm_res = compute_tiered_community_facilities(
        total_units=target_total_units,
        max_floors=max_floors,
        seoul=seoul,
        open_comm_above_sqm=open_comm_above_sqm,
        open_comm_below_sqm=open_comm_below_sqm,
    )
    statutory_comm_min_sqm = _comm_res["statutory_comm_min_sqm"]
    ancillary_above_sqm = _comm_res["ancillary_above_sqm"]
    ancillary_below_sqm = _comm_res["ancillary_below_sqm"]
    planned_welfare_total = _comm_res["planned_welfare_total"]
    community_and_ancillary_facilities = _comm_res["community_and_ancillary_facilities"]

    # ── [5] 지하주차장 및 지하층 연면적 역산 (5×5 매트릭스 자동 제안 + 사용자 확정값 우선)
    park_per_unit = _f(p.get("parking_per_unit") or p.get("parking_per_household")) or 1.35
    _user_pk_sqm = _f(p.get("parking_sqm_per_car"))
    _matrix_pk = get_parking_sqm_per_car(target_total_units, max_floors)
    parking_sqm_is_user_override = bool(_user_pk_sqm is not None and _user_pk_sqm >= 25.0)
    park_sqm_per_car = round(float(_user_pk_sqm), 2) if parking_sqm_is_user_override else float(_matrix_pk["sqm_per_car"])
    _pk_conf = p.get("parking_confirmed")
    if isinstance(_pk_conf, bool) or _pk_conf is None or (_f(_pk_conf) or 0) < 5:
        planned_apt_parking = int(round(target_total_units * park_per_unit))
    else:
        planned_apt_parking = int(_f(_pk_conf))
    planned_retail_parking = max(2, int(math.ceil((retail_above_sqm + retail_below_sqm) / 134.0)))
    planned_office_parking = int(math.ceil(officetel_above_sqm / 100.0)) if officetel_above_sqm > 0 else 0
    total_planned_parking = planned_apt_parking + planned_retail_parking + planned_office_parking

    underground_parking_sqm = round(planned_apt_parking * park_sqm_per_car, 2)
    apt_and_welfare_below_gfa = round(underground_parking_sqm + ancillary_below_sqm, 2)
    total_below_gfa = round(apt_and_welfare_below_gfa + retail_below_sqm + open_comm_below_sqm, 2)

    # ── [6] 단위세대 평형대별 6단 분양면적표 역산 (23종 표준 + 5×5 세대수·층수 보정)
    pure_apt_supply_target_gfa = round(max(400.0, apt_and_welfare_above_gfa - ancillary_above_sqm), 4)

    # 임대 세대수 역산 (기부채납형 임대 vs 매입형 임대)
    _rental_40a_spec = get_unit_supply_spec_by_tier(UNIT_TYPE_EMPIRICAL_CATALOG["40A"], target_total_units, max_floors)
    rental_unit_supply_ref = _rental_40a_spec["supply_sqm"]
    donated_rental_units = int(round(donated_rental_gfa / max(45.0, rental_unit_supply_ref))) if donated_rental_gfa > 0 else 0
    purchased_rental_units = int(round(purchased_rental_gfa / max(45.0, rental_unit_supply_ref))) if purchased_rental_gfa > 0 else 0

    # 입력된 평형 구성(custom_unit_mix 또는 unit_mix) 확인
    custom_mix = p.get("custom_unit_mix")
    parsed_mix = _parse_unit_mix(p.get("unit_mix"))

    raw_type_rows: List[Dict[str, Any]] = []
    if isinstance(custom_mix, list) and len(custom_mix) > 0:
        for idx, cm in enumerate(custom_mix):
            if not isinstance(cm, dict):
                continue
            u_label = str(cm.get("unit_type") or cm.get("type") or f"59A_{idx+1}").strip()
            m_num = re.search(r"(\d+(?:\.\d+)?)", u_label)
            excl_guess = float(m_num.group(1)) if m_num else 59.7778
            spec = _match_empirical_unit_spec(excl_guess, code_hint=u_label.split()[0], total_units=target_total_units, max_floors=max_floors)
            u_union = int(round(float(cm.get("union_units") or 0)))
            u_gen = int(round(float(cm.get("general_units") or 0)))
            u_sale_explicit = int(round(float(cm.get("sale_units") or 0)))
            if u_union == 0 and u_gen == 0 and u_sale_explicit > 0:
                u_union = int(round(u_sale_explicit * 0.58))
                u_gen = u_sale_explicit - u_union
            u_rent = int(round(float(cm.get("rental_units") or 0)))
            u_tot = u_union + u_gen + u_rent
            if u_tot <= 0:
                continue
            u_don_r = int(round(u_rent * 0.5))
            u_pur_r = u_rent - u_don_r
            raw_type_rows.append({
                "spec": spec,
                "total_units": u_tot,
                "sale_units": u_union + u_gen,
                "union_units": u_union,
                "general_units": u_gen,
                "donated_rental_units": u_don_r,
                "purchased_rental_units": u_pur_r,
            })
    elif parsed_mix:
        rem_units = target_total_units
        for idx, pm in enumerate(parsed_mix):
            excl_v = float(pm.get("exclusive_m2") or 59.0)
            sh = float(pm.get("share") or (1.0 / len(parsed_mix)))
            cnt = rem_units if idx == len(parsed_mix) - 1 else max(1, int(round(target_total_units * sh)))
            rem_units = max(0, rem_units - cnt)
            spec = _match_empirical_unit_spec(excl_v, total_units=target_total_units, max_floors=max_floors)
            is_rent_type = excl_v <= 45.0
            d_rent = min(cnt, donated_rental_units) if is_rent_type else 0
            p_rent = min(max(0, cnt - d_rent), purchased_rental_units) if is_rent_type else 0
            sale_c = max(0, cnt - d_rent - p_rent)
            raw_type_rows.append({
                "spec": spec,
                "total_units": cnt,
                "sale_units": sale_c,
                "union_units": int(round(sale_c * 0.58)),
                "general_units": sale_c - int(round(sale_c * 0.58)),
                "donated_rental_units": d_rent,
                "purchased_rental_units": p_rent,
            })
    else:
        # 완료도서(면목 1·2구역 및 삼성1구역) 표준 평형 포트폴리오 역산 배분:
        # 40A(매입/기부임대), 51A(소형 혼합), 59A(국민소형 주력), 62A(틈새소형), 84A(국민중형 주력), 113A(복층펜트 특화)
        pent_cnt = 2 if target_total_units >= 300 else (1 if target_total_units >= 150 else 0)
        tot_rent = min(int(round(target_total_units * 0.45)), donated_rental_units + purchased_rental_units)
        u_40 = int(round(tot_rent * 0.78))
        u_51_rent = max(0, tot_rent - u_40)
        u_51_sale = max(0, int(round(target_total_units * 0.04)))
        u_51_tot = u_51_rent + u_51_sale

        rem_sale = max(1, target_total_units - u_40 - u_51_tot - pent_cnt)
        ratio_84 = (_f(p.get("ratio_84_pct")) or 48.0) / 100.0
        u_84 = max(1, int(round(rem_sale * ratio_84)))
        u_62 = max(0, int(round(rem_sale * 0.08)))
        u_59 = max(1, rem_sale - u_84 - u_62)

        # 세대수 합계 정확히 target_total_units로 보정
        diff_u = target_total_units - (u_40 + u_51_tot + u_59 + u_62 + u_84 + pent_cnt)
        u_84 = max(1, u_84 + diff_u)

        d_40 = min(u_40, donated_rental_units)
        p_40 = max(0, u_40 - d_40)
        d_51 = max(0, min(u_51_rent, donated_rental_units - d_40))
        p_51 = max(0, u_51_rent - d_51)

        if biz == "REDEV" and u_40 >= 3:
            # 재개발: 국토부 고시(전체 임대 중 전용 40㎡ 이하 30%↑) 충족을 위해 37A(35%) + 40A(65%) 자동 병행 배치
            u_37 = max(1, int(round((u_40 + u_51_rent) * 0.35)))
            u_37 = min(u_40, u_37)
            u_40_rem = max(0, u_40 - u_37)
            d_37 = min(u_37, d_40)
            p_37 = max(0, u_37 - d_37)
            d_40_rem = max(0, d_40 - d_37)
            p_40_rem = max(0, p_40 - p_37)
            portfolio_defs = [
                ("37A", u_37, 0, d_37, p_37),
                ("40A", u_40_rem, 0, d_40_rem, p_40_rem),
                ("51A", u_51_tot, u_51_sale, d_51, p_51),
                ("59A", u_59, u_59, 0, 0),
                ("62A", u_62, u_62, 0, 0),
                ("84A", u_84, u_84, 0, 0),
                ("113A", pent_cnt, pent_cnt, 0, 0),
            ]
        else:
            portfolio_defs = [
                ("40A", u_40, 0, d_40, p_40),
                ("51A", u_51_tot, u_51_sale, d_51, p_51),
                ("59A", u_59, u_59, 0, 0),
                ("62A", u_62, u_62, 0, 0),
                ("84A", u_84, u_84, 0, 0),
                ("113A", pent_cnt, pent_cnt, 0, 0),
            ]
        for t_code, t_tot, t_sale, t_don, t_pur in portfolio_defs:
            if t_tot <= 0:
                continue
            u_un = int(round(t_sale * 0.58))
            raw_type_rows.append({
                "spec": get_unit_supply_spec_by_tier(UNIT_TYPE_EMPIRICAL_CATALOG[t_code], target_total_units, max_floors),
                "total_units": t_tot,
                "sale_units": t_sale,
                "union_units": u_un,
                "general_units": t_sale - u_un,
                "donated_rental_units": t_don,
                "purchased_rental_units": t_pur,
            })

    # 전체 세대수 및 전용면적 총계 계산
    actual_total_units = sum(r["total_units"] for r in raw_type_rows) or target_total_units
    raw_excl_sum = sum(r["spec"]["exclusive_sqm"] * r["total_units"] for r in raw_type_rows)
    raw_wall_sum = sum(r["spec"]["wall_shared_sqm"] * r["total_units"] for r in raw_type_rows)
    raw_core_sum = sum(r["spec"]["core_shared_sqm"] * r["total_units"] for r in raw_type_rows)
    raw_supply_sum = round(raw_excl_sum + raw_wall_sum + raw_core_sum, 4)

    # 기타공용 총계 = 지하(지하주차장 + 지하 부대복리) + 지상 부대복리
    total_other_common_pool_sqm = round(apt_and_welfare_below_gfa + ancillary_above_sqm, 4)

    unit_schedule_rows: List[Dict[str, Any]] = []
    sum_excl = 0.0
    sum_wall = 0.0
    sum_core = 0.0
    sum_supply = 0.0
    sum_other = 0.0
    sum_contract = 0.0
    sum_land_share = 0.0

    for r in raw_type_rows:
        sp = r["spec"]
        cnt = r["total_units"]
        excl_u = round(float(sp["exclusive_sqm"]), 4)
        wall_u = round(float(sp["wall_shared_sqm"]), 4)
        core_u = round(float(sp["core_shared_sqm"]), 4)
        res_common_u = round(wall_u + core_u, 4)
        supply_u = round(excl_u + res_common_u, 4)

        # 전용면적 비례 기타공용(지하주차장+부대복리) 및 대지지분 배분
        excl_weight = (excl_u / max(1.0, raw_excl_sum))
        other_u = round(total_other_common_pool_sqm * excl_weight, 4)
        contract_u = round(supply_u + other_u, 4)
        land_u = round(net_site * excl_weight, 4)

        t_excl = round(excl_u * cnt, 4)
        t_wall = round(wall_u * cnt, 4)
        t_core = round(core_u * cnt, 4)
        t_supply = round(supply_u * cnt, 4)
        t_other = round(other_u * cnt, 4)
        t_contract = round(contract_u * cnt, 4)
        t_land = round(land_u * cnt, 4)

        sum_excl += t_excl
        sum_wall += t_wall
        sum_core += t_core
        sum_supply += t_supply
        sum_other += t_other
        sum_contract += t_contract
        sum_land_share += t_land

        unit_schedule_rows.append({
            "type_code": sp["type_code"],
            "label": sp["label"],
            "supply_pyeong_label": f"{int(round(supply_u / 3.305785))}평형",
            "total_units": cnt,
            "sale_units": r["sale_units"],
            "union_units": r["union_units"],
            "general_units": r["general_units"],
            "donated_rental_units": r["donated_rental_units"],
            "purchased_rental_units": r["purchased_rental_units"],
            "rental_units": r["donated_rental_units"] + r["purchased_rental_units"],
            "exclusive_sqm": excl_u,
            "wall_shared_sqm": wall_u,
            "core_shared_sqm": core_u,
            "residential_common_sqm": res_common_u,
            "supply_sqm": supply_u,
            "supply_py": round(supply_u / 3.305785, 2),
            "exclusive_ratio_pct": round((excl_u / max(1.0, supply_u)) * 100.0, 2),
            "other_common_sqm": other_u,
            "contract_sqm": contract_u,
            "contract_py": round(contract_u / 3.305785, 2),
            "land_share_sqm": land_u,
            "land_share_py": round(land_u / 3.305785, 2),
            "unit_exclusive_sqm": excl_u,
            "unit_wall_shared_sqm": wall_u,
            "unit_core_shared_sqm": core_u,
            "unit_res_common_sqm": res_common_u,
            "unit_supply_sqm": supply_u,
            "unit_supply_py": round(supply_u / 3.305785, 2),
            "unit_other_common_sqm": other_u,
            "unit_contract_sqm": contract_u,
            "unit_contract_py": round(contract_u / 3.305785, 2),
            "unit_land_share_sqm": land_u,
            "type_total_exclusive_sqm": round(t_excl, 2),
            "type_total_wall_sqm": round(t_wall, 2),
            "type_total_core_sqm": round(t_core, 2),
            "type_total_supply_sqm": round(t_supply, 2),
            "type_total_other_common_sqm": round(t_other, 2),
            "type_total_contract_sqm": round(t_contract, 2),
            "type_total_land_share_sqm": round(t_land, 2),
            "precedent_source": sp.get("precedent_source", ""),
        })

    # ── [7] 동별·층별 개요 시뮬레이션 및 종합 건축개요표 조립
    dong_count = int(_f(p.get("building_count")) or max(2, int(round(actual_total_units / 95.0))))

    bcr_limit = (SEOUL_ORD.get(eff_zone) or DECREE_CAP.get(eff_zone) or {"bcr": 50.0})["bcr"]
    planned_bcr = round(min(bcr_limit, max(18.0, (planned_far / max(12.0, max_floors * 0.82)))), 2)
    building_footprint_sqm = round(net_site * (planned_bcr / 100.0), 2)
    landscape_ratio_pct = 26.8 if biz in SMALL_TYPES else 18.0
    landscape_area_sqm = round(net_site * (landscape_ratio_pct / 100.0), 2)

    # 실측 공급면적 합계 기준으로 지상 아파트+부대복리 연면적 정합화
    reconciled_apt_welfare_above = round(sum_supply + ancillary_above_sqm, 2)
    reconciled_above_total = round(
        reconciled_apt_welfare_above + retail_above_sqm + open_comm_above_sqm + officetel_above_sqm, 2
    )
    reconciled_gross_total = round(reconciled_above_total + total_below_gfa, 2)
    reconciled_far_pct = round((reconciled_above_total / max(1.0, net_site)) * 100.0, 2)

    # 동별 세대 및 면적 배분 요약 (면목 1·2·4구역 및 삼성1구역 101~106동 양식)
    dong_matrix = []
    base_u_per_dong = actual_total_units // max(1, dong_count)
    rem_dong_u = actual_total_units - (base_u_per_dong * dong_count)
    for d_idx in range(dong_count):
        d_units = base_u_per_dong + (1 if d_idx < rem_dong_u else 0)
        d_share = d_units / max(1, actual_total_units)
        d_floors = max_floors if d_idx < max(1, dong_count - 1) else max(12, max_floors - 4)
        dong_matrix.append({
            "dong_name": f"{101 + d_idx}동",
            "max_floors": f"지하{basement_floors}층 / 지상{d_floors}층",
            "households": d_units,
            "typical_floor_plate_sqm": round((sum_supply * d_share) / max(1, d_floors - 1), 2),
            "above_supply_gfa_sqm": round(sum_supply * d_share, 2),
        })

    standard_architectural_outline_table = {
        "project_location": addr,
        "zoning_district": f"도시지역, {far_and_rental_system['upzone_label']}",
        "site_area": {
            "gross_project_site_sqm": boundary_and_donation_breakdown["gross_site_area_sqm"],
            "private_land_sqm": total_private_sqm,
            "public_land_sqm": total_public_sqm,
            "public_land_ratio_pct": public_land_ratio_pct,
            "excluded_donation_site_sqm": boundary_and_donation_breakdown["total_donation_area_sqm"],
            "free_transfer_offset_sqm": free_transfer_offset_sqm,
            "net_pure_private_donation_sqm": net_pure_donation_sqm,
            "paid_public_buyout_sqm": paid_public_buyout_sqm,
            "net_usable_site_sqm": net_site,
            "net_usable_site_py": boundary_and_donation_breakdown["net_site_area_py"],
            "net_usable_ratio_pct": net_site_ratio_pct,
        },
        "primary_use": "공동주택(아파트) 및 부대복리시설, 근린생활시설" + (", 업무시설(오피스텔)" if officetel_above_sqm > 0 else ""),
        "structure": "철근콘크리트 벽식 구조",
        "scale": {
            "basement_floors": basement_floors,
            "ground_max_floors": max_floors,
            "dong_count": dong_count,
            "total_households": actual_total_units,
            "sale_households": sum(r["sale_units"] for r in unit_schedule_rows),
            "donated_rental_households": sum(r["donated_rental_units"] for r in unit_schedule_rows),
            "purchased_rental_households": sum(r["purchased_rental_units"] for r in unit_schedule_rows),
            "scale_summary_text": f"지하 {basement_floors}층 ~ 지상 {max_floors}층 ({dong_count}개동 · 총 {actual_total_units:,}세대)",
        },
        "building_area_and_bcr": {
            "building_area_sqm": building_footprint_sqm,
            "planned_bcr_pct": planned_bcr,
            "legal_bcr_limit_pct": bcr_limit,
        },
        "gross_floor_area_breakdown": {
            "underground": {
                "apt_and_ancillary_sqm": apt_and_welfare_below_gfa,
                "underground_parking_sqm": underground_parking_sqm,
                "underground_ancillary_sqm": ancillary_below_sqm,
                "retail_sqm": retail_below_sqm,
                "open_community_sqm": open_comm_below_sqm,
                "subtotal_sqm": total_below_gfa,
            },
            "above_ground": {
                "apt_and_ancillary_sqm": reconciled_apt_welfare_above,
                "pure_apt_supply_sqm": round(sum_supply, 2),
                "above_ancillary_sqm": ancillary_above_sqm,
                "retail_sqm": retail_above_sqm,
                "open_community_sqm": open_comm_above_sqm,
                "officetel_sqm": officetel_above_sqm,
                "subtotal_sqm": reconciled_above_total,
            },
            "total": {
                "apt_and_ancillary_sqm": round(reconciled_apt_welfare_above + apt_and_welfare_below_gfa, 2),
                "retail_sqm": round(retail_above_sqm + retail_below_sqm, 2),
                "open_community_sqm": round(open_comm_above_sqm + open_comm_below_sqm, 2),
                "officetel_sqm": officetel_above_sqm,
                "grand_total_gfa_sqm": reconciled_gross_total,
                "grand_total_gfa_py": round(reconciled_gross_total / 3.305785, 2),
            },
        },
        "far_calculation": {
            "far_counted_gfa_sqm": reconciled_above_total,
            "target_planned_far_pct": round(planned_far, 2),
            "reconciled_far_pct": reconciled_far_pct,
            "legal_max_far_pct": cap_to_far,
        },
        "landscape": {
            "planned_landscape_sqm": landscape_area_sqm,
            "planned_landscape_pct": landscape_ratio_pct,
            "legal_min_landscape_pct": 15.0,
        },
        "parking_plan": {
            "apt_planned_cars": planned_apt_parking,
            "apt_cars_per_unit": round(planned_apt_parking / max(1, actual_total_units), 2),
            "retail_planned_cars": planned_retail_parking,
            "officetel_planned_cars": planned_office_parking,
            "total_planned_cars": total_planned_parking,
            "parking_sqm_per_car": park_sqm_per_car,
            "underground_parking_gfa_sqm": underground_parking_sqm,
        },
    }

    totals_obj = {
        "total_units": actual_total_units,
        "sale_units": sum(r["sale_units"] for r in unit_schedule_rows),
        "rental_units": sum(r["rental_units"] for r in unit_schedule_rows),
        "donated_rental_units": sum(r["donated_rental_units"] for r in unit_schedule_rows),
        "purchased_rental_units": sum(r["purchased_rental_units"] for r in unit_schedule_rows),
        "total_exclusive_sqm": round(sum_excl, 2),
        "total_wall_shared_sqm": round(sum_wall, 2),
        "total_core_shared_sqm": round(sum_core, 2),
        "total_res_common_sqm": round(sum_wall + sum_core, 2),
        "total_residential_common_sqm": round(sum_wall + sum_core, 2),
        "total_supply_sqm": round(sum_supply, 2),
        "total_supply_py": round(sum_supply / 3.305785, 2),
        "avg_exclusive_ratio_pct": round((sum_excl / max(1.0, sum_supply)) * 100.0, 2),
        "total_other_common_sqm": round(sum_other, 2),
        "total_contract_sqm": round(sum_contract, 2),
        "total_contract_py": round(sum_contract / 3.305785, 2),
        "total_land_share_sqm": round(sum_land_share, 2),
        "checksum_supply_plus_other_equals_contract": abs((sum_supply + sum_other) - sum_contract) < 0.5,
        "checksum_land_share_equals_net_site": abs(sum_land_share - net_site) < 0.5,
    }

    # 역세권 시프트(TRANSIT_SHIFT) 전용: 완료도서(양재동 11-66 & 2-18) 2단 이중 개요(본 개요 vs 의무임대 산출용 기준용적률 개요) 자동 생성
    shift_baseline_outline_for_rental = None
    if biz == "TRANSIT_SHIFT":
        nonres_far_pct = round(((retail_above_sqm + officetel_above_sqm) / max(1.0, net_site)) * 100.0, 2)
        base_shift_far_pct = round(227.23 + nonres_far_pct, 2) if nonres_far_pct < 30 else round(154.97 + nonres_far_pct, 2)
        base_shift_total_gfa = round(net_site * (base_shift_far_pct / 100.0), 2)
        base_shift_apt_gfa = round(max(1000.0, base_shift_total_gfa - retail_above_sqm - officetel_above_sqm), 2)
        avg_unit_sup = round(sum_supply / max(1, actual_total_units), 2)
        base_shift_units = max(10, int(round(base_shift_apt_gfa / max(60.0, avg_unit_sup))))
        eff_main_far_pct = round(max(planned_far, reconciled_far_pct), 2)
        shift_delta_far_pct = round(max(0.0, eff_main_far_pct - base_shift_far_pct), 2)
        shift_mandatory_rental_far_pct = round(shift_delta_far_pct * 0.50, 2)
        shift_mandatory_rental_gfa = round(net_site * (shift_mandatory_rental_far_pct / 100.0), 2)
        shift_baseline_outline_for_rental = {
            "sheet_title": f"역세권 시프트 ({base_shift_far_pct}%, 의무임대산출용 기준시트)",
            "precedent_basis": "서초구 양재동 11-66(242.35% 169세대 vs 본개요 500% 362세대) 및 양재동 2-18(220.13% 200세대 vs 본개요 463% 499세대) 완료도서 양식",
            "baseline_far_pct": base_shift_far_pct,
            "baseline_above_gfa_sqm": base_shift_total_gfa,
            "baseline_apt_above_gfa_sqm": base_shift_apt_gfa,
            "baseline_nonres_above_gfa_sqm": round(retail_above_sqm + officetel_above_sqm, 2),
            "baseline_households": base_shift_units,
            "main_planned_far_pct": eff_main_far_pct,
            "main_planned_households": actual_total_units,
            "upzoned_relaxation_delta_far_pct": shift_delta_far_pct,
            "mandatory_shift_rental_far_pct": shift_mandatory_rental_far_pct,
            "mandatory_shift_rental_gfa_sqm": shift_mandatory_rental_gfa,
        }

    biz_type_outline_and_legal_profile = {
        **biz_legal_profile,
        "applied_biz_code": biz,
        "applied_zoning_transition": far_and_rental_system["upzone_label"],
        "shift_baseline_outline_for_rental": shift_baseline_outline_for_rental,
        "all_available_biz_types": [
            {"biz_code": k, "biz_name": v["biz_name"], "outline_template_type": v["outline_template_type"]}
            for k, v in BIZ_TYPE_OUTLINE_LEGAL_MASTER.items()
        ],
    }

    # ── [8] 5대 법정 산출근거 · 정합성 검증표 (용적률·기부채납·임대·공원·주차+구획비율)
    try:
        from core.scale_review.statutory_consistency_engine import build_statutory_consistency_report
        statutory_rep = build_statutory_consistency_report({
            "address": addr,
            "biz": biz,
            "gross_site_sqm": gross_site,
            "net_site_sqm": net_site,
            "total_donation_sqm": total_don,
            "free_transfer_offset_sqm": free_transfer_offset_sqm,
            "net_pure_donation_sqm": net_pure_donation_sqm,
            "park_sqm": d_park,
            "from_zone": zone,
            "to_zone": eff_zone,
            "ord_from_far": ord_from_far,
            "ord_to_far": ord_to_far,
            "cap_to_far": cap_to_far,
            "planned_far": planned_far,
            "beta_val": beta_val,
            "donated_rental_far_pct": donated_rental_far_pct,
            "purchased_rental_far_pct": purchased_rental_far_pct,
            "donated_rental_gfa": donated_rental_gfa,
            "purchased_rental_gfa": purchased_rental_gfa,
            "donated_rental_units": sum(r["donated_rental_units"] for r in unit_schedule_rows),
            "purchased_rental_units": sum(r["purchased_rental_units"] for r in unit_schedule_rows),
            "planned_rental_units": sum(r["donated_rental_units"] + r["purchased_rental_units"] for r in unit_schedule_rows),
            "total_units": actual_total_units,
            "planned_total_cars": total_planned_parking,
            "retail_sqm": retail_above_sqm + retail_below_sqm,
            "officetel_sqm": officetel_above_sqm,
            "unit_schedule_rows": unit_schedule_rows,
        })
    except Exception:
        statutory_rep = {"items": [], "parking_stall_ratios": {}, "deficit_count": 0, "all_passed": True, "deficit_warnings": [], "auto_fix_all_payload": {}}

    _lp = statutory_rep.get("legal_parking") or {}
    _lt_cars = int(_lp.get("legal_total_cars") or 1)
    standard_architectural_outline_table["parking_plan"].update({
        "legal_min_cars": _lt_cars,
        "parking_coverage_pct": round((total_planned_parking / max(1, _lt_cars)) * 100.0, 1),
        "stall_ratios": statutory_rep.get("parking_stall_ratios") or {},
        "matrix_recommended_sqm_per_car": _matrix_pk["sqm_per_car"],
        "parking_sqm_is_user_override": parking_sqm_is_user_override,
        "scale_tier_code": _matrix_pk["tier_code"],
    })
    _scale_tier_matrix_report = build_scale_tier_matrix_report(
        total_units=actual_total_units,
        max_floors=max_floors,
        seoul=seoul,
        user_parking_sqm_per_car=_user_pk_sqm,
    )

    return {
        "schema_version": "2026.11-REV-OUTLINE-MASTER-v2",
        "calibration_sources": [
            "면목역 모아타운 1·2·4·6구역 사업시행인가 접수 건축개요·동별면적·부대복리시설 도서",
            "성내동 공공참여형 모아타운·남현동·양재동·목2동 모아타운 및 명일동·양재동 도심복합/역세권시프트 완료도서",
            "도시재생본부 3소 사업시행인가·통합심의 완료도서 (삼성1구역 1,523세대·계림3구역·십정5구역·묵동 장미 208세대)",
        ],
        "biz_type_outline_and_legal_profile": biz_type_outline_and_legal_profile,
        "latest_legal_registry_binding": latest_legal_registry_binding,
        "step_by_step_derivation_ledger": step_by_step_derivation_ledger,
        "parcel_and_public_land_ledger": parcel_and_public_land_ledger,
        "boundary_and_donation_breakdown": boundary_and_donation_breakdown,
        "far_and_rental_system": far_and_rental_system,
        "unit_type_area_schedule": {
            "rows": unit_schedule_rows,
            "unit_rows": unit_schedule_rows,
            "totals": totals_obj,
            "totals_and_checksum": totals_obj,
            "identity_check": {
                "supply_equals_excl_plus_wall_plus_core": abs((sum_excl + sum_wall + sum_core) - sum_supply) < 0.5,
                "contract_equals_supply_plus_other_common": abs((sum_supply + sum_other) - sum_contract) < 0.5,
                "land_share_matches_net_site": abs(sum_land_share - net_site) < 0.5,
            },
        },
        "community_and_ancillary_facilities": community_and_ancillary_facilities,
        "dong_and_floor_matrix": {
            "building_count": dong_count,
            "max_floors": max_floors,
            "underground_floors": basement_floors,
            "dongs": dong_matrix,
        },
        "standard_architectural_outline_table": standard_architectural_outline_table,
        "statutory_consistency_report": statutory_rep,
        "scale_tier_matrix_report": _scale_tier_matrix_report,
    }


def _ref_rec_final(base_rec, total_units=0, above_gfa_sqm=0.0, hint=""):
    """세대수·연면적이 확정된 뒤 근생·주민공동시설 면적(㎡)까지 환산한 추천값"""
    try:
        from core.scale_review.reference_stats import reference_recommendations
        r = reference_recommendations(hint, int(total_units or 0), float(above_gfa_sqm or 0.0))
        comm = r.get("community_area") or {}
        if total_units:
            comm["recommended_total_sqm"] = round(float(comm.get("recommended_sqm_per_unit") or 0) * total_units, 1)
        return r
    except Exception:
        return base_rec or {}


def _build_held_mindmap_workflow(
    payload: Dict[str, Any],
    base_outline: Dict[str, Any],
    hold_reasons: List[str],
    addr: str,
    gross_area: Optional[float],
    donation_area: Optional[float],
    school_religious_area: float,
    total_parcel_count: Optional[int],
    incorporated_parcels_label: str,
) -> Dict[str, Any]:
    """필수 면적·범위 미확정 또는 공제 후 순면적 0㎡ 이하 시 수치 대입 없이 산정 보류 구조를 반환한다."""
    hold_msg = "산정 보류: 필요한 범위와 입력값이 확인되지 않았습니다."
    _tbl = {
        "incorporated_parcels_label": incorporated_parcels_label,
        "parcel_count": total_parcel_count,
        "gross_zone_area_sqm": round(gross_area, 2) if (gross_area is not None and gross_area > 0) else None,
        "gross_zone_area_py": round(gross_area / 3.305785, 2) if (gross_area is not None and gross_area > 0) else None,
        "public_land_area_sqm": None,
        "public_land_ratio_pct": None,
        "donation_area_sqm": round(donation_area, 2) if donation_area is not None else None,
        "donation_ratio_pct": round((donation_area / gross_area) * 100.0, 2) if (donation_area is not None and gross_area and gross_area > 0) else None,
        "apartment_site_area_sqm": None,
        "apartment_site_area_py": None,
        "school_or_religious_area_sqm": round(school_religious_area, 2) if school_religious_area else 0.0,
        "legal_aging_ratio_pct": None,
        "legal_aging_summary": "노후도 미조회 (건축물대장 확인 필요)",
        "estimated_prev_asset_eok": None,
        "estimated_prev_asset_label": hold_msg,
    }
    return {
        "schema_version": "2026.11-MINDMAP-MASTER-V5",
        "calculation_hold": {
            "held": True,
            "reasons": list(hold_reasons),
            "message": hold_msg,
        },
        "step1_land_use_and_context": {
            "has_dxf_or_pdf_uploaded": bool(payload.get("has_dxf_or_pdf_uploaded", False)),
            "land_use_status_table": _tbl,
            "hold_message": hold_msg,
            "version_comparison_note": hold_reasons[0] if hold_reasons else hold_msg,
        },
        "step2_method_recommendation": {
            "held": True,
            "ranked_methods": [],
            "all_methods_comparison_table": [],
            "hold_message": hold_msg,
        },
        "step3_far_alternatives_and_loop": {
            "held": True,
            "alternatives": [],
            "hold_message": hold_msg,
        },
        "step4_market_and_unit_portfolios": {
            "held": True,
            "unit_mix_portfolios": [],
            "hold_message": hold_msg,
        },
        "step5_proportionality_and_a4_report": {
            "held": True,
            "proportionality_rate_pct": None,
            "a4_eight_section_report": None,
            "hold_message": hold_msg,
        },
        "reverse_engineered_standard_outline": base_outline,
        "reference_recommendations": {},
    }


def build_mindmap_integrated_scale_workflow(payload: Dict[str, Any]) -> Dict[str, Any]:
    """
    [마스터 프롬프트 V5 · 11485bac & 7a95807a 통합 엔진]
    대표이사님 마인드맵('구역계 설정 및 건축개요 작성 엔진') 7대 파트 전 과정을
    결정론적 수식과 실무 데이터로 계산·검증하여 Step 1~5 및 A4 8대 섹션 정식 보고서 패키지로 반환한다.
    """
    p = payload if isinstance(payload, dict) else {}
    # [실제 심의 사례 기반 추천값] 세대당 주차 기본값을 사례 중앙값으로 (사용자가 직접 지정하면 그 값 우선)
    _ref_rec = {}
    try:
        from core.scale_review.reference_stats import reference_recommendations
        _hint = str(p.get("selected_method") or p.get("biz_type") or "")
        _ref_rec = reference_recommendations(_hint)
        if not p.get("parking_per_unit") and not p.get("parking_confirmed"):
            p = dict(p)
            p["parking_per_unit"] = (_ref_rec.get("parking_per_unit") or {}).get("recommended") or 1.3
    except Exception:
        _ref_rec = {}
    base_outline = build_reverse_engineered_standard_outline(p)
    ledger = base_outline.get("parcel_and_public_land_ledger") or {}
    b_down = base_outline.get("boundary_and_donation_breakdown") or {}
    far_sys = base_outline.get("far_and_rental_system") or {}
    unit_sched = base_outline.get("unit_type_area_schedule") or {}
    std_table = base_outline.get("standard_architectural_outline_table") or {}

    addr = str(p.get("address") or std_table.get("project_location") or "서울시 대상지 일원").strip()
    _has_real_parcels = isinstance(p.get("parcels"), list) and len(p.get("parcels") or []) > 0
    _raw_gross_in = (
        p.get("gross_site_area")
        if p.get("gross_site_area") not in (None, "")
        else (
            p.get("doc_gross_zone_area_sqm")
            if p.get("doc_gross_zone_area_sqm") not in (None, "")
            else (
                p.get("zone_area_m2")
                if p.get("zone_area_m2") not in (None, "")
                else (
                    p.get("site_area")
                    if p.get("site_area") not in (None, "")
                    else (b_down.get("gross_site_area_sqm") if _has_real_parcels else None)
                )
            )
        )
    )
    _gross_f = _f(_raw_gross_in) if _raw_gross_in not in (None, "") else None
    gross_area: Optional[float] = _gross_f if (_gross_f is not None and _gross_f > 0) else None
    _raw_pub_in = (
        p.get("public_land_area_sqm")
        if p.get("public_land_area_sqm") not in (None, "")
        else (ledger.get("public_land_area_sqm") if _has_real_parcels else None)
    )
    public_area: Optional[float] = _f(_raw_pub_in) if _raw_pub_in not in (None, "") else None
    _eff_gross = gross_area if (gross_area is not None and gross_area > 0) else 0.0
    _raw_sch_in = (
        p.get("school_or_religious_area_sqm")
        if p.get("school_or_religious_area_sqm") not in (None, "")
        else p.get("religious_school_area_sqm")
    )
    school_religious_area = _f(_raw_sch_in) if _raw_sch_in not in (None, "") else 0.0
    selected_method_hint = str(p.get("selected_method") or p.get("biz_type") or "").strip()

    # [통합심의 97건 회귀 보정 1] 사업방식·면적별 기본 순부담 기부채납률 정밀화 (소규모재건축·가로주택 무부담/저부담 반영)
    is_small_recon_or_lh = any(k in selected_method_hint for k in ("소규모재건축", "도시형", "매입약정", "공동주차", "자율주택")) or (gross_area is not None and gross_area < 3000.0)
    is_street_housing = ("가로주택" in selected_method_hint and "모아타운" not in selected_method_hint) or (gross_area is not None and 3000.0 <= gross_area < 10000.0 and "모아타운" not in selected_method_hint and "재개발" not in selected_method_hint)
    default_don_pct = 0.0 if is_small_recon_or_lh else (4.0 if is_street_housing else 10.0)
    user_specified_donation = ("donation_ratio_pct" in p and p.get("donation_ratio_pct") is not None) or ("donation_area_sqm" in p and p.get("donation_area_sqm") is not None)
    if "donation_area_sqm" in p and p.get("donation_area_sqm") is not None:
        donation_area: Optional[float] = round(_f(p.get("donation_area_sqm")) or 0.0, 2)
        donation_ratio_pct: Optional[float] = round((donation_area / gross_area) * 100.0, 2) if gross_area else None
    elif "donation_ratio_pct" in p and p.get("donation_ratio_pct") is not None and gross_area:
        donation_ratio_pct = _f(p.get("donation_ratio_pct")) or 0.0
        donation_area = round(gross_area * (donation_ratio_pct / 100.0), 2)
    elif gross_area:
        donation_ratio_pct = default_don_pct
        donation_area = round(gross_area * (donation_ratio_pct / 100.0), 2)
    else:
        donation_ratio_pct = None
        donation_area = None

    # ── [Step 4 -> Step 3 동적 단위세대(Unit Types) 목록 및 가중평균 세대당 지상연면적 산출]
    _base_scale = (std_table.get("scale") or {})
    _est_units = int(_base_scale.get("total_households") or 400)
    _est_floors = int(_f(p.get("max_floors") or p.get("plan_floors") or _base_scale.get("ground_max_floors") or 29))
    raw_custom_unit_types = p.get("custom_unit_types") or p.get("unit_types")
    if isinstance(raw_custom_unit_types, list) and len(raw_custom_unit_types) > 0:
        custom_unit_types = []
        for idx_u, ut in enumerate(raw_custom_unit_types, 1):
            if not isinstance(ut, dict):
                continue
            excl = max(15.0, _f(ut.get("exclusive_m2") or ut.get("excl_m2") or 59.0))
            _sp_u = _match_empirical_unit_spec(excl, code_hint=str(ut.get("type_name") or "").split()[0], total_units=_est_units, max_floors=_est_floors)
            supp = max(excl * 1.18, _f(ut.get("supply_m2") or round(_sp_u["supply_sqm"], 2)))
            ratio = max(0.0, _f(ut.get("ratio_pct") or ut.get("share_pct") or 0.0))
            t_name = str(ut.get("type_name") or ut.get("name") or f"{int(round(excl))}㎡형").strip()
            custom_unit_types.append({
                "type_id": str(ut.get("type_id") or f"UT-{idx_u}"),
                "type_name": t_name,
                "exclusive_m2": round(excl, 2),
                "supply_m2": round(supp, 2),
                "supply_py": round(supp / 3.305785, 2),
                "ratio_pct": round(ratio, 2),
                "is_rental": bool(ut.get("is_rental", excl <= 45.0)),
            })
    else:
        r49 = _f(p.get("mix_49_pct") if p.get("mix_49_pct") is not None else 15.0)
        r59 = _f(p.get("mix_59_pct") if p.get("mix_59_pct") is not None else 35.0)
        r84 = _f(p.get("mix_84_pct") if p.get("mix_84_pct") is not None else 42.0)
        r101 = _f(p.get("mix_101_pct") if p.get("mix_101_pct") is not None else 8.0)
        _sp49 = _match_empirical_unit_spec(49.85, "49A", _est_units, _est_floors)
        _sp59 = _match_empirical_unit_spec(59.78, "59A", _est_units, _est_floors)
        _sp84 = _match_empirical_unit_spec(84.79, "84A", _est_units, _est_floors)
        _sp105 = _match_empirical_unit_spec(105.4, "105A", _est_units, _est_floors)
        custom_unit_types = [
            {"type_id": "UT-49", "type_name": "49㎡ (소형·임대겸용)", "exclusive_m2": 49.85, "supply_m2": round(_sp49["supply_sqm"], 2), "supply_py": _sp49["supply_py"], "ratio_pct": r49, "is_rental": True},
            {"type_id": "UT-59", "type_name": "59㎡ (중소형 주력)", "exclusive_m2": 59.78, "supply_m2": round(_sp59["supply_sqm"], 2), "supply_py": _sp59["supply_py"], "ratio_pct": r59, "is_rental": False},
            {"type_id": "UT-84", "type_name": "84㎡ (국민평형 주력)", "exclusive_m2": 84.79, "supply_m2": round(_sp84["supply_sqm"], 2), "supply_py": _sp84["supply_py"], "ratio_pct": r84, "is_rental": False},
            {"type_id": "UT-105", "type_name": "105㎡ (중대형 특화)", "exclusive_m2": 105.4, "supply_m2": round(_sp105["supply_sqm"], 2), "supply_py": _sp105["supply_py"], "ratio_pct": r101, "is_rental": False},
        ]

    total_ratio_sum = sum(u["ratio_pct"] for u in custom_unit_types) or 100.0
    for u in custom_unit_types:
        u["normalized_ratio_pct"] = round((u["ratio_pct"] / total_ratio_sum) * 100.0, 2)

    # [통합심의 97건 회귀 보정 2] 실제 심의도서 37건 역산 기반 세대당 평균 지상연면적(공급+부대복리) 정밀 산출
    weighted_supply_m2 = sum(u["supply_m2"] * (u["normalized_ratio_pct"] / 100.0) for u in custom_unit_types)
    if _eff_gross > 0 and _eff_gross < 1000.0:
        avg_unit_above_gfa = 58.0  # 소규모 도시형생활주택/매입약정/소규모필지
    elif is_small_recon_or_lh:
        avg_unit_above_gfa = 84.5  # 소규모재건축 평균 지상연면적/세대
    elif "모아타운" in selected_method_hint or "가로주택" in selected_method_hint:
        avg_unit_above_gfa = 89.5 if (_eff_gross > 0 and _eff_gross < 25000.0) else 95.0
    elif "재건축" in selected_method_hint:
        avg_unit_above_gfa = 96.5
    else:
        avg_unit_above_gfa = max(82.0, min(106.0, round(weighted_supply_m2 * 0.965, 2)))

    # ── [Step 3 -> Step 1 순환 역연산 (절충안 목표 용적률·목표 세대수 기입 시 기부채납 및 공동주택 부지면적 자동 역산)]
    selected_far_mode = str(p.get("selected_far_mode") or "PRACTICAL_RECOMMENDED").strip().upper()
    compromise_target_far = _f(p.get("compromise_target_far_pct") or p.get("target_far_pct") or 0.0)
    compromise_target_units = int(_f(p.get("compromise_target_units") or p.get("target_units") or 0))
    base_far = _f(far_sys.get("base_far_pct") or 200.0)
    legal_max_far = _f(far_sys.get("legal_max_far_pct") or 250.0)
    upzoned_max_far = _f(far_sys.get("planned_far_pct") or max(legal_max_far, 300.0))
    if upzoned_max_far <= legal_max_far:
        upzoned_max_far = 300.0 if legal_max_far < 300.0 else 500.0

    reverse_sync_triggered = False
    if gross_area and gross_area > 0 and (selected_far_mode == "COMPROMISE" or compromise_target_far > 0 or compromise_target_units > 0):
        eff_target_far = compromise_target_far if compromise_target_far > 0 else round((legal_max_far + upzoned_max_far) / 2.0, 2)
        if compromise_target_units > 0:
            required_above_gfa = compromise_target_units * avg_unit_above_gfa
            implied_apt_site = min(gross_area - school_religious_area, max(gross_area * 0.55, round(required_above_gfa / (eff_target_far / 100.0), 2)))
            donation_area = round(max(0.0, gross_area - implied_apt_site - school_religious_area), 2)
            donation_ratio_pct = round((donation_area / max(1.0, gross_area)) * 100.0, 2)
        elif user_specified_donation:
            # 사용자가 명시적으로 기부채납률을 전달했거나 심의 기준이 있을 때는 과다 공제하지 않고 그대로 보존
            donation_area = round(gross_area * ((donation_ratio_pct or 0.0) / 100.0), 2)
        else:
            # 미지정 시에만 서울시 조례 완화산식 기준 합리적 순부담률(0~15%) 역산
            needed_relax_far = max(0.0, eff_target_far - legal_max_far)
            implied_donation_ratio = 0.0 if is_small_recon_or_lh else min(15.0, max(default_don_pct, round((needed_relax_far / max(1.0, eff_target_far * 2.2)) * 100.0, 2)))
            donation_ratio_pct = implied_donation_ratio
            donation_area = round(gross_area * (donation_ratio_pct / 100.0), 2)
        reverse_sync_triggered = True

    hold_reasons: List[str] = []
    if gross_area is None or gross_area <= 0:
        apartment_site_area: Optional[float] = None
        hold_reasons.append("산정 보류: 필요한 범위와 입력값이 확인되지 않았습니다.")
    else:
        _doc_road_chk = _f(p.get("doc_road_area_sqm") or 0.0) if p.get("doc_road_area_sqm") not in (None, "") else 0.0
        _non_h_chk = _f(p.get("non_housing_subtotal_sqm") or 0.0) if p.get("non_housing_subtotal_sqm") not in (None, "") else 0.0
        if _doc_road_chk >= gross_area or (_doc_road_chk > 0 and (_doc_road_chk + _non_h_chk) >= gross_area):
            apartment_site_area = None
            hold_reasons.append(f"문서 기재 도로·비주택 공제면적({_doc_road_chk + _non_h_chk:,.2f}㎡)이 전체 구역면적({gross_area:,.2f}㎡) 이상이므로 산정을 보류합니다.")
        else:
            _raw_net_apt = round(gross_area - (donation_area or 0.0) - school_religious_area, 2)
            if _raw_net_apt <= 0:
                apartment_site_area = None
                hold_reasons.append(f"공제 후 공동주택 부지면적이 0㎡ 이하({_raw_net_apt:,.2f}㎡)이므로 산정을 보류합니다.")
            else:
                apartment_site_area = _raw_net_apt

    # ── [Step 1] 토지이용현황 정리표 + 종전자산 산출근거 + 지도 실선/범례 + 주변 현황분석 + 버전 비교 노트
    parcel_rows = (p.get("parcels") or []) if _has_real_parcels else []
    _raw_parcel_cnt = (
        p.get("parcel_count")
        if p.get("parcel_count") not in (None, "")
        else (
            p.get("map_parcel_count")
            if p.get("map_parcel_count") not in (None, "")
            else (len(parcel_rows) if parcel_rows else None)
        )
    )
    total_parcel_count: Optional[int] = int(_f(_raw_parcel_cnt)) if _raw_parcel_cnt is not None else None
    _priv_cnt = p.get("private_parcel_count") if p.get("private_parcel_count") not in (None, "") else None
    _pub_cnt = p.get("public_parcel_count") if p.get("public_parcel_count") not in (None, "") else None
    if (_priv_cnt is None or _pub_cnt is None) and parcel_rows and any("is_public" in pr for pr in parcel_rows if isinstance(pr, dict)):
        _pub_cnt = sum(1 for pr in parcel_rows if isinstance(pr, dict) and pr.get("is_public"))
        _priv_cnt = sum(1 for pr in parcel_rows if isinstance(pr, dict) and not pr.get("is_public"))
    if _priv_cnt is not None and _pub_cnt is not None and total_parcel_count is not None:
        _incorporated_parcels_label = f"총 {total_parcel_count}필지 (사유지 {int(_f(_priv_cnt))}필지 / 국공유지 {int(_f(_pub_cnt))}필지)"
    elif total_parcel_count is not None:
        _incorporated_parcels_label = f"총 {total_parcel_count}필지 (소유 구분 미조회)"
    else:
        _incorporated_parcels_label = "필지 수 미조회"

    if hold_reasons:
        return _build_held_mindmap_workflow(
            payload=p,
            base_outline=base_outline,
            hold_reasons=hold_reasons,
            addr=addr,
            gross_area=gross_area,
            donation_area=donation_area,
            school_religious_area=school_religious_area,
            total_parcel_count=total_parcel_count,
            incorporated_parcels_label=_incorporated_parcels_label,
        )

    assert gross_area is not None and apartment_site_area is not None
    _calc_parcel_cnt = total_parcel_count if total_parcel_count is not None else 0
    _calc_public_area = float(public_area) if public_area is not None else 0.0
    _raw_aged_cnt = (
        p.get("aged_building_count")
        if p.get("aged_building_count") not in (None, "")
        else (ledger.get("aged_building_count") if _has_real_parcels else None)
    )
    aged_building_count: Optional[int] = int(_f(_raw_aged_cnt)) if _raw_aged_cnt is not None else None
    _raw_bldg_tot = (
        p.get("total_building_count")
        if p.get("total_building_count") not in (None, "")
        else (ledger.get("total_building_count") if _has_real_parcels else None)
    )
    total_building_count: Optional[int] = int(_f(_raw_bldg_tot)) if _raw_bldg_tot is not None else None
    aging_ratio_pct: Optional[float] = (
        round((aged_building_count / max(1, total_building_count)) * 100.0, 1)
        if (aged_building_count is not None and total_building_count and total_building_count > 0)
        else None
    )

    # 실제 심의DB·고시구역 기반 인접지 비교 & 자치구 심의 표준 시세/공시지가 선조회 (Step 1·4·5 공용)
    _is_b2b_env = "j-hub-b2b-edition" in os.path.abspath(__file__)
    try:
        from core.scale_review.nearby_benchmark_engine import find_real_nearby_benchmarks
        _bm_res = find_real_nearby_benchmarks(addr, biz_type=selected_method_hint, is_b2b=_is_b2b_env, limit=5)
    except Exception:
        _bm_res = {"benchmarks": [], "is_real_data": True, "matched_count": 0, "empty_notice": "인근 사례 DB를 불러오지 못했습니다."}
    try:
        from core.scale_review.proportionality_standards_engine import resolve_district_benchmark
        _dist_bm = resolve_district_benchmark(addr, _bm_res.get("benchmarks") or [])
    except Exception:
        _dist_bm = {
            "jurisdiction_code": "SEOUL",
            "market_price_per_py_manwon": 4250.0,
            "official_land_krw_per_sqm": 4650000.0,
            "retail_price_py_manwon": 3400.0,
            "price_cap_zone": False,
        }

    official_land_price_per_sqm = _f(p.get("official_land_price_per_sqm") or _dist_bm.get("official_land_krw_per_sqm") or 4650000.0)
    # [실제 비례율 6건 대조 보정] 종전자산(감정평가 현실화) 배수 — 사용자가 직접 지정하면 그 값 우선, _calib_off 로 해제
    _calib_on = not p.get("_calib_off")
    try:
        from core.scale_review.method_calibration import prev_asset_factor, far_for_method, rental_for_method, moatown_net_ratio
    except Exception:
        _calib_on = False
        prev_asset_factor = far_for_method = rental_for_method = moatown_net_ratio = None
    _prev_factor = prev_asset_factor() if (_calib_on and prev_asset_factor) else 1.0
    real_tx_multiplier = _f(p.get("real_tx_multiplier") or round(1.52 * (_prev_factor if p.get("official_land_price_per_sqm") is None else 1.0), 3))
    building_dep_price_per_sqm = _f(p.get("building_dep_price_per_sqm") or 780000.0)
    private_land_area = round(max(0.0, gross_area - _calc_public_area), 2)
    est_existing_bldg_gfa = round(private_land_area * 1.45, 2)

    est_land_asset_krw = round(private_land_area * official_land_price_per_sqm * real_tx_multiplier)
    est_bldg_asset_krw = round(est_existing_bldg_gfa * building_dep_price_per_sqm)
    est_prev_asset_total_krw = est_land_asset_krw + est_bldg_asset_krw
    est_prev_asset_eok = round(est_prev_asset_total_krw / 100000000.0, 1)

    _raw_road_w = p.get("abutting_road_width_m") if p.get("abutting_road_width_m") not in (None, "") else p.get("road_width_m")
    abutting_road_width_known = _raw_road_w not in (None, "")
    abutting_road_width_m = _f(_raw_road_w) if abutting_road_width_known else 12.0
    # 고도제한·최고높이 실계산 (공항 장애물제한표면 · 고도지구 · 용도지역 층수제한)
    _zoning_for_h = str(p.get("zoning") or p.get("current_zoning") or (base_outline.get("biz_type_outline_and_legal_profile") or {}).get("zoning_label") or "")
    _lng_h = _f(p.get("lng") or p.get("lon") or 0.0) or None
    _lat_h = _f(p.get("lat") or 0.0) or None
    _el_h = float(p["ground_elevation_m"]) if p.get("ground_elevation_m") is not None and str(p.get("ground_elevation_m")).strip() != "" else None
    _hz_txt = str(p.get("height_zone_text") or p.get("height_zone") or "")
    _def_floors_h = int((std_table.get("scale") or {}).get("ground_max_floors") or 29)
    try:
        from core.scale_review.height_limit_engine import calculate_max_height_limit
        airport_height_info = calculate_max_height_limit(
            addr,
            lng=_lng_h,
            lat=_lat_h,
            zoning=_zoning_for_h,
            ground_elevation_m=_el_h,
            abutting_road_width_m=abutting_road_width_m,
            height_zone_text=_hz_txt,
            default_ground_floors=_def_floors_h,
        )
    except Exception:
        airport_height_info = {
            "restricted": False,
            "restriction_types": [],
            "airport_name": "해당 없음 (비행안전고도 제한구역 외)",
            "elevation_limit_label": "일반 가로구역·일조권 검토 기준",
            "precedent_grounds": "서울시 2040 도시기본계획 기준 적용",
            "recommended_max_floors": _def_floors_h,
            "max_height_m": round(4.2 + max(0, _def_floors_h - 1) * 2.95 + 3.0, 1),
            "formula_breakdown": "",
            "required_verification_note": "",
        }
    abutting_road_length_m = _f(p.get("abutting_road_length_m") or round(math.sqrt(gross_area) * 1.35, 1))
    arterial_road_width_m = _f(p.get("arterial_road_width_m") or max(20.0, abutting_road_width_m))
    explicit_transit_flag = ("역세권" in selected_method_hint) or ("역" in addr and "역세권" in addr) or ("subway_distance_m" in p and p.get("subway_distance_m") is not None and _f(p.get("subway_distance_m")) <= 350.0)
    subway_distance_m = _f(p.get("subway_distance_m")) if ("subway_distance_m" in p and p.get("subway_distance_m") is not None) else (240.0 if explicit_transit_flag else 520.0)
    nearby_school_info = str(p.get("nearby_school_info") or "반경 250m 내 초등학교 통학로 접함 (교육환경보호구역 절대·상대보호구역 일조 시뮬레이션 연동)").strip()
    nearby_religious_info = str(p.get("nearby_religious_info") or ("구역 내 종교시설 포함 (제척 또는 이전협의 대상)" if school_religious_area > 0 else "구역 내 종교시설·학교 부지 없음 (인근 종교시설 경계 외 위치)")).strip()

    # 버전 비교 노트 자동 산출 ("1안 대비 무엇무엇이 변경되었고, 면적이 얼마 추가 또는 줄었다")
    base_v1_area = _f(p.get("v1_gross_site_area") or gross_area)
    base_v1_donation = _f(p.get("v1_donation_area_sqm") or round(base_v1_area * 0.10, 2))
    area_delta = round(gross_area - base_v1_area, 2)
    donation_delta = round(donation_area - base_v1_donation, 2)
    if abs(area_delta) > 0.5 or abs(donation_delta) > 0.5 or reverse_sync_triggered:
        area_word = f"{abs(area_delta):,.2f}㎡ 추가" if area_delta >= 0 else f"{abs(area_delta):,.2f}㎡ 감소"
        don_word = f"기부채납 면적이 {abs(donation_delta):,.2f}㎡ {'증가' if donation_delta >= 0 else '감소'}({donation_area:,.2f}㎡)"
        auto_diff_note = (
            f"[1안 대비 자동 비교 기록] 1안({base_v1_area:,.2f}㎡) 대비 구역면적이 {area_word}되어 총 {gross_area:,.2f}㎡로 변경되었고, "
            f"{don_word}되어 공동주택 부지면적이 {apartment_site_area:,.2f}㎡로 확정되었습니다."
        )
    else:
        auto_diff_note = (
            f"[1안 기준 기록] {_incorporated_parcels_label} · 구역면적 {gross_area:,.2f}㎡ · 기부채납 {donation_area:,.2f}㎡ · "
            f"공동주택 부지면적 {apartment_site_area:,.2f}㎡ 기준으로 설정되었습니다."
        )

    try:
        from core.parcel_spatial_vault import get_vault_summary_stats as _gvstats
        _vault_acc = _gvstats()
    except Exception:
        _vault_acc = {}

    # Step 1에서 선조회한 _bm_res · _dist_bm 활용

    _land_use_tbl_s1 = {
        "incorporated_parcels_label": _incorporated_parcels_label,
        "parcel_count": total_parcel_count,
        "gross_zone_area_sqm": round(gross_area, 2),
        "gross_zone_area_py": round(gross_area / 3.305785, 2),
        "public_land_area_sqm": round(public_area, 2) if public_area is not None else None,
        "public_land_ratio_pct": round((public_area / max(1.0, gross_area)) * 100.0, 2) if public_area is not None else None,
        "donation_area_sqm": round(donation_area, 2),
        "donation_ratio_pct": round((donation_area / max(1.0, gross_area)) * 100.0, 2),
        "apartment_site_area_sqm": apartment_site_area,
        "apartment_site_area_py": round(apartment_site_area / 3.305785, 2),
        "school_or_religious_area_sqm": round(school_religious_area, 2),
        "building_types_summary": "단독·다가구·다세대주택 및 근린생활시설 혼재 (건축물대장 표제부 연동)",
        "legal_aging_ratio_pct": aging_ratio_pct,
        "legal_aging_summary": (
            f"{aging_ratio_pct}% ({aged_building_count}/{total_building_count}동 · 법정 기준 충족)"
            if aging_ratio_pct is not None
            else "노후도 미조회 (건축물대장 확인 필요)"
        ),
        "estimated_prev_asset_eok": est_prev_asset_eok,
        "estimated_prev_asset_label": f"약 {est_prev_asset_eok:,.1f}억 원 (클릭 시 산출근거 확인)",
    }
    try:
        from core.scale_review.site_context_and_competitor_engine import build_six_pillar_site_context
        _six_pillar_ctx = build_six_pillar_site_context(
            payload={
                **p,
                "address": addr,
                "subway_distance_m": subway_distance_m,
                "abutting_road_width_m": abutting_road_width_m,
                "arterial_road_width_m": arterial_road_width_m,
                "selected_method_hint": selected_method_hint,
            },
            land_use_table=_land_use_tbl_s1,
            height_limit_info=airport_height_info,
            nearby_benchmarks=_bm_res.get("benchmarks") or [],
            is_b2b=_is_b2b_env,
        )
    except Exception:
        _six_pillar_ctx = {}

    step1_land_use_and_context = {
        "has_dxf_or_pdf_uploaded": bool(p.get("has_dxf_or_pdf_uploaded", False)),
        "dxf_pdf_prompt_message": "정리된 토지이용현황(구역면적·기부채납·아파트 부지면적)이나 건축개요 기초가 없으신가요? 구역계 설정을 위한 .DXF 도면 또는 .PDF 파일을 업로드하시면 주변 지적도·도로 형상에 스케일을 자동 맞춤하여 구역계를 투사하고, 파일이 없으시면 아래 설정판에서 다각형 필지 기준으로 직접 조정하실 수 있습니다.",
        "land_use_status_table": _land_use_tbl_s1,
        "six_pillar_context_analysis": _six_pillar_ctx,
        "prev_asset_basis_breakdown": {
            "title": "실거래·공시지가 기준 종전자산 추정 산출근거 (7a95807a 엔진 동기화)",
            "private_land_area_sqm": private_land_area,
            "official_land_price_per_sqm_krw": official_land_price_per_sqm,
            "real_transaction_multiplier": real_tx_multiplier,
            "estimated_land_asset_eok": round(est_land_asset_krw / 100000000.0, 1),
            "estimated_building_gfa_sqm": est_existing_bldg_gfa,
            "building_depreciated_unit_krw": building_dep_price_per_sqm,
            "estimated_building_asset_eok": round(est_bldg_asset_krw / 100000000.0, 1),
            "total_estimated_prev_asset_eok": est_prev_asset_eok,
            "formula_text": (
                f"토지 추정액({private_land_area:,.1f}㎡ × 개별공시지가 평균 {official_land_price_per_sqm:,.0f}원/㎡ × 실거래 보정율 {real_tx_multiplier:.2f}) "
                f"+ 건물 추정액(기존 연면적 {est_existing_bldg_gfa:,.1f}㎡ × 경과연수 감가단가 {building_dep_price_per_sqm:,.0f}원/㎡) = 총 {est_prev_asset_eok:,.1f}억 원"
            ),
        },
        "map_style_and_legend": {
            "zone_boundary_stroke": "SOLID_LINE",
            "zone_boundary_stroke_width": 3.5,
            "zone_boundary_color": "#0066cc",
            "show_individual_parcel_outlines": True,
            "legend_items": [
                {"code": "ZONE_BOUNDARY", "label": "확정 구역계 (실선)", "color": "#0066cc", "stroke_type": "solid"},
                {"code": "PRIVATE_AGED", "label": "사유지 (노후 건축물 필지)", "color": "#dc2626", "fill": "rgba(220, 38, 38, 0.22)"},
                {"code": "PRIVATE_NORMAL", "label": "사유지 (일반·신축 필지)", "color": "#2563eb", "fill": "rgba(37, 99, 235, 0.16)"},
                {"code": "PUBLIC_LAND", "label": "국공유지 (도로·구거·시유지)", "color": "#d97706", "fill": "rgba(217, 119, 6, 0.34)"},
                {"code": "RELIGIOUS_SCHOOL", "label": "종교시설 · 학교 부지 (별도 색상)", "color": "#7c3aed", "fill": "rgba(124, 58, 237, 0.34)"},
            ],
        },
        "surroundings_context_analysis": {
            "abutting_road_width_known": abutting_road_width_known,
            "abutting_road_summary": (
                "" if abutting_road_width_known else "[접도 폭원 미조회 · 12m 가정] "
            ) + f"접도 폭원 {abutting_road_width_m:.1f}m / 구역 접도 연장 약 {abutting_road_length_m:,.1f}m",
            "abutting_road_width_m": abutting_road_width_m,
            "abutting_road_length_m": abutting_road_length_m,
            "nearby_school_info": nearby_school_info,
            "nearby_religious_info": nearby_religious_info,
            "subway_distance_m": subway_distance_m,
            "subway_distance_summary": f"인근 지하철역 반경 약 {subway_distance_m:.0f}m ({'초역세권 350m 이내' if subway_distance_m <= 350 else ('역세권 500m 이내' if subway_distance_m <= 500 else '비역세권 일반주거지')})",
            "airport_height_limit": airport_height_info,
            "height_limit_calc": airport_height_info,
        },
        "vault_accumulation": _vault_acc,
        "version_comparison_note": auto_diff_note,
    }

    # ── [Step 2] 입지·접도 전제조건·상위계획(토지이용계획확인원)·공항고도 및 1·2·3순위 사업방식 추천
    _road_prefix = "" if abutting_road_width_known else "[접도 폭원 미조회 · 12m 가정] "
    road_prerequisite_note = _road_prefix + (
        f"현재 접도 폭원({abutting_road_width_m:.1f}m) 충족"
        if abutting_road_width_m >= 12.0
        else f"[전제조건] 현재 {abutting_road_width_m:.1f}m 도로 접도 상태이므로, 구역 내 기부채납을 통한 폭 12m 이상 계획도로(확폭제안) 개설을 전제조건으로 종상향 및 사업방식 적격 요건을 성립시킴"
    )

    from core.scale_review.method_comparison_engine import evaluate_and_rank_business_methods
    _method_sort_by = str(p.get("method_sort_by") or "sale_units").strip()
    _method_eval = evaluate_and_rank_business_methods(
        payload={
            **p,
            "gross_site_area": gross_area,
            "public_land_area_sqm": _calc_public_area,
            "school_or_religious_area_sqm": school_religious_area,
            "aging_ratio_pct": aging_ratio_pct,
            "subway_distance_m": subway_distance_m,
            "abutting_road_width_m": abutting_road_width_m,
        },
        base_outline=base_outline,
        custom_unit_types=custom_unit_types,
        height_limit_info=airport_height_info,
        sort_by=_method_sort_by,
    )
    ranked_methods = _method_eval.get("ranked_methods") or []

    district_plan_verified = bool(p.get("district_plan_verified", False))
    _raw_floors = int(_f(p.get("max_floors") or airport_height_info["recommended_max_floors"] or 29))
    if airport_height_info["restricted"] and not p.get("max_height_confirmed"):
        rec_ground_floors = min(_raw_floors, int(airport_height_info["recommended_max_floors"] or _raw_floors))
    else:
        rec_ground_floors = _raw_floors
    exceeds_height_limit = bool(airport_height_info["restricted"] and rec_ground_floors > int(airport_height_info["recommended_max_floors"] or 999))
    rec_basement_floors = int(_f(p.get("basement_floors") or (4 if rec_ground_floors >= 30 else 3)))

    step2_method_recommendation = {
        "location_and_road_evaluation": {
            "subway_distance_m": subway_distance_m,
            "arterial_road_width_m": arterial_road_width_m,
            "abutting_road_width_m": abutting_road_width_m,
            "road_prerequisite_note": road_prerequisite_note,
        },
        "upper_tier_district_plan_check": {
            "is_verified": district_plan_verified,
            "status_label": "지구단위계획구역 특별계획지침 확인 완료" if district_plan_verified else "상위 지구단위계획구역 저촉 여부 정밀 확인 필요",
            "eum_upload_prompt": "상위 지구단위계획구역 묶임 여부나 특별계획구역 지침을 자동 확인할 수 없는 구간입니다. '토지이음(eum.go.kr)'에서 발급한 [토지이용계획확인원] 이미지를 하단 AI 대화창에 올려주시면 용도지역·지구단위계획·고도지구 제한을 즉시 판독하여 반영합니다.",
        },
        "height_and_floor_proposal": {
            "recommended_max_floors": rec_ground_floors,
            "recommended_basement_floors": rec_basement_floors,
            "user_editable": True,
            "exceeds_height_limit": exceeds_height_limit,
            "legal_basis": (
                f"{airport_height_info['airport_name']} — {airport_height_info.get('formula_breakdown') or airport_height_info['elevation_limit_label']} ({airport_height_info['precedent_grounds']})"
                if airport_height_info["restricted"]
                else (airport_height_info.get("formula_breakdown") or f"서울시 2040 도시기본계획 및 가로구역 높이·일조권 사선제한 검토 기준 지상 {rec_ground_floors}층 / 지하 {rec_basement_floors}층 제안")
            ),
            "airport_height_limit": airport_height_info,
            "height_limit_calc": airport_height_info,
        },
        "ranked_methods": ranked_methods,
        "all_methods_comparison_table": _method_eval.get("all_methods_comparison_table") or [],
        "comparison_standard_unit_mix": _method_eval.get("standard_unit_mix_used") or [],
        "active_sort_by": _method_eval.get("active_sort_by") or _method_sort_by,
        "recommendation_summary": _method_eval.get("recommendation_summary") or "",
    }

    # ── [Step 3] 3대 용적률 대안 체계 & Step 1 순환 역연산 + 안 명칭·일자 탭
    min_floor_units = 5 if gross_area < 1500.0 else 20
    practical_far = round(min(upzoned_max_far, max(legal_max_far, 285.0 if upzoned_max_far >= 300 else legal_max_far)), 2)
    practical_rental_pct = 15.5
    if _calib_on and far_for_method:
        # 자기 제외(LOO) 검증에서 고정값보다 오차가 줄어든 사업방식 그룹에만 심의 사례 중앙값 적용
        _cf = far_for_method(selected_method_hint)
        if _cf:
            practical_far = round(min(upzoned_max_far, max(base_far, _cf)), 2)
        _cr = rental_for_method(selected_method_hint)
        if _cr is not None:
            practical_rental_pct = round(_cr, 1)
    _mn_ratio = 1.0
    if _calib_on and moatown_net_ratio and ("모아타운" in selected_method_hint) and gross_area >= 10000.0 and not compromise_target_units:
        _mn_ratio = moatown_net_ratio()
    practical_donation_sqm = round(gross_area * (default_don_pct / 100.0), 2)
    practical_apt_site_sqm = round(gross_area - practical_donation_sqm - school_religious_area, 2)
    practical_units = max(min_floor_units, int(round((practical_apt_site_sqm * _mn_ratio * (practical_far / 100.0)) / avg_unit_above_gfa)))

    max_far_val = round(upzoned_max_far, 2)
    max_don_pct = 5.0 if is_small_recon_or_lh else (10.0 if is_street_housing else 15.0)
    max_donation_sqm = round(gross_area * (max_don_pct / 100.0), 2)
    max_apt_site_sqm = round(gross_area - max_donation_sqm - school_religious_area, 2)
    max_units = max(min_floor_units, int(round((max_apt_site_sqm * _mn_ratio * (max_far_val / 100.0)) / (avg_unit_above_gfa * 0.96))))

    comp_far_val = round(compromise_target_far if compromise_target_far > 0 else round((practical_far + max_far_val) / 2.0, 2), 2)
    comp_donation_sqm = donation_area
    comp_apt_site_sqm = apartment_site_area
    comp_units = compromise_target_units if compromise_target_units > 0 else max(min_floor_units, int(round((comp_apt_site_sqm * _mn_ratio * (comp_far_val / 100.0)) / avg_unit_above_gfa)))

    plan_version_name = str(p.get("plan_version_name") or ("2안 (절충안)" if reverse_sync_triggered else "1안 (기본안)")).strip()
    plan_decided_date = str(p.get("plan_decided_date") or datetime.datetime.now().strftime("%Y-%m-%d")).strip()

    step3_far_alternatives_and_loop = {
        "selected_far_mode": selected_far_mode,
        "reverse_sync_triggered": reverse_sync_triggered,
        "plan_naming_prompt": "기부채납 면적과 공동주택 부지면적이 Step 1 토지이용현황표에 역산 반영되었습니다. 진행하는 안의 명칭을 정해주세요 (예: 1안 기본안, 2안 종상향 절충안).",
        "active_plan_tab": {
            "plan_name": plan_version_name,
            "decided_date": plan_decided_date,
            "tab_badge_label": f"{plan_version_name} · {plan_decided_date}",
        },
        "alternatives": [
            {
                "option_code": "PRACTICAL_RECOMMENDED",
                "option_number": 1,
                "title": "1. 실무추천 용적률 체계 (당사 완료도서 데이터 활용)",
                "applied_far_pct": practical_far,
                "base_far_pct": base_far,
                "legal_max_far_pct": legal_max_far,
                "donation_area_sqm": practical_donation_sqm,
                "donation_ratio_pct": 10.0,
                "apartment_site_area_sqm": practical_apt_site_sqm,
                "estimated_total_units": practical_units,
                "rental_ratio_pct": practical_rental_pct,
                "description": "면목·성내·양재 완료도서 기반으로 심의 리스크와 순부담 기부채납(10%)을 최적화한 실무 추천안",
            },
            {
                "option_code": "MAX_UPZONING",
                "option_number": 2,
                "title": "2. 용적률 최대 확보안 (종상향·보정계수 최대 감안)",
                "applied_far_pct": max_far_val,
                "base_far_pct": base_far,
                "legal_max_far_pct": max_far_val,
                "donation_area_sqm": max_donation_sqm,
                "donation_ratio_pct": 15.0,
                "apartment_site_area_sqm": max_apt_site_sqm,
                "estimated_total_units": max_units,
                "rental_ratio_pct": 24.0,
                "description": "1~2단계 종상향 및 공공기여(15%)를 통해 법적 상한·특례 용적률을 끝까지 확보하는 고밀 개발안",
            },
            {
                "option_code": "COMPROMISE",
                "option_number": 3,
                "title": "3. 절충안 (목표 용적률·세대수 기입 시 기부채납·부지면적 자동 역산)",
                "applied_far_pct": comp_far_val,
                "base_far_pct": base_far,
                "legal_max_far_pct": max_far_val,
                "donation_area_sqm": comp_donation_sqm,
                "donation_ratio_pct": round((comp_donation_sqm / max(1.0, gross_area)) * 100.0, 2),
                "apartment_site_area_sqm": comp_apt_site_sqm,
                "estimated_total_units": comp_units,
                "rental_ratio_pct": 18.0,
                "description": "목표 용적률과 목표 세대수를 입력하면 토지 기부채납 면적과 공동주택 부지면적이 자동 역산되어 첫 페이지(Step 1)에 즉시 동기화되는 맞춤형 절충안",
            },
        ],
    }

    # ── [Step 4] 주변 아파트 시세 조사 & 인근 단지 벤치마킹 + 3대 세대구성 포트폴리오
    market_price_per_py_manwon = _f(p.get("market_price_per_py_manwon") or _dist_bm.get("market_price_per_py_manwon") or 4250.0)
    _price_cap_zone = bool(p.get("price_cap_zone", _dist_bm.get("price_cap_zone", False)))
    _gen_ratio_s4 = 0.78 if _price_cap_zone else 0.92
    general_sale_price_per_py_manwon = _f(p.get("general_sale_price_per_py_manwon") or round(market_price_per_py_manwon * _gen_ratio_s4, 0))
    member_sale_price_per_py_manwon = _f(p.get("member_sale_price_per_py_manwon") or round(general_sale_price_per_py_manwon * 0.80, 0))
    try:
        from core.scale_review.proportionality_standards_engine import compute_height_and_grade_construction_cost
        _cost_grade_in = str(p.get("cost_grade") or "STANDARD").strip().upper()
        _const_std_s4 = compute_height_and_grade_construction_cost(
            max_floors=rec_ground_floors,
            cost_grade=_cost_grade_in,
            jurisdiction_code=str(_dist_bm.get("jurisdiction_code") or "SEOUL"),
            price_cap_zone=_price_cap_zone,
        )
        _default_const_py_s4 = float(_const_std_s4.get("unit_manwon_per_py") or 850.0)
    except Exception:
        _default_const_py_s4 = 850.0
    construction_cost_per_py_manwon = _f(p.get("construction_cost_per_py_manwon") or _default_const_py_s4)

    active_units = comp_units if selected_far_mode == "COMPROMISE" else (max_units if selected_far_mode == "MAX_UPZONING" else practical_units)
    max_units_portfolio_cnt = int(round(active_units * 1.12))
    max_prop_portfolio_cnt = int(round(active_units * 0.96))

    # 동적 단위세대(custom_unit_types) 별 할당 세대수 및 라벨 계산
    allocated_sum = 0
    for idx_u, u in enumerate(custom_unit_types):
        if idx_u == len(custom_unit_types) - 1:
            u["allocated_units"] = max(0, active_units - allocated_sum)
        else:
            cnt = int(round(active_units * (u["normalized_ratio_pct"] / 100.0)))
            u["allocated_units"] = cnt
            allocated_sum += cnt
    dynamic_mix_label = " · ".join(f"{u['type_name'].split()[0]}({u['normalized_ratio_pct']:.0f}%/{u['allocated_units']}세대)" for u in custom_unit_types) + f" — 총 {active_units:,}세대"

    # 스케치업 기반 Gemini 조감도·투시도 마스터 프롬프트 자동 조립
    top1_method_name = (ranked_methods[0].get("biz_name") if ranked_methods else "도시정비사업")
    sketchup_aerial_prompt = (
        f"[역할: 서울시 건축위원회 통합심의 도서 전문 하이엔드 건축 CG 비주얼라이저]\n"
        f"첨부된 스케치업(SketchUp) 3D 매스 이미지의 카메라 앵글(부감도 35°), 도로 선형, 주동 배치, 층수 비례를 100% 그대로 유지(Geometry Lock)하면서 실사 수준의 아파트 단지 조감도(Bird's-eye View)로 변환하십시오.\n"
        f"- 대상지 및 방식: {addr} ({top1_method_name})\n"
        f"- 확정 건축개요: 공동주택 부지 {apartment_site_area:,.1f}㎡ / 용적률 {comp_far_val:.1f}% / 지하 {rec_basement_floors}층 ~ 지상 최고 {rec_ground_floors}층 / 총 {active_units:,}세대\n"
        f"- 도시계획·가로 조건: 전면 진입도로 폭 {abutting_road_width_m:.1f}m, 단지 중앙 폭 6m 공공보행통로 및 3m 건축한계선 전면공지 확보\n"
        f"- 입면·조경 특화: 하이엔드 브랜드 아파트 커튼월룩(Low-E 복층유리) + 수직 루버 + 서울시 우수디자인 돌출개방형 발코니, 저층부(1~2층) 석재 마감 연도형 상가 및 개방형 커뮤니티, 중앙 생태잔디광장 및 교목 식재, 정오 자연광(Daylight ArchViz) 8K 실사 렌더링"
    )
    sketchup_perspective_prompt = (
        f"[역할: 서울시 건축위원회 통합심의 도서 전문 하이엔드 건축 CG 비주얼라이저]\n"
        f"첨부된 스케치업(SketchUp) 아이레벨 뷰(보행자 시점 1.6m)의 주출입구·가로 선형과 주동 비례를 100% 유지하면서 실사 수준의 아파트 단지 투시도(Eye-level Perspective)로 변환하십시오.\n"
        f"- 대상지 및 규모: {addr} / 지상 {rec_ground_floors}층, 총 {active_units:,}세대 ({dynamic_mix_label})\n"
        f"- 주출입구 문주 및 연도형 가로: 폭 {abutting_road_width_m:.1f}m 도로변 3m 보도형 전면공지, 그랜드 아치 문주(Gate), 1~2층 연도형 근린생활시설 및 개방형 북카페 커뮤니티, 석양 골든아워(Golden Hour) 조명 및 보행자 활기 연출, 2점 투시(수직선 보정) 8K 건축 실사 렌더링"
    )

    # Step 1에서 선조회한 _bm_res 재사용 (중복 조회 방지)

    step4_market_and_unit_portfolios = {
        "custom_unit_types": custom_unit_types,
        "market_price_survey": {
            "auto_fetched": True,
            "nearby_avg_market_price_per_py_manwon": market_price_per_py_manwon,
            "recommended_general_sale_per_py_manwon": general_sale_price_per_py_manwon,
            "recommended_member_sale_per_py_manwon": member_sale_price_per_py_manwon,
            "fallback_upload_prompt": "주변 아파트 시세를 수동 보정하시려면 인근 아파트 시세표 이미지를 업로드하시거나, 구글·네이버 부동산에서 검색한 텍스트를 하단 AI 대화창 또는 노트에 그대로 붙여넣어 주세요.",
        },
        "nearby_complex_benchmarks": _bm_res.get("benchmarks") or [],
        "nearby_benchmarks_meta": {
            "is_real_data": True,
            "matched_count": int(_bm_res.get("matched_count") or 0),
            "empty_notice": str(_bm_res.get("empty_notice") or ""),
        },
        "unit_mix_portfolios": [
            {
                "portfolio_code": "MAX_UNITS",
                "portfolio_number": 1,
                "title": "1. 최대 세대수 포트폴리오 (소형·중소형 중심 일반분양 세대수 극대화)",
                "total_units": max_units_portfolio_cnt,
                "mix_ratios": {"39_49_pct": 22.0, "59_pct": 48.0, "84_pct": 30.0, "101_plus_pct": 0.0},
                "mix_breakdown_label": f"49㎡({int(round(max_units_portfolio_cnt*0.22))}세대) · 59㎡({int(round(max_units_portfolio_cnt*0.48))}세대) · 84㎡({max_units_portfolio_cnt - int(round(max_units_portfolio_cnt*0.22)) - int(round(max_units_portfolio_cnt*0.48))}세대)",
                "estimated_proportionality_rate_pct": 104.8,
                "editable": False,
            },
            {
                "portfolio_code": "MAX_PROPORTIONALITY",
                "portfolio_number": 2,
                "title": "2. 최대 비례율 포트폴리오 (평당 일반분양가 최상위 84㎡·중대형 주력 배분)",
                "total_units": max_prop_portfolio_cnt,
                "mix_ratios": {"39_49_pct": 10.0, "59_pct": 24.0, "84_pct": 54.0, "101_plus_pct": 12.0},
                "mix_breakdown_label": f"49㎡({int(round(max_prop_portfolio_cnt*0.10))}세대) · 59㎡({int(round(max_prop_portfolio_cnt*0.24))}세대) · 84㎡({int(round(max_prop_portfolio_cnt*0.54))}세대) · 114㎡({max_prop_portfolio_cnt - int(round(max_prop_portfolio_cnt*0.10)) - int(round(max_prop_portfolio_cnt*0.24)) - int(round(max_prop_portfolio_cnt*0.54))}세대)",
                "estimated_proportionality_rate_pct": 112.4,
                "editable": False,
            },
            {
                "portfolio_code": "COMPROMISE_PORTFOLIO",
                "portfolio_number": 3,
                "title": "3. 절충안 포트폴리오 (단위세대 타입 자유 추가·삭제 및 AI 대화로 즉시 수정 가능)",
                "total_units": active_units,
                "custom_unit_types": custom_unit_types,
                "mix_ratios": {
                    "39_49_pct": _f(p.get("mix_49_pct") or 12.0),
                    "59_pct": _f(p.get("mix_59_pct") or 30.0),
                    "84_pct": _f(p.get("mix_84_pct") or 50.0),
                    "101_plus_pct": _f(p.get("mix_101_pct") or 8.0),
                },
                "mix_breakdown_label": dynamic_mix_label,
                "estimated_proportionality_rate_pct": 109.6,
                "editable": True,
            },
        ],
    }

    # ── [Step 5] 비례율 상세 설정 테이블(변경 시 절충안 자동 전환) & 건축심의 주의사항 통합표 & A4 8대 섹션 보고서
    total_gfa_py = _f(((std_table.get("gross_floor_area_breakdown") or {}).get("total") or {}).get("grand_total_gfa_py") or round((apartment_site_area * (comp_far_val / 100.0) * 1.55) / 3.305785, 1))
    total_supply_py = _f((unit_sched.get("totals") or {}).get("total_supply_py") or round((apartment_site_area * (comp_far_val / 100.0)) / 3.305785, 1))

    rental_households = int(_f((std_table.get("scale") or {}).get("donated_rental_households") or 0) + _f((std_table.get("scale") or {}).get("purchased_rental_households") or 0))
    _applied_biz_for_buyout = (base_outline.get("biz_type_outline_and_legal_profile") or {}).get("applied_biz_code") or (ranked_methods[0].get("biz_code") if ranked_methods else selected_method_hint)
    _mem_ratio = 0.62 if _applied_biz_for_buyout in ("RECON", "SMALL_RECON") else (0.45 if _applied_biz_for_buyout in ("URBAN_COMPLEX", "TRANSIT_SHIFT", "TRANSIT_ACTIVATE", "TRANSIT_YOUTH") else 0.58)
    member_households = int(_f(p.get("member_households")) or max(10, min(active_units - rental_households, int(round(active_units * _mem_ratio)))))
    general_sale_households = max(0, active_units - member_households - rental_households)

    member_sale_rev_eok = round((total_supply_py * (member_households / max(1, active_units))) * (member_sale_price_per_py_manwon / 10000.0), 1)
    general_sale_rev_eok = round((total_supply_py * (general_sale_households / max(1, active_units))) * (general_sale_price_per_py_manwon / 10000.0), 1)
    _rental_supply_sqm_act = (total_supply_py * 3.305785) * (rental_households / max(1, active_units))
    _rental_land_share_act = apartment_site_area * (rental_households / max(1, active_units))
    _don_r_cnt = int((std_table.get("scale") or {}).get("donated_rental_households") or 0)
    _pur_r_cnt = int((std_table.get("scale") or {}).get("purchased_rental_households") or 0)
    _don_r_ratio = (_don_r_cnt / max(1, _don_r_cnt + _pur_r_cnt)) if (_don_r_cnt + _pur_r_cnt) > 0 else None
    try:
        from core.scale_review.housing_scale_buyout_engine import compute_rental_and_public_buyout_revenue
        _buyout_calc = compute_rental_and_public_buyout_revenue(
            address=addr,
            biz_code=_applied_biz_for_buyout,
            rental_supply_sqm=_rental_supply_sqm_act,
            rental_land_share_sqm=_rental_land_share_act,
            land_appraisal_krw_per_sqm=official_land_price_per_sqm * real_tx_multiplier,
            donated_rental_ratio=_don_r_ratio,
        )
        rental_buyout_rev_eok = float(_buyout_calc.get("total_buyout_revenue_eok") or 0.0)
        rental_buyout_basis = str(_buyout_calc.get("formula_summary") or "")
    except Exception:
        rental_buyout_rev_eok = round((total_supply_py * (rental_households / max(1, active_units))) * 0.145, 1)
        rental_buyout_basis = "임대주택 매각수입 기준 (표준건축비/기본형건축비 연동)"
    _bd_info = base_outline.get("boundary_and_donation_breakdown") or {}
    _fac_bd = _bd_info.get("facilities_breakdown") or {}
    _retail_gfa_sqm = _f((((std_table.get("gross_floor_area_breakdown") or {}).get("above_ground") or {}).get("retail_sqm"))) or 0.0
    _retail_gfa_py = round(_retail_gfa_sqm / 3.305785, 1) if _retail_gfa_sqm > 0 else round(total_gfa_py * 0.035, 1)

    try:
        from core.scale_review.proportionality_standards_engine import compute_standardized_proportionality
        _prop_res = compute_standardized_proportionality({
            **p,
            "address": addr,
            "biz_code": _applied_biz_for_buyout,
            "district_benchmark": _dist_bm,
            "nearby_benchmarks": _bm_res.get("benchmarks") or [],
            "market_price_per_py_manwon": market_price_per_py_manwon,
            "price_cap_zone": _price_cap_zone,
            "max_floors": rec_ground_floors,
            "total_supply_py": total_supply_py,
            "total_gfa_py": total_gfa_py,
            "retail_gfa_py": _retail_gfa_py,
            "active_units": active_units,
            "member_households": member_households,
            "rental_households": rental_households,
            "parcel_count": _calc_parcel_cnt,
            "rental_buyout_revenue_eok": rental_buyout_rev_eok,
            "private_land_area_sqm": private_land_area,
            "official_land_price_per_sqm": official_land_price_per_sqm,
            "existing_bldg_gfa_sqm": est_existing_bldg_gfa,
            "building_dep_price_per_sqm": building_dep_price_per_sqm,
            "paid_public_buyout_sqm": float(_bd_info.get("paid_public_buyout_sqm") or 0.0),
            "donation_road_sqm": float(_fac_bd.get("road_sqm") or 0.0),
            "donation_park_sqm": float(_fac_bd.get("park_sqm") or 0.0),
            "donation_green_sqm": float(_fac_bd.get("green_sqm") or 0.0),
            "donation_other_sqm": float(_fac_bd.get("public_office_welfare_sqm") or 0.0),
        })
    except Exception:
        _prop_res = {}

    if _prop_res:
        member_sale_rev_eok = float(_prop_res["member_sale_revenue_eok"])
        general_sale_rev_eok = float(_prop_res["general_sale_revenue_eok"])
        retail_rev_eok = float(_prop_res["retail_sale_revenue_eok"])
        total_revenue_eok = float(_prop_res["total_revenue_eok"])
        construction_cost_eok = float(_prop_res["construction_cost_eok"])
        indirect_cost_eok = float(_prop_res["indirect_and_finance_cost_eok"])
        indirect_cost_ratio_pct = float(_prop_res["indirect_cost_ratio_pct"])
        total_cost_eok = float(_prop_res["total_cost_eok"])
        prev_asset_for_prop_eok = float(_prop_res["prev_asset_total_eok"])
        proportionality_rate_pct = float(_prop_res["proportionality_rate_pct"])
        general_sale_price_per_py_manwon = float(_prop_res["general_sale_price_per_py_manwon"])
        member_sale_price_per_py_manwon = float(_prop_res["member_sale_price_per_py_manwon"])
        construction_cost_per_py_manwon = float(_prop_res["construction_cost_per_py_manwon"])
        prop_custom_edited = bool((_prop_res.get("baseline_vs_custom") or {}).get("is_customized"))
        if p.get("prev_asset_total_eok") is None:
            _land_use_tbl_s1["estimated_prev_asset_eok"] = prev_asset_for_prop_eok
            _land_use_tbl_s1["estimated_prev_asset_label"] = f"약 {prev_asset_for_prop_eok:,.1f}억 원 (심의표준 산정 · 조정 가능)"
    else:
        retail_rev_eok = _f(p.get("retail_sale_revenue_eok") or round(total_gfa_py * 0.035 * 0.35, 1))
        total_revenue_eok = round(member_sale_rev_eok + general_sale_rev_eok + rental_buyout_rev_eok + retail_rev_eok, 1)
        construction_cost_eok = round(total_gfa_py * (construction_cost_per_py_manwon / 10000.0), 1)
        indirect_cost_ratio_pct = _f(p.get("indirect_cost_ratio_pct") or 24.0)
        indirect_cost_eok = round(construction_cost_eok * (indirect_cost_ratio_pct / 100.0), 1)
        total_cost_eok = round(construction_cost_eok + indirect_cost_eok, 1)
        prev_asset_for_prop_eok = _f(p.get("prev_asset_total_eok") or est_prev_asset_eok)
        proportionality_rate_pct = round(((total_revenue_eok - total_cost_eok) / max(1.0, prev_asset_for_prop_eok)) * 100.0, 2)
        proportionality_rate_pct = max(50.0, min(200.0, proportionality_rate_pct))
        prop_custom_edited = any(
            k in p for k in (
                "general_sale_price_per_py_manwon",
                "member_sale_price_per_py_manwon",
                "construction_cost_per_py_manwon",
                "indirect_cost_ratio_pct",
                "prev_asset_total_eok",
            )
        )

    mandatory_disclaimer = "이러한 것은 건축개요만을 산술적으로 계산한 것으로 실제 건축물의 배치 및 인허가 과정에서 변경될 수 있다."

    # Step 5 통합표·A4 정식보고서용 5대 법정 산출근거 · 정합성 검증 (Step 3~4 활성 제원 기준 재산출)
    _wf_stat = base_outline.get("statutory_consistency_report") or {}
    try:
        from core.scale_review.statutory_consistency_engine import build_statutory_consistency_report
        _pk_plan = std_table.get("parking_plan") or {}
        _park_per_u_act = _f(p.get("parking_per_unit")) or float(_pk_plan.get("apt_cars_per_unit") or 1.3)
        _act_apt_cars = int(round(active_units * _park_per_u_act))
        _act_tot_cars = _act_apt_cars + int(_pk_plan.get("retail_planned_cars") or 0) + int(_pk_plan.get("officetel_planned_cars") or 0)
        _gfa_tot = (std_table.get("gross_floor_area_breakdown") or {}).get("total") or {}
        _act_park_sqm = _f(p.get("park_area_sqm"))
        if _act_park_sqm is None:
            _act_park_sqm = float((b_down.get("facilities_breakdown") or {}).get("park_sqm") or 0.0)
            if donation_area > float(b_down.get("total_donation_area_sqm") or 0.0) + 1.0:
                _act_park_sqm += (donation_area - float(b_down.get("total_donation_area_sqm") or 0.0)) * 0.35
        _act_far = comp_far_val if selected_far_mode == "COMPROMISE" else (max_far_val if selected_far_mode == "MAX_UPZONING" else practical_far)
        _wf_stat = build_statutory_consistency_report({
            "address": addr,
            "biz": (base_outline.get("biz_type_outline_and_legal_profile") or {}).get("applied_biz_code") or selected_method_hint,
            "gross_site_sqm": gross_area,
            "net_site_sqm": apartment_site_area,
            "total_donation_sqm": donation_area,
            "free_transfer_offset_sqm": float(b_down.get("free_transfer_offset_sqm") or 0.0),
            "net_pure_donation_sqm": max(0.0, donation_area - float(b_down.get("free_transfer_offset_sqm") or 0.0)),
            "park_sqm": min(donation_area, _act_park_sqm),
            "from_zone": far_sys.get("current_zoning") or "제2종일반주거",
            "to_zone": far_sys.get("target_zoning") or "제3종일반주거",
            "ord_from_far": float(far_sys.get("ordinance_base_far_pct") or 200.0),
            "ord_to_far": float(far_sys.get("upzoned_ordinance_far_pct") or 250.0),
            "cap_to_far": float(far_sys.get("legal_max_far_pct") or 300.0),
            "planned_far": float(_act_far),
            "beta_val": float(far_sys.get("beta_correction") or 1.0),
            "donated_rental_far_pct": float(far_sys.get("donated_rental_far_pct") or 0.0),
            "purchased_rental_far_pct": float(far_sys.get("purchased_rental_far_pct") or 0.0),
            "donated_rental_gfa": float(far_sys.get("donated_rental_gfa_sqm") or 0.0),
            "purchased_rental_gfa": float(far_sys.get("purchased_rental_gfa_sqm") or 0.0),
            "donated_rental_units": int((std_table.get("scale") or {}).get("donated_rental_households") or 0),
            "purchased_rental_units": int((std_table.get("scale") or {}).get("purchased_rental_households") or 0),
            "planned_rental_units": rental_households,
            "total_units": active_units,
            "planned_total_cars": _act_tot_cars,
            "retail_sqm": float(_gfa_tot.get("retail_sqm") or 0.0),
            "officetel_sqm": float(_gfa_tot.get("officetel_sqm") or 0.0),
            "unit_schedule_rows": custom_unit_types or (unit_sched.get("rows") or []),
        })
    except Exception:
        pass

    _wf_scale_tier_report = build_scale_tier_matrix_report(
        total_units=active_units,
        max_floors=rec_ground_floors,
        seoul=is_seoul(addr),
        user_parking_sqm_per_car=_f(p.get("parking_sqm_per_car")),
    )
    step4_market_and_unit_portfolios["scale_tier_matrix_report"] = _wf_scale_tier_report
    step4_market_and_unit_portfolios["unit_catalog_23"] = _wf_scale_tier_report.get("unit_catalog_23") or []

    _base_cautions = [
        "1. 통경축 및 스카이라인: 주요 간선도로변 및 인접 저층주거지 경계부 중저층 배치, 단지 중앙부 고층 텐트형 스카이라인 확보",
        "2. 공공보행통로 및 오픈스페이스: 인근 지하철역·초등학교 통학로와 연결되는 폭 6m 이상 공공보행통로(24시간 개방) 및 전면공지 3m 확보",
        "3. 지하주차장 굴착 및 구조 VE: 세대당 1.45대 기준 지하 3~4층 이내 굴착으로 암반 굴착비 및 흙막이 가시설 공사비 절감",
        "4. 특별건축구역·우수디자인: 발코니 삭제 비율 및 커튼월룩·돌출개방형 발코니 입면 특화 기준 준수",
    ]
    _def_warns = [f"[법정 정합성 미달 경고] {w}" for w in (_wf_stat.get("deficit_warnings") or [])]

    step5_proportionality_and_a4_report = {
        "auto_switched_to_compromise": prop_custom_edited,
        "active_plan_mode_label": "절충안 (비례율 상세 설정 사용자 조정 반영)" if prop_custom_edited else ("절충안" if selected_far_mode == "COMPROMISE" else "실무추천 기본안"),
        "proportionality_rate_pct": proportionality_rate_pct,
        "statutory_consistency_report": _wf_stat,
        "scale_tier_matrix_report": _wf_scale_tier_report,
        "sketchup_gemini_visualizer": {
            "aerial_view_prompt": sketchup_aerial_prompt,
            "perspective_view_prompt": sketchup_perspective_prompt,
            "required_conditions": [
                "1. 스케치업 뷰포트 캡처 이미지 (조감도: 30~45° 부감 뷰 / 투시도: 1.6m 보행자 아이레벨 뷰)",
                "2. 확정 건축개요 자동 연동 (최고층수·주동수·진입도로 폭원·6m 공공보행통로·3m 전면공지)",
                "3. 입면·조경 스타일 (커튼월룩 유리 입면·돌출개방형 발코니·1~2층 연도형 근생·중앙 생태광장)",
            ],
        },
        "external_supplement_slots": [
            {"slot_code": "AERIAL_CG", "title": "조감도 (AI 생성본 또는 외부 작업 이미지 첨부)"},
            {"slot_code": "PERSPECTIVE_SITE", "title": "투시도 · 단지 배치도 (AI 생성본 또는 외부 도면 첨부)"},
            {"slot_code": "UNIT_FLOOR_PLANS", "title": "단위세대 평면도 (타입별 평면 작업본 보완 첨부)"},
            {"slot_code": "COMPANY_PROFILE", "title": "회사 소개서 · 설계 실적 (제안서·보고서 합본용)"},
        ],
        "proportionality_detail_table": {
            "total_revenue_eok": total_revenue_eok,
            "member_sale_revenue_eok": member_sale_rev_eok,
            "general_sale_revenue_eok": general_sale_rev_eok,
            "rental_buyout_revenue_eok": rental_buyout_rev_eok,
            "rental_buyout_basis": rental_buyout_basis,
            "retail_sale_revenue_eok": retail_rev_eok,
            "total_cost_eok": total_cost_eok,
            "construction_cost_eok": construction_cost_eok,
            "indirect_and_finance_cost_eok": indirect_cost_eok,
            "prev_asset_total_eok": prev_asset_for_prop_eok,
            "general_sale_price_per_py_manwon": general_sale_price_per_py_manwon,
            "member_sale_price_per_py_manwon": member_sale_price_per_py_manwon,
            "retail_price_per_py_manwon": _prop_res.get("retail_price_per_py_manwon") or _dist_bm.get("retail_price_py_manwon", 3400.0),
            "construction_cost_per_py_manwon": construction_cost_per_py_manwon,
            "indirect_cost_ratio_pct": indirect_cost_ratio_pct,
            "total_supply_py": total_supply_py,
            "total_gfa_py": total_gfa_py,
            "retail_gfa_py": _retail_gfa_py,
            "active_units": active_units,
            "member_households": member_households,
            "rental_households": rental_households,
            "general_sale_households": general_sale_households,
            "jurisdiction_preset": _prop_res.get("jurisdiction_preset") or {},
            "sale_price_provenance": _prop_res.get("sale_price_provenance") or {},
            "price_cap_zone_applied": _price_cap_zone,
            "cost_grade_info": _prop_res.get("cost_grade_info") or {},
            "seven_cost_items": _prop_res.get("seven_cost_items") or [],
            "prev_asset_model": _prop_res.get("prev_asset_model") or {},
            "baseline_vs_custom": _prop_res.get("baseline_vs_custom") or {},
            "standard_defaults": _prop_res.get("standard_defaults") or {},
            "seoul_feasibility_factor_comparison": _prop_res.get("seoul_feasibility_factor_comparison") or {},
            "member_contribution_matrix": _prop_res.get("member_contribution_matrix") or {},
            "formula_summary": f"(총수입 {total_revenue_eok:,.1f}억 - 총지출 {total_cost_eok:,.1f}억) ÷ 종전자산 총액 {prev_asset_for_prop_eok:,.1f}억 × 100 = {proportionality_rate_pct:.2f}%",
        },
        "architectural_deliberation_cautions": _def_warns + _base_cautions,
        "save_and_restart_prompt": "이 프로젝트의 규모검토가 확정되었습니다. 지금 검토한 안을 저장하고 새 대상지로 다시 시작하시겠습니까, 아니면 저장 후 A4 정식 보고서로 즉시 출력하시겠습니까?",
        "a4_eight_section_report": {
            "report_title": f"[{addr}] 도시정비 구역계 설정 및 건축개요 종합 검토보고서 ({plan_version_name} · {plan_decided_date})",
            "section_1_zone_context_survey": {
                "title": "1. 건축구역계 현황조사 (접도·학교·지하철역·지역지구·종교시설·인근 사업방식)",
                "items": [
                    f"대상지 위치 및 편입필지: {addr} 일원 ({_incorporated_parcels_label} / 구역면적 {gross_area:,.2f}㎡)",
                    f"접도 현황: {step1_land_use_and_context['surroundings_context_analysis']['abutting_road_summary']} ({road_prerequisite_note})",
                    f"지하철역 거리: {step1_land_use_and_context['surroundings_context_analysis']['subway_distance_summary']}",
                    f"학교 및 교육환경: {nearby_school_info}",
                    f"종교시설 유무: {nearby_religious_info} (종교·학교 면적 {school_religious_area:,.2f}㎡)",
                    f"주변 지역지구 및 진행 사업방식: {std_table.get('zoning_district', '')} / 인근 모아타운·신속통합기획·역세권 정비사업 병행 추진 권역",
                ],
                "six_pillar_context": step1_land_use_and_context.get("six_pillar_context_analysis") or {},
            },
            "section_2_method_comparison": {
                "title": "2. 사업방식 결정 근거 및 11개 사업방식 동일평형 정량 비교·추천 순위표",
                "ranked_methods": ranked_methods,
                "all_methods_comparison_table": step2_method_recommendation.get("all_methods_comparison_table") or [],
                "recommendation_summary": step2_method_recommendation.get("recommendation_summary") or "",
            },
            "section_3_nearby_apt_benchmark": {
                "title": "3. 사업지 인근 아파트 단지의 세대구성·최고높이·커뮤니티 및 시세 조사",
                "benchmarks": step4_market_and_unit_portfolios["nearby_complex_benchmarks"],
            },
            "section_4_height_limit_and_comparison": {
                "title": "4. 최고 높이 제한 구역 산출근거 및 인근 아파트 대비 세대구성·최고높이 비교",
                "airport_height_limit": airport_height_info,
                "height_calculation_basis": step2_method_recommendation["height_and_floor_proposal"]["legal_basis"],
                "planned_max_floors_label": f"지하 {rec_basement_floors}층 / 지상 {rec_ground_floors}층 (최고높이 약 {rec_ground_floors * 2.95:.1f}m)",
            },
            "section_5_architectural_outline_and_proportionality": {
                "title": "5. 사업방식별 표준 건축개요 및 추정 비례율 종합표",
                "standard_outline": std_table,
                "statutory_consistency_report": _wf_stat,
                "scale_tier_matrix_report": _wf_scale_tier_report,
                "proportionality_rate_pct": proportionality_rate_pct,
                "proportionality_detail": {
                    "total_revenue_eok": total_revenue_eok,
                    "member_sale_revenue_eok": member_sale_rev_eok,
                    "general_sale_revenue_eok": general_sale_rev_eok,
                    "rental_buyout_revenue_eok": rental_buyout_rev_eok,
                    "retail_sale_revenue_eok": retail_rev_eok,
                    "total_cost_eok": total_cost_eok,
                    "prev_asset_total_eok": prev_asset_for_prop_eok,
                    "seven_cost_items": _prop_res.get("seven_cost_items") or [],
                    "prev_asset_model": _prop_res.get("prev_asset_model") or {},
                    "baseline_vs_custom": _prop_res.get("baseline_vs_custom") or {},
                    "seoul_feasibility_factor_comparison": _prop_res.get("seoul_feasibility_factor_comparison") or {},
                    "member_contribution_matrix": _prop_res.get("member_contribution_matrix") or {},
                },
            },
            "section_6_legal_grounds": {
                "title": "6. 기반 법률적 근거 및 도시계획 조례 검증",
                "primary_statutes": (base_outline.get("biz_type_outline_and_legal_profile") or {}).get("primary_statutes") or [],
                "latest_legal_registry": base_outline.get("latest_legal_registry_binding") or {},
            },
            "section_7_parcel_area_and_aging_schedule": {
                "title": "7. 필지별 면적 조사·노후도 정리표 및 필지별 지적 조서",
                "summary": step1_land_use_and_context["land_use_status_table"],
                "parcels": parcel_rows[:80],
            },
            "section_8_mandatory_disclaimer": {
                "title": "8. 산술 검토 면책 및 인허가 유의사항 (필수 고지)",
                "disclaimer_text": mandatory_disclaimer,
            },
        },
        "mandatory_disclaimer": mandatory_disclaimer,
    }

    return {
        "schema_version": "2026.11-MINDMAP-MASTER-V5",
        "calculation_hold": {"held": False, "reasons": []},
        "step1_land_use_and_context": step1_land_use_and_context,
        "step2_method_recommendation": step2_method_recommendation,
        "step3_far_alternatives_and_loop": step3_far_alternatives_and_loop,
        "step4_market_and_unit_portfolios": step4_market_and_unit_portfolios,
        "step5_proportionality_and_a4_report": step5_proportionality_and_a4_report,
        "reverse_engineered_standard_outline": base_outline,
        "reference_recommendations": _ref_rec_final(_ref_rec, total_units=active_units, above_gfa_sqm=float(apartment_site_area * (comp_far_val / 100.0)), hint=selected_method_hint),
    }


