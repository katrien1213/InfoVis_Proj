// Figure 4.1 (formerly 4.2b) — most of the break-point gap is who is serving. One row per component of the server's game.
// (a) Dumbbell: the comparison points (grey) → break points (orange), each with its 95% CI, for the chosen
// comparison level (default: score control). (b) The BP − comparison difference at the three valid levels,
// in one neutral colour with a marker shape per level, on a row-specific axis. Each row has its own scale
// because the units differ (%, shots, ratio). The same-games comparison is biased by construction: it stays
// in the JSON and the documentation, not in the chart. The "1st serves in" row notes the Hawk-Eye check from 4.2
// (he_serve_speed_pressure.json). JSON only.

import { num } from "../Shared_Vis/format.js";
import { renumberText } from "../Shared_Vis/figures.js";

// Produced by src/ch4_bp_decomp.py; fields in mcp_bp_decomp.md.
const DATA = "Data/processed/ch4/mcp_bp_decomp.json";
// Produced by src/ch4_serve_speed.py (Figure 4.2): the Hawk-Eye first-serve-in check for the "1st serves in" row.
const HE = "Data/processed/ch4/he_serve_speed_pressure.json";

export const meta = {
  id: "Chap4.2b",
  title: "Most of the break-point gap is who is serving",
  takeaway: "Naively servers win 3.5 pp fewer break points; the same server in the same match wins 1.0 pp fewer.",
  data: [DATA, HE]
};

const LEVELS = [
  ["score", "Score control", "30-40 and 40-AD vs 30-30 and deuce", "square"],
  ["paired", "Within player-match", "the same player in the same match (≥ 5 break-point serves)", "diamond"],
  ["pooled", "Pooled", "all break points vs all other service points", "circle"]
];
const GENDERS = [["all", "All"], ["M", "Men"], ["W", "Women"]];
const TIERS = [["all", "All"], ["Top 10", "Top 10"], ["11–50", "11–50"], ["51–100", "51–100"], [">100", ">100"]];
const MIN_N = 30;   // paired player-matches (paired level) or break-point points (other levels)
const states = new WeakMap();

// Value and difference formats per unit; shares are stored 0–1.
const FMT = {
  share: { v: v => `${(v * 100).toFixed(1)}%`, d: v => `${v >= 0 ? "+" : "−"}${Math.abs(v * 100).toFixed(1)} pp` },
  shots: { v: v => v.toFixed(2), d: v => `${v >= 0 ? "+" : "−"}${Math.abs(v).toFixed(2)}` },
  ratio: { v: v => v.toFixed(2), d: v => `${v >= 0 ? "+" : "−"}${Math.abs(v).toFixed(2)}` }
};
const ppSigned = v => `${v >= 0 ? "+" : "−"}${Math.abs(v * 100).toFixed(1)} pp`;
const cellOf = (data, metric, level, gender, tier) =>
  data.cells.find(c => c.metric === metric && c.level === level && c.gender === gender && c.tier === tier);
const small = c => c && (c.level === "paired" ? (c.n_units ?? 0) < MIN_N : (c.n_bp ?? 0) < MIN_N);

/** Title sentence for the selected subset (fix.md 4.1 ②): naive gap first, then the same-player, same-match gap,
 *  then the bridge to 4.3. Built only from that subset's cells, so it follows the Gender and Server rank filters.
 *  Exported for testing. */
export function takeawayFor(data, gender, tier) {
  const pa = cellOf(data, "won", "paired", gender, tier), po = cellOf(data, "won", "pooled", gender, tier);
  if (!po || po.diff == null) return "Too few break points in this subset.";
  const gap = c => `${Math.abs(c.diff * 100).toFixed(1)} pp ${c.diff < 0 ? "fewer" : "more"}`;
  const naive = `Naively, servers win ${gap(po)} break points than other service points`;
  if (!pa || pa.diff == null || (pa.n_units ?? 0) < MIN_N) {
    return `${naive}; too few player-matches here to compare each server with themselves in the same match.`;
  }
  return `${naive}; the same server in the same match wins ${gap(pa)} [${ppSigned(pa.diff_ci[0])}, ${ppSigned(pa.diff_ci[1])}]. ` +
    "What remains comes from the other side of the net (4.3).";
}

