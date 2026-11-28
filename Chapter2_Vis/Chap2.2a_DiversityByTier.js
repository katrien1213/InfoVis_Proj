// Chap2.2a — Tactical diversity by ranking tier. One histogram row per rank tier (shared x),
// showing how varied each player's shot mix was in a match (normalised Shannon entropy of
// shot types and/or directions), with mean ± cluster-bootstrap CI per series.
// Men and women are drawn separately by default: tiers differ in their gender mix.

import { pct, num } from "../Shared_Vis/format.js";

// Produced by src/ch2_diversity.py; fields in Data/processed/ch2/diversity_by_tier.md.
const DATA = "Data/processed/ch2/diversity_by_tier.json";

export const meta = {
  id: "Chap2.2a",
  title: "Tactical diversity by ranking tier",
  takeaway: "Higher-ranked players do not use a more varied shot mix.",
  data: [DATA, "Data/processed/ch2/diversity_player_match.csv"]
};

const INDICES = [["combined", "Combined"], ["type", "Shot types"], ["direction", "Directions"]];
const VIEWS = [["MW", "Men & women"], ["M", "Men"], ["W", "Women"], ["all", "Pooled"]];
const SURFACES = [["all", "All"], ["Hard", "Hard"], ["Clay", "Clay"], ["Grass", "Grass"]];
const LABEL = { M: "Men", W: "Women", all: "All players" };
const DURATION = 300;
const states = new WeakMap();

export async function render(container, ctx) {
  const { d3, theme, tooltip, loadJSON, options = {} } = ctx;
  const compact = Boolean(options.compact);
  const data = await loadJSON(DATA);

  const state = states.get(container) ?? { index: "combined", view: "MW", surface: "all" };
  states.set(container, state);
  if (compact) Object.assign(state, { index: "combined", view: "MW", surface: "all" });

  container.replaceChildren();
  const sync = compact ? null : buildControls(container, state, () => update(true));
  const takeaway = compact ? null : append(container, "p", "chart-takeaway");
  const legend = compact ? null : append(container, "div", "figure-legend");
  const plot = append(container, "div", "chart-plot");
  const note = compact ? null : append(container, "p", "data-note");

  const chart = buildChart({ d3, theme, tooltip, plot, data, compact });
  update(false);

  function update(animate) {
    const genders = state.view === "MW" ? ["M", "W"] : [state.view];
    const cells = data.cells.filter(c => c.index === state.index && c.surface === state.surface && genders.includes(c.gender));
    chart.draw({ cells, genders, edges: data.edges[state.index], animate });
    if (compact) return;
    sync();
    legend.innerHTML = legendHTML(theme, genders, cells);
    takeaway.textContent = takeawayText(cells, genders, state);
    note.textContent = noteText(data, state);
  }
}

/* ---------- controls ---------- */

