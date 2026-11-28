// Figure 2.1 (formerly 1.1b + 1.1a) — what a wide angle costs and what it buys.
// (a) Benefit: how far from the centre line the opponent met the ball, by |angle| quintile.
// (b) Cost and payoff on the same quintiles: points won, opponent errors and the hitter's own errors.
//     Three views: all shots, re-weighted to the same hit position, or split by hit position.
// (c) "Hitting the same spot twice": repeat − other win rate by zone (Figure A1's pairs).
// The parallel-coordinates explorer of single shots sits in a collapsed, screen-only section.
// Every number, CI and difference comes from the JSON (match-level cluster bootstrap); the browser only draws.

import { pct, ci, num } from "../Shared_Vis/format.js";

// Produced by src/ch1_wide_angles.py; fields in the same-name .md files.
const BINS = "Data/processed/ch1/he_angle_bins.json";
const SAMPLE = "Data/processed/ch1/he_pcp_sample.csv";

export const meta = {
  id: "Chap1.1b",
  title: "Wide angles: cost and benefit",
  takeaway: "Wide angles pull the opponent out of position, but buy at most a few points.",
  data: [BINS, SAMPLE]
};

const GENDERS = [["all", "All"], ["M", "Men"], ["W", "Women"]];
const SURFACES = [["all", "All"], ["Hard", "Hard (AO)"], ["Clay", "Clay (RG)"]];
const VIEWS = [["all", "All shots"], ["standardised", "Same hit position"], ["bands", "By hit position"]];
const BANDS = [["centre", "Hit from the centre"], ["side", "Hit from the side"], ["wide", "Hit from outside the singles line"]];
const ZONES = ["deep-left", "deep-centre", "deep-right", "mid-left", "mid-centre", "mid-right",
  "short-left", "short-centre", "short-right", "overall"];
const states = new WeakMap();

// Outcomes of the hitter's shot are not server/returner roles: neutral colours, told apart by dash and symbol
// as well, with direct labels so no legend lookup is needed (fix.md ②).
const SERIES = theme => [
  { key: "won", label: "Hitter won the point", short: "Won", colour: theme.role.accent, dash: null, symbol: "circle" },
  { key: "opp_error", label: "Opponent's next shot an error", short: "Opponent error", colour: theme.role.neutral, dash: "6 3", symbol: "triangle" },
  { key: "own_error", label: "Hitter's own error (out or net)", short: "Own error", colour: theme.role.accent, dash: "2 3", symbol: "square" }
];

export async function render(container, ctx) {
  const { d3, theme, tooltip, loadJSON, loadCSV, options = {} } = ctx;
  const compact = Boolean(options.compact);
  const bins = await loadJSON(BINS);

  const state = states.get(container) ?? { gender: "all", surface: "all", view: "all" };
  states.set(container, state);
  if (compact) Object.assign(state, { gender: "all", surface: "all", view: "all" });

  container.replaceChildren();
  const sync = compact ? null : buildControls(container, state, () => update());
  const takeaway = compact ? null : append(container, "p", "chart-takeaway");
  const legend = compact ? null : append(container, "div", "figure-legend");
  const plot = append(container, "div", "chart-plot");
  const repeatPlot = compact ? null : append(container, "div", "chart-plot");
  const note = compact ? null : append(container, "p", "data-note");
  // The explorer is interactive-only: collapsed by default, never printed, and its 3,000-line sample is only
  // fetched when a reader opens it.
  const explorer = !compact && !options.static ? buildExplorer(container, { d3, theme, tooltip, loadCSV, state }) : null;

  const width = Math.max(theme.size.minWidth, plot.clientWidth || 680);
  update();

  function update() {
    const facet = r => r.gender === state.gender && r.surface === state.surface;
    const diffs = bins.diffs[`${state.gender}|${state.surface}`];
    drawMain({ d3, theme, tooltip, plot, bins, facet, diffs, view: state.view, width, compact });
    if (compact) return;
    sync();
    legend.innerHTML = legendHTML(theme);
    drawRepeat({ d3, theme, tooltip, plot: repeatPlot, rows: bins.repeat_diff.filter(facet), width });
    takeaway.textContent = takeawayText(bins, diffs, state);
    note.textContent = noteText(bins);
    explorer?.refresh();
  }
}

