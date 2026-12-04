"""baton scope | extract | review | score | report | backtest | site | sheet | kappa"""
from __future__ import annotations

import argparse
import json
import sys
from datetime import date
from pathlib import Path

from .config import load_config
from .engine import run_case
from .io import dump, load_case, load_dotenv, save_case
from .report import render_html, verdict_sentences
from .schema import EvidenceItem, Source

ROOT = Path(__file__).resolve().parent.parent


def cmd_scope(a):
    case = load_case(a.case)
    problems = []
    if not case.sources:
        problems.append("no sources registered")
    for s in case.sources:
        if s.published and s.published > case.cutoff:
            problems.append(f"source {s.id} published after cutoff")
    for it in case.evidence:
        if it.date > case.cutoff:
            problems.append(f"evidence {it.id} dated after cutoff (will be excluded)")
    print(json.dumps({"case": case.id, "cutoff": str(case.cutoff), "sources": len(case.sources),
                      "evidence": len(case.evidence), "problems": problems}, indent=2))
    return 0 if not problems else 1


def _provider(name):
    if name == "gemini":
        load_dotenv()
        from .extract.gemini import GeminiProvider
        return GeminiProvider()
    from .extract.mock import MockProvider
    return MockProvider()


def cmd_extract(a):
    from .extract.verify import filter_verified
    from .ingest.text import load_text

    cfg = load_config(a.codebook)
    text = load_text(a.file)
    inds = {k: v for k, v in cfg["indicators"].items() if not a.indicators or k in a.indicators.split(",")}
    prov = _provider(a.provider)
    cands = prov.propose(text, inds, a.kind)
    kept, dropped = filter_verified(cands, text)
    queue_path = Path(a.queue)
    queue = json.loads(queue_path.read_text()) if queue_path.exists() else {"items": [], "dropped": [], "runs": []}
    start = len(queue["items"])
    for n, (c, how) in enumerate(kept):
        queue["items"].append({"qid": f"q{start + n + 1:04d}", "source_id": a.source_id, "match": how,
                               "status": "pending", **c.model_dump()})
    queue["dropped"] += [{"source_id": a.source_id, "reason": "quote not found in source", **c.model_dump()}
                         for c, _ in dropped]
    queue["runs"].append(prov.log.model_dump() | {"source_id": a.source_id, "date": str(date.today())})
    dump(queue, queue_path)
    print(f"{len(kept)} candidate(s) queued, {len(dropped)} dropped as unverifiable. "
          f"Tokens in/out: {prov.log.prompt_tokens}/{prov.log.output_tokens}.")
    return 0


def cmd_review(a):
    queue = json.loads(Path(a.queue).read_text())
    if a.accept:
        case = load_case(a.case)
        item = next(q for q in queue["items"] if q["qid"] == a.accept)
        src = next((s for s in case.sources if s.id == item["source_id"]), None)
        if src is None:
            print(f"Register source {item['source_id']} in the case first.", file=sys.stderr)
            return 2
        when = date.fromisoformat(a.date) if a.date else src.published
        if when is None:
            print("Give --date (event or publication date).", file=sys.stderr)
            return 2
        case.evidence.append(EvidenceItem(
            id=f"{case.id}-{item['qid']}", indicator=a.indicator or item["indicator"], value=a.value,
            evidence_type=a.type or item["evidence_type"], source_id=src.id, source_group=src.group,
            date=when, quote=item["quote"], page=item.get("page"), note=a.note))
        item["status"] = "accepted"
        save_case(case, a.case)
    elif a.reject:
        next(q for q in queue["items"] if q["qid"] == a.reject)["status"] = "rejected"
    else:
        for q in queue["items"]:
            if q["status"] == "pending":
                print(f"{q['qid']} {q['indicator']} [{q['evidence_type']}] p.{q.get('page')} :: {q['quote'][:160]}")
        return 0
    dump(queue, a.queue)
    return 0


def cmd_score(a):
    rep = run_case(load_case(a.case), load_config(a.codebook))
    if a.json:
        print(rep.model_dump_json(indent=2))
    else:
        print(f"{rep.firm} | cutoff {rep.cutoff} | config {rep.config_version} #{rep.config_hash}")
        for s in verdict_sentences(rep):
            print("  " + s)
        for r in rep.rules.values():
            print(f"  {r.id:4} {r.name:28} {r.status}")
    return 0


def cmd_report(a):
    case = load_case(a.case)
    rep = run_case(case, load_config(a.codebook))
    Path(a.out).write_text(render_html(rep, case), encoding="utf-8")
    print(f"Wrote {a.out} (config #{rep.config_hash})")
    return 0


