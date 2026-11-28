// Figure 3.2 (formerly 2.1c) and Appendix A9 — shot sequences before winners. One module, two panels
// chosen by ctx.options.panel:
//  "matrix" (3.2): setup → finish matrix, a player's shot (row) and the same player's next shot (column);
//     colour = lift (conversion ÷ the finish column's average, diverging around 1) or raw conversion; dot area =
//     how often the pair was played. Below: the highest-lift three-shot endings.
//  "sankey" (A9): one case match, serve → return → 3rd → 4th → 5th+ → outcome; links coloured by the share of
//     those points the server won. Reads pre-aggregated JSON only; lift and its CI come from the JSON.

import { pct, ci, num } from "../Shared_Vis/format.js";
// Shot-class identity colours live in palette.js (shotClass), shared with Appendix A4's shot types.
import { shotClass as NODE_COLOR } from "../Shared_Vis/palette.js";

// Produced by src/ch2_shot_sequences.py; fields in Data/processed/ch2/shot_adjacency.md.
const DATA = "Data/processed/ch2/shot_adjacency.json";
const CASES = "Data/processed/shared/case_matches.csv";
const SANKEY_URL = "https://cdn.jsdelivr.net/npm/d3-sankey@0.12.3/+esm";
const sankeyFile = id => `Data/processed/ch2/sankey_${id}.json`;

export const meta = {
  id: "Chap2.1c",
  title: "Shot sequences before winners",
  takeaway: "Most rally winners come from a forehand after the serve or a short reply.",
  // The Sankey files (one per case match) are documented in shot_adjacency.md.
  data: [DATA]
};

const GENDERS = [["all", "All"], ["M", "Men"], ["W", "Women"]];
const SURFACES = [["all", "All"], ["Hard", "Hard"], ["Clay", "Clay"], ["Grass", "Grass"]];
const METRICS = [["lift", "Lift (vs the finish's average)"], ["conversion", "Conversion to a winner"]];
const LIFT_MAX = 4;   // colour clamps at ×4 and ×¼: a few cells reach ×30 on small counts
const states = new WeakMap();
let sankeyModule = null;

export async function render(container, ctx) {
  const { d3, theme, tooltip, loadJSON, loadCSV, options = {} } = ctx;
  const compact = Boolean(options.compact);
  const panel = options.panel ?? "matrix";
  if (panel === "sankey") return renderSankeyPanel(container, ctx);
  const data = await loadJSON(DATA);

  const state = states.get(container) ?? { gender: "all", surface: "all", metric: "lift" };
  states.set(container, state);
  if (compact) Object.assign(state, { gender: "all", surface: "all", metric: "lift" });

  container.replaceChildren();
  const sync = compact ? null : buildControls(container, state, () => update());
  const takeaway = compact ? null : append(container, "p", "chart-takeaway");
  const legendA = compact ? null : append(container, "div", "figure-legend");
  const plotA = append(container, "div", "chart-plot");
  const tops = compact ? null : append(container, "div", "seq-table");
  const noteA = compact ? null : append(container, "p", "data-note");
  const matrix = buildMatrix({ d3, theme, tooltip, plot: plotA, data, compact });

  update();

  function update() {
    const cells = data.cells.filter(c => c.gender === state.gender && c.surface === state.surface);
    matrix.draw(cells, state.metric);
    if (compact) return;
    sync();
    legendA.innerHTML = matrix.legend(state.metric);
    takeaway.textContent = takeawayText(data, state);
    tops.innerHTML = topTable(data.top_lift.filter(t => t.gender === state.gender), state);
    noteA.textContent = noteText(data, state);
  }
}