/* ---------- controls ---------- */

function buildControls(container, state, onChange) {
  const wrap = append(container, "div", "chart-controls");
  const syncs = [["View", "view", VIEWS], ["Gender", "gender", GENDERS], ["Surface", "surface", SURFACES]]
    .map(([label, key, choices]) => {
      const row = filterRow(wrap, label);
      const buttons = choices.map(([value, text]) => button(row, text, () => { state[key] = value; onChange(); }, value));
      return () => buttons.forEach(b => b.setAttribute("aria-pressed", String(state[key] === b.dataset.value)));
    });
  return () => syncs.forEach(s => s());
}

function filterRow(parent, label) {
  const row = append(parent, "div", "filter-row");
  row.setAttribute("role", "group");
  row.setAttribute("aria-label", label);
  append(row, "span", "filter-label").textContent = label;
  return row;
}

function button(row, text, onClick, value) {
  const b = append(row, "button", "filter-button");
  b.type = "button";
  b.textContent = text;
  b.dataset.value = value;
  b.addEventListener("click", onClick);
  return b;
}

/* ---------- (a) + (b): benefit and cost by angle quintile ---------- */

function drawMain({ d3, theme, tooltip, plot, bins, facet, diffs, view, width, compact }) {
  plot.replaceChildren();
  const series = SERIES(theme);
  // One column per view; the "By hit position" view gets three small multiples on shared axes.
  const cols = view === "bands"
    ? BANDS.map(([band, label]) => ({ band, label, rows: rowsFor(bins, facet, band) }))
    : [{ band: view, label: null, rows: rowsFor(bins, facet, view) }];
  // In the pooled view, the position-standardised win rate is overlaid in light grey for comparison.
  const overlay = view === "all" && !compact ? rowsFor(bins, facet, "standardised") : null;

  const m = compact ? { top: 6, right: 8, bottom: 20, left: 8 } : { top: 0, right: view === "bands" ? 16 : 120, bottom: 52, left: 56 };
  const gap = 26;
  const colW = (width - m.left - m.right - gap * (cols.length - 1)) / cols.length;
  const headH = compact ? 0 : (cols.length > 1 ? 44 : 22);
  const distH = compact ? 0 : 120, rateH = compact ? 120 : 230, between = compact ? 0 : 44;
  const dTop = m.top + headH, dBot = dTop + distH;
  const rTop = dBot + between, rBot = rTop + rateH;
  const height = rBot + m.bottom;

  const svg = d3.select(plot).append("svg").attr("viewBox", `0 0 ${width} ${height}`).attr("role", "img")
    .attr("aria-label", "Opponent distance from the centre line and point outcomes by shot angle quintile");
  const hatch = theme.addMaskedPattern(svg);

  // Fixed domains across facets and views, so switching never rescales the axes.
  const all = bins.rows.concat(bins.rows_by_position);
  const yRate = d3.scaleLinear().domain([0, Math.ceil(d3.max(all, r => Math.max(r.won_ci_high, r.own_error_ci_high)) * 10) / 10])
    .range([rBot, rTop]);
  const yDist = d3.scaleLinear().domain([0, Math.ceil(d3.max(all, r => r.dist_ci_high))]).range([dBot, dTop]);

  if (!compact) {
    svg.append("text").attr("class", "panel-title").attr("x", 0).attr("y", 12)
      .text("(a) Benefit: how far from the centre line the opponent met the next ball (m)");
    svg.append("text").attr("class", "panel-title").attr("x", 0).attr("y", dBot + 30)
      .text("(b) Cost and payoff: what happened to the point");
  }

  cols.forEach((col, i) => {
    const left = m.left + i * (colW + gap);
    const x = d3.scalePoint().domain(bins.bins).range([left + 14, left + colW - 14]);
    const g = svg.append("g");
    if (col.label) g.append("text").attr("class", "panel-title").attr("x", left).attr("y", m.top + 34)
      .style("font-weight", 400).text(`${col.label} (${pct(bandShare(bins, col, facet))} of shots)`);
    col.rows.filter(r => r.masked).forEach(r => {   // masked cells: hatched column, marks still drawn
      g.append("rect").attr("x", x(r.bin) - 10).attr("width", 20).attr("y", compact ? rTop : dTop)
        .attr("height", rBot - (compact ? rTop : dTop)).attr("fill", hatch).attr("opacity", 0.6);
    });
    if (!compact) {
      axisY(g, yDist, left, colW, d => `${d}`, i === 0 ? "Metres" : null, 3);
      lineWithCI(g, { d3, x, y: yDist, rows: col.rows, value: "mean_opp_from_centre_m", lo: "dist_ci_low", hi: "dist_ci_high",
        colour: theme.role.accent, dash: null, symbol: "circle", tooltip,
        tip: r => [`|Angle| ${r.bin}${col.label ? ` — ${col.label.toLowerCase()}` : ""}`, [
          ["Opponent's next contact from centre line", `${r.mean_opp_from_centre_m?.toFixed(2)} m [${r.dist_ci_low?.toFixed(2)}, ${r.dist_ci_high?.toFixed(2)}]`],
          ["Shots with a tracked next contact", num(r.n_next_tracked)]]] });
    }
    axisY(g, yRate, left, colW, d => pct(d), compact || i > 0 ? null : "Share of shots (%)", 4, compact);
    if (overlay) lineWithCI(g, { d3, x, y: yRate, rows: overlay, value: "won_rate", colour: theme.role.neutralLight,
      dash: "4 3", symbol: null, tooltip, tip: r => [`|Angle| ${r.bin} — won, same hit position`, [
        ["Points won (re-weighted to the overall mix of hit positions)", `${pct(r.won_rate, 1)} ${ci(r.won_ci_low, r.won_ci_high, 1)}`]]] });
    series.forEach(s => lineWithCI(g, { d3, x, y: yRate, rows: col.rows, value: `${s.key}_rate`, lo: `${s.key}_ci_low`,
      hi: `${s.key}_ci_high`, colour: s.colour, dash: s.dash, symbol: s.symbol, tooltip, size: compact ? 18 : 34,
      tip: r => [`|Angle| ${r.bin} — ${s.label.toLowerCase()}`, [
        ["Share", `${pct(r[`${s.key}_rate`], 1)} ${ci(r[`${s.key}_ci_low`], r[`${s.key}_ci_high`], 1)}`],
        ["Shots", num(r.n)], ...(r.masked ? [["Note", "masked (n < 30)"]] : [])]] }));
    axisX(g, x, rBot, compact ? null : "|Angle| of the shot (quintiles)", compact);
    if (!compact) annotate(g, { x, yDist, yRate, col, diffs, bins });
    if (!compact && i === cols.length - 1 && cols.length === 1) directLabels(g, { x, yRate, rows: col.rows, overlay, series });
  });
}

