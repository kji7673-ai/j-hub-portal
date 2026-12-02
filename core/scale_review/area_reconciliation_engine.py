"""
[양대 플랫폼 100% 공통 · SHA-256 동일]
문서 면적 ↔ 지적(공부상) 면적 정합성 및 1.00% 비교가능성 게이트 엔진.

6대 상태 코드:
- PENDING: 필수 입력(기준 면적, 범위, 공부상 면적 등) 미확정으로 판정 보류
- CANDIDATE: 미정합/미확정 후보 구역계 상태
- NOT_COMPARABLE: 같은 계획안·지리적 범위·면적 항목 확인 불가로 1% 판정 보류
- COVERAGE_CONCERN: 타일 절단(300건 상한), 필지 누락·공백·중복 등 커버리지 결함
- ELIGIBLE: 비교 가능성 충족 및 차이율 <= 1.00% (경계선 유지 · 적용 면적 확인 가능)
- UNRESOLVED: 비교 가능성 충족하나 차이율 > 1.00% (재검토 필요)
"""
from decimal import Decimal, InvalidOperation
from typing import Any, Dict, Optional

STATUS_PENDING = "PENDING"
STATUS_CANDIDATE = "CANDIDATE"
STATUS_NOT_COMPARABLE = "NOT_COMPARABLE"
STATUS_COVERAGE_CONCERN = "COVERAGE_CONCERN"
STATUS_ELIGIBLE = "ELIGIBLE"
STATUS_UNRESOLVED = "UNRESOLVED"

ALL_STATUSES = (
    STATUS_PENDING,
    STATUS_CANDIDATE,
    STATUS_NOT_COMPARABLE,
    STATUS_COVERAGE_CONCERN,
    STATUS_ELIGIBLE,
    STATUS_UNRESOLVED,
)


def _to_decimal(val: Any) -> Optional[Decimal]:
    if val is None or isinstance(val, bool):
        return None
    try:
        d = Decimal(str(val).replace(",", "").strip())
        if not d.is_finite():
            return None
        return d
    except (InvalidOperation, ValueError, TypeError):
        return None


def reconcile(
    doc_value: Any,
    register_value: Any,
    context: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    """문서 면적(doc_value)과 공부상 면적(register_value)을 비교 가능성·커버리지 게이트와 함께 판정한다."""
    ctx = context if isinstance(context, dict) else {}
    doc_dec = _to_decimal(doc_value)
    reg_dec = _to_decimal(register_value)

    def _result(
        status: str,
        reason: str,
        rate_pct: Optional[float] = None,
        next_action: str = "",
        show_ratio: bool = False,
        formal_export_allowed: bool = False,
    ) -> Dict[str, Any]:
        return {
            "status": status,
            "reason": reason,
            "diff_rate_pct": rate_pct,
            "show_ratio": show_ratio,
            "doc_value_sqm": float(doc_dec) if doc_dec is not None else None,
            "register_value_sqm": float(reg_dec) if reg_dec is not None else None,
            "next_action": next_action,
            "formal_export_allowed": formal_export_allowed,
        }

    boundary_status = str(ctx.get("boundary_status") or "").strip().upper()
    if boundary_status in ("CANDIDATE_UNREGISTERED", "CANDIDATE", "UNCONFIRMED_BOUNDARY"):
        return _result(
            STATUS_CANDIDATE,
            "구역계 후보입니다. 지번·도로 편입면적은 검토용 시험값입니다.",
            next_action="지번별 편입 내역 보기",
        )

    if doc_dec is None or doc_dec <= 0 or ctx.get("missing_required_inputs"):
        return _result(
            STATUS_PENDING,
            "산정 보류: 필요한 범위와 입력값이 확인되지 않았습니다.",
            next_action="기준 입력 확인",
        )

    # 비교 가능성 게이트: 같은 계획안·범위·면적 항목인지 확인
    same_plan = ctx.get("same_plan")
    same_scope = ctx.get("same_scope")
    same_item = ctx.get("same_item")
    if same_plan is False or same_scope is False or same_item is False:
        return _result(
            STATUS_NOT_COMPARABLE,
            "같은 계획안·범위·면적 항목인지 확인되지 않아 1% 판정을 보류합니다.",
            next_action="원문·경계 비교",
        )
    if (same_plan is None or same_scope is None or same_item is None) and ctx.get("require_explicit_comparability", True):
        return _result(
            STATUS_NOT_COMPARABLE,
            "같은 계획안·범위·면적 항목인지 확인되지 않아 1% 판정을 보류합니다.",
            next_action="원문·경계 비교",
        )

    # 커버리지 완전성 게이트 (타일 300건 절단, 누락·공백·중복)
    truncated_tiles = int(ctx.get("truncated_tiles") or 0)
    coverage_flag = str(ctx.get("coverage") or ctx.get("coverage_status") or "").strip().upper()
    uncovered = _to_decimal(ctx.get("uncovered_area_sqm")) or Decimal("0")
    overlap = _to_decimal(ctx.get("overlap_area_sqm")) or Decimal("0")
    boundary_area = _to_decimal(ctx.get("boundary_area_sqm"))
    uncovered_ratio = (uncovered / boundary_area) if (boundary_area and boundary_area > 0) else Decimal("0")
    overlap_ratio = (overlap / boundary_area) if (boundary_area and boundary_area > 0) else Decimal("0")

    has_coverage_concern = (
        truncated_tiles > 0
        or coverage_flag in ("INCOMPLETE_COVERAGE", "COVERAGE_CONCERN")
        or bool(ctx.get("has_missing_or_duplicate"))
        or bool(ctx.get("missing_parcels"))
        or bool(ctx.get("duplicate_parcels"))
        or ctx.get("coverage_complete") is False
        or uncovered_ratio > Decimal("0.05")
        or overlap_ratio > Decimal("0.01")
    )
    if has_coverage_concern:
        return _result(
            STATUS_COVERAGE_CONCERN,
            "위치·축척 또는 필지 누락·중복을 확인한 뒤 다시 산출해 주세요.",
            next_action="차이 구간 보기",
        )

    if reg_dec is None or reg_dec <= 0:
        return _result(
            STATUS_PENDING,
            "공부상 면적 미조회: 토지대장 면적이 확인되지 않아 1% 판정을 보류합니다.",
            next_action="공부상 면적 확인",
        )

    # 반올림 없는 Decimal 정확 비교로 1.00% vs 1.01% 경계를 판별
    raw_rate = (abs(doc_dec - reg_dec) / reg_dec) * Decimal("100")
    display_rate = float(raw_rate.quantize(Decimal("0.01")))
    if raw_rate <= Decimal("1.00"):
        return _result(
            STATUS_ELIGIBLE,
            "경계선은 그대로 유지합니다. 이 항목에 적용할 면적을 확인해 주세요.",
            rate_pct=display_rate,
            next_action="공부상 면적 적용 · 기존 자료값 검토 · 보류",
            show_ratio=True,
            formal_export_allowed=True,
        )

    return _result(
        STATUS_UNRESOLVED,
        "자료와 지적 면적 차이가 1.00%를 초과하여 원문·경계 재검토가 필요합니다.",
        rate_pct=display_rate,
        next_action="원문·경계 비교",
        show_ratio=True,
        formal_export_allowed=False,
    )
