"""Deterministic scoring engine.

The engine never sees an LLM. It reads verified evidence items and the versioned
codebook, and produces indicator levels, dimension scores and rule statuses using
three-valued logic. Same evidence plus same codebook gives the same report.
"""
from __future__ import annotations

import math
from dataclasses import dataclass
from datetime import date
from decimal import ROUND_HALF_UP, Decimal
from typing import Iterable, Optional

from .config import Config, load_config
from .schema import (
    Case,
    ConditionTrace,
    DimensionResult,
    EvidenceItem,
    IndicatorResult,
    Report,
    RuleResult,
)

CONF_ORDER = ["Low", "Medium", "High"]


# ---------------------------------------------------------------------------
# helpers
# ---------------------------------------------------------------------------
def years_between(earlier: date, later: date) -> float:
    return (later - earlier).days / 365.25


def round_half_up(x: float) -> int:
    return int(Decimal(str(x)).quantize(Decimal("1"), rounding=ROUND_HALF_UP))


def drop_confidence(conf: str, steps: int = 1) -> str:
    return CONF_ORDER[max(0, CONF_ORDER.index(conf) - steps)]


def cap_confidence(conf: str, cap: str) -> str:
    return CONF_ORDER[min(CONF_ORDER.index(conf), CONF_ORDER.index(cap))]


def value_to_level(ind: dict, value) -> Optional[int]:
    """Map a raw coded value to a level 1-5 using the codebook. Returns None if unmappable."""
    if value is None:
        return None
    if ind["kind"] == "categorical":
        try:
            lvl = int(value)
        except (TypeError, ValueError):
            return None
        return lvl if lvl in {int(k) for k in ind["levels"]} else None
    try:
        v = float(value)
    except (TypeError, ValueError):
        return None
    if math.isnan(v):
        return None
    for band in ind["bands"]:
        lo, hi = band["min"], band["max"]
        if v >= lo and (hi is None or v < hi):
            return int(band["level"])
    return None


# ---------------------------------------------------------------------------
# indicators
# ---------------------------------------------------------------------------
def score_indicator(ind_id: str, items: Iterable[EvidenceItem], cfg: Config, cutoff: date) -> IndicatorResult:
    ind = cfg["indicators"][ind_id]
    ev = cfg["evidence"]
    weights = ev["weights"]
    rank = ev["rank"]
    rec = ev["recency"]

    res = IndicatorResult(id=ind_id, name=ind["name"], dimension=ind["dimension"])
    scorable: list[tuple[EvidenceItem, int]] = []

    for it in sorted(items, key=lambda i: i.id):
        if not it.verified:
            res.excluded[it.id] = "quote not verified against source"
            continue
        if it.date > cutoff:
            res.excluded[it.id] = "published after cutoff"
            continue
        if years_between(it.date, cutoff) > rec["context_only_years"]:
            res.excluded[it.id] = f"older than {rec['context_only_years']} years (context only)"
            continue
        if weights.get(it.evidence_type, 0) <= 0:
            res.excluded[it.id] = "zero-weight evidence type"
            continue
        lvl = value_to_level(ind, it.value)
        if lvl is None:
            res.excluded[it.id] = "value does not map to a level"
            continue
        scorable.append((it, lvl))

    if not scorable:
        res.reason = "no scorable evidence"
        return res

    levels = {lvl for _, lvl in scorable}
    contested = len(levels) > 1

    # Winner: highest-ranked type, then most recent, then weighted mean rounded half up.
    top_rank = min(rank.index(it.evidence_type) for it, _ in scorable)
    top = [(it, lvl) for it, lvl in scorable if rank.index(it.evidence_type) == top_rank]
    if len({lvl for _, lvl in top}) > 1:
        latest = max(it.date for it, _ in top)
        top = [(it, lvl) for it, lvl in top if it.date == latest]
    if len({lvl for _, lvl in top}) > 1:
        wsum = sum(weights[it.evidence_type] for it, _ in top)
        level = round_half_up(sum(weights[it.evidence_type] * lvl for it, lvl in top) / wsum)
    else:
        level = top[0][1]

    agreeing = [it for it, lvl in scorable if lvl == level]
    groups = {it.source_group or it.source_id for it in agreeing}
    has_fact = any(it.evidence_type == "fact" for it in agreeing)
    only_employee = all(it.evidence_type == "employee_voice" for it in agreeing)

    if only_employee:
        conf = "Low"
    elif has_fact and len(groups) >= 2 and not contested:
        conf = "High"
    elif has_fact or len(groups) >= 2:
        conf = "Medium"
    else:
        conf = "Low"

    if contested:
        conf = cap_confidence(conf, ev["contest"]["confidence_cap"])

    used_items = [it for it, _ in scorable]
    stale = all(years_between(it.date, cutoff) > rec["full_weight_years"] for it in used_items)
    if stale:
        conf = drop_confidence(conf, rec["stale_drop_levels"])

    res.level = level
    res.confidence = conf  # type: ignore[assignment]
    res.contested = contested
    res.stale = stale
    res.used = [it.id for it in used_items]
    return res


