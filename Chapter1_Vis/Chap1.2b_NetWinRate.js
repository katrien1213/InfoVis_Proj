// Chap1.2b — Winning at the net. Share of points won when a player was at the net
// (MCP NetPoints row), after an approach (Approach row), and in points where they hit a
// volley (parsed from the shot codes), by the player's rank tier. 95% CIs: cluster bootstrap by match (fix.md ④).
// Reads pre-aggregated JSON only.

import { pct, ci, num } from "../Shared_Vis/format.js";

// Produced by src/ch1_volley_win_rate.py; fields in Data/processed/ch1/volley_win_rate.md.
const DATA = "Data/processed/ch1/volley_win_rate.json";

export const meta = {
  id: "Chap1.2b",
  title: "Winning at the net",
  takeaway: "Players win about two in three net points, fewer of the points in which they hit a volley.",
  data: [DATA]
};

const GENDERS = [["all", "All"], ["M", "Men"], ["W", "Women"]];
const SURFACES = [["all", "All"], ["Hard", "Hard"], ["Clay", "Clay"], ["Grass", "Grass"]];
// Three measures told apart by fill style, not only colour: solid, light, outline.
const MEASURES = [
  { key: "net", label: "Net points (MCP NetPoints)", short: "Net points", style: "solid" },
  { key: "approach", label: "Approach points (MCP Approach)", short: "Approach points", style: "light" },
  { key: "volley", label: "Points with a volley (parsed shots)", short: "Volley points", style: "outline" }
];
const DURATION = 300;
const states = new WeakMap();

export async function render(container, ctx) {
  const { d3, theme, tooltip, loadJSON, options = {} } = ctx;
  const compact = Boolean(options.compact);
  const data = await loadJSON(DATA);

  const state = states.get(container) ?? { gender: "all", surface: "all" };
  states.set(container, state);
  if (compact) Object.assign(state, { gender: "all", surface: "all" });

  container.replaceChildren();
  const sync = compact ? null : buildControls(container, state, () => update(true));
  const takeaway = compact ? null : append(container, "p", "chart-takeaway");
  const legend = compact ? null : append(container, "div", "figure-legend");
  const plot = append(container, "div", "chart-plot");
  const note = compact ? null : append(container, "p", "data-note");

  const chart = buildChart({ d3, theme, tooltip, plot, data, compact });
  update(false);

  function update(animate) {
    const cells = data.cells.filter(c => c.gender === state.gender && c.surface === state.surface);
    // One gender is shown at a time (a filter), so colour stays neutral: gender is never a colour (fix.md ②).
    const color = theme.role.accent;
    chart.draw(cells, color, animate);
    if (compact) return;
    sync();
    legend.innerHTML = legendHTML(theme, color, cells);
    takeaway.textContent = takeawayText(cells, state);
    note.textContent = noteText(data);
  }
}

/* ---------- controls ---------- */

