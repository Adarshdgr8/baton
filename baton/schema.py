"""Data models shared by the engine, extraction layer, CLI and app."""
from __future__ import annotations

from datetime import date
from typing import Literal, Optional, Union

from pydantic import BaseModel, Field

EvidenceType = Literal[
    "fact", "third_party", "third_party_anon", "company_claim", "employee_voice", "inference"
]
Confidence = Literal["High", "Medium", "Low"]
Status = Literal["Confirmed", "Possible", "Ruled out", "Unlikely (weak evidence)", "Cannot assess"]


class Source(BaseModel):
    id: str
    title: str
    publisher: Optional[str] = None
    url: Optional[str] = None
    published: Optional[date] = None
    accessed: Optional[date] = None
    group: Optional[str] = Field(
        None, description="Independence group; two items in the same group are not independent."
    )


class EvidenceItem(BaseModel):
    """One verified quote or data point. The coder records the raw value; the engine maps it to a level."""

    id: str
    indicator: str
    value: Union[float, int, str, None] = Field(
        None, description="Numeric value for numeric indicators, or the level code (1-5) for categorical ones."
    )
    evidence_type: EvidenceType
    source_id: str
    source_group: Optional[str] = None
    date: date
    quote: Optional[str] = None
    page: Optional[str] = None
    note: Optional[str] = None
    verified: bool = True


class Case(BaseModel):
    id: str
    firm: str
    cutoff: date
    split: Literal["development", "validation", "stress", "demo"] = "development"
    synthetic: bool = False
    description: Optional[str] = None
    sources: list[Source] = []
    evidence: list[EvidenceItem] = []


class IndicatorResult(BaseModel):
    id: str
    name: str
    dimension: str
    level: Optional[int] = None
    confidence: Optional[Confidence] = None
    contested: bool = False
    stale: bool = False
    used: list[str] = []
    excluded: dict[str, str] = {}
    reason: Optional[str] = None


class DimensionResult(BaseModel):
    id: str
    name: str
    score: Optional[float] = None
    confidence: Optional[Confidence] = None
    weak: bool = False
    scored: int = 0
    total: int = 0
    indeterminate: bool = False
    label: Optional[str] = None


class ConditionTrace(BaseModel):
    target: str
    op: str
    threshold: float
    observed: Optional[float] = None
    value: Literal["true", "false", "unknown"]
    weak: bool = False


class RuleResult(BaseModel):
    id: str
    name: str
    hypothesis: Union[str, list[str]]
    status: Status
    trace: list[ConditionTrace] = []
    meaning: str = ""
    options: list[dict] = []


class Report(BaseModel):
    case_id: str
    firm: str
    cutoff: date
    config_version: str
    config_hash: str
    stage: Optional[str] = None
    indicators: dict[str, IndicatorResult]
    dimensions: dict[str, DimensionResult]
    rules: dict[str, RuleResult]
    coverage: float
    blind_spots: list[str] = []
