"""Synthetic stress tests ST1-ST10.

These cases are invented on purpose and flagged synthetic. They check that the
engine behaves as the codebook says, not that any real firm has a pattern.
Each returns (case, expectations) where expectations map rule or indicator ids
to the expected status, level or confidence.
"""
from __future__ import annotations

from datetime import date, timedelta

from .schema import Case, EvidenceItem

CUTOFF = date(2024, 3, 31)
RECENT = date(2023, 9, 30)


def ev(i: int, ind: str, value, etype: str = "fact", group: str = "g1", when: date = RECENT,
       verified: bool = True) -> EvidenceItem:
    return EvidenceItem(id=f"e{i:03d}", indicator=ind, value=value, evidence_type=etype,
                        source_id=f"src-{group}", source_group=group, date=when, verified=verified,
                        quote=f"synthetic evidence for {ind}")


def _pair(start: int, ind: str, value, etype="fact", when: date = RECENT) -> list[EvidenceItem]:
    """Two agreeing items from independent groups (gives High confidence when one is a fact)."""
    return [ev(start, ind, value, etype, "g1", when), ev(start + 1, ind, value, "fact", "g2", when)]


def bottleneck_base() -> list[EvidenceItem]:
    """A firm that should trigger M1 Founder bottleneck with high confidence."""
    items: list[EvidenceItem] = []
    spec = {"L1": 40, "L2": 30000, "S1": 5, "S2": 0.34, "S3": 5, "S4": 5, "S5": 0.2, "S6": 1}
    n = 1
    for ind, val in spec.items():
        items += _pair(n, ind, val)
        n += 2
    return items


def _case(cid: str, desc: str, items: list[EvidenceItem]) -> Case:
    return Case(id=cid, firm=f"Synthetic {cid}", cutoff=CUTOFF, split="stress", synthetic=True,
                description=desc, evidence=items)


def st0():
    return _case("ST0", "Baseline: strong evidence for a founder bottleneck.", bottleneck_base()), {
        "rules": {"M1": "Confirmed", "FIT": "Ruled out"},
        "dims": {"STAGE": "Elaboration"},
    }


def st1():
    """Weak negative. P fails the M1 threshold only on Low-confidence evidence: Unlikely, never Ruled out."""
    items = [i for i in bottleneck_base() if i.indicator not in {"S5", "S6"}]
    items += [ev(101, "S5", 0.95, "company_claim", "g9"), ev(102, "S6", 6, "company_claim", "g9")]
    return _case("ST1", desc=st1.__doc__, items=items), {
        "rules": {"M1": "Unlikely (weak evidence)"},
        "inds": {"S5": [("level", 5), ("confidence", "Low")], "S6": ("confidence", "Low")},
    }


def st2():
    """Employee voice alone gives Low confidence, so M1 can be at most Possible."""
    items = [i for i in bottleneck_base() if i.indicator not in {"S5", "S6"}]
    items += [ev(201, "S5", 0.1, "employee_voice", "g7"), ev(202, "S5", 0.1, "employee_voice", "g8"),
              ev(203, "S6", 0, "employee_voice", "g7")]
    return _case("ST2", st2.__doc__, items), {
        "rules": {"M1": "Possible"},
        "inds": {"S5": ("confidence", "Low")},
    }


def st3():
    """A contest caps confidence at Medium and makes the input weak, so M1 is Possible."""
    items = bottleneck_base() + [ev(301, "S3", 1, "third_party", "g5")]
    return _case("ST3", st3.__doc__, items), {
        "rules": {"M1": "Possible"},
        "inds": {"S3": [("confidence", "Medium"), ("level", 5)]},
    }


def st4():
    """Recency. 3-5 year old evidence drops one confidence level; over 5 years is context only."""
    old = CUTOFF - timedelta(days=int(4 * 365.25))
    ancient = CUTOFF - timedelta(days=int(6 * 365.25))
    items = [i for i in bottleneck_base() if i.indicator not in {"S1", "S2"}]
    items += [ev(401, "S1", 5, "fact", "g1", old), ev(402, "S1", 5, "fact", "g2", old)]
    items += [ev(403, "S2", 0.34, "fact", "g1", ancient)]
    return _case("ST4", st4.__doc__, items), {
        "inds": {"S1": ("confidence", "Medium"), "S2": ("level", None)},
        "rules": {"M1": "Confirmed"},
    }


def st5():
    """Evidence published after the cutoff is excluded even when it is a fact."""
    items = [i for i in bottleneck_base() if i.indicator not in {"S5", "S6"}]
    late = CUTOFF + timedelta(days=30)
    items += [ev(501, "S5", 0.1, "fact", "g1", late), ev(502, "S6", 0, "fact", "g1", late)]
    return _case("ST5", st5.__doc__, items), {
        "inds": {"S5": ("level", None)},
        "dims": {"P": "indeterminate"},
        "rules": {"M1": "Cannot assess"},
    }


def st6():
    """A dimension with fewer than half of its indicators scored is Indeterminate."""
    items = [i for i in bottleneck_base() if i.indicator not in {"S1", "S2", "S3"}]
    return _case("ST6", st6.__doc__, items), {
        "dims": {"C": "indeterminate"},
        "rules": {"M1": "Cannot assess", "M4": "Cannot assess"},
    }


def st7():
    """Inference carries zero weight and never scores an indicator."""
    items = [i for i in bottleneck_base() if i.indicator != "S4"]
    items += [ev(701, "S4", 5, "inference", "g1")]
    return _case("ST7", st7.__doc__, items), {
        "inds": {"S4": ("level", None)},
        "rules": {"M1": "Confirmed"},
    }


def st8():
    """A strong false beats an unknown (Kleene AND): M4 is Ruled out even though S is unscored."""
    items = [i for i in bottleneck_base() if i.indicator not in {"S1", "S2", "S3", "S4"}]
    for n, (ind, val) in enumerate({"S1": 1, "S2": 0.7, "S3": 1, "S4": 1}.items()):
        items += _pair(800 + 2 * n, ind, val)
    return _case("ST8", st8.__doc__, items), {
        "rules": {"M4": "Ruled out", "M1": "Ruled out"},
        "dims": {"S": "indeterminate"},
    }


def st9():
    """Unverified quotes are dropped before scoring."""
    items = [i for i in bottleneck_base() if i.indicator != "S4"]
    items += [ev(901, "S4", 5, "fact", "g1", verified=False)]
    return _case("ST9", st9.__doc__, items), {
        "inds": {"S4": ("level", None)},
    }


def st10():
    """Shadow authority: founders out of office, repeated out-of-role interventions and friction."""
    items = []
    spec = {"L1": 35, "L2": 50000, "S1": 1, "S2": 0.7, "S3": 1, "S4": 1, "K5": 3, "T1": 3, "T2": 2, "T4": 2}
    n = 1000
    for ind, val in spec.items():
        etype = "third_party" if ind == "K5" else "fact"
        items += _pair(n, ind, val, etype)
        n += 2
    return _case("ST10", st10.__doc__, items), {
        "rules": {"M3": "Confirmed", "M1": "Ruled out"},
    }


ALL = [st0, st1, st2, st3, st4, st5, st6, st7, st8, st9, st10]
