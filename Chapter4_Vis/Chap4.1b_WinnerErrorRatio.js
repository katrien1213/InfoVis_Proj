// Chap4.1b — Winners and errors on key points. Small multiples (serving / returning × men / women):
// winners per unforced error by rank tier, one dot + 95% CI per score situation, on a log scale
// with a reference line at 1 (as many winners as errors). JSON only; all statistics are precomputed.

import { pct, ci, num } from "../Shared_Vis/format.js";

// Produced by src/ch4_winner_error.py; fields in winner_error_ratio.md.
const DATA = "Data/processed/ch4/winner_error_ratio.json";

export const meta = {
  id: "Chap4.1b",
  title: "Winners and errors on key points",
  takeaway: "On break points servers hit fewer winners per unforced error, while returners hit slightly more.",
  data: [DATA]
};

const VERSIONS = [["derived", "Point by point"], ["table", "MCP key-point tables"]];
const TIER_LABEL = { all: "All", "Top 10": "Top 10", "11–50": "11–50", "51–100": "51–100", ">100": ">100" };
const ROLE_LABEL = { serve: "Serving", return: "Returning" };
const GENDER_LABEL = { M: "Men", W: "Women", all: "All players" };
const SIT_LABEL = { regular: "Regular (not break point)", break_point: "Break point", game_point: "Game point",
  set_point: "Set point", tiebreak_key: "Tiebreak from 5-5", other_key: "Other key points (GP + deuce)" };
const states = new WeakMap();

export async function render(container, ctx) {
  const { d3, theme, tooltip, loadJSON, options = {} } = ctx;
  const compact = Boolean(options.compact);
  const data = await loadJSON(DATA);

  const state = states.get(container) ?? { version: "derived" };
  states.set(container, state);
  if (compact) state.version = "derived";

  container.replaceChildren();
  const sync = compact ? null : buildControls(container, state, () => draw());
  const takeaway = compact ? null : append(container, "p", "chart-takeaway");
  const legend = compact ? null : append(container, "div", "figure-legend");
  const plot = append(container, "div", "chart-plot");
  const note = compact ? null : append(container, "p", "data-note");
  draw();

  function draw() {
    const series = seriesFor(state.version, theme);
    plot.replaceChildren();
    drawPanels({ d3, theme, tooltip, plot, data, series, compact });
    if (compact) return;
    sync();
    legend.innerHTML = legendHTML(series, theme);
    takeaway.textContent = data.summary ?? meta.takeaway;
    note.textContent = noteText(data, state.version);
  }
}

/* ---------- series: which (version, situation) dots each tier gets ---------- */

// The table version has no "regular" row (STotal is key points only), so its baseline is the
// point-by-point regular cell, drawn in the same grey and labelled as such.
function seriesFor(version, theme) {
  // Break points wear the book's pressure colour; the other key situations are neutral greys/slate (fix.md ②).
  // Regular points already use ink3 grey, so set points take the light grey and tiebreaks full ink.
  const c = { bp: theme.role.pressure, a: theme.role.accent, b: theme.role.neutralLight, d: theme.color.ink };
  if (version === "table") {
    return [
      { version: "derived", situation: "regular", color: theme.color.ink3, label: "Regular (point by point)" },
      { version: "table", situation: "break_point", color: c.bp, label: SIT_LABEL.break_point },
      { version: "table", situation: "other_key", color: c.a, label: SIT_LABEL.other_key }
    ];
  }
  return [
    { situation: "regular", color: theme.color.ink3 },
    { situation: "break_point", color: c.bp },
    { situation: "game_point", color: c.a },
    { situation: "set_point", color: c.b },
    { situation: "tiebreak_key", color: c.d }
  ].map(s => ({ version: "derived", label: SIT_LABEL[s.situation], ...s }));
}

/* ---------- controls ---------- */

function buildControls(container, state, onChange) {
  const wrap = append(container, "div", "chart-controls");
  const row = append(wrap, "div", "filter-row");
  row.setAttribute("role", "group");
  row.setAttribute("aria-label", "Source");
  append(row, "span", "filter-label").textContent = "Source";
  const buttons = VERSIONS.map(([value, text]) => {
    const b = append(row, "button", "filter-button");
    b.type = "button";
    b.textContent = text;
    b.addEventListener("click", () => { state.version = value; onChange(); });
    return [value, b];
  });
  return () => buttons.forEach(([value, b]) => b.setAttribute("aria-pressed", String(state.version === value)));
}

