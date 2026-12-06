/* Baton portal. Runs in the browser on preloaded data built from the repository (data/*.json).
 * Nothing is fetched from outside the site and no API key is used. */
(function () {
  "use strict";
  const E = window.BatonEngine, S = window.BatonScenes;
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const store = {
    get(k, d) { try { const v = sessionStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch { return d; } },
    set(k, v) { try { sessionStorage.setItem(k, JSON.stringify(v)); } catch { /* storage unavailable */ } },
  };
  const reduced = () => window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  let CFG = null, CASES = [], BACKTEST = null, CTX = {}, FILES = {};
  let scene = null; // the live Three.js scene, stopped on every route change

  /* ------------------------------------------------------------------ plain language */
  const DIM = {
    STAGE: { short: "Maturity", name: "Size and maturity", tone: "neutral", high: "older and larger", low: "young and small" },
    C: { short: "Founder control", name: "Founder control", tone: "risk", high: "power sits with the promoter", low: "power is spread out" },
    P: { short: "Pro management", name: "Professional management", tone: "safe", high: "deep professional team and formal systems", low: "thin professional layer" },
    D: { short: "Promoter reliance", name: "Reliance on the promoters", tone: "risk", high: "heavy pledges or dealings with promoter firms", low: "little dependence on promoter firms" },
    R: { short: "Churn", name: "Leadership churn", tone: "risk", high: "frequent exits and reversals", low: "stable leadership" },
    S: { short: "Succession", name: "Succession planning", tone: "safe", high: "a staged, disclosed handover", low: "no visible plan" },
    V: { short: "Founder voice", name: "Founder's public voice", tone: "risk", high: "the founder still speaks for the company", low: "managers speak for the company" },
  };
  const IND = {
    L1: "Company age", L2: "Number of employees", S1: "Promoter family in executive jobs", S2: "Board independence",
    S3: "Who chairs the board and who runs the company", S4: "Who picks and pays the top team", S5: "Top managers from outside the promoter family",
    S6: "Formal systems beyond the legal minimum", S7: "Business done with promoter-owned firms", S8: "Promoter shares pledged to lenders",
    S9: "How often the board meets", T1: "Senior managers leaving", T2: "Independent directors or auditors quitting",
    T3: "Succession plan disclosed", T4: "Handovers reversed", T5: "How the last CEO handover was set up",
    K1: "Promoter's share of talk on earnings calls", K2: "Who writes the shareholder letter", K3: "Who is quoted in press releases",
    K4: "Gap between what the company says and what happens", K5: "Founder stepping in from outside the role",
  };
  const RULE = {
    M1: "The company has outgrown one-person rule, yet decisions still go through the promoter.",
    M2: "Professional managers are hired but leave early, because the promoter keeps the real authority.",
    M3: "The founder has left the executive job but still steers the company from outside it, or has recently taken the job back.",
    M4: "The founder has stepped back, nothing formal has replaced their oversight, and directors or auditors are quitting.",
    M5: "Formal processes have been piled on top of a promoter who still decides everything.",
    M6: "The structure looks professional, but the founder is still the voice of the company and its claims run ahead of events.",
    M7: "Power sits with the promoter and there is no visible plan for who comes next.",
    M8: "Pledged shares or money flowing to promoter-owned firms keep the promoter in control.",
    FIT: "The handover is planned, staged and holding, which suits a company of this size.",
  };
  const STATUS = {
    "Confirmed": { cls: "s-Confirmed", say: "The filings clearly show it." },
    "Possible": { cls: "s-Possible", say: "There are signs of it, but the evidence is thin or mixed." },
    "Ruled out": { cls: "s-Ruled", say: "The filings clearly show it is not happening." },
    "Unlikely (weak evidence)": { cls: "s-Unlikely", say: "Probably not, though the evidence is thin." },
    "Cannot assess": { cls: "s-Cannot", say: "There is not enough public data to tell either way." },
  };
  const ETYPE = {
    fact: "Company filing", third_party: "Named outside source", third_party_anon: "Unnamed outside source",
    company_claim: "Company's own claim", employee_voice: "Employee review themes", inference: "Analyst inference (not counted)",
  };
  const STAGE_SAY = {
    Entrepreneurial: "a young company still run around its founder",
    Collectivity: "a company that has found its feet but still runs informally",
    Formalization: "a growing company putting formal systems in place",
    Elaboration: "a large, established company with mature systems",
  };
  const OPS = { ">=": "at least", "<=": "at most", ">": "above", "<": "below", "==": "exactly" };
  const pill = (s) => `<span class="pill ${STATUS[s] ? STATUS[s].cls : ""}">${esc(s)}</span>`;
  const fmt = (x) => (x === null || x === undefined ? "n/a" : typeof x === "number" && !Number.isInteger(x) ? x.toFixed(2) : String(x));
  const words = (score) => (score == null ? "no data" : score < 1.5 ? "very low" : score < 2.5 ? "low" : score < 3.5 ? "middling" : score < 4.5 ? "high" : "very high");
  const fmtDate = (iso) => {
    if (!iso) return "undated";
    const [y, m, d] = String(iso).split("-");
    const M = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    return d ? `${+d} ${M[+m - 1]} ${y}` : m ? `${M[+m - 1]} ${y}` : y;
  };
  const targetName = (t) => (DIM[t] ? DIM[t].name : IND[t] || t);
  /* Link to a page of a document served with the site, or null when the site holds no copy. */
  function pdfHref(sourceId, page) {
    const f = FILES[sourceId];
    if (!f) return null;
    const n = parseInt(String(page || "").split(/[^0-9]/)[0], 10);
    return Number.isFinite(n) ? `${f.file}#page=${Math.max(1, n + (f.page_offset || 0))}` : f.file;
  }
  const readBtn = (sourceId, page, label) => {
    const h = pdfHref(sourceId, page);
    return h ? `<button type="button" class="${label ? "btn small" : "pg-link"}" data-read="${esc(h)}">${esc(label || (page ? "p." + page : "Read"))}</button>` : (page ? `<span class="pg">p.${esc(page)}</span>` : "");
  };

  async function loadData() {
    const get = (u) => fetch(u).then((r) => { if (!r.ok) throw new Error(u); return r.json(); });
    const [cfg, idx, bt, ctx] = await Promise.all([get("data/codebook.json"), get("data/cases/index.json"), get("data/backtest.json"), get("data/context.json")]);
    CFG = cfg; BACKTEST = bt; CTX = ctx.cases || {}; FILES = ctx.files || {};
    CASES = await Promise.all(idx.map((f) => get("data/cases/" + f)));
    $("#foot-hash").textContent = `Codebook v${CFG.meta.version}, fingerprint ${CFG.__hash}`;
  }
  const real = () => CASES.filter((c) => !c.synthetic && CTX[c.id]);
  const run = (cs) => { const r = E.runCase(cs, CFG); r.config_hash = CFG.__hash; return r; };

  function levelText(indId, level) {
    const ind = CFG.indicators[indId];
    if (!ind || level == null) return "";
    if (ind.kind === "categorical") return ind.levels[level] || "";
    const b = ind.bands.find((x) => Number(x.level) === Number(level));
    return b ? b.rule : "";
  }
  function docKind(s) {
    const t = (s.title + " " + s.publisher).toLowerCase();
    if (t.includes("annual report")) return "Annual report";
    if (t.includes("earnings call")) return "Earnings call transcript";
    if (t.includes("shareholding")) return "Shareholding data";
    if (t.includes("board meeting") || t.includes("outcome of")) return "Stock exchange filing";
    return "News article";
  }

  /* ------------------------------------------------------------------ verdict */
  function summary(rep) {
    const rules = Object.values(rep.rules);
    const count = (s) => rules.filter((r) => r.status === s).length;
    return { flagged: rules.filter((r) => r.id !== "FIT" && (r.status === "Confirmed" || r.status === "Possible")),
      fit: rep.rules.FIT, ruled: count("Ruled out") + count("Unlikely (weak evidence)"), open: count("Cannot assess"), total: rules.length,
      scored: Object.values(rep.indicators).filter((i) => i.level !== null).length, measures: Object.keys(rep.indicators).length };
  }

  function verdictSentences(rep) {
    const out = [], s = summary(rep);
    if (rep.stage) out.push(`${rep.firm} reads as ${STAGE_SAY[rep.stage] || rep.stage.toLowerCase()} at ${fmtDate(rep.cutoff)}.`);
    else out.push(`There was not enough data to place ${rep.firm} on the life-cycle scale at ${fmtDate(rep.cutoff)}.`);
    for (const r of s.flagged) out.push(`${r.name}: ${r.status === "Confirmed" ? "the filings show it" : "there are signs of it, on weak evidence"}. ${RULE[r.id] || r.meaning}`);
    if (s.fit && (s.fit.status === "Confirmed" || s.fit.status === "Possible")) out.push("The handover looks planned and holding.");
    if (!s.flagged.length) out.push(`None of the risk patterns is supported. ${s.ruled} ${s.ruled === 1 ? "is" : "are"} ruled out and ${s.open} cannot be tested yet, so read this as "no red flags found in the data we have".`);
    out.push(`We could score ${s.scored} of ${s.measures} measures from public documents.`);
    return out;
  }

  /* ------------------------------------------------------------------ views: home */
  function viewHome() {
    const cards = real().map((cs) => {
      const rep = run(cs), s = summary(rep), c = CTX[cs.id];
      return `<a class="co-card reveal" href="#analyse/${esc(cs.id)}">
        <div class="co-top"><span class="co-sector">${esc(c.sector)}</span><span class="co-date">Data to ${esc(fmtDate(cs.cutoff))}</span></div>
        <h3>${esc(cs.firm)}</h3>
        <p>${esc(c.headline)}</p>
        <div class="co-stats"><span><b>${s.scored}</b> of ${s.measures} measures</span><span><b>${s.flagged.length}</b> red flags</span><span><b>${s.open}</b> open questions</span></div>
        <span class="co-go">See the analysis <span aria-hidden="true">&rarr;</span></span></a>`;
    }).join("");
    return `
      <section class="hero">
        <canvas id="hero3d" aria-hidden="true"></canvas>
        <div class="hero-fade"></div>
        <div class="wrap hero-copy">
          <p class="eyebrow">For investors in promoter-led Indian companies</p>
          <h1>Who really runs the company: the founder or the managers?</h1>
          <p class="lead">Baton reads a listed company's annual reports, governance filings and dated news, then scores how far control has moved from the founding family to professional managers. Every score links back to the sentence it came from.</p>
          <div class="actions"><a class="btn primary" href="#analyse">Try it on a company</a><a class="btn ghost" href="#how">How the scoring works</a></div>
          <div class="hero-chip" id="hero-chip" aria-live="off"><span class="dot"></span><span id="hero-phase">Founder at the centre</span></div>
        </div>
      </section>
      <div class="wrap">
        <section class="band reveal">
          <h2>The question behind every promoter-led deal</h2>
          <div class="two">
            <p>When a founder hands over to professional managers, the paperwork usually changes before the power does. A new CEO arrives and the board gains independent directors, yet decisions can still go through the founder's office.</p>
            <p>Baton looks for that gap using only what a listed company has to disclose. It gives a score for each part of the handover, flags known failure patterns, and lists what it could not check so you know where to dig.</p>
          </div>
        </section>
        <section class="band">
          <div class="band-head reveal"><h2>Three companies, ready to explore</h2><p class="mut">Each comes with its documents, the facts taken from them and the full scoring. The data stops at a cutoff date, so you can compare the verdict with what happened later.</p></div>
          <div class="co-grid">${cards}</div>
        </section>
        <section class="band">
          <h2 class="reveal">How it works</h2>
          <ol class="steps">
            <li class="reveal"><span class="n">1</span><h3>Collect the documents</h3><p>Annual reports, governance reports, shareholding data, stock exchange filings and dated press coverage. Public sources only.</p></li>
            <li class="reveal"><span class="n">2</span><h3>Pull out the facts</h3><p>Each fact is a short quote with its date and page. A person checks the quote against the source before it counts.</p></li>
            <li class="reveal"><span class="n">3</span><h3>Score with fixed rules</h3><p>${Object.keys(CFG.indicators).length} measures roll up into ${Object.keys(CFG.dimensions).length} scores from 1 to 5. The rules are published, and the same facts always give the same result.</p></li>
            <li class="reveal"><span class="n">4</span><h3>Flag known risks</h3><p>${Object.keys(CFG.rules).length - 1} failure patterns and one healthy pattern are tested. When data is missing, Baton says so and does not guess.</p></li>
          </ol>
        </section>
        <section class="band reveal">
          <h2>How to read a verdict</h2>
          <div class="legend">${Object.entries(STATUS).map(([k, v]) => `<div>${pill(k)}<span>${esc(v.say)}</span></div>`).join("")}</div>
        </section>
        <section class="band reveal">
          <h2>What Baton does not do</h2>
          <p class="mut narrow">It does not predict share prices or rate how good the managers are. It reads disclosures, so a company that discloses little gets a thin report. These results come from an IIM Lucknow course project, and the rules are still being tested on companies they have not seen.</p>
        </section>
      </div>`;
  }

  /* ------------------------------------------------------------------ views: analyse */
  function picker(currentId) {
    return `<div class="picker">
      <label for="co-select">Company</label>
      <select id="co-select"><option value="">Choose a company</option>${real().map((c) => `<option value="${esc(c.id)}"${c.id === currentId ? " selected" : ""}>${esc(c.firm)} (data to ${esc(fmtDate(c.cutoff))})</option>`).join("")}</select>
    </div>`;
  }

  function viewAnalyse(id, tab) {
    const cs = id && real().find((c) => c.id === id);
    if (!cs) {
      return `<div class="wrap page"><p class="eyebrow">Analyse a company</p><h1>Pick a company</h1>
        <p class="lead">Each company comes with the documents we read and the facts we took from them. Pick one and Baton runs the full analysis in your browser.</p>
        ${picker("")}
        <div class="co-grid">${real().map((c) => `<button class="co-card pick" data-pick="${esc(c.id)}"><div class="co-top"><span class="co-sector">${esc(CTX[c.id].sector)}</span><span class="co-date">Data to ${esc(fmtDate(c.cutoff))}</span></div><h3>${esc(c.firm)}</h3><p>${esc(CTX[c.id].headline)}</p><span class="co-go">Analyse <span aria-hidden="true">&rarr;</span></span></button>`).join("")}</div></div>`;
    }
    const rep = run(cs), s = summary(rep), c = CTX[cs.id];
    const tabs = [["summary", "Summary"], ["documents", `Documents <span class="count">${cs.sources.length}</span>`], ["facts", `Facts found <span class="count">${cs.evidence.length}</span>`],
      ["patterns", `Risk patterns <span class="count">${s.total}</span>`], ["gaps", `Gaps <span class="count">${s.measures - s.scored}</span>`]];
    tab = tabs.some(([k]) => k === tab) ? tab : "summary";
    const body = { summary: tabSummary, documents: tabDocuments, facts: tabFacts, patterns: tabPatterns, gaps: tabGaps }[tab](cs, rep, s, c);
    return `<div class="wrap page">
      <div class="co-head">
        <div><p class="eyebrow">${esc(c.sector)} · data to ${esc(fmtDate(cs.cutoff))}</p><h1>${esc(cs.firm)}</h1></div>
        <div class="co-head-side">${picker(cs.id)}<button class="btn small" data-act="download" data-id="${esc(cs.id)}">Download report</button></div>
      </div>
      <nav class="tabs" role="tablist">${tabs.map(([k, l]) => `<a role="tab" aria-selected="${k === tab}" class="${k === tab ? "on" : ""}" href="#analyse/${esc(cs.id)}/${k}">${l}</a>`).join("")}</nav>
      <div class="tab-body">${body}</div></div>`;
  }

  function tabSummary(cs, rep, s, c) {
    const dimRows = Object.values(rep.dimensions).map((d) => {
      const P = DIM[d.id];
      const sc = d.indeterminate ? null : d.score;
      const pct = sc == null ? 0 : (sc / 5) * 100;
      return `<div class="dim-row" data-dim="${esc(d.id)}">
        <div class="dim-l"><span class="dim-name">${esc(P.name)}</span><span class="dim-sub">${sc == null ? `Needs at least half its measures; has ${d.scored} of ${d.total}` : `${esc(words(sc))}: ${esc(sc >= 3 ? P.high : P.low)}`}</span></div>
        <div class="bar ${P.tone}${sc == null ? " none" : ""}"><span style="width:${pct}%"></span></div>
        <div class="dim-v">${sc == null ? "?" : sc.toFixed(1)}${d.confidence ? `<small>${esc(d.confidence.toLowerCase())} confidence</small>` : ""}</div></div>`;
    }).join("");
    const nx = c.next;
    return `<div class="sum-grid">
      <div class="panel p3-wrap">
        <div class="p3-stage"><canvas id="profile3d" aria-hidden="true"></canvas><div class="p3-labels" id="p3-labels"></div></div>
        <div class="p3-legend"><span><i class="sw risk"></i>Higher means more founder-centred</span><span><i class="sw safe"></i>Higher means stronger institutions</span><span><i class="sw neutral"></i>Size and maturity</span><span><i class="sw none"></i>Not enough data</span></div>
        <p class="hint">Drag to turn. Select a column to see what drives it.</p>
      </div>
      <div class="sum-side">
        <div class="panel verdict">
          <h2>What the filings say</h2>
          <p class="big">${esc(c.headline)}</p>
          ${verdictSentences(rep).map((x) => `<p>${esc(x)}</p>`).join("")}
          <h3>What to watch</h3><p>${esc(c.watch)}</p>
        </div>
        <div class="stat-row">
          <div class="stat"><b>${s.flagged.length}</b><span>red flags</span></div>
          <div class="stat"><b>${s.ruled}</b><span>risks ruled out</span></div>
          <div class="stat"><b>${s.open}</b><span>open questions</span></div>
          <div class="stat"><b>${Math.round(rep.coverage * 100)}%</b><span>of measures scored</span></div>
        </div>
      </div>
    </div>
    <div class="panel"><h2>The seven scores</h2><p class="mut small">Each score runs from 1 to 5 and averages the measures under it, weighted by how strong the evidence is.</p><div class="dims">${dimRows}</div></div>
    ${nx ? `<div class="panel next"><div><p class="eyebrow">What happened next · ${esc(fmtDate(nx.date))}</p><p class="big">${esc(nx.text)}</p>
      <blockquote>"${esc(nx.quote)}"<cite><a href="${esc(nx.url)}" target="_blank" rel="noopener">${esc(nx.source)}</a></cite></blockquote></div>
      <p class="note">This happened after the cutoff. Baton never saw it, and it plays no part in the scores above.</p></div>` : ""}`;
  }

  function tabDocuments(cs) {
    const by = {};
    cs.evidence.forEach((e) => (by[e.source_id] = by[e.source_id] || []).push(e));
    const cards = cs.sources.map((src) => {
      const ev = by[src.id] || [];
      const dates = ev.map((e) => e.date).sort();
      return `<article class="doc reveal">
        <div class="doc-icon" aria-hidden="true">${docKind(src) === "News article" ? "N" : docKind(src) === "Shareholding data" ? "%" : "AR"}</div>
        <div class="doc-body">
          <p class="eyebrow">${esc(docKind(src))} · ${esc(src.publisher || "")}${src.published ? ` · ${esc(fmtDate(src.published))}` : dates.length ? ` · covers ${esc(fmtDate(dates[0]))}` : ""}</p>
          <h3>${esc(src.title)}</h3>
          <ul class="passages">${ev.map((e) => `<li><span class="tag">${esc(IND[e.indicator] || e.indicator)}</span>${e.page ? (FILES[src.id] ? readBtn(src.id, e.page) : `<span class="pg">p.${esc(e.page)}</span>`) : ""}<q>${esc(e.quote)}</q></li>`).join("")}</ul>
          <div class="doc-foot"><span class="mut small">${ev.length} ${ev.length === 1 ? "passage" : "passages"} used${FILES[src.id] ? " · select a page number to jump to it" : ""}</span><span class="doc-btns">${FILES[src.id] ? readBtn(src.id, null, "Read the document") : ""}${src.url ? `<a class="btn small ghost" href="${esc(src.url)}" target="_blank" rel="noopener">Publisher's copy</a>` : ""}</span></div>
        </div></article>`;
    }).join("");
    return `<p class="mut narrow">These are the documents Baton read for ${esc(cs.firm)}, with the exact passages it used. Filings open right here; news articles link to the publisher.</p><div class="docs">${cards}</div>`;
  }

  function tabFacts(cs, rep) {
    const src = Object.fromEntries(cs.sources.map((s) => [s.id, s]));
    const rows = [...cs.evidence].sort((a, b) => (a.indicator + a.id < b.indicator + b.id ? -1 : 1)).map((e) => {
      const r = rep.indicators[e.indicator];
      const lvl = E.valueToLevel(CFG.indicators[e.indicator], e.value);
      const excluded = r && r.excluded[e.id];
      const s = src[e.source_id];
      return `<tr>
        <td><b>${esc(IND[e.indicator] || e.indicator)}</b><span class="code">${esc(e.indicator)}</span></td>
        <td><q>${esc(e.quote)}</q>${e.note ? `<div class="mut small">${esc(e.note)}</div>` : ""}</td>
        <td>${lvl != null ? `<span class="lvl">${lvl}</span> ${esc(levelText(e.indicator, lvl))}` : esc(fmt(e.value))}</td>
        <td>${s ? (s.url ? `<a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.title)}</a>` : esc(s.title)) : esc(e.source_id)}<div class="mut small">${esc(fmtDate(e.date))}${e.page ? ", " + readBtn(e.source_id, e.page) : ""} · ${esc(ETYPE[e.evidence_type] || e.evidence_type)}</div></td>
        <td>${excluded ? `<span class="pill s-Cannot">Not counted</span><div class="mut small">${esc(excluded)}</div>` : e.verified === false ? `<span class="pill s-Possible">Unchecked</span>` : `<span class="pill s-Ruled">Checked</span>`}</td></tr>`;
    }).join("");
    return `<p class="mut narrow">Every fact below is a short quote from a dated document. A fact counts only after a person has matched the quote to its source. Level 1 to 5 is how the codebook reads the value.</p>
      <div class="tbl"><table class="facts"><thead><tr><th>Measure</th><th>What the document says</th><th>How Baton reads it</th><th>Source</th><th>Status</th></tr></thead><tbody>${rows}</tbody></table></div>`;
  }

  function tabPatterns(cs, rep) {
    const order = { Confirmed: 0, Possible: 1, "Cannot assess": 2, "Unlikely (weak evidence)": 3, "Ruled out": 4 };
    const list = Object.values(rep.rules).sort((a, b) => (a.id === "FIT") - (b.id === "FIT") || order[a.status] - order[b.status]);
    const cards = list.map((r) => {
      const why = r.trace.map((t) => {
        const ok = t.value === "true" ? "met" : t.value === "false" ? "not met" : "no data";
        return `<li class="c-${t.value}"><span class="c-mark" aria-hidden="true">${t.value === "true" ? "&#10003;" : t.value === "false" ? "&#10005;" : "?"}</span><span>${esc(targetName(t.target))} is <b>${t.observed == null ? "unknown" : esc(fmt(t.observed))}</b>; the pattern needs ${esc(OPS[t.op] || t.op)} ${esc(t.threshold)}.</span><span class="c-ok">${ok}${t.weak ? ", weak" : ""}</span></li>`;
      }).join("");
      const opts = (r.options || []).map((o) => `<tr><td>${esc(o.option)}</td><td>${esc(o.benefit)}</td><td>${esc(o.risk)}</td><td>${esc(o.assumption)}</td><td>${esc(o.cvf || "")}</td></tr>`).join("");
      return `<article class="pat ${r.id === "FIT" ? "fit" : ""}">
        <div class="pat-head"><span class="pat-id">${esc(r.id)}</span><h3>${esc(r.name)}</h3>${pill(r.status)}</div>
        <p>${esc(RULE[r.id] || r.meaning)}</p>
        <p class="mut small">${esc((STATUS[r.status] || {}).say || "")}</p>
        <ul class="conds">${why}</ul>
        ${opts ? `<details><summary>What a board could do about it</summary><div class="tbl"><table><thead><tr><th>Option</th><th>Upside</th><th>Downside</th><th>Works if</th><th>Culture shift</th></tr></thead><tbody>${opts}</tbody></table></div></details>` : ""}
      </article>`;
    }).join("");
    return `<p class="mut narrow">Each pattern is a known way a founder handover goes wrong, plus one healthy pattern at the end. A pattern is tested by checking every condition below. Missing data leaves it open; Baton does not fill gaps by assumption.</p><div class="pats">${cards}</div>`;
  }

  function tabGaps(cs, rep) {
    const groups = Object.values(rep.dimensions).map((d) => {
      const missing = CFG.dimensions[d.id].indicators.filter((i) => rep.indicators[i].level === null);
      if (!missing.length) return "";
      return `<div class="panel gap"><h3>${esc(DIM[d.id].name)} <span class="mut small">${missing.length} of ${d.total} missing</span></h3>
        <ul>${missing.map((i) => `<li><b>${esc(IND[i])}</b><span class="mut small"> Where to look: ${esc(CFG.indicators[i].source)}</span></li>`).join("")}</ul></div>`;
    }).join("");
    return `<p class="mut narrow">These measures could not be scored from the documents gathered so far. Each line says where the data usually sits, which doubles as a due-diligence checklist.</p>
      ${cs.description ? `<p class="note">${esc(cs.description)}</p>` : ""}<div class="gaps">${groups}</div>`;
  }

  /* ------------------------------------------------------------------ views: how it works, codebook */
  function cond(n) {
    if (n.all) return n.all.map((x) => (x.any ? `(${cond(x)})` : cond(x))).join(" and ");
    if (n.any) return n.any.map(cond).join(" or ");
    return `${n.dim || n.ind} ${n.op} ${n.value}`;
  }

  function viewHow() {
    const w = CFG.evidence.weights;
    const passed = BACKTEST.stress.filter((x) => x.pass).length;
    return `<div class="wrap page">
      <p class="eyebrow">How it works</p><h1>From filings to a verdict</h1>
      <p class="lead">Baton turns public documents into scores with rules anyone can check. This page explains the rules in plain terms. The codebook has the full detail for each measure.</p>
      <img class="fig" src="framework.png" alt="Diagram: three theory blocks and a culture block feed eight hypotheses, which feed the risk patterns and the healthy handover pattern">
      <div class="how-grid">
        <div class="panel"><h2>Seven scores</h2><ul class="plain">${Object.entries(CFG.dimensions).map(([k, d]) => `<li><b>${esc(DIM[k].name)}</b> (${d.indicators.length} measures). A high score means ${esc(DIM[k].high)}.</li>`).join("")}</ul></div>
        <div class="panel"><h2>Some evidence counts more</h2><div class="tbl"><table><thead><tr><th>Kind of source</th><th>Weight</th></tr></thead><tbody>${Object.entries(w).map(([k, v]) => `<tr><td>${esc(ETYPE[k] || k)}<div class="mut small">${esc(CFG.evidence.definitions[k])}</div></td><td>${v}</td></tr>`).join("")}</tbody></table></div>
          <p class="small">When sources disagree, the stronger kind of source wins, then the more recent one. A disagreement caps confidence at medium.</p></div>
        <div class="panel"><h2>Confidence and age</h2><ul class="plain">
          <li>High confidence needs a company filing plus a second, independent source, with no disagreement.</li>
          <li>Evidence up to ${CFG.evidence.recency.full_weight_years} years before the cutoff counts in full. Between ${CFG.evidence.recency.full_weight_years} and ${CFG.evidence.recency.context_only_years} years it lowers confidence by one step. Anything older is background only.</li>
          <li>Anything published after the cutoff is ignored, which is how the backtests stay honest.</li>
          <li>A score needs at least half of its measures. Otherwise it shows as unknown.</li></ul></div>
        <div class="panel"><h2>Five possible verdicts</h2><div class="legend col">${Object.entries(STATUS).map(([k, v]) => `<div>${pill(k)}<span>${esc(v.say)}</span></div>`).join("")}</div>
          <p class="small mut">A pattern is ruled out only when a condition clearly fails on solid evidence. Weak evidence can never produce a clean result.</p></div>
      </div>
      <h2>Testing</h2>
      <div class="stat-row wide">
        <div class="stat"><b>${passed}/${BACKTEST.stress.length}</b><span>stress tests pass</span></div>
        <div class="stat"><b>${real().length}</b><span>real companies loaded</span></div>
        <div class="stat"><b>0</b><span>live API calls</span></div>
      </div>
      <p class="mut narrow">Stress tests are invented companies built to trip each rule, so they check that the engine does what the codebook says. The three real companies are development cases. A pre-registered test on companies the rules have not seen comes next.</p>
      <details class="panel"><summary>Stress test results</summary><ul class="plain small">${BACKTEST.stress.map((x) => `<li>${x.pass ? "Pass" : "Fail"}: ${esc(x.id)}, ${esc(x.description || "")}</li>`).join("")}</ul></details>
      <h2>Response to the professor's comments</h2>
      <div class="tbl"><table><thead><tr><th>Comment on the midterm</th><th>What changed</th></tr></thead><tbody>
        <tr><td>Too many frameworks; competing values and culture not built into the scoring</td><td>Three theory blocks plus one culture block. The competing values framework now only describes the culture shift each option implies. Culture is scored from countable signals of who speaks for the firm.</td></tr>
        <tr><td>Use the governance report, BRSR and Reg 30 disclosures</td><td>These are the main sources: board meetings, committee control, BRSR headcount, Reg 30 exits and earnings-call transcripts.</td></tr>
        <tr><td>Say what data maps to each score from 1 to 5</td><td>Every measure has a rule for each level, a source, a time window, and rules for missing data and ties. See the codebook.</td></tr>
        <tr><td>Hypotheses linking the data to the stage and to the eight patterns</td><td>Eight hypotheses, each feeding one pattern from the midterm's Table 3. The diagram above shows the links.</td></tr>
        <tr><td>Make extraction and labelling repeatable</td><td>Coders record raw values and the engine maps them to levels. Two coders and Cohen's kappa check agreement before the codebook is frozen.</td></tr></tbody></table></div>
      <h2>Sources and privacy</h2>
      <p class="narrow">Public documents only. Baton follows site terms and robots.txt and never logs in anywhere. Officers appear only in their official roles, in line with India's DPDP Act 2023. Employee reviews would appear only as overall themes.</p>
    </div>`;
  }

  function levelsText(v) {
    return v.kind === "numeric"
      ? [...v.bands].sort((a, b) => a.level - b.level).map((b) => `<li><span class="lvl">${b.level}</span>${esc(b.rule)}</li>`).join("")
      : Object.entries(v.levels).map(([k, t]) => `<li><span class="lvl">${k}</span>${esc(t)}</li>`).join("");
  }
  function viewCodebook() {
    const byDim = Object.entries(CFG.dimensions).map(([d, dv]) => `<section class="cb-dim"><h2>${esc(DIM[d].name)} <span class="code">${d}</span></h2>
      ${dv.indicators.map((i) => { const v = CFG.indicators[i]; return `<details data-search="${esc((i + " " + v.name + " " + IND[i] + " " + v.source).toLowerCase())}"><summary><span class="code">${i}</span> ${esc(IND[i])} <span class="mut small">${esc(v.name)}</span></summary>
        <div class="cb-body"><div><h4>Levels</h4><ul class="levels">${levelsText(v)}</ul></div>
        <dl><dt>Where to find it</dt><dd>${esc(v.source)}</dd><dt>What to record</dt><dd>${esc(v.extraction)}</dd><dt>Unit and time window</dt><dd>${esc(v.unit)}; ${esc(v.window)}</dd>
        <dt>If data is missing</dt><dd>${esc(v.missing)}</dd><dt>Ties</dt><dd>${esc(v.tie_break)}</dd><dt>Example</dt><dd>${esc(v.example)}</dd><dt>Hypotheses</dt><dd>${esc(v.hypotheses.join(", "))}</dd></dl></div></details>`; }).join("")}</section>`).join("");
    const rules = Object.entries(CFG.rules).map(([r, v]) => `<tr><td><span class="code">${r}</span> ${esc(v.name)}</td><td>${esc(RULE[r] || v.meaning)}</td><td class="trace">${esc(cond(v.when))}</td><td>${esc([].concat(v.hypothesis).join(", "))}</td></tr>`).join("");
    const hyp = Object.entries(CFG.hypotheses).map(([h, v]) => `<tr><td><span class="code">${h}</span></td><td>${esc(v.statement)}</td><td>${esc(v.theory)}</td><td>${esc(v.rules.join(", "))}</td></tr>`).join("");
    return `<div class="wrap page"><p class="eyebrow">Reference</p><h1>Codebook</h1>
      <p class="lead">The rulebook behind every score. One file drives the engine, this page and the written report. Version ${esc(CFG.meta.version)}, fingerprint <span class="code">${esc(CFG.__hash)}</span>.</p>
      <input id="ind-search" type="search" placeholder="Search measures, for example pledge, board or transcript" aria-label="Search measures">
      <div id="ind-list">${byDim}</div>
      <h2>Patterns</h2><div class="tbl"><table><thead><tr><th>Pattern</th><th>In plain words</th><th>Condition</th><th>Hypothesis</th></tr></thead><tbody>${rules}</tbody></table></div>
      <h2>Hypotheses</h2><div class="tbl"><table><thead><tr><th></th><th>Hypothesis</th><th>Theory</th><th>Feeds</th></tr></thead><tbody>${hyp}</tbody></table></div></div>`;
  }

  /* ------------------------------------------------------------------ run animation */
  function playRun(cs, done) {
    const key = "baton.ran." + cs.id;
    if (store.get(key, false) || reduced()) { done(); return; }
    store.set(key, true);
    const rep = run(cs), s = summary(rep);
    const steps = [`Opening ${cs.sources.length} documents`, `Pulling out ${cs.evidence.length} facts`, "Matching each quote to its source",
      `Scoring ${s.measures} measures`, `Testing ${s.total} patterns`];
    const ov = document.createElement("div");
    ov.className = "run-ov";
    ov.innerHTML = `<div class="run-box" role="status"><p class="eyebrow">Analysing ${esc(cs.firm)}</p><ol>${steps.map((t) => `<li>${esc(t)}</li>`).join("")}</ol><div class="run-bar"><span></span></div><button class="btn small ghost" type="button">Skip</button></div>`;
    document.body.appendChild(ov);
    let i = 0, timer = 0, finished = false;
    const lis = $$("li", ov), bar = $(".run-bar span", ov);
    const finish = () => { if (finished) return; finished = true; clearTimeout(timer); ov.classList.add("out"); setTimeout(() => ov.remove(), 300); done(); };
    $("button", ov).addEventListener("click", finish);
    (function tick() {
      lis.forEach((li, k) => { li.classList.toggle("done", k < i); li.classList.toggle("now", k === i); });
      bar.style.width = `${(i / steps.length) * 100}%`;
      if (i >= steps.length) { timer = setTimeout(finish, 350); return; }
      i++; timer = setTimeout(tick, 480);
    })();
  }

  /* ------------------------------------------------------------------ document reader */
  let readerReturn = null;
  function openReader(href) {
    closeReader();
    // Phone browsers do not show PDFs inside a frame, so hand the file to the browser's own viewer.
    if (window.matchMedia && window.matchMedia("(pointer: coarse)").matches) { window.open(href, "_blank", "noopener"); return; }
    readerReturn = document.activeElement;
    const ov = document.createElement("div");
    ov.className = "reader"; ov.setAttribute("role", "dialog"); ov.setAttribute("aria-modal", "true"); ov.setAttribute("aria-label", "Document");
    ov.innerHTML = `<div class="reader-box"><div class="reader-bar"><span class="mut small">If the document does not show, open it in a new tab.</span><span class="doc-btns"><a class="btn small" href="${esc(href)}" target="_blank" rel="noopener">Open in new tab</a><button type="button" class="btn small ghost" data-close-reader>Close</button></span></div><iframe title="Document" src="${esc(href)}"></iframe></div>`;
    document.body.appendChild(ov); document.body.classList.add("noscroll");
    $("[data-close-reader]", ov).focus();
  }
  function closeReader() {
    const ov = $(".reader"); if (!ov) return;
    ov.remove(); document.body.classList.remove("noscroll");
    if (readerReturn && readerReturn.focus) readerReturn.focus();
  }
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeReader(); });

  /* ------------------------------------------------------------------ download */
  function reportHTML(rep, cs) {
    const c = CTX[cs.id] || {};
    const src = Object.fromEntries(cs.sources.map((s) => [s.id, s]));
    const dims = Object.values(rep.dimensions).map((d) => `<tr><td>${esc(DIM[d.id].name)}</td><td>${d.indeterminate ? "Not enough data" : fmt(d.score)}</td><td>${esc(d.confidence || "")}</td><td>${d.scored} of ${d.total}</td></tr>`).join("");
    const rules = Object.values(rep.rules).map((r) => `<tr><td>${esc(r.id)} ${esc(r.name)}</td><td>${esc(r.status)}</td><td>${esc(r.trace.map((t) => `${t.target} ${fmt(t.observed)} ${t.op} ${t.threshold}: ${t.value}${t.weak ? " (weak)" : ""}`).join("; "))}</td></tr>`).join("");
    const ev = cs.evidence.map((e) => { const s = src[e.source_id]; return `<tr><td>${esc(IND[e.indicator])}</td><td>"${esc(e.quote)}"</td><td>${esc(fmt(e.value))}</td><td>${s ? esc(s.title) : ""}${s && s.url ? `<br><a href="${esc(s.url)}">${esc(s.url)}</a>` : ""}</td><td>${esc(e.date)}${e.page ? ", p." + esc(e.page) : ""}</td></tr>`; }).join("");
    return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Baton report: ${esc(cs.firm)}</title>
      <style>body{font:15px/1.55 Georgia,serif;color:#1b1b1b;max-width:900px;margin:32px auto;padding:0 16px}h1,h2{font-family:system-ui,sans-serif}table{border-collapse:collapse;width:100%;font:13px/1.45 system-ui,sans-serif;margin:8px 0 20px}th,td{border-bottom:1px solid #ddd;padding:6px;text-align:left;vertical-align:top}.meta{color:#666;font:12px system-ui,sans-serif}</style></head><body>
      <h1>${esc(cs.firm)}</h1><p class="meta">Data to ${esc(fmtDate(cs.cutoff))} · codebook v${esc(rep.config_version)} · fingerprint ${esc(rep.config_hash)}</p>
      <p><b>${esc(c.headline || "")}</b></p>${verdictSentences(rep).map((x) => `<p>${esc(x)}</p>`).join("")}${c.watch ? `<p>What to watch: ${esc(c.watch)}</p>` : ""}
      <h2>Scores</h2><table><tr><th>Score</th><th>Value (1 to 5)</th><th>Confidence</th><th>Measures scored</th></tr>${dims}</table>
      <h2>Patterns</h2><table><tr><th>Pattern</th><th>Verdict</th><th>Conditions</th></tr>${rules}</table>
      <h2>Facts used</h2><table><tr><th>Measure</th><th>Quote</th><th>Value</th><th>Source</th><th>Date</th></tr>${ev}</table>
      <h2>Not yet scored</h2><ul>${rep.blind_spots.map((b) => `<li>${esc(b)}</li>`).join("")}</ul>
      ${c.next ? `<h2>What happened next (not used in scoring)</h2><p>${esc(c.next.text)} Source: ${esc(c.next.source)}, ${esc(c.next.url)}</p>` : ""}
      <p class="meta">Generated by Baton, an IIM Lucknow course project. Public documents only.</p></body></html>`;
  }
  function download(name, text, type) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([text], { type }));
    a.download = name; document.body.appendChild(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }

  /* ------------------------------------------------------------------ router */
  function stopScene() { if (scene) { scene.stop(); scene = null; } }

  function mountHome() {
    const phases = { founder: "Founder at the centre", moving: "Control moving outward", pro: "Managers running the company" };
    const chip = $("#hero-chip");
    scene = S && S.heroScene($("#hero3d"), (p) => { $("#hero-phase").textContent = phases[p]; chip.dataset.phase = p; });
    if (!scene) { $(".hero").classList.add("flat"); chip.hidden = true; }
  }

  function mountProfile(cs) {
    const rep = run(cs);
    const canvas = $("#profile3d");
    if (!canvas) return;
    const dims = Object.values(rep.dimensions).map((d) => ({ id: d.id, short: DIM[d.id].short, score: d.indeterminate ? null : d.score, confidence: d.confidence, tone: DIM[d.id].tone }));
    const hl = (id) => $$(".dim-row").forEach((r) => r.classList.toggle("on", r.dataset.dim === id));
    scene = S && S.profileScene(canvas, $("#p3-labels"), dims, {
      onHover: hl,
      onPick: (id) => { const row = $(`.dim-row[data-dim="${id}"]`); if (row) { row.scrollIntoView({ behavior: reduced() ? "auto" : "smooth", block: "center" }); hl(id); } },
    });
    if (!scene) $(".p3-wrap").classList.add("flat");
    $$(".dim-row").forEach((r) => {
      r.addEventListener("mouseenter", () => scene && scene.highlight(r.dataset.dim));
      r.addEventListener("mouseleave", () => scene && scene.highlight(null));
    });
  }

  function reveal() {
    const els = $$(".reveal");
    if (reduced() || !("IntersectionObserver" in window)) { els.forEach((e) => e.classList.add("in")); return; }
    const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); } }), { rootMargin: "0px 0px -8% 0px" });
    els.forEach((e) => io.observe(e));
  }

  function render() {
    stopScene(); closeReader();
    const [page, a, b] = (location.hash.slice(1) || "home").split("/");
    const view = $("#view");
    const draw = () => {
      view.innerHTML = page === "analyse" ? viewAnalyse(a, b) : page === "how" ? viewHow() : page === "codebook" ? viewCodebook() : viewHome();
      $$("#nav a").forEach((x) => x.classList.toggle("on", x.getAttribute("href") === "#" + (["analyse", "how", "codebook"].includes(page) ? page : "home")));
      document.body.dataset.page = ["analyse", "how", "codebook"].includes(page) ? page : "home";
      if (page === "analyse" && a && (!b || b === "summary")) { const cs = real().find((c) => c.id === a); if (cs) mountProfile(cs); }
      if (!["analyse", "how", "codebook"].includes(page)) mountHome();
      reveal();
    };
    const cs = page === "analyse" && a && real().find((c) => c.id === a);
    if (cs && !b) playRun(cs, draw); else draw();
    if (!b) window.scrollTo(0, 0);
    else { const t = $(".tabs"); if (t && t.getBoundingClientRect().top < 0) t.scrollIntoView(); }
    document.title = cs ? `${cs.firm} · Baton` : "Baton";
  }

  document.addEventListener("change", (e) => {
    if (e.target.id === "co-select" && e.target.value) location.hash = "#analyse/" + e.target.value;
  });
  document.addEventListener("click", (e) => {
    const p = e.target.closest("[data-pick]");
    if (p) { location.hash = "#analyse/" + p.dataset.pick; return; }
    const r = e.target.closest("[data-read]");
    if (r) { openReader(r.dataset.read); return; }
    if (e.target.closest("[data-close-reader]") || e.target.classList.contains("reader")) { closeReader(); return; }
    const d = e.target.closest("[data-act=download]");
    if (d) { const cs = CASES.find((c) => c.id === d.dataset.id); download(`baton-${cs.id}.html`, reportHTML(run(cs), cs), "text/html"); }
  });
  document.addEventListener("input", (e) => {
    if (e.target.id !== "ind-search") return;
    const q = e.target.value.trim().toLowerCase();
    $$("#ind-list details").forEach((d) => { d.hidden = q && !d.dataset.search.includes(q); if (q && !d.hidden) d.open = true; });
    $$("#ind-list .cb-dim").forEach((s) => { s.hidden = !$$("details", s).some((d) => !d.hidden); });
  });
  window.addEventListener("hashchange", render);

  loadData().then(render).catch((err) => {
    $("#view").innerHTML = `<div class="wrap page"><h1>Could not load the data</h1><p>${esc(err.message)}. Reload the page to try again.</p></div>`;
  });
})();
