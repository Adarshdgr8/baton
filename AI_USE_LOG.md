# AI use log

Kept as the course requires. Each entry says what the tool did and what people checked.

| Date | Tool | What it did | Human check |
|---|---|---|---|
| Nov 2026 | Claude | Drafted the midterm report text and the first prototype engine | Group edited the report before submission on 13 Nov 2026 |
| 4 Dec 2026 | Claude (Claude Code) | Rebuilt the engine, wrote codebook v1.0 draft, tests, CLI and site from the group's handoff and the professor's comments | Codebook and hypotheses sent to the group lead for review before freezing |

## How AI is used inside Baton

The extraction model (Gemini, through `baton extract --provider gemini`) only proposes quotes with a page reference and a candidate indicator. Every quote is matched against the source text, and unmatched quotes are dropped and logged. A coder then accepts or rejects each one and records the value. The model never assigns a level, a score or a status. Token counts per run are written to the review queue file.
