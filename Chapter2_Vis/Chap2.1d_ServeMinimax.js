// Chap2.1d — Servers balance their payoffs, but not their timing. (a) Scatter: each server × court unit's
// win rate with T serves against Wide serves (empirical-Bayes shrunk by default); minimax predicts the
// diagonal. (b) Histogram of the units' p values for "equal win rates across directions" against the uniform
// line, with the shuffled-payoff calibration as an outline and the T−Wide gap vs its shuffle value.
// (c) Runs test: one dot per serve sequence (z > 0 = switches more often than chance), with the expected
// tail shares from shuffling each sequence. All statistics come from the JSON; the browser only filters,
// bins p values and draws.
// fix.md 1.1: "Split by gender" (default) draws (a)(b) and (c) once for men and once for women on shared axes;
// "Combined" is the earlier single view (with the Gender filter). A robustness line (randomised Fisher + KS,
// src/ch2_minimax_robust.py) sits under (b), and a Walker & Wooders comparison line under the takeaway.
// Colours: blue = server (book convention, as 3.1); "p < 0.05" is ink, never the returner's orange.

import { pct, num } from "../Shared_Vis/format.js";

// Produced by src/ch2_serve_minimax.py and src/ch2_minimax_extras.py; fields in the same-name .md files.
const FILES = {
  he: { units: "Data/processed/ch2/he_minimax_units.json", runs: "Data/processed/ch2/he_minimax_runs.json" },
  mcp: { units: "Data/processed/ch2/mcp_minimax_units.json", runs: "Data/processed/ch2/mcp_minimax_runs.json" }
};

export const meta = {
  id: "Chap2.1d",
  title: "Servers balance their payoffs, but not their timing",
  takeaway: "Servers win about equally often with every serve direction, as minimax predicts, but they switch direction far more often than a random mix would.",
  data: [FILES.he.units, FILES.he.runs, FILES.mcp.units, FILES.mcp.runs]
};

const SOURCES = [["he", "Hawk-Eye 2019–21"], ["mcp", "MCP charted 2024–25"]];
const VIEWS = [["split", "Split by gender"], ["combined", "Combined"]];
const GENDER_NAME = { M: "Men", W: "Women", all: "All" };
// Literature reference for the line under the takeaway (fix.md 1.1 ③); the figure's own N comes from the JSON.
const WW_TEXT = "Walker & Wooders (2001) tested about 3,000 serves from 10 matches";
const SERVES = [[1, "1st serve"], [2, "2nd serve"]];
const SUBSETS = [["all", "All points"], ["break_point", "Break points"]];
const GENDERS = [["all", "All"], ["M", "Men"], ["W", "Women"]];
const RATES = [["eb", "Shrunk (empirical Bayes)"], ["raw", "Raw"]];
const BINS = 20;
const states = new WeakMap();

