"""Build the DWO report (Word) from report/sections.md plus tables generated from the codebook and engine.

Usage: python scripts/build_report.py [out.docx]
Prose lives in sections.md. Every table and the appendix come from the codebook YAML and the
engine output, so the report cannot drift from the code.
"""
import json
import re
import sys
from pathlib import Path

from docx import Document
from docx.enum.table import WD_TABLE_ALIGNMENT
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml.ns import qn
from docx.shared import Inches, Pt

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
from baton.config import load_config  # noqa: E402
from baton.engine import run_case  # noqa: E402
from baton.io import load_case  # noqa: E402

cfg = load_config()
FONT = "Times New Roman"


def style_doc(doc):
    for name in ("Normal", "Heading 1", "Heading 2", "Heading 3", "Title"):
        st = doc.styles[name]
        st.font.name = FONT
        rf = st.element.rPr.rFonts
        for att in ("w:asciiTheme", "w:hAnsiTheme", "w:eastAsiaTheme", "w:cstheme"):
            if rf.get(qn(att)) is not None:
                del rf.attrib[qn(att)]
        for att in ("w:ascii", "w:hAnsi", "w:eastAsia", "w:cs"):
            rf.set(qn(att), FONT)
        st.font.color.rgb = None
    n = doc.styles["Normal"]
    n.font.size = Pt(12)
    n.paragraph_format.line_spacing = 1.5
    n.paragraph_format.space_after = Pt(6)
    doc.styles["Heading 1"].font.size = Pt(14)
    doc.styles["Heading 2"].font.size = Pt(12)
    doc.styles["Title"].font.size = Pt(18)


def table(doc, header, rows, widths=None, size=9, caption=None):
    if caption:
        p = doc.add_paragraph()
        r = p.add_run(caption)
        r.italic = True
        r.font.size = Pt(10)
    t = doc.add_table(rows=1, cols=len(header))
    t.style = "Table Grid"
    t.alignment = WD_TABLE_ALIGNMENT.CENTER
    for i, h in enumerate(header):
        c = t.rows[0].cells[i]
        c.text = ""
        run = c.paragraphs[0].add_run(str(h))
        run.bold = True
        run.font.size = Pt(size)
    for row in rows:
        cells = t.add_row().cells
        for i, v in enumerate(row):
            cells[i].text = ""
            run = cells[i].paragraphs[0].add_run(str(v))
            run.font.size = Pt(size)
    for row in t.rows:
        for c in row.cells:
            for p in c.paragraphs:
                p.paragraph_format.line_spacing = 1.0
                p.paragraph_format.space_after = Pt(0)
    if widths:
        t.autofit = False
        grid = t._tbl.tblGrid
        for i, gc in enumerate(grid.findall(qn("w:gridCol"))):
            gc.set(qn("w:w"), str(int(widths[i] * 1440)))
        for row in t.rows:
            for i, w in enumerate(widths):
                row.cells[i].width = Inches(w)
    doc.add_paragraph()


def cond(n):
    if "all" in n:
        return " and ".join(f"({cond(x)})" if "any" in x else cond(x) for x in n["all"])
    if "any" in n:
        return " or ".join(cond(x) for x in n["any"])
    return f"{n.get('dim') or n.get('ind')} {n['op']} {n['value']}"


def t_response(doc):
    rows = [
        ["1. Five or six frameworks; CVF and culture weakly integrated",
         "Cut to three constructs plus one culture construct. CVF removed from scoring and used only to describe option trade-offs. Culture scored as founder-centrality of voice from countable public data.",
         "2, 8"],
        ["1. Use Indian data: CG report, BRSR, LODR Reg 30",
         "These are now the primary sources. Each indicator names the document and section (Schedule V, BRSR Section A and B, Reg 30 Schedule III, Reg 31, Reg 23).",
         "4.1, App. A"],
        ["2. Detailed codebook; what data maps to each level 1 to 5",
         "Twenty-one indicators, each with source, unit, window, extraction rule, counting method, a rule for every level, missing-data and tie-break rules and an example.",
         "3, App. A"],
        ["2. Hypotheses linking data to stage and to the rules in Table 3",
         "Eight hypotheses (Table 1) drawn as Figure 1. Every rule traces to a hypothesis and every indicator to a hypothesis.",
         "2"],
        ["2. Replicable extraction and labelling",
         "Coders record raw values and the engine maps them to levels from one shared codebook file. Two-coder reliability with Cohen's kappa; rules below 0.6 are rewritten before the freeze.",
         "3, 6.3"],
    ]
    table(doc, ["Comment", "What changed", "Section"], rows, widths=[2.0, 3.8, 0.8])