// Appendix A9: the case-match Sankey (moved out of 3.2; the prologue already replays the final).
async function renderSankeyPanel(container, ctx) {
  const { d3, theme, tooltip, loadJSON, loadCSV } = ctx;
  const cases = await loadCSV(CASES);
  const state = states.get(container) ?? { caseId: cases[0]?.match_id };
  states.set(container, state);
  container.replaceChildren();
  const row = filterRow(append(container, "div", "chart-controls"), "Case match");
  const select = append(row, "select", "chart-select");
  cases.forEach(c => { const o = append(select, "option"); o.value = c.match_id; o.textContent = c.label; });
  select.value = state.caseId;
  select.addEventListener("change", () => { state.caseId = select.value; drawSankey(); });
  const legendB = append(container, "div", "figure-legend");
  const plotB = append(container, "div", "chart-plot");
  const noteB = append(container, "p", "data-note");
  await drawSankey();

  async function drawSankey() {
    plotB.innerHTML = `<div class="chart-status">Loading…</div>`;
    try {
      sankeyModule ??= await import(SANKEY_URL);
      const sk = await loadJSON(sankeyFile(state.caseId));
      plotB.replaceChildren();
      drawSankeyChart({ d3, theme, tooltip, plot: plotB, sk, sankeyModule });
      legendB.innerHTML = sankeyLegend(d3, theme);
      noteB.textContent = `Sample C: ${sk.label}, ${num(sk.points)} points (${num(sk.excluded_points)} without a codable ` +
        `outcome excluded). 5th+ shows the class of the point's last shot. Winner includes aces and unreturnable serves; ` +
        `unforced error includes double faults. One match, so no confidence intervals. In charted matches only.`;
    } catch (error) {
      plotB.innerHTML = `<div class="chart-status error">Sankey could not be drawn: ${error.message}</div>`;
    }
  }
}

/* ---------- controls ---------- */