export async function render(container, ctx) {
  const { d3, theme, tooltip, loadJSON, options = {} } = ctx;
  const compact = Boolean(options.compact);
  const state = states.get(container) ?? { source: "he", view: "split", serve: 1, subset: "all", gender: "all", rates: "eb" };
  states.set(container, state);
  if (compact) Object.assign(state, { source: "he", view: "combined", serve: 1, subset: "all", gender: "all", rates: "eb" });

  container.replaceChildren();
  const sync = compact ? null : buildControls(container, state, () => draw());
  const takeaway = compact ? null : append(container, "p", "chart-takeaway");
  const wwLine = compact ? null : append(container, "p", "chart-subnote");
  const legend = compact ? null : append(container, "div", "figure-legend");
  if (legend) legend.innerHTML = legendHTML(theme);
  const plotAB = append(container, "div", "chart-plot");
  const robustLine = compact ? null : append(container, "p", "chart-subnote robust-line");
  let plotC = null;
  if (!compact) {
    append(container, "h3", "panel-heading").textContent = "(c) Do servers switch direction too often? Runs test on first serves (T and Wide)";
    plotC = append(container, "div", "chart-plot");
  }
  const note = compact ? null : append(container, "p", "data-note");
  await draw();

  async function draw() {
    const [units, runs] = await Promise.all([loadJSON(FILES[state.source].units), compact ? null : loadJSON(FILES[state.source].runs)]);
    const split = state.view === "split";
    const genders = split ? ["M", "W"] : [state.gender];
    const inCell = u => u.subset === state.subset && u.serve_no === state.serve;
    const groupOf = gen => units.groups.find(g => g.subset === state.subset && g.serve_no === state.serve && g.gender === gen);
    // Split view: one axis range and one histogram scale for both rows, so men and women compare directly.
    const shared = split ? sharedScales(units.units.filter(inCell), state) : {};
    plotAB.replaceChildren();
    genders.forEach(gen => {
      const sel = units.units.filter(u => inCell(u) && (gen === "all" || u.gender === gen));
      const row = append(plotAB, "div", "minimax-row");
      drawScatterAndHist({ d3, theme, tooltip, plot: row, sel, group: groupOf(gen), state, compact, shared, label: split ? GENDER_NAME[gen] : null });
    });
    if (compact) return;
    sync();
    // The (a) animation layer (Chap1.1a_ShrinkAnim.js) follows DATA / VIEW / serve / points / gender.
    ctx.bus?.emit("minimax:state", { source: state.source, view: state.view, serve: state.serve, subset: state.subset, gender: state.gender });
    plotC.replaceChildren();
    const lim = Math.max(4, Math.ceil(d3.max(runs.sequences, s => Math.abs(s.z)) ?? 4));
    genders.forEach(gen => {
      const seqs = runs.sequences.filter(s => gen === "all" || s.gender === gen);
      drawRuns({ d3, theme, tooltip, plot: append(plotC, "div", "minimax-row"), seqs, rgroup: runs.groups.find(g => g.gender === gen),
        lim: split ? lim : null, label: split ? GENDER_NAME[gen] : null });
    });
    takeaway.textContent = split ? splitTakeaway(groupOf("M"), groupOf("W"), runs, state) : takeawayText(runs, groupOf(state.gender), state);
    wwLine.textContent = wwText(units, state);
    robustLine.textContent = robustText(groupOf("M"), groupOf("W"), state);
    note.textContent = noteText(units, runs, state, groupOf(split ? "all" : state.gender));
  }
}

/** Axis range (a) and histogram height (b) shared by the men's and women's rows. */
function sharedScales(units, state) {
  const rate = (u, k) => state.rates === "eb" ? u.dirs[k].win_eb : u.dirs[k].win;
  const vals = units.flatMap(u => [rate(u, "T"), rate(u, "Wide")]).filter(v => v != null);
  const dom = vals.length
    ? [Math.max(0, Math.floor((Math.min(...vals) - 0.03) * 20) / 20), Math.min(1, Math.ceil((Math.max(...vals) + 0.03) * 20) / 20)] : null;
  const counts = (g, key) => {
    const c = new Array(BINS).fill(0);
    units.filter(u => u.gender === g).forEach(u => { c[Math.min(BINS - 1, Math.floor(u[key] * BINS))] += 1; });
    return c;
  };
  const histMax = Math.max(1, ...["M", "W"].flatMap(g => [...counts(g, "p"), ...counts(g, "p_cal")]));
  return { dom, histMax };
}

/* ---------- controls ---------- */

function buildControls(container, state, onChange) {
  const wrap = append(container, "div", "chart-controls");
  const rows = [["Data", "source", SOURCES], ["View", "view", VIEWS], ["Serve", "serve", SERVES], ["Points", "subset", SUBSETS], ["Gender", "gender", GENDERS], ["(a) Win rates", "rates", RATES]];
  const syncs = rows.map(([label, key, choices]) => {
    const row = append(wrap, "div", "filter-row");
    row.setAttribute("role", "group");
    row.setAttribute("aria-label", label);
    append(row, "span", "filter-label").textContent = label;
    const buttons = choices.map(([value, text]) => {
      const b = append(row, "button", "filter-button");
      b.type = "button";
      b.textContent = text;
      b.addEventListener("click", () => { state[key] = value; onChange(); });
      return [value, b];
    });
    return () => {
      buttons.forEach(([value, b]) => b.setAttribute("aria-pressed", String(state[key] === value)));
      // The Gender filter only applies to the combined view; the split view always shows both.
      if (key === "gender") row.style.display = state.view === "split" ? "none" : "";   // .filter-row sets display, so `hidden` alone loses
    };
  });
  return () => syncs.forEach(s => s());
}

