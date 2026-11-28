// Figure 4.3 (formerly 4.2d) — on break points, the returner steps back.
// (a) The serve: aces, unreturned first serves, points won (BP − comparison), naive vs same-match paired. Under the
//     score control, same-match, "points won" is hidden: biased by construction (caption).
// (b) Court, full + zoom: the full court shows where the zoom windows sit; the zoom windows (true cm scale, 10 cm ticks)
//     show the mean return contact and the mean return landing, comparison grey vs break point orange-red, with arrows
//     whose length is the measured difference.
// (c) The returner: contact depth, return depth, returns in play ("More measures": lateral contact, collapsed).
// (d) Dose-response: per returner × match, how far they stepped back vs the change in the server's unreturned serves
//     (he_bp_dose.json). Colours: orange-red = break point (palette.js pressure), grey = comparison. JSON only.

import { num } from "../Shared_Vis/format.js";
import { COURT, drawCourt } from "../Shared_Vis/court.js";

// Produced by src/ch4_bp_returner.py; fields in he_bp_returner.md.
const DATA = "Data/processed/ch4/he_bp_returner.json";
// Produced by src/ch4_dose_response.py; fields in he_bp_dose.md.
const DOSE = "Data/processed/ch4/he_bp_dose.json";

export const meta = {
  id: "Chap4.2d",
  title: "The returner on break points",
  takeaway: "On break points the returner stands further back and returns land shorter; how far they step back does not predict the server's lost free points.",
  data: [DATA, DOSE]
};

const MODES = [["paired", "Same-match paired"], ["naive", "Naive (pooled)"]];
const COMPARES = [["bp", "Break point vs other"], ["score", "Score control"]];
const GENDERS = [["all", "All"], ["M", "Men"], ["W", "Women"]];
const DURATION = 450;
const states = new WeakMap();
const fmt = (v, unit) => v == null ? "—" : unit === "m" ? `${v >= 0 ? "+" : "−"}${Math.abs(v * 100).toFixed(0)} cm` : `${v >= 0 ? "+" : "−"}${Math.abs(v * 100).toFixed(1)} pp`;
const val = (v, unit) => v == null ? "—" : unit === "m" ? `${v.toFixed(2)} m` : `${(v * 100).toFixed(1)}%`;
const sig = r => r?.ci?.[0] != null && (r.ci[0] > 0 || r.ci[1] < 0);
// Under the score control, same-match, the server's points won is biased by construction (see the caption): hidden.
const hideRow = (state, key) => state.comparison === "score" && state.mode === "paired" && key === "won";
const MAIN_RETURNER = ["contact_depth", "return_depth", "return_in"];