function buildControls(container, state, onChange) {
  const wrap = append(container, "div", "chart-controls");
  const syncs = [["Gender", "gender", GENDERS], ["Surface", "surface", SURFACES], ["Colour", "metric", METRICS]]
    .map(([label, key, choices]) => {
      const row = filterRow(wrap, label);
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

function filterRow(parent, label) {
  const row = append(parent, "div", "filter-row");
  row.setAttribute("role", "group");
  row.setAttribute("aria-label", label);
  append(row, "span", "filter-label").textContent = label;
  return row;
}

/* ---------- (a) matrix ---------- */

function buildMatrix({ d3, theme, tooltip, plot, data, compact }) {
  const rows = data.classes;
  const cols = data.classes.filter(c => c !== "Serve");   // a finish (shot k+2) is never a serve
  const width = Math.max(theme.size.minWidth, plot.clientWidth || 680);
  const labelW = compact ? 0 : 104, top = compact ? 4 : 92;
  const cell = Math.max(10, Math.min(34, (width - labelW - 8) / cols.length));
  const height = top + cell * rows.length + 8;
  const svg = d3.select(plot).append("svg").attr("viewBox", `0 0 ${width} ${height}`).attr("role", "img")
    .attr("aria-label", "Matrix of setup shot by finishing shot, coloured by conversion to a winner");
  const hatch = theme.addMaskedPattern(svg);
  const x = d3.scaleBand().domain(cols).range([labelW, labelW + cell * cols.length]);
  const y = d3.scaleBand().domain(rows).range([top, top + cell * rows.length]);

  if (!compact) {
    svg.append("text").attr("class", "panel-title").attr("x", 0).attr("y", 12)
      .text("(a) Setup shot → the same player's next shot");
    svg.append("g").selectAll("text").data(rows).join("text").attr("class", "tick row-label")
      .attr("data-row", d => d).attr("x", labelW - 6).attr("y", d => y(d) + cell / 2).attr("dy", "0.32em")
      .attr("text-anchor", "end").text(d => d);
    svg.append("g").selectAll("text").data(cols).join("text").attr("class", "tick col-label")
      .attr("data-col", d => d)
      .attr("transform", d => `translate(${x(d) + cell / 2},${top - 6}) rotate(-50)`).text(d => d);
    svg.append("text").attr("class", "axis-title").attr("x", labelW - 6).attr("y", top - 6).attr("text-anchor", "end")
      .text("setup ↓  finish →");
  }
  // Light grid so empty pairs (never played) read as empty, not as zero.
  svg.append("g").selectAll("rect").data(d3.cross(rows, cols)).join("rect")
    .attr("x", d => x(d[1])).attr("y", d => y(d[0])).attr("width", cell).attr("height", cell)
    .attr("fill", "none").attr("stroke", theme.color.grid);
  const gCells = svg.append("g");
  const r = d3.scaleSqrt().range([0, cell / 2 - 1.5]);
  let color = null;

  function draw(cells, metric) {
    const div = theme.palette.diverging;
    if (metric === "lift") {
      // Log scale so ×2 and ×½ sit equally far from 1; clamped so a few small-count ×30 cells do not wash it out.
      color = d3.scaleDivergingLog(d3.interpolateRgbBasis([div.low, div.mid, div.high]))
        .domain([1 / LIFT_MAX, 1, LIFT_MAX]).clamp(true);
    } else {
      const max = d3.max(cells.filter(c => !c.masked), c => c.conversion) || 1;
      // Square-root scale: net finishes convert far more often and would wash out the groundstroke patterns.
      color = d3.scaleSequentialSqrt(d3.interpolateRgb(theme.palette.sequential.low, theme.palette.sequential.high)).domain([0, max]);
    }
    // Dot area = how often the pair was played (fix.md 3.2 ②).
    r.domain([0, d3.max(cells, c => c.n) || 1]);
    // A lift of 0 (no winners) cannot sit on a log scale: it takes the low end, like any lift below ×¼.
    const fill = d => metric === "lift" ? color(Math.max(d.lift ?? 1, 1 / LIFT_MAX)) : color(d.conversion);
    gCells.selectAll("*").remove();
    gCells.selectAll("rect").data(cells.filter(d => d.masked)).join("rect").attr("class", "matrix-cell")
      .attr("x", d => x(d.to) + 1).attr("y", d => y(d.from) + 1).attr("width", cell - 2).attr("height", cell - 2).attr("fill", hatch);
    gCells.selectAll("circle").data(cells.filter(d => !d.masked)).join("circle").attr("class", "matrix-cell")
      .attr("cx", d => x(d.to) + cell / 2).attr("cy", d => y(d.from) + cell / 2).attr("r", d => Math.max(2.5, r(d.n)))
      .attr("fill", fill).attr("stroke", theme.color.ink3).attr("stroke-width", 0.4);
    const all = gCells.selectAll(".matrix-cell");
    tooltip.attach(all, d => [`${d.from} → (reply) → ${d.to}`, [
      ["Played", num(d.n)], ["Finish was a winner", `${num(d.winners)} (${pct(d.conversion, 1)} ${ci(d.ci_low, d.ci_high, 1)})`],
      ["Lift vs the finish's average", d.lift == null ? "—" : `×${d.lift.toFixed(2)} [×${d.lift_ci_low?.toFixed(2)}, ×${d.lift_ci_high?.toFixed(2)}]`],
      ["Share of all winners", pct(d.share_of_winners, 1)], ...(d.masked ? [["Note", "masked (n < 30)"]] : [])]]);
    all.on("mouseenter.link", (e, d) => mark(d)).on("mouseleave.link", () => mark(null));
  }

  function mark(d) {
    svg.selectAll(".row-label").classed("is-active", function () { return d && this.dataset.row === d.from; });
    svg.selectAll(".col-label").classed("is-active", function () { return d && this.dataset.col === d.to; });
  }

  function legend(metric) {
    const div = theme.palette.diverging;
    const sizes = [100, 1000, 10000].filter(v => v <= r.domain()[1]);
    const dot = v => `<svg width="${2 * r(v) + 4}" height="${2 * r(v) + 4}" aria-hidden="true"><circle cx="${r(v) + 2}" cy="${r(v) + 2}" r="${r(v)}" fill="none" stroke="${theme.color.ink3}"/></svg>`;
    const colourItem = metric === "lift"
      ? `<span><i class="swatch" style="width:72px;background:linear-gradient(90deg,${div.low},${div.mid},${div.high})"></i>Lift ×¼ → ×1 → ×${LIFT_MAX} (log scale, clamped): the finish converts less / as / more often than its average</span>`
      : `<span><i class="swatch" style="width:56px;background:linear-gradient(90deg,${d3.range(0, 1.01, 0.25).map(d3.interpolateRgb(theme.palette.sequential.low, theme.palette.sequential.high)).join(",")})"></i>${pct(color.domain()[0])} → ${pct(color.domain()[1], 1)}: share of times the finish was a winner (square-root scale)</span>`;
    return colourItem + `<span>${sizes.map(dot).join("")}Dot area: times played (${sizes.map(num).join(" / ")})</span>` +
      `<span><i class="swatch masked-swatch"></i>Masked: played &lt; 30 times</span>` +
      `<span><i class="swatch" style="border:1px solid ${theme.color.grid};background:none"></i>Never played</span>`;
  }

  return { draw, legend };
}

/* ---------- (b) Sankey ---------- */


function drawSankeyChart({ d3, theme, tooltip, plot, sk, sankeyModule }) {
  const { sankey, sankeyLinkHorizontal } = sankeyModule;
  const width = Math.max(theme.size.minWidth, plot.clientWidth || 680);
  const height = 420, top = 26, bottom = 8, labelRoom = 96;
  const svg = d3.select(plot).append("svg").attr("viewBox", `0 0 ${width} ${height}`).attr("role", "img")
    .attr("aria-label", `Sankey of ${sk.label}`);
  const colIndex = Object.fromEntries(sk.columns.map((c, i) => [c, i]));
  const graph = sankey().nodeId(d => d.id).nodeWidth(10).nodePadding(6)
    .nodeAlign(n => colIndex[n.column])          // fixed columns: shot order, not graph depth
    .extent([[2, top], [width - labelRoom, height - bottom]])({
      nodes: sk.nodes.map(d => ({ ...d })), links: sk.links.map(d => ({ ...d }))
    });

  // Column headers.
  const xs = d3.rollup(graph.nodes, v => d3.min(v, n => n.x0), n => n.column);
  svg.append("g").selectAll("text").data([...xs]).join("text").attr("class", "axis-title")
    .attr("x", d => d[1] + 5).attr("y", 12).attr("text-anchor", "middle").text(d => d[0]);

  const linkColor = d3.scaleLinear().domain([0, 0.5, 1]).range([theme.role.returner, theme.color.grid, theme.role.server]);
  const links = svg.append("g").attr("fill", "none").selectAll("path").data(graph.links).join("path")
    .attr("class", "sankey-link").attr("d", sankeyLinkHorizontal())
    .attr("stroke", d => linkColor(d.server_won / d.value)).attr("stroke-width", d => Math.max(1, d.width));
  tooltip.attach(links, d => [`${d.source.label} → ${d.target.label}`, [
    ["Points", num(d.value)], ["Won by the server", `${num(d.server_won)} (${pct(d.server_won / d.value)})`],
    ...Object.entries(d.won_by).map(([name, v]) => [`Won by ${name}`, num(v)])]]);
  links.attr("tabindex", null);

  const nodes = svg.append("g").selectAll("g").data(graph.nodes).join("g");
  nodes.append("rect").attr("x", d => d.x0).attr("y", d => d.y0).attr("width", d => d.x1 - d.x0)
    .attr("height", d => Math.max(1, d.y1 - d.y0))
    .attr("fill", d => d.column === "Serve" ? theme.color.ink2 : NODE_COLOR[d.label] ?? theme.color.ink3);
  nodes.append("text").attr("class", "tick sankey-label")
    .attr("x", d => d.x1 + 4).attr("y", d => (d.y0 + d.y1) / 2).attr("dy", "0.32em")
    .text(d => (d.y1 - d.y0) >= 9 ? `${d.label} ${d.value}` : "");
  tooltip.attach(nodes, d => [`${d.column}: ${d.label}`, [["Points", num(d.value)]]]);
  // Highlight the links touching a hovered node.
  nodes.on("mouseenter.link", (e, n) => {
    svg.classed("is-linking", true);
    links.classed("is-active", l => l.source === n || l.target === n);
  }).on("mouseleave.link", () => { svg.classed("is-linking", false); links.classed("is-active", false); });
}

function sankeyLegend(d3, theme) {
  const grad = [theme.role.returner, theme.color.grid, theme.role.server].join(",");
  const sw = (c, t) => `<span><i class="swatch" style="background:${c}"></i>${t}</span>`;
  return `<span><i class="swatch" style="width:56px;background:linear-gradient(90deg,${grad})"></i>Link colour: returner won all → server won all</span>` +
    Object.entries(NODE_COLOR).map(([k, c]) => sw(c, k)).join("") + sw(theme.color.ink2, "Serve");
}

/* ---------- text ---------- */

function sliceName({ gender, surface }) {
  const g = { all: "men and women", M: "men", W: "women" }[gender];
  return `${g}, ${surface === "all" ? "all surfaces" : surface.toLowerCase()}`;
}

// String assembly from the JSON only.
function takeawayText(data, state) {
  const h = data.headline.find(x => x.gender === state.gender && x.surface === state.surface);
  if (!h) return `No pattern with at least 50 winners stands out from its finish's average — ${sliceName(state)}.`;
  return `A few setups really do lead to winners: ${h.from} → ${h.to} finishes ${h.lift.toFixed(1)} times more often than usual ` +
    `[×${h.lift_ci_low.toFixed(1)}, ×${h.lift_ci_high.toFixed(1)}] — a winner ${pct(h.conversion)} of ${num(h.n)} times, against ` +
    `${pct(h.column_conversion, 1)} for all ${h.to} finishes — ${sliceName(state)}.`;
}

function topTable(rows, state) {
  if (!rows.length) return "";
  const g = { all: "men and women", M: "men", W: "women" }[state.gender];
  const lift = r => `×${r.lift.toFixed(1)} [×${r.lift_ci_low.toFixed(1)}, ×${r.lift_ci_high.toFixed(1)}]`;
  return `<p class="seq-caption">Three-shot endings with the highest lift (${g}, all surfaces; at least 20 winners, lift CI above 1): setup → opponent's reply → finish</p>
    <table><thead><tr><th class="l">Sequence</th><th>Played</th><th>Winners</th><th>Conversion (95% CI)</th><th>Lift (95% CI)</th><th>Pair played</th></tr></thead><tbody>
    ${rows.map(r => `<tr><td class="l">${r.setup} → ${r.reply} → <b>${r.finish}</b></td><td>${num(r.n)}</td><td>${num(r.winners)}</td>
      <td>${pct(r.conversion, 1)} ${ci(r.ci_low, r.ci_high, 1)}</td><td>${lift(r)}</td><td>${num(r.pair_n)}</td></tr>`).join("")}
    </tbody></table>
    <p class="seq-caption">High conversion often comes with few occurrences, and players choose these shots when they already have the upper hand
    (several endings follow an opponent's net approach). "Pair played" = the setup → finish cell of the matrix.</p>`;
}

function noteText(data, state) {
  const mm = data.meta;
  return `Sample ${mm.sample}: ${mm.description}, ${mm.period}, ${num(mm.matches)} matches, ${num(mm.pairs)} setup–finish pairs, ` +
    `${num(mm.rally_winners_with_setup)} rally winners with a setup shot. Pair: ${mm.pair_rule}. Direction: ${mm.direction_rule}. ` +
    `Lift: ${mm.lift}. Conversion: ${mm.ci_method}. Slice directions agree less well with MCP's own table (see documentation). In charted matches only.`;
}

function append(parent, tag, className) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  parent.append(el);
  return el;
}
