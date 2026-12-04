"""Plain HTML report: verdicts, dimension scores, rule traces, evidence trail, blind spots, options."""
from __future__ import annotations

from html import escape

from ..schema import Case, Report

STATUS_CLASS = {"Confirmed": "s-conf", "Possible": "s-poss", "Ruled out": "s-out",
                "Unlikely (weak evidence)": "s-unl", "Cannot assess": "s-na"}


def verdict_sentences(rep: Report) -> list[str]:
    out = []
    flagged = [r for r in rep.rules.values() if r.status in {"Confirmed", "Possible"} and r.id != "FIT"]
    fit = rep.rules.get("FIT")
    if rep.stage:
        art = "an" if rep.stage[0].lower() in "aeiou" else "a"
        out.append(f"{rep.firm} reads as {art} {rep.stage.lower()}-stage firm at the cutoff of {rep.cutoff:%d %b %Y}.")
    for r in flagged:
        word = "is confirmed" if r.status == "Confirmed" else "is possible but rests on weak or contested evidence"
        out.append(f"{r.name} ({r.id}) {word}. {r.meaning}")
    if fit and fit.status in {"Confirmed", "Possible"}:
        out.append("The managed-handover pattern holds" + (" on strong evidence." if fit.status == "Confirmed"
                                                           else ", though some inputs are weak."))
    if not flagged and not (fit and fit.status in {"Confirmed", "Possible"}):
        na = sum(1 for r in rep.rules.values() if r.status == "Cannot assess")
        out.append(f"No misfit pattern is supported. {na} of {len(rep.rules)} patterns cannot be assessed on the "
                   f"evidence available, so this is not a clean bill of health.")
    out.append(f"Coverage is {rep.coverage:.0%} of indicators.")
    return out


def _fmt(x):
    return "n/a" if x is None else (f"{x:.2f}" if isinstance(x, float) else str(x))


