// Chap1.1a — Repeat placement. Where do second bounces land when a player repeats the
// previous placement, and are those points won more often? (a)/(b) density contours on the
// receiving half-court, (c) share of points won per zone with Wilson CIs. Hovering a zone
// highlights it in all three panels. Reads pre-aggregated JSON only.

import { pct, ci, num } from "../Shared_Vis/format.js";
import { drawCourt } from "../Shared_Vis/court.js";

// Produced by src/ch1_repeat_placement.py; fields in Data/processed/ch1/he_repeat_placement.md.
const DATA = "Data/processed/ch1/he_repeat_placement.json";

export const meta = {
  id: "Chap1.1a",
  title: "Repeat placement",
  takeaway: "Repeating a placement changes the share of points won very little.",
  data: [DATA]
};

const GENDERS = [["all", "All"], ["M", "Men"], ["W", "Women"]];
const SURFACES = [["all", "All"], ["Hard", "Hard (AO)"], ["Clay", "Clay (RG)"]];
const KINDS = [["repeat", "Repeat placement"], ["other", "Other placements"]];
const CAP = { deep: "Deep", mid: "Mid", short: "Short", left: "Left", centre: "Centre", right: "Right" };
const DURATION = 300;
const states = new WeakMap();

export async function render(container, ctx) {
  const { d3, theme, tooltip, loadJSON, options = {} } = ctx;
  const compact = Boolean(options.compact);
  const data = await loadJSON(DATA);
  // The distance threshold comes from the data, so the button label always matches it.
  const definitions = [["zone", "Same zone"], ["distance", `Within ${data.meta.r_m} m`]];

  const state = states.get(container) ?? { gender: "all", surface: "all", definition: "zone", zone: null };
  states.set(container, state);
  if (compact) Object.assign(state, { gender: "all", surface: "all", definition: "zone", zone: null });

  container.replaceChildren();
  const syncControls = compact ? null : buildControls(container, state, definitions, () => update(true));
  const takeaway = compact ? null : append(container, "p", "chart-takeaway");
  const legend = compact ? null : append(container, "div", "figure-legend");
  const plot = append(container, "div", "chart-plot");
  const note = compact ? null : append(container, "p", "data-note");

  const chart = buildChart({ d3, theme, tooltip, plot, data, compact, state, onHover: zone => highlight(zone) });
  if (legend) legend.innerHTML = legendHTML(d3, theme, data);
  update(false);

  function update(animate) {
    const sel = selection(data, state);
    chart.draw(sel, animate);
    if (compact) return;
    syncControls();
    takeaway.textContent = takeawayText(sel, state, data);
    note.textContent = noteText(data, sel, state);
  }

  function highlight(zone) {
    state.zone = zone;
    chart.highlight(zone);
  }
}

/* ---------- selection (lookup only, no statistics) ---------- */

function selection(data, { gender, surface, definition }) {
  const match = r => r.definition === definition && r.gender === gender && r.surface === surface;
  const overall = Object.fromEntries(data.overall.filter(match).map(r => [r.kind, r]));
  const zones = data.zones.filter(match);
  const density = Object.fromEntries(data.density.filter(match).map(r => [r.kind, r]));
  return { overall, zones, density };
}

/* ---------- controls ---------- */

function buildControls(container, state, definitions, onChange) {
  const wrap = append(container, "div", "chart-controls");
  const syncs = [["Gender", "gender", GENDERS], ["Surface", "surface", SURFACES], ["Repeat =", "definition", definitions]]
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
  return () => syncs.forEach(sync => sync());
}

/* ---------- chart ---------- */

