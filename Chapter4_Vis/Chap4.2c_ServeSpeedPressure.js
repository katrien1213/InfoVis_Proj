// Figure 4.2 (formerly 4.2c) — servers don't slow down on break points; it only looks that way (Simpson's paradox).
// (a) Each player's median serve speed, regular → break point, coloured by speed third (slow light → fast dark), the
//     three tier means on top, the pooled medians, and the per-player differences with the paired mean and CI.
// (b) Who serves on break points: each speed third's share of break-point vs regular serves (why the pooled median falls).
// (c) First serves in: Hawk-Eye vs MCP (4.1), the two sources separated. (d) Speed distributions, filled.
// Aces and unreturned serves moved to 4.3 (controlling for the opponent); their data stays in he_bp_serve_outcomes.json.
// Colours: orange-red = break point (palette.js pressure), grey = regular (book convention). JSON only.

import { pct, num } from "../Shared_Vis/format.js";
import { renumberText } from "../Shared_Vis/figures.js";

// Produced by src/ch4_serve_speed.py; fields in he_serve_speed_pressure.md.
const DATA = "Data/processed/ch4/he_serve_speed_pressure.json";

export const meta = {
  id: "Chap4.2c",
  title: "Serve speed on break points",
  takeaway: "Servers don't slow down on break points; slower servers simply face more of them.",
  data: [DATA]
};

const SERVES = [[1, "1st serve"], [2, "2nd serve"]];
const GENDERS = [["all", "All"], ["M", "Men"], ["W", "Women"]];
const SETS = [["all", "All serves (incl. faults)"], ["in", "Landed in only"]];
const states = new WeakMap();
const kmh = v => v == null ? "—" : `${v >= 0 ? "+" : "−"}${Math.abs(v).toFixed(1)} km/h`;
const pp = v => v == null ? "—" : `${v >= 0 ? "+" : "−"}${Math.abs(v * 100).toFixed(1)} pp`;
const has0 = ci => ci?.[0] == null || (ci[0] <= 0 && ci[1] >= 0);
const TIERS = [["slow", "Slowest third"], ["mid", "Middle third"], ["fast", "Fastest third"]];
// Speed thirds are ordered, so a single-hue ramp (light = slow, dark = fast); not a role colour.
const tierColour = (d3, theme) => {
  const ramp = d3.interpolateRgb(theme.palette.sequential.low, theme.palette.sequential.high);
  return { slow: ramp(0.4), mid: ramp(0.68), fast: ramp(1) };
};

export async function render(container, ctx) {
  const { d3, theme, tooltip, loadJSON, options = {} } = ctx;
  const compact = Boolean(options.compact);
  const data = await loadJSON(DATA);
  const state = states.get(container) ?? { serve: 1, gender: "all", set: "all" };
  states.set(container, state);
  if (compact) Object.assign(state, { serve: 1, gender: "all", set: "all" });

  container.replaceChildren();
  const sync = compact ? null : buildControls(container, state, () => draw());
  const takeaway = compact ? null : append(container, "p", "chart-takeaway");
  const legend = compact ? null : append(container, "div", "figure-legend");
  if (legend) legend.innerHTML = legendHTML(theme);
  const plotA = append(container, "div", "chart-plot");
  const simpson = compact ? null : append(container, "p", "toggle-hint");
  const plotT = compact ? null : append(container, "div", "chart-plot");
  const plotB = compact ? null : append(container, "div", "chart-plot");
  const plotC = compact ? null : append(container, "div", "chart-plot");
  // fix.md 4.2 ①: aces and unreturned serves are shown once, controlling for the opponent, in 4.3.
  const link = compact ? null : append(container, "p", "toggle-hint");
  if (link) link.innerHTML = `Aces and unreturned serves, controlling for the opponent: see <a href="#fig-4.3">4.3</a>.`;
  const note = compact ? null : append(container, "p", "data-note");
  draw();

  function draw() {
    const pr = data.paired.find(p => p.serve_no === state.serve && p.set === state.set && p.gender === state.gender);
    const players = data.players.filter(p => p.serve_no === state.serve && p.set === state.set && (state.gender === "all" || p.gender === state.gender));
    const tiers = data.tiers.filter(t => t.serve_no === state.serve && t.set === state.set && t.gender === state.gender);
    plotA.replaceChildren();
    drawPaired({ d3, theme, tooltip, plot: plotA, pr, players, tiers, state, compact });
    if (compact) return;
    sync();
    simpson.textContent = simpsonText(pr, tiers);
    plotT.replaceChildren();
    drawTierShares({ d3, theme, tooltip, plot: plotT, tiers });
    plotB.replaceChildren();
    drawFirstIn({ d3, theme, tooltip, plot: plotB, fi: data.first_in.find(f => f.gender === state.gender), state });
    plotC.replaceChildren();
    drawGrid({ d3, theme, tooltip, plot: plotC, grid: data.grid, state });
    takeaway.textContent = takeawayText(data, state);
    note.textContent = noteText(data, state);
  }
}

