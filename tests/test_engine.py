import random
from datetime import date

import pytest

from baton.config import config_hash, load_config
from baton.engine import (Tri, _and, _or, evaluate, round_half_up, run_case, score_indicator,
                          status_of, value_to_level)
from baton.schema import Case
from baton.stress import CUTOFF, RECENT, _pair, bottleneck_base, ev

CFG = load_config()


def case_from(spec, extra=()):
    items, n = [], 1
    for ind, val in spec.items():
        items += _pair(n, ind, val)
        n += 2
    return Case(id="t", firm="T", cutoff=CUTOFF, synthetic=True, evidence=items + list(extra))


# ---- value mapping --------------------------------------------------------
@pytest.mark.parametrize("ind,val,lvl", [
    ("L1", 0, 1), ("L1", 4.99, 1), ("L1", 5, 2), ("L1", 35, 5), ("L1", 100, 5),
    ("S2", 0.3333, 4), ("S2", 0.33, 5), ("S2", 0.6, 1),
    ("S8", 0, 1), ("S8", 0.01, 2),
    ("S1", 3, 3), ("S1", "4", 4), ("S1", 6, None), ("S1", "x", None),
    ("L1", None, None), ("L1", "abc", None), ("L1", float("nan"), None), ("L1", -1, None),
])
def test_value_to_level(ind, val, lvl):
    assert value_to_level(CFG["indicators"][ind], val) == lvl


def test_round_half_up():
    assert round_half_up(2.5) == 3 and round_half_up(3.5) == 4 and round_half_up(2.49) == 2


# ---- contest resolution ----------------------------------------------------
def test_higher_rank_wins_contest():
    r = score_indicator("S3", [ev(1, "S3", 5, "fact", "g1"), ev(2, "S3", 1, "third_party", "g2"),
                               ev(3, "S3", 1, "third_party", "g3")], CFG, CUTOFF)
    assert r.level == 5 and r.contested and r.confidence == "Medium"


def test_most_recent_wins_among_same_rank():
    r = score_indicator("S3", [ev(1, "S3", 5, "fact", "g1", date(2022, 1, 1)),
                               ev(2, "S3", 2, "fact", "g2", date(2023, 6, 1))], CFG, CUTOFF)
    assert r.level == 2 and r.contested


def test_weighted_mean_when_same_rank_and_date():
    r = score_indicator("S3", [ev(1, "S3", 2, "fact", "g1"), ev(2, "S3", 5, "fact", "g2")], CFG, CUTOFF)
    assert r.level == 4  # 3.5 rounds half up


def test_confidence_levels():
    one_fact = score_indicator("S3", [ev(1, "S3", 3, "fact", "g1")], CFG, CUTOFF)
    two_claims = score_indicator("S3", [ev(1, "S3", 3, "company_claim", "g1"),
                                        ev(2, "S3", 3, "third_party", "g2")], CFG, CUTOFF)
    same_group = score_indicator("S3", [ev(1, "S3", 3, "company_claim", "g1"),
                                        ev(2, "S3", 3, "third_party", "g1")], CFG, CUTOFF)
    assert one_fact.confidence == "Medium"
    assert two_claims.confidence == "Medium"
    assert same_group.confidence == "Low"


def test_stale_low_stays_low():
    old = date(2020, 6, 1)
    r = score_indicator("S3", [ev(1, "S3", 3, "company_claim", "g1", old)], CFG, CUTOFF)
    assert r.confidence == "Low" and r.stale


# ---- logic ---------------------------------------------------------------
T, F, U = Tri("true"), Tri("false"), Tri("unknown")
WT, WF = Tri("true", True), Tri("false", True)


def test_kleene_tables():
    assert _and([T, U]).value == "unknown"
    assert _and([F, U]).value == "false"
    assert _and([WF, F]) == Tri("false", False)
    assert _and([WF, U]) == Tri("false", True)
    assert _and([T, WT]) == Tri("true", True)
    assert _or([F, U]).value == "unknown"
    assert _or([WT, T]) == Tri("true", False)
    assert _or([F, WF]) == Tri("false", True)
    assert _or([F, F]) == Tri("false", False)


def test_status_mapping():
    assert status_of(T) == "Confirmed" and status_of(WT) == "Possible"
    assert status_of(F) == "Ruled out" and status_of(WF) == "Unlikely (weak evidence)"
    assert status_of(U) == "Cannot assess"


def test_not_operator():
    rep = run_case(case_from({"S1": 1}))
    trace = []
    t = evaluate({"not": {"ind": "S1", "op": ">=", "value": 3}}, rep.dimensions, rep.indicators, trace)
    assert t.value == "true"
    t = evaluate({"not": {"ind": "S2", "op": ">=", "value": 3}}, rep.dimensions, rep.indicators, trace)
    assert t.value == "unknown"