/* ---------- (a) scatter + (b) p-value histogram ---------- */

function drawScatterAndHist({ d3, theme, tooltip, plot, sel, group, state, compact, shared = {}, label = null }) {
  const width = Math.max(theme.size.minWidth, plot.clientWidth || 720);
  const stack = !compact && width < 620;
  const aw = compact ? width : stack ? width : width * 0.52;
  // Split rows are a little shorter so both genders and (c) fit on two printed pages.
  const ah = compact ? 200 : Math.min(aw, label ? 300 : 360);
  const bw = compact ? 0 : stack ? width : width - aw - 24;
  const bh = compact ? 0 : stack ? 260 : ah;
  const height = compact ? ah : stack ? ah + bh + 24 : ah;
  const svg = d3.select(plot).append("svg").attr("viewBox", `0 0 ${width} ${height}`).attr("role", "img")
    .attr("aria-label", "Win rate with T serves against Wide serves per server and court, and the distribution of p values");
  const server = theme.role.server, sig = theme.color.ink;
  const rate = (u, k) => state.rates === "eb" ? u.dirs[k].win_eb : u.dirs[k].win;

  // (a) Size and opacity both encode the number of serves, so small, noisy units recede.
  const m = compact ? { l: 30, r: 6, t: 6, b: 22 } : { l: 48, r: 10, t: 26, b: 42 };
  const vals = sel.flatMap(u => [rate(u, "T"), rate(u, "Wide")]).filter(v => v != null);
  const [lo, hi] = vals.length ? d3.extent(vals) : [0.3, 0.9];
  const dom = shared.dom ?? [Math.max(0, Math.floor((lo - 0.03) * 20) / 20), Math.min(1, Math.ceil((hi + 0.03) * 20) / 20)];
  const tag = label ? `${label} · ` : "";
  const x = d3.scaleLinear().domain(dom).range([m.l, aw - m.r]);
  const y = d3.scaleLinear().domain(dom).range([ah - m.b, m.t]);
  const nMax = d3.max(sel, u => u.n) || 1;
  const r = d3.scaleSqrt().domain([0, nMax]).range([0, compact ? 4 : 7]);
  const op = d3.scaleSqrt().domain([0, nMax]).range([0.08, 0.7]);
  const ga = svg.append("g");
  if (!compact) ga.append("text").attr("class", "panel-title").attr("x", 0).attr("y", 12)
    .text(`${tag}(a) Win rate by direction, ${state.rates === "eb" ? "shrunk" : "raw"} · ${num(sel.length)} units`);
  const ticks = x.ticks(5);
  ga.selectAll("line.gx").data(ticks).join("line").attr("class", "grid-line").attr("x1", v => x(v)).attr("x2", v => x(v)).attr("y1", m.t).attr("y2", ah - m.b);
  ga.selectAll("line.gy").data(ticks).join("line").attr("class", "grid-line").attr("x1", m.l).attr("x2", aw - m.r).attr("y1", v => y(v)).attr("y2", v => y(v));
  ga.append("line").attr("class", "ref-tick").attr("x1", x(dom[0])).attr("y1", y(dom[0])).attr("x2", x(dom[1])).attr("y2", y(dom[1]));
  if (!compact) {
    ga.append("text").attr("class", "ref-label").attr("x", x(dom[1]) - 4).attr("y", y(dom[1]) + 12).attr("text-anchor", "end").text("equal = minimax");
    ga.selectAll("text.tx").data(ticks).join("text").attr("class", "tick").attr("text-anchor", "middle").attr("x", v => x(v)).attr("y", ah - m.b + 14).text(v => pct(v));
    ga.selectAll("text.ty").data(ticks).join("text").attr("class", "tick").attr("text-anchor", "end").attr("x", m.l - 6).attr("y", v => y(v)).attr("dy", "0.32em").text(v => pct(v));
    ga.append("text").attr("class", "axis-title").attr("text-anchor", "middle").attr("x", (m.l + aw - m.r) / 2).attr("y", ah - 6).text("Server's points won with T serves");
    ga.append("text").attr("class", "axis-title").attr("text-anchor", "middle").attr("transform", `translate(11,${(m.t + ah - m.b) / 2}) rotate(-90)`).text("…with Wide serves");
  }
  // Non-significant first, so the few significant units are drawn on top.
  const dots = ga.append("g").selectAll("circle").data([...sel].sort((a, b) => (a.p < 0.05) - (b.p < 0.05))).join("circle")
    .attr("cx", u => x(rate(u, "T"))).attr("cy", u => y(rate(u, "Wide"))).attr("r", u => Math.max(1.5, r(u.n)))
    // Book rule (fix.md ②): significant = filled, not significant = hollow.
    .attr("fill", u => u.p < 0.05 ? server : theme.color.surface).attr("fill-opacity", u => u.p < 0.05 ? Math.min(0.9, op(u.n) + 0.2) : 0.6)
    .attr("stroke", server).attr("stroke-opacity", u => Math.min(1, op(u.n) + 0.2)).attr("stroke-width", 0.8);
  tooltip.attach(dots, u => [`${u.server_label} — ${u.side === "both" ? "both courts" : `${u.side} court`}, serve ${u.serve_no}`, [
    ...["T", "Body", "Wide"].map(k => [k, u.dirs[k].n
      ? `won ${pct(u.dirs[k].win, 0)} [${pct(u.dirs[k].ci[0], 0)}, ${pct(u.dirs[k].ci[1], 0)}] → shrunk ${pct(u.dirs[k].win_eb, 0)} · used ${pct(u.dirs[k].share, 0)} (n ${num(u.dirs[k].n)})`
      : "not used"]),
    // Units pinned at 0% or 100% are almost always tiny cells: say how tiny.
    ...["T", "Wide"].filter(k => u.dirs[k].win === 0 || u.dirs[k].win === 1).map(k => [`${k} at ${pct(u.dirs[k].win, 0)}`, `only n = ${num(u.dirs[k].n)} serves`]),
    ["T − Wide (raw)", `${(u.diff_T_minus_Wide * 100).toFixed(1)} pp`],
    ["Prior (server's overall win rate)", pct(u.prior_win, 1)],
    ["p (equal win rates)", `${u.p < 0.001 ? "< 0.001" : u.p.toFixed(3)} (${u.method})`],
    ["Serves / matches", `${num(u.n)} / ${num(u.n_matches)}`], ["Faults", pct(u.fault_share, 0)]]]);
  if (compact) return;

  // (b) p values, binned here (light regrouping only), against Uniform(0, 1).
  const gb = svg.append("g").attr("transform", stack ? `translate(0,${ah + 24})` : `translate(${aw + 24},0)`);
  const mb = { l: 40, r: 6, t: 84, b: 42 };   // top room for the four summary lines
  const bin = vs => { const c = new Array(BINS).fill(0); vs.forEach(p => { c[Math.min(BINS - 1, Math.floor(p * BINS))] += 1; }); return c; };
  const real = bin(sel.map(u => u.p)), cal = bin(sel.map(u => u.p_cal));
  const expected = sel.length / BINS;
  const bx = d3.scaleLinear().domain([0, 1]).range([mb.l, bw - mb.r]);
  const by = d3.scaleLinear().domain([0, Math.max(1, (shared.histMax ?? d3.max([...real, ...cal, expected])) * 1.1)]).range([bh - mb.b, mb.t]).nice();
  gb.append("text").attr("class", "panel-title").attr("x", 0).attr("y", 12).text(`${tag}(b) p values for “equal win rates”`);
  by.ticks(4).forEach(v => {
    gb.append("line").attr("class", "grid-line").attr("x1", mb.l).attr("x2", bw - mb.r).attr("y1", by(v)).attr("y2", by(v));
    gb.append("text").attr("class", "tick").attr("text-anchor", "end").attr("x", mb.l - 6).attr("y", by(v)).attr("dy", "0.32em").text(v);
  });
  const bars = gb.append("g").selectAll("rect").data(real.map((c, i) => ({ c, i, cal: cal[i] }))).join("rect")
    .attr("x", d => bx(d.i / BINS) + 0.5).attr("width", bx(1 / BINS) - bx(0) - 1).attr("y", d => by(d.c)).attr("height", d => by(0) - by(d.c))
    .attr("fill", d => d.i === 0 ? sig : server).attr("fill-opacity", d => d.i === 0 ? 0.8 : 0.6);
  tooltip.attach(bars, d => [`p in [${(d.i / BINS).toFixed(2)}, ${((d.i + 1) / BINS).toFixed(2)})`, [["Units", num(d.c)], ["Expected if uniform", expected.toFixed(1)], ["Calibration (shuffled)", num(d.cal)]]]);
  const step = cal.flatMap((c, i) => [[i / BINS, c], [(i + 1) / BINS, c]]);
  gb.append("path").attr("d", d3.line().x(d => bx(d[0])).y(d => by(d[1]))(step)).attr("fill", "none").attr("stroke", theme.color.ink).attr("stroke-width", 1.2).attr("stroke-dasharray", "3 2");
  gb.append("line").attr("class", "ref-tick").attr("x1", bx(0)).attr("x2", bx(1)).attr("y1", by(expected)).attr("y2", by(expected));
  [0, 0.25, 0.5, 0.75, 1].forEach(v => gb.append("text").attr("class", "tick").attr("text-anchor", "middle").attr("x", bx(v)).attr("y", bh - mb.b + 14).text(v));
  gb.append("text").attr("class", "axis-title").attr("text-anchor", "middle").attr("x", (mb.l + bw - mb.r) / 2).attr("y", bh - 6).text("p value (one per unit)");
  if (group?.units) {
    const pp = v => (v * 100).toFixed(1);
    const lines = [`p < 0.05: ${pct(group.share_p05, 1)} of units (5% expected)`,
      `KS vs uniform p = ${fmtP(group.ks_p)} · Fisher p = ${fmtP(group.fisher_p)}`,
      `calibration: ${pct(group.cal_share_p05, 1)} below 0.05, KS p = ${fmtP(group.cal_ks_p)}`,
      `mean gap ${pp(group.gap_mean)} pp vs ${pp(group.gap_mean_null)} pp under shuffle (median ${pp(group.gap_median)} vs ${pp(group.gap_median_null)})`];
    gb.append("text").attr("class", "point-label").attr("x", bw - mb.r).attr("y", 30).attr("text-anchor", "end")
      .selectAll("tspan").data(lines).join("tspan").attr("x", bw - mb.r).attr("dy", (d, i) => i ? "1.25em" : 0).text(d => d);
  }
}