def t_hypotheses(doc):
    rows = [[h, v["statement"], " x ".join(v["links"]), v["theory"], ", ".join(v["rules"])]
            for h, v in cfg["hypotheses"].items()]
    table(doc, ["ID", "Hypothesis", "Constructs", "Theory", "Rules"], rows,
          widths=[0.4, 3.0, 0.8, 1.6, 0.8], caption="Table 1. Hypotheses of the integrated framework")


def t_rules(doc):
    rows = []
    for r, v in cfg["rules"].items():
        h = v["hypothesis"]
        rows.append([r, v["name"], ", ".join(h) if isinstance(h, list) else h, cond(v["when"]), v["meaning"]])
    table(doc, ["Rule", "Pattern", "Hyp.", "Condition", "Meaning"], rows,
          widths=[0.45, 1.1, 0.6, 2.2, 2.3], caption="Table 2. Rules, from misfit to fit")


CROSSWALK = [
    ["M1 Unresolved delegation crisis", "Stage >= formalization AND C >= 4 AND P <= 2", "STAGE >= 3 AND C >= 4 AND P <= 2.5", "Same logic; P now averages professional depth (S5) and formalisation (S6)."],
    ["M2 Hollow delegation", "P1 >= 3 AND C >= 4 AND P3 <= 2", "S5 >= 3 AND C >= 3.5 AND T1 >= 3", "Early CXO exits are counted from Reg 30 filings (T1) and scored in the direction of friction."],
    ["M3 Shadow authority", "C1 <= 2 AND (U1 >= 4 OR R2 <= 2 OR R3 <= 2)", "S1 <= 2 AND (K5 >= 3 OR T4 >= 3)", "Public conflict is now a count of founder interventions outside office (K5); a reversal counts at level 3 only if it falls within 36 months of the cutoff."],
    ["M4 Control vacuum", "Stage >= formalization AND S <= 2 AND K <= 2", "STAGE >= 3 AND S6 <= 2 AND T2 >= 3", "Control systems are read from formalisation (S6) and gatekeeper exits, including auditor resignations under Reg 30 (T2)."],
    ["M5 Red-tape layering", "Stage >= formalization AND S >= 4 AND C >= 4", "STAGE >= 3 AND S6 >= 4 AND C >= 4", "Same logic on the new formalisation checklist."],
    ["M6 New structure, old culture", "S >= 3 AND P >= 3 AND (clan culture with U1 >= 4, OR U2 >= 4)", "P >= 3 AND V >= 3.5", "The culture-type classification is dropped; culture is one scored dimension of countable voice indicators."],
    ["M7 Succession cliff", "C >= 4 AND P4 <= 2 AND R4 <= 2", "STAGE >= 3 AND C >= 4 AND S <= 2", "Succession is scored on disclosure depth (T3) and handover design (T5)."],
    ["M8 Dependence lock-in (optional)", "D >= 4 AND C >= 4", "D >= 4 AND C >= 3.5", "No longer optional; D uses related-party flows (S7) and promoter pledge (S8)."],
    ["FIT Managed handover", "C <= 3 AND P >= 4 AND S >= 3 AND K >= 4 AND R1 >= 4 AND R2 = 5", "STAGE >= 3 AND C <= 3 AND P >= 4 AND S >= 4 AND R <= 2 AND V <= 2.5", "Adds stage and culture; uses the new succession and friction dimensions."],
]


def t_crosswalk(doc):
    table(doc, ["Pattern", "Midterm rule", "Revised rule", "What changed"], CROSSWALK,
          widths=[1.3, 1.7, 1.7, 1.9], size=8, caption="Table 2b. Midterm Table 3 rules and their revised form")


def t_indicators(doc):
    rows = [[i, v["name"], v["dimension"], v["source"], v["counting"]] for i, v in cfg["indicators"].items()]
    table(doc, ["ID", "Indicator", "Dim.", "Source", "Counting"], rows,
          widths=[0.4, 1.4, 0.5, 3.2, 1.0], caption="Table 3. Indicators at a glance (full rules in Appendix A)")