export async function render(container, ctx) {
  const { d3, theme, tooltip, loadJSON, options = {} } = ctx;
  const compact = Boolean(options.compact);
  const [data, he] = await Promise.all([loadJSON(DATA), loadJSON(HE)]);
  const state = states.get(container) ?? { level: "score", gender: "all", tier: "all" };
  states.set(container, state);
  if (compact) Object.assign(state, { level: "score", gender: "all", tier: "all" });

  container.replaceChildren();
  const sync = compact ? null : buildControls(container, state, () => draw());
  const takeaway = compact ? null : append(container, "p", "chart-takeaway");
  const legend = compact ? null : append(container, "div", "figure-legend");
  const plot = append(container, "div", "chart-plot");
  const note = compact ? null : append(container, "p", "data-note");
  draw();

  function draw() {
    plot.replaceChildren();
    drawRows({ d3, theme, tooltip, plot, data, he, state, compact });
    if (compact) return;
    sync();
    takeaway.textContent = takeawayFor(data, state.gender, state.tier);
    legend.innerHTML = legendHTML(d3, theme, state);
    note.textContent = noteText(data, state);
  }
}

/* ---------- controls ---------- */

function buildControls(container, state, onChange) {
  const wrap = append(container, "div", "chart-controls");
  const rows = [["Compare", "level", LEVELS], ["Gender", "gender", GENDERS], ["Server rank", "tier", TIERS]];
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
    if (key === "tier") append(row, "span", "toggle-hint").textContent = "Rank tiers are exploratory; most paired differences within a tier are not significant.";
    return () => buttons.forEach(([value, b]) => b.setAttribute("aria-pressed", String(state[key] === value)));
  });
  return () => syncs.forEach(s => s());
}

/* ---------- rows ---------- */