def backtest_results(codebook=None) -> dict:
    from .stress import ALL

    cfg = load_config(codebook)
    out = {"config_version": cfg.version, "config_hash": cfg.hash, "stress": [], "cases": []}
    for make in ALL:
        case, exp = make()
        rep = run_case(case, cfg)
        ok = all(rep.rules[r].status == s for r, s in exp.get("rules", {}).items())
        out["stress"].append({"id": case.id, "pass": ok, "description": case.description,
                              "statuses": {k: v.status for k, v in rep.rules.items()}})
    for split in ("development", "validation"):
        for p in sorted((ROOT / "cases" / split).glob("*.json")):
            case = load_case(p)
            rep = run_case(case, cfg)
            out["cases"].append({"id": case.id, "firm": case.firm, "split": split, "cutoff": str(case.cutoff),
                                 "coverage": rep.coverage, "statuses": {k: v.status for k, v in rep.rules.items()}})
    labels = ROOT / "cases" / "labels.json"
    if labels.exists():
        out["confusion"] = confusion(out["cases"], json.loads(labels.read_text()))
    return out


def confusion(cases: list[dict], labels: dict) -> dict:
    """Flagged (Confirmed or Possible) against the ground-truth label, validation split only."""
    m = {"tp": 0, "fp": 0, "fn": 0, "tn": 0, "abstain": 0, "n": 0}
    for c in cases:
        if c["split"] != "validation" or c["id"] not in labels:
            continue
        m["n"] += 1
        truth = set(labels[c["id"]].get("patterns", []))
        for rid, st in c["statuses"].items():
            if rid == "FIT":
                continue
            if st == "Cannot assess":
                m["abstain"] += 1
                continue
            flagged = st in {"Confirmed", "Possible"}
            key = ("tp" if rid in truth else "fp") if flagged else ("fn" if rid in truth else "tn")
            m[key] += 1
    return m


def cmd_backtest(a):
    res = backtest_results(a.codebook)
    if a.out:
        dump(res, a.out)
    failed = [s["id"] for s in res["stress"] if not s["pass"]]
    print(f"config {res['config_version']} #{res['config_hash']}: "
          f"{len(res['stress']) - len(failed)}/{len(res['stress'])} stress tests pass; {len(res['cases'])} case(s) scored")
    for c in res["cases"]:
        flagged = [k for k, v in c["statuses"].items() if v in {"Confirmed", "Possible"}]
        print(f"  {c['split'][:3]} {c['id']:12} coverage {c['coverage']:.0%} flagged {flagged or '-'}")
    if "confusion" in res:
        print("  confusion:", res["confusion"])
    return 1 if failed else 0


def cmd_site(a):
    from .site import build_site
    build_site(Path(a.out))
    print(f"Site written to {a.out}")
    return 0


def cmd_kappa(a):
    from .reliability import compare
    res = compare(a.coder_a, a.coder_b, a.codebook)
    if a.out:
        dump(res, a.out)
    o = res["overall"]
    print(f"overall n={o['n']} agreement={o['agreement']} kappa={o['kappa']} weighted={o['weighted_kappa']}")
    for ind, r in res["indicators"].items():
        print(f"  {ind:3} n={r['n']:2} agree={r['agreement']} kappa={r['kappa']} missing={r['one_coder_missing']} {r['action']}")
    return 0


def cmd_sheet(a):
    from .reliability import write_template
    write_template(a.out, a.cases.split(","), a.codebook)
    print(f"Coding sheet written to {a.out}")
    return 0


def main(argv=None):
    p = argparse.ArgumentParser(prog="baton", description=__doc__)
    p.add_argument("--codebook", default=None, help="path to a codebook YAML (default: bundled v1.0)")
    sub = p.add_subparsers(dest="cmd", required=True)

    s = sub.add_parser("scope"); s.add_argument("case"); s.set_defaults(f=cmd_scope)
    s = sub.add_parser("extract"); s.add_argument("case_dir", nargs="?"); s.add_argument("--file", required=True)
    s.add_argument("--source-id", required=True); s.add_argument("--kind", default="annual_report")
    s.add_argument("--queue", default="review_queue.json"); s.add_argument("--indicators")
    s.add_argument("--provider", choices=["mock", "gemini"], default="mock"); s.set_defaults(f=cmd_extract)
    s = sub.add_parser("review"); s.add_argument("--queue", default="review_queue.json"); s.add_argument("--case")
    s.add_argument("--accept"); s.add_argument("--reject"); s.add_argument("--value"); s.add_argument("--indicator")
    s.add_argument("--type"); s.add_argument("--date"); s.add_argument("--note"); s.set_defaults(f=cmd_review)
    s = sub.add_parser("score"); s.add_argument("case"); s.add_argument("--json", action="store_true")
    s.set_defaults(f=cmd_score)
    s = sub.add_parser("report"); s.add_argument("case"); s.add_argument("--out", default="report.html")
    s.set_defaults(f=cmd_report)
    s = sub.add_parser("backtest"); s.add_argument("--out"); s.set_defaults(f=cmd_backtest)
    s = sub.add_parser("site"); s.add_argument("--out", default="docs"); s.set_defaults(f=cmd_site)
    s = sub.add_parser("kappa"); s.add_argument("coder_a"); s.add_argument("coder_b"); s.add_argument("--out")
    s.set_defaults(f=cmd_kappa)
    s = sub.add_parser("sheet"); s.add_argument("--cases", required=True); s.add_argument("--out", default="coding_sheet.csv")
    s.set_defaults(f=cmd_sheet)
    a = p.parse_args(argv)
    return a.f(a)


if __name__ == "__main__":
    sys.exit(main())
