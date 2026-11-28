// Chap4.1a — Serve placement under pressure. (a) Slope chart: each player's share of first
// serves (landed in) to the T / body / wide on regular points vs break points, with the
// pooled change and CIs. (b) The same share across five score contexts. (c) Service-box
// density of first-serve bounces: regular | break point | difference. JSON only.

import { pct, ci, num } from "../Shared_Vis/format.js";

// Produced by src/ch4_serve_pressure.py; fields in the same-name .md files.
const SLOPE = "Data/processed/ch4/he_serve_slope.json";
const GRIDS = "Data/processed/ch4/he_serve_bounce_grid.json";

export const meta = {
  id: "Chap4.1a",
  title: "Serve placement under pressure",
  takeaway: "Players serve to the same places on break points as on regular points.",
  data: [SLOPE, GRIDS]
};

const GENDERS = [["all", "All"], ["M", "Men"], ["W", "Women"]];
const DIRS = [["T", "T"], ["Body", "Body"], ["Wide", "Wide"]];
const CTX_LABEL = { regular: "Regular", break_point: "Break point", set_point: "Set point", match_point: "Match point", tiebreak: "Tiebreak" };
const DURATION = 300;
const states = new WeakMap();

export async function render(container, ctx) {
  const { d3, theme, tooltip, loadJSON, options = {} } = ctx;
  const compact = Boolean(options.compact);
  const [slope, grids] = await Promise.all([loadJSON(SLOPE), compact ? null : loadJSON(GRIDS)]);

  const state = states.get(container) ?? { gender: "all", dir: "T", player: "" };
  states.set(container, state);
  if (compact) Object.assign(state, { gender: "all", dir: "T", player: "" });

  container.replaceChildren();
  const sync = compact ? null : buildControls(container, state, slope, () => update(true));
  const takeaway = compact ? null : append(container, "p", "chart-takeaway");
  const legend = compact ? null : append(container, "div", "figure-legend");
  if (legend) legend.innerHTML = legendHTML(theme);
  const plotAB = append(container, "div", "chart-plot");
  const ab = buildSlopeAndStrip({ d3, theme, tooltip, plot: plotAB, slope, compact });
  let multiples = null, note = null;
  if (!compact) {
    append(container, "h3", "panel-heading").textContent = "(c) Where first serves bounced (both service boxes overlaid)";
    const plotC = append(container, "div", "chart-plot");
    note = append(container, "p", "data-note");
    multiples = buildMultiples({ d3, theme, tooltip, plot: plotC, grids });
  }
  update(false);

  function update(animate) {
    ab.draw(state, animate);
    if (compact) return;
    sync();
    multiples.draw(state.gender);
    takeaway.textContent = takeawayText(slope, state);
    note.textContent = noteText(slope, grids, state);
  }
}

/* ---------- controls ---------- */

function buildControls(container, state, slope, onChange) {
  const wrap = append(container, "div", "chart-controls");
  const syncs = [["Gender", "gender", GENDERS], ["Direction", "dir", DIRS]].map(([label, key, choices]) => {
    const row = append(wrap, "div", "filter-row");
    row.setAttribute("role", "group");
    row.setAttribute("aria-label", label);
    append(row, "span", "filter-label").textContent = label;
    const buttons = choices.map(([value, text]) => {
      const b = append(row, "button", "filter-button");
      b.type = "button";
      b.textContent = text;
      b.addEventListener("click", () => { state[key] = value; if (key === "gender") state.player = ""; onChange(); });
      return [value, b];
    });
    return () => buttons.forEach(([value, b]) => b.setAttribute("aria-pressed", String(state[key] === value)));
  });
  const row = append(wrap, "div", "filter-row");
  const label = append(row, "label", "chart-select-label");
  append(label, "span", "filter-label").textContent = "Highlight";
  const select = append(label, "select", "chart-select");
  select.addEventListener("change", () => { state.player = select.value; onChange(); });
  syncs.push(() => {
    const ps = slope.players.filter(p => state.gender === "all" || p.gender === state.gender);
    select.innerHTML = `<option value="">No player</option>` + ps.map(p => `<option>${p.player}</option>`).join("");
    select.value = state.player;
  });
  return () => syncs.forEach(s => s());
}