/* ---------- controls ---------- */

function buildControls(container, state, onChange) {
  const wrap = append(container, "div", "chart-controls");
  const syncs = [["Serve", "serve", SERVES], ["Gender", "gender", GENDERS], ["Serves", "set", SETS]].map(([label, key, choices]) => {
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
    return () => buttons.forEach(([value, b]) => b.setAttribute("aria-pressed", String(state[key] === value)));
  });
  return () => syncs.forEach(s => s());
}

/* ---------- (a) paired ---------- */

function drawPaired({ d3, theme, tooltip, plot, pr, players, tiers, state, compact }) {
  const tc = tierColour(d3, theme);
  const width = Math.max(theme.size.minWidth, plot.clientWidth || 720);
  const height = compact ? 160 : 300;
  const svg = d3.select(plot).append("svg").attr("viewBox", `0 0 ${width} ${height}`).attr("role", "img")
    .attr("aria-label", "Each player's median serve speed on regular points and on break points");
  const bpC = theme.role.pressure, regC = theme.color.ink3, ink = theme.color.ink;
  const leftW = compact ? width : Math.min(300, width * 0.42);
  const m = { t: compact ? 8 : 34, b: compact ? 20 : 40 };

  // Left: slope from regular to break point, one faint line per player.
  const vals = players.flatMap(p => [p.median_reg, p.median_bp]).concat([pr?.pooled_median_reg, pr?.pooled_median_bp]).filter(v => v != null);
  const y = d3.scaleLinear().domain(d3.extent(vals)).nice().range([height - m.b, m.t]);
  const x = d3.scalePoint().domain(["reg", "bp"]).range([54, leftW - 70]);
  if (!compact) svg.append("text").attr("class", "panel-title").attr("x", 0).attr("y", 12).text(`(a) Median ${state.serve === 1 ? "first" : "second"}-serve speed, ${num(players.length)} players`);
  y.ticks(5).forEach(v => {
    svg.append("line").attr("class", "grid-line").attr("x1", 44).attr("x2", leftW - 60).attr("y1", y(v)).attr("y2", y(v));
    svg.append("text").attr("class", "tick").attr("x", 40).attr("y", y(v)).attr("dy", "0.32em").attr("text-anchor", "end").text(v);
  });
  const lines = svg.append("g").selectAll("line").data(players).join("line")
    .attr("x1", x("reg")).attr("x2", x("bp")).attr("y1", p => y(p.median_reg)).attr("y2", p => y(p.median_bp))
    .attr("stroke", p => tc[p.tier] ?? theme.color.ink3).attr("stroke-opacity", players.length > 200 ? 0.16 : 0.3).attr("stroke-width", 0.8);
  tooltip.attach(lines, p => [p.label, [["Regular", `${p.median_reg.toFixed(1)} km/h (n ${num(p.n_reg)})`], ["Break point", `${p.median_bp.toFixed(1)} km/h (n ${num(p.n_bp)})`],
    ["Difference", kmh(p.diff)], ["Speed third (within gender)", TIERS.find(t => t[0] === p.tier)?.[1] ?? "—"]]]);
  lines.attr("tabindex", null);
  // Tier means (mean of player medians): each third rises or stays flat, while the pooled line below falls.
  tiers.filter(t => t.mean_median_reg != null).forEach(t => {
    // A surface-coloured halo keeps each tier line readable over the player lines.
    svg.append("line").attr("x1", x("reg")).attr("x2", x("bp")).attr("y1", y(t.mean_median_reg)).attr("y2", y(t.mean_median_bp))
      .attr("stroke", theme.color.surface).attr("stroke-width", 7);
    const ln = svg.append("line").attr("x1", x("reg")).attr("x2", x("bp")).attr("y1", y(t.mean_median_reg)).attr("y2", y(t.mean_median_bp))
      .attr("stroke", tc[t.tier]).attr("stroke-width", 4);
    svg.append("text").attr("class", "ref-label").attr("x", x("reg") - 8).attr("y", y(t.mean_median_reg)).attr("dy", "0.32em")
      .attr("text-anchor", "end").style("fill", tc[t.tier]).text(t.tier);
    tooltip.attach(ln, () => [`${TIERS.find(k => k[0] === t.tier)[1]} (${num(t.n_players)} players)`, [
      ["Mean of player medians", `${t.mean_median_reg.toFixed(1)} → ${t.mean_median_bp.toFixed(1)} km/h`],
      ["Per-player difference", `${kmh(t.mean_diff)} [${kmh(t.ci[0])}, ${kmh(t.ci[1])}]`]]]);
  });
  // Pooled medians: they can fall even when players do not slow down (who faces break points changes).
  if (pr?.pooled_median_reg != null) {
    svg.append("line").attr("x1", x("reg")).attr("x2", x("bp")).attr("y1", y(pr.pooled_median_reg)).attr("y2", y(pr.pooled_median_bp))
      .attr("stroke", ink).attr("stroke-width", 2.5).attr("stroke-dasharray", "5 3");
    [["reg", pr.pooled_median_reg, regC], ["bp", pr.pooled_median_bp, bpC]].forEach(([k, v, c]) => {
      svg.append("circle").attr("cx", x(k)).attr("cy", y(v)).attr("r", 5.5).attr("fill", c).attr("stroke", theme.color.surface).attr("stroke-width", 1.5);
      if (!compact) svg.append("text").attr("class", "point-label").attr("x", x(k) + (k === "reg" ? -9 : 9)).attr("y", y(v) + 4)
        .attr("text-anchor", k === "reg" ? "end" : "start").text(`${v.toFixed(0)}`);
    });
    if (!compact) svg.append("text").attr("class", "ref-label").attr("x", x("bp") + 9).attr("y", y(pr.pooled_median_bp) + 16).text("pooled median");
  }
  if (!compact) [["reg", "Regular"], ["bp", "Break point"]].forEach(([k, t]) =>
    svg.append("text").attr("class", "tick").attr("x", x(k)).attr("y", height - 22).attr("text-anchor", "middle").style("fill", k === "bp" ? bpC : ink).text(t));
  if (compact || !pr) return;
  svg.append("text").attr("class", "axis-title").attr("transform", `translate(11,${(m.t + height - m.b) / 2}) rotate(-90)`).attr("text-anchor", "middle").text("km/h");

  // Right: per-player differences with the paired mean and its CI.
  const x0 = leftW + 20, x1 = width - 10;
  const lim = Math.max(6, Math.ceil(d3.max(players, p => Math.abs(p.diff)) ?? 6));
  const xs = d3.scaleLinear().domain([-lim, lim]).range([x0, x1]);
  const midY = (m.t + height - m.b) / 2, band = height - m.t - m.b - 40;
  svg.append("text").attr("class", "panel-title").attr("x", x0).attr("y", 12).text("Break point − regular, per player");
  xs.ticks(6).forEach(v => {
    svg.append("line").attr("class", v ? "grid-line" : "axis-line").attr("x1", xs(v)).attr("x2", xs(v)).attr("y1", midY - band / 2).attr("y2", midY + band / 2 + 18);
    svg.append("text").attr("class", "tick").attr("x", xs(v)).attr("y", midY + band / 2 + 32).attr("text-anchor", "middle").text(v);
  });
  svg.append("text").attr("class", "axis-title").attr("x", (x0 + x1) / 2).attr("y", height - 2).attr("text-anchor", "middle").text("km/h (← slower on break points · faster →)");
  const jit = i => midY - band / 2 + ((i * 7919) % 997) / 997 * band;
  const dots = svg.append("g").selectAll("circle").data(players).join("circle")
    .attr("cx", p => xs(Math.max(-lim, Math.min(lim, p.diff)))).attr("cy", (p, i) => jit(i)).attr("r", 2.2)
    .attr("fill", bpC).attr("fill-opacity", 0.35);
  tooltip.attach(dots, p => [p.label, [["Difference", kmh(p.diff)], ["Regular → BP", `${p.median_reg.toFixed(1)} → ${p.median_bp.toFixed(1)} km/h`], ["Break-point serves", num(p.n_bp)]]]);
  dots.attr("tabindex", null);
  if (pr.mean_diff != null) {
    const yM = midY + band / 2 + 12;
    if (pr.ci[0] != null) svg.append("line").attr("x1", xs(pr.ci[0])).attr("x2", xs(pr.ci[1])).attr("y1", yM).attr("y2", yM).attr("stroke", ink).attr("stroke-width", 2.5);
    const mk = svg.append("circle").attr("cx", xs(pr.mean_diff)).attr("cy", yM).attr("r", 5).attr("fill", ink);
    tooltip.attach(mk, () => ["Paired mean (players)", [["Mean difference", `${kmh(pr.mean_diff)} [${kmh(pr.ci[0])}, ${kmh(pr.ci[1])}]`],
      ["Median difference", kmh(pr.median_diff)], ["Players slower on break points", pct(pr.share_slower, 0)], ["Players", num(pr.n_players)]]]);
    svg.append("text").attr("class", "point-label").attr("x", xs(pr.mean_diff) + 8).attr("y", yM - 6).attr("font-weight", 600)
      .text(`mean ${kmh(pr.mean_diff)} [${kmh(pr.ci[0])}, ${kmh(pr.ci[1])}]`);
  }
}

