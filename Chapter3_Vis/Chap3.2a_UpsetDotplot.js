// Figure 3.4 (formerly 3.2a) — upset winners vs typical winners. Main view: one difference per indicator,
// upset winners − winners of evenly ranked matches (delta_ref), with its bootstrap CI, a ±2 pp "negligible" band
// and the Holm-adjusted p for any interval that excludes 0. "Show all comparisons" brings back the three groups
// and Δ vs non-upsets. Neutral greys only; filled = CI excludes 0. Reads pre-aggregated JSON only.

import { num } from "../Shared_Vis/format.js";

// Produced by src/ch3_upsets.py; fields in Data/processed/ch3/upset_dotplot.md.
const DATA = "Data/processed/ch3/upset_dotplot.json";

export const meta = {
  id: "Chap3.2a",
  title: "The underdog's tactical edge",
  takeaway: "Upset winners look like ordinary winners, with slightly narrower margins.",
  data: [DATA]
};

const GENDERS = [["all", "All"], ["M", "Men"], ["W", "Women"]];
const SCOPES = [["all", "All rounds"], ["late", "R16 onward"]];
const VIEWS = [["delta_ref", "Upset − typical winners"], ["groups", "Three groups"], ["delta", "Δ vs non-upsets"]];
// Differences inside ±NEGLIGIBLE_PP are treated as practically negligible (fix.md 3.4 ②); edit here.
const NEGLIGIBLE_PP = 2;
const HOLM_ALPHA = 0.05;
const DURATION = 300;
const states = new WeakMap();

export async function render(container, ctx) {
  const { d3, theme, tooltip, loadJSON, options = {} } = ctx;
  const compact = Boolean(options.compact);
  const data = await loadJSON(DATA);

  const state = states.get(container) ?? { gender: "all", scope: "all", view: "delta_ref", all: false };
  states.set(container, state);
  if (compact) Object.assign(state, { gender: "all", scope: "all", view: "delta_ref" });
  const style = {
    // Neutral greys only: no blue/orange, since these groups are not server/returner roles (fix.md ②).
    delta_ref: { color: theme.role.neutral, symbol: "circle", label: "Upset winners − typical winners" },
    delta: { color: theme.role.neutral, symbol: "circle", label: "Δ vs non-upsets" },
    upset: { color: theme.role.accent, fill: true, symbol: "circle", label: "Upsets: underdog − favourite" },
    comparison: { color: theme.role.neutral, fill: false, symbol: "circle", label: "Non-upsets, same gap: underdog − favourite" },
    reference: { color: theme.color.ink2, fill: true, symbol: "diamond", label: "Evenly ranked: winner − loser (reference)" }
  };

  container.replaceChildren();
  const sync = compact ? null : buildControls(container, state, () => update(true));
  if (compact) state.all = false;
  const takeaway = compact ? null : append(container, "p", "chart-takeaway");
  const legend = compact ? null : append(container, "div", "figure-legend");
  const plot = append(container, "div", "chart-plot");
  const note = compact ? null : append(container, "p", "data-note");
  const chart = buildChart({ d3, theme, tooltip, plot, data, compact, style });
  update(false);

  function update(animate) {
    const rows = data.indicators.map(ind => ({ ind, row: data.rows.find(r => r.indicator === ind.key &&
      r.gender === state.gender && r.scope === state.scope) }));
    chart.draw(rows, state, animate);
    if (compact) return;
    sync();
    legend.innerHTML = legendHTML(theme, style, state, rows);
    takeaway.textContent = takeawayText(data, rows, state);
    note.textContent = noteText(data, state);
  }
}

/* ---------- controls ---------- */

function buildControls(container, state, onChange) {
  const wrap = append(container, "div", "chart-controls");
  const segment = (label, key, choices) => {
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
    return { row, sync: () => buttons.forEach(([value, b]) => b.setAttribute("aria-pressed", String(state[key] === value))) };
  };
  const g = segment("Gender", "gender", GENDERS), r = segment("Rounds", "scope", SCOPES);
  const trow = append(wrap, "div", "filter-row");
  append(trow, "span", "filter-label").textContent = "More";
  const toggle = append(trow, "button", "filter-button");
  toggle.type = "button";
  toggle.textContent = "Show all comparisons";
  toggle.addEventListener("click", () => { state.all = !state.all; if (!state.all) state.view = "delta_ref"; onChange(); });
  const v = segment("View", "view", VIEWS);
  return () => {
    [g, r, v].forEach(x => x.sync());
    toggle.setAttribute("aria-pressed", String(state.all));
    v.row.style.display = state.all ? "" : "none";   // .filter-row's display:flex would override [hidden]
  };
}