def render_html(rep: Report, case: Case | None = None) -> str:
    e = escape
    rows_dim = "".join(
        f"<tr><td>{e(d.id)}</td><td>{e(d.name)}</td><td>{_fmt(d.score)}</td><td>{e(d.confidence or '')}"
        f"{' (weak)' if d.weak else ''}</td><td>{d.scored}/{d.total}{' Indeterminate' if d.indeterminate else ''}</td></tr>"
        for d in rep.dimensions.values())
    rows_rule = ""
    for r in rep.rules.values():
        trace = "; ".join(f"{t.target} {_fmt(t.observed)} {t.op} {t.threshold:g}: {t.value}{' (weak)' if t.weak else ''}"
                          for t in r.trace)
        hyp = ", ".join(r.hypothesis) if isinstance(r.hypothesis, list) else r.hypothesis
        rows_rule += (f"<tr><td>{e(r.id)}</td><td>{e(r.name)}</td><td>{e(hyp)}</td>"
                      f"<td class='{STATUS_CLASS[r.status]}'>{e(r.status)}</td><td class='trace'>{e(trace)}</td></tr>")
    rows_ind = "".join(
        f"<tr><td>{e(i.id)}</td><td>{e(i.name)}</td><td>{_fmt(i.level)}</td><td>{e(i.confidence or '')}</td>"
        f"<td>{'contested ' if i.contested else ''}{'stale' if i.stale else ''}</td><td>{e(', '.join(i.used))}</td></tr>"
        for i in rep.indicators.values())
    evidence = ""
    if case:
        src = {s.id: s for s in case.sources}
        for it in sorted(case.evidence, key=lambda x: (x.indicator, x.id)):
            s = src.get(it.source_id)
            title = e(s.title) if s else e(it.source_id)
            link = f"<a href='{e(s.url)}'>{title}</a>" if s and s.url else title
            evidence += (f"<tr><td>{e(it.id)}</td><td>{e(it.indicator)}</td><td>{e(str(it.value))}</td>"
                         f"<td>{e(it.evidence_type)}</td><td>{it.date}</td><td>{link}{' p.' + e(it.page) if it.page else ''}</td>"
                         f"<td class='quote'>{e(it.quote or '')}</td></tr>")
    opts = "".join(
        f"<tr><td>{e(r.id)} {e(r.name)}</td><td>{e(o['option'])}</td><td>{e(o['benefit'])}</td><td>{e(o['risk'])}</td>"
        f"<td>{e(o['assumption'])}</td><td>{e(o.get('cvf', ''))}</td></tr>"
        for r in rep.rules.values() if r.status in {"Confirmed", "Possible"} for o in r.options)
    opts = ("<div class='wrap'><table><tr><th>Pattern</th><th>Option</th><th>Benefit</th><th>Risk</th><th>Assumption</th>"
            f"<th>CVF shift</th></tr>{opts}</table></div>") if opts else "<p>No pattern flagged, so no options are proposed.</p>"
    blind = "".join(f"<li>{e(b)}</li>" for b in rep.blind_spots)
    verdict = "".join(f"<p>{e(s)}</p>" for s in verdict_sentences(rep))
    synthetic = "<p class='warn'>Synthetic case for testing. Not a real firm.</p>" if case and case.synthetic else ""
    return f"""<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>Baton report: {e(rep.firm)}</title>
<style>
:root{{--bg:#fbfaf7;--fg:#1d1d1b;--mut:#6b6b66;--line:#e3e0d8;--conf:#9b2c2c;--poss:#b7791f;--out:#2f6f4f;--na:#6b6b66}}
@media (prefers-color-scheme:dark){{:root{{--bg:#151513;--fg:#ecebe6;--mut:#a3a29c;--line:#34332f;--conf:#f08a8a;--poss:#f0c36a;--out:#7fc8a1}}}}
body{{background:var(--bg);color:var(--fg);font:15px/1.55 Georgia,serif;max-width:1000px;margin:0 auto;padding:24px 16px}}
h1{{font-size:1.6rem;margin:0}} h2{{font-size:1.1rem;margin-top:2rem;border-bottom:1px solid var(--line)}}
.meta{{color:var(--mut);font:13px/1.4 ui-monospace,monospace}} table{{border-collapse:collapse;width:100%;font-size:13px}}
.wrap{{overflow-x:auto}} td,th{{border-bottom:1px solid var(--line);padding:4px 6px;text-align:left;vertical-align:top}}
.s-conf{{color:var(--conf);font-weight:bold}} .s-poss{{color:var(--poss);font-weight:bold}} .s-out{{color:var(--out)}}
.s-unl,.s-na{{color:var(--na)}} .trace,.quote{{color:var(--mut);font-size:12px}} .warn{{color:var(--poss)}}
</style></head><body>
<h1>{e(rep.firm)}</h1>
<p class="meta">Case {e(rep.case_id)} · cutoff {rep.cutoff} · codebook v{e(rep.config_version)} · config hash {e(rep.config_hash)}</p>
{synthetic}<h2>Verdict</h2>{verdict}
<h2>Patterns</h2><div class="wrap"><table><tr><th>Rule</th><th>Pattern</th><th>Hypothesis</th><th>Status</th><th>Trace</th></tr>{rows_rule}</table></div>
<h2>Dimensions</h2><div class="wrap"><table><tr><th>ID</th><th>Dimension</th><th>Score</th><th>Confidence</th><th>Scored</th></tr>{rows_dim}</table></div>
<h2>Indicators</h2><div class="wrap"><table><tr><th>ID</th><th>Indicator</th><th>Level</th><th>Confidence</th><th>Flags</th><th>Evidence</th></tr>{rows_ind}</table></div>
<h2>Design options</h2>{opts}
<h2>Blind spots</h2><ul>{blind or '<li>None.</li>'}</ul>
<h2>Evidence trail</h2><div class="wrap"><table><tr><th>ID</th><th>Ind.</th><th>Value</th><th>Type</th><th>Date</th><th>Source</th><th>Quote</th></tr>{evidence}</table></div>
<p class="meta">AI proposes quotes only. Every quote was checked against its source and accepted by a human coder. Scores come from fixed rules in the codebook identified by the hash above.</p>
</body></html>"""
