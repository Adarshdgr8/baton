from __future__ import annotations

import json
from pathlib import Path

from .schema import Case


def load_case(path: str | Path) -> Case:
    return Case.model_validate_json(Path(path).read_text(encoding="utf-8"))


def save_case(case: Case, path: str | Path) -> None:
    Path(path).write_text(case.model_dump_json(indent=2), encoding="utf-8")


def load_dotenv(path: str | Path = ".env") -> None:
    """Minimal .env loader so the key never has to be typed into code."""
    import os

    p = Path(path)
    if not p.exists():
        return
    for line in p.read_text().splitlines():
        line = line.strip()
        if line and not line.startswith("#") and "=" in line:
            k, v = line.split("=", 1)
            os.environ.setdefault(k.strip(), v.strip().strip('"').strip("'"))


def dump(obj, path: str | Path) -> None:
    Path(path).write_text(json.dumps(obj, indent=2, default=str), encoding="utf-8")
