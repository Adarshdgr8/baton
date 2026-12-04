"""The browser engine (web/engine.js) must give the same results as baton/engine.py."""
import json
import random
import shutil
import subprocess
from datetime import date, timedelta
from pathlib import Path

import pytest

from baton.config import load_config
from baton.engine import run_case
from baton.schema import Case, EvidenceItem
from baton.site import all_cases, build_site

NODE = shutil.which("node")
pytestmark = pytest.mark.skipif(NODE is None, reason="node not installed")
ROOT = Path(__file__).resolve().parent.parent
TYPES = ["fact", "third_party", "third_party_anon", "company_claim", "employee_voice", "inference"]


def random_cases(n=150, seed=11):
    cfg = load_config()
    rng = random.Random(seed)
    inds = list(cfg["indicators"])
    out = []
    for k in range(n):
        cutoff = date(2020, 1, 1) + timedelta(days=rng.randint(0, 2000))
        items = []
        for j in range(rng.randint(0, 45)):
            iid = rng.choice(inds)
            ind = cfg["indicators"][iid]
            if ind["kind"] == "categorical":
                val = rng.choice([1, 2, 3, 4, 5, "3", 6, "x", None, 2.7])
            else:
                hi = max(b["min"] for b in ind["bands"]) * 1.5 + 1
                val = rng.choice([round(rng.uniform(0, hi), 3), rng.randint(0, int(hi)), "abc", "", None])
            items.append(EvidenceItem(
                id=f"r{k}-{j:02d}", indicator=iid, value=val, evidence_type=rng.choice(TYPES),
                source_id=f"s{rng.randint(1, 4)}", source_group=rng.choice([None, "g1", "g2", "g3"]),
                date=cutoff - timedelta(days=rng.randint(-60, 2400)), verified=rng.random() > 0.05))
        out.append(Case(id=f"R{k}", firm="Random", cutoff=cutoff, synthetic=True, evidence=items))
    return out


def compare(py, js):
    assert py["coverage"] == pytest.approx(js["coverage"], abs=1e-9)
    assert py["blind_spots"] == js["blind_spots"]
    assert py["stage"] == js["stage"]
    for k, a in py["indicators"].items():
        b = js["indicators"][k]
        for f in ("level", "confidence", "contested", "stale", "used", "excluded", "reason"):
            assert a[f] == b[f], (py["case_id"], k, f, a[f], b[f])
    for k, a in py["dimensions"].items():
        b = js["dimensions"][k]
        for f in ("confidence", "weak", "scored", "total", "indeterminate", "label"):
            assert a[f] == b[f], (py["case_id"], k, f)
        assert (a["score"] is None) == (b["score"] is None)
        if a["score"] is not None:
            assert a["score"] == pytest.approx(b["score"], abs=1e-6)
    for k, a in py["rules"].items():
        b = js["rules"][k]
        assert a["status"] == b["status"], (py["case_id"], k)
        assert [(t["target"], t["value"], t["weak"]) for t in a["trace"]] == \
               [(t["target"], t["value"], t["weak"]) for t in b["trace"]]


def test_parity(tmp_path):
    site = tmp_path / "site"
    build_site(site)
    cases = all_cases() + random_cases()
    cpath = tmp_path / "cases.json"
    cpath.write_text(json.dumps([json.loads(c.model_dump_json()) for c in cases]))
    res = subprocess.run([NODE, str(ROOT / "tests" / "js" / "run_engine.js"), str(site / "engine.js"),
                          str(site / "data" / "codebook.json"), str(cpath)], capture_output=True, text=True, check=True)
    js = json.loads(res.stdout)
    for c, j in zip(cases, js):
        compare(json.loads(run_case(c).model_dump_json()), j)