function rowsFor(bins, facet, band) {
  const src = band === "all" ? bins.rows : bins.rows_by_position.filter(r => r.band === band);
  return src.filter(facet).sort((a, b) => a.bin_index - b.bin_index);
}

function bandShare(bins, col, facet) {
  const all = bins.rows.filter(facet).reduce((s, r) => s + r.n, 0);
  return all ? col.rows.reduce((s, r) => s + r.n, 0) / all : null;
}

function lineWithCI(g, { d3, x, y, rows, value, lo, hi, colour, dash, symbol, tooltip, tip, size = 34 }) {
  const ok = rows.filter(r => r[value] != null);
  const off = { circle: -5, triangle: 0, square: 5 }[symbol] ?? 0;   // small dodge so the whiskers do not overlap
  const px = r => x(r.bin) + off;
  g.append("path").attr("fill", "none").attr("stroke", colour).attr("stroke-width", 1.8).attr("stroke-dasharray", dash)
    .attr("d", d3.line().x(px).y(r => y(r[value]))(ok));
  if (lo) g.append("g").selectAll("line").data(ok.filter(r => r[lo] != null)).join("line").attr("stroke", colour)
    .attr("x1", px).attr("x2", px).attr("y1", r => y(r[lo])).attr("y2", r => y(r[hi]));
  if (!symbol) return;
  const shape = { circle: d3.symbolCircle, triangle: d3.symbolTriangle, square: d3.symbolSquare }[symbol];
  const marks = g.append("g").selectAll("path").data(ok).join("path").attr("class", "mark")
    .attr("d", d3.symbol(shape, size)).attr("transform", r => `translate(${px(r)},${y(r[value])})`)
    .attr("fill", colour).attr("stroke", "var(--surface)").attr("stroke-width", 1);
  tooltip.attach(marks, tip);
}

