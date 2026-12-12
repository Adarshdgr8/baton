# Baton

Baton reads the public filings of a listed Indian promoter-led firm and asks three questions. How far has the firm moved from founder control to professional management? Which design misfits put that move at risk? What design options are open?

It was built for the Designing Work Organizations course at IIM Lucknow (Section B, Group 01). The intended users are boards and nomination committees, investors doing organisational diligence, and their advisors.

**Live portal:** https://adarshdgr8.github.io/baton/ runs in the browser with nothing to install and no API key. Pick Infosys, Marico or Fortis Healthcare to see the documents Baton read, the facts it took from them, the seven scores (drawn in 3D with Three.js), the risk patterns and the gaps. The site is built from `web/` and the repository data by `baton site --out docs`; CI fails if `docs/` is out of date.

## How it works

1. **Sources.** Corporate Governance Reports (LODR Reg 27 and Schedule V), BRSR, Reg 30 disclosures, quarterly shareholding patterns, Reg 23 related-party disclosures, earnings-call transcripts and dated press coverage.
2. **Extraction.** A language model proposes quotes with a page reference and a candidate indicator. That is its only job. Each quote is matched against the source text, and anything that does not match is dropped and logged.
3. **Review.** A coder accepts or rejects each quote and records the raw value (a number, or a level code for categorical indicators) following the codebook.
4. **Scoring.** The engine maps each value to a level from 1 to 5 using the codebook, resolves contests between sources, sets confidence, and averages indicators into seven dimensions.
5. **Rules.** Eight misfit patterns (M1 to M8) and one fit pattern are tested with three-valued logic. Each comes out as Confirmed, Possible, Ruled out, Unlikely (weak evidence) or Cannot assess.
6. **Report.** Verdict sentences, the trace behind every rule, the evidence trail, blind spots and design options. Every report prints the codebook hash.

The same evidence with the same codebook always gives the same report. The codebook in `baton/codebook/v1.0.yaml` is the single source of truth: the engine reads it, the report appendix is generated from it, and the site renders it.

## Framework in one paragraph

Life-cycle stage (Daft) sets the design a firm needs. Structure and control covers promoter centralisation, professional depth and dependence on promoter entities. Change process uses Lewin's unfreeze, move and refreeze, with Kotter folded in. Culture enters as one scored dimension, founder-centrality of voice, measured from who speaks for the firm in public. Eight hypotheses link these constructs, and each rule traces back to one of them. The competing values framework is used only to describe trade-offs between options. It does not enter any score.

## Install and run

```bash
pip install -e ".[dev]"
pytest                       # 70+ tests, offline
baton backtest               # stress tests and every case in cases/
baton score cases/development/<case>.json
baton report cases/development/<case>.json --out report.html
baton site --out docs        # rebuild the static demo
```

The final report for all three companies is one PDF, printed from the site's `#report` page. To rebuild it (needs Node and Playwright with Chromium):

```bash
baton site --out docs && node scripts/build_report_pdf.js && baton site --out docs
```

This writes `report/Baton_final_report.pdf`, and the second site build copies it to `docs/` so the site can link to it. Each company's final recommendation (call, reasons with cited facts, actions, checks and hindsight) lives in `cases/context.json`. It is the analysts' reading of the scores and never feeds the engine. The handover score on the site averages the scored dimensions other than size, with founder control, promoter reliance, churn and founder voice reversed, on a 0 to 100 scale.

Extraction from a filing:

```bash
baton extract --file filings/cg_report_2016.pdf --source-id cg2016 --kind cg_report             # offline mock
baton extract --file filings/cg_report_2016.pdf --source-id cg2016 --kind cg_report --provider gemini
baton review                                     # list pending quotes
baton review --case case.json --accept q0003 --value 0.73
```

For Gemini, copy `.env.example` to `.env` and paste the key there. The file is git-ignored. If `BATON_LLM_MODEL` is empty, Baton lists the models your key can reach and picks the newest Flash model, so no model name is hard-coded. Tests, CI and the demo use the offline mock provider and need no key.

## Evidence rules

| Evidence type | Weight |
|---|---|
| Statutory fact (filing, audited statement) | 1.0 |
| Named third party | 0.6 |
| Anonymous-source media | 0.3 |
| Company claim (narrative) | 0.4 |
| Employee voice (aggregate themes only) | 0.2 |
| Inference | 0 |

Confidence is High with two or more independent source groups, at least one fact and no contest. It is Medium with one fact, or with two agreeing non-fact sources from different groups. Everything else is Low, and employee voice alone is always Low. A contest caps confidence at Medium. Evidence 3 to 5 years old drops one level, evidence older than 5 years is context only, and anything after the cutoff is excluded.

## Limits

- The site, the report and the recommendations are AI-generated analysis from a student course project. They are not investment advice and have not been audited. Use them with caution and only after your own review of the sources.

- The development cases were coded knowing their outcomes, so they check consistency. Only the validation set, coded blind after the codebook is frozen, says anything about prediction, and with about ten firms it is a pilot.
- Disclosure quality varies across firms and years. BRSR exists only from FY2022 and earnings-call transcripts are mandatory only from 2022, so older cases have more blind spots.
- Public data shows structure and events. It misses informal influence that never surfaces in a filing or the press.

## Sourcing and privacy

Baton works from documents that are public. It honours site terms and robots.txt, uses no logins and bypasses no CAPTCHA, and prefers filing PDFs that the user downloads over scraping exchange APIs. Officers are analysed in their official capacity only, in line with the DPDP Act 2023. Employee reviews appear only as aggregate themes.

## Repository layout

```
baton/            engine, codebook, schema, extraction, ingest, report, CLI, site builder
cases/            development and validation evidence packs; ground-truth labels kept apart in labels.json
tests/            unit, stress, pipeline and golden-file tests
docs/             live portal for GitHub Pages (generated from web/)
web/              portal source: app.js, engine.js (port of the engine), scene.js (Three.js scenes), vendor/three.min.js (r160, MIT)
app/              Streamlit analyst app
```

## How to cite

Baton v1.0, Designing Work Organizations Group 01, Section B, IIM Lucknow, 2026. Cite the codebook version and config hash printed on the report you are using.
