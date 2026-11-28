// Figure 3.3 (formerly 3.1a) — player profiles. (a) Six serve / return / shot-making indicators as
// within-gender percentiles for up to three players plus tier references, as a radar (lines only, so nobody
// compares areas) or a grouped dot plot; a table gives the raw values with 95% CIs (scrolls sideways on
// screen, two narrow tables in print). (b) Composite index of every player-match against rank. (c) Spearman ρ
// with rank for skill and tactics measures (skill_vs_rank.json). Reads pre-aggregated data only.

import { pct, num } from "../Shared_Vis/format.js";

// Produced by src/ch3_profiles.py; fields in Data/processed/ch3/radar.md and rank_vs_index.md.
const DATA = "Data/processed/ch3/radar.json";
const POINTS = "Data/processed/ch3/rank_vs_index.csv";
const SKILL = "Data/processed/ch3/skill_vs_rank.json";

export const meta = {
  id: "Chap3.1a",
  title: "Player profiles",
  takeaway: "Higher-ranked players score higher on serve, return and shot-making percentiles.",
  data: [DATA, POINTS, SKILL]
};

const GENDERS = [["M", "Men"], ["W", "Women"]];
const VIEWS = [["radar", "Radar"], ["dots", "Dot plot"]];
const SLOTS = 3;
const MARKERS = ["circle", "square", "triangle"];
const TIER_STYLE = { "Top 10": "5 3", ">100": "1.5 3" };
const DURATION = 300;
const states = new WeakMap();

export async function render(container, ctx) {
  const { d3, theme, tooltip, loadJSON, loadCSV, options = {} } = ctx;
  const compact = Boolean(options.compact);
  const [data, points, skill] = await Promise.all([loadJSON(DATA), compact ? [] : loadCSV(POINTS), compact ? null : loadJSON(SKILL)]);
  // Colour follows the player, not the slot: Sinner and Alcaraz keep their book colours; anyone else gets a
  // neutral slot colour (never the server/returner/pressure hues). Markers also differ per slot.
  const slotColors = [theme.role.accent, theme.role.neutral, theme.color.ink2];
  const colorsFor = names => { let k = 0; return names.map(n => theme.player[n] ?? slotColors[k++]); };

  const defaults = g => data.players.filter(p => p.gender === g).slice(0, 2).map(p => p.player).concat([""]);
  const state = states.get(container) ?? { gender: "M", players: defaults("M"), tiers: true, view: "radar" };
  states.set(container, state);
  if (compact) Object.assign(state, { gender: "M", players: defaults("M"), tiers: true, view: "radar" });

  container.replaceChildren();
  const sync = compact ? null : buildControls(container, state, data, defaults, () => update(true));
  const takeaway = compact ? null : append(container, "p", "chart-takeaway");
  const legend = compact ? null : append(container, "div", "figure-legend");
  const plotA = append(container, "div", "chart-plot");
  // Wide table: scrolls sideways on screen; print splits it into two narrow tables (fix.md 3.3 ①).
  const table = compact ? null : append(container, "div", "seq-table table-scroll");
  const isStatic = Boolean(options.static);
  let scatter = null, noteB = null, headB = null;
  if (!compact) {
    headB = append(container, "h3", "panel-heading");
    const plotB = append(container, "div", "chart-plot");
    noteB = append(container, "p", "data-note");
    scatter = buildScatter({ d3, theme, tooltip, plot: plotB, data, points, isStatic });
    append(container, "h3", "panel-heading").textContent = "(c) Skill tracks rank; tactical choices mostly don't";
    const plotC = append(container, "div", "chart-plot");
    append(container, "p", "data-note").textContent = skillNote(skill);
    drawSkill({ d3, theme, tooltip, plot: plotC, skill });
  }
  update(false);

  function update(animate) {
    const chosen = state.players.filter(Boolean).map(name => data.players.find(p => p.player === name && p.gender === state.gender))
      .filter(Boolean);
    const colors = colorsFor(chosen.map(p => p.player));
    const series = chosen.map((p, i) => ({ ...p, color: colors[i], marker: MARKERS[i], name: p.player }));
    const tiers = state.tiers ? data.tiers.filter(t => t.gender === state.gender && TIER_STYLE[t.tier]) : [];
    plotA.replaceChildren();
    if (state.view === "dots" && !compact) buildDots({ d3, theme, tooltip, plot: plotA, data }).draw(series, tiers);
    else buildRadar({ d3, theme, tooltip, plot: plotA, data, compact, isStatic }).draw(series, tiers, false);
    if (compact) return;
    sync();
    legend.innerHTML = legendHTML(theme, series, tiers);
    table.innerHTML = isStatic
      ? tableHTML(data, series, [], false) + tableHTML(data, [], tiers, false)
      : tableHTML(data, series, tiers, true);
    headB.textContent = bHeading(data, state);
    takeaway.textContent = takeawayText(data, state);
    scatter.draw(state.gender, series, animate);
    noteB.textContent = noteText(data, state);
  }
}