/* ---------- chart ---------- */

function buildChart({ d3, theme, tooltip, plot, data, compact, style }) {
  const width = Math.max(theme.size.minWidth, plot.clientWidth || 680);
  const labelW = compact ? 110 : Math.min(240, width * 0.36);
  const rowH = compact ? 13 : 26, famH = compact ? 0 : 22, top = compact ? 6 : 26;
  const families = [...new Set(data.indicators.map(i => i.family))];
  const height = top + data.indicators.length * rowH + families.length * famH + (compact ? 18 : 44);
  const svg = d3.select(plot).append("svg").attr("viewBox", `0 0 ${width} ${height}`).attr("role", "img")
    .attr("aria-label", "Dot plot of indicator differences in upsets, non-upsets and evenly ranked matches");
  const hatch = theme.addMaskedPattern(svg);
  const x = d3.scaleLinear().range([labelW, width - 14]);

  // Row positions: family header, then its indicators.
  let y = top;
  const pos = {};
  const famY = {};
  families.forEach(f => {
    famY[f] = y;
    y += famH;
    data.indicators.filter(i => i.family === f).forEach(i => { pos[i.key] = y; y += rowH; });
  });
  const base = y;

  const gBand = svg.append("g"), gMask = svg.append("g"), gGrid = svg.append("g"), gZero = svg.append("line"),
    gRows = svg.append("g"), gNotes = svg.append("g");
  if (!compact) {
    families.forEach(f => svg.append("text").attr("class", "panel-title").attr("x", 0).attr("y", famY[f] + famH - 7).text(f));
    data.indicators.forEach(i => svg.append("text").attr("class", "tick row-label").attr("x", labelW - 10)
      .attr("y", pos[i.key] + rowH / 2).attr("dy", "0.32em").attr("text-anchor", "end").style("fill", theme.color.ink2).text(i.label));
  }
  const xTitle = svg.append("text").attr("class", "axis-title").attr("x", (labelW + width - 14) / 2).attr("y", height - 8)
    .attr("text-anchor", "middle");
  const OFFSETS = { upset: -6, comparison: 0, reference: 6 };

  function draw(rows, state, animate) {
    const t = svg.transition().duration(animate ? DURATION : 0);
    const marks = rows.flatMap(({ ind, row }) => {
      if (!row) return [];
      if (state.view === "groups") {
        return ["upset", "comparison", "reference"].map(g => ({ key: `${ind.key}|${g}`, ind, row, g, ...row.groups[g] }))
          .filter(d => d.mean != null);
      }
      const v = row[state.view];
      return v.mean == null ? [] : [{ key: `${ind.key}|${state.view}`, ind, row, g: state.view, ...v }];
    });
    const lo = d3.min(marks, d => d.ci_low) ?? -1, hi = d3.max(marks, d => d.ci_high) ?? 1;
    const diff = state.view !== "groups";
    x.domain([Math.min(lo, diff ? -NEGLIGIBLE_PP : 0), Math.max(hi, diff ? NEGLIGIBLE_PP : 0)]).nice();
    // ±NEGLIGIBLE_PP band: differences inside it are too small to matter in practice, significant or not.
    gBand.selectAll("*").remove();
    if (diff) {
      gBand.append("rect").attr("x", x(-NEGLIGIBLE_PP)).attr("width", x(NEGLIGIBLE_PP) - x(-NEGLIGIBLE_PP))
        .attr("y", top).attr("height", base - top).attr("fill", theme.role.neutralLight).attr("fill-opacity", 0.3);
      if (!compact) gBand.append("text").attr("class", "tick").attr("x", x(0)).attr("y", top - 6).attr("text-anchor", "middle")
        .text(`±${NEGLIGIBLE_PP} pp: practically negligible`);
    }

    const ticks = x.ticks(6);
    gGrid.selectAll("line").data(ticks, d => d).join("line").attr("class", "grid-line").attr("y1", top).attr("y2", base)
      .transition(t).attr("x1", d => x(d)).attr("x2", d => x(d));
    gGrid.selectAll("text").data(ticks, d => d).join("text").attr("class", "tick").attr("text-anchor", "middle")
      .attr("y", base + 14).text(d => `${d > 0 ? "+" : ""}${d}`).transition(t).attr("x", d => x(d));
    gZero.attr("stroke", theme.color.ink).attr("y1", top).attr("y2", base).transition(t).attr("x1", x(0)).attr("x2", x(0));
    xTitle.text(state.view === "groups" ? "Difference between the two players (percentage points)"
      : state.view === "delta" ? "Δ = upsets − non-upsets (percentage points)"
      : "Upset winners − winners of evenly ranked matches (percentage points)");

    // Masked rows (n < 30 upsets) get a hatched background; they are shown, not dropped.
    gMask.selectAll("rect").data(rows.filter(r => r.row?.masked), r => r.ind.key).join("rect")
      .attr("x", labelW).attr("width", width - 14 - labelW).attr("y", r => pos[r.ind.key] + 2).attr("height", rowH - 4)
      .attr("fill", hatch).attr("opacity", 0.35);

    const dy = d => pos[d.ind.key] + rowH / 2 + (state.view === "groups" && !compact ? OFFSETS[d.g] : 0);
    const st = d => style[d.g] ?? { color: theme.color.ink, fill: true, symbol: "circle" };
    const g = gRows.selectAll("g.mark").data(marks, d => d.key).join(enter => {
      const e = enter.append("g").attr("class", "mark");
      e.append("line").attr("stroke-width", 1.4);
      e.append("path");
      return e;
    });
    g.select("line").attr("stroke", d => st(d).color).transition(t)
      .attr("x1", d => x(d.ci_low)).attr("x2", d => x(d.ci_high)).attr("y1", dy).attr("y2", dy);
    // Groups view keeps its own fills; difference views: filled = CI excludes 0 (book rule).
    const sig = d => d.ci_low > 0 || d.ci_high < 0;
    const filled = d => state.view === "groups" ? st(d).fill : sig(d);
    g.select("path").attr("d", d => d3.symbol(st(d).symbol === "diamond" ? d3.symbolDiamond : d3.symbolCircle, compact ? 20 : 38)())
      .attr("fill", d => filled(d) ? st(d).color : theme.color.surface).attr("stroke", d => st(d).color).attr("stroke-width", 1.4)
      .transition(t).attr("transform", d => `translate(${x(d.mean)},${dy(d)})`);
    // fix.md 3.4 ③: every interval that excludes 0 gets its value and Holm-adjusted p written beside it.
    gNotes.selectAll("*").remove();
    if (state.view === "delta_ref" && !compact) marks.filter(sig).forEach(d => {
      const ph = d.row.delta_ref.p_holm;
      // Two short lines to the right of the interval, inside the plot (never over the row labels).
      const lines = [`${sign(d.mean)} pp, Holm-adjusted p = ${ph == null ? "—" : ph.toFixed(2)}`,
        ph != null && ph >= HOLM_ALPHA ? "n.s. after Holm (14 indicators)" : "significant after Holm (14 indicators)"];
      const t = gNotes.append("text").attr("class", "point-label").style("font-size", "10px").attr("y", dy(d))
        .attr("x", x(Math.max(d.ci_high, NEGLIGIBLE_PP)) + 8).attr("text-anchor", "start");
      lines.forEach((l, i) => t.append("tspan").attr("x", x(Math.max(d.ci_high, NEGLIGIBLE_PP)) + 8).attr("dy", i ? "1.15em" : "-0.25em").text(l));
    });
    tooltip.attach(g, d => [d.ind.label, [
      ["Upsets", fmtG(d.row.groups.upset)], ["Non-upsets", fmtG(d.row.groups.comparison)], ["Reference", fmtG(d.row.groups.reference)],
      ["Δ vs non-upsets", fmtD(d.row.delta)], ["Upset − typical winners", fmtD(d.row.delta_ref)],
      ["p (Welch) / Holm-adjusted", d.row.delta_ref.p == null ? "—" : `${d.row.delta_ref.p.toFixed(3)} / ${d.row.delta_ref.p_holm.toFixed(3)}`],
      ...(d.row.masked ? [["Note", "masked: fewer than 30 upsets"]] : [])]]);
  }

  return { draw };
}