# ---- each rule can fire -----------------------------------------------------
RULE_FIXTURES = {
    "M1": {"L1": 40, "L2": 30000, "S1": 5, "S2": 0.34, "S3": 5, "S4": 5, "S5": 0.2, "S6": 1},
    "M2": {"S1": 4, "S2": 0.45, "S3": 4, "S4": 4, "S5": 0.8, "T1": 4},
    "M3": {"S1": 1, "T4": 3},
    "M4": {"L1": 30, "L2": 10000, "S6": 1, "T2": 3},
    "M5": {"L1": 30, "L2": 10000, "S6": 5, "S1": 5, "S2": 0.35, "S3": 5, "S4": 4},
    "M6": {"S5": 0.8, "S6": 4, "K1": 0.6, "K2": 4, "K3": 0.6, "K4": 2},
    "M7": {"L1": 30, "L2": 10000, "S1": 5, "S2": 0.35, "S3": 5, "S4": 4, "T3": 1, "T5": 1},
    "M8": {"S7": 0.3, "S8": 0.6, "S1": 4, "S2": 0.4, "S3": 4},
    "FIT": {"L1": 40, "L2": 50000, "S1": 1, "S2": 0.7, "S3": 1, "S4": 1, "S9": 9, "S5": 0.95, "S6": 5,
            "T3": 5, "T5": 5, "T1": 0, "T2": 0, "T4": 1, "K1": 0.05, "K2": 1, "K3": 0.05, "K5": 0},
}


@pytest.mark.parametrize("rule", sorted(RULE_FIXTURES))
def test_rule_can_confirm(rule):
    rep = run_case(case_from(RULE_FIXTURES[rule]))
    assert rep.rules[rule].status == "Confirmed", rep.rules[rule].trace


def test_fit_excludes_m1():
    rep = run_case(case_from(RULE_FIXTURES["FIT"]))
    assert rep.rules["M1"].status == "Ruled out"
    assert rep.stage == "Elaboration"


# ---- determinism and hashing ---------------------------------------------
def test_order_invariance():
    items = bottleneck_base() + [ev(500, "S3", 1, "third_party", "g5")]
    a = run_case(Case(id="a", firm="A", cutoff=CUTOFF, evidence=items))
    shuffled = items[:]
    random.Random(7).shuffle(shuffled)
    b = run_case(Case(id="a", firm="A", cutoff=CUTOFF, evidence=shuffled))
    assert a.model_dump_json() == b.model_dump_json()


def test_hash_stable_and_sensitive():
    c1, c2 = load_config(), load_config()
    assert c1.hash == c2.hash
    c2["rules"]["M1"]["when"]["all"][1]["value"] = 3.5
    assert c1.hash != config_hash(c2)
    assert load_config().hash == c1.hash  # cache not mutated


def test_report_carries_hash_and_blind_spots():
    rep = run_case(case_from({"S1": 3}))
    assert rep.config_hash == CFG.hash
    assert any(b.startswith("L1") for b in rep.blind_spots)
    assert 0 < rep.coverage < 1


def test_unknown_indicator_ignored():
    c = case_from({"S1": 3}, extra=[ev(999, "ZZ", 1)])
    assert "ZZ" not in run_case(c).indicators


def test_codebook_integrity():
    inds = CFG["indicators"]
    for did, d in CFG["dimensions"].items():
        for i in d["indicators"]:
            assert inds[i]["dimension"] == did
    for iid, ind in inds.items():
        for h in ind["hypotheses"]:
            assert h in CFG["hypotheses"], iid
        if ind["kind"] == "numeric":
            assert sorted(b["level"] for b in ind["bands"]) == [1, 2, 3, 4, 5], iid
            bands = sorted(ind["bands"], key=lambda b: b["min"])
            assert bands[0]["min"] == 0 and bands[-1]["max"] is None, iid
            for a, b in zip(bands, bands[1:]):
                assert a["max"] == b["min"], iid
        else:
            assert sorted(int(k) for k in ind["levels"]) == [1, 2, 3, 4, 5], iid
        for f in ("source", "unit", "window", "extraction", "counting", "missing", "tie_break", "example"):
            assert ind.get(f), (iid, f)
    for rid, r in CFG["rules"].items():
        hs = r["hypothesis"] if isinstance(r["hypothesis"], list) else [r["hypothesis"]]
        for h in hs:
            assert rid in CFG["hypotheses"][h]["rules"], (rid, h)