/* ---------- controls ---------- */

function buildControls(container, state, data, defaults, onChange) {
  const wrap = append(container, "div", "chart-controls");
  const row = append(wrap, "div", "filter-row");
  row.setAttribute("role", "group");
  append(row, "span", "filter-label").textContent = "Gender";
  const gButtons = GENDERS.map(([value, text]) => {
    const b = append(row, "button", "filter-button");
    b.type = "button";
    b.textContent = text;
    b.addEventListener("click", () => {
      if (state.gender !== value) { state.gender = value; state.players = defaults(value); }
      onChange();
    });
    return [value, b];
  });
  const vrow = append(wrap, "div", "filter-row");
  vrow.setAttribute("role", "group");
  append(vrow, "span", "filter-label").textContent = "View (a)";
  const vButtons = VIEWS.map(([value, text]) => {
    const b = append(vrow, "button", "filter-button");
    b.type = "button";
    b.textContent = text;
    b.addEventListener("click", () => { state.view = value; onChange(); });
    return [value, b];
  });
  const prow = append(wrap, "div", "filter-row");
  append(prow, "span", "filter-label").textContent = "Players";
  const selects = d3Range(SLOTS).map(i => {
    const s = append(prow, "select", "chart-select");
    s.style.marginRight = "10px";
    s.addEventListener("change", () => { state.players[i] = s.value; onChange(); });
    return s;
  });
  const toggle = append(prow, "label", "chart-toggle");
  const box = append(toggle, "input");
  box.type = "checkbox";
  box.addEventListener("change", () => { state.tiers = box.checked; onChange(); });
  append(toggle, "span").textContent = "Tier references (Top 10, >100)";
  return () => {
    gButtons.forEach(([v, b]) => b.setAttribute("aria-pressed", String(state.gender === v)));
    vButtons.forEach(([v, b]) => b.setAttribute("aria-pressed", String(state.view === v)));
    const options = data.players.filter(p => p.gender === state.gender);
    selects.forEach((s, i) => {
      s.innerHTML = `<option value="">${i ? "(none)" : "(choose a player)"}</option>` +
        options.map(p => `<option value="${p.player}">${p.player} (${p.n_matches})</option>`).join("");
      s.value = state.players[i] ?? "";
    });
    box.checked = state.tiers;
  };
}

const d3Range = n => Array.from({ length: n }, (_, i) => i);

/* ---------- (a) radar ---------- */