function buildChart({ d3, theme, tooltip, plot, data, compact, state, onHover }) {
  const width = Math.max(theme.size.minWidth, plot.clientWidth || 680);
  const g = data.grid;
  const depthMax = g.depth_max;
  const halfW = g.half_width;

  // Court panels: two half-courts side by side, real aspect ratio (11 m wide × 13 m deep).
  const gap = 28;
  const courtTop = 34;
  const courtW = compact ? 0 : Math.min(300, (width - gap - 20) / 2);
  const courtH = compact ? 0 : courtW * depthMax / (2 * halfW);
  const courtBlock = compact ? 0 : courtTop + courtH + 44;
  const bars = { top: courtBlock + (compact ? 8 : 26), h: compact ? 120 : 220, left: compact ? 8 : 52, right: compact ? 8 : 34 };
  const height = bars.top + bars.h + (compact ? 22 : 58);

  const svg = d3.select(plot).append("svg")
    .attr("viewBox", `0 0 ${width} ${height}`)
    .attr("role", "img")
    .attr("aria-label", "Second-bounce density for repeat and other placements, and share of points won by zone");
  const hatch = theme.addMaskedPattern(svg);
  const blue = theme.role.accent;   // neutral emphasis: "repeat" is not a server/returner role

  // ---- (a)/(b) courts
  const courts = [];
  if (!compact) {
    const x0 = (width - (2 * courtW + gap)) / 2;
    KINDS.forEach(([kind, title], i) => {
      const left = x0 + i * (courtW + gap);
      // Vertical court: depth (court x) up the page, hitter's left (+y) on the left.
      const sDepth = d3.scaleLinear().domain([0, depthMax]).range([courtTop + courtH, courtTop]);
      const sLat = d3.scaleLinear().domain([halfW, -halfW]).range([left, left + courtW]);
      const gC = svg.append("g").attr("class", `court-panel court-${kind}`);
      const title_ = gC.append("text").attr("class", "panel-title").attr("x", left).attr("y", courtTop - 12);
      gC.append("rect").attr("x", left).attr("y", courtTop).attr("width", courtW).attr("height", courtH)
        .attr("fill", "none").attr("stroke", theme.color.rule);
      const gDens = gC.append("g").attr("class", "density");
      drawCourt(gC, sDepth, sLat, { half: true, orientation: "vertical" });
      const gZones = gC.append("g").attr("class", "zones");
      gC.append("text").attr("class", "tick").attr("x", left + courtW / 2).attr("y", courtTop + courtH + 14)
        .attr("text-anchor", "middle").text("net");
      gC.append("text").attr("class", "tick").attr("x", left).attr("y", courtTop + courtH + 28)
        .text("← hitter's left");
      gC.append("text").attr("class", "tick").attr("x", left + courtW).attr("y", courtTop + courtH + 28)
        .attr("text-anchor", "end").text("right →");
      courts.push({ kind, title, title_, gDens, gZones, sDepth, sLat, left });
    });
  }

  // ---- (c) bars
  const zoneIds = data.depths.flatMap(d => data.laterals.map(l => `${d}-${l}`));
  const x = d3.scaleBand().domain(zoneIds).range([bars.left, width - bars.right]).paddingInner(0.18).paddingOuter(0.05);
  const xk = d3.scaleBand().domain(KINDS.map(k => k[0])).range([0, x.bandwidth()]).padding(0.08);
  const y = d3.scaleLinear().domain([0, 0.8]).range([bars.top + bars.h, bars.top]);
  const gBarsAxis = svg.append("g");
  if (!compact) drawBarAxes(gBarsAxis, d3, x, y, bars, width, data);
  const ref = svg.append("line").attr("class", "ref-line").attr("x1", bars.left).attr("x2", width - bars.right)
    .attr("y1", y(0.5)).attr("y2", y(0.5)).attr("stroke", theme.color.ink2).attr("stroke-dasharray", "3 3");
  // Label sits in the right margin so bars never cover it.
  svg.append("text").attr("class", "tick").attr("x", width - bars.right + 4).attr("y", y(0.5)).attr("dy", "0.32em")
    .text("50%");
  const gBars = svg.append("g");
  const gWhisk = svg.append("g").attr("stroke", theme.color.ink).attr("stroke-width", 1);
  const gHit = svg.append("g");
  ref.raise();

  function draw(sel, animate) {
    const t = svg.transition().duration(animate ? DURATION : 0);

    // Density: one colour scale shared by both courts so they can be compared directly.
    const max = d3.max(Object.values(sel.density), d => d3.max(d.values)) || 1;
    const color = d3.scaleSequential(d3.interpolateRgb(theme.palette.sequential.low, theme.palette.sequential.high)).domain([0, max]);
    const thresholds = d3.range(1, 9).map(i => (i / 9) * max);
    courts.forEach(c => {
      const dens = sel.density[c.kind];
      const o = sel.overall[c.kind];
      c.title_.text(`(${c.kind === "repeat" ? "a" : "b"}) ${c.title}, n = ${num(o?.n)}`);
      const contours = dens ? d3.contours().size([g.cols, g.rows]).thresholds(thresholds)(dens.values) : [];
      // Grid coords -> screen: column 0 = hitter's left; row 0 = net.
      const cellW = (2 * halfW) / g.cols, cellD = depthMax / g.rows;
      const path = d3.geoPath(d3.geoTransform({
        point(gx, gy) { this.stream.point(c.sLat(halfW - gx * cellW), c.sDepth(gy * cellD)); }
      }));
      c.gDens.selectAll("path").data(contours, d => d.value).join(
        enter => enter.append("path").attr("opacity", 0),
        update => update,
        exit => exit.transition(t).attr("opacity", 0).remove()
      ).attr("d", path).attr("fill", d => color(d.value)).attr("stroke", "none")
        .transition(t).attr("opacity", 0.9);
      drawZoneCells(c, sel);
    });

    // Bars
    const rows = sel.zones;
    const fillFor = d => d.masked ? hatch : d.kind === "repeat" ? blue : theme.color.surface;
    gBars.selectAll("rect").data(rows, d => `${d.zone}|${d.kind}`).join(
      enter => enter.append("rect").attr("class", "mark")
        .attr("x", d => x(d.zone) + xk(d.kind)).attr("width", xk.bandwidth()).attr("y", y(0)).attr("height", 0),
      update => update,
      exit => exit.remove()
    ).attr("fill", fillFor).attr("stroke", blue).attr("stroke-width", 1.2)
      .attr("data-zone", d => d.zone)
      .transition(t).attr("y", d => y(d.rate ?? 0)).attr("height", d => y(0) - y(d.rate ?? 0));

    const cap = Math.min(4, xk.bandwidth() / 4);
    const cx = d => x(d.zone) + xk(d.kind) + xk.bandwidth() / 2;
    const whisker = d => d.rate == null ? "" :
      `M${cx(d) - cap},${y(d.ci_low)}H${cx(d) + cap}M${cx(d)},${y(d.ci_low)}V${y(d.ci_high)}M${cx(d) - cap},${y(d.ci_high)}H${cx(d) + cap}`;
    gWhisk.selectAll("path").data(rows, d => `${d.zone}|${d.kind}`).join("path")
      .attr("fill", "none").attr("data-zone", d => d.zone).transition(t).attr("d", whisker);

    const byZone = d3.group(rows, d => d.zone);
    const hits = gHit.selectAll("rect").data(zoneIds).join("rect").attr("class", "hit")
      .attr("x", d => x(d)).attr("width", x.bandwidth()).attr("y", bars.top).attr("height", bars.h)
      .attr("aria-label", d => `${zoneName(d)} zone`);
    bindHover(hits, d => d, byZone);
    ref.raise();
  }

  function drawZoneCells(c, sel) {
    const b = data.zone_bounds;
    const lat = { left: [halfW, b.lateral_m.left[0]], centre: [b.lateral_m.centre[1], b.lateral_m.centre[0]],
                  right: [b.lateral_m.right[1], -halfW] };
    const dep = { short: b.depth_m.short, mid: b.depth_m.mid, deep: [b.depth_m.deep[0], depthMax] };
    const cells = data.depths.flatMap(d => data.laterals.map(l => ({ zone: `${d}-${l}`, d, l })));
    const byZone = d3.group(sel.zones, r => r.zone);
    const rects = c.gZones.selectAll("rect").data(cells, d => d.zone).join("rect")
      .attr("class", "zone-cell hit")
      .attr("data-zone", d => d.zone)
      .attr("x", d => c.sLat(lat[d.l][0])).attr("width", d => c.sLat(lat[d.l][1]) - c.sLat(lat[d.l][0]))
      .attr("y", d => c.sDepth(dep[d.d][1])).attr("height", d => c.sDepth(dep[d.d][0]) - c.sDepth(dep[d.d][1]))
      .attr("fill", "transparent").attr("stroke", theme.color.ink3).attr("stroke-width", 0.6)
      .attr("stroke-dasharray", "2 3")
      .attr("aria-label", d => `${zoneName(d.zone)} zone`);
    bindHover(rects, d => d.zone, byZone);
  }

  function bindHover(selection, zoneOf, byZone) {
    tooltip.attach(selection, d => {
      const zone = zoneOf(d);
      const rows = byZone.get(zone) ?? [];
      return [`${zoneName(zone)} zone (second bounce)`, rows.flatMap(r => [
        [`${r.kind === "repeat" ? "Repeat" : "Other"}: points won`, `${pct(r.rate, 1)} ${ci(r.ci_low, r.ci_high, 1)}`],
        [`${r.kind === "repeat" ? "Repeat" : "Other"}: pairs`, num(r.n) + (r.masked ? " (masked, n < 30)" : "")]
      ])];
    });
    selection.on("mouseenter.link focus.link", (e, d) => onHover(zoneOf(d)))
      .on("mouseleave.link blur.link", () => onHover(null));
  }

  function highlight(zone) {
    svg.classed("is-hovering", Boolean(zone));
    svg.selectAll("[data-zone]").classed("is-active", function () { return this.getAttribute("data-zone") === zone; });
  }

  return { draw, highlight };
}

