// Chap4.2 — Safe or risky under pressure. 5 × 5 heatmap of players grouped by tactical variation
// (columns) and risk (rows) on high-pressure points; colour = mean high-pressure win rate, or its
// difference from each player's role-adjusted baseline. JSON only; all statistics are precomputed.

import { pct, num } from "../Shared_Vis/format.js";

// Produced by src/ch4_clutch_heatmap.py; fields in clutch_heatmap.md.
const DATA = "Data/processed/ch4/clutch_heatmap.json";

export const meta = {
  id: "Chap4.2",
  title: "Safe or risky under pressure",
  takeaway: "Risk-takers and safe players win high-pressure points at similar rates; cell differences are mostly within noise.",
  data: [DATA]
};

const MEASURES = [["diff", "Vs own baseline"], ["hp_win", "High-pressure win rate"]];
const RISKS = [["main", "Winners + errors"], ["alt", "Down the line + inside-out"]];
const GENDERS = [["all", "All"], ["M", "Men"], ["W", "Women"]];
const RISK_AXIS = { main: "Risk: winners + unforced errors per shot", alt: "Risk: share down the line or inside-out" };
const states = new WeakMap();

export async function render(container, ctx) {
  const { d3, theme, tooltip, loadJSON, options = {} } = ctx;
  const compact = Boolean(options.compact);
  const data = await loadJSON(DATA);

  const state = states.get(container) ?? { measure: "diff", risk: "main", gender: "all", player: "" };
  states.set(container, state);
  if (compact) Object.assign(state, { measure: "diff", risk: "main", gender: "all", player: "" });

  container.replaceChildren();
  const sync = compact ? null : buildControls(container, state, data, () => draw());
  const takeaway = compact ? null : append(container, "p", "chart-takeaway");
  const legend = compact ? null : append(container, "div", "figure-legend");
  const plot = append(container, "div", "chart-plot");
  const note = compact ? null : append(container, "p", "data-note");
  draw();

  function draw() {
    plot.replaceChildren();
    const colour = colourScale(d3, theme, data, state.measure);
    drawHeatmap({ d3, theme, tooltip, plot, data, state, colour, compact });
    if (compact) return;
    sync();
    takeaway.textContent = data.summary ?? meta.takeaway;
    legend.innerHTML = legendHTML(d3, colour, state.measure);
    note.textContent = noteText(data, state);
  }
}

/* ---------- colour ---------- */

// One domain per measure across all facets, so switching gender or risk definition keeps colours comparable.
function colourScale(d3, theme, data, measure) {
  const vals = data.cells.filter(c => !c.masked && c[measure] != null).map(c => c[measure]);
  if (measure === "diff") {
    const m = d3.max(vals, v => Math.abs(v)) || 0.05;
    const s = d3.scaleDiverging(t => d3.interpolateRgbBasis([theme.palette.diverging.low, theme.palette.diverging.mid, theme.palette.diverging.high])(t)).domain([-m, 0, m]);
    return Object.assign(s, { label: v => `${v >= 0 ? "+" : "−"}${Math.abs(v * 100).toFixed(1)} pp` });
  }
  const [lo, hi] = d3.extent(vals);
  const s = d3.scaleSequential(d3.interpolateRgb(theme.palette.sequential.low, theme.palette.sequential.high)).domain([lo - 0.02, hi]);
  return Object.assign(s, { label: v => pct(v, 0) });
}

/* ---------- controls ---------- */

function buildControls(container, state, data, onChange) {
  const wrap = append(container, "div", "chart-controls");
  const syncs = [["Colour", "measure", MEASURES], ["Risk", "risk", RISKS], ["Gender", "gender", GENDERS]].map(([label, key, choices]) => {
    const row = append(wrap, "div", "filter-row");
    row.setAttribute("role", "group");
    row.setAttribute("aria-label", label);
    append(row, "span", "filter-label").textContent = label;
    const buttons = choices.map(([value, text]) => {
      const b = append(row, "button", "filter-button");
      b.type = "button";
      b.textContent = text;
      b.addEventListener("click", () => { state[key] = value; if (key === "gender") state.player = ""; onChange(); });
      return [value, b];
    });
    return () => buttons.forEach(([value, b]) => b.setAttribute("aria-pressed", String(state[key] === value)));
  });
  const row = append(wrap, "div", "filter-row");
  const label = append(row, "label", "chart-select-label");
  append(label, "span", "filter-label").textContent = "Find player";
  const select = append(label, "select", "chart-select");
  select.addEventListener("change", () => { state.player = select.value; onChange(); });
  syncs.push(() => {
    const ps = playersIn(data, state.gender).sort((a, b) => a.player.localeCompare(b.player));
    select.innerHTML = `<option value="">None</option>` + ps.map(p => `<option>${esc(p.player)}</option>`).join("");
    select.value = state.player;
  });
  return () => syncs.forEach(s => s());
}