/* ---------- (a) slope + (b) context strip ---------- */

function buildSlopeAndStrip({ d3, theme, tooltip, plot, slope, compact }) {
  const width = Math.max(theme.size.minWidth, plot.clientWidth || 680);
  const narrow = width < 560;
  const height = compact ? 170 : narrow ? 640 : 340;
  const svg = d3.select(plot).append("svg").attr("viewBox", `0 0 ${width} ${height}`).attr("role", "img")
    .attr("aria-label", "Share of first serves to the chosen direction, regular vs break points, and across contexts");
  const aW = compact ? 0 : narrow ? width : width * 0.52;
  const A = { left: 52, right: 60, top: 26, bottom: 30, x0: 0, w: aW };
  const B = compact ? { left: 8, right: 8, top: 8, bottom: 22, x0: 0, y0: 0, w: width, h: height }
    : narrow ? { left: 52, right: 16, top: 26, bottom: 56, x0: 0, y0: 330, w: width, h: 300 }
    : { left: 48, right: 10, top: 26, bottom: 56, x0: aW + 10, y0: 0, w: width - aW - 10, h: height };
  // More often on break points = pressure colour; less often = neutral grey, dashed (fix.md ②).
  const up = theme.role.pressure, down = theme.role.neutral;

  // (a)
  const gA = svg.append("g");
  const yA = d3.scaleLinear().range([ (narrow ? 320 : height) - A.bottom, A.top]);
  const xA = d3.scalePoint().domain(["regular", "break_point"]).range([A.left + 30, A.w - A.right]);
  if (!compact) {
    gA.append("text").attr("class", "panel-title").attr("x", 0).attr("y", 12).text("(a) Each player: regular → break point");
    ["regular", "break_point"].forEach(c => gA.append("text").attr("class", "axis-title").attr("text-anchor", "middle")
      .attr("x", xA(c)).attr("y", (narrow ? 320 : height) - 8).text(CTX_LABEL[c]));
  }
  const gAxisA = gA.append("g"), gLines = gA.append("g"), gAgg = gA.append("g"), gHi = gA.append("g");

  // (b)
  const gB = svg.append("g").attr("transform", `translate(${B.x0},${B.y0})`);
  const xB = d3.scalePoint().domain(slope.contexts).range([B.left + 16, B.w - B.right - 16]);
  const yB = d3.scaleLinear().range([B.h - B.bottom, B.top]);
  if (!compact) gB.append("text").attr("class", "panel-title").attr("x", 0).attr("y", 12).text("(b) All players, by score context");
  // Two-line labels ("Break / point") so five contexts fit side by side.
  gB.selectAll("text.ctx").data(slope.contexts).join("text").attr("class", "tick ctx").attr("text-anchor", "middle")
    .attr("x", c => xB(c)).attr("y", B.h - B.bottom + 12)
    .each(function (c) {
      const words = CTX_LABEL[c].split(" ");
      d3.select(this).selectAll("tspan").data(words).join("tspan").attr("x", xB(c)).attr("dy", (w, i) => i ? "1.1em" : 0).text(w => w);
    });
  const gAxisB = gB.append("g"), gStrip = gB.append("g"), gN = gB.append("g");

  function draw(state, animate) {
    const t = svg.transition().duration(animate ? DURATION : 0);
    const d = state.dir;
    const players = slope.players.filter(p => state.gender === "all" || p.gender === state.gender);
    const agg = c => slope.aggregates.find(a => a.gender === state.gender && a.context === c);

    if (!compact) {
      const vals = players.flatMap(p => [p.regular[d].share, p.break_point[d].share]).filter(v => v != null);
      yA.domain([0, Math.min(1, (d3.max(vals) ?? 1) * 1.05)]).nice();
      const ticks = yA.ticks(5);
      gAxisA.selectAll("line").data(ticks, v => v).join("line").attr("class", "grid-line").attr("x1", A.left).attr("x2", A.w - A.right)
        .transition(t).attr("y1", v => yA(v)).attr("y2", v => yA(v));
      gAxisA.selectAll("text").data(ticks, v => v).join("text").attr("class", "tick").attr("x", A.left - 6).attr("dy", "0.32em")
        .attr("text-anchor", "end").text(v => pct(v)).transition(t).attr("y", v => yA(v));
      const lines = gLines.selectAll("line").data(players, p => p.player).join(
        enter => enter.append("line").attr("x1", xA("regular")).attr("x2", xA("break_point")),
        update => update,
        exit => exit.remove()
      ).attr("stroke", p => p.break_point[d].share >= p.regular[d].share ? up : down)
        .attr("stroke-dasharray", p => p.break_point[d].share >= p.regular[d].share ? null : "4 3")
        .attr("stroke-width", 1).attr("stroke-opacity", state.player ? 0.08 : 0.28);
      lines.transition(t).attr("y1", p => yA(p.regular[d].share)).attr("y2", p => yA(p.break_point[d].share));
      tooltip.attach(lines, p => [p.player, [
        ["Regular", `${pct(p.regular[d].share, 1)} ${ci(p.regular[d].ci_low, p.regular[d].ci_high)} · n ${num(p.regular.n)}`],
        ["Break point", `${pct(p.break_point[d].share, 1)} ${ci(p.break_point[d].ci_low, p.break_point[d].ci_high)} · n ${num(p.break_point.n)}`],
        ["Matches", num(p.n_matches)]]]);
      lines.attr("tabindex", null);

      // Pooled aggregate: thick line with CIs at both ends.
      const pts = ["regular", "break_point"].map(c => ({ c, ...agg(c)[d], n: agg(c).n }));
      gAgg.selectAll("line.agg").data([pts]).join("line").attr("class", "agg").attr("stroke", theme.color.ink).attr("stroke-width", 3)
        .transition(t).attr("x1", xA("regular")).attr("x2", xA("break_point")).attr("y1", yA(pts[0].share)).attr("y2", yA(pts[1].share));
      gAgg.selectAll("path.ci").data(pts).join("path").attr("class", "ci").attr("stroke", theme.color.ink).attr("stroke-width", 1.5)
        .attr("fill", "none").transition(t).attr("d", q => `M${xA(q.c) - 5},${yA(q.ci_low)}H${xA(q.c) + 5}M${xA(q.c)},${yA(q.ci_low)}V${yA(q.ci_high)}M${xA(q.c) - 5},${yA(q.ci_high)}H${xA(q.c) + 5}`);
      gAgg.selectAll("text").data(pts).join("text").attr("class", "point-label").attr("font-weight", 600)
        .attr("text-anchor", q => q.c === "regular" ? "end" : "start").text(q => pct(q.share, 1))
        .transition(t).attr("x", q => xA(q.c) + (q.c === "regular" ? -10 : 10)).attr("y", q => yA(q.share) + 4);

      const hp = players.find(p => p.player === state.player);
      const hi = gHi.selectAll("g").data(hp ? [hp] : [], p => p.player).join(enter => {
        const e = enter.append("g");
        e.append("line").attr("stroke-width", 2.5);
        e.append("text").attr("class", "point-label");
        return e;
      });
      hi.select("line").attr("stroke", theme.role.accent).attr("x1", xA("regular")).attr("x2", xA("break_point"))
        .attr("y1", p => yA(p.regular[d].share)).attr("y2", p => yA(p.break_point[d].share));
      hi.select("text").attr("x", xA("break_point") + 8).attr("y", p => yA(p.break_point[d].share) + 4)
        .text(p => `${p.player} (n=${p.break_point.n})`);
    }

    // (b) context strip with Wilson CIs.
    const rows = slope.contexts.map(c => ({ c, a: agg(c) }));
    const vals = rows.flatMap(r => [r.a[d].ci_low, r.a[d].ci_high]);
    yB.domain([Math.max(0, d3.min(vals) - 0.03), Math.min(1, d3.max(vals) + 0.03)]).nice();
    if (!compact) {
      const ticks = yB.ticks(4);
      gAxisB.selectAll("line").data(ticks, v => v).join("line").attr("class", "grid-line").attr("x1", B.left).attr("x2", B.w - B.right)
        .transition(t).attr("y1", v => yB(v)).attr("y2", v => yB(v));
      gAxisB.selectAll("text").data(ticks, v => v).join("text").attr("class", "tick").attr("x", B.left - 6).attr("dy", "0.32em")
        .attr("text-anchor", "end").text(v => pct(v)).transition(t).attr("y", v => yB(v));
    }
    const s = gStrip.selectAll("g").data(rows, r => r.c).join(enter => {
      const e = enter.append("g");
      e.append("line").attr("stroke", theme.color.ink).attr("stroke-width", 1.4);
      e.append("circle").attr("r", 4.5).attr("fill", theme.color.ink);
      return e;
    });
    s.select("line").transition(t).attr("x1", r => xB(r.c)).attr("x2", r => xB(r.c)).attr("y1", r => yB(r.a[d].ci_low)).attr("y2", r => yB(r.a[d].ci_high));
    s.select("circle").transition(t).attr("cx", r => xB(r.c)).attr("cy", r => yB(r.a[d].share));
    tooltip.attach(s, r => [`${CTX_LABEL[r.c]} — first serves to the ${d}`, [["Share", `${pct(r.a[d].share, 1)} ${ci(r.a[d].ci_low, r.a[d].ci_high, 1)}`],
      ["First serves in", num(r.a.n)], ...(r.a.masked ? [["Note", "masked (n < 30)"]] : [])]]);
    if (!compact) gN.selectAll("text").data(rows, r => r.c).join("text").attr("class", "tick").attr("text-anchor", "middle")
      .attr("x", r => xB(r.c)).attr("y", B.h - B.bottom + 38).text(r => `n=${num(r.a.n)}`);
  }

  return { draw };
}