/* ---------- (c) runs ---------- */

function drawRuns({ d3, theme, tooltip, plot, seqs, rgroup, lim: sharedLim = null, label = null }) {
  const width = Math.max(theme.size.minWidth, plot.clientWidth || 720);
  const height = label ? 210 : 196, m = { l: 12, r: 12, t: label ? 70 : 56, b: 34 };
  const svg = d3.select(plot).append("svg").attr("viewBox", `0 0 ${width} ${height}`).attr("role", "img")
    .attr("aria-label", "Runs-test z per serve sequence, with the expected share in each tail");
  const lim = sharedLim ?? Math.max(4, Math.ceil(d3.max(seqs, s => Math.abs(s.z)) ?? 4));
  const x = d3.scaleLinear().domain([-lim, lim]).range([m.l, width - m.r]);
  // In the split view each strip names its gender; the tail labels move down a line to make room.
  const dy = label ? 14 : 0;
  if (label) svg.append("text").attr("class", "panel-title").attr("x", m.l).attr("y", 12).text(label);
  const band = height - m.t - m.b;
  // Deterministic jitter (index-based), so redraws do not move the dots.
  const jit = i => m.t + ((i * 7919) % 997) / 997 * band;
  // Neutral emphasis, not a role colour (fix.md ②): dark slate = too often, mid grey = too rarely; the side of
  // zero (and the labels) carries the same information, so the two never rely on colour alone.
  const many = theme.role.accent, few = theme.role.neutral, mid = theme.role.neutralLight;
  [-1.96, 0, 1.96].forEach(v => svg.append("line").attr("class", v ? "ref-tick" : "axis-line").attr("x1", x(v)).attr("x2", x(v)).attr("y1", m.t - 4).attr("y2", height - m.b)
    .attr("stroke-dasharray", v ? "4 3" : null));
  const dots = svg.append("g").selectAll("circle").data(seqs).join("circle")
    .attr("cx", s => x(s.z)).attr("cy", (s, i) => jit(i)).attr("r", seqs.length > 3000 ? 1.6 : 2.2)
    .attr("fill", s => s.z >= 1.96 ? many : s.z <= -1.96 ? few : mid).attr("fill-opacity", seqs.length > 2000 ? 0.35 : 0.55);
  tooltip.attach(dots, s => [`${s.server_label} — ${s.side} court`, [["Match", s.match_id], ["Serves (T / Wide)", `${s.n_T} / ${s.n_Wide}`],
    ["Switches", `${s.switches} (expected ${s.expected.toFixed(1)})`], ["z", s.z.toFixed(2)],
    ["Chance of |z| ≥ 1.96 if independent", `${pct(s.p_few_null, 1)} low · ${pct(s.p_many_null, 1)} high`]]]);
  dots.attr("tabindex", null);   // thousands of dots: keyboard focus would be unusable
  x.ticks(Math.min(2 * lim, 10)).forEach(v => svg.append("text").attr("class", "tick").attr("text-anchor", "middle").attr("x", x(v)).attr("y", height - m.b + 14).text(v));
  svg.append("text").attr("class", "axis-title").attr("text-anchor", "middle").attr("x", width / 2).attr("y", height - 4)
    .text("Runs-test z: ← switches too rarely · switches too often →");
  if (!rgroup?.sequences) return;
  svg.append("text").attr("class", "point-label").attr("x", x(0)).attr("y", 46 + dy).attr("text-anchor", "middle")
    .text(`${num(rgroup.sequences)} sequences · mean z ${rgroup.mean_z >= 0 ? "+" : "−"}${Math.abs(rgroup.mean_z).toFixed(2)}`);
  // Each tail: observed share (solid bar) against the share expected from shuffling each sequence (dashed box).
  const sw = d3.scaleLinear().domain([0, Math.max(0.1, rgroup.share_too_many_switches, rgroup.share_too_few_switches) * 1.1]).range([0, 90]);
  [["few", -1, few, rgroup.share_too_few_switches, rgroup.cal_expected_too_few, rgroup.cal_p_too_few, "too rarely"],
    ["many", 1, many, rgroup.share_too_many_switches, rgroup.cal_expected_too_many, rgroup.cal_p_too_many, "too often"]].forEach(([, dir, col, obs, exp, p, label]) => {
    const x0 = dir < 0 ? x(-1.96) - 8 : x(1.96) + 8;
    const bar = (v, yy) => dir < 0 ? [x0 - sw(v), yy] : [x0, yy];
    const [ox, oy] = bar(obs, 22 + dy), [ex, ey] = bar(exp, 32 + dy);
    svg.append("rect").attr("x", ox).attr("y", oy).attr("width", sw(obs)).attr("height", 8).attr("fill", col).attr("fill-opacity", 0.8);
    svg.append("rect").attr("x", ex).attr("y", ey).attr("width", sw(exp)).attr("height", 8).attr("fill", "none").attr("stroke", theme.color.ink).attr("stroke-dasharray", "3 2");
    // Labels pinned to the panel edges, so they never run outside the SVG.
    svg.append("text").attr("class", "point-label").attr("x", dir < 0 ? m.l : width - m.r).attr("y", 12 + dy)
      .attr("text-anchor", dir < 0 ? "start" : "end").style("fill", col)
      .text(`${label}: ${pct(obs, 1)} vs ${pct(exp, 1)} expected (p ${p < 0.001 ? "< 0.001" : `= ${p.toFixed(3)}`})`);
  });
}