export async function render(container, ctx) {
  const { d3, theme, tooltip, loadJSON, options = {} } = ctx;
  const compact = Boolean(options.compact);
  const [data, dose] = await Promise.all([loadJSON(DATA), compact ? null : loadJSON(DOSE)]);
  const state = states.get(container) ?? { mode: "paired", comparison: "bp", gender: "all" };
  states.set(container, state);
  if (compact) Object.assign(state, { mode: "paired", comparison: "bp", gender: "all" });

  container.replaceChildren();
  const sync = compact ? null : buildControls(container, state, () => update(true));
  const takeaway = compact ? null : append(container, "p", "chart-takeaway");
  const legend = compact ? null : append(container, "div", "figure-legend");
  if (legend) legend.innerHTML = legendHTML(theme);
  const plotA = append(container, "div", "chart-plot");
  const plotB = compact ? null : append(container, "div", "chart-plot");
  const plotC = compact ? null : append(container, "div", "chart-plot");
  // fix.md 4.3 ③: the lateral contact measure is secondary; screen-only, collapsed.
  const more = compact ? null : append(container, "details", "chart-explore screen-only");
  if (more) append(more, "summary").textContent = "More measures: return contact from the centre line";
  const plotMore = more ? append(more, "div", "chart-plot") : null;
  const plotD = compact ? null : append(container, "div", "chart-plot");
  const note = compact ? null : append(container, "p", "data-note");
  const get = (persp, metric, mode = state.mode, comparison = state.comparison) => data.results.find(r => r.comparison === comparison
    && r.perspective === persp && r.metric === metric && r.gender === state.gender && r.mode === mode);
  const pick = persp => m => ({ cur: get(persp, m), other: get(persp, m, state.mode === "paired" ? "naive" : "paired") });
  const byKey = (list, keys) => keys.map(k => list.find(m => m.key === k)).filter(Boolean);
  // (a) is rebuilt when its row set changes (the hidden row), so rows never leave a gap.
  let rowsA = null, sigA = "";
  let court = null, rowsC = null, rowsMore = null;
  if (!compact) {
    court = buildCourt({ d3, theme, tooltip, plot: plotB });
    rowsC = buildRows({ d3, theme, tooltip, plot: plotC, metrics: byKey(data.metrics.returner, MAIN_RETURNER), title: "(c) The returner: break point − comparison", compact });
    rowsMore = buildRows({ d3, theme, tooltip, plot: plotMore, metrics: byKey(data.metrics.returner, ["contact_lateral"]), title: "Return contact from the centre line", compact });
  }
  update(false);

  function update(animate) {
    const metricsA = data.metrics.server.filter(m => !hideRow(state, m.key));
    const sigNow = metricsA.map(m => m.key).join("|");
    if (sigNow !== sigA) {
      plotA.replaceChildren();
      rowsA = buildRows({ d3, theme, tooltip, plot: plotA, metrics: metricsA, title: "(a) The serve: break point − comparison, per first serve", compact });
      sigA = sigNow;
    }
    rowsA.draw(pick("server"), state, animate);
    if (compact) return;
    sync();
    court.draw(k => get("returner", k), state);
    rowsC.draw(pick("returner"), state, animate);
    rowsMore.draw(pick("returner"), state, animate);
    plotD.replaceChildren();
    drawDose({ d3, theme, tooltip, plot: plotD, dose, gender: state.gender });
    takeaway.textContent = takeawayText(data, dose, state, get);
    note.textContent = noteText(data, state, get);
  }
}

/* ---------- controls ---------- */