function buildControls(container, state, onChange) {
  const wrap = append(container, "div", "chart-controls");
  const syncs = [["Index", "index", INDICES], ["Players", "view", VIEWS], ["Surface", "surface", SURFACES]]
    .map(([label, key, choices]) => {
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
  const left = compact ? 54 : 96, right = 16, top = 8;
  const rowH = compact ? 34 : 62, ciBand = compact ? 10 : 24, gap = compact ? 6 : 14;
  const rowStep = rowH + ciBand + gap;
  const height = top + rowStep * data.tiers.length + (compact ? 18 : 40);
  const svg = d3.select(plot).append("svg").attr("viewBox", `0 0 ${width} ${height}`).attr("role", "img")
    .attr("aria-label", "Histograms of the tactical diversity index by ranking tier");
  const hatch = theme.addMaskedPattern(svg);
  const x = d3.scaleLinear().range([left, width - right]);
  // Gender is a shape, not a colour (fix.md ②): one neutral hue; women's histograms and means are hollow.
  const colorOf = () => theme.role.accent;
  const rowTop = i => top + i * rowStep;

  const gAxis = svg.append("g");
  const rows = data.tiers.map((tier, i) => {
    const g = svg.append("g").attr("transform", `translate(0,${rowTop(i)})`);
    g.append("line").attr("class", "axis-line").attr("x1", left).attr("x2", width - right).attr("y1", rowH).attr("y2", rowH);
    g.append("text").attr("class", "panel-title").attr("x", left - 10).attr("y", rowH * 0.45).attr("text-anchor", "end").text(tier);
    const nLabel = g.append("text").attr("class", "tick").attr("x", left - 10).attr("y", rowH * 0.45 + 14).attr("text-anchor", "end");
    return { tier, g, gHist: g.append("g"), gMean: g.append("g"), gHit: g.append("g"), nLabel };
  });
  if (!compact) {
    svg.append("text").attr("class", "axis-title").attr("x", (left + width - right) / 2).attr("y", height - 6)
      .attr("text-anchor", "middle").text("Diversity index (normalised Shannon entropy; 1 = all categories used equally)");
  }

  function draw({ cells, genders, edges, animate }) {
    const t = svg.transition().duration(animate ? DURATION : 0);
    x.domain([edges[0], edges[edges.length - 1]]);
    const yMax = d3.max(cells, c => d3.max(c.shares)) || 1;
    const y = d3.scaleLinear().domain([0, yMax]).range([rowH, 4]);
    // Step outline of a histogram (shares per bin) as an area.
    const area = d3.area().curve(d3.curveStepAfter).x(d => x(d.x)).y0(rowH).y1(d => y(d.s));
    const steps = c => c.shares.map((s, i) => ({ x: edges[i], s })).concat([{ x: edges[edges.length - 1], s: c.shares.at(-1) }]);

    gAxis.call(gg => {
      const ticks = x.ticks(6);
      gg.selectAll("text").data(ticks, d => d).join("text").attr("class", "tick").attr("text-anchor", "middle")
        .attr("y", top + rowStep * data.tiers.length - gap + 6).text(d => d.toFixed(2)).transition(t).attr("x", d => x(d));
      gg.selectAll("line").data(ticks, d => d).join("line").attr("class", "grid-line")
        .attr("y1", top).attr("y2", top + rowStep * data.tiers.length - gap - 8).transition(t).attr("x1", d => x(d)).attr("x2", d => x(d));
    });

    rows.forEach(r => {
      const rc = genders.map(g => cells.find(c => c.tier === r.tier && c.gender === g)).filter(Boolean);
      r.nLabel.text(rc.map(c => `n=${c.n}`).join(" · "));
      r.gHist.selectAll("path").data(rc, c => c.gender).join(
        enter => enter.append("path").attr("d", c => area(steps(c))),
        update => update,
        exit => exit.remove()
      ).attr("fill", c => c.masked ? hatch : colorOf(c.gender))
        .attr("fill-opacity", c => (c.gender === "W" && genders.length > 1) || c.masked ? (c.masked ? 1 : 0) : 0.32)
        .attr("stroke", c => colorOf(c.gender)).attr("stroke-width", 1.4)
        .transition(t).attr("d", c => area(steps(c)));

      // Mean ± CI under each histogram, one line per series.
      const yOf = (c, i) => rowH + 8 + i * (compact ? 4 : 9);
      const marks = r.gMean.selectAll("g").data(rc, c => c.gender).join(enter => {
        const e = enter.append("g");
        e.append("line").attr("stroke-width", 1.5);
        e.append("circle").attr("r", compact ? 2.5 : 3.5).attr("stroke", theme.color.surface);
        return e;
      });
      marks.select("line").attr("stroke", c => colorOf(c.gender)).transition(t)
        .attr("x1", c => x(c.ci_low ?? 0)).attr("x2", c => x(c.ci_high ?? 0))
        .attr("y1", (c, i) => yOf(c, i)).attr("y2", (c, i) => yOf(c, i));
      marks.select("circle").attr("fill", c => c.gender === "W" ? theme.color.surface : colorOf(c.gender)).attr("stroke", c => c.gender === "W" ? colorOf(c.gender) : theme.color.surface).transition(t)
        .attr("cx", c => x(c.mean ?? 0)).attr("cy", (c, i) => yOf(c, i));
      tooltip.attach(marks, c => [`${LABEL[c.gender]}, ${c.tier}`, [
        ["Mean", `${c.mean?.toFixed(3)} [${c.ci_low?.toFixed(3)}, ${c.ci_high?.toFixed(3)}]`],
        ["Median (IQR)", `${c.median?.toFixed(3)} (${c.q1?.toFixed(3)}–${c.q3?.toFixed(3)})`],
        ["Player-matches", num(c.n)], ["Players", num(c.n_players)], ...(c.masked ? [["Note", "masked (n < 30)"]] : [])]]);

      // Bin hit areas: shares of every visible series in that bin.
      const bins = edges.slice(0, -1).map((e, i) => ({ i, lo: e, hi: edges[i + 1] }));
      const hits = r.gHit.selectAll("rect").data(bins, b => b.lo).join("rect").attr("class", "hit")
        .attr("x", b => x(b.lo)).attr("width", b => Math.max(1, x(b.hi) - x(b.lo))).attr("y", 0).attr("height", rowH);
      tooltip.attach(hits, b => [`${r.tier}: index ${b.lo.toFixed(2)}–${b.hi.toFixed(2)}`,
        rc.map(c => [LABEL[c.gender], `${pct(c.shares[b.i], 1)} (${c.counts[b.i]})`])]);
      hits.attr("tabindex", null);
    });
  }

  return { draw };
}

/* ---------- text ---------- */

// String assembly from the JSON means only.
function takeawayText(cells, genders, state) {
  const parts = genders.map(g => {
    const top = cells.find(c => c.gender === g && c.tier === "Top 10");
    const low = cells.find(c => c.gender === g && c.tier === ">100");
    if (!top?.mean || !low?.mean) return null;
    return `${LABEL[g].toLowerCase()} ${top.mean.toFixed(3)} in the top 10 vs ${low.mean.toFixed(3)} outside the top 100`;
  }).filter(Boolean);
  if (!parts.length) return "No data for this selection.";
  const idx = INDICES.find(i => i[0] === state.index)[1].toLowerCase();
  const surf = state.surface === "all" ? "all surfaces" : state.surface.toLowerCase();
  return `Mean diversity (${idx}): ${parts.join("; ")} — ${surf}.`;
}

function noteText(data, state) {
  const mm = data.meta;
  const cats = state.index === "direction" ? `directions: ${mm.direction_categories.join(", ")}`
    : state.index === "type" ? `shot types: ${mm.type_categories.join(", ")}`
    : `${mm.type_categories.length} shot types and ${mm.direction_categories.length} directions`;
  return `Sample ${mm.sample}: ${mm.description}, ${mm.period}, ${num(mm.matches)} matches, ${num(mm.player_matches_ranked)} ranked ` +
    `player-matches. Index: ${mm.index_definition}; ${cats}. Shot types use only mutually exclusive MCP ShotTypes rows ` +
    `(aggregate rows such as Fside or Gs are exact sums of these and were not used). Histograms show the share of ` +
    `player-matches per 0.02 bin; dots and bars: mean and ${mm.ci_method}. In charted matches only.`;
}

function legendHTML(theme, genders, cells) {
  const icon = inner => `<svg width="18" height="12" viewBox="0 0 18 12" aria-hidden="true">${inner}</svg>`;
  const items = genders.map(g => {
    const c = theme.role.accent;
    const filled = !(g === "W" && genders.length > 1);
    return `<span>${icon(`<rect x="2" y="2" width="14" height="8" fill="${c}" fill-opacity="${filled ? 0.32 : 0}" stroke="${c}" stroke-width="1.4"/>`)}${LABEL[g]}</span>`;
  });
  items.push(`<span>${icon(`<path d="M2 6H16" stroke="${theme.color.ink2}" stroke-width="1.5"/><circle cx="9" cy="6" r="3" fill="${theme.color.ink2}"/>`)}Mean and 95% CI</span>`);
  if (cells.some(c => c.masked)) items.push(`<span><i class="swatch masked-swatch"></i>Masked: n &lt; ${theme.MASK_N}</span>`);
  return items.join("");
}

function append(parent, tag, className) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  parent.append(el);
  return el;
}