function axisY(g, y, left, w, fmt, title, n, compact = false) {
  const ticks = y.ticks(n);
  g.append("g").selectAll("line").data(ticks).join("line").attr("class", "grid-line")
    .attr("x1", left).attr("x2", left + w).attr("y1", d => y(d)).attr("y2", d => y(d));
  if (compact) return;
  g.append("g").selectAll("text").data(ticks).join("text").attr("class", "tick").attr("x", left - 6)
    .attr("y", d => y(d)).attr("dy", "0.32em").attr("text-anchor", "end").text(fmt);
  if (title) g.append("text").attr("class", "axis-title").attr("text-anchor", "middle")
    .attr("transform", `translate(${left - 42},${(y.range()[0] + y.range()[1]) / 2}) rotate(-90)`).text(title);
}

function axisX(g, x, base, title, compact) {
  const [l, r] = x.range();
  g.append("line").attr("class", "axis-line").attr("x1", l - 14).attr("x2", r + 14).attr("y1", base).attr("y2", base);
  g.append("g").selectAll("text").data(x.domain()).join("text").attr("class", "tick").attr("text-anchor", "middle")
    .attr("x", d => x(d)).attr("y", base + 14).style("font-size", compact ? "9px" : null).text(d => d);
  if (title) g.append("text").attr("class", "axis-title").attr("x", (l + r) / 2).attr("y", base + 36)
    .attr("text-anchor", "middle").text(title);
}

// Widest − straightest, from the JSON's bootstrap differences, written next to the widest quintile.
function annotate(g, { x, yDist, yRate, col, diffs, bins }) {
  const last = col.rows[col.rows.length - 1];
  if (!last || !diffs) return;
  const dDist = diffs[`${col.band}:dist`], dWon = diffs[`${col.band}:won`];
  const xr = x(bins.bins[bins.bins.length - 1]);
  const ty = Math.max(yDist(last.dist_ci_high) - 16, yDist.range()[1] + 10);
  g.append("text").attr("class", "point-label").attr("x", xr - 10).attr("y", ty).attr("text-anchor", "end")
    .text(`opponent pulled ${signed(dDist.diff, 1)} m wider`);
  const wy = Math.max(yRate(Math.max(last.won_ci_high, col.rows[0].won_ci_high)) - 12, yRate.range()[1] + 10);
  g.append("text").attr("class", "point-label").attr("x", xr - 10).attr("y", wy).attr("text-anchor", "end")
    .text(`points won ${pp(dWon.diff)} ${ppCI(dWon)}`);
}

function directLabels(g, { x, yRate, rows, overlay, series }) {
  const last = rows[rows.length - 1];
  if (!last) return;
  const xr = x.range()[1] + 22;
  // Spread labels that would overlap (own error and opponent error can sit close together).
  const items = series.map(s => ({ y: yRate(last[`${s.key}_rate`]), text: s.short, colour: s.colour }));
  if (overlay?.length) items.push({ y: yRate(overlay[overlay.length - 1].won_rate), text: "Won, same position", colour: null });
  items.sort((a, b) => a.y - b.y).forEach((it, i, arr) => { if (i && it.y - arr[i - 1].y < 13) it.y = arr[i - 1].y + 13; });
  items.forEach(it => g.append("text").attr("class", "point-label").attr("x", xr).attr("y", it.y).attr("dy", "0.32em")
    .style("fill", it.colour ?? "var(--ink-3)").text(it.text));
}

/* ---------- (c) hitting the same spot twice ---------- */

