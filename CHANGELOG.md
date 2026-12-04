# Changelog

## 1.0.0.dev1 (4 Dec 2026)

- Reconciled with the commented midterm: pattern IDs and names M1 to M8 restored from its Table 3 (unresolved delegation crisis, hollow delegation, shadow authority, control vacuum, red-tape layering, new structure old culture, succession cliff, dependence lock-in). Hypotheses rewritten so H1 to H8 each feed one pattern.
- Added S9 board meeting intensity from the CG report, which the professor named. 21 indicators.
- Options now carry benefit, risk, assumption and the CVF shift, as in the midterm's Table 8.
- Browser-only portal in docs/ (JavaScript port of the engine, checked against the Python engine on every case plus 150 random ones). Gemini extraction runs from the browser with the user's own key.

## 1.0.0.dev0 (4 Dec 2026)

- Rebuilt the engine from the midterm design after the professor's comments.
- Codebook v1.0 draft: 20 indicators in 7 dimensions under three constructs (life-cycle stage, structure and control, change process) plus one culture construct. CVF removed from scoring.
- Hypotheses H1 to H8 now drive rules M1 to M8 and FIT. Each indicator has a five-level rule, source, window, counting method, missing-data rule and tie-break.
- Primary Indian sources added: Corporate Governance Report, BRSR, LODR Reg 30 filings, shareholding pattern, Reg 23 related-party disclosures.
- Stress tests ST0 to ST10 and golden-file tests. The config hash is locked in the goldens.
- Extraction layer: provider interface, offline mock provider, Gemini over REST, quote verification before human review.