function buildRadar({ d3, theme, tooltip, plot, data, compact, isStatic = false }) {
  const width = Math.max(theme.size.minWidth, plot.clientWidth || 680);
  // Print: shorter, so the three panels fit on two adjacent pages (fix.md ⑤).
  const height = compact ? 220 : isStatic ? 330 : Math.min(440, width * 0.62);
  const R = Math.min(width, height) / 2 - (compact ? 30 : 70);
  const cx = width / 2, cy = height / 2 + (compact ? 0 : 6);
  const svg = d3.select(plot).append("svg").attr("viewBox", `0 0 ${width} ${height}`).attr("role", "img")
    .attr("aria-label", "Radar of six performance percentiles");
  const inds = data.indicators;
  const angle = i => -Math.PI / 2 + (i * 2 * Math.PI) / inds.length;
  const r = d3.scaleLinear().domain([0, 100]).range([0, R]);
  const pt = (i, v) => [cx + r(v) * Math.cos(angle(i)), cy + r(v) * Math.sin(angle(i))];

  if (!compact) svg.append("text").attr("class", "panel-title").attr("x", 0).attr("y", 12).text("(a) Percentile profile (within gender)");
  const grid = svg.append("g");
  [25, 50, 75, 100].forEach(v => {
    grid.append("polygon").attr("points", inds.map((_, i) => pt(i, v).join(",")).join(" "))
      .attr("fill", "none").attr("stroke", v === 50 ? theme.color.ink3 : theme.color.grid);
    // Ring labels sit between the first two axes so they never collide with an axis label.
    if (!compact) {
      const a = -Math.PI / 2 + Math.PI / inds.length;
      grid.append("text").attr("class", "tick").attr("x", cx + r(v) * Math.cos(a) + 2).attr("y", cy + r(v) * Math.sin(a) - 2).text(v);
    }
  });
  inds.forEach((ind, i) => {
    const [x2, y2] = pt(i, 100);
    grid.append("line").attr("x1", cx).attr("y1", cy).attr("x2", x2).attr("y2", y2).attr("stroke", theme.color.grid);
    if (compact) return;
    const [lx, ly] = pt(i, 116);
    const anchor = Math.abs(Math.cos(angle(i))) < 0.2 ? "middle" : Math.cos(angle(i)) > 0 ? "start" : "end";
    const words = ind.label.split(" ");
    const t = grid.append("text").attr("class", "axis-title").attr("text-anchor", anchor).attr("x", lx).attr("y", ly);
    // Two lines max so labels stay inside the viewBox.
    const half = Math.ceil(words.length / 2);
    [words.slice(0, half).join(" "), words.slice(half).join(" ")]
      .filter(Boolean).forEach((line, k) => t.append("tspan").attr("x", lx).attr("dy", k ? "1.1em" : 0).text(line));
  });
  const gTiers = svg.append("g"), gPlayers = svg.append("g");
  const polygon = values => inds.map((ind, i) => pt(i, values[ind.key].pct).join(",")).join(" ");
  const symbol = name => d3.symbol(name === "square" ? d3.symbolSquare : name === "triangle" ? d3.symbolTriangle : d3.symbolCircle, 46)();

  function draw(series, tiers, animate) {
    const t = svg.transition().duration(animate ? DURATION : 0);
    gTiers.selectAll("polygon").data(tiers, d => d.tier).join("polygon")
      .attr("fill", "none").attr("stroke", theme.color.ink2).attr("stroke-width", 1.3)
      .attr("stroke-dasharray", d => TIER_STYLE[d.tier]).transition(t).attr("points", d => polygon(d.values));
    const g = gPlayers.selectAll("g.player").data(series, d => d.name).join(enter => {
      const e = enter.append("g").attr("class", "player");
      // Lines and points only: a filled area invites comparing areas, which depend on axis order (fix.md 3.3 ④).
      e.append("polygon").attr("fill", "none").attr("stroke-width", 1.8);
      return e;
    });
    g.select("polygon").attr("stroke", d => d.color).transition(t).attr("points", d => polygon(d.values));
    const verts = g.selectAll("path.vertex").data(d => inds.map((ind, i) => ({ p: d, ind, i })), v => v.ind.key).join("path")
      .attr("class", "vertex").attr("d", v => symbol(v.p.marker)).attr("fill", v => v.p.color)
      .attr("stroke", theme.color.surface);
    verts.transition(t).attr("transform", v => `translate(${pt(v.i, v.p.values[v.ind.key].pct).join(",")})`);
    tooltip.attach(verts, v => {
      const x = v.p.values[v.ind.key];
      return [`${v.p.name} — ${v.ind.label}`, [["Value", `${pct(x.rate, 1)} [${pct(x.ci_low, 1)}, ${pct(x.ci_high, 1)}]`],
        ["Counts", `${num(x.count)} of ${num(x.of)}`], ["Percentile (within gender)", x.pct.toFixed(0)],
        ["Matches", num(v.p.n_matches)]]];
    });
  }

  return { draw };
}

/* ---------- (a) alternative: grouped dot plot ---------- */