const playersIn = (data, gender) => data.players.filter(p => gender === "all" || p.gender === gender);

// The player's cell in the grid on screen: all-player quintiles, or their own gender's.
function playerCell(p, state) {
  const g = state.gender === "all" ? "" : "_g";
  const vq = p[`vq_${state.risk}${g}`], rq = p[`rq_${state.risk}${g}`];
  return vq && rq ? { vq, rq } : null;
}

/* ---------- heatmap ---------- */

function drawHeatmap({ d3, theme, tooltip, plot, data, state, colour, compact }) {
  const Q = data.facets.quintiles;
  const avail = Math.max(theme.size.minWidth, plot.clientWidth || 640);
  const m = compact ? { left: 6, right: 6, top: 6, bottom: 6 } : { left: 92, right: 12, top: 10, bottom: 70 };
  const side = Math.min(avail - m.left - m.right, compact ? 260 : 520);
  const width = side + m.left + m.right, height = side + m.top + m.bottom;
  const svg = d3.select(plot).append("svg").attr("viewBox", `0 0 ${width} ${height}`).attr("role", "img")
    .attr("aria-label", "Heatmap of high-pressure performance by tactical variation and risk quintile");
  const hatch = theme.addMaskedPattern(svg);

  const x = d3.scaleBand().domain(d3.range(1, Q + 1)).range([m.left, m.left + side]).padding(0.04);
  const y = d3.scaleBand().domain(d3.range(1, Q + 1)).range([m.top + side, m.top]).padding(0.04);
  const cells = data.cells.filter(c => c.gender === state.gender && c.risk === state.risk);
  const edges = data.edges.find(e => e.gender === state.gender && e.risk === state.risk);
  const range = (arr, q, f) => `${f(arr[2 * (q - 1)])}–${f(arr[2 * (q - 1) + 1])}`;
  const f2 = v => v.toFixed(2);

  const g = svg.append("g").selectAll("g").data(cells).join("g");
  g.append("rect").attr("x", c => x(c.vq)).attr("y", c => y(c.rq)).attr("width", x.bandwidth()).attr("height", y.bandwidth())
    .attr("fill", c => c[state.measure] == null ? theme.color.grid : colour(c[state.measure]));
  g.filter(c => c.masked).append("rect").attr("x", c => x(c.vq)).attr("y", c => y(c.rq))
    .attr("width", x.bandwidth()).attr("height", y.bandwidth()).attr("fill", hatch).attr("fill-opacity", 0.75);
  if (!compact) {
    const ink = c => c[state.measure] != null && !c.masked && d3.hsl(colour(c[state.measure])).l < 0.55 ? theme.color.surface : theme.color.ink;
    g.append("text").attr("x", c => x(c.vq) + x.bandwidth() / 2).attr("y", c => y(c.rq) + y.bandwidth() / 2 - 2)
      .attr("text-anchor", "middle").attr("font-size", side < 380 ? 11 : 13).attr("font-weight", 600).attr("fill", ink)
      .text(c => c[state.measure] == null ? "—" : colour.label(c[state.measure]));
    g.append("text").attr("x", c => x(c.vq) + x.bandwidth() / 2).attr("y", c => y(c.rq) + y.bandwidth() / 2 + 14)
      .attr("text-anchor", "middle").attr("font-size", 10).attr("fill", ink).text(c => `n=${c.n_players}`);
  }
  // A one-player cell has no spread to resample, so its "CI" would be a single point: say so instead.
  const ciText = (c, lo, hi, f) => c.n_players < 2 ? "(no CI: 1 player)" : `[${f(lo)}, ${f(hi)}]`;
  tooltip.attach(g, c => [`Variation Q${c.vq} · risk Q${c.rq}`, [
    ["Vs own baseline", c.diff == null ? "—" : `${colourLabelDiff(c.diff)} ${ciText(c, c.diff_ci[0], c.diff_ci[1], colourLabelDiff)}`],
    ["High-pressure win rate", c.hp_win == null ? "—" : `${pct(c.hp_win, 1)} ${ciText(c, c.hp_win_ci[0], c.hp_win_ci[1], v => pct(v, 1))}`],
    ["Players", num(c.n_players)],
    ["High-pressure points", num(c.n_hp_points)],
    ["Variation range", range(edges.variation, c.vq, f2)],
    ["Risk range", range(edges.risk_values, c.rq, f2)],
    ...(c.masked ? [["Note", "masked (< 30 high-pressure points)"]] : [])]]);

  const hp = state.player && playersIn(data, state.gender).find(p => p.player === state.player);
  const hc = hp && playerCell(hp, state);
  if (hc) {
    svg.append("rect").attr("x", x(hc.vq) - 1).attr("y", y(hc.rq) - 1).attr("width", x.bandwidth() + 2).attr("height", y.bandwidth() + 2)
      .attr("fill", "none").attr("stroke", theme.color.ink).attr("stroke-width", 3).attr("pointer-events", "none");
  }
  if (compact) return;

  // Axes: quintile number plus its value range, so "Q1" is never read as an absolute level.
  const xt = svg.append("g").selectAll("text").data(d3.range(1, Q + 1)).join("text").attr("class", "tick").attr("text-anchor", "middle");
  xt.append("tspan").attr("x", q => x(q) + x.bandwidth() / 2).attr("y", m.top + side + 14).text(q => `Q${q}`);
  xt.append("tspan").attr("x", q => x(q) + x.bandwidth() / 2).attr("dy", "1.2em").text(q => range(edges.variation, q, f2));
  svg.append("text").attr("class", "axis-title").attr("text-anchor", "middle").attr("x", m.left + side / 2).attr("y", m.top + side + 52)
    .text("Tactical variation on high-pressure points (quintile, low → high)");
  const yt = svg.append("g").selectAll("text").data(d3.range(1, Q + 1)).join("text").attr("class", "tick").attr("text-anchor", "end");
  yt.append("tspan").attr("x", m.left - 6).attr("y", q => y(q) + y.bandwidth() / 2 - 2).text(q => q === 1 ? "Q1 safest" : q === Q ? `Q${Q} riskiest` : `Q${q}`);
  yt.append("tspan").attr("x", m.left - 6).attr("dy", "1.2em").text(q => range(edges.risk_values, q, f2));
  svg.append("text").attr("class", "axis-title").attr("text-anchor", "middle")
    .attr("transform", `translate(12,${m.top + side / 2}) rotate(-90)`).text(RISK_AXIS[state.risk]);
  if (hc) svg.append("text").attr("class", "point-label").attr("x", x(hc.vq) + x.bandwidth() / 2).attr("y", y(hc.rq) + 12)
    .attr("text-anchor", "middle").text(hp.player);
}

