import json
from datetime import date

import pytest

from baton import cli
from baton.extract import gemini
from baton.extract.mock import MockProvider
from baton.extract.provider import Candidate
from baton.extract.verify import filter_verified, normalise, verify_quote
from baton.ingest.text import html_to_text, load_text
from baton.io import load_case, save_case
from baton.report import render_html, verdict_sentences
from baton.engine import run_case
from baton.schema import Case, Source
from baton.stress import st0, st6

SOURCE = """[[page 3]]
The Company was incorporated on 2 July 1981 under the Companies Act.
[[page 9]]
The Board has eight Independent Directors out of eleven directors.
The Nomination and Remuneration Committee is chaired by an Independent Director.
Mr. X resigned as Chief Financial Officer with effect from 12 October 2015.
"""


def test_verify_exact_normalised_failed():
    assert verify_quote("incorporated on 2 July 1981", SOURCE) == "exact"
    assert verify_quote("The  company was INCORPORATED on 2 July 1981", SOURCE) == "normalised"
    assert verify_quote("The Board has “eight”", 'The Board has "eight"') == "normalised"
    assert verify_quote("incorporated in 1990", SOURCE) == "failed"
    assert verify_quote("", SOURCE) == "failed"
    assert normalise("exam-\n ple") == "example"


def test_mock_provider_finds_and_verifies():
    p = MockProvider()
    cands = p.propose(SOURCE, {"L1": {}, "S2": {}, "S4": {}, "T1": {}}, "annual_report")
    ids = {c.indicator for c in cands}
    assert {"L1", "S2", "S4", "T1"} <= ids
    assert all(c.page in {"3", "9"} for c in cands)
    fake = Candidate(indicator="L1", quote="incorporated in 1990", evidence_type="fact")
    kept, dropped = filter_verified(cands + [fake], SOURCE)
    assert len(dropped) == 1 and len(kept) == len(cands)


def test_ingest_html_and_txt(tmp_path):
    h = tmp_path / "a.html"
    h.write_text("<html><script>x()</script><p>Hello &amp; welcome</p><br>Next</html>")
    t = load_text(h)
    assert "Hello & welcome" in t and "x()" not in t and t.startswith("[[page 1]]")
    f = tmp_path / "b.txt"
    f.write_text("plain")
    assert load_text(f) == "[[page 1]]\nplain"
    assert html_to_text("<b>a</b>").strip().endswith("a")


def test_report_html_and_verdicts():
    case, _ = st0()
    rep = run_case(case)
    html = render_html(rep, case)
    assert rep.config_hash in html and "Unresolved delegation crisis" in html and "Synthetic" in html
    assert any("Unresolved delegation crisis" in s for s in verdict_sentences(rep))
    case6, _ = st6()
    assert any("not a clean bill" in s for s in verdict_sentences(run_case(case6)))


def test_cli_end_to_end(tmp_path, capsys):
    src = tmp_path / "ar.txt"
    src.write_text(SOURCE)
    case = Case(id="demo", firm="Demo Ltd", cutoff=date(2016, 11, 30),
                sources=[Source(id="ar2016", title="Annual report 2016", published=date(2016, 6, 1), group="ar")])
    cpath = tmp_path / "case.json"
    save_case(case, cpath)
    q = tmp_path / "q.json"
    assert cli.main(["scope", str(cpath)]) == 0
    assert cli.main(["extract", "--file", str(src), "--source-id", "ar2016", "--queue", str(q)]) == 0
    queue = json.loads(q.read_text())
    first = next(i for i in queue["items"] if i["indicator"] == "L1")
    assert cli.main(["review", "--queue", str(q)]) == 0
    assert cli.main(["review", "--queue", str(q), "--case", str(cpath), "--accept", first["qid"], "--value", "35.4"]) == 0
    other = next(i for i in queue["items"] if i["qid"] != first["qid"])
    assert cli.main(["review", "--queue", str(q), "--reject", other["qid"]]) == 0
    assert len(load_case(cpath).evidence) == 1
    assert cli.main(["score", str(cpath)]) == 0
    assert cli.main(["score", str(cpath), "--json"]) == 0
    out = tmp_path / "r.html"
    assert cli.main(["report", str(cpath), "--out", str(out)]) == 0 and out.exists()
    assert cli.main(["backtest", "--out", str(tmp_path / "bt.json")]) == 0
    assert cli.main(["site", "--out", str(tmp_path / "site")]) == 0
    assert (tmp_path / "site" / "index.html").exists()