function buildDots({ d3, theme, tooltip, plot, data }) {
  const width = Math.max(theme.size.minWidth, plot.clientWidth || 680);
  const inds = data.indicators;
  const m = { top: 30, right: 20, bottom: 40, left: 230 }, rowH = 34;
  const height = m.top + inds.length * rowH + m.bottom;
  const svg = d3.select(plot).append("svg").attr("viewBox", `0 0 ${width} ${height}`).attr("role", "img")
    .attr("aria-label", "Dot plot of six performance percentiles");
  const x = d3.scaleLinear().domain([0, 100]).range([m.left, width - m.right]);
  svg.append("text").attr("class", "panel-title").attr("x", 0).attr("y", 12).text("(a) Percentile profile (within gender)");
  [0, 25, 50, 75, 100].forEach(v => {
    svg.append("line").attr("class", "grid-line").attr("x1", x(v)).attr("x2", x(v)).attr("y1", m.top).attr("y2", height - m.bottom)
      .attr("stroke", v === 50 ? theme.color.ink3 : null);
    svg.append("text").attr("class", "tick").attr("x", x(v)).attr("y", height - m.bottom + 14).attr("text-anchor", "middle").text(v);
  });
  svg.append("text").attr("class", "axis-title").attr("x", (m.left + width - m.right) / 2).attr("y", height - 6)
    .attr("text-anchor", "middle").text("Percentile within gender (unforced errors reversed: higher = fewer)");
  inds.forEach((ind, i) => svg.append("text").attr("class", "tick").attr("x", m.left - 10).attr("y", m.top + i * rowH + rowH / 2)
    .attr("dy", "0.32em").attr("text-anchor", "end").style("fill", theme.color.ink2).text(ind.label));
  const symbol = name => d3.symbol(name === "square" ? d3.symbolSquare : name === "triangle" ? d3.symbolTriangle : d3.symbolCircle, 52)();

  function draw(series, tiers) {
    const n = series.length + tiers.length;
    const off = k => (k - (n - 1) / 2) * 6;   // small vertical dodge so overlapping markers stay visible
    inds.forEach((ind, i) => {
      const y = m.top + i * rowH + rowH / 2;
      tiers.forEach((t, k) => svg.append("line").attr("x1", x(t.values[ind.key].pct)).attr("x2", x(t.values[ind.key].pct))
        .attr("y1", y - 9).attr("y2", y + 9).attr("stroke", theme.color.ink2).attr("stroke-width", 1.6)
        .attr("stroke-dasharray", TIER_STYLE[t.tier] === "5 3" ? null : "2 2"));
      series.forEach((p, k) => {
        const v = p.values[ind.key];
        const mark = svg.append("path").attr("d", symbol(p.marker)).attr("fill", p.color).attr("stroke", theme.color.surface)
          .attr("transform", `translate(${x(v.pct)},${y + off(k)})`);
        tooltip.attach(mark, () => [`${p.name} — ${ind.label}`, [["Value", `${pct(v.rate, 1)} [${pct(v.ci_low, 1)}, ${pct(v.ci_high, 1)}]`],
          ["Percentile (within gender)", v.pct.toFixed(0)], ["Matches", num(p.n_matches)]]]);
      });
    });
  }
  return { draw };
}

/* ---------- (c) skill vs tactics: ρ with rank ---------- */

