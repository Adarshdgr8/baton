/* Baton scoring engine, browser port of baton/engine.py.
 * Same codebook + same evidence => same result as the Python engine (checked by tests/test_web_parity.py).
 * No network, no model: the engine only reads verified evidence and the codebook.
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.BatonEngine = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";
  const CONF_ORDER = ["Low", "Medium", "High"];

  function dayNumber(iso) {
    const [y, m, d] = String(iso).slice(0, 10).split("-").map(Number);
    return Date.UTC(y, m - 1, d) / 86400000;
  }
  function yearsBetween(earlier, later) { return (dayNumber(later) - dayNumber(earlier)) / 365.25; }
  function roundHalfUp(x) { return Math.floor(x + 0.5); }
  function round4(x) { return Math.round(x * 10000) / 10000; }
  function dropConfidence(c, steps) { return CONF_ORDER[Math.max(0, CONF_ORDER.indexOf(c) - steps)]; }
  function capConfidence(c, cap) { return CONF_ORDER[Math.min(CONF_ORDER.indexOf(c), CONF_ORDER.indexOf(cap))]; }
  function cmp(a, b) { return a < b ? -1 : a > b ? 1 : 0; }

  function toInt(v) {
    if (typeof v === "number") return Number.isFinite(v) ? Math.trunc(v) : null;
    if (typeof v === "string" && /^\s*[+-]?\d+\s*$/.test(v)) return parseInt(v, 10);
    return null;
  }
  function toFloat(v) {
    if (typeof v === "number") return v;
    if (typeof v !== "string" || v.trim() === "") return null;
    const t = v.trim().toLowerCase();
    if (t === "inf" || t === "infinity" || t === "+inf") return Infinity;
    const n = Number(t);
    return Number.isNaN(n) ? null : n;
  }

  function valueToLevel(ind, value) {
    if (value === null || value === undefined) return null;
    if (ind.kind === "categorical") {
      const lvl = toInt(value);
      if (lvl === null) return null;
      return Object.keys(ind.levels).map(Number).includes(lvl) ? lvl : null;
    }
    const v = toFloat(value);
    if (v === null || Number.isNaN(v)) return null;
    for (const band of ind.bands) {
      if (v >= band.min && (band.max === null || v < band.max)) return Number(band.level);
    }
    return null;
  }

  function scoreIndicator(indId, items, cfg, cutoff) {
    const ind = cfg.indicators[indId];
    const ev = cfg.evidence, weights = ev.weights, rank = ev.rank, rec = ev.recency;
    const res = { id: indId, name: ind.name, dimension: ind.dimension, level: null, confidence: null,
      contested: false, stale: false, used: [], excluded: {}, reason: null };
    const scorable = [];
    for (const it of [...items].sort((a, b) => cmp(a.id, b.id))) {
      if (it.verified === false) { res.excluded[it.id] = "quote not verified against source"; continue; }
      if (dayNumber(it.date) > dayNumber(cutoff)) { res.excluded[it.id] = "published after cutoff"; continue; }
      if (yearsBetween(it.date, cutoff) > rec.context_only_years) {
        res.excluded[it.id] = `older than ${rec.context_only_years} years (context only)`; continue;
      }
      if ((weights[it.evidence_type] || 0) <= 0) { res.excluded[it.id] = "zero-weight evidence type"; continue; }
      const lvl = valueToLevel(ind, it.value);
      if (lvl === null) { res.excluded[it.id] = "value does not map to a level"; continue; }
      scorable.push([it, lvl]);
    }
    if (!scorable.length) { res.reason = "no scorable evidence"; return res; }

    const levels = new Set(scorable.map(([, l]) => l));
    const contested = levels.size > 1;
    const topRank = Math.min(...scorable.map(([it]) => rank.indexOf(it.evidence_type)));
    let top = scorable.filter(([it]) => rank.indexOf(it.evidence_type) === topRank);
    if (new Set(top.map(([, l]) => l)).size > 1) {
      const latest = Math.max(...top.map(([it]) => dayNumber(it.date)));
      top = top.filter(([it]) => dayNumber(it.date) === latest);
    }
    let level;
    if (new Set(top.map(([, l]) => l)).size > 1) {
      const wsum = top.reduce((s, [it]) => s + weights[it.evidence_type], 0);
      level = roundHalfUp(top.reduce((s, [it, l]) => s + weights[it.evidence_type] * l, 0) / wsum);
    } else level = top[0][1];

    const agreeing = scorable.filter(([, l]) => l === level).map(([it]) => it);
    const groups = new Set(agreeing.map((it) => it.source_group || it.source_id));
    const hasFact = agreeing.some((it) => it.evidence_type === "fact");
    const onlyEmployee = agreeing.every((it) => it.evidence_type === "employee_voice");
    let conf;
    if (onlyEmployee) conf = "Low";
    else if (hasFact && groups.size >= 2 && !contested) conf = "High";
    else if (hasFact || groups.size >= 2) conf = "Medium";
    else conf = "Low";
    if (contested) conf = capConfidence(conf, ev.contest.confidence_cap);
    const used = scorable.map(([it]) => it);
    const stale = used.every((it) => yearsBetween(it.date, cutoff) > rec.full_weight_years);
    if (stale) conf = dropConfidence(conf, rec.stale_drop_levels);
    Object.assign(res, { level, confidence: conf, contested, stale, used: used.map((it) => it.id) });
    return res;
  }

  function scoreDimension(dimId, inds, cfg) {
    const d = cfg.dimensions[dimId], cw = cfg.confidence.weights;
    const members = d.indicators.map((i) => inds[i]);
    const scored = members.filter((r) => r.level !== null);
    const out = { id: dimId, name: d.name, score: null, confidence: null, weak: false,
      scored: scored.length, total: members.length, indeterminate: false, label: null };
    if (scored.length < Math.ceil(members.length / 2)) { out.indeterminate = true; return out; }
    const wsum = scored.reduce((s, r) => s + cw[r.confidence], 0);
    out.score = round4(scored.reduce((s, r) => s + cw[r.confidence] * r.level, 0) / wsum);
    const mean = wsum / scored.length;
    out.confidence = mean >= 0.85 ? "High" : mean >= 0.55 ? "Medium" : "Low";
    out.weak = out.confidence === "Low" || scored.some((r) => r.contested);
    if (dimId === "STAGE") {
      for (const b of cfg.aggregation.stage_bands) if (out.score <= b.max) { out.label = b.label; break; }
    }
    return out;
  }

  const OPS = { ">=": (a, b) => a >= b, "<=": (a, b) => a <= b, ">": (a, b) => a > b, "<": (a, b) => a < b, "==": (a, b) => a === b };
  const tri = (value, weak = false) => ({ value, weak });
  function and(parts) {
    const f = parts.filter((p) => p.value === "false");
    if (f.length) return tri("false", f.every((p) => p.weak));
    if (parts.some((p) => p.value === "unknown")) return tri("unknown");
    return tri("true", parts.some((p) => p.weak));
  }
  function or(parts) {
    const t = parts.filter((p) => p.value === "true");
    if (t.length) return tri("true", t.every((p) => p.weak));
    if (parts.some((p) => p.value === "unknown")) return tri("unknown");
    return tri("false", parts.some((p) => p.weak));
  }
  function evaluate(node, dims, inds, trace) {
    if (node.all) return and(node.all.map((n) => evaluate(n, dims, inds, trace)));
    if (node.any) return or(node.any.map((n) => evaluate(n, dims, inds, trace)));
    if (node.not) {
      const t = evaluate(node.not, dims, inds, trace);
      return tri({ true: "false", false: "true", unknown: "unknown" }[t.value], t.weak);
    }
    let target, observed, weak;
    if (node.dim) { target = node.dim; observed = dims[target].score; weak = dims[target].weak; }
    else {
      target = node.ind; const r = inds[target];
      observed = r.level !== null ? r.level : null; weak = r.confidence === "Low" || r.contested;
    }
    const t = observed === null ? tri("unknown") : tri(OPS[node.op](observed, Number(node.value)) ? "true" : "false", weak);
    trace.push({ target, op: node.op, threshold: Number(node.value), observed, value: t.value, weak: t.weak });
    return t;
  }
  function statusOf(t) {
    if (t.value === "true") return t.weak ? "Possible" : "Confirmed";
    if (t.value === "false") return t.weak ? "Unlikely (weak evidence)" : "Ruled out";
    return "Cannot assess";
  }

  function runCase(cs, cfg) {
    const byInd = {};
    for (const k of Object.keys(cfg.indicators)) byInd[k] = [];
    for (const it of cs.evidence || []) if (byInd[it.indicator]) byInd[it.indicator].push(it);
    const inds = {}, dims = {}, rules = {};
    for (const k of Object.keys(byInd)) inds[k] = scoreIndicator(k, byInd[k], cfg, cs.cutoff);
    for (const k of Object.keys(cfg.dimensions)) dims[k] = scoreDimension(k, inds, cfg);
    for (const [rid, rule] of Object.entries(cfg.rules)) {
      const trace = [];
      const t = evaluate(rule.when, dims, inds, trace);
      rules[rid] = { id: rid, name: rule.name, hypothesis: rule.hypothesis, status: statusOf(t), trace,
        meaning: rule.meaning || "", options: (cfg.options || {})[rid] || [] };
    }
    const all = Object.values(inds);
    const scored = all.filter((r) => r.level !== null).length;
    return {
      case_id: cs.id, firm: cs.firm, cutoff: cs.cutoff, config_version: String(cfg.meta.version),
      config_hash: cfg.__hash || "", stage: dims.STAGE ? dims.STAGE.label : null,
      indicators: inds, dimensions: dims, rules, coverage: round4(scored / all.length),
      blind_spots: all.filter((r) => r.level === null).map((r) => `${r.id} ${r.name}: ${r.reason || "unscored"}`),
    };
  }

  return { runCase, valueToLevel, scoreIndicator, scoreDimension, evaluate, statusOf, yearsBetween };
});