/* ---------- small multiples ---------- */

function drawPanels({ d3, theme, tooltip, plot, data, series, compact }) {
  const width = Math.max(theme.size.minWidth, plot.clientWidth || 720);
  const cols = compact || width < 560 ? 1 : 2;
  const panels = compact ? [{ role: "serve", gender: "all" }]
    : ["serve", "return"].flatMap(role => ["M", "W"].map(gender => ({ role, gender })));
  const gap = 24, ph = compact ? 150 : 230;
  const pw = (width - gap * (cols - 1)) / cols;
  const rows = Math.ceil(panels.length / cols);
  const top = compact ? 4 : 22;
  const m = compact ? { left: 28, right: 4, top: 4, bottom: 18 } : { left: 44, right: 8, top: top + 6, bottom: 34 };
  const height = rows * (ph + m.top + m.bottom) + (rows - 1) * 12;

  const svg = d3.select(plot).append("svg").attr("viewBox", `0 0 ${width} ${height}`).attr("role", "img")
    .attr("aria-label", "Winners per unforced error by rank tier and score situation, serving and returning, men and women");
  const hatch = theme.addMaskedPattern(svg);

  const cell = (s, p, tier) => data.cells.find(c => c.version === s.version && c.situation === s.situation
    && c.role === p.role && c.gender === p.gender && c.tier === tier);
  const tiers = data.facets.tier;

  // One log scale for all panels, so serving and returning ratios are directly comparable.
  const shown = panels.flatMap(p => tiers.flatMap(t => series.map(s => cell(s, p, t)))).filter(Boolean);
  const lo = d3.min(shown, c => c.ci_low ?? c.ratio) ?? 0.2;
  const hi = d3.max(shown, c => c.ci_high ?? c.ratio) ?? 5;
  const y0 = Math.max(0.1, lo * 0.85), y1 = Math.min(20, hi * 1.15);
  const ticks = [0.1, 0.25, 0.5, 1, 2, 4, 8, 16].filter(v => v >= y0 && v <= y1);

  panels.forEach((p, i) => {
    const ox = (i % cols) * (pw + gap);
    const oy = Math.floor(i / cols) * (ph + m.top + m.bottom + 12);
    const g = svg.append("g").attr("transform", `translate(${ox},${oy})`);
    const y = d3.scaleLog().domain([y0, y1]).range([m.top + ph, m.top]);
    const x = d3.scaleBand().domain(tiers).range([m.left, pw - m.right]).paddingInner(0.18);
    const dx = d3.scalePoint().domain(series.map(s => s.situation + s.version)).range([0, x.bandwidth()]).padding(0.6);

    if (!compact) g.append("text").attr("class", "panel-title").attr("x", m.left).attr("y", top - 6)
      .text(`${ROLE_LABEL[p.role]} — ${GENDER_LABEL[p.gender]}`);
    g.selectAll("line.grid-line").data(ticks).join("line").attr("class", "grid-line")
      .attr("x1", m.left).attr("x2", pw - m.right).attr("y1", v => y(v)).attr("y2", v => y(v));
    g.selectAll("text.tick.y").data(ticks).join("text").attr("class", "tick y").attr("x", m.left - 6)
      .attr("y", v => y(v)).attr("dy", "0.32em").attr("text-anchor", "end").text(v => d3.format("~g")(v));
    if (y0 < 1 && y1 > 1) {
      g.append("line").attr("class", "ref-tick").attr("x1", m.left).attr("x2", pw - m.right).attr("y1", y(1)).attr("y2", y(1));
      // Label sits just above the line in the "All" band: serving dots are well above 1, returning dots below it.
      if (!compact) g.append("text").attr("class", "ref-label").attr("x", m.left + 2).attr("y", y(1) - 4)
        .text("winners = errors");
    }
    // Shade the pooled "All" band so it reads as the summary, separate from the tier breakdown.
    g.append("rect").attr("x", x("all") - 4).attr("width", x.bandwidth() + 8).attr("y", m.top).attr("height", ph)
      .attr("fill", theme.color.grid).attr("fill-opacity", 0.5).lower();
    g.selectAll("text.tick.x").data(tiers).join("text").attr("class", "tick x").attr("text-anchor", "middle")
      .attr("x", t => x(t) + x.bandwidth() / 2).attr("y", m.top + ph + 14).text(t => TIER_LABEL[t] ?? t);
    if (!compact && (i % cols === 0)) g.append("text").attr("class", "axis-title")
      .attr("transform", `translate(11,${m.top + ph / 2}) rotate(-90)`).attr("text-anchor", "middle").text("Winners per unforced error (log)");
    if (!compact && i >= panels.length - cols) g.append("text").attr("class", "axis-title").attr("text-anchor", "middle")
      .attr("x", (m.left + pw - m.right) / 2).attr("y", m.top + ph + 30).text("Player's rank at the event");

    const dots = tiers.flatMap(t => series.map(s => ({ t, s, c: cell(s, p, t) }))).filter(d => d.c && d.c.ratio != null);
    const cx = d => x(d.t) + dx(d.s.situation + d.s.version);
    const marks = g.append("g").selectAll("g").data(dots).join("g");
    // An unbounded upper CI (no errors) runs to the panel top, dashed.
    marks.append("line").attr("x1", cx).attr("x2", cx).attr("stroke", d => d.s.color).attr("stroke-width", 1.4)
      .attr("y1", d => y(Math.max(y0, d.c.ci_low ?? d.c.ratio))).attr("y2", d => y(Math.min(y1, d.c.ci_high ?? y1)))
      .attr("stroke-dasharray", d => d.c.ci_high == null ? "2 2" : null);
    marks.append("circle").attr("cx", cx).attr("cy", d => y(d.c.ratio)).attr("r", compact ? 3 : 4)
      .attr("fill", d => d.c.masked ? hatch : d.s.color).attr("stroke", d => d.s.color).attr("stroke-width", 1.4);
    tooltip.attach(marks, d => [`${d.s.label} — ${ROLE_LABEL[p.role].toLowerCase()}, ${GENDER_LABEL[p.gender].toLowerCase()}, ${TIER_LABEL[d.t]}`, [
      ["Winners per error", `${d.c.ratio.toFixed(2)} [${d.c.ci_low?.toFixed(2) ?? "—"}, ${d.c.ci_high?.toFixed(2) ?? "∞"}]`],
      ["Winner share", `${pct(d.c.share, 1)}`],
      ["Winners / errors", `${num(d.c.winners)} / ${num(d.c.unforced)}`],
      ["Points", `${num(d.c.n_points)} in ${num(d.c.n_player_matches)} player-matches`],
      ...(d.c.masked ? [["Note", "masked (n < 30 points or < 30 winners + errors)"]] : [])]]);
  });
}