function drawSkill({ d3, theme, tooltip, plot, skill }) {
  const width = Math.max(theme.size.minWidth, plot.clientWidth || 680);
  const keys = [...new Map(skill.rows.map(r => [r.key, r])).values()];
  const groups = [["skill", "Skill"], ["tactics", "Tactics"]];
  const m = { top: 34, bottom: 44, left: Math.min(250, width * 0.36), right: 12 }, rowH = 22, groupH = 22, gap = 44;
  const height = m.top + keys.length * rowH + groups.length * groupH + m.bottom;
  const svg = d3.select(plot).append("svg").attr("viewBox", `0 0 ${width} ${height}`).attr("role", "img")
    .attr("aria-label", "Spearman correlation of each skill and tactics measure with rank, men and women");
  // Gender is a facet (two columns), so fill can carry significance: filled = CI excludes 0 (book rule).
  const colW = (width - m.left - m.right - gap) / 2;
  const ext = Math.max(0.5, d3.max(skill.rows, r => Math.max(Math.abs(r.rho_ci_low), Math.abs(r.rho_ci_high))));
  let y = m.top;
  const pos = {};
  groups.forEach(([g, label]) => {
    svg.append("text").attr("class", "panel-title").attr("x", 0).attr("y", y + groupH - 6).text(label);
    y += groupH;
    keys.filter(k => k.group === g).forEach(k => {
      pos[k.key] = y + rowH / 2;
      svg.append("text").attr("class", "tick").attr("x", m.left - 10).attr("y", pos[k.key]).attr("dy", "0.32em")
        .attr("text-anchor", "end").style("fill", theme.color.ink2)
        .text(`${k.key === "composite" ? "Composite index" : k.label} (${k.source})`);
      y += rowH;
    });
  });
  const base = y;
  [["M", "Men"], ["W", "Women"]].forEach(([g, label], i) => {
    const left = m.left + i * (colW + gap);
    const x = d3.scaleLinear().domain([-ext, ext]).nice().range([left, left + colW]);
    svg.append("text").attr("class", "panel-title").attr("x", left + colW / 2).attr("y", m.top - 14).attr("text-anchor", "middle").text(label);
    x.ticks(4).forEach(v => {
      svg.append("line").attr("class", "grid-line").attr("x1", x(v)).attr("x2", x(v)).attr("y1", m.top).attr("y2", base);
      svg.append("text").attr("class", "tick").attr("x", x(v)).attr("y", base + 14).attr("text-anchor", "middle").text(v.toFixed(1));
    });
    svg.append("line").attr("x1", x(0)).attr("x2", x(0)).attr("y1", m.top).attr("y2", base).attr("stroke", theme.color.ink);
    skill.rows.filter(r => r.gender === g).forEach(r => {
      const yy = pos[r.key];
      const sig = r.rho_ci_low > 0 || r.rho_ci_high < 0;
      const mk = theme.sigMark(sig, theme.role.accent, theme.color.surface);
      svg.append("line").attr("x1", x(r.rho_ci_low)).attr("x2", x(r.rho_ci_high)).attr("y1", yy).attr("y2", yy).attr("stroke", theme.role.accent);
      const dot = svg.append("circle").attr("class", "mark").attr("cx", x(r.rho)).attr("cy", yy).attr("r", r.key === "composite" ? 5 : 4)
        .attr("fill", mk.fill).attr("stroke", mk.stroke).attr("stroke-width", 1.5);
      tooltip.attach(dot, () => [`${r.label} — ${label}`, [["Spearman ρ with ln rank", `${r.rho.toFixed(2)} [${r.rho_ci_low.toFixed(2)}, ${r.rho_ci_high.toFixed(2)}]`],
        ["Player-matches (matches)", `${num(r.n)} (${num(r.n_matches)})`], ["Source figure", r.source],
        ["Computed", r.from === "recomputed" ? "recomputed from player-match data" : r.from]]]);
    });
  });
  svg.append("text").attr("class", "axis-title").attr("x", (m.left + width - m.right) / 2).attr("y", height - 6).attr("text-anchor", "middle")
    .text("Spearman ρ with ln(rank): negative = higher among better-ranked players");
}

function skillNote(skill) {
  const mm = skill.meta;
  // Kept short (the dots carry the numbers) so panel (c) and its note stay on one printed page.
  return `Lower-ranked players slice and vary more, which looks like defending (2.3), not a choice that wins. ` +
    `ρ: ${mm.rho}. CIs: ${mm.ci_method}; filled = CI excludes 0. Composite: as in (b). Sources: 2.2, 2.3, A4. In charted matches only.`;
}

/* ---------- (b) scatter ---------- */