/* ---------- text ---------- */

const fmtP = p => p == null ? "—" : p < 0.001 ? p.toExponential(0) : p.toFixed(3);
// "about" within ±1 percentage point of the 5% expected under minimax.
const relTo5 = s => Math.abs(s - 0.05) <= 0.01 ? "about" : s > 0.05 ? "more than" : "fewer than";

function takeawayText(runs, group, state) {
  if (!group?.units) return "Too few units for this selection.";
  const head = `${pct(group.share_p05, 1)} of ${num(group.units)} server × court units won at different rates with different directions ` +
    `(${relTo5(group.share_p05)} the 5% expected by chance); the typical T–Wide gap was ${(group.gap_mean * 100).toFixed(1)} pp against ` +
    `${(group.gap_mean_null * 100).toFixed(1)} pp with shuffled payoffs.`;
  // The runs test is computed on all first serves, so it does not describe the break-point subset.
  if (state.subset === "break_point") return `${head} (The runs test in (c) uses all first serves.)`;
  const rg = runs.groups.find(g => g.gender === state.gender);
  return `${head} In ${num(rg.sequences)} first-serve sequences, ${pct(rg.share_too_many_switches, 1)} switched direction too often ` +
    `(${pct(rg.cal_expected_too_many, 1)} expected) and ${pct(rg.share_too_few_switches, 1)} too rarely (${pct(rg.cal_expected_too_few, 1)} expected).`;
}