function buildControls(container, state, onChange) {
  const wrap = append(container, "div", "chart-controls");
  const syncs = [["Gender", "gender", GENDERS], ["Surface", "surface", SURFACES]].map(([label, key, choices]) => {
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

/* ---------- chart ---------- */

function buildChart({ d3, theme, tooltip, plot, data, compact }) {
  const width = Math.max(theme.size.minWidth, plot.clientWidth || 680);
  const height = compact ? 160 : 360;
  const m = compact ? { top: 10, right: 8, bottom: 22, left: 8 } : { top: 22, right: 34, bottom: 52, left: 52 };
  const svg = d3.select(plot).append("svg").attr("viewBox", `0 0 ${width} ${height}`).attr("role", "img")
    .attr("aria-label", "Share of net points, approach points and volley points won, by ranking tier");
  const hatch = theme.addMaskedPattern(svg);

  // "All ranked" is a summary group, set apart from the four tiers by an extra gap.
  const gap = compact ? 10 : 24;
  const x = d3.scaleBand().domain(data.tiers).range([m.left, width - m.right - gap]).paddingInner(0.24).paddingOuter(0.06);
  const gx = t => x(t) + (t === "All ranked" ? gap : 0);
  const xm = d3.scaleBand().domain(MEASURES.map(d => d.key)).range([0, x.bandwidth()]).padding(0.08);
  const y = d3.scaleLinear().domain([0, 1]).range([height - m.bottom, m.top]);
  const base = height - m.bottom;

  if (!compact) {
    const ticks = [0, 0.25, 0.5, 0.75, 1];
    svg.append("g").selectAll("line").data(ticks).join("line").attr("class", "grid-line")
      .attr("x1", m.left).attr("x2", width - m.right).attr("y1", d => y(d)).attr("y2", d => y(d));
    svg.append("g").selectAll("text").data(ticks).join("text").attr("class", "tick").attr("x", m.left - 8)
      .attr("y", d => y(d)).attr("dy", "0.32em").attr("text-anchor", "end").text(d => pct(d));
    svg.append("text").attr("class", "axis-title")
      .attr("transform", `translate(14,${(m.top + base) / 2}) rotate(-90)`).attr("text-anchor", "middle")
      .text("Points won (%)");
    svg.append("text").attr("class", "axis-title").attr("x", (m.left + width - m.right) / 2).attr("y", height - 6)
      .attr("text-anchor", "middle").text("Player's ATP/WTA rank at the event");
    // Separator before the summary group.
    const sepX = gx("All ranked") - gap / 2 - (x.step() - x.bandwidth()) / 2;
    svg.append("line").attr("x1", sepX).attr("x2", sepX).attr("y1", m.top).attr("y2", base + 30)
      .attr("stroke", theme.color.rule);
  }
  svg.append("line").attr("class", "axis-line").attr("x1", m.left).attr("x2", width - m.right).attr("y1", base).attr("y2", base);
  svg.append("g").selectAll("text").data(data.tiers).join("text").attr("class", "tick")
    .attr("x", d => gx(d) + x.bandwidth() / 2).attr("y", base + (compact ? 14 : 18)).attr("text-anchor", "middle")
    .style("fill", theme.color.ink2).style("font-size", compact ? null : "12px").text(d => d);
  svg.append("line").attr("x1", m.left).attr("x2", width - m.right).attr("y1", y(0.5)).attr("y2", y(0.5))
    .attr("stroke", theme.color.ink2).attr("stroke-dasharray", "3 3");
  if (!compact) svg.append("text").attr("class", "tick").attr("x", width - m.right + 4).attr("y", y(0.5))
    .attr("dy", "0.32em").text("50%");

  const gBars = svg.append("g");
  const gWhisk = svg.append("g").attr("stroke", theme.color.ink).attr("stroke-width", 1);
  const gLabels = svg.append("g");
  const gHit = svg.append("g");
  const key = d => `${d.tier}|${d.measure}`;
  const bx = d => gx(d.tier) + xm(d.measure);
  const style = d => MEASURES.find(s => s.key === d.measure).style;

  function draw(cells, color, animate) {
    const t = svg.transition().duration(animate ? DURATION : 0);
    gBars.selectAll("rect").data(cells, key).join(
      enter => enter.append("rect").attr("x", bx).attr("width", xm.bandwidth()).attr("y", base).attr("height", 0),
      update => update,
      exit => exit.remove()
    ).attr("fill", d => d.masked ? hatch : style(d) === "outline" ? theme.color.surface : color)
      .attr("fill-opacity", d => style(d) === "light" && !d.masked ? 0.42 : 1)
      .attr("stroke", color).attr("stroke-width", d => style(d) === "outline" ? 1.5 : 0.8)
      .transition(t).attr("y", d => y(d.rate ?? 0)).attr("height", d => base - y(d.rate ?? 0));

    const cap = Math.min(4, xm.bandwidth() / 4);
    const cx = d => bx(d) + xm.bandwidth() / 2;
    const whisker = d => d.rate == null ? "" :
      `M${cx(d) - cap},${y(d.ci_low)}H${cx(d) + cap}M${cx(d)},${y(d.ci_low)}V${y(d.ci_high)}M${cx(d) - cap},${y(d.ci_high)}H${cx(d) + cap}`;
    gWhisk.selectAll("path").data(cells, key).join("path").attr("fill", "none").transition(t).attr("d", whisker);

    if (!compact) {
      gLabels.selectAll("text").data(cells, key).join("text").attr("class", "point-label").attr("text-anchor", "middle")
        .style("font-size", "10px").text(d => d.rate == null ? "" : `${Math.round(d.rate * 100)}`)
        .transition(t).attr("x", cx).attr("y", d => y(d.ci_high ?? d.rate ?? 0) - 5);
    }

    const hits = gHit.selectAll("rect").data(cells, key).join("rect").attr("class", "hit")
      .attr("x", bx).attr("width", xm.bandwidth()).attr("y", m.top).attr("height", base - m.top)
      .attr("aria-label", d => `${MEASURES.find(s => s.key === d.measure).short}, ${d.tier}: ${pct(d.rate, 1)} won`);
    tooltip.attach(hits, d => [`${MEASURES.find(s => s.key === d.measure).label} — ${d.tier}`, [
      ["Points won", `${pct(d.rate, 1)} ${ci(d.ci_low, d.ci_high, 1)}`],
      ["Won / played", `${num(d.won)} / ${num(d.n_points)}`],
      ["Player-matches", num(d.n_player_matches)],
      ...(d.masked ? [["Note", "masked (n < 30)"]] : [])]]);
  }

  return { draw };
}

/* ---------- text ---------- */

function sliceName({ gender, surface }) {
  const g = { all: "men and women", M: "men", W: "women" }[gender];
  return `${g}, ${surface === "all" ? "all surfaces" : surface.toLowerCase()}`;
}

// String assembly from the JSON rates only.
function takeawayText(cells, state) {
  const get = (tier, meas) => cells.find(c => c.tier === tier && c.measure === meas);
  const net = get("All ranked", "net"), app = get("All ranked", "approach"), vol = get("All ranked", "volley");
  const top = get("Top 10", "net"), low = get(">100", "net");
  if (!net?.rate) return "No data for this selection.";
  return `Players won ${pct(net.rate)} of net points, ${pct(app.rate)} of approach points and ${pct(vol.rate)} of points ` +
    `in which they hit a volley; top-10 players won ${pct(top.rate)} of net points vs ${pct(low.rate)} outside the top 100 — ` +
    `${sliceName(state)}.`;
}

function noteText(data) {
  const mm = data.meta;
  return `Sample ${mm.sample}: ${mm.description}, ${mm.period}, ${num(mm.matches)} matches, ` +
    `${num(mm.player_matches_ranked)} ranked player-matches (${num(mm.unranked_player_matches)} unranked excluded). ` +
    `Net and approach points: MCP NetPoints table (rows NetPoints and Approach). Volley points: ${mm.volley_rule}. ` +
    `Rates pool all points in a group; error bars: ${mm.ci_method}. Numbers above bars are percentages. In charted matches only.`;
}

function legendHTML(theme, color, cells) {
  const icon = inner => `<svg width="18" height="12" viewBox="0 0 18 12" aria-hidden="true">${inner}</svg>`;
  const items = [
    `<span>${icon(`<rect x="2" y="1" width="14" height="10" fill="${color}"/>`)}${MEASURES[0].label}</span>`,
    `<span>${icon(`<rect x="2" y="1" width="14" height="10" fill="${color}" fill-opacity="0.42" stroke="${color}" stroke-width="0.8"/>`)}${MEASURES[1].label}</span>`,
    `<span>${icon(`<rect x="2.5" y="1.5" width="13" height="9" fill="${theme.color.surface}" stroke="${color}" stroke-width="1.5"/>`)}${MEASURES[2].label}</span>`,
    `<span>${icon(`<path d="M6 2H12M9 2V10M6 10H12" stroke="${theme.color.ink}" fill="none"/>`)}95% CI (cluster bootstrap by match)</span>`
  ];
  if (cells.some(c => c.masked)) items.push(`<span><i class="swatch masked-swatch"></i>Masked: n &lt; ${theme.MASK_N}</span>`);
  return items.join("");
}

function append(parent, tag, className) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  parent.append(el);
  return el;
}