# ---------------------------------------------------------------------------
# dimensions
# ---------------------------------------------------------------------------
def score_dimension(dim_id: str, ind_results: dict[str, IndicatorResult], cfg: Config) -> DimensionResult:
    d = cfg["dimensions"][dim_id]
    cw = cfg["confidence"]["weights"]
    members = [ind_results[i] for i in d["indicators"]]
    scored = [r for r in members if r.level is not None]
    out = DimensionResult(id=dim_id, name=d["name"], scored=len(scored), total=len(members))
    if len(scored) < math.ceil(len(members) / 2):
        out.indeterminate = True
        return out
    wsum = sum(cw[r.confidence] for r in scored)
    out.score = round(sum(cw[r.confidence] * r.level for r in scored) / wsum, 4)
    mean_conf = wsum / len(scored)
    out.confidence = "High" if mean_conf >= 0.85 else "Medium" if mean_conf >= 0.55 else "Low"
    out.weak = out.confidence == "Low" or any(r.contested for r in scored)
    if dim_id == "STAGE":
        for band in cfg["aggregation"]["stage_bands"]:
            if out.score <= band["max"]:
                out.label = band["label"]
                break
    return out


# ---------------------------------------------------------------------------
# three-valued logic
# ---------------------------------------------------------------------------
@dataclass(frozen=True)
class Tri:
    value: str  # "true" | "false" | "unknown"
    weak: bool = False


OPS = {
    ">=": lambda a, b: a >= b,
    "<=": lambda a, b: a <= b,
    ">": lambda a, b: a > b,
    "<": lambda a, b: a < b,
    "==": lambda a, b: a == b,
}


def _and(parts: list[Tri]) -> Tri:
    falses = [p for p in parts if p.value == "false"]
    if falses:
        return Tri("false", weak=all(p.weak for p in falses))
    if any(p.value == "unknown" for p in parts):
        return Tri("unknown")
    return Tri("true", weak=any(p.weak for p in parts))


def _or(parts: list[Tri]) -> Tri:
    trues = [p for p in parts if p.value == "true"]
    if trues:
        return Tri("true", weak=all(p.weak for p in trues))
    if any(p.value == "unknown" for p in parts):
        return Tri("unknown")
    return Tri("false", weak=any(p.weak for p in parts))


def evaluate(node: dict, dims: dict[str, DimensionResult], inds: dict[str, IndicatorResult],
             trace: list[ConditionTrace]) -> Tri:
    if "all" in node:
        return _and([evaluate(n, dims, inds, trace) for n in node["all"]])
    if "any" in node:
        return _or([evaluate(n, dims, inds, trace) for n in node["any"]])
    if "not" in node:
        t = evaluate(node["not"], dims, inds, trace)
        flip = {"true": "false", "false": "true", "unknown": "unknown"}[t.value]
        return Tri(flip, t.weak)

    if "dim" in node:
        target = node["dim"]
        d = dims[target]
        observed, weak = d.score, d.weak
    else:
        target = node["ind"]
        r = inds[target]
        observed = float(r.level) if r.level is not None else None
        weak = r.confidence == "Low" or r.contested

    if observed is None:
        t = Tri("unknown")
    else:
        t = Tri("true" if OPS[node["op"]](observed, float(node["value"])) else "false", weak)
    trace.append(ConditionTrace(target=target, op=node["op"], threshold=float(node["value"]),
                                observed=observed, value=t.value, weak=t.weak))
    return t


def status_of(t: Tri) -> str:
    if t.value == "true":
        return "Possible" if t.weak else "Confirmed"
    if t.value == "false":
        return "Unlikely (weak evidence)" if t.weak else "Ruled out"
    return "Cannot assess"


# ---------------------------------------------------------------------------
# full run
# ---------------------------------------------------------------------------
def run_case(case: Case, cfg: Optional[Config] = None) -> Report:
    cfg = cfg or load_config()
    by_ind: dict[str, list[EvidenceItem]] = {k: [] for k in cfg["indicators"]}
    for it in case.evidence:
        if it.indicator in by_ind:
            by_ind[it.indicator].append(it)

    inds = {k: score_indicator(k, v, cfg, case.cutoff) for k, v in by_ind.items()}
    dims = {k: score_dimension(k, inds, cfg) for k in cfg["dimensions"]}

    rules: dict[str, RuleResult] = {}
    for rid, rule in cfg["rules"].items():
        trace: list[ConditionTrace] = []
        t = evaluate(rule["when"], dims, inds, trace)
        rules[rid] = RuleResult(
            id=rid, name=rule["name"], hypothesis=rule["hypothesis"], status=status_of(t),
            trace=trace, meaning=rule.get("meaning", ""), options=cfg.get("options", {}).get(rid, []),
        )

    scored = sum(1 for r in inds.values() if r.level is not None)
    blind = [f"{r.id} {r.name}: {r.reason or 'unscored'}" for r in inds.values() if r.level is None]
    return Report(
        case_id=case.id, firm=case.firm, cutoff=case.cutoff,
        config_version=cfg.version, config_hash=cfg.hash,
        stage=dims["STAGE"].label if "STAGE" in dims else None,
        indicators=inds, dimensions=dims, rules=rules,
        coverage=round(scored / len(inds), 4), blind_spots=blind,
    )
