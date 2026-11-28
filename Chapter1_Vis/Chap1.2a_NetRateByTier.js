// Chap1.2a — Net approaches by ranking tier. Mean share of points a player spent at the net,
// by the player's rank at the event, men and women side by side (or pooled), per surface.
// Optional layer: every player-match as a dot, so the spread behind each mean is visible.
// Reads pre-aggregated JSON only; no statistics in the browser.

import { pct, ci, num } from "../Shared_Vis/format.js";

// Produced by src/ch1_net_rate.py; fields in Data/processed/ch1/net_rate_by_tier.md.
const DATA = "Data/processed/ch1/net_rate_by_tier.json";

export const meta = {
  id: "Chap1.2a",
  title: "Net approaches by ranking tier",
  takeaway: "In charted matches, net play barely varies with ranking tier.",
  data: [DATA]
};

const SURFACES = [["all", "All"], ["Hard", "Hard"], ["Clay", "Clay"], ["Grass", "Grass"]];
const VIEWS = [["split", "Men and women"], ["pooled", "Pooled"]];
const LABEL = { M: "Men", W: "Women", all: "All players" };
const DURATION = 300;
const states = new WeakMap();

export async function render(container, ctx) {
  const { d3, theme, tooltip, loadJSON, options = {} } = ctx;
  const compact = Boolean(options.compact);
  const data = await loadJSON(DATA);

  const state = states.get(container) ?? { surface: "all", view: "split", dots: false };
  states.set(container, state);
  if (compact) Object.assign(state, { surface: "all", view: "split", dots: false });

  container.replaceChildren();
  const sync = compact ? null : buildControls(container, state, () => update(true));
  const takeaway = compact ? null : append(container, "p", "chart-takeaway");
  const legend = compact ? null : append(container, "div", "figure-legend");
  const plot = append(container, "div", "chart-plot");
  const note = compact ? null : append(container, "p", "data-note");

  const chart = buildChart({ d3, theme, tooltip, plot, data, compact });
  update(false);

  function update(animate) {
    const genders = state.view === "split" ? ["M", "W"] : ["all"];
    const cells = data.cells.filter(c => c.surface === state.surface && genders.includes(c.gender));
    const points = state.dots ? data.points.filter(p => (state.surface === "all" || p.surface === state.surface)) : [];
    chart.draw({ cells, points, genders, state, animate });
    if (compact) return;
    sync();
    legend.innerHTML = legendHTML(theme, genders, cells, state);
    takeaway.textContent = takeawayText(cells, genders, state);
    note.textContent = noteText(data, state);
  }
}

/* ---------- controls ---------- */