function drawRows({ d3, theme, tooltip, plot, data, he, state, compact }) {
  const width = Math.max(theme.size.minWidth, plot.clientWidth || 720);
  const metrics = data.facets.metric.map(k => ({ key: k, ...data.meta.metrics[k] }));
  const cellsOf = (k, lv) => cellOf(data, k, lv, state.gender, state.tier);
  const stack = !compact && width < 640;
  const labelW = compact ? 0 : stack ? 0 : 150;
  const gap = 28;
  const aW = compact ? width : stack ? width : (width - labelW - gap) * 0.55;
  const bW = compact ? 0 : stack ? width : width - labelW - gap - aW;
  const rowH = compact ? 22 : stack ? 104 : 58;
  const top = compact ? 4 : 40;
  const height = top + metrics.length * rowH + (compact ? 4 : 6);
  const svg = d3.select(plot).append("svg").attr("viewBox", `0 0 ${width} ${height}`).attr("role", "img")
    .attr("aria-label", "Server's metrics on break points compared with other service points");
  const bpC = theme.role.pressure, cmpC = theme.color.ink3;
  // (b): the same-match comparison carries the argument, so it is emphasised; pooled recedes (fix.md 4.1 ③).
  const levelC = lv => lv === "paired" ? theme.color.ink : lv === "pooled" ? theme.role.neutralLight : theme.color.ink2;
  const SHORT = { score: "score", paired: "same match", pooled: "pooled" };
  const shape = Object.fromEntries(LEVELS.map(l => [l[0], { circle: d3.symbolCircle, diamond: d3.symbolDiamond, square: d3.symbolSquare }[l[3]]]));

  const ax = labelW, bx = labelW + aW + gap;
  if (!compact) {
    // Two short lines, so the (a) title can never run into the (b) title.
    const lvl = LEVELS.find(l => l[0] === state.level);
    svg.append("text").attr("class", "panel-title").attr("x", ax).attr("y", 12).text(`(a) ${lvl[1]}`);
    svg.append("text").attr("class", "tick").attr("x", ax).attr("y", 26).text("comparison → break point");
    const bt = svg.append("text").attr("class", "panel-title").attr("x", stack ? 0 : bx).attr("y", 12);
    if (!stack) {
      bt.text("(b) Difference by level");
      svg.append("text").attr("class", "tick").attr("x", bx).attr("y", 26).text("95% CI; filled = CI excludes 0");
    }
  }

  metrics.forEach((mt, i) => {
    const y0 = top + i * rowH;
    const f = FMT[mt.unit];
    const g = svg.append("g").attr("transform", `translate(0,${y0})`);
    if (i % 2 === 0) g.append("rect").attr("x", 0).attr("width", width).attr("y", 0).attr("height", rowH).attr("fill", theme.color.grid).attr("fill-opacity", 0.35);
    if (!compact) g.append("text").attr("class", "tick").attr("x", 4).attr("y", stack ? 12 : rowH / 2 + 4).style("fill", theme.color.ink).attr("font-size", 12).text(mt.label);

    // (a) dumbbell on a row scale shared by the three levels, so switching level does not rescale.
    const all = LEVELS.map(l => cellsOf(mt.key, l[0])).filter(Boolean);
    const vals = all.flatMap(c => [c.comparison, c.bp, ...(c.comparison_ci ?? []), ...(c.bp_ci ?? [])]).filter(v => v != null);
    const [lo, hi] = d3.extent(vals);
    const pad = (hi - lo) * 0.08 || 0.01;
    const ya = stack ? 34 : rowH / 2;
    const x = d3.scaleLinear().domain([lo - pad, hi + pad]).range([ax + 8, ax + aW - 60]);
    const c = cellsOf(mt.key, state.level);
    if (c && c.comparison != null && c.bp != null) {
      const faint = small(c);
      const ga = g.append("g").attr("opacity", faint ? 0.4 : 1);
      ga.append("line").attr("x1", x(c.comparison)).attr("x2", x(c.bp)).attr("y1", ya).attr("y2", ya).attr("stroke", theme.color.ink3).attr("stroke-width", 3).attr("stroke-opacity", 0.4);
      [["comparison", cmpC, -5], ["bp", bpC, 5]].forEach(([k, col, dy]) => {
        const ci = c[`${k}_ci`];
        if (ci?.[0] != null) ga.append("line").attr("x1", x(ci[0])).attr("x2", x(ci[1])).attr("y1", ya + dy).attr("y2", ya + dy).attr("stroke", col).attr("stroke-width", 1.4);
      });
      const dots = ga.selectAll("circle.db").data([["comparison", cmpC], ["bp", bpC]]).join("circle")
        .attr("cx", ([k]) => x(c[k])).attr("cy", ya).attr("r", compact ? 3.5 : 5.5)
        .attr("fill", ([, col]) => faint ? theme.color.surface : col).attr("stroke", ([, col]) => faint ? col : theme.color.surface).attr("stroke-width", faint ? 1.6 : 1.2);
      tooltip.attach(dots, () => [`${mt.label} — ${LEVELS.find(l => l[0] === state.level)[1]}`, [
        ["Comparison", `${f.v(c.comparison)} [${fmtCI(c.comparison_ci, f.v)}]`], ["Break point", `${f.v(c.bp)} [${fmtCI(c.bp_ci, f.v)}]`],
        ["Difference", `${f.d(c.diff)} [${fmtCI(c.diff_ci, f.d)}]`], ...nRows(c), ...(faint ? [["Note", `small sample (< ${MIN_N})`]] : [])]]);
      if (!compact) g.append("text").attr("class", "point-label").attr("x", ax + aW - 56).attr("y", ya + 4)
        .attr("font-weight", c.significant ? 700 : 400).text(f.d(c.diff));
    } else if (!compact) {
      g.append("text").attr("class", "na-label").attr("x", ax + 8).attr("y", ya + 4).text("too few points");
    }
    if (compact) return;

    // (b) differences at the three levels: one neutral colour, one marker shape per level.
    const bxo = stack ? 0 : bx, by0 = stack ? 52 : 6, bh = stack ? rowH - by0 - 22 : rowH - 24;
    const ext = (d3.max(all.flatMap(c2 => [c2.diff, ...(c2.diff_ci ?? [])]).filter(v => v != null).map(Math.abs)) || 0.01) * 1.1;
    const xb = d3.scaleLinear().domain([-ext, ext]).range([bxo + 10, bxo + bW - 10]);
    g.append("line").attr("class", "axis-line").attr("x1", xb(0)).attr("x2", xb(0)).attr("y1", by0).attr("y2", by0 + bh);
    const yb = d3.scalePoint().domain(LEVELS.map(l => l[0])).range([by0 + 5, by0 + bh - 5]);
    const pts = g.append("g").selectAll("g").data(LEVELS.map(l => ({ lv: l[0], name: l[1], c: cellsOf(mt.key, l[0]) })).filter(p => p.c?.diff != null)).join("g")
      .attr("opacity", p => small(p.c) ? 0.4 : 1);
    const big = p => p.lv === "paired" || p.lv === state.level;
    pts.append("line").attr("x1", p => xb(p.c.diff_ci[0] ?? p.c.diff)).attr("x2", p => xb(p.c.diff_ci[1] ?? p.c.diff))
      .attr("y1", p => yb(p.lv)).attr("y2", p => yb(p.lv)).attr("stroke", p => levelC(p.lv)).attr("stroke-width", p => p.lv === "paired" ? 2.2 : 1.2);
    pts.append("path").attr("transform", p => `translate(${xb(p.c.diff)},${yb(p.lv)})`)
      .attr("d", p => d3.symbol(shape[p.lv], big(p) ? 64 : 38)())
      .attr("fill", p => p.c.significant && !small(p.c) ? levelC(p.lv) : theme.color.surface)
      .attr("stroke", p => levelC(p.lv)).attr("stroke-width", p => p.lv === "paired" ? 2 : 1.3);
    // Direct labels beside the markers in the first row, so the shapes need no legend.
    if (i === 0) pts.append("text").attr("class", "ref-label").attr("x", p => xb(p.c.diff_ci[1] ?? p.c.diff) + 6)
      .attr("y", p => yb(p.lv)).attr("dy", "0.32em").style("fill", p => p.lv === "pooled" ? theme.color.ink3 : levelC(p.lv))
      .style("font-weight", p => p.lv === "paired" ? 600 : null).text(p => SHORT[p.lv]);
    tooltip.attach(pts, p => [`${mt.label} — ${p.name}`, [["Difference", `${f.d(p.c.diff)} [${fmtCI(p.c.diff_ci, f.d)}]`],
      ["Comparison → break point", `${f.v(p.c.comparison)} → ${f.v(p.c.bp)}`], ...nRows(p.c),
      ...(small(p.c) ? [["Note", `small sample (< ${MIN_N} ${p.lv === "paired" ? "player-matches" : "break points"})`]] : [])]]);
    // fix.md 4.1 ④: the MCP first-serve-in drop is not replicated in Hawk-Eye (Figure 4.2).
    const hf = mt.key === "first_in" ? he.first_in.find(f => f.gender === state.gender) : null;
    if (hf?.he_paired_diff != null) g.append("text").attr("class", "ref-label").attr("x", 4).attr("y", (stack ? 12 : rowH / 2 + 4) + 13)
      .style("fill", theme.color.ink2).text(`not replicated in Hawk-Eye (4.2): ${ppSigned(hf.he_paired_diff)} [${ppSigned(hf.he_ci[0])}, ${ppSigned(hf.he_ci[1])}]`);
    // A thin axis under each row: every row has its own scale.
    const ya2 = by0 + bh + 6;
    g.append("line").attr("class", "grid-line").attr("x1", xb(-ext)).attr("x2", xb(ext)).attr("y1", ya2).attr("y2", ya2);
    [-ext / 1.1, 0, ext / 1.1].forEach(v => {
      g.append("line").attr("class", "axis-line").attr("x1", xb(v)).attr("x2", xb(v)).attr("y1", ya2).attr("y2", ya2 + 3);
      g.append("text").attr("class", "ref-label").attr("x", xb(v)).attr("y", ya2 + 12).attr("text-anchor", "middle").text(v ? f.d(v) : "0");
    });
  });
}

