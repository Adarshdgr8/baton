"""Golden files lock every reported number. A diff here means the engine or codebook changed."""
from pathlib import Path

import pytest

from baton.cli import ROOT
from baton.engine import run_case
from baton.io import load_case
from baton.stress import ALL

GOLD = Path(__file__).parent / "golden"
CASES = {m()[0].id: m()[0] for m in ALL}
CASES.update({c.id: c for c in (load_case(p) for p in sorted((ROOT / "cases" / "development").glob("*.json")))})


@pytest.mark.parametrize("cid", sorted(CASES))
def test_golden(cid):
    path = GOLD / f"{cid}.json"
    assert path.exists(), f"missing golden for {cid}; run scripts/update_golden.py"
    assert run_case(CASES[cid]).model_dump_json(indent=2) + "\n" == path.read_text()