/* ---------- (b) who serves on break points ---------- */

function drawTierShares({ d3, theme, tooltip, plot, tiers }) {
  const width = Math.max(theme.size.minWidth, plot.clientWidth || 720);
  const rowH = 30, top = 34, labelW = 130, height = top + TIERS.length * rowH + 44;
  const svg = d3.select(plot).append("svg").attr("viewBox", `0 0 ${width} ${height}`).attr("role", "img")
    .attr("aria-label", "Each speed third's share of regular serves and of break-point serves");
  svg.append("text").attr("class", "panel-title").attr("x", 0).attr("y", 12).text("(b) Who serves on break points: each speed third's share of serves");
  const x = d3.scaleLinear().domain([0, 0.5]).range([labelW, width - 60]);
  [0, 0.1, 0.2, 0.3, 0.4, 0.5].forEach(v => {
    svg.append("line").attr("class", "grid-line").attr("x1", x(v)).attr("x2", x(v)).attr("y1", top - 4).attr("y2", top + TIERS.length * rowH);
    svg.append("text").attr("class", "tick").attr("x", x(v)).attr("y", top + TIERS.length * rowH + 14).attr("text-anchor", "middle").text(pct(v));
  });
  const tc = tierColour(d3, theme);
  TIERS.forEach(([k, label], i) => {
    const t = tiers.find(tt => tt.tier === k);
    const y0 = top + i * rowH;
    svg.append("rect").attr("x", 0).attr("y", y0 + 7).attr("width", 10).attr("height", 10).attr("fill", tc[k]);
    svg.append("text").attr("class", "tick").attr("x", 16).attr("y", y0 + 12).attr("dy", "0.32em").style("fill", theme.color.ink).text(label);
    if (!t?.share_of_bp_serves) return;
    [["share_of_regular_serves", theme.color.ink3, 4, "regular"], ["share_of_bp_serves", theme.role.pressure, 14, "break point"]].forEach(([f, c, dy, name]) => {
      const bar = svg.append("rect").attr("x", x(0)).attr("y", y0 + dy).attr("height", 9).attr("width", x(t[f]) - x(0)).attr("fill", c);
      svg.append("text").attr("class", "ref-label").attr("x", x(t[f]) + 4).attr("y", y0 + dy + 5).attr("dy", "0.32em").text(pct(t[f], 0));
      tooltip.attach(bar, () => [`${label}, ${name} serves`, [["Share of the facet's serves", pct(t[f], 1)], ["Players", num(t.n_players)],
        ["Player medians (regular)", t.speed_range ? `${t.speed_range[0].toFixed(0)}–${t.speed_range[1].toFixed(0)} km/h` : "—"]]]);
    });
  });
  svg.append("text").attr("class", "axis-title").attr("x", (labelW + width - 60) / 2).attr("y", height - 16).attr("text-anchor", "middle")
    .text("Share of serves (grey = regular points, orange-red = break points)");
}