function buildScatter({ d3, theme, tooltip, plot, data, points, isStatic = false }) {
  const width = Math.max(theme.size.minWidth, plot.clientWidth || 680);
  const height = isStatic ? 240 : Math.round(Math.min(380, Math.max(280, width * 0.5)));
  const m = { top: 14, right: 16, bottom: 46, left: 54 };
  const svg = d3.select(plot).append("svg").attr("viewBox", `0 0 ${width} ${height}`).attr("role", "img")
    .attr("aria-label", "Composite index against rank at the event");
  const ranked = points.filter(d => d.rank != null);
  const x = d3.scaleLog().domain([1, d3.max(ranked, d => d.rank) * 1.1]).range([m.left, width - m.right]);
  const y = d3.scaleLinear().domain([0, 100]).range([height - m.bottom, m.top]);
  [0, 25, 50, 75, 100].forEach(v => {
    svg.append("line").attr("class", "grid-line").attr("x1", m.left).attr("x2", width - m.right).attr("y1", y(v)).attr("y2", y(v));
    svg.append("text").attr("class", "tick").attr("x", m.left - 8).attr("y", y(v)).attr("dy", "0.32em").attr("text-anchor", "end").text(v);
  });
  [1, 2, 5, 10, 20, 50, 100, 200, 500].filter(v => v <= x.domain()[1]).forEach(v => {
    svg.append("text").attr("class", "tick").attr("x", x(v)).attr("y", height - m.bottom + 16).attr("text-anchor", "middle").text(v);
  });
  svg.append("text").attr("class", "axis-title").attr("x", (m.left + width - m.right) / 2).attr("y", height - 8)
    .attr("text-anchor", "middle").text("Player's rank at the event (log scale)");
  svg.append("text").attr("class", "axis-title").attr("transform", `translate(14,${(m.top + height - m.bottom) / 2}) rotate(-90)`)
    .attr("text-anchor", "middle").text("Composite index (percentile, 0–100)");
  const gBands = svg.append("g"), gDots = svg.append("g"), gHi = svg.append("g");
  const stat = svg.append("text").attr("class", "stat-box").attr("x", width - m.right - 4).attr("y", m.top + 12).attr("text-anchor", "end");
  const RANGE = { "Top 10": [1, 10], "11–50": [11, 50], "51–100": [51, 100], ">100": [101, x.domain()[1]] };

  function draw(gender, series, animate) {
    const t = svg.transition().duration(animate ? DURATION : 0);
    const rows = ranked.filter(d => d.gender === gender);
    const dots = gDots.selectAll("circle").data(rows, d => `${d.match_id}|${d.player}`).join(
      enter => enter.append("circle").attr("r", 2.4).attr("opacity", 0),
      update => update,
      exit => exit.remove()
    ).attr("cx", d => x(d.rank)).attr("cy", d => y(d.index)).attr("fill", theme.color.ink3);
    dots.transition(t).attr("opacity", series.length ? 0.22 : 0.4);
    tooltip.attach(dots, d => [`${d.player}`, [["Match", d.match_label], ["Rank", `${d.rank}`], ["Composite index", d.index.toFixed(0)]]]);
    dots.attr("tabindex", null);

    // Tier mean ± CI as bands spanning the tier's rank range.
    const tiers = data.tiers.filter(tt => tt.gender === gender);
    const band = gBands.selectAll("g").data(tiers, d => d.tier).join(enter => {
      const e = enter.append("g");
      e.append("rect").attr("fill", theme.color.ink).attr("fill-opacity", 0.1);
      e.append("line").attr("stroke", theme.color.ink).attr("stroke-width", 2);
      e.append("text").attr("class", "tick").attr("text-anchor", "middle");
      return e;
    });
    band.select("rect").transition(t).attr("x", d => x(RANGE[d.tier][0])).attr("width", d => x(RANGE[d.tier][1]) - x(RANGE[d.tier][0]))
      .attr("y", d => y(d.index_ci_high)).attr("height", d => y(d.index_ci_low) - y(d.index_ci_high));
    band.select("line").transition(t).attr("x1", d => x(RANGE[d.tier][0])).attr("x2", d => x(RANGE[d.tier][1]))
      .attr("y1", d => y(d.mean_index)).attr("y2", d => y(d.mean_index));
    band.select("text").text(d => `${d.tier}: ${d.mean_index.toFixed(0)}`).transition(t)
      .attr("x", d => Math.sqrt(x(RANGE[d.tier][0]) * x(RANGE[d.tier][1]))).attr("y", d => y(d.index_ci_high) - 5);

    // Selected players on top, in their radar colours and markers.
    const hi = series.flatMap(s => rows.filter(d => d.player === s.name).map(d => ({ ...d, s })));
    gHi.selectAll("path").data(hi, d => `${d.match_id}|${d.player}`).join("path")
      .attr("d", d => d3.symbol(d.s.marker === "square" ? d3.symbolSquare : d.s.marker === "triangle" ? d3.symbolTriangle : d3.symbolCircle, 34)())
      .attr("fill", d => d.s.color).attr("stroke", theme.color.surface)
      .attr("transform", d => `translate(${x(d.rank)},${y(d.index)})`);
    const c = data.rank_index_correlation.find(cc => cc.gender === gender);
    stat.text(`Spearman ρ(ln rank, index) = ${c.rho.toFixed(2)} [${c.rho_ci_low.toFixed(2)}, ${c.rho_ci_high.toFixed(2)}], n = ${num(c.n)}`);
  }

  return { draw };
}