function buildControls(container, state, onChange) {
  const wrap = append(container, "div", "chart-controls");
  const syncs = [["Estimate", "mode", MODES], ["Compare", "comparison", COMPARES], ["Gender", "gender", GENDERS]].map(([label, key, choices]) => {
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

/* ---------- dot rows (a) and (c) ---------- */

function buildRows({ d3, theme, tooltip, plot, metrics, title, compact }) {
  const width = Math.max(theme.size.minWidth, plot.clientWidth || 720);
  const rowH = compact ? 26 : 40, top = compact ? 6 : 28, labelW = compact ? 110 : 250;
  const height = top + metrics.length * rowH + (compact ? 6 : 24);
  const svg = d3.select(plot).append("svg").attr("viewBox", `0 0 ${width} ${height}`).attr("role", "img").attr("aria-label", title);
  if (!compact) svg.append("text").attr("class", "panel-title").attr("x", 0).attr("y", 12).text(title);
  const ink = theme.color.ink;
  const rows = metrics.map((m, i) => {
    const g = svg.append("g").attr("transform", `translate(0,${top + i * rowH})`);
    if (i % 2 === 0) g.append("rect").attr("width", width).attr("height", rowH).attr("fill", theme.color.grid).attr("fill-opacity", 0.35);
    g.append("text").attr("class", "tick").attr("x", 4).attr("y", rowH / 2 + 4).style("fill", ink).attr("font-size", compact ? 10 : 12).text(m.label);
    const zero = g.append("line").attr("class", "axis-line").attr("y1", 4).attr("y2", rowH - 4);
    const ghost = g.append("circle").attr("r", 3.2).attr("cy", rowH / 2).attr("fill", "none").attr("stroke", theme.color.ink3).attr("stroke-dasharray", "2 1.5");
    const ci = g.append("line").attr("y1", rowH / 2).attr("y2", rowH / 2).attr("stroke", ink).attr("stroke-width", 1.8);
    const dot = g.append("circle").attr("r", 5).attr("cy", rowH / 2).attr("stroke", ink).attr("stroke-width", 1.6);
    const lab = g.append("text").attr("class", "point-label").attr("y", rowH / 2 - 8).attr("text-anchor", "middle");
    const axisL = g.append("text").attr("class", "ref-label").attr("y", rowH - 3).attr("text-anchor", "middle");
    const axisR = g.append("text").attr("class", "ref-label").attr("y", rowH - 3).attr("text-anchor", "middle");
    return { m, g, zero, ghost, ci, dot, lab, axisL, axisR };
  });

  function draw(pick, state, animate) {
    const t = d3.transition().duration(animate ? DURATION : 0);
    rows.forEach(r => {
      const { cur, other } = pick(r.m.key);
      // Row scale covers both modes, so toggling Naive ↔ Paired moves the dot instead of rescaling the axis.
      const ext = Math.max(r.m.unit === "m" ? 0.05 : 0.01, ...[cur, other].flatMap(x => x ? [x.diff, ...(x.ci ?? [])] : []).filter(v => v != null).map(Math.abs)) * 1.15;
      const x = d3.scaleLinear().domain([-ext, ext]).range([labelW, width - 16]);
      r.zero.attr("x1", x(0)).attr("x2", x(0));
      if (!compact) {
        r.axisL.attr("x", x(-ext / 1.15)).text(fmt(-ext / 1.15, r.m.unit));
        r.axisR.attr("x", x(ext / 1.15)).text(fmt(ext / 1.15, r.m.unit));
      }
      if (!cur || cur.diff == null) { r.dot.attr("opacity", 0); r.ci.attr("opacity", 0); r.lab.text("too few"); return; }
      r.dot.attr("opacity", 1).attr("fill", sig(cur) ? ink : theme.color.surface).transition(t).attr("cx", x(cur.diff));
      r.ci.attr("opacity", 1).transition(t).attr("x1", x(cur.ci[0] ?? cur.diff)).attr("x2", x(cur.ci[1] ?? cur.diff));
      r.ghost.attr("opacity", other?.diff != null ? 1 : 0).transition(t).attr("cx", x(other?.diff ?? 0));
      r.lab.transition(t).attr("x", x(cur.diff)).text(fmt(cur.diff, r.m.unit));
      tooltip.attach(r.dot, () => [`${r.m.label} — ${state.mode === "paired" ? "same-match paired" : "naive"}`, [
        ["Break point − comparison", `${fmt(cur.diff, r.m.unit)} [${fmt(cur.ci[0], r.m.unit)}, ${fmt(cur.ci[1], r.m.unit)}]`],
        ["Comparison → break point", `${val(cur.value_a, r.m.unit)} → ${val(cur.value_b, r.m.unit)}`],
        [state.mode === "paired" ? "Units / matches" : "Serves (BP / other)", state.mode === "paired" ? `${num(cur.n_units)} / ${num(cur.n_matches)}` : `${num(cur.n_b)} / ${num(cur.n_a)}`],
        ...(other?.diff != null ? [[state.mode === "paired" ? "Naive" : "Same-match paired", fmt(other.diff, r.m.unit)]] : [])]]);
    });
  }
  return { draw };
}

/* ---------- (b) court: full + zoom ---------- */

// Zoom windows in metres (fix.md 4.3 ①). Set from the data, not the spec's ±1 m / 2 m: mean contact is 1.35–1.6 m behind
// the baseline and returns land 3.8–4.1 m from the server's baseline, so the spec's windows would not contain them.
const ZOOM_CONTACT = [-0.5, 2.5];   // m behind the returner's baseline (negative = inside the court)
const ZOOM_LAND = [3, 5];           // m in front of the server's baseline

function buildCourt({ d3, theme, tooltip, plot }) {
  const width = Math.max(theme.size.minWidth, plot.clientWidth || 720);
  const fullW = Math.round(width * 0.36), zx = fullW + 40, zW = width - zx - 8;
  const top = 26, winH = 56, gapH = 78;
  const height = top + 20 + winH * 2 + gapH + 64;
  const svg = d3.select(plot).append("svg").attr("viewBox", `0 0 ${width} ${height}`).attr("role", "img")
    .attr("aria-label", "Full court and two zoomed windows: mean return contact and mean return landing, comparison vs break points");
  svg.append("text").attr("class", "panel-title").attr("x", 0).attr("y", 12).text("(b) Where the returner hits, and where the return lands (means)");
  const bpC = theme.role.pressure, cmpC = theme.color.ink3;
  const { halfLength: L } = COURT;

  // Full court (left): returner's end on the right; the two zoom regions outlined.
  const sx = d3.scaleLinear().domain([-L - 1, L + 3]).range([4, fullW]);
  const courtH = (sx(1) - sx(0)) * (2 * COURT.doublesHalfWidth + 0.8);
  const sy = d3.scaleLinear().domain([-COURT.doublesHalfWidth - 0.4, COURT.doublesHalfWidth + 0.4]).range([top + 20 + courtH, top + 20]);
  const gc = svg.append("g").attr("class", "court");
  drawCourt(gc, sx, sy, { half: false, doubles: true });
  gc.append("line").attr("class", "court-net").attr("x1", sx(0)).attr("x2", sx(0)).attr("y1", sy(-COURT.doublesHalfWidth)).attr("y2", sy(COURT.doublesHalfWidth));
  svg.append("text").attr("class", "ref-label").attr("x", sx(-L / 2)).attr("y", sy(-COURT.doublesHalfWidth) + 14).attr("text-anchor", "middle").text("server's end");
  svg.append("text").attr("class", "ref-label").attr("x", sx(L / 2)).attr("y", sy(-COURT.doublesHalfWidth) + 14).attr("text-anchor", "middle").text("returner's end");
  const regions = [[L + ZOOM_CONTACT[0], L + ZOOM_CONTACT[1]], [-(L - ZOOM_LAND[0]), -(L - ZOOM_LAND[1])]];
  regions.forEach(([a, b]) => svg.append("rect").attr("x", sx(Math.min(a, b))).attr("width", Math.abs(sx(b) - sx(a)))
    .attr("y", sy(COURT.singlesHalfWidth)).attr("height", sy(-COURT.singlesHalfWidth) - sy(COURT.singlesHalfWidth))
    .attr("fill", "none").attr("stroke", theme.color.ink2).attr("stroke-dasharray", "3 2"));

  // Zoom windows (right): one shared true-length scale, so 10 cm is the same width in both.
  const span = Math.max(ZOOM_CONTACT[1] - ZOOM_CONTACT[0], ZOOM_LAND[1] - ZOOM_LAND[0]);
  const pxPerM = zW / span;
  const wins = [
    { key: "contact", y: top + 20, dom: ZOOM_CONTACT, title: "Returner's end: mean return contact (m behind the baseline)", ref: [[0, "baseline"]] },
    { key: "land", y: top + 20 + winH + gapH, dom: ZOOM_LAND, title: "Server's end: mean return landing (m in front of the server's baseline)", ref: [] }
  ].map(w => {
    const x = d3.scaleLinear().domain(w.dom).range([zx, zx + (w.dom[1] - w.dom[0]) * pxPerM]);
    const g = svg.append("g");
    g.append("rect").attr("x", x.range()[0]).attr("width", x.range()[1] - x.range()[0]).attr("y", w.y).attr("height", winH)
      .attr("fill", theme.color.grid).attr("fill-opacity", 0.35).attr("stroke", theme.color.ink2).attr("stroke-dasharray", "3 2");
    // 10 cm ticks; labels every 50 cm.
    d3.range(Math.ceil(w.dom[0] * 10), Math.floor(w.dom[1] * 10) + 1).forEach(k => {
      const v = k / 10, major = k % 5 === 0;
      g.append("line").attr("x1", x(v)).attr("x2", x(v)).attr("y1", w.y + winH).attr("y2", w.y + winH + (major ? 7 : 4)).attr("stroke", theme.color.ink3);
      if (major) g.append("text").attr("class", "ref-label").attr("x", x(v)).attr("y", w.y + winH + 17).attr("text-anchor", "middle").text(`${v.toFixed(1)} m`);
    });
    w.ref.forEach(([v, name]) => {
      g.append("line").attr("x1", x(v)).attr("x2", x(v)).attr("y1", w.y).attr("y2", w.y + winH).attr("stroke", theme.color.ink).attr("stroke-width", 2);
      g.append("text").attr("class", "ref-label").attr("x", x(v) - 4).attr("y", w.y + 10).attr("text-anchor", "end").text(name);
    });
    g.append("text").attr("class", "tick").attr("x", zx).attr("y", w.y - 6).style("fill", theme.color.ink2).text(w.title);
    return { ...w, x, g: svg.append("g") };
  });
  svg.append("text").attr("class", "ref-label").attr("x", zx).attr("y", height - 6).text("Zoom windows share one scale; ticks every 10 cm. Arrow length = the measured difference.");
  const defs = svg.append("defs");
  defs.append("marker").attr("id", "arrow-bp").attr("viewBox", "0 0 10 10").attr("refX", 9).attr("refY", 5).attr("markerWidth", 6).attr("markerHeight", 6)
    .attr("orient", "auto").append("path").attr("d", "M0,0L10,5L0,10Z").attr("fill", bpC);

  function draw(get, state) {
    const pairs = [["contact", get("contact_depth"), "returner steps back", "further back", "closer in"], ["land", get("return_depth"), "returns land", "shorter", "deeper"]];
    pairs.forEach(([key, r, lead, pos, neg]) => {
      const w = wins.find(ww => ww.key === key);
      w.g.selectAll("*").remove();
      if (r?.value_a == null) return;
      const cy = w.y + winH / 2;
      [["a", cmpC, "comparison points"], ["b", bpC, "break points"]].forEach(([k, c, name]) => {
        const dot = w.g.append("circle").attr("cx", w.x(r[`value_${k}`])).attr("cy", cy).attr("r", 6).attr("fill", c).attr("stroke", theme.color.surface).attr("stroke-width", 1.5);
        tooltip.attach(dot, () => [`${name}: mean ${key === "contact" ? "return contact" : "return landing"}`, [["Distance", val(r[`value_${k}`], "m")]]]);
      });
      // Arrow from comparison to break point; its length is the true difference on the cm scale.
      w.g.append("line").attr("x1", w.x(r.value_a)).attr("x2", w.x(r.value_b)).attr("y1", cy - 14).attr("y2", cy - 14)
        .attr("stroke", bpC).attr("stroke-width", 2).attr("marker-end", "url(#arrow-bp)");
      // Label outside the window, with a leader line to the arrow's midpoint.
      const mid = w.x((r.value_a + r.value_b) / 2), ly = w.y + winH + 32;
      // Leader stops at the window edge, so it never runs through the tick labels below.
      w.g.append("line").attr("x1", mid).attr("x2", mid).attr("y1", cy - 14).attr("y2", w.y + winH).attr("stroke", theme.color.ink3).attr("stroke-width", 0.8);
      const ci = r.ci?.[0] != null ? ` [${Math.abs(r.ci[0] * 100).toFixed(0)}, ${Math.abs(r.ci[1] * 100).toFixed(0)}]` : "";
      w.g.append("text").attr("class", "point-label").attr("x", mid).attr("y", ly).attr("text-anchor", "middle")
        .text(`${lead} ${Math.abs(r.diff * 100).toFixed(0)} cm${ci} ${r.diff > 0 ? pos : neg} (${state.mode === "paired" ? "same match" : "naive"})`);
    });
  }
  return { draw };
}

/* ---------- (d) dose-response ---------- */

function drawDose({ d3, theme, tooltip, plot, dose, gender }) {
  const f = dose.fits[gender];
  const units = dose.units.filter(u => gender === "all" || u.gender === gender);
  const width = Math.max(theme.size.minWidth, plot.clientWidth || 720);
  const height = 310, m = { top: 44, right: 16, bottom: 44, left: 56 };
  const svg = d3.select(plot).append("svg").attr("viewBox", `0 0 ${width} ${height}`).attr("role", "img")
    .attr("aria-label", "Per returner and match: how far the returner stepped back on break points against the change in unreturned serves");
  svg.append("text").attr("class", "panel-title").attr("x", 0).attr("y", 18).text("(d) Does stepping back further take away more free points? One dot per returner × match");
  // Axes cover the central 98% so a few extreme units do not flatten the picture (they are clipped to the edge).
  const xq = d3.quantile(units.map(u => u.x).sort(d3.ascending), 0.01), xQ = d3.quantile(units.map(u => u.x).sort(d3.ascending), 0.99);
  const yq = d3.quantile(units.map(u => u.y).sort(d3.ascending), 0.01), yQ = d3.quantile(units.map(u => u.y).sort(d3.ascending), 0.99);
  const x = d3.scaleLinear().domain([Math.min(xq, -0.5), Math.max(xQ, 0.5)]).nice().range([m.left, width - m.right]).clamp(true);
  const y = d3.scaleLinear().domain([Math.min(yq, -0.1), Math.max(yQ, 0.1)]).nice().range([height - m.bottom, m.top]).clamp(true);
  x.ticks(6).forEach(v => {
    svg.append("line").attr("class", "grid-line").attr("x1", x(v)).attr("x2", x(v)).attr("y1", m.top).attr("y2", height - m.bottom);
    svg.append("text").attr("class", "tick").attr("x", x(v)).attr("y", height - m.bottom + 14).attr("text-anchor", "middle").text(`${Math.round(v * 100)}`);
  });
  y.ticks(5).forEach(v => {
    svg.append("line").attr("class", "grid-line").attr("x1", m.left).attr("x2", width - m.right).attr("y1", y(v)).attr("y2", y(v));
    svg.append("text").attr("class", "tick").attr("x", m.left - 6).attr("y", y(v)).attr("dy", "0.32em").attr("text-anchor", "end").text(`${v > 0 ? "+" : ""}${Math.round(v * 100)}`);
  });
  svg.append("line").attr("class", "axis-line").attr("x1", x(0)).attr("x2", x(0)).attr("y1", m.top).attr("y2", height - m.bottom);
  svg.append("line").attr("class", "axis-line").attr("x1", m.left).attr("x2", width - m.right).attr("y1", y(0)).attr("y2", y(0));
  svg.append("text").attr("class", "axis-title").attr("x", (m.left + width - m.right) / 2).attr("y", height - 6).attr("text-anchor", "middle")
    .text("How much further back the returner made contact on break points (cm; BP − other)");
  svg.append("text").attr("class", "axis-title").attr("transform", `translate(14,${(m.top + height - m.bottom) / 2}) rotate(-90)`).attr("text-anchor", "middle")
    .text("Unreturned serves, BP − other (pp)");
  const dots = svg.append("g").selectAll("circle").data(units).join("circle").attr("cx", u => x(u.x)).attr("cy", u => y(u.y))
    .attr("r", u => 1.5 + Math.sqrt(u.w) / 2).attr("fill", theme.color.ink3).attr("fill-opacity", 0.3);
  tooltip.attach(dots, u => [`${u.returner} returning against ${u.server}`, [["Stepped back", `${(u.x * 100).toFixed(0)} cm`],
    ["Unreturned first serves, BP − other", `${u.y >= 0 ? "+" : "−"}${Math.abs(u.y * 100).toFixed(1)} pp`], ["Break-point first serves", num(u.w)]]]);
  dots.attr("tabindex", null);
  const b = f.band;
  const pts = b.x.map((v, i) => ({ x: v, fit: b.fit[i], lo: b.ci_low[i], hi: b.ci_high[i] }));
  svg.append("path").attr("d", d3.area().x(p => x(p.x)).y0(p => y(p.lo)).y1(p => y(p.hi))(pts)).attr("fill", theme.color.ink).attr("fill-opacity", 0.12);
  svg.append("path").attr("d", d3.line().x(p => x(p.x)).y(p => y(p.fit))(pts)).attr("fill", "none").attr("stroke", theme.color.ink).attr("stroke-width", 2);
  // Thirds of the step-back: weighted mean change with its CI.
  f.thirds.forEach(t => {
    svg.append("line").attr("x1", x(t.x_mean)).attr("x2", x(t.x_mean)).attr("y1", y(t.ci[0])).attr("y2", y(t.ci[1])).attr("stroke", theme.color.ink).attr("stroke-width", 1.6);
    const mk = svg.append("rect").attr("x", x(t.x_mean) - 5).attr("y", y(t.y_mean) - 5).attr("width", 10).attr("height", 10)
      .attr("fill", t.ci[0] > 0 || t.ci[1] < 0 ? theme.color.ink : theme.color.surface).attr("stroke", theme.color.ink).attr("stroke-width", 1.5);
    tooltip.attach(mk, () => [`Third ${t.third + 1} of step-back (${(t.x_low * 100).toFixed(0)} to ${(t.x_high * 100).toFixed(0)} cm)`, [
      ["Mean change in unreturned serves", `${(t.y_mean * 100).toFixed(1)} pp [${(t.ci[0] * 100).toFixed(1)}, ${(t.ci[1] * 100).toFixed(1)}]`], ["Units", num(t.n_units)]]]);
  });
  const [lo, hi] = f.slope_per_10cm_pp_ci;
  svg.append("text").attr("class", "stat-box").attr("x", width - m.right - 6).attr("y", m.top + 14).attr("text-anchor", "end")
    .text(`slope ${f.slope_per_10cm_pp >= 0 ? "+" : "−"}${Math.abs(f.slope_per_10cm_pp).toFixed(2)} pp per 10 cm [${lo.toFixed(2)}, ${hi.toFixed(2)}], ${num(f.n_units)} units` +
      (f.significant ? "" : ": not significant"));
}

/* ---------- text ---------- */

// fix.md 4.3 ⑥: the most robust results first (step-back and shorter returns, all four comparisons), then the
// same-match serve outcomes, then returns in play, then the dose-response. Numbers from the JSON; follows Gender.
function takeawayText(data, dose, state, get) {
  const ci = (r, unit) => r?.ci?.[0] != null ? ` [${fmt(r.ci[0], unit)}, ${fmt(r.ci[1], unit)}]` : "";
  const combos = [["bp", "naive"], ["bp", "paired"], ["score", "naive"], ["score", "paired"]];
  const allSig = metric => combos.filter(([c, mo]) => sig(get("returner", metric, mo, c))).length;
  const d = get("returner", "contact_depth", "paired", "bp"), rd = get("returner", "return_depth", "paired", "bp");
  const a = get("server", "ace", "paired", "bp"), u = get("server", "unret", "paired", "bp");
  const ri = get("returner", "return_in", "paired", "bp"), riS = get("returner", "return_in", "paired", "score");
  const f = dose?.fits[state.gender];
  const who = { all: "", M: " (men)", W: " (women)" }[state.gender];
  const n4 = Math.min(allSig("contact_depth"), allSig("return_depth"));
  return `On break points the returner${who} stands ${fmt(d?.diff, "m")}${ci(d, "m")} further back and returns land ${fmt(rd?.diff, "m")}${ci(rd, "m")} shorter ` +
    `(${n4 === 4 ? "significant in all four comparisons" : `significant in ${n4} of four comparisons`}). Against the same opponent, aces change by ` +
    `${fmt(a?.diff, "share")}${ci(a, "share")} and unreturned first serves by ${fmt(u?.diff, "share")}${ci(u, "share")}. Returns in play ` +
    `${fmt(ri?.diff, "share")}${ci(ri, "share")}${sig(riS) ? "" : ", not significant under the score control"}.` +
    (f ? ` Returners who stepped back further did not take away more free points: ${f.slope_per_10cm_pp >= 0 ? "+" : "−"}${Math.abs(f.slope_per_10cm_pp).toFixed(2)} pp ` +
      `per 10 cm [${f.slope_per_10cm_pp_ci[0].toFixed(2)}, ${f.slope_per_10cm_pp_ci[1].toFixed(2)}]${f.significant ? " (significant)" : ", no dose-response"}.` : "");
}

function noteText(data, state, get) {
  const m = data.meta, ck = m.checks;
  const cmpText = state.comparison === "bp" ? "break points vs every other first serve" : "30-40 and returner advantage vs 30-30 and deuce (no tiebreaks)";
  const n = get("server", "ace", "paired");
  return `Sample H: ${m.description}, ${m.period}, ${num(m.matches)} matches; first serves incl. faults. Comparison: ${cmpText}. ` +
    `Naive = ${m.modes.naive}; same-match paired = ${m.modes.paired} (${m.unit_server}; returner metrics: ${m.unit_returner}; ${m.min_bp}` +
    `${n ? `; ${num(n.n_units)} units here` : ""}). Dashed rings show the other estimate. Break-point first serves: ${num(ck.bp_first_serves)}, ` +
    `${num(ck.bp_first_in)} landed in, ${num(ck.bp_first_in_with_direction_4_1a)} with a direction (A6), ${num(ck.bp_first_in_with_direction_and_speed_4_2c)} also with a speed (4.2). ` +
    `Return contact = ${m.definitions.contact_depth}; ${pctTxt(ck.missing_contact_return_in_play)} missing on returns in play; ` +
    `${num(ck.contact_outside_2m_in_5m_behind)} of ${num(ck.contact_n)} contacts lie outside 2 m inside to 5 m behind the baseline (kept). ` +
    `Return landing = ${m.definitions.return_depth}. Return in play = ${m.definitions.return_in}. CIs: ${m.ci_method}. ` +
    (state.comparison === "score" ? (state.mode === "paired" ? `The server's points won is not shown for this comparison: ${m.score_paired_caveat}. ` : "") : "") +
    `(d) ${num(m.matches)} matches; units as in (c), the opponent's unreturned serves from the same match; weighted least squares, bootstrap by match (he_bp_dose.json).`;
}

const pctTxt = v => `${(v * 100).toFixed(1)}%`;

function legendHTML(theme) {
  const dot = (fill, stroke, dash) => `<svg width="14" height="12" aria-hidden="true"><circle cx="7" cy="6" r="4.5" fill="${fill}" stroke="${stroke}" ${dash ? 'stroke-dasharray="2 1.5"' : ""}/></svg>`;
  return [`<span>${dot(theme.color.ink3, theme.color.ink3)}comparison points</span>`, `<span>${dot(theme.role.pressure, theme.role.pressure)}break points</span>`,
    `<span>${dot(theme.color.ink, theme.color.ink)}difference, 95% CI (filled = excludes 0)</span>`, `<span>${dot("none", theme.color.ink3, true)}the other estimate (naive / paired)</span>`].join("");
}

function append(parent, tag, className) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  parent.append(el);
  return el;
}
