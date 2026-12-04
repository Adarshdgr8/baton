"""Deterministic offline provider for tests, CI and the public demo. No network, no key."""
from __future__ import annotations

import re

from .provider import Candidate, LLMProvider

# keyword patterns per indicator; deliberately simple and transparent
PATTERNS = {
    "L1": r"[^.\n]*\bincorporated\b[^.\n]*",
    "L2": r"[^.\n]*\b(total )?employees\b[^.\n]*\d[^.\n]*",
    "S2": r"[^.\n]*\bindependent directors?\b[^.\n]*",
    "S3": r"[^.\n]*\b(chairman|chairperson)\b[^.\n]*",
    "S4": r"[^.\n]*\bnomination and remuneration committee\b[^.\n]*",
    "S8": r"[^.\n]*\b(pledge|encumber)[a-z]*\b[^.\n]*",
    "T1": r"[^.\n]*\bresign(ed|ation)\b[^.\n]*",
    "T3": r"[^.\n]*\bsuccession\b[^.\n]*",
}


class MockProvider(LLMProvider):
    name = "mock"
    model = "mock-regex-v1"

    def propose(self, source_text, indicators, source_kind):
        self.log.calls += 1
        out: list[Candidate] = []
        page = None
        for line in source_text.splitlines():
            m = re.match(r"\[\[page (\S+)\]\]", line.strip())
            if m:
                page = m.group(1)
                continue
            for iid, pat in PATTERNS.items():
                if iid not in indicators:
                    continue
                for hit in re.finditer(pat, line, flags=re.IGNORECASE):
                    q = hit.group(0).strip()
                    if len(q) > 15:
                        out.append(Candidate(indicator=iid, quote=q, page=page, evidence_type="fact"
                                             if source_kind in {"cg_report", "brsr", "reg30", "shp", "annual_report"}
                                             else "third_party"))
        return out