/* ---------- (c) small multiples ---------- */

function buildMultiples({ d3, theme, tooltip, plot, grids }) {
  const width = Math.max(theme.size.minWidth, plot.clientWidth || 680);
  const g = grids.grid;
  const gap = 14, cols = 3;
  const pw = (width - gap * (cols - 1)) / cols;
  const ph = pw * (g.x1 - g.x0) / (g.y1 - g.y0);
  const height = ph + 54;
  const svg = d3.select(plot).append("svg").attr("viewBox", `0 0 ${width} ${height}`).attr("role", "img")
    .attr("aria-label", "Density of first-serve bounces in the service box");
  const panels = ["regular", "break_point", "difference"].map((c, i) => {
    const left = i * (pw + gap);
    const sx = d3.scaleLinear().domain([g.y0, g.y1]).range([left, left + pw]);   // centre line → sideline
    const sy = d3.scaleLinear().domain([g.x0, g.x1]).range([18 + ph, 18]);       // net at the bottom
    const gp = svg.append("g");
    const title = gp.append("text").attr("class", "panel-title").attr("x", left).attr("y", 11);
    const gc = gp.append("g");
    // Box lines: net, centre service line, service line, singles sideline.
    [[0, g.y0, 0, g.y1, "court-net"], [0, 0, 6.4, 0], [6.4, 0, 6.4, 4.115], [0, 4.115, g.x1, 4.115]].forEach(([x1, y1, x2, y2, cls]) =>
      gp.append("line").attr("class", cls ?? "court-line").attr("x1", sx(y1)).attr("y1", sy(x1)).attr("x2", sx(y2)).attr("y2", sy(x2)));
    gp.append("text").attr("class", "tick").attr("x", sx(0.2)).attr("y", 18 + ph + 14).text("T");
    gp.append("text").attr("class", "tick").attr("x", sx(4.1)).attr("y", 18 + ph + 14).attr("text-anchor", "end").text("Wide");
    gp.append("text").attr("class", "tick").attr("x", sx(2.05)).attr("y", 18 + ph + 28).attr("text-anchor", "middle").text("net");
    return { c, gc, title, sx, sy };
  });

  function draw(gender) {
    const get = c => grids.grids.find(x => x.gender === gender && x.context === c);
    const max = d3.max(["regular", "break_point"], c => d3.max(get(c).values));
    const seq = d3.scaleSequential(d3.interpolateRgb(theme.palette.sequential.low, theme.palette.sequential.high)).domain([0, max]);
    const dmax = d3.max(get("difference").values, v => Math.abs(v)) || 1;
    const div = d3.scaleDiverging(t => d3.interpolateRgbBasis([theme.palette.diverging.low, theme.palette.diverging.mid, theme.palette.diverging.high])(t)).domain([-dmax, 0, dmax]);
    panels.forEach(p => {
      const grid = get(p.c);
      const isDiff = p.c === "difference";
      const thr = isDiff ? d3.range(-dmax, dmax + 1e-9, dmax / 5).filter(v => Math.abs(v) > 1e-9) : d3.range(1, 10).map(i => (i / 10) * max);
      const contours = d3.contours().size([g.ny, g.nx]).thresholds(thr)(isDiff ? grid.values.map(v => v) : grid.values);
      const cx = (g.x1 - g.x0) / g.nx, cy = (g.y1 - g.y0) / g.ny;
      const path = d3.geoPath(d3.geoTransform({ point(gx, gy) { this.stream.point(p.sx(g.y0 + gx * cy), p.sy(g.x0 + gy * cx)); } }));
      // Negative differences: contour the negated grid so both signs get filled bands.
      const neg = isDiff ? d3.contours().size([g.ny, g.nx]).thresholds(thr.filter(v => v > 0))(grid.values.map(v => -v)).map(c => ({ ...c, value: -c.value })) : [];
      p.gc.selectAll("path").data(isDiff ? contours.filter(c => c.value > 0).concat(neg) : contours).join("path")
        .attr("d", path).attr("fill", c => isDiff ? div(c.value) : seq(c.value)).attr("fill-opacity", 0.85);
      p.title.text(isDiff ? "Break point − regular (red: more, slate: fewer)" : `${p.c === "regular" ? "Regular points" : "Break points"} (n = ${num(grid.n)})`);
    });
  }

  return { draw };
}