/* ---------- text ---------- */

function legendHTML(theme, series, tiers) {
  const sym = (s, c) => `<svg width="14" height="12" viewBox="-7 -6 14 12" aria-hidden="true"><path d="${
    s === "square" ? "M-4,-4H4V4H-4Z" : s === "triangle" ? "M0,-5L4.5,3.5H-4.5Z" : "M-4,0A4,4 0 1,0 4,0A4,4 0 1,0 -4,0"}" fill="${c}"/></svg>`;
  return series.map(s => `<span>${sym(s.marker, s.color)}${s.name} (${s.n_matches} matches)</span>`)
    .concat(tiers.map(t => `<span><svg width="22" height="12" aria-hidden="true"><path d="M1 6H21" stroke="${theme.color.ink2}" stroke-width="1.3" stroke-dasharray="${TIER_STYLE[t.tier]}"/></svg>Tier ${t.tier} (pooled)</span>`))
    .join("");
}

// stacked: CI on a second line (screen, five columns); print tables have two data columns and stay on one line.
function tableHTML(data, series, tiers, stacked) {
  const cols = series.map(s => ({ name: s.name, values: s.values })).concat(tiers.map(t => ({ name: `Tier ${t.tier}`, values: t.values })));
  if (!cols.length) return "";
  return `<table><thead><tr><th class="l">Indicator</th>${cols.map(c => `<th>${c.name}</th>`).join("")}</tr></thead><tbody>
    ${data.indicators.map(ind => `<tr><td class="l">${ind.label}</td>${cols.map(c => {
      const v = c.values[ind.key];
      // CI and percentile on a second line keep five columns inside 1024 px without scrolling.
      return `<td>${pct(v.rate, 1)}${stacked ? "<br>" : " "}<span class="muted">[${pct(v.ci_low, 1)}, ${pct(v.ci_high, 1)}] · p${v.pct.toFixed(0)}</span></td>`;
    }).join("")}</tr>`).join("")}</tbody></table>`;
}

// String assembly from the JSON only.
function takeawayText(data, state) {
  const t = k => data.tiers.find(x => x.gender === state.gender && x.tier === k);
  const c = data.rank_index_correlation.find(x => x.gender === state.gender);
  const g = state.gender === "M" ? "men" : "women";
  return `Composite index for ${g}: ${t("Top 10").mean_index.toFixed(0)} in the top 10, ${t("11–50").mean_index.toFixed(0)} for 11–50, ` +
    `${t("51–100").mean_index.toFixed(0)} for 51–100 and ${t(">100").mean_index.toFixed(0)} outside the top 100 (Spearman ρ with rank ${c.rho.toFixed(2)}).`;
}

// fix.md 3.3 ③: (b) is a validity check, not a finding.
function bHeading(data, state) {
  const c = data.rank_index_correlation.find(x => x.gender === state.gender);
  return `(b) As expected, the composite index falls with rank (ρ = ${c.rho.toFixed(2)}); it partly measures winning itself.`;
}

function noteText(data, state) {
  const mm = data.meta;
  return `Sample ${mm.sample}: ${mm.description}, ${mm.period}, ${num(mm.player_matches)} player-matches; players with ≥ ${mm.min_matches} ` +
    `matches: ${mm.players[state.gender]} ${state.gender === "M" ? "men" : "women"}. Percentiles ${mm.percentiles}. Unforced errors are ` +
    `reversed (higher = fewer errors). ${mm.notes.charAt(0).toUpperCase()}${mm.notes.slice(1)}. CIs: ${mm.ci_method}. The index also reflects the opponent; in charted matches only.`;
}

function append(parent, tag, className) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  parent.append(el);
  return el;
}