def test_scope_flags_post_cutoff(tmp_path):
    case = Case(id="x", firm="X", cutoff=date(2016, 1, 1),
                sources=[Source(id="s", title="t", published=date(2017, 1, 1))])
    p = tmp_path / "c.json"
    save_case(case, p)
    assert cli.main(["scope", str(p)]) == 1


def test_confusion_matrix():
    cases = [{"id": "a", "split": "validation", "statuses": {"M1": "Confirmed", "M3": "Ruled out", "M4": "Cannot assess", "FIT": "Ruled out"}},
             {"id": "b", "split": "validation", "statuses": {"M1": "Possible", "M3": "Unlikely (weak evidence)"}},
             {"id": "c", "split": "development", "statuses": {"M1": "Confirmed"}}]
    m = cli.confusion(cases, {"a": {"patterns": ["M1", "M3"]}, "b": {"patterns": []}})
    assert m == {"tp": 1, "fp": 1, "fn": 1, "tn": 1, "abstain": 1, "n": 2}


# ---- Gemini provider without network --------------------------------------
def test_gemini_requires_key(monkeypatch):
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)
    with pytest.raises(gemini.GeminiError):
        gemini.GeminiProvider()


def test_gemini_pick_and_propose(monkeypatch):
    monkeypatch.setenv("GEMINI_API_KEY", "test-key")
    monkeypatch.delenv("BATON_LLM_MODEL", raising=False)
    calls = []

    def fake(url, key, body=None, timeout=0):
        calls.append((url, body))
        if body is None:
            return {"models": [
                {"name": "models/gemini-2.5-flash", "supportedGenerationMethods": ["generateContent"]},
                {"name": "models/gemini-9.1-flash-preview", "supportedGenerationMethods": ["generateContent"]},
                {"name": "models/gemini-3.8-flash", "supportedGenerationMethods": ["generateContent"]},
                {"name": "models/gemini-3.8-flash-lite", "supportedGenerationMethods": ["generateContent"]},
                {"name": "models/embed", "supportedGenerationMethods": ["embedContent"]}]}
        if len(calls) == 2:
            raise gemini.GeminiError("HTTP 400: unknown field")
        payload = {"candidates": [{"indicator": "L1", "quote": "incorporated on 2 July 1981", "evidence_type": "fact"}]}
        return {"candidates": [{"content": {"parts": [{"text": json.dumps(payload)}]}}],
                "usageMetadata": {"promptTokenCount": 100, "candidatesTokenCount": 20}}

    monkeypatch.setattr(gemini, "_request", fake)
    p = gemini.GeminiProvider()
    assert p.model == "gemini-3.8-flash"
    out = p.propose(SOURCE, {"L1": {"name": "Firm age", "extraction": "date", "unit": "years"}}, "annual_report")
    assert out[0].quote == "incorporated on 2 July 1981"
    assert "responseFormat" in calls[-1][1]["generationConfig"]
    assert p.log.prompt_tokens == 100 and p.log.errors
    assert "test-key" not in json.dumps(p.log.model_dump())


def test_gemini_gives_up(monkeypatch):
    monkeypatch.setenv("GEMINI_API_KEY", "k")
    monkeypatch.setattr(gemini, "_request", lambda *a, **k: (_ for _ in ()).throw(gemini.GeminiError("HTTP 400: bad")))
    p = gemini.GeminiProvider(model="m", retries=2)
    with pytest.raises(gemini.GeminiError):
        p.propose("x", {"L1": {"name": "a", "extraction": "b", "unit": "c"}}, "annual_report")