// fix.md 4.2: the Simpson's-paradox note, numbers from the JSON.
function simpsonText(pr, tiers) {
  if (!pr || pr.pooled_median_reg == null || !tiers.length) return "";
  const slow = tiers.find(t => t.tier === "slow"), fast = tiers.find(t => t.tier === "fast");
  const ok = tiers.filter(t => t.mean_diff != null);
  const up = ok.filter(t => t.mean_diff >= 0 || has0(t.ci)).length;
  return `Simpson's paradox: pooled over everyone the median moves ${pr.pooled_median_reg.toFixed(0)} → ${pr.pooled_median_bp.toFixed(0)} km/h, ` +
    `yet each server, compared with themselves, is ${kmh(pr.mean_diff)}, and ${up} of ${ok.length} speed thirds are no slower. ` +
    (slow && fast ? `The slowest third makes ${pct(slow.share_of_regular_serves, 0)} of regular serves but ${pct(slow.share_of_bp_serves, 0)} of break-point serves ` +
      `(fastest third: ${pct(fast.share_of_regular_serves, 0)} → ${pct(fast.share_of_bp_serves, 0)}): slower servers simply face more break points.` : "");
}

/* ---------- (c) first serves in ---------- */

function drawFirstIn({ d3, theme, tooltip, plot, fi }) {
  const width = Math.max(theme.size.minWidth, plot.clientWidth || 720);
  const rows = [
    { label: "within player", diff: fi.he_paired_diff, ci: fi.he_ci, n: `${num(fi.n_players)} players` },
    ...[["paired", "within player-match"], ["score", "score control"], ["pooled", "pooled"]]
      .filter(([k]) => fi.mcp[k]).map(([k, label]) => ({ label, diff: fi.mcp[k].diff, ci: fi.mcp[k].ci, n: "4.1" }))
  ];
  // The two sources sit in separate groups with their own headers (fix.md 4.2: data-source separation).
  const rowH = 24, top = 30, groupGap = 22, height = top + rows.length * rowH + groupGap * 2 + 26;
  const svg = d3.select(plot).append("svg").attr("viewBox", `0 0 ${width} ${height}`).attr("role", "img")
    .attr("aria-label", "Change in first-serve-in rate on break points, Hawk-Eye vs MCP");
  svg.append("text").attr("class", "panel-title").attr("x", 0).attr("y", 12).text("(c) First serves in: break point − regular");
  const rowY = i => top + groupGap + i * rowH + (i > 0 ? groupGap : 0) + rowH / 2;
  [["Hawk-Eye (H): Australian Open and Roland Garros 2019–21", 0], ["MCP (M): charted Slams and Tour Finals 2024–25, from 4.1", 1]].forEach(([t, i]) => {
    const yy = i === 0 ? top + 12 : rowY(1) - rowH / 2 - 8;
    if (i === 1) svg.append("line").attr("x1", 0).attr("x2", width).attr("y1", yy - 12).attr("y2", yy - 12).attr("stroke", theme.color.rule);
    svg.append("text").attr("class", "tick").attr("x", 0).attr("y", yy).style("font-weight", 600).style("fill", theme.color.ink2).text(t);
  });
  const ext = Math.max(0.03, d3.max(rows.flatMap(r => [r.diff, ...r.ci]).filter(v => v != null), Math.abs) * 1.15);
  const x = d3.scaleLinear().domain([-ext, ext]).range([230, width - 70]);
  const yEnd = rowY(rows.length - 1) + rowH / 2;
  svg.append("line").attr("class", "axis-line").attr("x1", x(0)).attr("x2", x(0)).attr("y1", top + groupGap - 4).attr("y2", yEnd);
  x.ticks(5).forEach(v => svg.append("text").attr("class", "tick").attr("x", x(v)).attr("y", yEnd + 14).attr("text-anchor", "middle").text(pp(v).replace(".0", "")));
  rows.forEach((r, i) => {
    const y = rowY(i);
    const col = i === 0 ? theme.color.ink : theme.color.ink3;
    svg.append("text").attr("class", "tick").attr("x", 0).attr("y", y + 4).style("fill", theme.color.ink).text(r.label);
    if (r.diff == null) return;
    if (r.ci?.[0] != null) svg.append("line").attr("x1", x(r.ci[0])).attr("x2", x(r.ci[1])).attr("y1", y).attr("y2", y).attr("stroke", col).attr("stroke-width", 1.6);
    const c = svg.append("circle").attr("cx", x(r.diff)).attr("cy", y).attr("r", 4.5).attr("fill", has0(r.ci) ? theme.color.surface : col).attr("stroke", col).attr("stroke-width", 1.6);
    tooltip.attach(c, () => [r.label, [["Difference", `${pp(r.diff)} [${pp(r.ci[0])}, ${pp(r.ci[1])}]`], ["Based on", r.n]]]);
    svg.append("text").attr("class", "point-label").attr("x", width - 4).attr("y", y + 4).attr("text-anchor", "end").text(pp(r.diff));
  });
}