/* ---------- text ---------- */

// String assembly from the JSON only.
function takeawayText(slope, state) {
  const a = c => slope.aggregates.find(x => x.gender === state.gender && x.context === c);
  const r = a("regular"), b = a("break_point");
  const g = { all: "Players", M: "Men", W: "Women" }[state.gender];
  return `${g} served ${pct(r.T.share)} of first serves to the T, ${pct(r.Body.share)} to the body and ${pct(r.Wide.share)} wide on regular ` +
    `points, and ${pct(b.T.share)} / ${pct(b.Body.share)} / ${pct(b.Wide.share)} on break points.`;
}

function noteText(slope, grids, state) {
  const mm = slope.meta;
  const n = slope.players.filter(p => state.gender === "all" || p.gender === state.gender).length;
  return `Sample ${mm.sample}: ${mm.description}, ${mm.period}, ${num(mm.matches)} matches; first serves that landed in with a recorded ` +
    `direction (${num(mm.placed)} of ${num(mm.first_serves)} first serves; ${pct(mm.fault_share)} were faults). (a) ${n} players with ≥ ` +
    `${mm.min_bp_first_serves} break-point first serves in; orange-red solid = more often on break points, grey dashed = less often. ` +
    `Contexts: break point and tiebreak as flagged by Hawk-Eye; set and match points derived from the score; regular = none. ` +
    `Hawk-Eye flags ${num(mm.checks.bp_rows_all_serves)} break-point rows (first and second serves) = ${num(mm.checks.bp_points)} break points. ` +
    `CIs: ${mm.ci_method}. (c) ${grids.meta.alignment}; smoothing ${grids.grid.bandwidth_m} m.`;
}

function legendHTML(theme) {
  const ln = (c, dash, w = 1.5) => `<svg width="22" height="12" aria-hidden="true"><path d="M1 6H21" stroke="${c}" stroke-width="${w}" ${dash ? `stroke-dasharray="${dash}"` : ""}/></svg>`;
  return [`<span>${ln(theme.role.pressure)}Player: more often on break points</span>`,
    `<span>${ln(theme.role.neutral, "4 3")}Player: less often</span>`,
    `<span>${ln(theme.color.ink, null, 3)}All players pooled, 95% CI</span>`,
    `<span><i class="swatch" style="width:40px;background:linear-gradient(90deg,${theme.palette.sequential.low},${theme.palette.sequential.high})"></i>(c) serve density</span>`].join("");
}

function append(parent, tag, className) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  parent.append(el);
  return el;
}