function drawRepeat({ d3, theme, tooltip, plot, rows, width }) {
  plot.replaceChildren();
  const byZone = new Map(rows.map(r => [r.zone, r]));
  const data = ZONES.map(z => byZone.get(z)).filter(Boolean);
  const m = { top: 46, right: 24, bottom: 44, left: 120 };
  const rowH = 20;
  const height = m.top + rowH * data.length + 10 + m.bottom;
  const svg = d3.select(plot).append("svg").attr("viewBox", `0 0 ${width} ${height}`).attr("role", "img")
    .attr("aria-label", "Win rate after repeating the previous zone minus after switching, by zone");
  const hatch = theme.addMaskedPattern(svg);
  // Symmetric around 0 so the eye reads sign and size directly.
  const ext = Math.max(0.05, d3.max(data, r => Math.max(Math.abs(r.ci_low ?? 0), Math.abs(r.ci_high ?? 0))));
  const x = d3.scaleLinear().domain([-ext, ext]).nice().range([m.left, width - m.right]);
  const yOf = (r, i) => m.top + rowH * i + (r.zone === "overall" ? 10 : 0) + rowH / 2;

  svg.append("text").attr("class", "panel-title").attr("x", 0).attr("y", 14)
    .text("(c) Hitting the same spot twice: points won after repeating the zone minus after switching");
  svg.append("text").attr("class", "tick").attr("x", 0).attr("y", 32).attr("text-anchor", "start")
    .text("Same pairs as Figure A1; zone of the second shot's bounce");
  x.ticks(6).forEach(t => {
    svg.append("line").attr("class", "grid-line").attr("x1", x(t)).attr("x2", x(t)).attr("y1", m.top - 4).attr("y2", height - m.bottom);
    svg.append("text").attr("class", "tick").attr("x", x(t)).attr("y", height - m.bottom + 14).attr("text-anchor", "middle").text(pp(t, 0));
  });
  svg.append("line").attr("x1", x(0)).attr("x2", x(0)).attr("y1", m.top - 4).attr("y2", height - m.bottom)
    .attr("stroke", "var(--ink)").attr("stroke-width", 1.2);
  svg.append("text").attr("class", "axis-title").attr("x", (m.left + width - m.right) / 2).attr("y", height - 8)
    .attr("text-anchor", "middle").text("Repeat − switch, points won (percentage points)");

  data.forEach((r, i) => {
    const y = yOf(r, i);
    if (r.masked) svg.append("rect").attr("x", m.left).attr("width", width - m.left - m.right).attr("y", y - rowH / 2 + 1)
      .attr("height", rowH - 2).attr("fill", hatch).attr("opacity", 0.5);
    svg.append("text").attr("class", "tick").attr("x", m.left - 8).attr("y", y).attr("dy", "0.32em").attr("text-anchor", "end")
      .style("font-weight", r.zone === "overall" ? 600 : null).text(r.zone === "overall" ? "All zones" : r.zone.replace("-", " "));
    if (r.diff == null) return;
    svg.append("line").attr("stroke", theme.role.accent).attr("x1", x(r.ci_low)).attr("x2", x(r.ci_high)).attr("y1", y).attr("y2", y);
    const sig = r.ci_low > 0 || r.ci_high < 0;
    const mark = theme.sigMark(sig, theme.role.accent, theme.color.surface);
    const dot = svg.append("circle").attr("class", "mark").attr("cx", x(r.diff)).attr("cy", y).attr("r", r.zone === "overall" ? 5 : 4)
      .attr("fill", mark.fill).attr("stroke", mark.stroke).attr("stroke-width", 1.5);
    tooltip.attach(dot, () => [`${r.zone === "overall" ? "All zones" : r.zone}`, [
      ["Repeat − switch", `${pp(r.diff)} ${ppCI(r)}`],
      ["Won after repeating", `${pct(r.rate_repeat, 1)} (n = ${num(r.n_repeat)})`],
      ["Won after switching", `${pct(r.rate_other, 1)} (n = ${num(r.n_other)})`],
      ...(r.masked ? [["Note", "masked (n < 30)"]] : [])]]);
  });
}

/* ---------- explorer (screen only) ---------- */

