// Figure 2.3 (formerly 2.2c) — diversity and points won.
// (a) Each player-match's tactical diversity (A3) against the share of points won; default view = residuals
//     after both players' ranks, raw view as a toggle. LOESS curve and band come from the JSON.
// (b) "Same match, two players": one dot per match, the more varied player's diversity gap against their
//     points-won difference; the share above 0 (with its match-bootstrap CI) is the headline number.
// Correlations, CIs and curves come from the JSON; the browser only draws.

import { pct, num } from "../Shared_Vis/format.js";

// Produced by src/ch2_diversity_winrate.py; fields in the same-name .md files.
const SUMMARY = "Data/processed/ch2/diversity_vs_winrate_summary.json";
const ROWS = "Data/processed/ch2/diversity_vs_winrate.csv";
const MATCHES = "Data/processed/ch2/diversity_vs_winrate_matches.csv";

export const meta = {
  id: "Chap2.2c",
  title: "Diversity and points won",
  takeaway: "A more varied shot mix is not associated with winning more points; within a match, the more varied player usually wins fewer.",
  data: [SUMMARY, ROWS, MATCHES]
};

const VIEWS = [["rank_controlled", "Controlling for rank"], ["raw", "Raw"]];
const GENDERS = [["all", "All"], ["M", "Men"], ["W", "Women"]];
const SURFACES = [["all", "All"], ["Hard", "Hard"], ["Clay", "Clay"], ["Grass", "Grass"]];
const AXES = {
  raw: { x: "diversity", y: "win_share", xLabel: "Diversity index (A3, combined)", yLabel: "Share of points won (%)" },
  rank_controlled: { x: "resid_div", y: "resid_win", xLabel: "Diversity, residual after ranks (index units)",
    yLabel: "Points won, residual after ranks (pp)" }
};
const OPACITY = 0.3;
const r2 = v => (Math.abs(v) < 0.005 ? 0 : v).toFixed(2);   // no "-0.00"   // ~1,200 dots: transparency keeps the cloud readable under the LOESS curve
const MIN_MATCHES = 5;
const states = new WeakMap();

export async function render(container, ctx) {
  const { d3, theme, tooltip, loadJSON, loadCSV, options = {} } = ctx;
  const compact = Boolean(options.compact);
  const [summary, rows, matches] = await Promise.all([loadJSON(SUMMARY), loadCSV(ROWS), loadCSV(MATCHES)]);

  const state = states.get(container) ?? { view: "rank_controlled", gender: "all", surface: "all", player: "", winners: false };
  states.set(container, state);
  if (compact) Object.assign(state, { view: "rank_controlled", gender: "all", surface: "all", player: "", winners: false });

  container.replaceChildren();
  const players = d3.rollups(rows, v => v.length, d => d.player).filter(([, n]) => n >= MIN_MATCHES)
    .map(([p]) => p).sort(d3.ascending);
  const sync = compact ? null : buildControls(container, state, players, () => update());
  const takeaway = compact ? null : append(container, "p", "chart-takeaway");
  const legend = compact ? null : append(container, "div", "figure-legend");
  const plotA = append(container, "div", "chart-plot");
  const plotB = compact ? null : append(container, "div", "chart-plot");
  const note = compact ? null : append(container, "p", "data-note");
  const width = Math.max(theme.size.minWidth, plotA.clientWidth || 680);
  update();

  function update() {
    const keep = d => (state.gender === "all" || d.gender === state.gender) && (state.surface === "all" || d.surface === state.surface);
    const find = (arr, view) => arr.find(s => s.view === view && s.gender === state.gender && s.surface === state.surface);
    const a = AXES[state.view];
    drawScatter({ d3, theme, tooltip, plot: plotA, width, compact, state, rows, data: rows.filter(d => keep(d) && d[a.x] != null),
      stat: find(summary.stats, state.view), curve: find(summary.loess, state.view) });
    if (compact) return;
    sync();
    legend.innerHTML = legendHTML(theme);
    const within = find(summary.stats, "within_match");
    drawWithin({ d3, theme, tooltip, plot: plotB, width, state, matches, data: matches.filter(keep), stat: within });
    takeaway.textContent = takeawayText(find(summary.stats, "rank_controlled"), within, state);
    note.textContent = noteText(summary);
  }
}

/* ---------- controls ---------- */