/** Data-driven men-vs-women sentence (fix.md 1.1 ①): KS p >= 0.05 reads as "consistent with equilibrium". */
export function splitTakeaway(gm, gw, runs, state) {
  if (!gm?.units || !gw?.units) return "Too few units for this selection.";
  const ok = g => g.ks_p >= 0.05;
  const ksTxt = p => p < 0.001 ? "KS p < 0.001" : `KS p = ${p.toFixed(2)}`;
  let head;
  if (ok(gm) !== ok(gw)) {
    const [a, b] = ok(gm) ? [["Men", gm], ["Women", gw]] : [["Women", gw], ["Men", gm]];
    head = `${a[0]}'s serves match equilibrium (${pct(a[1].share_p05, 1)} of ${num(a[1].units)} units at p < 0.05, ${ksTxt(a[1].ks_p)}); ` +
      `${b[0].toLowerCase()}'s deviate more (${pct(b[1].share_p05, 1)} of ${num(b[1].units)}, ${ksTxt(b[1].ks_p)}).`;
  } else {
    head = `Both men's and women's serves ${ok(gm) ? "match equilibrium" : "deviate from it"}: ` +
      `${pct(gm.share_p05, 1)} of men's and ${pct(gw.share_p05, 1)} of women's units at p < 0.05 (5% expected).`;
  }
  if (state.subset === "break_point") return `${head} (The runs test in (c) uses all first serves.)`;
  const rm = runs.groups.find(g => g.gender === "M"), rw = runs.groups.find(g => g.gender === "W");
  return `${head} Both switch direction too often: ${pct(rm.share_too_many_switches, 1)} of men's and ` +
    `${pct(rw.share_too_many_switches, 1)} of women's first-serve sequences (about ${pct((rm.cal_expected_too_many + rw.cal_expected_too_many) / 2, 0)} expected).`;
}

