"""Static GitHub Pages demo: codebook browser, frozen backtest and per-case reports. No keys, no network."""
from __future__ import annotations

from html import escape as e
from pathlib import Path

from .cli import ROOT, backtest_results
from .config import load_config
from .engine import run_case
from .io import load_case
from .report import render_html
from .stress import ALL


def _cond(n):
    if "all" in n:
        return " AND ".join(f"({_cond(x)})" if "any" in x else _cond(x) for x in n["all"])
    if "any" in n:
        return " OR ".join(_cond(x) for x in n["any"])
    return f"{n.get('dim') or n.get('ind')} {n['op']} {n['value']}"


def build_site(out: Path) -> None:
    cfg = load_config()
    out.mkdir(parents=True, exist_ok=True)
    (out / "reports").mkdir(exist_ok=True)
    (out / ".nojekyll").write_text("")
    fig = ROOT / "report" / "framework.png"
    figure_html = ""
    if fig.exists():
        (out / "framework.png").write_bytes(fig.read_bytes())
        figure_html = ("<img src='framework.png' alt='Constructs feed hypotheses H1 to H8, which feed rules M1 to M8 and FIT' "
                       "style='width:100%;height:auto;background:#fff;border-radius:6px'>")

    links = []
    cases = [make()[0] for make in ALL]
    for split in ("development", "validation", "demo"):
        cases += [load_case(p) for p in sorted((ROOT / "cases" / split).glob("*.json"))]
    for c in cases:
        rep = run_case(c, cfg)
        (out / "reports" / f"{c.id}.html").write_text(render_html(rep, c), encoding="utf-8")
        flagged = ", ".join(r.id for r in rep.rules.values() if r.status in {"Confirmed", "Possible"}) or "none"
        links.append(f"<tr><td><a href='reports/{e(c.id)}.html'>{e(c.id)}</a></td><td>{e(c.firm)}</td>"
                     f"<td>{e(c.split)}{' (synthetic)' if c.synthetic else ''}</td><td>{c.cutoff}</td>"
                     f"<td>{rep.coverage:.0%}</td><td>{e(flagged)}</td></tr>")

    bt = backtest_results()
    passed = sum(s["pass"] for s in bt["stress"])

    hyp = "".join(f"<tr><td>{h}</td><td>{e(v['statement'])}</td><td>{e(' x '.join(v['links']))}</td>"
                  f"<td>{e(v['theory'])}</td><td>{e(', '.join(v['rules']))}</td></tr>"
                  for h, v in cfg["hypotheses"].items())
    rules = "".join(f"<tr><td>{r}</td><td>{e(v['name'])}</td><td>{e(str(v['hypothesis']))}</td>"
                    f"<td><code>{e(_cond(v['when']))}</code></td><td>{e(v['meaning'])}</td></tr>"
                    for r, v in cfg["rules"].items())
    inds = ""
    for i, v in cfg["indicators"].items():
        if v["kind"] == "numeric":
            lv = "<br>".join(f"{b['level']}: {e(str(b['rule']))}" for b in sorted(v["bands"], key=lambda b: b["level"]))
        else:
            lv = "<br>".join(f"{k}: {e(t)}" for k, t in sorted(v["levels"].items()))
        inds += (f"<details><summary><b>{i}</b> {e(v['name'])} <span class='mut'>({v['dimension']})</span></summary>"
                 f"<dl><dt>Source</dt><dd>{e(v['source'])}</dd><dt>Unit and window</dt><dd>{e(v['unit'])}; {e(v['window'])}</dd>"
                 f"<dt>Extraction</dt><dd>{e(v['extraction'])}</dd><dt>Counting</dt><dd>{e(v['counting'])}</dd>"
                 f"<dt>Levels</dt><dd>{lv}</dd><dt>Missing data</dt><dd>{e(v['missing'])}</dd>"
                 f"<dt>Tie-break</dt><dd>{e(v['tie_break'])}</dd><dt>Example</dt><dd>{e(v['example'])}</dd></dl></details>")

    html = f"""<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>Baton</title>
<style>
:root{{--bg:#fbfaf7;--fg:#1d1d1b;--mut:#6b6b66;--line:#e3e0d8;--acc:#7a3e1d}}
@media (prefers-color-scheme:dark){{:root{{--bg:#151513;--fg:#ecebe6;--mut:#a3a29c;--line:#34332f;--acc:#e0a27c}}}}
body{{background:var(--bg);color:var(--fg);font:15px/1.6 Georgia,serif;max-width:1040px;margin:0 auto;padding:24px 16px}}
h1{{font-size:2rem;margin-bottom:0}} h2{{margin-top:2.2rem;border-bottom:1px solid var(--line);font-size:1.2rem}}
a{{color:var(--acc)}} .mut{{color:var(--mut)}} code{{font-size:12px}} table{{border-collapse:collapse;width:100%;font-size:13px}}
.wrap{{overflow-x:auto}} td,th{{border-bottom:1px solid var(--line);padding:5px 6px;text-align:left;vertical-align:top}}
details{{border-bottom:1px solid var(--line);padding:6px 0}} dt{{font-weight:bold;margin-top:6px}} dd{{margin-left:12px}}
</style></head><body>
<h1>Baton</h1>
<p class="mut">A secondary-data diagnostic of how far a listed Indian promoter-led firm has moved from founder control
to professional management. Codebook v{e(cfg.version)}, config hash <code>{cfg.hash}</code>.</p>
<p>AI proposes quotes from filings. A person checks each one. Fixed rules in a versioned codebook turn the accepted
evidence into scores and pattern statuses, and every report prints the codebook hash. This page is a static demo built
from the repository; it runs no model and holds no keys.</p>
<h2>Backtest</h2>
<p>{passed} of {len(bt['stress'])} stress tests pass. Synthetic cases are labelled as such.</p>
<div class="wrap"><table><tr><th>Case</th><th>Firm</th><th>Split</th><th>Cutoff</th><th>Coverage</th><th>Flagged</th></tr>{''.join(links)}</table></div>
<h2>Integrated framework</h2>{figure_html}
<h2>Hypotheses</h2><div class="wrap"><table><tr><th>ID</th><th>Hypothesis</th><th>Links</th><th>Theory</th><th>Rules</th></tr>{hyp}</table></div>
<h2>Rules</h2><div class="wrap"><table><tr><th>ID</th><th>Pattern</th><th>Hypothesis</th><th>Condition</th><th>Meaning</th></tr>{rules}</table></div>
<h2>Codebook</h2>{inds}
<p class="mut">Group 01, Section B, Designing Work Organizations, IIM Lucknow. Source on GitHub.</p>
</body></html>"""
    (out / "index.html").write_text(html, encoding="utf-8")
