"""Every proposed quote must appear in the source text before a human sees it."""
from __future__ import annotations

import re
import unicodedata

_QUOTES = {"‘": "'", "’": "'", "“": '"', "”": '"', "–": "-", "—": "-", " ": " "}


def normalise(text: str) -> str:
    text = unicodedata.normalize("NFKC", text)
    for a, b in _QUOTES.items():
        text = text.replace(a, b)
    text = re.sub(r"\[\[page \S+\]\]", " ", text)
    text = re.sub(r"-\s*\n\s*", "", text)          # hyphenated line breaks
    return re.sub(r"\s+", " ", text).strip().lower()


def verify_quote(quote: str, source_text: str) -> str:
    """Return 'exact', 'normalised' or 'failed'."""
    if quote and quote in source_text:
        return "exact"
    if quote and normalise(quote) and normalise(quote) in normalise(source_text):
        return "normalised"
    return "failed"


def filter_verified(candidates, source_text):
    kept, dropped = [], []
    for c in candidates:
        how = verify_quote(c.quote, source_text)
        (dropped if how == "failed" else kept).append((c, how))
    return kept, dropped