/* ---------- (c) distributions ---------- */

function drawGrid({ d3, theme, tooltip, plot, grid, state }) {
  const width = Math.max(theme.size.minWidth, plot.clientWidth || 720);
  const genders = state.gender === "all" ? ["M", "W"] : [state.gender];
  const cols = width < 560 ? 1 : 2, gap = 24, ph = 120;
  const pw = (width - gap * (cols - 1)) / cols;
  const panels = genders.flatMap(g => [1, 2].map(s => ({ g, s })));
  const rows = Math.ceil(panels.length / cols);
  const height = 22 + rows * (ph + 44);
  const svg = d3.select(plot).append("svg").attr("viewBox", `0 0 ${width} ${height}`).attr("role", "img")
    .attr("aria-label", "Serve speed distributions on regular points and break points");
  svg.append("text").attr("class", "panel-title").attr("x", 0).attr("y", 12).text(`(d) Speed distribution, share of serves per ${grid.bin_kph} km/h`);
  const edges = grid.edges;
  panels.forEach((p, i) => {
    const ox = (i % cols) * (pw + gap), oy = 22 + Math.floor(i / cols) * (ph + 44);
    const g = svg.append("g").attr("transform", `translate(${ox},${oy})`);
    const cell = ctx => grid.cells.find(c => c.gender === p.g && c.serve_no === p.s && c.set === state.set && c.context === ctx);
    const reg = cell("regular"), bp = cell("break_point");
    const used = edges.slice(0, -1).map((e, k) => k).filter(k => reg.shares[k] > 0.0005 || bp.shares[k] > 0.0005);
    const lo = edges[Math.max(0, d3.min(used) - 1)], hi = edges[Math.min(edges.length - 1, d3.max(used) + 2)];
    const x = d3.scaleLinear().domain([lo, hi]).range([30, pw - 6]);
    const y = d3.scaleLinear().domain([0, d3.max([...reg.shares, ...bp.shares]) * 1.1]).range([ph, 14]);
    g.append("text").attr("class", "tick").attr("x", 30).attr("y", 10).style("fill", theme.color.ink)
      .text(`${p.g === "M" ? "Men" : "Women"}, ${p.s === 1 ? "1st" : "2nd"} serve (n ${num(reg.n)} / ${num(bp.n)})`);
    y.ticks(3).forEach(v => g.append("text").attr("class", "tick").attr("x", 26).attr("y", y(v)).attr("dy", "0.32em").attr("text-anchor", "end").text(pct(v, 0)));
    x.ticks(5).forEach(v => g.append("text").attr("class", "tick").attr("x", x(v)).attr("y", ph + 14).attr("text-anchor", "middle").text(v));
    g.append("line").attr("class", "axis-line").attr("x1", 30).attr("x2", pw - 6).attr("y1", ph).attr("y2", ph);
    const pts = shares => edges.slice(0, -1).flatMap((e, k) => [[x(e), y(shares[k])], [x(edges[k + 1]), y(shares[k])]]).filter(([xx]) => xx >= 30 && xx <= pw - 6);
    // Filled at low opacity so the two distributions read as areas and their overlap stays visible.
    [[reg.shares, theme.color.ink3, 0.22], [bp.shares, theme.role.pressure, 0.18]].forEach(([sh, c, op]) => {
      g.append("path").attr("d", d3.area().x(p => p[0]).y0(ph).y1(p => p[1])(pts(sh))).attr("fill", c).attr("fill-opacity", op);
      g.append("path").attr("d", d3.line()(pts(sh))).attr("fill", "none").attr("stroke", c).attr("stroke-width", 1.6);
    });
    const hit = g.append("g").selectAll("rect").data(used).join("rect").attr("x", k => x(edges[k])).attr("width", k => Math.max(1, x(edges[k + 1]) - x(edges[k])))
      .attr("y", 14).attr("height", ph - 14).attr("fill", "transparent");
    tooltip.attach(hit, k => [`${edges[k]}–${edges[k + 1]} km/h`, [["Regular", `${pct(reg.shares[k], 1)} (${num(reg.counts[k])})`], ["Break point", `${pct(bp.shares[k], 1)} (${num(bp.counts[k])})`]]]);
    hit.attr("tabindex", null);
    g.append("text").attr("class", "tick").attr("x", (30 + pw) / 2).attr("y", ph + 28).attr("text-anchor", "middle").text("km/h");
  });
}