function buildControls(container, state, players, onChange) {
  const wrap = append(container, "div", "chart-controls");
  const syncs = [["View (a)", "view", VIEWS], ["Gender", "gender", GENDERS], ["Surface", "surface", SURFACES]]
    .map(([label, key, choices]) => {
      const row = filterRow(wrap, label);
      const buttons = choices.map(([value, text]) => [value, button(row, text, () => { state[key] = value; onChange(); })]);
      return () => buttons.forEach(([value, b]) => b.setAttribute("aria-pressed", String(state[key] === value)));
    });
  const row = filterRow(wrap, "Highlight");
  // Match outcome gets its own switch so it never competes with gender for the same channel (fix.md 2.3 ③).
  const winners = button(row, "Match winners", () => { state.winners = !state.winners; onChange(); });
  syncs.push(() => winners.setAttribute("aria-pressed", String(state.winners)));
  const select = append(append(row, "label", "chart-select-label"), "select", "chart-select");
  select.setAttribute("aria-label", "Highlight a player");
  [["", "No player"], ...players.map(p => [p, p])].forEach(([v, t]) => {
    const o = append(select, "option");
    o.value = v;
    o.textContent = t;
  });
  select.addEventListener("change", () => { state.player = select.value; onChange(); });
  syncs.push(() => { select.value = state.player; });
  return () => syncs.forEach(s => s());
}

function filterRow(parent, label) {
  const row = append(parent, "div", "filter-row");
  row.setAttribute("role", "group");
  row.setAttribute("aria-label", label);
  append(row, "span", "filter-label").textContent = label;
  return row;
}

function button(row, text, onClick) {
  const b = append(row, "button", "filter-button");
  b.type = "button";
  b.textContent = text;
  b.addEventListener("click", onClick);
  return b;
}

/* ---------- (a) diversity vs points won ---------- */

function drawScatter({ d3, theme, tooltip, plot, width, compact, state, rows, data, stat, curve }) {
  plot.replaceChildren();
  const height = compact ? 200 : Math.round(Math.min(440, Math.max(300, width * 0.55)));
  const m = compact ? { top: 8, right: 8, bottom: 16, left: 16 } : { top: 34, right: 18, bottom: 50, left: 62 };
  const svg = d3.select(plot).append("svg").attr("viewBox", `0 0 ${width} ${height}`).attr("role", "img")
    .attr("aria-label", "Scatter of diversity against share of points won, with a LOESS curve");
  const a = AXES[state.view];
  // Domains from all rows of the view, so filters never rescale the axes.
  const pad = ([lo, hi]) => [lo - (hi - lo) * 0.04, hi + (hi - lo) * 0.04];
  const x = d3.scaleLinear().domain(pad(d3.extent(rows, d => d[a.x]))).range([m.left, width - m.right]);
  const y = d3.scaleLinear().domain(pad(d3.extent(rows, d => d[a.y]))).range([height - m.bottom, m.top]);
  const fmtY = state.view === "raw" ? d => pct(d) : d => `${d >= 0 ? "+" : ""}${Math.round(d * 100)}`;

  if (!compact) {
    svg.append("text").attr("class", "panel-title").attr("x", 0).attr("y", 14)
      .text(state.view === "raw" ? "(a) Each player in each match" : "(a) Each player in each match, after both players' ranks");
    axes(svg, { x, y, m, width, height, fmtX: d3.format(state.view === "raw" ? ".2f" : "+.2f"), fmtY, xLabel: a.xLabel, yLabel: a.yLabel });
  }
  const z = state.view === "raw" ? 0.5 : 0;   // 50% points won, or no residual
  svg.append("line").attr("x1", m.left).attr("x2", width - m.right).attr("y1", y(z)).attr("y2", y(z))
    .attr("stroke", "var(--ink-2)").attr("stroke-dasharray", "3 3");

  dots(svg, { d3, theme, tooltip, data, x, y, xKey: a.x, yKey: a.y, state, compact,
    won: d => d.won_match, involves: d => d.player === state.player,
    tip: d => [`${d.player} v ${d.opponent}`, [["Match", d.match_label], ["Rank / opponent", `${d.rank ?? "—"} / ${d.opp_rank ?? "—"}`],
      ["Diversity", d.diversity?.toFixed(3)], ["Points won", `${pct(d.win_share, 1)} (${num(d.points_won)} of ${num(d.points_total)})`],
      ...(state.view === "rank_controlled" ? [["Residuals (diversity, points won)", `${d.resid_div?.toFixed(3)}, ${(d.resid_win * 100).toFixed(1)} pp`]] : []),
      ["Match", d.won_match === true ? "won" : d.won_match === false ? "lost" : "—"]]] });

  if (curve && !curve.masked) {
    const pts = curve.x.map((v, i) => ({ x: v, y: curve.y[i], lo: curve.ci_low[i], hi: curve.ci_high[i] }));
    svg.append("path").attr("fill", theme.color.ink).attr("fill-opacity", 0.14)
      .attr("d", d3.area().x(p => x(p.x)).y0(p => y(p.lo)).y1(p => y(p.hi))(pts));
    svg.append("path").attr("fill", "none").attr("stroke", theme.color.ink).attr("stroke-width", 2)
      .attr("d", d3.line().x(p => x(p.x)).y(p => y(p.y))(pts));
  }
  if (stat && !compact) statBox(svg, m, [`r = ${r2(stat.r)} [${r2(stat.r_ci_low)}, ${r2(stat.r_ci_high)}]`,
    `ρ = ${r2(stat.rho)} [${r2(stat.rho_ci_low)}, ${r2(stat.rho_ci_high)}]`, `n = ${num(stat.n)} player-matches`]);
}

