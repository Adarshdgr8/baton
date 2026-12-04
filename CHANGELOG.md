# Changelog

## 1.0.0.dev0 (4 Dec 2026)

- Rebuilt the engine from the midterm design after the professor's comments.
- Codebook v1.0 draft: 20 indicators in 7 dimensions under three constructs (life-cycle stage, structure and control, change process) plus one culture construct. CVF removed from scoring.
- Hypotheses H1 to H8 now drive rules M1 to M8 and FIT. Each indicator has a five-level rule, source, window, counting method, missing-data rule and tie-break.
- Primary Indian sources added: Corporate Governance Report, BRSR, LODR Reg 30 filings, shareholding pattern, Reg 23 related-party disclosures.
- Stress tests ST0 to ST10 and golden-file tests. The config hash is locked in the goldens.
- Extraction layer: provider interface, offline mock provider, Gemini over REST, quote verification before human review.
