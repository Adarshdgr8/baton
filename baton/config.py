"""Load the codebook and compute its hash. The hash is printed on every report."""
from __future__ import annotations

import copy
import hashlib
import json
from functools import lru_cache
from pathlib import Path

import yaml

CODEBOOK_DIR = Path(__file__).parent / "codebook"
DEFAULT_CODEBOOK = CODEBOOK_DIR / "v1.0.yaml"


class Config(dict):
    @property
    def version(self) -> str:
        return str(self["meta"]["version"])

    @property
    def hash(self) -> str:
        return config_hash(self)


def config_hash(cfg: dict) -> str:
    """SHA-256 of the canonical JSON form, first 12 hex characters.

    Canonical JSON means comments and key order in the YAML do not change the hash;
    any change of substance does.
    """
    canonical = json.dumps(_stringify_keys(cfg), sort_keys=True, separators=(",", ":"), default=str)
    return hashlib.sha256(canonical.encode("utf-8")).hexdigest()[:12]


def load_config(path: str | Path | None = None) -> Config:
    p = Path(path) if path else DEFAULT_CODEBOOK
    return Config(copy.deepcopy(_load(str(p.resolve()))))


@lru_cache(maxsize=8)
def _load(path: str) -> Config:
    with open(path, encoding="utf-8") as fh:
        return Config(yaml.safe_load(fh))


def _stringify_keys(obj):
    if isinstance(obj, dict):
        return {str(k): _stringify_keys(v) for k, v in obj.items()}
    if isinstance(obj, list):
        return [_stringify_keys(v) for v in obj]
    return obj