const fmtCI = (ci, f) => ci?.[0] == null ? "—" : `${f(ci[0])}, ${f(ci[1])}`;
const nRows = c => [["Points (comparison / BP)", c.n_comparison != null ? `${num(c.n_comparison)} / ${num(c.n_bp)}` : "—"],
  ...(c.n_units != null ? [["Player-matches", num(c.n_units)]] : []), ["Matches", num(c.n_matches)]];

/* ---------- text ---------- */

function legendHTML(d3, theme, state) {
  const dot = c => `<svg width="14" height="12" aria-hidden="true"><circle cx="7" cy="6" r="4.5" fill="${c}"/></svg>`;
  const sym = (type, fill) => `<svg width="14" height="12" aria-hidden="true"><path transform="translate(7,6)" d="${d3.symbol(type, 40)()}" fill="${fill}" stroke="${theme.color.ink2}" stroke-width="1.3"/></svg>`;
  const lv = LEVELS.find(l => l[0] === state.level);
  return [`<span>${dot(theme.color.ink3)}comparison points</span>`,
    `<span>${dot(theme.role.pressure)}break points · (a) shows ${lv[1].toLowerCase()}: ${lv[2]}</span>`,
    `<span>(b) shapes are labelled in the first row; same match emphasised, pooled faded</span>`,
    `<span>${sym(d3.symbolCircle, theme.color.ink2)}filled = 95% CI excludes 0 · ${sym(d3.symbolCircle, theme.color.surface)}hollow = includes 0; faded = fewer than ${MIN_N} player-matches (or break points)</span>`].join("");
}