/* ---------- (b) same match, two players ---------- */

function drawWithin({ d3, theme, tooltip, plot, width, state, matches, data, stat }) {
  plot.replaceChildren();
  const height = Math.round(Math.min(380, Math.max(260, width * 0.45)));
  const m = { top: 34, right: 18, bottom: 50, left: 62 };
  const svg = d3.select(plot).append("svg").attr("viewBox", `0 0 ${width} ${height}`).attr("role", "img")
    .attr("aria-label", "Per match: diversity gap against points-won difference of the more varied player");
  const x = d3.scaleLinear().domain([0, d3.max(matches, d => d.div_gap) * 1.04]).range([m.left, width - m.right]);
  const ext = d3.max(matches, d => Math.abs(d.win_diff_more_diverse)) * 1.04;
  const y = d3.scaleLinear().domain([-ext, ext]).range([height - m.bottom, m.top]);

  svg.append("text").attr("class", "panel-title").attr("x", 0).attr("y", 14).text("(b) Same match, two players: one dot per match");
  // Above 0 = the more varied player won more points: shaded so the share reads as an area.
  svg.append("rect").attr("x", m.left).attr("width", width - m.left - m.right).attr("y", m.top).attr("height", y(0) - m.top)
    .attr("fill", theme.role.neutralLight).attr("fill-opacity", 0.25);
  axes(svg, { x, y, m, width, height, fmtX: d3.format(".2f"), fmtY: d => `${d >= 0 ? "+" : ""}${Math.round(d * 100)}`,
    xLabel: "Diversity gap: more varied minus less varied player (index units)",
    yLabel: "Points-won gap (pp)" });
  svg.append("line").attr("x1", m.left).attr("x2", width - m.right).attr("y1", y(0)).attr("y2", y(0)).attr("stroke", "var(--ink)");

  dots(svg, { d3, theme, tooltip, data, x, y, xKey: "div_gap", yKey: "win_diff_more_diverse", state, compact: false,
    won: d => d.more_diverse_won_match, involves: d => d.more_diverse === state.player || d.less_diverse === state.player,
    tip: d => [d.match_label, [["More varied", d.more_diverse], ["Less varied", d.less_diverse], ["Diversity gap", d.div_gap.toFixed(3)],
      ["Points-won difference", `${d.win_diff_more_diverse >= 0 ? "+" : ""}${(d.win_diff_more_diverse * 100).toFixed(1)} pp`],
      ["More varied player won the match", d.more_diverse_won_match === true ? "yes" : d.more_diverse_won_match === false ? "no" : "—"]]] });

  if (!stat) return;
  svg.append("text").attr("class", "stat-box").attr("x", width - m.right - 8).attr("y", m.top + 16).attr("text-anchor", "end")
    .text(`More varied player won more points: ${pct(stat.more_diverse_won_more_points)} [${pct(stat.concordance_ci_low)}, ${pct(stat.concordance_ci_high)}] of ${num(stat.n)} matches`);
  svg.append("text").attr("class", "stat-box").attr("x", width - m.right - 8).attr("y", height - m.bottom - 10).attr("text-anchor", "end")
    .text(`More varied player won fewer points: ${pct(1 - stat.more_diverse_won_more_points)}`);
}

/* ---------- shared drawing ---------- */

function axes(svg, { x, y, m, width, height, fmtX, fmtY, xLabel, yLabel }) {
  svg.append("g").selectAll("line").data(y.ticks(5)).join("line").attr("class", "grid-line")
    .attr("x1", m.left).attr("x2", width - m.right).attr("y1", d => y(d)).attr("y2", d => y(d));
  svg.append("g").selectAll("text").data(y.ticks(5)).join("text").attr("class", "tick").attr("x", m.left - 8)
    .attr("y", d => y(d)).attr("dy", "0.32em").attr("text-anchor", "end").text(fmtY);
  svg.append("g").selectAll("text").data(x.ticks(6)).join("text").attr("class", "tick").attr("text-anchor", "middle")
    .attr("x", d => x(d)).attr("y", height - m.bottom + 16).text(fmtX);
  svg.append("text").attr("class", "axis-title").attr("x", (m.left + width - m.right) / 2).attr("y", height - 8)
    .attr("text-anchor", "middle").text(xLabel);
  svg.append("text").attr("class", "axis-title").attr("text-anchor", "middle")
    .attr("transform", `translate(14,${(m.top + height - m.bottom) / 2}) rotate(-90)`).text(yLabel);
}