const CLASSES = [
  { key: "won", label: "Hitter won the point", short: "Won", dash: null },
  { key: "opp_error", label: "Opponent's next shot was an error", short: "Opponent error", dash: "6 3" },
  { key: "lost", label: "Hitter lost the point", short: "Lost", dash: "3 2" }
];
const AXES = [
  { key: "abs_angle_deg", label: ["|Angle| (°,", "square-root scale)"], sqrt: true },
  { key: "bounce_depth_m", label: ["Bounce depth", "(m from net)"], refs: [[6.4, "service line"], [11.885, "baseline"]] },
  { key: "bounce_lateral_m", label: ["Bounce lateral", "(m, + = hitter's left)"], refs: [[0, "centre"]] },
  { key: "opp_depth_m", label: ["Opponent depth", "(m from net)"], refs: [[11.885, "baseline"]] },
  // "From sideline" is 4.115 − "from centre", so it is not a separate axis; the sideline is marked here.
  { key: "opp_from_centre_m", label: ["Opponent from", "centre line (m)"], refs: [[4.115, "sideline"]] }
];

function buildExplorer(container, { d3, theme, tooltip, loadCSV, state }) {
  const details = append(container, "details", "chart-explore screen-only");
  append(details, "summary").textContent = "Explore shots: parallel coordinates of a balanced sample of 3,000 rally shots";
  let built = false, redrawPCP = null;
  details.addEventListener("toggle", async () => {
    if (!details.open || built) return;
    built = true;
    const sample = await loadCSV(SAMPLE);
    const local = { classes: { won: true, opp_error: true, lost: true }, brushes: {} };
    const color = { won: theme.role.accent, opp_error: theme.role.neutral, lost: theme.role.neutralLight };
    const wrap = append(details, "div", "chart-controls");
    const row = filterRow(wrap, "Show");
    const toggles = CLASSES.map(c => button(row, c.short, () => { local.classes[c.key] = !local.classes[c.key]; redraw(); }, c.key));
    const clear = button(row, "Clear brushes", () => pcp.clearBrushes(), "clear");
    clear.classList.add("filter-button-quiet");
    const counter = append(details, "p", "brush-count");
    const plot = append(details, "div", "chart-plot");
    const width = Math.max(theme.size.minWidth, plot.clientWidth || 680);
    const svg = d3.select(plot).append("svg").attr("viewBox", `0 0 ${width} 400`).attr("role", "img")
      .attr("aria-label", "Parallel coordinates of rally shots");
    const pcp = buildPCP({ d3, svg, sample, width, height: 400, color, tooltip, state, local,
      onBrush: counts => { counter.innerHTML = countsHTML(counts, color); } });
    append(details, "p", "data-note").textContent = "Classes are balanced by design (1,000 each), so their shares here are not " +
      "population rates; the sample uses the earlier shot definition (bounce on the opponent half, tracked next shot). " +
      "Gender and surface follow the filters above. Drag on any axis to filter.";
    function redraw() {
      toggles.forEach(b => b.setAttribute("aria-pressed", String(local.classes[b.dataset.value])));
      pcp.draw();
    }
    redrawPCP = redraw;
    redraw();
  });
  // Gender and surface filters above also filter the explorer once it has been opened.
  return { refresh: () => redrawPCP?.() };
}

