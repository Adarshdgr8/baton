"""Build the static portal for GitHub Pages: web/ app files plus data generated from the repository.

The portal runs entirely in the browser (web/engine.js is a port of baton/engine.py, kept in step by
tests/test_web_parity.py). No server, no install and no API key: the three company cases are preloaded.
Three.js r160 is vendored in web/vendor (MIT licence).
"""
from __future__ import annotations

import json
import shutil
from pathlib import Path

from .cli import ROOT, backtest_results
from .config import load_config
from .io import load_case
from .stress import ALL

WEB = ROOT / "web"


def all_cases():
    cases = [make()[0] for make in ALL]
    for split in ("development", "demo"):
        cases += [load_case(p) for p in sorted((ROOT / "cases" / split).glob("*.json"))]
    return cases


def build_site(out: Path) -> None:
    cfg = load_config()
    if out.exists():
        shutil.rmtree(out)
    (out / "data" / "cases").mkdir(parents=True)
    for f in ("index.html", "app.js", "engine.js", "scene.js", "style.css"):
        shutil.copy(WEB / f, out / f)
    shutil.copytree(WEB / "vendor", out / "vendor")
    fig = ROOT / "report" / "framework.png"
    if fig.exists():
        shutil.copy(fig, out / "framework.png")
    (out / ".nojekyll").write_text("")

    data = dict(cfg)
    data["__hash"] = cfg.hash
    (out / "data" / "codebook.json").write_text(json.dumps(data, indent=1, default=str), encoding="utf-8")
    names = []
    for c in all_cases():
        name = f"{c.id}.json"
        (out / "data" / "cases" / name).write_text(c.model_dump_json(indent=1), encoding="utf-8")
        names.append(name)
    (out / "data" / "cases" / "index.json").write_text(json.dumps(names, indent=1), encoding="utf-8")
    shutil.copy(ROOT / "cases" / "context.json", out / "data" / "context.json")
    shutil.copytree(ROOT / "cases" / "files", out / "files")
    pdf = ROOT / "report" / "Baton_final_report.pdf"  # made by scripts/build_report_pdf.js
    if pdf.exists():
        shutil.copy(pdf, out / "Baton_final_report.pdf")
    (out / "data" / "backtest.json").write_text(json.dumps(backtest_results(), indent=1, default=str), encoding="utf-8")