function drawBarAxes(g, d3, x, y, bars, width, data) {
  const ticks = [0, 0.2, 0.4, 0.6, 0.8];
  g.selectAll("line.grid-line").data(ticks).join("line").attr("class", "grid-line")
    .attr("x1", bars.left).attr("x2", width - bars.right).attr("y1", d => y(d)).attr("y2", d => y(d));
  g.selectAll("text.ytick").data(ticks).join("text").attr("class", "tick ytick")
    .attr("x", bars.left - 6).attr("y", d => y(d)).attr("dy", "0.32em").attr("text-anchor", "end").text(d => pct(d));
  g.append("line").attr("class", "axis-line").attr("x1", bars.left).attr("x2", width - bars.right)
    .attr("y1", y(0)).attr("y2", y(0));
  g.selectAll("text.xtick").data(x.domain()).join("text").attr("class", "tick xtick")
    .attr("x", d => x(d) + x.bandwidth() / 2).attr("y", y(0) + 14).attr("text-anchor", "middle")
    .text(d => CAP[d.split("-")[1]]);
  // Depth group labels under each block of three zones.
  data.depths.forEach(dep => {
    const first = x(`${dep}-${data.laterals[0]}`), last = x(`${dep}-${data.laterals[2]}`) + x.bandwidth();
    g.append("line").attr("class", "axis-line").attr("x1", first).attr("x2", last).attr("y1", y(0) + 21).attr("y2", y(0) + 21);
    g.append("text").attr("class", "axis-title").attr("x", (first + last) / 2).attr("y", y(0) + 34)
      .attr("text-anchor", "middle").text(CAP[dep]);
  });
  g.append("text").attr("class", "axis-title").attr("x", (bars.left + width - bars.right) / 2).attr("y", y(0) + 52)
    .attr("text-anchor", "middle").text("Zone of the second bounce (depth, then hitter's left / centre / right)");
  g.append("text").attr("class", "axis-title")
    .attr("transform", `translate(12,${bars.top + bars.h / 2}) rotate(-90)`).attr("text-anchor", "middle")
    .text("Points won by hitter (%)");
  g.append("text").attr("class", "panel-title").attr("x", bars.left).attr("y", bars.top - 10)
    .text("(c) Share of points won after the pair, by zone");
}