function buildPCP({ d3, svg, sample, width, height, color, tooltip, state, local, onBrush }) {
  const m = { top: 56, bottom: 22, left: 30, right: 40 };
  const x = d3.scalePoint().domain(AXES.map(a => a.key)).range([m.left + 20, width - m.right - 20]);
  // Fixed domains from the whole sample, so filtering never rescales the axes; angles are right-skewed, so sqrt.
  const y = Object.fromEntries(AXES.map(a => [a.key,
    (a.sqrt ? d3.scaleSqrt() : d3.scaleLinear()).domain(d3.extent(sample, d => d[a.key])).nice()
      .range([height - m.bottom, m.top])]));
  const gLines = svg.append("g").attr("class", "pcp-lines").attr("fill", "none");
  const gAxes = svg.append("g");
  const line = d => d3.line()(AXES.map(a => [x(a.key), y[a.key](d[a.key])]));
  AXES.forEach(a => {
    const ax = gAxes.append("g").attr("transform", `translate(${x(a.key)},0)`);
    // d3.axisLeft sets its own sans-serif font; clear it so the site's serif applies.
    ax.call(d3.axisLeft(y[a.key]).ticks(5).tickSize(3).tickFormat(d3.format("~g")))
      .attr("class", "pcp-axis").attr("font-family", null).attr("font-size", null);
    (a.refs ?? []).forEach(([v, name]) => {
      if (v < y[a.key].domain()[0] || v > y[a.key].domain()[1]) return;
      ax.append("line").attr("class", "ref-tick").attr("x1", -7).attr("x2", 7).attr("y1", y[a.key](v)).attr("y2", y[a.key](v));
      ax.append("text").attr("class", "ref-label").attr("x", 9).attr("y", y[a.key](v)).attr("dy", "0.32em").text(name);
    });
    const label = ax.append("text").attr("class", "axis-title").attr("text-anchor", "middle").attr("y", m.top - 22);
    a.label.forEach((t, i) => label.append("tspan").attr("x", 0).attr("dy", i ? "1.15em" : 0).text(t));
    const brush = d3.brushY().extent([[-11, m.top], [11, height - m.bottom]]).on("brush end", event => {
      if (!event.sourceEvent && event.type !== "end") return;
      local.brushes[a.key] = event.selection ? event.selection.map(y[a.key].invert).sort((p, q) => p - q) : null;
      applyBrushes();
    });
    a._brush = { brush, gb: ax.append("g").attr("class", "brush").call(brush) };
  });
  let current = gLines.selectAll("path");

  function draw() {
    const rows = sample.filter(d => (state.gender === "all" || d.gender === state.gender)
      && (state.surface === "all" || d.surface === state.surface) && local.classes[d.class]);
    current = gLines.selectAll("path").data(rows, d => d.shot_uid).join("path").attr("d", line).attr("class", "pcp-line")
      .attr("stroke", d => color[d.class]).attr("stroke-dasharray", d => CLASSES.find(c => c.key === d.class).dash);
    tooltip.attach(current, d => [`Shot ${d.shot_uid.split("|")[0].replace(/_/g, " ")}`, [
      ["Outcome", CLASSES.find(c => c.key === d.class).label],
      ["|Angle|", `${d.abs_angle_deg.toFixed(1)}°`],
      ["Bounce depth / lateral", `${d.bounce_depth_m.toFixed(1)} m / ${d.bounce_lateral_m.toFixed(1)} m`],
      ["Opponent depth", `${d.opp_depth_m.toFixed(1)} m`],
      ["Opponent from centre / sideline", `${d.opp_from_centre_m.toFixed(1)} m / ${d.opp_from_sideline_m.toFixed(1)} m`]]]);
    current.attr("tabindex", null);   // 3,000 lines must not become 3,000 tab stops
    AXES.forEach(a => {
      const v = local.brushes[a.key];
      a._brush.gb.call(a._brush.brush.move, v ? [y[a.key](v[1]), y[a.key](v[0])] : null);
    });
    applyBrushes();
  }

  function applyBrushes() {
    const active = Object.entries(local.brushes).filter(([, v]) => v);
    const counts = { total: 0, selected: 0, won: 0, opp_error: 0, lost: 0 };
    current.each(function (d) {
      const inside = active.every(([k, [lo, hi]]) => d[k] >= lo && d[k] <= hi);
      this.classList.toggle("is-out", !inside);
      counts.total += 1;
      if (inside) { counts.selected += 1; counts[d.class] += 1; }
    });
    svg.classed("is-brushing", active.length > 0);
    onBrush(counts);
  }

  function clearBrushes() {
    local.brushes = {};
    draw();
  }

  return { draw, clearBrushes };
}

function countsHTML(c, color) {
  const dot = k => `<i class="swatch" style="background:${color[k]}"></i>`;
  return `Lines shown: <b>${num(c.selected)}</b> of ${num(c.total)} — ${dot("won")}${num(c.won)} won · ` +
    `${dot("opp_error")}${num(c.opp_error)} opponent error · ${dot("lost")}${num(c.lost)} lost`;
}

/* ---------- text ---------- */

const signed = (v, d = 1) => `${v >= 0 ? "+" : "−"}${Math.abs(v).toFixed(d)}`;
const pp = (v, d = 1) => `${signed(v * 100, d)} pp`;
const ppCI = d => `[${signed(d.ci_low * 100)}, ${signed(d.ci_high * 100)}]`;