/* ---------- text ---------- */

function takeawayTextRaw(data, state) {
  const pr = data.paired.find(p => p.serve_no === state.serve && p.set === state.set && p.gender === state.gender);
  const fi = data.first_in.find(f => f.gender === state.gender);
  if (!pr?.n_players) return "Too few players for this selection.";
  const who = { all: "Servers", M: "Men", W: "Women" }[state.gender];
  const sv = state.serve === 1 ? "first" : "second";
  const verdict = has0(pr.ci) ? "no detectable change in" : pr.mean_diff < 0 ? "slower" : "faster";
  const speed = has0(pr.ci) ? `${who} showed ${verdict} ${sv}-serve speed on break points (${kmh(pr.mean_diff)} [${kmh(pr.ci[0])}, ${kmh(pr.ci[1])}] per player)`
    : `${who} served their ${sv} serve ${Math.abs(pr.mean_diff).toFixed(1)} km/h ${verdict} on break points than on their other points ` +
      `(${kmh(pr.mean_diff)} [${kmh(pr.ci[0])}, ${kmh(pr.ci[1])}] per player, ${num(pr.n_players)} players)`;
  const pooled = pr.pooled_median_reg != null && Math.sign(pr.pooled_median_bp - pr.pooled_median_reg) !== Math.sign(pr.mean_diff) && pr.pooled_median_bp !== pr.pooled_median_reg
    ? `; pooled over everyone the median moves from ${pr.pooled_median_reg.toFixed(0)} to ${pr.pooled_median_bp.toFixed(0)} km/h, because slower servers, and women, face break points more often` : "";
  const fin = fi ? ` First serves in: ${has0(fi.he_ci) ? "no detectable change" : pp(fi.he_paired_diff)} in Hawk-Eye (${pp(fi.he_paired_diff)}), ` +
    `against ${fi.mcp.paired ? pp(fi.mcp.paired.diff) : "—"} within player-match in charted 2024–25 matches.` : "";
  return `${speed}${pooled}.${fin} The serve doesn't change. Something else does (4.3).`;
}

