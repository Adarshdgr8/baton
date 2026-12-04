/* Baton portal: runs entirely in the browser. Data comes from data/*.json built from the repository.
 * The Gemini key, if given, stays in this browser and is sent only to Google's API. */
(function () {
  "use strict";
  const E = window.BatonEngine;
  const $ = (s, el = document) => el.querySelector(s);
  const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const store = {
    get(k, d) { try { const v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* storage unavailable */ } },
    del(k) { try { localStorage.removeItem(k); } catch { /* ignore */ } },
  };
  const TYPES = ["fact", "third_party", "third_party_anon", "company_claim", "employee_voice", "inference"];
  const KINDS = ["cg_report", "brsr", "annual_report", "reg30", "shp", "transcript", "press", "media"];
  const STATUS_CLASS = (s) => "s-" + s.split(" ")[0];
  const pill = (s) => `<span class="pill ${STATUS_CLASS(s)}">${esc(s)}</span>`;
  const fmt = (x) => (x === null || x === undefined ? "n/a" : typeof x === "number" && !Number.isInteger(x) ? x.toFixed(2) : String(x));
  const today = () => new Date().toISOString().slice(0, 10);

  let CFG = null, CASES = [], BACKTEST = null;
  const texts = {}; // source id -> extracted text (kept in memory only)

  async function loadData() {
    const [cfg, idx, bt] = await Promise.all(["data/codebook.json", "data/cases/index.json", "data/backtest.json"]
      .map((u) => fetch(u).then((r) => r.json())));
    CFG = cfg; BACKTEST = bt;
    CASES = await Promise.all(idx.map((f) => fetch("data/cases/" + f).then((r) => r.json())));
    $("#foot-hash").textContent = `Codebook v${CFG.meta.version} · config hash ${CFG.__hash}`;
  }

  /* ------------------------------------------------------------------ report */
  function verdictSentences(rep) {
    const out = [];
    const flagged = Object.values(rep.rules).filter((r) => (r.status === "Confirmed" || r.status === "Possible") && r.id !== "FIT");
    const fit = rep.rules.FIT;
    if (rep.stage) out.push(`${rep.firm} reads as ${/^[aeiou]/i.test(rep.stage) ? "an" : "a"} ${rep.stage.toLowerCase()}-stage firm at the cutoff of ${rep.cutoff}.`);
    for (const r of flagged) out.push(`${r.name} (${r.id}) ${r.status === "Confirmed" ? "is confirmed" : "is possible but rests on weak or contested evidence"}. ${r.meaning}`);
    if (fit && (fit.status === "Confirmed" || fit.status === "Possible")) out.push("The managed-handover pattern holds" + (fit.status === "Confirmed" ? " on strong evidence." : ", though some inputs are weak."));
    if (!flagged.length && !(fit && (fit.status === "Confirmed" || fit.status === "Possible"))) {
      const na = Object.values(rep.rules).filter((r) => r.status === "Cannot assess").length;
      out.push(`No misfit pattern is supported. ${na} of ${Object.keys(rep.rules).length} patterns cannot be assessed on the evidence available, so this is not a clean bill of health.`);
    }
    out.push(`Coverage is ${Math.round(rep.coverage * 100)}% of indicators.`);
    return out;
  }

  function reportHTML(rep, cs) {
    const rules = Object.values(rep.rules).map((r) => {
      const tr = r.trace.map((t) => `${t.target} ${fmt(t.observed)} ${t.op} ${t.threshold}: ${t.value}${t.weak ? " (weak)" : ""}`).join("; ");
      const h = Array.isArray(r.hypothesis) ? r.hypothesis.join(", ") : r.hypothesis;
      return `<tr><td>${esc(r.id)}</td><td>${esc(r.name)}</td><td>${esc(h)}</td><td>${pill(r.status)}</td><td class="trace">${esc(tr)}</td></tr>`;
    }).join("");
    const dims = Object.values(rep.dimensions).map((d) => `<tr><td>${esc(d.id)}</td><td>${esc(d.name)}${d.label ? ` <span class="tag">${esc(d.label)}</span>` : ""}</td><td>${d.indeterminate ? "Indeterminate" : fmt(d.score)}</td><td>${esc(d.confidence || "")}${d.weak ? " (weak)" : ""}</td><td>${d.scored}/${d.total}</td></tr>`).join("");
    const inds = Object.values(rep.indicators).map((i) => `<tr><td>${esc(i.id)}</td><td>${esc(i.name)}</td><td>${fmt(i.level)}</td><td>${esc(i.confidence || "")}</td><td>${i.contested ? "contested " : ""}${i.stale ? "stale" : ""}</td><td class="small">${esc(i.used.join(", "))}</td></tr>`).join("");
    const opts = Object.values(rep.rules).filter((r) => r.status === "Confirmed" || r.status === "Possible")
      .flatMap((r) => r.options.map((o) => `<tr><td>${esc(r.id)} ${esc(r.name)}</td><td>${esc(o.option)}</td><td>${esc(o.benefit)}</td><td>${esc(o.risk)}</td><td>${esc(o.assumption)}</td><td>${esc(o.cvf || "")}</td></tr>`)).join("");
    const src = Object.fromEntries((cs.sources || []).map((s) => [s.id, s]));
    const ev = [...(cs.evidence || [])].sort((a, b) => (a.indicator + a.id < b.indicator + b.id ? -1 : 1)).map((it) => {
      const s = src[it.source_id];
      const title = s ? esc(s.title) : esc(it.source_id);
      const link = s && s.url ? `<a href="${esc(s.url)}" target="_blank" rel="noopener">${title}</a>` : title;
      return `<tr><td>${esc(it.id)}</td><td>${esc(it.indicator)}</td><td>${esc(it.value)}</td><td>${esc(it.evidence_type)}</td><td>${esc(it.date)}</td><td>${link}${it.page ? " p." + esc(it.page) : ""}</td><td class="quote">${esc(it.quote || "")}${it.note ? `<br><em>${esc(it.note)}</em>` : ""}</td></tr>`;
    }).join("");
    return `
      <p class="meta">Case ${esc(rep.case_id)} · cutoff ${esc(rep.cutoff)} · codebook v${esc(rep.config_version)} · config hash ${esc(rep.config_hash)}</p>
      ${cs.synthetic ? '<p class="warn">Synthetic test case. Not a real firm.</p>' : ""}
      ${cs.description ? `<p class="mut small">${esc(cs.description)}</p>` : ""}
      <h3>Verdict</h3><div class="verdict">${verdictSentences(rep).map((s) => `<p>${esc(s)}</p>`).join("")}</div>
      <h3>Patterns</h3><div class="tbl"><table><tr><th>Rule</th><th>Pattern</th><th>Hyp.</th><th>Status</th><th>Why (trace)</th></tr>${rules}</table></div>
      <h3>Dimensions</h3><div class="tbl"><table><tr><th>ID</th><th>Dimension</th><th>Score</th><th>Confidence</th><th>Scored</th></tr>${dims}</table></div>
      <h3>Design options</h3>${opts ? `<div class="tbl"><table><tr><th>Pattern</th><th>Option</th><th>Benefit</th><th>Risk</th><th>Assumption</th><th>CVF shift</th></tr>${opts}</table></div>` : '<p class="mut">No pattern is flagged, so no options are proposed.</p>'}
      <h3>Blind spots</h3><ul class="small">${rep.blind_spots.map((b) => `<li>${esc(b)}</li>`).join("") || "<li>None.</li>"}</ul>
      <details><summary>Indicator levels</summary><div class="tbl"><table><tr><th>ID</th><th>Indicator</th><th>Level</th><th>Conf.</th><th>Flags</th><th>Evidence</th></tr>${inds}</table></div></details>
      <details open><summary>Evidence trail (${(cs.evidence || []).length} items)</summary><div class="tbl"><table><tr><th>ID</th><th>Ind.</th><th>Value</th><th>Type</th><th>Date</th><th>Source</th><th>Quote</th></tr>${ev}</table></div></details>`;
  }

  function run(cs) { const r = E.runCase(cs, CFG); r.config_hash = CFG.__hash; return r; }

  /* ------------------------------------------------------------------ views */
  function viewHome() {
    const real = CASES.filter((c) => !c.synthetic);
    const passed = BACKTEST.stress.filter((s) => s.pass).length;
    return `
      <h1>Is the founder really handing over the baton?</h1>
      <p class="lead">Baton reads the public filings of a listed Indian promoter-led firm and tests how far it has moved from founder control to professional management, which design misfits threaten that move, and what options a board has.</p>
      <div class="actions"><a class="btn primary" href="#analyse">Analyse a firm</a><a class="btn" href="#cases">See the worked cases</a><a class="btn" href="#codebook">Read the codebook</a></div>
      <h2>How it works</h2>
      <div class="grid steps">
        <div class="card"><h3><span class="num">1</span>Read filings</h3><p class="small">Corporate Governance Report, BRSR, Reg 30 disclosures, shareholding pattern, related-party notes, earnings-call transcripts.</p></div>
        <div class="card"><h3><span class="num">2</span>AI proposes, a person checks</h3><p class="small">Gemini only suggests quotes. Each quote is matched against the source text, and a coder accepts it and records the value.</p></div>
        <div class="card"><h3><span class="num">3</span>Fixed rules score</h3><p class="small">${Object.keys(CFG.indicators).length} indicators roll up into ${Object.keys(CFG.dimensions).length} dimensions. ${Object.keys(CFG.rules).length} patterns are tested with three-valued logic, so weak evidence never produces a negative verdict.</p></div>
        <div class="card"><h3><span class="num">4</span>Report with its evidence</h3><p class="small">Verdict, the trace behind each pattern, design options, blind spots and every quote, stamped with the codebook hash.</p></div>
      </div>
      <h2>Integrated framework</h2>
      <p class="mut small">Three constructs and one culture construct feed eight hypotheses. Each hypothesis feeds one of the patterns from the midterm's Table 3.</p>
      <img class="fig" src="framework.png" alt="Constructs feed hypotheses H1 to H8, which feed patterns M1 to M8 and the managed-handover fit pattern">
      <h2>Current state of testing</h2>
      <div class="grid">
        <div class="card"><b>${passed} of ${BACKTEST.stress.length}</b><div class="small mut">stress tests pass on this codebook</div></div>
        <div class="card"><b>${real.length}</b><div class="small mut">development cases built from verified filings (${real.map((c) => esc(c.firm)).join(", ")})</div></div>
        <div class="card"><b>Pilot</b><div class="small mut">validation on unseen firms is pre-registered and not yet coded</div></div>
      </div>`;
  }

  function viewCases(id) {
    if (id) {
      const cs = CASES.find((c) => c.id === id);
      if (!cs) return `<p>Case not found. <a href="#cases">Back</a></p>`;
      return `<p><a href="#cases">All cases</a></p><h1>${esc(cs.firm)}</h1>
        <div class="actions"><button data-act="open-in-analyser" data-id="${esc(cs.id)}">Open a copy in the analyser</button></div>
        ${reportHTML(run(cs), cs)}`;
    }
    const row = (c) => {
      const r = run(c);
      const flagged = Object.values(r.rules).filter((x) => x.status === "Confirmed" || x.status === "Possible").map((x) => x.id).join(", ") || "none";
      return `<tr><td><a href="#cases/${esc(c.id)}">${esc(c.id)}</a></td><td>${esc(c.firm)}</td><td>${esc(c.split)}${c.synthetic ? " (synthetic)" : ""}</td><td>${esc(c.cutoff)}</td><td>${Math.round(r.coverage * 100)}%</td><td>${esc(flagged)}</td></tr>`;
    };
    const real = CASES.filter((c) => !c.synthetic), synth = CASES.filter((c) => c.synthetic);
    return `<h1>Cases</h1><p class="lead">Development cases are built from filings and dated press coverage, with every quote shown. Stress tests are synthetic and check that the engine follows its own rules.</p>
      <h2>Development cases</h2><div class="tbl"><table><tr><th>Case</th><th>Firm</th><th>Split</th><th>Cutoff</th><th>Coverage</th><th>Flagged</th></tr>${real.map(row).join("")}</table></div>
      <h2>Stress tests</h2><div class="tbl"><table><tr><th>Case</th><th>Firm</th><th>Split</th><th>Cutoff</th><th>Coverage</th><th>Flagged</th></tr>${synth.map(row).join("")}</table></div>
      <div class="tbl small">${BACKTEST.stress.map((s) => `<p><b>${esc(s.id)}</b> ${s.pass ? "passes" : "FAILS"}: ${esc(s.description || "")}</p>`).join("")}</div>`;
  }

  function cond(n) {
    if (n.all) return n.all.map((x) => (x.any ? `(${cond(x)})` : cond(x))).join(" AND ");
    if (n.any) return n.any.map(cond).join(" OR ");
    return `${n.dim || n.ind} ${n.op} ${n.value}`;
  }
  function levelsText(v) {
    return v.kind === "numeric"
      ? [...v.bands].sort((a, b) => a.level - b.level).map((b) => `${b.level}: ${esc(b.rule)}`).join("<br>")
      : Object.entries(v.levels).map(([k, t]) => `${k}: ${esc(t)}`).join("<br>");
  }
  function viewCodebook() {
    const hyp = Object.entries(CFG.hypotheses).map(([h, v]) => `<tr><td>${h}</td><td>${esc(v.statement)}</td><td>${esc(v.links.join(" x "))}</td><td>${esc(v.theory)}</td><td>${esc(v.rules.join(", "))}</td></tr>`).join("");
    const rules = Object.entries(CFG.rules).map(([r, v]) => `<tr><td>${r}</td><td>${esc(v.name)}</td><td>${esc([].concat(v.hypothesis).join(", "))}</td><td class="trace">${esc(cond(v.when))}</td><td>${esc(v.meaning)}</td></tr>`).join("");
    const dims = Object.entries(CFG.dimensions).map(([d, v]) => `<tr><td>${d}</td><td>${esc(v.name)}</td><td>${esc(v.construct)} ${esc(CFG.constructs[v.construct].name)}</td><td>${esc(v.indicators.join(", "))}</td></tr>`).join("");
    const inds = Object.entries(CFG.indicators).map(([i, v]) => `<details data-search="${esc((i + " " + v.name + " " + v.source).toLowerCase())}"><summary><b>${i}</b> ${esc(v.name)} <span class="tag">${esc(v.dimension)}</span> <span class="tag">${esc(v.counting)}</span></summary>
      <dl><dt>Hypotheses</dt><dd>${esc(v.hypotheses.join(", "))}</dd><dt>Source</dt><dd>${esc(v.source)}</dd><dt>Unit and window</dt><dd>${esc(v.unit)}; ${esc(v.window)}</dd>
      <dt>Extraction rule</dt><dd>${esc(v.extraction)}</dd><dt>Levels</dt><dd>${levelsText(v)}</dd><dt>Missing data</dt><dd>${esc(v.missing)}</dd>
      <dt>Tie-break</dt><dd>${esc(v.tie_break)}</dd><dt>Worked example</dt><dd>${esc(v.example)}</dd></dl></details>`).join("");
    return `<h1>Codebook v${esc(CFG.meta.version)}</h1><p class="lead">One file drives the engine, this page and the report appendix. Config hash <code>${esc(CFG.__hash)}</code>.</p>
      <h2>Dimensions</h2><div class="tbl"><table><tr><th>ID</th><th>Dimension</th><th>Construct</th><th>Indicators</th></tr>${dims}</table></div>
      <h2>Hypotheses</h2><div class="tbl"><table><tr><th>ID</th><th>Hypothesis</th><th>Links</th><th>Theory</th><th>Rules</th></tr>${hyp}</table></div>
      <h2>Patterns (Table 3, misfit to fit)</h2><div class="tbl"><table><tr><th>ID</th><th>Pattern</th><th>Hyp.</th><th>Condition</th><th>Meaning</th></tr>${rules}</table></div>
      <h2>Indicators</h2><input id="ind-search" placeholder="Filter indicators, for example board, pledge, transcript"><div id="ind-list">${inds}</div>`;
  }

  function viewMethod() {
    const w = CFG.evidence.weights;
    return `<h1>Method</h1>
      <h2>Evidence weights and confidence</h2>
      <div class="tbl"><table><tr><th>Evidence type</th><th>Weight</th><th>Meaning</th></tr>${Object.entries(w).map(([k, v]) => `<tr><td>${esc(k)}</td><td>${v}</td><td>${esc(CFG.evidence.definitions[k])}</td></tr>`).join("")}</table></div>
      <p>${Object.entries(CFG.confidence.rules).map(([k, v]) => `<b>${k}.</b> ${esc(v)}`).join(" ")}</p>
      <p>Contest: ${esc(CFG.evidence.contest.resolution)} Confidence is capped at ${esc(CFG.evidence.contest.confidence_cap)}.</p>
      <p>Recency: evidence up to ${CFG.evidence.recency.full_weight_years} years before the cutoff counts normally; 3 to ${CFG.evidence.recency.context_only_years} years old drops one confidence level; older is context only; anything after the cutoff is excluded.</p>
      <h2>Rule statuses</h2><div class="tbl"><table>${Object.entries(CFG.statuses).map(([k, v]) => `<tr><td>${pill(k)}</td><td>${esc(v)}</td></tr>`).join("")}</table></div>
      <h2>Response to the professor's comments</h2>
      <div class="tbl"><table><tr><th>Comment</th><th>What changed</th></tr>
      <tr><td>Too many frameworks; CVF and culture not integrated into scoring</td><td>Three constructs plus one culture construct. CVF is used only to describe the trade-off of each option. Culture is scored as founder-centrality of voice from countable data.</td></tr>
      <tr><td>Use CG report (committees, board meetings), BRSR, Reg 30</td><td>These are the primary sources. Board meetings (S9), committee control (S4), BRSR headcount and responsibility (L2, S6), Reg 30 exits and transcripts (T1, T2, T4, K1).</td></tr>
      <tr><td>Detailed codebook: what data maps to C 1/2/3/4/5</td><td>Every indicator has a rule for each level, a source, window, counting method, missing-data and tie-break rules, and an example. See the codebook page.</td></tr>
      <tr><td>Hypotheses linking data to stage and the 8 rules in Table 3</td><td>H1 to H8 each feed one Table 3 pattern; the figure on the overview page shows the links.</td></tr>
      <tr><td>Replicable extraction and labelling</td><td>Coders record raw values and the engine maps them to levels. Two-coder agreement and Cohen's kappa are computed per indicator before the codebook is frozen.</td></tr></table></div>
      <h2>Sourcing and privacy</h2><p>Public documents only. Site terms and robots.txt are respected, no logins, no CAPTCHA bypass. Officers are analysed in their official capacity only (DPDP Act 2023). Employee reviews appear only as aggregate themes.</p>`;
  }

  /* ------------------------------------------------------------------ analyser */
  const blankCase = () => ({ id: "NEW-1", firm: "", cutoff: today(), split: "demo", synthetic: false, description: "", sources: [], evidence: [] });
  let WORK = null, QUEUE = [];
  function saveWork() { store.set("baton.work", WORK); store.set("baton.queue", QUEUE); }

  function indOptions(sel) {
    return Object.entries(CFG.indicators).map(([i, v]) => `<option value="${i}" ${i === sel ? "selected" : ""}>${i} ${esc(v.name)}</option>`).join("");
  }
  function srcOptions(sel) {
    return WORK.sources.map((s) => `<option value="${esc(s.id)}" ${s.id === sel ? "selected" : ""}>${esc(s.id)}</option>`).join("");
  }
  function guide(indId) {
    const v = CFG.indicators[indId];
    return `<div class="small mut"><b>${esc(v.unit)}</b>. ${esc(v.extraction)}<br>${levelsText(v)}</div>`;
  }

  function viewAnalyse() {
    const key = sessionKey();
    const rep = run(WORK);
    const evRows = WORK.evidence.map((it, n) => `<tr><td>${esc(it.indicator)}</td><td>${esc(it.value)}</td><td>${esc(it.evidence_type)}</td><td>${esc(it.date)}</td><td>${esc(it.source_id)}</td><td class="quote">${esc(it.quote || "")}</td><td><button class="link" data-act="del-ev" data-n="${n}">remove</button></td></tr>`).join("");
    const srcRows = WORK.sources.map((s, n) => `<tr><td>${esc(s.id)}</td><td>${esc(s.title)}</td><td>${esc(s.kind || "")}</td><td>${esc(s.published || "")}</td><td>${esc(s.group || "")}</td><td>${texts[s.id] ? `${texts[s.id].length.toLocaleString()} chars loaded` : '<span class="mut">no text</span>'}</td><td><button class="link" data-act="del-src" data-n="${n}">remove</button></td></tr>`).join("");
    const queue = QUEUE.map((q, n) => `<div class="card cand"><div><b>${esc(q.indicator)}</b> ${esc(CFG.indicators[q.indicator]?.name || "")} <span class="tag">${esc(q.source_id)}${q.page ? " p." + esc(q.page) : ""}</span> <span class="tag">${esc(q.match)} match</span></div>
        <p class="quote">"${esc(q.quote)}"</p>${q.rationale ? `<p class="small mut">Model note: ${esc(q.rationale)}</p>` : ""}${guide(q.indicator)}
        <div class="form"><div><label>Value (number, or level 1 to 5)</label><input data-q="${n}" data-f="value" value="${esc(q.proposed_value || "")}"></div>
        <div><label>Evidence type</label><select data-q="${n}" data-f="evidence_type">${TYPES.map((t) => `<option ${t === q.evidence_type ? "selected" : ""}>${t}</option>`).join("")}</select></div>
        <div><label>Event or publication date</label><input type="date" data-q="${n}" data-f="date" value="${esc(q.date || "")}"></div></div>
        <div class="actions"><button class="primary" data-act="accept" data-n="${n}">Accept</button><button data-act="reject" data-n="${n}">Reject</button></div></div>`).join("");
    return `<h1>Analyse a firm</h1>
      <p class="lead">Everything runs in your browser. Nothing is uploaded anywhere except, if you add a Gemini key, the filing text you choose to send to Google for quote extraction.</p>
      <div class="cols"><div>
      <div class="card"><h3><span class="num">1</span>Firm and cutoff</h3>
        <div class="form"><div><label>Firm</label><input id="w-firm" value="${esc(WORK.firm)}" placeholder="e.g. Marico Ltd"></div>
        <div><label>Case id</label><input id="w-id" value="${esc(WORK.id)}"></div>
        <div><label>Evidence cutoff date</label><input type="date" id="w-cutoff" value="${esc(WORK.cutoff)}"></div></div>
        <div class="actions"><button data-act="new">New case</button><label class="btn" style="margin:0">Load case file<input type="file" id="w-load" accept=".json" hidden></label><button data-act="save">Download case file</button><button data-act="report">Download report</button></div>
        <p class="small mut">Your work is kept in this browser between visits. Download the case file to share it or keep a copy.</p></div>

      <div class="card"><h3><span class="num">2</span>Add a filing</h3>
        <div class="form"><div><label>Source id</label><input id="s-id" placeholder="cg2016"></div>
        <div><label>Kind</label><select id="s-kind">${KINDS.map((k) => `<option>${k}</option>`).join("")}</select></div>
        <div><label>Published</label><input type="date" id="s-pub"></div>
        <div><label>Independence group</label><input id="s-group" placeholder="same report = same group"></div></div>
        <label>Title</label><input id="s-title" placeholder="Annual Report 2015-16, Corporate governance report">
        <label>Public URL (optional)</label><input id="s-url" placeholder="https://...">
        <label>Filing text: upload a PDF, HTML or text file, or paste below</label><input type="file" id="s-file" accept=".pdf,.txt,.htm,.html">
        <textarea id="s-text" placeholder="Paste filing text here if you are not uploading a file"></textarea>
        <div class="actions"><button class="primary" data-act="add-src">Add filing</button></div>
        <div class="tbl"><table><tr><th>Id</th><th>Title</th><th>Kind</th><th>Published</th><th>Group</th><th>Text</th><th></th></tr>${srcRows}</table></div>
        <p class="small mut">Filing text stays in memory and is cleared when you close the tab. Re-add the file to extract again later.</p></div>

      <div class="card"><h3><span class="num">3</span>Find candidate quotes</h3>
        <div class="form"><div><label>Filing</label><select id="x-src">${srcOptions()}</select></div>
        <div><label>Indicators</label><select id="x-inds" multiple size="4">${indOptions()}</select></div></div>
        <details ${key ? "" : "open"}><summary>Gemini key (optional) ${key ? '<span class="tag">set</span>' : ""}</summary>
          <p class="small">Get a free key at Google AI Studio. The key is kept only in this browser and is sent only to Google's API. Free-tier keys allow a few requests a minute.</p>
          <div class="form"><div><label>API key</label><input id="g-key" type="password" placeholder="${key ? "saved" : "paste key"}"></div>
          <div><label>Model</label><select id="g-model"><option value="">pick after loading models</option>${(store.get("baton.models", [])).map((m) => `<option ${m === store.get("baton.model", "") ? "selected" : ""}>${esc(m)}</option>`).join("")}</select></div></div>
          <label><input type="checkbox" id="g-remember" style="width:auto" ${store.get("baton.remember", false) ? "checked" : ""}> Remember the key on this device</label>
          <div class="actions"><button data-act="save-key">Save key and load models</button><button data-act="forget-key">Forget key</button></div></details>
        <div class="actions"><button class="primary" data-act="extract-ai" ${key ? "" : "disabled"}>Extract with Gemini</button><button data-act="extract-kw">Keyword search (no AI)</button></div>
        <div id="x-msg"></div></div>

      <div class="card"><h3><span class="num">4</span>Review quotes (${QUEUE.length})</h3>${queue || '<p class="small mut">Candidate quotes appear here. Each one has already been matched against the filing text.</p>'}</div>

      <div class="card"><h3>Add evidence by hand</h3>
        <div class="form"><div><label>Indicator</label><select id="m-ind">${indOptions("S1")}</select></div>
        <div><label>Value</label><input id="m-val"></div>
        <div><label>Evidence type</label><select id="m-type">${TYPES.map((t) => `<option>${t}</option>`).join("")}</select></div>
        <div><label>Source</label><select id="m-src">${srcOptions()}</select></div>
        <div><label>Date</label><input type="date" id="m-date"></div><div><label>Page</label><input id="m-page"></div></div>
        <label>Quote (verbatim)</label><input id="m-quote"><div id="m-guide">${guide("S1")}</div>
        <div class="actions"><button class="primary" data-act="add-ev">Add evidence</button></div></div>

      <div class="card"><h3>Accepted evidence (${WORK.evidence.length})</h3><div class="tbl"><table><tr><th>Ind.</th><th>Value</th><th>Type</th><th>Date</th><th>Source</th><th>Quote</th><th></th></tr>${evRows}</table></div></div>
      </div>
      <div><div class="card sticky"><h3>Live report: ${esc(WORK.firm || "unnamed firm")}</h3>${reportHTML(rep, WORK)}</div></div></div>`;
  }

  /* ---------------------------------------------------------- extraction */
  function sessionKey() {
    try { return sessionStorage.getItem("baton.key") || (store.get("baton.remember", false) ? store.get("baton.key", "") : ""); } catch { return ""; }
  }
  function normalise(t) {
    return String(t).normalize("NFKC").replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, "-")
      .replace(/ /g, " ").replace(/\[\[page \S+\]\]/g, " ").replace(/-\s*\n\s*/g, "").replace(/\s+/g, " ").trim().toLowerCase();
  }
  function verifyQuote(q, text) {
    if (q && text.includes(q)) return "exact";
    const n = normalise(q || "");
    return n && normalise(text).includes(n) ? "normalised" : "failed";
  }
  const PATTERNS = {
    L1: /[^.\n]*\bincorporated\b[^.\n]*/gi, L2: /[^.\n]*\b(total )?employees\b[^.\n]*\d[^.\n]*/gi,
    S2: /[^.\n]*\bindependent directors?\b[^.\n]*/gi, S3: /[^.\n]*\b(chairman|chairperson)\b[^.\n]*/gi,
    S4: /[^.\n]*\bnomination and remuneration committee\b[^.\n]*/gi, S8: /[^.\n]*\b(pledge|encumber)[a-z]*\b[^.\n]*/gi,
    S9: /[^.\n]*\bboard meetings?\b[^.\n]*/gi, T1: /[^.\n]*\bresign(ed|ation)\b[^.\n]*/gi, T3: /[^.\n]*\bsuccession\b[^.\n]*/gi,
    S7: /[^.\n]*\brelated[- ]part(y|ies)\b[^.\n]*/gi, K2: /[^.\n]*\bdear (shareholders|members)\b[^.\n]*/gi,
  };
  function keywordExtract(text, inds, kind) {
    const out = []; let page = null;
    for (const line of text.split("\n")) {
      const m = line.trim().match(/^\[\[page (\S+)\]\]$/); if (m) { page = m[1]; continue; }
      for (const [iid, re] of Object.entries(PATTERNS)) {
        if (inds.length && !inds.includes(iid)) continue;
        for (const hit of line.matchAll(re)) {
          const q = hit[0].trim();
          if (q.length > 15) out.push({ indicator: iid, quote: q, page, evidence_type: ["cg_report", "brsr", "reg30", "shp", "annual_report", "transcript"].includes(kind) ? "fact" : "third_party" });
        }
      }
    }
    return out.slice(0, 200);
  }
  const SCHEMA = { type: "object", properties: { candidates: { type: "array", items: { type: "object", properties: {
    indicator: { type: "string" }, quote: { type: "string" }, page: { type: "string" },
    evidence_type: { type: "string", enum: TYPES }, proposed_value: { type: "string" }, rationale: { type: "string" } },
    required: ["indicator", "quote", "evidence_type"] } } }, required: ["candidates"] };
  function buildPrompt(text, inds, kind) {
    const lines = ["You extract evidence for an organisational-design codebook from an Indian listed company filing.",
      "Rules: copy quotes exactly as they appear, including numbers. Never paraphrase. Never score.",
      "Only propose a quote if it directly supports the indicator's extraction rule. If nothing fits, return an empty list.",
      "proposed_value: the raw number the quote supports (e.g. 0.73, 9, 194044) or, for categorical indicators, the level code 1-5; leave empty if unsure.",
      `Source kind: ${kind}. Page markers look like [[page N]]; put N in page.`, "Indicators:"];
    for (const i of inds) { const v = CFG.indicators[i]; lines.push(`- ${i} ${v.name}: ${v.extraction} (unit: ${v.unit})`); }
    lines.push("", "Source text:", text);
    return lines.join("\n");
  }
  const API = "https://generativelanguage.googleapis.com/v1beta";
  async function gemini(path, key, body) {
    const r = await fetch(`${API}/${path}`, { method: body ? "POST" : "GET", headers: { "x-goog-api-key": key, "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(`HTTP ${r.status}: ${(j.error && j.error.message) || r.statusText}`);
    return j;
  }
  async function listModels(key) {
    const j = await gemini("models?pageSize=200", key);
    const names = (j.models || []).filter((m) => (m.supportedGenerationMethods || []).includes("generateContent")).map((m) => m.name.replace(/^models\//, ""))
      .filter((n) => /flash|pro/.test(n) && !/image|tts|live|audio|embed/.test(n));
    const ver = (n) => (n.match(/\d+(\.\d+)?/g) || []).map(Number);
    return names.sort((a, b) => { const x = ver(a), y = ver(b); for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (y[i] || 0) - (x[i] || 0); return a.localeCompare(b); });
  }
  async function geminiExtract(key, model, text, inds, kind, msg) {
    const prompt = buildPrompt(text, inds, kind);
    const bodies = [
      { contents: [{ parts: [{ text: prompt }] }], generationConfig: { temperature: 0, responseMimeType: "application/json", responseJsonSchema: SCHEMA } },
      { contents: [{ parts: [{ text: prompt }] }], generationConfig: { temperature: 0, responseFormat: { text: { mimeType: "APPLICATION_JSON", schema: SCHEMA } } } },
      { contents: [{ parts: [{ text: prompt + "\n\nReturn only JSON of the form {\"candidates\": [...]}." }] }], generationConfig: { temperature: 0, responseMimeType: "application/json" } },
    ];
    let last;
    for (let attempt = 0; attempt < 4; attempt++) {
      const body = bodies[Math.min(attempt, bodies.length - 1)];
      try {
        const j = await gemini(`models/${encodeURIComponent(model)}:generateContent`, key, body);
        const t = ((j.candidates || [])[0]?.content?.parts || []).map((p) => p.text || "").join("");
        const parsed = JSON.parse(t.replace(/^```(json)?|```$/g, "").trim());
        const u = j.usageMetadata || {};
        return { cands: parsed.candidates || [], usage: `${u.promptTokenCount || 0} tokens in, ${u.candidatesTokenCount || 0} out` };
      } catch (e) {
        last = e;
        const s = String(e.message);
        if (/HTTP 429/.test(s)) { msg(`Rate limit reached on the free tier. Waiting 30 seconds (attempt ${attempt + 1} of 4)...`); await new Promise((r) => setTimeout(r, 30000)); }
        else if (!/HTTP 400|JSON/.test(s)) await new Promise((r) => setTimeout(r, 2000 * (attempt + 1)));
      }
    }
    throw last;
  }

  async function pdfText(file) {
    if (!window.pdfjsLib) throw new Error("PDF reader did not load; paste the text instead.");
    pdfjsLib.GlobalWorkerOptions.workerSrc = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";
    const pdf = await pdfjsLib.getDocument({ data: await file.arrayBuffer() }).promise;
    const parts = [];
    for (let i = 1; i <= pdf.numPages; i++) {
      const c = await (await pdf.getPage(i)).getTextContent();
      let line = "", out = [], lastY = null;
      for (const it of c.items) { const y = it.transform[5]; if (lastY !== null && Math.abs(y - lastY) > 2) { out.push(line); line = ""; } line += (line && !line.endsWith(" ") ? " " : "") + it.str; lastY = y; }
      out.push(line);
      parts.push(`[[page ${i}]]\n` + out.join("\n"));
    }
    return parts.join("\n");
  }
  function htmlText(raw) {
    const d = new DOMParser().parseFromString(raw, "text/html");
    d.querySelectorAll("script,style").forEach((n) => n.remove());
    return "[[page 1]]\n" + (d.body ? d.body.innerText || d.body.textContent : raw);
  }

  /* ------------------------------------------------------------- routing */
  function render() {
    const [route, arg] = (location.hash.replace(/^#/, "") || "home").split("/");
    document.querySelectorAll("#nav a").forEach((a) => a.classList.toggle("on", a.getAttribute("href") === "#" + route));
    const v = $("#view");
    v.innerHTML = route === "analyse" ? viewAnalyse() : route === "cases" ? viewCases(arg) : route === "codebook" ? viewCodebook() : route === "method" ? viewMethod() : viewHome();
    if (route !== "analyse") window.scrollTo(0, 0);
  }
  function download(name, text, type) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([text], { type }));
    a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  function standaloneReport() {
    const css = [...document.styleSheets].map((s) => { try { return [...s.cssRules].map((r) => r.cssText).join("\n"); } catch { return ""; } }).join("\n");
    return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Baton report: ${esc(WORK.firm)}</title><style>${css}</style></head><body><main class="wrap"><h1>${esc(WORK.firm)}</h1>${reportHTML(run(WORK), WORK)}</main></body></html>`;
  }

  document.addEventListener("input", (e) => {
    const t = e.target;
    if (t.id === "ind-search") {
      const q = t.value.toLowerCase();
      document.querySelectorAll("#ind-list details").forEach((d) => { d.style.display = d.dataset.search.includes(q) ? "" : "none"; });
    }
    if (t.dataset && t.dataset.q !== undefined) { QUEUE[+t.dataset.q][t.dataset.f] = t.value; saveWork(); }
  });
  document.addEventListener("change", async (e) => {
    const t = e.target;
    if (["w-firm", "w-id", "w-cutoff"].includes(t.id)) {
      WORK.firm = $("#w-firm").value.trim(); WORK.id = $("#w-id").value.trim() || "NEW-1"; WORK.cutoff = $("#w-cutoff").value || today();
      saveWork(); render();
    }
    if (t.id === "m-ind") $("#m-guide").innerHTML = guide(t.value);
    if (t.id === "g-model") store.set("baton.model", t.value);
    if (t.id === "w-load" && t.files[0]) {
      try { const cs = JSON.parse(await t.files[0].text()); if (!cs.evidence || !cs.cutoff) throw new Error("not a Baton case file"); WORK = cs; QUEUE = []; saveWork(); render(); }
      catch (err) { alert("Could not load: " + err.message); }
    }
  });
  document.addEventListener("click", async (e) => {
    const b = e.target.closest("[data-act]"); if (!b) return;
    const act = b.dataset.act, n = +b.dataset.n;
    const msg = (s, cls = "mut small") => { const m = $("#x-msg"); if (m) m.innerHTML = `<p class="${cls}">${esc(s)}</p>`; };
    if (act === "open-in-analyser") { WORK = JSON.parse(JSON.stringify(CASES.find((c) => c.id === b.dataset.id))); WORK.split = "demo"; QUEUE = []; saveWork(); location.hash = "#analyse"; return; }
    if (act === "new") { if (!confirmReset()) return; WORK = blankCase(); QUEUE = []; }
    if (act === "save") return download(`${WORK.id || "case"}.json`, JSON.stringify(WORK, null, 2), "application/json");
    if (act === "report") return download(`baton_${WORK.id || "case"}.html`, standaloneReport(), "text/html");
    if (act === "del-ev") WORK.evidence.splice(n, 1);
    if (act === "del-src") { delete texts[WORK.sources[n].id]; WORK.sources.splice(n, 1); }
    if (act === "add-src") {
      const id = $("#s-id").value.trim();
      if (!id) return alert("Give the filing a short id, for example cg2016.");
      const f = $("#s-file").files[0];
      let text = $("#s-text").value;
      try {
        if (f) text = /\.pdf$/i.test(f.name) ? await pdfText(f) : /\.html?$/i.test(f.name) ? htmlText(await f.text()) : await f.text();
      } catch (err) { return alert("Could not read the file: " + err.message); }
      if (text && !/^\s*\[\[page/.test(text)) text = "[[page 1]]\n" + text;
      if (text) texts[id] = text;
      WORK.sources = WORK.sources.filter((s) => s.id !== id);
      WORK.sources.push({ id, title: $("#s-title").value.trim() || (f ? f.name : id), kind: $("#s-kind").value, url: $("#s-url").value.trim() || null,
        published: $("#s-pub").value || null, accessed: today(), group: $("#s-group").value.trim() || id });
    }
    if (act === "save-key" || act === "forget-key") {
      if (act === "forget-key") { try { sessionStorage.removeItem("baton.key"); } catch {} store.del("baton.key"); store.set("baton.remember", false); render(); return; }
      const k = $("#g-key").value.trim() || sessionKey();
      if (!k) return alert("Paste your Gemini API key first.");
      const remember = $("#g-remember").checked;
      try { sessionStorage.setItem("baton.key", k); } catch {}
      store.set("baton.remember", remember); if (remember) store.set("baton.key", k); else store.del("baton.key");
      try { const models = await listModels(k); store.set("baton.models", models); if (!store.get("baton.model", "") || !models.includes(store.get("baton.model", ""))) store.set("baton.model", models.find((m) => /flash/.test(m) && !/lite/.test(m)) || models[0] || ""); render(); }
      catch (err) { alert("Key saved, but listing models failed: " + err.message); render(); }
      return;
    }
    if (act === "extract-kw" || act === "extract-ai") {
      const sid = $("#x-src").value; const text = texts[sid];
      if (!sid) return msg("Add a filing first.", "warn");
      if (!text) return msg("This filing has no text loaded in this tab. Add it again with the file or pasted text.", "warn");
      const inds = [...$("#x-inds").selectedOptions].map((o) => o.value);
      const kind = (WORK.sources.find((s) => s.id === sid) || {}).kind || "annual_report";
      let cands, note = "";
      try {
        if (act === "extract-kw") cands = keywordExtract(text, inds, kind);
        else {
          const model = store.get("baton.model", ""); if (!model) return msg("Load models and pick one first.", "warn");
          b.disabled = true; msg(`Sending ${text.length.toLocaleString()} characters to ${model}...`);
          const r = await geminiExtract(sessionKey(), model, text, inds.length ? inds : Object.keys(CFG.indicators), kind, msg);
          cands = r.cands; note = ` Usage: ${r.usage}.`;
        }
      } catch (err) { b.disabled = false; return msg("Extraction failed: " + err.message, "warn"); }
      let kept = 0, dropped = 0;
      for (const c of cands) {
        if (!CFG.indicators[c.indicator]) { dropped++; continue; }
        const how = verifyQuote(c.quote, text);
        if (how === "failed") { dropped++; continue; }
        QUEUE.push({ ...c, source_id: sid, match: how, date: (WORK.sources.find((s) => s.id === sid) || {}).published || "" }); kept++;
      }
      saveWork(); render();
      msg(`${kept} candidate quotes queued for review. ${dropped} dropped because the quote was not found in the filing text.${note}`, "ok");
      return;
    }
    if (act === "accept") {
      const q = QUEUE[n];
      if (!q.value && !q.proposed_value) return alert("Record the value first (see the level guide on the card).");
      if (!q.date) return alert("Give the event or publication date.");
      const src = WORK.sources.find((s) => s.id === q.source_id) || {};
      WORK.evidence.push({ id: `${WORK.id}-${String(WORK.evidence.length + 1).padStart(3, "0")}`, indicator: q.indicator, value: numOrStr(q.value || q.proposed_value),
        evidence_type: q.evidence_type, source_id: q.source_id, source_group: src.group || q.source_id, date: q.date, quote: q.quote, page: q.page || null, note: null, verified: true });
      QUEUE.splice(n, 1);
    }
    if (act === "reject") QUEUE.splice(n, 1);
    if (act === "add-ev") {
      const sid = $("#m-src").value, val = $("#m-val").value.trim(), date = $("#m-date").value;
      if (!sid) return alert("Add the filing (step 2) before adding evidence from it.");
      if (!val || !date) return alert("Value and date are required.");
      const src = WORK.sources.find((s) => s.id === sid) || {};
      const quote = $("#m-quote").value.trim();
      if (texts[sid] && quote && verifyQuote(quote, texts[sid]) === "failed" && !confirm("This quote was not found in the loaded filing text. Add it anyway?")) return;
      WORK.evidence.push({ id: `${WORK.id}-${String(WORK.evidence.length + 1).padStart(3, "0")}`, indicator: $("#m-ind").value, value: numOrStr(val),
        evidence_type: $("#m-type").value, source_id: sid, source_group: src.group || sid, date, quote, page: $("#m-page").value.trim() || null, note: null, verified: true });
    }
    saveWork(); render();
  });
  function numOrStr(v) { const n = Number(v); return v !== "" && !Number.isNaN(n) ? n : v; }
  function confirmReset() { return !WORK.evidence.length || confirm("Start a new case? Download the current one first if you want to keep it."); }

  window.addEventListener("hashchange", render);
  loadData().then(() => {
    WORK = store.get("baton.work", null) || blankCase();
    QUEUE = store.get("baton.queue", []);
    render();
  }).catch((err) => { $("#view").innerHTML = `<p class="warn">Could not load data: ${esc(err.message)}</p>`; });
})();