function buildControls(container, state, onChange) {
  const wrap = append(container, "div", "chart-controls");
  const syncs = [["Surface", "surface", SURFACES], ["Show", "view", VIEWS]].map(([label, key, choices]) => {
    const row = filterRow(wrap, label);
    const buttons = choices.map(([value, text]) => button(row, text, () => { state[key] = value; onChange(); }, value));
    return () => buttons.forEach(b => b.setAttribute("aria-pressed", String(state[key] === b.dataset.value)));
  });
  const row = wrap.querySelectorAll(".filter-row")[1];
  const dots = button(row, "Individual player-matches", () => { state.dots = !state.dots; onChange(); }, "dots");
  dots.style.marginLeft = "14px";
  syncs.push(() => dots.setAttribute("aria-pressed", String(state.dots)));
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

/* ---------- chart ---------- */

function buildChart({ d3, theme, tooltip, plot, data, compact }) {
  const width = Math.max(theme.size.minWidth, plot.clientWidth || 680);
  const height = compact ? 160 : 360;
  const m = compact ? { top: 10, right: 8, bottom: 24, left: 8 } : { top: 18, right: 16, bottom: 64, left: 56 };
  const svg = d3.select(plot).append("svg").attr("viewBox", `0 0 ${width} ${height}`).attr("role", "img")
    .attr("aria-label", "Share of points at the net by ranking tier");
  const hatch = theme.addMaskedPattern(svg);

  const x = d3.scaleBand().domain(data.tiers).range([m.left, width - m.right]).paddingInner(0.28).paddingOuter(0.12);
  const xs = d3.scaleBand().range([0, x.bandwidth()]).padding(0.1);
  const y = d3.scaleLinear().range([height - m.bottom, m.top]);
  // Two fixed y-ranges: means only, or with every player-match (much wider).
  const yMaxMeans = d3.max(data.cells, c => c.ci_high ?? 0) * 1.25;
  const yMaxDots = d3.max(data.points, p => p.rate) * 1.05;

  const gGrid = svg.append("g");
  const gYAxis = svg.append("g");
  const gDots = svg.append("g");
  const gBars = svg.append("g");
  const gWhisk = svg.append("g").attr("stroke", theme.color.ink).attr("stroke-width", 1);
  const gLabels = svg.append("g");
  const gN = svg.append("g");
  const gHit = svg.append("g");

  if (!compact) {
    svg.append("line").attr("class", "axis-line").attr("x1", m.left).attr("x2", width - m.right)
      .attr("y1", height - m.bottom).attr("y2", height - m.bottom);
    svg.append("g").selectAll("text").data(data.tiers).join("text").attr("class", "tick")
      .attr("x", d => x(d) + x.bandwidth() / 2).attr("y", height - m.bottom + 30).attr("text-anchor", "middle")
      .style("font-size", "12px").style("fill", theme.color.ink2).text(d => d);
    svg.append("text").attr("class", "axis-title").attr("x", (m.left + width - m.right) / 2).attr("y", height - 8)
      .attr("text-anchor", "middle").text("Player's ATP/WTA rank at the event");
    svg.append("text").attr("class", "axis-title")
      .attr("transform", `translate(14,${(m.top + height - m.bottom) / 2}) rotate(-90)`).attr("text-anchor", "middle")
      .text("Share of points at the net (%)");
  } else {
    svg.append("g").selectAll("text").data(data.tiers).join("text").attr("class", "tick")
      .attr("x", d => x(d) + x.bandwidth() / 2).attr("y", height - 6).attr("text-anchor", "middle").text(d => d);
  }

  // Gender is a shape, not a colour (fix.md ②): one neutral hue; women's bars and dots are hollow.
  const colorOf = () => theme.role.accent;
  const fillOf = g => g === "W" ? theme.color.surface : theme.role.accent;
  const key = d => `${d.tier}|${d.gender}`;

  function draw({ cells, points, genders, state, animate }) {
    const t = svg.transition().duration(animate ? DURATION : 0);
    xs.domain(genders);
    y.domain([0, state.dots ? yMaxDots : yMaxMeans]).nice();
    const bx = d => x(d.tier) + xs(d.gender);

    if (!compact) {
      const ticks = y.ticks(5);
      gGrid.selectAll("line").data(ticks, d => d).join("line").attr("class", "grid-line")
        .attr("x1", m.left).attr("x2", width - m.right).transition(t).attr("y1", d => y(d)).attr("y2", d => y(d));
      gYAxis.selectAll("text").data(ticks, d => d).join("text").attr("class", "tick").attr("x", m.left - 8)
        .attr("dy", "0.32em").attr("text-anchor", "end").text(d => pct(d)).transition(t).attr("y", d => y(d));
    }

    // Player-match dots: deterministic jitter so redraws do not shuffle them.
    const jitter = i => ((Math.sin(i * 12.9898) * 43758.5453) % 1 + 1) % 1;
    const visibleDots = points.map((p, i) => ({ ...p, i, g: state.view === "split" ? p.gender : "all" }));
    const dots = gDots.selectAll("circle").data(visibleDots, d => `${d.player}|${d.match}`).join(
      enter => enter.append("circle").attr("r", 2.2).attr("opacity", 0),
      update => update,
      exit => exit.transition(t).attr("opacity", 0).remove()
    ).attr("fill", d => fillOf(d.g)).attr("stroke", d => colorOf(d.g)).attr("stroke-width", 0.8);
    dots.transition(t).attr("opacity", 0.35)
      .attr("cx", d => x(d.tier) + xs(d.g) + xs.bandwidth() * (0.15 + 0.7 * jitter(d.i)))
      .attr("cy", d => y(d.rate));
    tooltip.attach(dots, d => [d.player, [["Match", d.match], ["Rank", `${d.rank}`],
      ["At the net", `${pct(d.rate, 1)} (${num(d.net_pts)} of ${num(d.points)} points)`]]]);
    dots.attr("tabindex", null);

    // With the dot layer on, bars turn translucent so the dots stay visible behind them.
    gBars.selectAll("rect").data(cells, key).join(
      enter => enter.append("rect").attr("x", bx).attr("width", xs.bandwidth()).attr("y", y(0)).attr("height", 0),
      update => update,
      exit => exit.transition(t).attr("height", 0).attr("y", y(0)).remove()
    ).attr("fill", d => d.masked ? hatch : fillOf(d.gender)).attr("stroke", d => colorOf(d.gender)).attr("stroke-width", 1.4)
      .transition(t).attr("x", bx).attr("width", xs.bandwidth())
      .attr("fill-opacity", state.dots ? 0.25 : 1)
      .attr("y", d => y(d.mean ?? 0)).attr("height", d => y(0) - y(d.mean ?? 0));

    const cap = Math.min(5, xs.bandwidth() / 5);
    const cx = d => bx(d) + xs.bandwidth() / 2;
    const whisker = d => d.mean == null ? "" :
      `M${cx(d) - cap},${y(d.ci_low)}H${cx(d) + cap}M${cx(d)},${y(d.ci_low)}V${y(d.ci_high)}M${cx(d) - cap},${y(d.ci_high)}H${cx(d) + cap}`;
    gWhisk.selectAll("path").data(cells, key).join("path").attr("fill", "none").transition(t).attr("d", whisker);

    if (!compact) {
      gLabels.selectAll("text").data(cells, key).join("text").attr("class", "point-label").attr("text-anchor", "middle")
        .text(d => d.mean == null ? "" : pct(d.mean, 1))
        .transition(t).attr("x", cx).attr("y", d => y(Math.max(d.ci_high ?? 0, d.mean ?? 0)) - 6)
        .attr("opacity", state.dots ? 0 : 1);
      gN.selectAll("text").data(cells, key).join("text").attr("class", "tick").attr("text-anchor", "middle")
        .text(d => `n=${d.n}`).transition(t).attr("x", cx).attr("y", height - m.bottom + 14);
    }

    const hits = gHit.selectAll("rect").data(cells, key).join("rect").attr("class", "hit")
      .attr("x", bx).attr("width", xs.bandwidth()).attr("y", m.top).attr("height", height - m.bottom - m.top)
      .attr("aria-label", d => `${LABEL[d.gender]}, ${d.tier}: ${pct(d.mean, 1)} of points at the net`);
    tooltip.attach(hits, d => [`${LABEL[d.gender]}, rank ${d.tier}`, [
      ["Mean share at the net", pct(d.mean, 1)], ["95% CI (cluster bootstrap)", ci(d.ci_low, d.ci_high, 1)],
      ["Median", pct(d.median, 1)], ["Player-matches", num(d.n)], ["Players", num(d.n_players)],
      ...(d.masked ? [["Note", "masked (n < 30)"]] : [])]]);
    // Dots sit under the hit areas; when shown, hit areas step aside so dots can be hovered.
    gHit.style("pointer-events", state.dots ? "none" : null);
  }

  return { draw };
}

/* ---------- text ---------- */

function surfaceName(s) {
  return s === "all" ? "all surfaces" : s.toLowerCase();
}

// String assembly from the JSON means only.
function takeawayText(cells, genders, state) {
  const get = (g, t) => cells.find(c => c.gender === g && c.tier === t);
  const parts = genders.map(g => {
    const top = get(g, "Top 10"), low = get(g, ">100");
    if (!top?.mean || !low?.mean) return null;
    return `${LABEL[g].toLowerCase()} ranked in the top 10 came to the net on ${pct(top.mean, 1)} of points ` +
      `vs ${pct(low.mean, 1)} for those outside the top 100${low.masked ? " (n < 30)" : ""}`;
  }).filter(Boolean);
  if (!parts.length) return "No data for this selection.";
  const text = parts.join("; ");
  return `${text.charAt(0).toUpperCase()}${text.slice(1)} — ${surfaceName(state.surface)}.`;
}

function noteText(data, state) {
  const mm = data.meta;
  const ex = data.excluded.find(e => e.gender === "all" && e.surface === state.surface);
  return `Sample ${mm.sample}: ${mm.description}, ${mm.period}, ${num(mm.matches)} matches, ` +
    `${num(mm.player_matches_ranked)} ranked player-matches (${num(ex?.unranked)} unranked excluded in this view). ` +
    `Net share = ${mm.rate_definition}. Rank = ${mm.rank}. Bars: mean of player-matches; error bars: ${mm.ci_method}. ` +
    `${mm.imputed_zero} player-matches with no net play were set to 0. In charted matches only.`;
}

function legendHTML(theme, genders, cells, state) {
  const icon = inner => `<svg width="18" height="12" viewBox="0 0 18 12" aria-hidden="true">${inner}</svg>`;
  const items = genders.map(g => {
    const c = theme.role.accent, f = g === "W" ? theme.color.surface : c;
    return `<span>${icon(`<rect x="2" y="1" width="14" height="10" fill="${f}" stroke="${c}" stroke-width="1.4"/>`)}${LABEL[g]}</span>`;
  });
  items.push(`<span>${icon(`<path d="M6 2H12M9 2V10M6 10H12" stroke="${theme.color.ink}" fill="none"/>`)}95% CI</span>`);
  if (cells.some(c => c.masked)) items.push(`<span><i class="swatch masked-swatch"></i>Masked: n &lt; ${theme.MASK_N}</span>`);
  if (state.dots) items.push(`<span>${icon(`<circle cx="9" cy="6" r="2.5" fill="${theme.color.ink3}"/>`)}One player in one match</span>`);
  return items.join("");
}

function append(parent, tag, className) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  parent.append(el);
  return el;
}