const colourLabelDiff = v => v == null ? "—" : `${v >= 0 ? "+" : "−"}${Math.abs(v * 100).toFixed(1)} pp`;

/* ---------- text ---------- */

function legendHTML(d3, colour, measure) {
  const [a, b] = [colour.domain()[0], colour.domain().at(-1)];
  const stops = d3.range(0, 1.01, 0.1).map(t => colour(a + t * (b - a))).join(",");
  const what = measure === "diff" ? "Mean of (high-pressure win rate − own role-adjusted baseline)" : "Mean high-pressure win rate";
  return `<span>${what}: ${colour.label(a)} <i class="swatch" style="width:120px;background:linear-gradient(90deg,${stops})"></i> ${colour.label(b)}</span>` +
    `<span><i class="swatch masked-swatch"></i>Masked: &lt; 30 high-pressure points</span>` +
    `<span>n = players in the cell · hover for the 95% CI</span>`;
}

function noteText(data, state) {
  const mm = data.meta;
  const n = playersIn(data, state.gender).filter(p => p.variation != null && p[`risk_${state.risk}`] != null).length;
  return `Sample ${mm.sample}: ${mm.description}, ${mm.period}, ${num(mm.matches)} matches; ${num(n)} players with ≥ ${mm.min_hp} ` +
    `high-pressure points, pooled over their charted matches. In charted matches. High pressure = ${mm.high_pressure}. ` +
    `Variation = ${mm.variation}. Risk = ${state.risk === "main" ? mm.risk_main : mm.risk_alt}. Baseline = ${mm.baseline}. ` +
    `Quintiles within the selected gender. Cell = unweighted mean over its players; CI: ${mm.ci_method}.`;
}

const esc = s => String(s).replace(/[&<>"]/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[ch]));

function append(parent, tag, className) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  parent.append(el);
  return el;
}