// Gender = shape (men filled, women hollow); match winners = thick outline, only when that switch is on.
function dots(svg, { d3, theme, tooltip, data, x, y, xKey, yKey, state, compact, won, involves, tip }) {
  const c = theme.role.accent;
  const sel = svg.append("g").selectAll("circle").data(data).join("circle").attr("class", "mark")
    .attr("cx", d => x(d[xKey])).attr("cy", d => y(d[yKey]))
    .attr("r", d => state.player && involves(d) ? 4.5 : compact ? 1.8 : 2.8)
    .attr("fill", d => theme.genderMark(d.gender, c, theme.color.surface).fill).attr("stroke", c)
    .attr("stroke-width", d => state.winners && won(d) === true ? 2 : 0.8)
    .attr("opacity", d => state.player ? (involves(d) ? 1 : 0.06) : state.winners && won(d) !== true ? OPACITY / 2 : OPACITY);
  if (state.player) sel.filter(involves).raise();
  tooltip.attach(sel, tip);
  sel.attr("tabindex", null);   // ~1,200 dots must not become tab stops; the stat box carries the numbers
}

function statBox(svg, m, lines) {
  const t = svg.append("text").attr("class", "stat-box").attr("x", m.left + 8).attr("y", m.top + 14);
  lines.forEach((l, i) => t.append("tspan").attr("x", m.left + 8).attr("dy", i ? "1.25em" : 0).text(l));
}

/* ---------- text ---------- */

// The title sentence, assembled from the summary JSON only.
function takeawayText(rc, wm, state) {
  if (!rc || !wm) return "No data for this selection.";
  const g = { all: "men and women", M: "men", W: "women" }[state.gender];
  const surf = state.surface === "all" ? "all surfaces" : state.surface.toLowerCase();
  const fewer = wm.concordance_ci_high < 0.5;
  return `After controlling for both players' ranks, diversity and points won are unrelated (r = ${r2(rc.r)} ` +
    `[${r2(rc.r_ci_low)}, ${r2(rc.r_ci_high)}]); within a match, the more varied player won more points in only ` +
    `${pct(wm.more_diverse_won_more_points)} [${pct(wm.concordance_ci_low)}, ${pct(wm.concordance_ci_high)}] of ${num(wm.n)} matches` +
    `${fewer ? "" : ", a share that could be 50%"} — ${g}, ${surf}.`;
}

function noteText(summary) {
  const mm = summary.meta, ex = mm.excluded;
  return `Sample M: ${mm.description}, ${mm.period}; ${num(mm.with_diversity)} player-matches with a diversity value, ` +
    `${num(mm.ranked_with_opponent_rank)} with both ranks (rank-controlled view), ${num(mm.matches_within)} matches in (b). ` +
    `Points won = ${mm.win_share}. Diversity = ${mm.diversity}. Residuals: ${mm.controls}. Curve: ${mm.loess}. ` +
    `CIs: ${mm.ci_method}. Excluded: ${ex.no_diversity} without diversity, ${ex.unranked_player_matches} unranked player-matches. ` +
    `In charted matches only; correlations, not causes: variety may follow from being pushed onto the defensive.`;
}

function legendHTML(theme) {
  const c = theme.role.accent;
  const dot = (filled, sw = 0.8) => `<svg width="14" height="12" viewBox="0 0 14 12" aria-hidden="true"><circle cx="7" cy="6" r="4" fill="${filled ? c : theme.color.surface}" stroke="${c}" stroke-width="${sw}"/></svg>`;
  return [
    `<span>${dot(true)}Men (filled)</span>`,
    `<span>${dot(false)}Women (hollow)</span>`,
    `<span>${dot(false, 2)}Won the match (thick outline, when "Match winners" is on)</span>`,
    `<span><svg width="22" height="12" viewBox="0 0 22 12" aria-hidden="true"><rect x="1" y="2" width="20" height="8" fill="${theme.color.ink}" fill-opacity="0.14"/><path d="M1 6H21" stroke="${theme.color.ink}" stroke-width="2"/></svg>LOESS curve, 95% band (bootstrap by match)</span>`,
    `<span><i class="swatch" style="background:${theme.role.neutralLight}"></i>(b) more varied player won more points</span>`
  ].join("");
}

function append(parent, tag, className) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  parent.append(el);
  return el;
}