/* ---------- text ---------- */

function legendHTML(series, theme) {
  const dot = (c, fill) => `<svg width="14" height="12" aria-hidden="true"><path d="M7 1V11" stroke="${c}" stroke-width="1.4"/>` +
    `<circle cx="7" cy="6" r="4" fill="${fill ?? c}" stroke="${c}" stroke-width="1.4"/></svg>`;
  return series.map(s => `<span>${dot(s.color)}${s.label}</span>`).join("") +
    `<span><i class="swatch masked-swatch"></i>Masked: &lt; 30 points or &lt; 30 winners + errors</span>` +
    `<span><svg width="22" height="12" aria-hidden="true"><path d="M1 6H21" stroke="${theme.color.ink}" stroke-width="1.5"/></svg>1 = as many winners as errors</span>` +
    `<span>Dot = pooled ratio · line = 95% CI</span>`;
}

function noteText(data, version) {
  const mm = data.meta;
  const ex = data.excluded.find(e => e.gender === "all");
  const chk = mm.checks;
  const source = version === "table"
    ? `Break points and other key points from MCP's KeyPointsServe/Return tables (other key points = STotal − BP, i.e. game and deuce points, ` +
      `because STotal holds only key points); regular from the point-by-point score. `
    : `Situations from the point-by-point score (flags overlap; set point includes match points; tiebreaks to 7, 10 in Slam final sets). ` +
      `Break points agree with MCP's tables on ${pct(chk.bp_agreement.n, 0)} of player-matches. `;
  return `Sample ${mm.sample}: ${mm.description}, ${mm.period}, ${num(mm.matches)} matches, ${num(mm.player_matches)} player-matches ` +
    `(${num(ex.unranked)} unranked, in "All" only). In charted matches. Serving winners = aces + unreturned serves + rally winners; ` +
    `returning winners = rally winners; unforced errors exclude double faults. Regular = every point that is not a break point. ${source}` +
    `Ratios pooled per cell; CI: Wilson 95% on winners ÷ (winners + errors), mapped to the ratio. Rank tier = the player's own rank.`;
}

function append(parent, tag, className) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  parent.append(el);
  return el;
}
