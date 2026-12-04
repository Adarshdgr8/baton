"""Inter-coder reliability: percent agreement and Cohen's kappa on coded levels.

Each coder fills the same coding sheet (CSV with columns case_id, indicator, value) independently.
Values are mapped to levels through the codebook, so two coders who record 0.72 and 0.74 for a
ratio that falls in the same band agree.
"""
from __future__ import annotations

import csv
from collections import Counter, defaultdict
from pathlib import Path

from .config import load_config
from .engine import value_to_level

LEVELS = [1, 2, 3, 4, 5]


def read_sheet(path: str | Path, cfg) -> dict[tuple[str, str], int | None]:
    out = {}
    with open(path, newline="", encoding="utf-8") as fh:
        for row in csv.DictReader(fh):
            ind = row["indicator"].strip()
            if ind not in cfg["indicators"]:
                continue
            val = row.get("value", "").strip()
            out[(row["case_id"].strip(), ind)] = value_to_level(cfg["indicators"][ind], val) if val else None
    return out


def cohen_kappa(pairs: list[tuple[int, int]], weighted: bool = False) -> float | None:
    n = len(pairs)
    if n == 0:
        return None
    a_marg = Counter(a for a, _ in pairs)
    b_marg = Counter(b for _, b in pairs)

    def w(i, j):
        return abs(i - j) / (len(LEVELS) - 1) if weighted else (0.0 if i == j else 1.0)

    obs = sum(w(a, b) for a, b in pairs) / n
    exp = sum(a_marg[i] * b_marg[j] * w(i, j) for i in LEVELS for j in LEVELS) / (n * n)
    if exp == 0:
        return 1.0 if obs == 0 else None
    return round(1 - obs / exp, 4)


def compare(sheet_a: str | Path, sheet_b: str | Path, codebook=None) -> dict:
    cfg = load_config(codebook)
    a, b = read_sheet(sheet_a, cfg), read_sheet(sheet_b, cfg)
    per = defaultdict(list)
    missing_mismatch = defaultdict(int)
    for key in sorted(set(a) | set(b)):
        la, lb = a.get(key), b.get(key)
        if la is None and lb is None:
            continue
        if la is None or lb is None:
            missing_mismatch[key[1]] += 1
            continue
        per[key[1]].append((la, lb))
    result = {"config_hash": cfg.hash, "indicators": {}, "overall": {}}
    allpairs = []
    for ind in cfg["indicators"]:
        pairs = per.get(ind, [])
        allpairs += pairs
        if not pairs and not missing_mismatch.get(ind):
            continue
        agree = sum(x == y for x, y in pairs)
        k = cohen_kappa(pairs)
        result["indicators"][ind] = {
            "n": len(pairs), "agreement": round(agree / len(pairs), 4) if pairs else None,
            "kappa": k, "one_coder_missing": missing_mismatch.get(ind, 0),
            "action": "revise rule" if (k is not None and k < 0.6) else "ok" if k is not None else "too few cases",
        }
    result["overall"] = {"n": len(allpairs),
                         "agreement": round(sum(x == y for x, y in allpairs) / len(allpairs), 4) if allpairs else None,
                         "kappa": cohen_kappa(allpairs), "weighted_kappa": cohen_kappa(allpairs, weighted=True)}
    return result


def write_template(path: str | Path, case_ids: list[str], codebook=None) -> None:
    cfg = load_config(codebook)
    with open(path, "w", newline="", encoding="utf-8") as fh:
        w = csv.writer(fh)
        w.writerow(["case_id", "indicator", "indicator_name", "value", "evidence_type", "source_id", "date", "page", "quote", "note"])
        for cid in case_ids:
            for iid, ind in cfg["indicators"].items():
                w.writerow([cid, iid, ind["name"], "", "", "", "", "", "", ""])
