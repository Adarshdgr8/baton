# Validation protocol (pre-registration)

Written 4 Dec 2026, before any validation case is coded.

## Freeze

1. Code the development cases (Infosys at 30 Nov 2016, Marico, one more) and tune thresholds on them only.
2. Set `meta.status: frozen` and `meta.version: "1.0"` in the codebook, run `baton backtest`, and record the config hash here and in CHANGELOG.md. Commit and tag the commit `codebook-v1.0`.
3. From that point the codebook does not change until every validation case is scored. A change after the freeze means a new version and a fresh validation set.

Frozen hash: (to be filled at freeze)

## Roles

- Label setter: one group member. Opens each source in `candidates.json`, confirms the outcome event and date, and writes `cases/labels.json` with the patterns the outcome corresponds to (for example a founder returning to office maps to M7, a lender takeover after pledge stress maps to M5). The label file stays out of the coders' view until scoring ends.
- Coders: two other members. They build evidence packs from filings dated on or before each cutoff, using `baton extract` and `baton review`, and code independently on the sheet from `baton sheet`.
- Neither the build assistant nor the label setter codes a validation case.

## Selection

A firm qualifies if it is listed on BSE or NSE, has an identifiable promoter group, is past the entrepreneurial stage, and has dated filings before the cutoff. The cutoff is the last quarter end at least nine months before the outcome event. The set mixes troubled and smooth handovers. No case enters from memory: every outcome needs a dated public source.

## Analysis

- Confusion matrix of flagged patterns (Confirmed or Possible) against labels, from `baton backtest`.
- Abstention rate: the share of rule results that are Cannot assess.
- Per-indicator agreement and Cohen's kappa from `baton kappa`; any indicator below 0.6 is reported, and in the development round its rule is rewritten before the freeze.
- Stress tests ST0 to ST10 must still pass.
- One fully worked case.

With about ten firms this is a pilot validation. We report counts and do not compute accuracy percentages with confidence claims the sample cannot support.
