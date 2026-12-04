"""Turn filings into text with page markers, and keep a source registry with access dates."""
from __future__ import annotations

import html
import re
from datetime import date
from pathlib import Path


def pdf_to_text(path: str | Path) -> str:
    import pdfplumber

    parts = []
    with pdfplumber.open(str(path)) as pdf:
        for i, page in enumerate(pdf.pages, start=1):
            parts.append(f"[[page {i}]]\n{page.extract_text() or ''}")
    return "\n".join(parts)


def html_to_text(raw: str) -> str:
    raw = re.sub(r"(?is)<(script|style).*?</\1>", " ", raw)
    raw = re.sub(r"(?i)<br\s*/?>|</p>|</div>|</li>|</tr>", "\n", raw)
    text = html.unescape(re.sub(r"<[^>]+>", " ", raw))
    return "[[page 1]]\n" + re.sub(r"[ \t]+", " ", text)


def load_text(path: str | Path) -> str:
    p = Path(path)
    suffix = p.suffix.lower()
    if suffix == ".pdf":
        return pdf_to_text(p)
    raw = p.read_text(encoding="utf-8", errors="replace")
    if suffix in {".html", ".htm"}:
        return html_to_text(raw)
    return raw if raw.lstrip().startswith("[[page") else "[[page 1]]\n" + raw


def register(path: str | Path, source_id: str, title: str, kind: str, published: date | None = None,
             url: str | None = None, group: str | None = None) -> dict:
    return {"id": source_id, "title": title, "kind": kind, "file": str(path), "url": url,
            "published": published.isoformat() if published else None,
            "accessed": date.today().isoformat(), "group": group or source_id}
