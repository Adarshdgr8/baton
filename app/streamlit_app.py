"""Baton analyst app: register filings, extract and verify quotes, review, score, report.

Run locally with `streamlit run app/streamlit_app.py`. The Gemini key is read from the
environment, a local .env file, or Streamlit secrets; it is never typed into the page or saved.
"""
from __future__ import annotations

import os
import sys
import tempfile
from datetime import date
from pathlib import Path

import streamlit as st

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from baton.config import load_config  # noqa: E402
from baton.engine import run_case  # noqa: E402
from baton.extract.mock import MockProvider  # noqa: E402
from baton.extract.verify import filter_verified  # noqa: E402
from baton.ingest.text import load_text  # noqa: E402
from baton.io import load_dotenv  # noqa: E402
from baton.report import render_html, verdict_sentences  # noqa: E402
from baton.schema import Case, EvidenceItem, Source  # noqa: E402

KINDS = ["cg_report", "brsr", "annual_report", "reg30", "shp", "transcript", "press", "media"]
TYPES = ["fact", "third_party", "third_party_anon", "company_claim", "employee_voice", "inference"]

st.set_page_config(page_title="Baton", layout="wide")
cfg = load_config()
load_dotenv()
try:
    if "GEMINI_API_KEY" in st.secrets and not os.environ.get("GEMINI_API_KEY"):
        os.environ["GEMINI_API_KEY"] = st.secrets["GEMINI_API_KEY"]
except Exception:
    pass

if "case" not in st.session_state:
    st.session_state.case = Case(id="new", firm="", cutoff=date.today())
    st.session_state.queue = []
    st.session_state.texts = {}
    st.session_state.runs = []
case: Case = st.session_state.case

st.title("Baton")
st.caption(f"Codebook v{cfg.version} · config hash {cfg.hash}")

with st.sidebar:
    st.header("Case")
    up = st.file_uploader("Load a case JSON", type="json")
    if up is not None and st.button("Load case"):
        st.session_state.case = Case.model_validate_json(up.read())
        st.rerun()
    case.firm = st.text_input("Firm", case.firm)
    case.id = st.text_input("Case id", case.id)
    case.cutoff = st.date_input("Cutoff", case.cutoff)
    st.download_button("Download case JSON", case.model_dump_json(indent=2), file_name=f"{case.id}.json")
    has_key = bool(os.environ.get("GEMINI_API_KEY"))
    provider_name = st.radio("Extractor", ["mock (offline)", "gemini"], index=1 if has_key else 0,
                             help="Gemini needs GEMINI_API_KEY in .env or Streamlit secrets.")

tab_src, tab_rev, tab_ev, tab_rep = st.tabs(["1 Filings", "2 Review quotes", "3 Evidence", "4 Report"])

with tab_src:
    st.subheader("Add a filing")
    f = st.file_uploader("PDF, HTML or text", type=["pdf", "html", "htm", "txt"])
    c1, c2, c3 = st.columns(3)
    sid = c1.text_input("Source id", "cg2016")
    kind = c2.selectbox("Kind", KINDS)
    pub = c3.date_input("Published", date.today(), key="pub")
    title = st.text_input("Title", "")
    url = st.text_input("Public URL (optional)", "")
    group = st.text_input("Independence group", "", help="Items in the same group are not independent.")
    inds = st.multiselect("Indicators to extract", list(cfg["indicators"]), default=list(cfg["indicators"]))
    if f is not None and st.button("Extract and verify"):
        with tempfile.NamedTemporaryFile(suffix=Path(f.name).suffix, delete=False) as tmp:
            tmp.write(f.read())
        text = load_text(tmp.name)
        st.session_state.texts[sid] = text
        if not any(s.id == sid for s in case.sources):
            case.sources.append(Source(id=sid, title=title or f.name, url=url or None, published=pub,
                                       accessed=date.today(), group=group or sid))
        if provider_name == "gemini":
            from baton.extract.gemini import GeminiProvider
            prov = GeminiProvider()
        else:
            prov = MockProvider()
        with st.spinner(f"Extracting with {prov.name} ({prov.model})"):
            cands = prov.propose(text, {k: cfg["indicators"][k] for k in inds}, kind)
        kept, dropped = filter_verified(cands, text)
        for c, how in kept:
            st.session_state.queue.append({"source_id": sid, "match": how, **c.model_dump()})
        st.session_state.runs.append(prov.log.model_dump())
        st.success(f"{len(kept)} quotes verified and queued. {len(dropped)} dropped because they were not in the source.")
    if st.session_state.runs:
        st.caption("Run log")
        st.json(st.session_state.runs[-1])

with tab_rev:
    st.subheader("Accept or reject each quote")
    st.caption("Record the raw value the codebook asks for. For categorical indicators, record the level code 1 to 5.")
    for n, q in enumerate(list(st.session_state.queue)):
        ind = cfg["indicators"].get(q["indicator"], {})
        with st.expander(f"{q['indicator']} {ind.get('name', '')} · p.{q.get('page')} · {q['match']} match"):
            st.write(f"> {q['quote']}")
            st.caption(ind.get("extraction", ""))
            if ind.get("kind") == "categorical":
                st.caption(" | ".join(f"{k}: {v}" for k, v in ind["levels"].items()))
            c1, c2, c3 = st.columns(3)
            val = c1.text_input("Value", q.get("proposed_value") or "", key=f"v{n}")
            etype = c2.selectbox("Evidence type", TYPES, index=TYPES.index(q["evidence_type"]), key=f"t{n}")
            when = c3.date_input("Event or publication date", case.cutoff, key=f"d{n}")
            a, r = st.columns(2)
            if a.button("Accept", key=f"a{n}") and val:
                src = next(s for s in case.sources if s.id == q["source_id"])
                case.evidence.append(EvidenceItem(
                    id=f"{case.id}-{len(case.evidence) + 1:03d}", indicator=q["indicator"], value=val,
                    evidence_type=etype, source_id=src.id, source_group=src.group, date=when,
                    quote=q["quote"], page=q.get("page")))
                st.session_state.queue.pop(n)
                st.rerun()
            if r.button("Reject", key=f"r{n}"):
                st.session_state.queue.pop(n)
                st.rerun()

with tab_ev:
    st.subheader("Accepted evidence")
    st.dataframe([e.model_dump() for e in case.evidence], width="stretch")

with tab_rep:
    if not case.firm:
        st.info("Name the firm in the sidebar first.")
    else:
        rep = run_case(case, cfg)
        for s in verdict_sentences(rep):
            st.write(s)
        st.dataframe([{"rule": r.id, "pattern": r.name, "status": r.status} for r in rep.rules.values()],
                     width="stretch")
        html = render_html(rep, case)
        st.download_button("Download HTML report", html, file_name=f"baton_{case.id}.html")
        st.iframe(html, height=900)