const sign = v => `${v > 0 ? "+" : ""}${v.toFixed(1)}`;
const fmtG = g => g.mean == null ? "—" : `${sign(g.mean)} pp [${sign(g.ci_low)}, ${sign(g.ci_high)}], n = ${g.n}`;
const fmtD = d => d.mean == null ? "—" : `${sign(d.mean)} pp [${sign(d.ci_low)}, ${sign(d.ci_high)}]`;

/* ---------- text ---------- */

// String assembly from the JSON only.
function takeawayText(data, rows, state) {
  const n = data.meta.groups[`${state.scope}|${state.gender}`];
  const ok = rows.filter(r => r.row?.delta_ref.mean != null);
  const inside = ok.filter(r => Math.abs(r.row.delta_ref.mean) <= NEGLIGIBLE_PP).length;
  const clear = ok.filter(r => r.row.delta_ref.ci_low > 0 || r.row.delta_ref.ci_high < 0);
  const holm = ok.filter(r => r.row.delta_ref.p_holm != null && r.row.delta_ref.p_holm < HOLM_ALPHA);
  const flag = n.upset < 30 ? ` Only ${n.upset} upsets here, so intervals are wide.` : "";
  const odd = clear.length
    ? `only ${clear.map(r => `${r.ind.label.toLowerCase()} (${sign(r.row.delta_ref.mean)} pp)`).join(", ")} has an interval excluding 0, ` +
      (holm.length ? `and ${holm.length} survive Holm correction` : "and none survives Holm correction for 14 indicators")
    : "no interval excludes 0";
  return `Upset winners win the way all winners do: compared with the winners of ${n.reference} evenly ranked matches, ` +
    `${inside} of ${ok.length} indicators differ by less than ${NEGLIGIBLE_PP} pp in the ${n.upset} upsets; ${odd}.${flag}`;
}

