"""Regenerate golden reports. Run only after a deliberate codebook change, and say why in CHANGELOG.md."""
from pathlib import Path

from baton.cli import ROOT
from baton.engine import run_case
from baton.io import load_case
from baton.stress import ALL

out = ROOT / "tests" / "golden"
out.mkdir(exist_ok=True)
cases = [m()[0] for m in ALL] + [load_case(p) for p in sorted((ROOT / "cases" / "development").glob("*.json"))]
for c in cases:
    (out / f"{c.id}.json").write_text(run_case(c).model_dump_json(indent=2) + "\n")
    print("wrote", c.id)