/** "this figure uses N first serves": the tested first serves of the current source, all points, both genders. */
function wwText(units, state) {
  const g = units.groups.find(x => x.subset === "all" && x.serve_no === 1 && x.gender === "all");
  if (!g?.serves) return "";
  return `${WW_TEXT}; this figure uses ${num(g.serves)} first serves (${state.source === "he" ? "Hawk-Eye" : "charted matches"}, ` +
    `${num(g.units)} server × court units).`;
}

function robustText(gm, gw, state) {
  const p = g => g?.robust?.units ? (g.robust.ks_p < 0.001 ? "< 0.001" : g.robust.ks_p.toFixed(3)) : "—";
  return `Robustness (randomised Fisher + KS, as in Gauriot, Page & Wooders): men p = ${p(gm)}, women p = ${p(gw)}` +
    ` (${state.serve === 1 ? "first" : "second"} serves, ${state.subset === "all" ? "all points" : "break points"}, T vs Wide only).`;
}

function noteText(units, runs, state, group) {
  const mm = units.meta, ck = mm.checks, eb = mm.eb;
  const src = state.source === "he"
    ? `Sample H: ${mm.description}, ${mm.period}, ${num(mm.matches)} matches; ${num(ck.first_with_direction)} first serves with a direction incl. faults ` +
      `(${num(ck.first_in_with_direction)} landed in, as in A6); court side agrees with the score parity on ${pct(ck.side_parity_agreement, 1)} of points.`
    : `Sample M: ${mm.description}, ${mm.period}, ${num(mm.matches)} matches, in charted matches; directions from the shot codes agree with MCP's ` +
      `ServeDirection table on ${pct(ck.servedirection_reconciliation["1"].cell_agreement, 1)} of first-serve cells.`;
  const kappa = Number(eb.kappa[String(state.serve)]);
  return `${src} Unit = ${mm.unit}; ${mm.thresholds[state.subset === "all" ? "units" : "break_point"]}` +
    `${group?.sides_merged ? " (courts merged: too few units per court)" : ""}. Payoff = ${mm.payoff}; faults ${mm.faults}. ` +
    `Test: ${mm.test}; permutation p values use randomised tie-breaking. Dashed outline in (b) = ${mm.calibration}. ` +
    `(a) Shrunk rates: prior = ${eb.prior}, strength κ = ${kappa >= 1000 ? "1,000 (capped: no spread beyond binomial noise)" : kappa.toFixed(0)} serves; ` +
    `size and opacity = serves. Gap = ${mm.gap}. (c) uses all first serves regardless of the Points filter: ${mm.thresholds.runs}; ` +
    `expected tail shares from ${runs.meta.runs_calibration}. ` +
    (units.meta.robustness ? `Robustness line: ${units.meta.robustness}` : "");
}

function legendHTML(theme) {
  const dot = (c, o, f = c) => `<svg width="14" height="12" aria-hidden="true"><circle cx="7" cy="6" r="4.5" fill="${f}" fill-opacity="${o}" stroke="${c}"/></svg>`;
  return [`<span>${dot(theme.role.server, 1, theme.color.surface)}server × court unit (hollow: p ≥ 0.05); size = serves</span>`,
    `<span>${dot(theme.role.server, 0.85)}filled: p &lt; 0.05, win rates differ by direction</span>`,
    `<span><svg width="22" height="12" aria-hidden="true"><path d="M1 6H21" stroke="${theme.color.ink}" stroke-width="1.5"/></svg>(a) diagonal · (b) uniform expectation</span>`,
    `<span><svg width="22" height="12" aria-hidden="true"><path d="M1 6H21" stroke="${theme.color.ink}" stroke-width="1.2" stroke-dasharray="3 2"/></svg>(b) payoffs shuffled · (c) expected share</span>`,
    `<span>${dot(theme.role.accent, 0.7)}(c) too often · ${dot(theme.role.neutral, 0.7)}too rarely</span>`].join("");
}

function append(parent, tag, className) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  parent.append(el);
  return el;
}