function noteTextRaw(data, state) {
  const m = data.meta, ck = m.checks, co = ck.composition;
  return `Sample H: ${m.description}, ${m.period}, ${num(m.matches)} matches. Speed: ${m.speed_field}; "0 KPH" and blanks = not measured ` +
    `(${pct(ck.missing_speed_first_fault, 0)} of faulted first serves vs ${pct(ck.missing_speed_first_in, 1)} of first serves in, hence the "Landed in only" option); ` +
    `${Object.values(ck.outliers_dropped).reduce((a, b) => a + b, 0)} serves ${ck.outlier_rule} dropped. Regular = ${m.regular}. Players: ${m.player_threshold}. ` +
    `CI: ${m.ci_method}. Of A6's ${num(ck.bp_first_in_with_direction_4_1a)} break-point first serves, ${num(ck.bp_first_in_with_direction_and_speed)} have a speed. ` +
    `Pooled vs per-player: within each gender slower servers spend more of their serves on break points (Spearman ρ = ${co.spearman_median_speed_vs_bp_share.M} men, ` +
    `${co.spearman_median_speed_vs_bp_share.W} women), and women face more break points (${pct(co.bp_share_of_first_serves.W, 1)} vs ${pct(co.bp_share_of_first_serves.M, 1)} of first serves). ` +
    `(b) speed thirds: ${m.tiers}. (c) MCP values from 4.1 (2024–25 Slams and Tour Finals, in charted matches): a different sample and period. ` +
    `(d) shows the selected gender and serve set.`;
}

function legendHTML(theme) {
  const dot = c => `<svg width="14" height="12" aria-hidden="true"><circle cx="7" cy="6" r="4.5" fill="${c}"/></svg>`;
  return [`<span>${dot(theme.color.ink3)}regular points</span>`, `<span>${dot(theme.role.pressure)}break points</span>`,
    `<span><svg width="22" height="12" aria-hidden="true"><path d="M1 6H21" stroke="${theme.color.ink}" stroke-width="2.5" stroke-dasharray="5 3"/></svg>pooled median</span>`,
    `<span><svg width="22" height="12" aria-hidden="true"><path d="M1 6H21" stroke="${theme.color.ink}" stroke-width="2.5"/></svg>paired mean, 95% CI</span>`,
    `<span>(a) line colour: speed third within gender (light = slowest, dark = fastest); thick = third's mean</span>`,
    `<span>(c) filled = CI excludes 0</span>`].join("");
}

function append(parent, tag, className) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  parent.append(el);
  return el;
}

// JSON meta text predates the restructure: show the new figure numbers.
const noteText = (...args) => renumberText(noteTextRaw(...args));

// JSON meta text predates the restructure: show the new figure numbers.
const takeawayText = (...args) => renumberText(takeawayTextRaw(...args));