def t_worked(doc):
    case = load_case(ROOT / "cases" / "development" / "INFY-2016.json")
    rep = run_case(case, cfg)
    rows = []
    for it in case.evidence:
        ind = rep.indicators[it.indicator]
        rows.append([it.indicator, f"\"{it.quote}\" ({it.source_id}{', p.' + it.page if it.page else ''})",
                     it.value, ind.level, ind.confidence])
    table(doc, ["Ind.", "Evidence (verbatim)", "Value", "Level", "Conf."], rows,
          widths=[0.45, 4.2, 0.6, 0.5, 0.7], size=8, caption="Table 4a. Infosys evidence, value and level")
    drows = [[d.id, d.name, "indeterminate" if d.indeterminate else f"{d.score:.2f}", d.confidence or "", f"{d.scored}/{d.total}"]
             for d in rep.dimensions.values()]
    table(doc, ["Dim.", "Dimension", "Score", "Conf.", "Scored"], drows, widths=[0.5, 2.6, 1.0, 0.8, 0.8],
          caption="Table 4b. Dimension scores")
    rrows = [[r.id, r.name, r.status] for r in rep.rules.values()]
    table(doc, ["Rule", "Pattern", "Status"], rrows, widths=[0.6, 2.6, 2.4],
          caption=f"Table 4c. Rule statuses (codebook v{rep.config_version}, hash {rep.config_hash}, coverage {rep.coverage:.0%})")


def t_ailog(doc):
    rows = []
    for line in (ROOT / "AI_USE_LOG.md").read_text().splitlines():
        if line.startswith("|") and not line.startswith("|---") and "Date" not in line:
            rows.append([c.strip() for c in line.strip("|").split("|")])
    table(doc, ["Date", "Tool", "What it did", "Human check"], rows, widths=[0.9, 1.1, 2.6, 2.0])


def appendix(doc):
    for i, v in cfg["indicators"].items():
        doc.add_heading(f"{i} {v['name']} (dimension {v['dimension']})", level=2)
        if v["kind"] == "numeric":
            levels = "; ".join(f"{b['level']}: {b['rule']}" for b in sorted(v["bands"], key=lambda b: b["level"]))
        else:
            levels = "; ".join(f"{k}: {t}" for k, t in sorted(v["levels"].items()))
        rows = [["Hypotheses", ", ".join(v["hypotheses"])], ["Source", v["source"]], ["Unit", v["unit"]],
                ["Window", v["window"]], ["Extraction", v["extraction"].strip()], ["Counting", v["counting"]],
                ["Levels", levels], ["Missing data", v["missing"]], ["Tie-break", v["tie_break"]],
                ["Example", v["example"]]]
        table(doc, ["Field", "Rule"], rows, widths=[1.2, 5.3], size=8)


def results(doc):
    bt = json.loads(json.dumps(__import__("baton.cli", fromlist=["x"]).backtest_results()))
    passed = sum(s["pass"] for s in bt["stress"])
    doc.add_paragraph(f"At the time of writing, {passed} of {len(bt['stress'])} stress tests pass on codebook "
                      f"v{bt['config_version']} (hash {bt['config_hash']}). Validation results and kappa will be "
                      "added once the group has coded the validation set.")


def build(out: Path):
    doc = Document()
    style_doc(doc)
    for sec in doc.sections:
        sec.left_margin = sec.right_margin = Inches(1)
    text = (ROOT / "report" / "sections.md").read_text()
    first = True
    for block in re.split(r"\n\s*\n", text):
        b = block.strip()
        if not b:
            continue
        if b.startswith("# "):
            if first:
                doc.add_heading(b[2:], level=0)
                p = doc.add_paragraph("Designing Work Organizations, Section B, Group 01. Final report draft.")
                p.alignment = WD_ALIGN_PARAGRAPH.LEFT
                first = False
            else:
                doc.add_heading(b[2:], level=1)
        elif b.startswith("## "):
            doc.add_heading(b[3:], level=2)
        elif b == "[[FIGURE]]":
            doc.add_picture(str(ROOT / "report" / "framework.png"), width=Inches(6.3))
            cap = doc.add_paragraph()
            r = cap.add_run("Figure 1. Integrated framework: constructs, hypotheses and rules (generated from the codebook)")
            r.italic = True
            r.font.size = Pt(10)
        elif b.startswith("[[TABLE:"):
            globals()["t_" + b[8:-2]](doc)
        elif b == "[[APPENDIX]]":
            appendix(doc)
        elif b == "[[RESULTS]]":
            results(doc)
        else:
            doc.add_paragraph(" ".join(b.split("\n")))
    doc.save(out)


def word_count() -> int:
    text = (ROOT / "report" / "sections.md").read_text()
    body = text.split("# References")[0]
    body = re.sub(r"\[\[.*?\]\]", "", body)
    body = re.sub(r"^#+ .*$", "", body, flags=re.M)
    return len(body.split())


if __name__ == "__main__":
    out = Path(sys.argv[1] if len(sys.argv) > 1 else ROOT / "report" / "SecB_Group1_final_draft.docx")
    build(out)
    print(f"wrote {out}; body prose {word_count()} words (tables and appendix excluded)")
