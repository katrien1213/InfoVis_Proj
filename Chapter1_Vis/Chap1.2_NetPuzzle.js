// Figure 2.2 (formerly 1.2a + 1.2b) — the net puzzle. Two panels on one shared tier axis:
// (a) how often players come to the net, (b) how often they win there (net points main, approach and volley
// points as light secondary bars). Gender is a facet row, never a colour. (c) below: the selection effect —
// approach shots come off balls that already favour the player (proxies from the opponent's previous ball).
// Reads pre-aggregated JSON only; every CI is the JSON's match-level cluster bootstrap.

import { pct, ci, num } from "../Shared_Vis/format.js";

// Produced by src/ch1_net_rate.py, src/ch1_volley_win_rate.py, src/ch1_net_selection.py; fields in the same-name .md.
const RATE = "Data/processed/ch1/net_rate_by_tier.json";
const WIN = "Data/processed/ch1/volley_win_rate.json";
const SELECTION = "Data/processed/ch1/net_selection.json";

export const meta = {
  id: "Chap1.2",
  title: "The net puzzle",
  takeaway: "Players win most of their net points, yet top players come in no more often: they pick their moment.",
  data: [RATE, WIN, SELECTION]
};

const GENDER_VIEWS = [["split", "Men and women"], ["all", "Pooled"]];
const SURFACES = [["all", "All"], ["Hard", "Hard"], ["Clay", "Clay"], ["Grass", "Grass"]];
const WIN_MEASURES = [
  { key: "net", label: "Net points (MCP NetPoints)", main: true },
  { key: "approach", label: "Approach points (MCP Approach)", main: false },
  { key: "volley", label: "Points with a volley (parsed shots)", main: false, outline: true }
];
const SEL_MEASURES = [
  { key: "prev_short", label: "Opponent's previous ball was short" },
  { key: "prev_defensive", label: "Opponent's previous ball was a slice, lob or drop" }
];
const states = new WeakMap();

export async function render(container, ctx) {
  const { d3, theme, tooltip, loadJSON, options = {} } = ctx;
  const compact = Boolean(options.compact);
  const [rate, win, sel] = await Promise.all([loadJSON(RATE), loadJSON(WIN), loadJSON(SELECTION)]);

  const state = states.get(container) ?? { gender: "split", surface: "all" };
  states.set(container, state);
  if (compact) Object.assign(state, { gender: "all", surface: "all" });

  container.replaceChildren();
  const sync = compact ? null : buildControls(container, state, () => update());
  const takeaway = compact ? null : append(container, "p", "chart-takeaway");
  const legend = compact ? null : append(container, "div", "figure-legend");
  const plot = append(container, "div", "chart-plot");
  const selText = compact ? null : append(container, "p", "chart-takeaway");
  const selPlot = compact ? null : append(container, "div", "chart-plot");
  const note = compact ? null : append(container, "p", "data-note");
  const width = Math.max(theme.size.minWidth, plot.clientWidth || 680);
  update();

  function update() {
    const genders = state.gender === "split" ? ["M", "W"] : ["all"];
    drawPanels({ d3, theme, tooltip, plot, rate, win, genders, surface: state.surface, width, compact });
    if (compact) return;
    sync();
    legend.innerHTML = legendHTML(theme, rate, win, state);
    takeaway.textContent = takeawayText(rate, win, state);
    selText.textContent = selectionText(sel, genders);
    drawSelection({ d3, theme, tooltip, plot: selPlot, sel, genders, width });
    note.textContent = noteText(rate, win, sel);
  }
}

/* ---------- controls ---------- */