function noteTextRaw(data, state) {
  const mm = data.meta, ck = mm.checks, ov = ck.overview_reconciliation;
  const sg = cellOf(data, "won", "same_games", state.gender, state.tier);
  return `Sample M: ${mm.description}, ${mm.period}, ${num(mm.matches)} matches, ${num(mm.service_points)} service points ` +
    `(${num(ck.excluded_points)} excluded: ${mm.excluded}). In charted matches. Break point = ${mm.break_point}; ` +
    `${num(ck.bp_points_parsed_4_1b)} as in A7. Levels: score control = ${mm.levels.score}; within player-match = ${mm.levels.paired}; ` +
    `pooled = ${mm.levels.pooled}. Aces + unreturned serves and winners ÷ errors as in A7 (aces included, double faults not errors); ` +
    `rally length: ${mm.definitions.rally}. CIs: ${mm.ci_method}. Server rank = the server's own rank at the event. ` +
    `First serves in agree with MCP Overview on ${(ov.first_in * 100).toFixed(2)}% of player-matches (${(ov.first_in_serve_level * 100).toFixed(2)}% of serves). ` +
    `Comparing break points with other points in the same games is biased by construction` +
    `${sg?.diff != null ? ` (${ppSigned(sg.diff)}, sign reversed)` : ""}, because those games reached a break point after the server lost points; ` +
    `it is reported in the documentation only.`;
}

function append(parent, tag, className) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  parent.append(el);
  return el;
}

// JSON meta text predates the restructure: show the new figure numbers.
const noteText = (...args) => renumberText(noteTextRaw(...args));