/* ---------- text ---------- */

const zoneName = zone => zone.split("-").map(p => CAP[p]).join(" ");

function sliceName({ gender, surface }) {
  const g = { all: "men and women", M: "men", W: "women" }[gender];
  const s = { all: "both events", Hard: "Australian Open", Clay: "Roland Garros" }[surface];
  return `${g}, ${s}`;
}

// String assembly from the JSON rates only.
function takeawayText(sel, state, data) {
  const r = sel.overall.repeat, o = sel.overall.other;
  if (!r || !o) return "No data for this selection.";
  const def = state.definition === "zone" ? "the same zone" : `within ${data.meta.r_m} m`;
  return `After two consecutive shots to ${def}, players won ${pct(r.rate, 1)} of points ` +
    `(95% CI ${ci(r.ci_low, r.ci_high, 1)}); otherwise ${pct(o.rate, 1)} ${ci(o.ci_low, o.ci_high, 1)} — ${sliceName(state)}.`;
}

function noteText(data, sel, state) {
  const m = data.meta;
  const n = (sel.overall.repeat?.n ?? 0) + (sel.overall.other?.n ?? 0);
  return `Sample ${m.sample}: ${m.description}, ${m.period}, ${num(m.matches)} matches, ${num(m.tracked_points)} tracked points ` +
    `(of ${num(m.pbp_points)}). Pairs: ${m.pair_rule}; ${num(m.pairs)} pairs in total, ${num(n)} in this view. ` +
    `Repeat = ${data.definitions[state.definition]}. Contours: smoothed density of second bounces ` +
    `(bandwidth ${m.bandwidth_m} m), one colour scale for both courts. Error bars: ${m.ci_method}. ` +
    `Deep includes balls landing long. Courts are drawn from behind the hitter.`;
}

function legendHTML(d3, theme, data) {
  const stops = d3.range(0, 1.01, 0.25).map(d3.interpolateRgb(theme.palette.sequential.low, theme.palette.sequential.high)).join(",");
  const blue = theme.role.accent;   // neutral emphasis: "repeat" is not a server/returner role
  const icon = inner => `<svg width="18" height="12" viewBox="0 0 18 12" aria-hidden="true">${inner}</svg>`;
  return [
    `<span><i class="swatch" style="width:48px;background:linear-gradient(90deg,${stops})"></i>Lower → higher density of second bounces</span>`,
    `<span>${icon(`<rect x="2" y="1" width="14" height="10" fill="${blue}"/>`)}Repeat placement</span>`,
    `<span>${icon(`<rect x="2.5" y="1.5" width="13" height="9" fill="${theme.color.surface}" stroke="${blue}" stroke-width="1.2"/>`)}Other placements</span>`,
    `<span>${icon(`<path d="M6 2H12M9 2V10M6 10H12" stroke="${theme.color.ink}" fill="none"/>`)}95% CI (Wilson)</span>`,
    `<span>${icon(`<path d="M1 6H17" stroke="${theme.color.ink2}" stroke-dasharray="3 3"/>`)}50%</span>`
  ].join("");
}

function append(parent, tag, className) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  parent.append(el);
  return el;
}