function buildControls(container, state, onChange) {
  const wrap = append(container, "div", "chart-controls");
  const syncs = [["Gender", "gender", GENDER_VIEWS], ["Surface", "surface", SURFACES]].map(([label, key, choices]) => {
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

/* ---------- (a) net rate and (b) net win rate, one row per gender ---------- */

function drawPanels({ d3, theme, tooltip, plot, rate, win, genders, surface, width, compact }) {
  plot.replaceChildren();
  const tiers = rate.tiers;   // Top 10, 11–50, 51–100, >100: the shared axis of both panels
  const m = compact ? { top: 6, right: 6, bottom: 18, left: 6 } : { top: 34, right: 12, bottom: 50, left: 96 };
  const gap = compact ? 14 : 56;
  const panelW = (width - m.left - m.right - gap) / 2;
  const rowH = compact ? 120 : (genders.length > 1 ? 170 : 230), rowGap = compact ? 0 : 30;
  const height = m.top + genders.length * rowH + (genders.length - 1) * rowGap + m.bottom;
  const svg = d3.select(plot).append("svg").attr("viewBox", `0 0 ${width} ${height}`).attr("role", "img")
    .attr("aria-label", "Net approach rate and share of net points won, by ranking tier");
  const hatch = theme.addMaskedPattern(svg);
  const colour = theme.role.accent;

  const xa = d3.scaleBand().domain(tiers).range([m.left, m.left + panelW]).padding(0.3);
  const xb = d3.scaleBand().domain(tiers).range([m.left + panelW + gap, width - m.right]).paddingInner(0.2).paddingOuter(0.1);
  const xm = d3.scaleBand().domain(WIN_MEASURES.map(d => d.key)).range([0, xb.bandwidth()]).padding(0.1);
  // Fixed domains over every facet, so filters never rescale.
  const yaMax = Math.ceil(d3.max(rate.cells, c => c.ci_high) * 20) / 20;

  if (!compact) {
    svg.append("text").attr("class", "panel-title").attr("x", m.left).attr("y", 14).text("(a) How often players come to the net");
    svg.append("text").attr("class", "panel-title").attr("x", m.left + panelW + gap).attr("y", 14).text("(b) How often they win there");
  }

  genders.forEach((g, i) => {
    const top = m.top + i * (rowH + rowGap), base = top + rowH;
    const ya = d3.scaleLinear().domain([0, yaMax]).range([base, top]);
    const yb = d3.scaleLinear().domain([0, 1]).range([base, top]);
    const rowG = svg.append("g");
    if (!compact) {
      rowG.append("text").attr("class", "panel-title").attr("x", 0).attr("y", top + rowH / 2).attr("dy", "0.32em")
        .text({ M: "Men", W: "Women", all: "All" }[g]);
      gridY(rowG, ya, xa.range(), d => pct(d), 4);
      gridY(rowG, yb, xb.range(), d => pct(d), 4);
      if (i === genders.length - 1) {
        axisTitle(rowG, (xa.range()[0] + xa.range()[1]) / 2, base + 36, "Player's rank at the event");
        axisTitle(rowG, (xb.range()[0] + xb.range()[1]) / 2, base + 36, "Player's rank at the event");
      }
      rowG.append("text").attr("class", "tick").attr("x", xa.range()[0] - 8).attr("y", top - 8).attr("text-anchor", "end")
        .text("% of points");
      rowG.append("text").attr("class", "tick").attr("x", xb.range()[0] - 8).attr("y", top - 8).attr("text-anchor", "end")
        .text("% won");
      // 50% reference: winning half of the net points would mean no edge at all.
      rowG.append("line").attr("x1", xb.range()[0]).attr("x2", xb.range()[1]).attr("y1", yb(0.5)).attr("y2", yb(0.5))
        .attr("stroke", "var(--ink-2)").attr("stroke-dasharray", "3 3");
    }
    [xa, xb].forEach(x => {
      rowG.append("line").attr("class", "axis-line").attr("x1", x.range()[0]).attr("x2", x.range()[1]).attr("y1", base).attr("y2", base);
      rowG.append("g").selectAll("text").data(tiers).join("text").attr("class", "tick").attr("text-anchor", "middle")
        .attr("x", d => x(d) + x.bandwidth() / 2).attr("y", base + 14).style("font-size", compact ? "9px" : null).text(d => d);
    });

    // (a) net rate: mean of player-match rates, CI by match bootstrap
    const aCells = tiers.map(t => rate.cells.find(c => c.gender === g && c.surface === surface && c.tier === t)).filter(Boolean);
    const aBars = rowG.append("g").selectAll("rect").data(aCells).join("rect").attr("class", "mark")
      .attr("x", d => xa(d.tier)).attr("width", xa.bandwidth()).attr("y", d => ya(d.mean)).attr("height", d => base - ya(d.mean))
      .attr("fill", d => d.masked ? hatch : colour).attr("stroke", colour).attr("stroke-width", 0.8);
    whiskers(rowG, aCells, d => xa(d.tier) + xa.bandwidth() / 2, ya, "ci_low", "ci_high");
    if (!compact) labels(rowG, aCells, d => xa(d.tier) + xa.bandwidth() / 2, d => ya(d.ci_high) - 5, d => pct(d.mean));
    tooltip.attach(aBars, d => [`Coming to the net — ${d.tier}`, [
      ["Net points per point played", `${pct(d.mean, 1)} ${ci(d.ci_low, d.ci_high, 1)}`],
      ["Player-matches (players)", `${num(d.n)} (${num(d.n_players)})`], ...(d.masked ? [["Note", "masked (n < 30)"]] : [])]]);

    // (b) net win rate: net points main, approach and volley points light
    const bCells = tiers.flatMap(t => WIN_MEASURES.map(wm => win.cells.find(c => c.gender === g && c.surface === surface
      && c.tier === t && c.measure === wm.key))).filter(Boolean);
    const main = d => WIN_MEASURES.find(w => w.key === d.measure).main;
    const outline = d => Boolean(WIN_MEASURES.find(w => w.key === d.measure).outline);
    const bx = d => xb(d.tier) + xm(d.measure);
    const bBars = rowG.append("g").selectAll("rect").data(bCells).join("rect").attr("class", "mark")
      .attr("x", bx).attr("width", xm.bandwidth()).attr("y", d => yb(d.rate ?? 0)).attr("height", d => base - yb(d.rate ?? 0))
      // Three measures told apart by fill style: solid (net), light (approach), outline (volley).
      .attr("fill", d => d.masked ? hatch : outline(d) ? "var(--surface)" : colour)
      .attr("fill-opacity", d => main(d) || d.masked || outline(d) ? 1 : 0.3)
      .attr("stroke", colour).attr("stroke-width", d => main(d) ? 0.8 : 0.5);
    whiskers(rowG, bCells.filter(d => d.rate != null), d => bx(d) + xm.bandwidth() / 2, yb, "ci_low", "ci_high");
    if (!compact) labels(rowG, bCells.filter(main), d => bx(d) + xm.bandwidth() / 2, d => yb(d.ci_high) - 5, d => pct(d.rate));
    tooltip.attach(bBars, d => [`${WIN_MEASURES.find(w => w.key === d.measure).label} — ${d.tier}`, [
      ["Points won", `${pct(d.rate, 1)} ${ci(d.ci_low, d.ci_high, 1)}`], ["Won / played", `${num(d.won)} / ${num(d.n_points)}`],
      ["Player-matches", num(d.n_player_matches)], ...(d.masked ? [["Note", "masked (n < 30)"]] : [])]]);
  });
}

function gridY(g, y, [l, r], fmt, n) {
  const ticks = y.ticks(n);
  g.append("g").selectAll("line").data(ticks).join("line").attr("class", "grid-line")
    .attr("x1", l).attr("x2", r).attr("y1", d => y(d)).attr("y2", d => y(d));
  g.append("g").selectAll("text").data(ticks).join("text").attr("class", "tick").attr("x", l - 6)
    .attr("y", d => y(d)).attr("dy", "0.32em").attr("text-anchor", "end").text(fmt);
}

function axisTitle(g, x, y, text) {
  g.append("text").attr("class", "axis-title").attr("x", x).attr("y", y).attr("text-anchor", "middle").text(text);
}

function whiskers(g, cells, cx, y, lo, hi) {
  const cap = 3;
  g.append("g").attr("stroke", "var(--ink)").attr("fill", "none").selectAll("path").data(cells.filter(d => d[lo] != null)).join("path")
    .attr("d", d => `M${cx(d) - cap},${y(d[lo])}H${cx(d) + cap}M${cx(d)},${y(d[lo])}V${y(d[hi])}M${cx(d) - cap},${y(d[hi])}H${cx(d) + cap}`);
}

function labels(g, cells, x, y, text) {
  g.append("g").selectAll("text").data(cells).join("text").attr("class", "point-label").attr("text-anchor", "middle")
    .style("font-size", "10px").attr("x", x).attr("y", y).text(text);
}

/* ---------- (c) selection: what the approach shot was hit off ---------- */

function drawSelection({ d3, theme, tooltip, plot, sel, genders, width }) {
  plot.replaceChildren();
  const rows = genders.flatMap(g => SEL_MEASURES.map(sm => ({ ...sel.rows.find(r => r.gender === g && r.measure === sm.key), sm })));
  const m = { top: 30, right: 24, bottom: 42, left: 300 };
  const rowH = 26;
  const height = m.top + rows.length * rowH + (genders.length - 1) * 10 + m.bottom;
  const svg = d3.select(plot).append("svg").attr("viewBox", `0 0 ${width} ${height}`).attr("role", "img")
    .attr("aria-label", "Share of approach shots and of other groundstrokes hit off a short or defensive ball");
  const x = d3.scaleLinear().domain([0, Math.ceil(d3.max(sel.rows.filter(r => r.measure !== "shot_index"),
    r => r.approach.ci_high) * 10) / 10]).range([m.left, width - m.right]);
  svg.append("text").attr("class", "panel-title").attr("x", 0).attr("y", 14)
    .text("(c) Why: approach shots are hit off balls that already favour the player");
  x.ticks(5).forEach(t => {
    svg.append("line").attr("class", "grid-line").attr("x1", x(t)).attr("x2", x(t)).attr("y1", m.top - 4).attr("y2", height - m.bottom);
    svg.append("text").attr("class", "tick").attr("x", x(t)).attr("y", height - m.bottom + 14).attr("text-anchor", "middle").text(pct(t));
  });
  svg.append("text").attr("class", "axis-title").attr("x", (m.left + width - m.right) / 2).attr("y", height - 8)
    .attr("text-anchor", "middle").text("Share of shots (%)");
  const groups = [
    { key: "approach", label: "Approach shots", fill: theme.role.accent },
    { key: "baseline", label: "Other groundstrokes", fill: theme.role.neutral }
  ];
  rows.forEach((r, i) => {
    const gi = genders.indexOf(r.gender);
    const y = m.top + i * rowH + gi * 10 + rowH / 2;
    const who = genders.length > 1 ? `${{ M: "Men", W: "Women" }[r.gender]}: ` : "";
    svg.append("text").attr("class", "tick").attr("x", m.left - 10).attr("y", y).attr("dy", "0.32em").attr("text-anchor", "end")
      .text(`${who}${r.sm.label}`);
    svg.append("line").attr("stroke", "var(--rule)").attr("stroke-width", 3)
      .attr("x1", x(r.baseline.value)).attr("x2", x(r.approach.value)).attr("y1", y).attr("y2", y);
    groups.forEach(gr => {
      const v = r[gr.key];
      svg.append("line").attr("stroke", gr.fill).attr("x1", x(v.ci_low)).attr("x2", x(v.ci_high)).attr("y1", y).attr("y2", y);
      const dot = svg.append("circle").attr("class", "mark").attr("cx", x(v.value)).attr("cy", y).attr("r", 5)
        .attr("fill", gr.fill).attr("stroke", "var(--surface)").attr("stroke-width", 1);
      tooltip.attach(dot, () => [`${gr.label} — ${r.sm.label.toLowerCase()}`, [
        ["Share", `${pct(v.value, 1)} ${ci(v.ci_low, v.ci_high, 1)}`], ["Shots", num(v.n)],
        ["Approach − other", `${(r.diff * 100).toFixed(1)} pp [${(r.diff_ci_low * 100).toFixed(1)}, ${(r.diff_ci_high * 100).toFixed(1)}]`],
        ["Matches", num(r.n_matches)]]]);
    });
  });
}

/* ---------- text ---------- */

const cellOf = (cells, g, s, t, measure) => cells.find(c => c.gender === g && c.surface === s && c.tier === t && (!measure || c.measure === measure));

// The title sentence, assembled from the JSON only (pooled genders; the surface filter applies).
function takeawayText(rate, win, state) {
  const s = state.surface;
  const net = cellOf(win.cells, "all", s, "All ranked", "net");
  const top = cellOf(rate.cells, "all", s, "Top 10"), low = cellOf(rate.cells, "all", s, ">100");
  if (!net || !top || !low) return "No data for this selection.";
  const surf = s === "all" ? "" : ` (${s.toLowerCase()} courts)`;
  return `Players win ${pct(net.rate)} ${ci(net.ci_low, net.ci_high)} of the points where they come to the net, yet top-10 players ` +
    `come in no more often: on ${pct(top.mean, 1)} of points, against ${pct(low.mean, 1)} for players outside the top 100${surf}.`;
}

function selectionText(sel, genders) {
  const g = genders.length > 1 ? "all" : genders[0];
  const r = k => sel.rows.find(x => x.gender === g && x.measure === k);
  const sh = r("prev_short"), df = r("prev_defensive");
  return `The catch: players pick their moment. Approach shots came off a short ball ${pct(sh.approach.value)} of the time, ` +
    `against ${pct(sh.baseline.value)} for other groundstrokes, and off a slice, lob or drop ${pct(df.approach.value)} against ` +
    `${pct(df.baseline.value)}: net points mostly start from balls that already favour the player who comes in.`;
}

function noteText(rate, win, sel) {
  const r = rate.meta, w = win.meta, s = sel.meta;
  return `Sample M: ${r.description}, ${r.period}, ${num(r.matches)} matches; ${num(r.player_matches_ranked)} ranked player-matches. ` +
    `(a) ${r.rate_definition}; bars are means of player-match rates. (b) net and approach points from the MCP NetPoints table; ` +
    `volley points: ${w.volley_rule}. (c) ${s.proxy_note}; approach shots (MCP "+") stand in for coming to the net; ` +
    `"short" uses the ${num(s.matches_coding_rally_depth)} of ${num(s.matches)} matches that code rally depth. ` +
    `Error bars: ${w.ci_method}. Hatched: n < 30. In charted matches only (volunteer-annotated, skewed to popular players).`;
}

function legendHTML(theme, rate, win, state) {
  const c = theme.role.accent;
  const icon = inner => `<svg width="18" height="12" viewBox="0 0 18 12" aria-hidden="true">${inner}</svg>`;
  const items = [
    `<span>${icon(`<rect x="2" y="1" width="14" height="10" fill="${c}"/>`)}(a) net rate · (b) net points won</span>`,
    `<span>${icon(`<rect x="2" y="1" width="14" height="10" fill="${c}" fill-opacity="0.3" stroke="${c}" stroke-width="0.5"/>`)}(b) approach points</span>`,
    `<span>${icon(`<rect x="2.5" y="1.5" width="13" height="9" fill="${theme.color.surface}" stroke="${c}" stroke-width="0.8"/>`)}(b) points with a volley</span>`,
    `<span>${icon(`<path d="M6 2H12M9 2V10M6 10H12" stroke="${theme.color.ink}" fill="none"/>`)}95% CI (cluster bootstrap by match)</span>`,
    `<span>${icon(`<circle cx="9" cy="6" r="4" fill="${theme.role.accent}"/>`)}(c) approach shots</span>`,
    `<span>${icon(`<circle cx="9" cy="6" r="4" fill="${theme.role.neutral}"/>`)}(c) other groundstrokes</span>`
  ];
  const genders = state.gender === "split" ? ["M", "W"] : ["all"];
  const any = rate.cells.concat(win.cells).some(x => genders.includes(x.gender) && x.surface === state.surface && x.masked);
  if (any) items.push(`<span><i class="swatch masked-swatch"></i>Masked: n &lt; ${theme.MASK_N}</span>`);
  return items.join("");
}

function append(parent, tag, className) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  parent.append(el);
  return el;
}