function sliceName({ gender, surface }) {
  const g = { all: "men and women", M: "men", W: "women" }[gender];
  const s = { all: "both events", Hard: "Australian Open", Clay: "Roland Garros" }[surface];
  return `${g}, ${s}`;
}

// The title sentence, assembled from the JSON's widest − straightest bootstrap differences only.
function takeawayText(bins, diffs, state) {
  if (!diffs) return "No data for this selection.";
  const rows = bins.rows.filter(r => r.gender === state.gender && r.surface === state.surface).sort((a, b) => a.bin_index - b.bin_index);
  const a = rows[0], z = rows[rows.length - 1];
  const side = bins.meta.band_weights[`${state.gender}|${state.surface}`]?.side;
  const d = k => diffs[k];
  return `The widest fifth of shots pulled the opponent ${signed(d("all:dist").diff, 1)} m further from the centre line ` +
    `(${a.mean_opp_from_centre_m.toFixed(1)} → ${z.mean_opp_from_centre_m.toFixed(1)} m), but bought at most a few points: ` +
    `${pp(d("all:won").diff)} ${ppCI(d("all:won"))} over all shots, ${pp(d("standardised:won").diff)} ${ppCI(d("standardised:won"))} ` +
    `from the same hit position, and ${pp(d("side:won").diff)} ${ppCI(d("side:won"))} from the side of the court, where ` +
    `${pct(side)} of shots are hit. The hitter's own errors rose ${pp(d("all:own_error").diff)} — ${sliceName(state)}.`;
}

function noteText(bins) {
  const m = bins.meta, c = m.sample_counts;
  return `Sample H: ${m.description}, ${m.period}, ${num(m.matches)} matches, ${num(m.shots)} rally shots (serves excluded): ` +
    `${num(c.direction_from_bounce)} with a bounce on the opponent half and ${num(c.direction_from_net_crossing)} balls into the net ` +
    `or volleyed (direction from the net crossing); ${num(c.dropped_no_direction)} without a direction dropped. ` +
    `Quintiles of |angle| over all these shots. Hit positions: centre ≤ 1.37 m from the centre line, side up to the singles line, ` +
    `wide outside it; "same hit position" re-weights each quintile to the overall mix (${m.standardised}). ` +
    `From outside the singles line, the straightest shots run along the line and often land out: real geometry, not a tracking fault. ` +
    `(c) uses Figure A1's pairs. Error bars: ${m.ci_method}. Filled dots in (c): CI excludes 0; hatched: n < 30.`;
}

function legendHTML(theme) {
  const icon = inner => `<svg width="24" height="12" viewBox="0 0 24 12" aria-hidden="true">${inner}</svg>`;
  const s = SERIES(theme);
  const shapes = { circle: c => `<circle cx="12" cy="6" r="3.5" fill="${c}"/>`, triangle: c => `<path d="M12 2L16 9H8Z" fill="${c}"/>`,
    square: c => `<rect x="9" y="3" width="6" height="6" fill="${c}"/>` };
  return s.map(x => `<span>${icon(`<path d="M1 6H23" stroke="${x.colour}" stroke-width="2" ${x.dash ? `stroke-dasharray="${x.dash}"` : ""}/>${shapes[x.symbol](x.colour)}`)}${x.label}</span>`)
    .concat([
      `<span>${icon(`<path d="M1 6H23" stroke="${theme.role.neutralLight}" stroke-width="2" stroke-dasharray="4 3"/>`)}Won, re-weighted to the same hit position (All shots view)</span>`,
      `<span>${icon(`<path d="M12 1V11" stroke="${theme.role.accent}"/>`)}95% CI (cluster bootstrap by match)</span>`,
      `<span>${icon(`<circle cx="12" cy="6" r="4" fill="${theme.role.accent}"/>`)}/${icon(`<circle cx="12" cy="6" r="4" fill="${theme.color.surface}" stroke="${theme.role.accent}" stroke-width="1.5"/>`)}(c) CI excludes / includes 0</span>`,
      `<span><i class="swatch masked-swatch"></i>Masked: n &lt; ${theme.MASK_N}</span>`
    ]).join("");
}

function append(parent, tag, className) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  parent.append(el);
  return el;
}