function noteText(data, state) {
  const mm = data.meta, n = mm.groups[`${state.scope}|${state.gender}`];
  return `Sample ${mm.sample}: ${mm.description}, ${mm.period}; rank gap threshold ${mm.gap_threshold}. Matches in this view: ` +
    `${n.upset} upsets, ${n.comparison} non-upsets, ${n.reference} evenly ranked (median rank gaps over all rounds: ` +
    `${mm.median_gap.upset}, ${mm.median_gap.comparison}, ${mm.median_gap.reference}). ${mm.definitions}. Upsets are selected on the underdog winning, ` +
    `so their indicators lean the winner's way; "Δ vs typical winners" separates a tactical edge from the fact of winning. ` +
    `Units: ${mm.units}. CIs: ${mm.ci_method}. ${mm.p_method}. ${state.scope === "late" ? "R16 onward includes the Tour Finals round robin. " : ""}In charted matches only.`;
}

function legendHTML(theme, style, state, rows) {
  const icon = (s, c, fill) => `<svg width="20" height="12" viewBox="-10 -6 20 12" aria-hidden="true"><path d="M-9 0H9" stroke="${c}" stroke-width="1.4"/><path d="${
    s === "diamond" ? "M0,-4.5L4.5,0L0,4.5L-4.5,0Z" : "M-3.5,0A3.5,3.5 0 1,0 3.5,0A3.5,3.5 0 1,0 -3.5,0"}" fill="${fill ? c : theme.color.surface}" stroke="${c}" stroke-width="1.3"/></svg>`;
  const c = theme.role.neutral;
  const items = state.view === "groups"
    ? ["upset", "comparison", "reference"].map(k => `<span>${icon(style[k].symbol, style[k].color, style[k].fill)}${style[k].label}</span>`)
    : [`<span>${icon("circle", c, true)}CI excludes 0</span>`, `<span>${icon("circle", c, false)}CI includes 0</span>`,
       `<span><i class="swatch" style="background:${theme.role.neutralLight};opacity:0.5"></i>±${NEGLIGIBLE_PP} pp: practically negligible</span>`];
  items.push("<span>Lines: 95% bootstrap CI (matches resampled within each group)</span>");
  if (rows.some(r => r.row?.masked)) items.push(`<span><i class="swatch masked-swatch"></i>Fewer than 30 upsets</span>`);
  return items.join("");
}

function append(parent, tag, className) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  parent.append(el);
  return el;
}
