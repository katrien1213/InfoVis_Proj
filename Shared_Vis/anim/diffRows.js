// Difference dot plot for the "naive → same player → same score" sliders (4.1, 4.3): one row per metric, 0 in the
// middle, the current estimate as a dot with its CI, and a translucent "ghost" at the previous step joined to the dot
// by a dashed line (animation.md 4.1). Rows in the same unit share one scale; other units get their own.
//
// values[step][key] = { diff, ci: [lo, hi], n, masked }; diff and ci in the metric's own unit.
// Units: "share" (shown in pp), "m" (shown in cm), anything else shown as is.

import { between } from "./sliderController.js";
import { lerp } from "./interp.js";
import { pp, cm, signed, excludes0 } from "./ui.js";

export const fmtUnit = (v, unit) => unit === "share" ? pp(v) : unit === "m" ? cm(v) : `${signed(v)}${unit === "shots" ? " shots" : ""}`;
const unitTitle = { share: "percentage points", m: "cm", shots: "shots", ratio: "ratio" };

/**
 * @param o.svg, o.d3, o.theme, o.tooltip
 * @param o.x0, o.y0, o.width  placement; o.labelW label column; o.rowH row height
 * @param o.rows [{ key, label, unit, bold }]
 * @param o.values per step: { key: { diff, ci, n, masked } }
 * @param o.colour mark colour; o.small print version
 * @param o.rowOpacity optional (key, pos) => opacity (e.g. fade a biased row)
 * @param o.title optional panel title
 * @returns draw(pos) and the height used
 */
