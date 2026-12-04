"""LLM provider interface. A provider proposes evidence candidates; it never scores."""
from __future__ import annotations

from abc import ABC, abstractmethod
from typing import Optional

from pydantic import BaseModel, Field

from ..schema import EvidenceType


class Candidate(BaseModel):
    """A quote proposed by the extractor. A human must accept it before it becomes evidence."""

    indicator: str = Field(description="Codebook indicator id, for example S1")
    quote: str = Field(description="Exact text copied from the source, no paraphrase")
    page: Optional[str] = Field(None, description="Page reference as given in the source text")
    evidence_type: EvidenceType
    proposed_value: Optional[str] = Field(
        None, description="Raw value the quote supports (number or level code). The coder confirms it.")
    rationale: Optional[str] = None


class CandidateList(BaseModel):
    candidates: list[Candidate]


class RunLog(BaseModel):
    provider: str
    model: str
    prompt_tokens: int = 0
    output_tokens: int = 0
    cost_usd: float = 0.0
    calls: int = 0
    errors: list[str] = []


class LLMProvider(ABC):
    name = "base"

    def __init__(self) -> None:
        self.log = RunLog(provider=self.name, model=getattr(self, "model", "n/a"))

    @abstractmethod
    def propose(self, source_text: str, indicators: dict[str, dict], source_kind: str) -> list[Candidate]:
        """Return candidate quotes for the given indicators from one source document."""


def build_prompt(source_text: str, indicators: dict[str, dict], source_kind: str) -> str:
    lines = [
        "You extract evidence for an organisational-design codebook from an Indian listed company filing.",
        "Rules: copy quotes exactly as they appear, including numbers. Never paraphrase. Never score.",
        "Only propose a quote if it directly supports the indicator's extraction rule. If nothing fits, return an empty list.",
        f"Source kind: {source_kind}. Page markers look like [[page N]].",
        "Indicators:",
    ]
    for iid, ind in indicators.items():
        lines.append(f"- {iid} {ind['name']}: {ind['extraction'].strip()} (unit: {ind['unit']})")
    lines += ["", "Source text:", source_text]
    return "\n".join(lines)