export function diffRows(o) {
  const { d3, theme, tooltip, svg, rows, values, small } = o;
  const g = svg.append("g").attr("transform", `translate(${o.x0},${o.y0})`);
  const labelW = o.labelW ?? (small ? 110 : 190), rowH = o.rowH ?? (small ? 18 : 28);
  const top = o.title ? (small ? 14 : 22) : 0;
  const right = small ? 8 : 92;   // room for the value label
  const colour = o.colour ?? theme.color.ink;
  if (o.title) g.append("text").attr("class", "panel-title").attr("x", 0).attr("y", small ? 10 : 14).text(o.title);

  // One symmetric scale per unit, wide enough for every CI at every step.
  const units = [...new Set(rows.map(r => r.unit))];
  const scale = {};
  units.forEach(u => {
    const ext = d3.max(values.flatMap(v => rows.filter(r => r.unit === u).map(r => v[r.key]).filter(Boolean)
      .flatMap(c => [Math.abs(c.diff ?? 0), ...(c.ci ?? []).map(x => Math.abs(x ?? 0))]))) || 0.01;
    scale[u] = d3.scaleLinear().domain([-ext * 1.08, ext * 1.08]).range([labelW, o.width - right]).nice();
  });
  const shareRows = rows.filter(r => r.unit === rows[rows.length - 1].unit);
  const axisUnit = shareRows[0]?.unit;

  const rowG = g.selectAll("g.row").data(rows, r => r.key).join("g").attr("class", "row")
    .attr("transform", (r, i) => `translate(0,${top + i * rowH + rowH / 2})`);
  rowG.append("line").attr("class", "grid-line").attr("x1", labelW).attr("x2", o.width - right).attr("y1", 0).attr("y2", 0);
  rowG.append("line").attr("class", "ref-tick").attr("x1", r => scale[r.unit](0)).attr("x2", r => scale[r.unit](0)).attr("y1", -rowH / 2 + 3).attr("y2", rowH / 2 - 3);
  rowG.append("text").attr("class", small ? "tick" : "axis-title").attr("x", 0).attr("dy", "0.32em")
    .style("font-weight", r => r.bold ? 700 : null)
    .text(r => r.unit === axisUnit || small ? r.label : `${r.label} (${unitTitle[r.unit] ?? r.unit})`);
  // Rows on their own scale show their end ticks, so the reader can read them without the shared axis.
  rowG.filter(r => r.unit !== axisUnit && !small).each(function (r) {
    const s = scale[r.unit];
    d3.select(this).selectAll("text.end").data(s.domain()).join("text").attr("class", "tick end").attr("y", rowH / 2 - 1)
      .attr("x", v => s(v)).attr("text-anchor", (v, i) => i ? "end" : "start").text(v => fmtUnit(v, r.unit));
  });
  const link = rowG.append("line").attr("stroke", colour).attr("stroke-dasharray", "3 2").attr("stroke-opacity", 0.6);
  const ghost = rowG.append("circle").attr("r", small ? 3 : 5).attr("fill", colour).attr("fill-opacity", 0.2).attr("stroke", "none");
  const ci = rowG.append("line").attr("stroke", colour).attr("stroke-width", r => r.bold ? 2.5 : 1.6);
  const dot = rowG.append("circle").attr("r", r => (small ? 3.5 : r.bold ? 7 : 5.5)).attr("stroke", colour).attr("stroke-width", 1.5);
  const val = rowG.append("text").attr("class", "point-label").attr("x", o.width - right + 6).attr("dy", "0.32em")
    .style("font-weight", r => r.bold ? 700 : null);
  const note = rowG.append("text").attr("class", "ref-label").attr("x", labelW + 4).attr("y", -rowH / 2 + 9);
  if (!small) {
    const axisY = top + rows.length * rowH + 4;
    const s = scale[axisUnit];
    g.selectAll("text.axis-tick").data(s.ticks(5)).join("text").attr("class", "tick axis-tick").attr("x", v => s(v)).attr("y", axisY + 10)
      .attr("text-anchor", "middle").text(v => fmtUnit(v, axisUnit).replace(".0 ", " "));
    g.append("text").attr("class", "axis-title").attr("x", (labelW + o.width - right) / 2).attr("y", axisY + 26).attr("text-anchor", "middle")
      .text(o.axisTitle ?? `Break point − comparison (${unitTitle[axisUnit] ?? axisUnit}; CI 95%)`);
  }
  let current = {};
  if (!small) tooltip.attach(dot, r => {
    const c = current[r.key];
    return [r.label, [["Difference", fmtUnit(c?.diff, r.unit)], ["95% CI", c?.ci ? `${fmtUnit(c.ci[0], r.unit)} to ${fmtUnit(c.ci[1], r.unit)}` : "—"],
      ["n", c?.n != null ? String(c.n) : "—"], ...(c?.masked ? [["Note", "fewer than 30 units: faded"]] : [])]];
  });

  const height = top + rows.length * rowH + (small ? 4 : 34);
  const draw = pos => {
    const n = values.length;
    const { a, b, t } = between(pos, n);
    // Ghost = the step we are leaving; on a whole step, the one before it.
    const gStep = t > 0 ? a : a - 1;
    rows.forEach(r => {
      const A = values[a][r.key], Bv = values[b][r.key];
      current[r.key] = !A || !Bv ? null : {
        diff: lerp(A.diff, Bv.diff, t), ci: [lerp(A.ci?.[0], Bv.ci?.[0], t), lerp(A.ci?.[1], Bv.ci?.[1], t)],
        n: t < 0.5 ? A.n : Bv.n, masked: t < 0.5 ? A.masked : Bv.masked, note: t < 0.5 ? A.note : Bv.note
      };
    });
    const X = r => scale[r.unit];
    const gv = r => gStep >= 0 ? values[gStep][r.key] : null;
    const op = r => (o.rowOpacity ? o.rowOpacity(r.key, pos) : 1) * (current[r.key]?.masked ? 0.35 : 1);
    rowG.attr("opacity", r => current[r.key] ? op(r) : 0.15);
    dot.attr("cx", r => X(r)(current[r.key]?.diff ?? 0))
      // Book rule: CI excludes 0 = filled, otherwise hollow.
      .attr("fill", r => excludes0(current[r.key]?.ci) ? colour : theme.color.surface);
    ci.attr("x1", r => X(r)(current[r.key]?.ci[0] ?? 0)).attr("x2", r => X(r)(current[r.key]?.ci[1] ?? 0));
    ghost.attr("opacity", r => gv(r) ? 1 : 0).attr("cx", r => X(r)(gv(r)?.diff ?? 0));
    link.attr("opacity", r => gv(r) ? 1 : 0).attr("x1", r => X(r)(gv(r)?.diff ?? 0)).attr("x2", r => X(r)(current[r.key]?.diff ?? 0));
    val.text(r => small ? "" : fmtUnit(current[r.key]?.diff, r.unit));
    note.text(r => current[r.key]?.note ?? "");
  };
  return { draw, height, current: () => current };
}
