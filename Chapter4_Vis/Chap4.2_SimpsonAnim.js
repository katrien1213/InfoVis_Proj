// Figure 4.2, animation layer (animation.md 4.2): Simpson's paradox in serve speed, as a three-step slider.
//   1 "All serves pooled": one thick line, pooled median regular → break point (it falls).
//   2 "Split by server speed": the line splits into the three speed thirds (each a mean of its players' medians);
//     stroke width = the third's share of break-point serves; side bars show who serves on break points.
//   3 "Each server vs. themselves": every third fans out into its players' own lines (canvas, key = player id,
//     starting from their third's line); the mean per-server change and its CI fade in.
// Numbers and captions come from he_serve_speed_simpson.json (src/anim_states.py); the browser only interpolates.
// Colours: grey = regular point, orange-red = break point (book convention); speed thirds use the single-hue ramp
// of the 4.2 figure (light = slow, dark = fast), not a role colour.

import { createSlider } from "../Shared_Vis/anim/sliderController.js";
import { stageLayers } from "../Shared_Vis/anim/layers.js";
import { lerp, lerpArray, fadeBetween } from "../Shared_Vis/anim/interp.js";
import { pct, num } from "../Shared_Vis/format.js";

const DATA = "Data/processed/ch4/he_serve_speed_simpson.json";
const ANIM_ID = "4.2-simpson";

export const meta = {
  id: "Chap4.2-anim",
  title: "Serve speed on break points: pooled vs each server",
  takeaway: "Pooled, servers look slower on break points; compared with themselves, they are not.",
  data: [DATA]
};

const SERVES = [[1, "1st serve"], [2, "2nd serve"]];
const GENDERS = [["all", "All"], ["M", "Men"], ["W", "Women"]];
const SETS = [["all", "All serves (incl. faults)"], ["in", "Landed in only"]];
const TIER_NAME = { slow: "Slowest third", mid: "Middle third", fast: "Fastest third" };
const states = new WeakMap();
const kmh = v => `${v >= 0 ? "+" : "−"}${Math.abs(v).toFixed(1)} km/h`;
const kmhCI = ci => `[${kmh(ci[0])}, ${kmh(ci[1])}]`;

export async function render(container, ctx) {
  const { d3, theme, tooltip, loadJSON, options = {} } = ctx;
  const data = await loadJSON(DATA);
  const state = states.get(container) ?? { serve: 1, gender: "all", set: "all", pos: 0 };
  states.set(container, state);
  window.__anim?.[ANIM_ID]?.destroy();
  container.replaceChildren();

  const isStatic = Boolean(options.static);
  const sync = isStatic ? null : buildControls(container, state, () => mount());
  const legend = append(container, "div", "figure-legend");
  legend.innerHTML = legendHTML(d3, theme);
  const plot = append(container, "div", "chart-plot");
  const note = append(container, "p", "data-note");
  let handle = null;
  mount();

  function mount() {
    if (handle) state.pos = handle.pos;
    handle?.destroy();
    plot.replaceChildren();
    sync?.();
    const cell = data.cells.find(c => c.gender === state.gender && c.serve_no === state.serve && c.set === state.set);
    const players = data.players.filter(p => p.serve_no === state.serve && p.set === state.set && (state.gender === "all" || p.gender === state.gender));
    const steps = data.meta.steps.map((label, i) => ({ label, caption: cell.captions[i] }));
    handle = createSlider(plot, {
      d3, id: ANIM_ID, label: "Comparison: pooled, by speed third, each server", steps, static: isStatic, initial: state.pos,
      build: (el, { small }) => buildChart({ d3, theme, tooltip, el, small, cell, players })
    });
    note.textContent = noteText(data, cell, players.length, state);
  }
}

/* ---------- chart ---------- */

function buildChart({ d3, theme, tooltip, el, small, cell, players }) {
  const width = small ? 320 : Math.max(theme.size.minWidth, el.clientWidth || 760);
  const side = !small && width >= 600;          // side panel to the right; below on narrow screens
  const slopeW = small ? width : side ? width * 0.6 : width;
  const slopeH = small ? 250 : 380;
  const sideH = small ? 0 : side ? slopeH : 260;
  const height = small ? slopeH : side ? slopeH : slopeH + sideH + 16;
  const { svg, ctx, clear } = stageLayers(d3, el, width, height, { canvas: true,
    label: "Median serve speed on regular points and break points: pooled, by speed third, and for each server" });
  const tierColour = colours(d3, theme);
  const grey = theme.role.neutral, bp = theme.role.pressure;

  const m = small ? { l: 34, r: 56, t: 22, b: 26 } : { l: 52, r: 120, t: 30, b: 44 };
  const xReg = m.l + (slopeW - m.l - m.r) * 0.12, xBp = slopeW - m.r - (slopeW - m.l - m.r) * 0.12;
  const tiers = cell.tiers;
  const byTier = Object.fromEntries(tiers.map(t => [t.tier, t]));
  // y domain: steps 1–2 share one domain around the pooled and tier values (so the split is the only change);
  // step 3 widens to the players' range. The axis moves smoothly between the two.
  const vals12 = [cell.pooled.reg, cell.pooled.bp, ...tiers.flatMap(t => [t.reg, t.bp])];
  const dom12 = [Math.floor(d3.min(vals12) - 6), Math.ceil(d3.max(vals12) + 6)];
  const pv = players.flatMap(p => [p.reg, p.bp]);
  const dom3 = pv.length ? [Math.floor(d3.min(pv) - 3), Math.ceil(d3.max(pv) + 3)] : dom12;
  const y = d3.scaleLinear().range([slopeH - m.b, m.t]);

  // Static frame: column labels, axis title.
  const gAxis = svg.append("g");
  svg.append("text").attr("class", "axis-title").attr("x", xReg).attr("y", slopeH - m.b + (small ? 16 : 20)).attr("text-anchor", "middle").text("Regular points");
  svg.append("text").attr("class", "axis-title").attr("x", xBp).attr("y", slopeH - m.b + (small ? 16 : 20)).attr("text-anchor", "middle").attr("fill", bp).text("Break points");
  if (!small) svg.append("text").attr("class", "axis-title").attr("text-anchor", "middle")
    .attr("transform", `translate(12,${(m.t + slopeH - m.b) / 2}) rotate(-90)`).text("Median serve speed (km/h)");
  [xReg, xBp].forEach(x => svg.append("line").attr("class", "grid-line").attr("x1", x).attr("x2", x).attr("y1", m.t).attr("y2", slopeH - m.b));

  const gLines = svg.append("g");
  const gLabels = svg.append("g");
  const pooledLabel = svg.append("g");
  const readout = svg.append("text").attr("class", small ? "anim-readout" : "anim-readout-big")
    .attr("x", slopeW - 4).attr("y", small ? 14 : 20).attr("text-anchor", "end");

  // Side panel: (i) who serves on break points (fades in during 1 → 2), (ii) mean per-server change (2 → 3).
  const sidePanel = small ? null : drawSide({ d3, theme, tooltip, svg, x0: side ? slopeW + 24 : 0, y0: side ? 0 : slopeH + 16,
    w: side ? width - slopeW - 24 : width, h: sideH, cell, tierColour });

  const tierLines = gLines.selectAll("line.tier").data(tiers, t => t.tier).join("line").attr("class", "tier").attr("stroke-linecap", "round");
  if (!small) tooltip.attach(tierLines, t => [TIER_NAME[t.tier], [
    ["Players", num(t.n_players)], ["Speed range (regular median)", `${t.speed_range[0].toFixed(0)}–${t.speed_range[1].toFixed(0)} km/h`],
    ["Mean of players' medians", `${t.reg.toFixed(1)} → ${t.bp.toFixed(1)} km/h`], ["Mean change", `${kmh(t.mean_diff)} ${kmhCI(t.ci)}`],
    ["Share of break-point serves", pct(t.share_bp, 0)], ["Share of regular serves", pct(t.share_reg, 0)]]]);
  const ends = gLines.selectAll("g.ends").data(tiers, t => t.tier).join("g").attr("class", "ends");
  ends.append("circle").attr("class", "e-reg").attr("fill", grey);
  ends.append("circle").attr("class", "e-bp").attr("fill", bp);

  return pos => {
    const s01 = fadeBetween(pos, 0, 1), s12 = fadeBetween(pos, 1, 2);
    const ease = d3.easeCubicInOut;
    y.domain(lerpArray(dom12, dom3, ease(s12)));

    // Axis ticks are redrawn each frame (cheap: a handful of lines).
    const ticks = y.ticks(small ? 4 : 6);
    gAxis.selectAll("line").data(ticks, v => v).join("line").attr("class", "grid-line")
      .attr("x1", m.l).attr("x2", slopeW - m.r).attr("y1", v => y(v)).attr("y2", v => y(v));
    gAxis.selectAll("text").data(ticks, v => v).join("text").attr("class", "tick").attr("text-anchor", "end")
      .attr("x", m.l - 6).attr("y", v => y(v)).attr("dy", "0.32em").text(v => v);

    // Players (canvas): each line leaves its third's line and settles on the player's own medians.
    clear();
    if (s12 > 0) {
      ctx.lineWidth = small ? 0.5 : 0.8;
      ctx.globalAlpha = (small ? 0.3 : 0.28) * s12;
      players.forEach(p => {
        const tl = byTier[p.tier];
        if (!tl) return;
        ctx.strokeStyle = tierColour[p.tier];
        ctx.beginPath();
        ctx.moveTo(xReg, y(lerp(tl.reg, p.reg, ease(s12))));
        ctx.lineTo(xBp, y(lerp(tl.bp, p.bp, ease(s12))));
        ctx.stroke();
      });
      ctx.globalAlpha = 1;
    }

    // Thirds: collapsed onto the pooled line at step 1 (one thick dark line), split by step 2.
    const pos2 = t => ({ reg: lerp(cell.pooled.reg, t.reg, ease(s01)), bp: lerp(cell.pooled.bp, t.bp, ease(s01)) });
    const w = t => lerp(small ? 5 : 8, (small ? 1 : 1.5) + (small ? 8 : 14) * t.share_bp, s01);
    const col = t => d3.interpolateRgb(theme.color.ink2, tierColour[t.tier])(s01);
    tierLines
      .attr("x1", xReg).attr("x2", xBp).attr("y1", t => y(pos2(t).reg)).attr("y2", t => y(pos2(t).bp))
      .attr("stroke", col).attr("stroke-width", w)
      // Thirds with < 30 players are dashed (masked, CLAUDE.md).
      .attr("stroke-dasharray", t => t.n_players < 30 && s01 > 0.5 ? "5 3" : null)
      .attr("stroke-opacity", lerp(1, 0.95, s12));
    ends.select(".e-reg").attr("cx", xReg).attr("cy", t => y(pos2(t).reg)).attr("r", small ? 2.5 : 4);
    ends.select(".e-bp").attr("cx", xBp).attr("cy", t => y(pos2(t).bp)).attr("r", small ? 2.5 : 4);

    // Labels: pooled values (fade out while splitting), third names + change at the right (fade in).
    // The two label sets swap halves of the transition so they never overlap.
    pooledLabel.attr("opacity", Math.max(0, 1 - 2 * s01)).selectAll("text").data([
      [xReg - 8, cell.pooled.reg, "end", `${cell.pooled.reg.toFixed(0)}`],
      [xBp + 8, cell.pooled.bp, "start", `${cell.pooled.bp.toFixed(0)} km/h`]]).join("text")
      .attr("class", "point-label").attr("x", d => d[0]).attr("y", d => y(d[1])).attr("dy", "0.32em").attr("text-anchor", d => d[2]).text(d => d[3]);
    const labelY = spread(tiers.map(t => y(pos2(t).bp)), small ? 10 : 14);
    gLabels.attr("opacity", Math.max(0, 2 * s01 - 1)).selectAll("text").data(tiers, t => t.tier).join("text").attr("class", "point-label")
      .attr("x", xBp + 8).attr("y", (t, i) => labelY[i]).attr("dy", "0.32em")
      .text(t => small ? `${t.tier} ${kmh(t.mean_diff)}` : `${TIER_NAME[t.tier]}: ${kmh(t.mean_diff)}`);

    readout.text(pos < 0.5 ? `Pooled: ${kmh(cell.pooled.bp - cell.pooled.reg)}`
      : pos < 1.5 ? `${tiers.filter(t => t.mean_diff > 0).length} of 3 thirds faster`
        : `Each server: ${kmh(cell.paired.mean_diff)}`);
    sidePanel?.(s01, s12);
  };
}

/** Pushes label positions apart (sorted order kept) so no two are closer than gap. */
function spread(ys, gap) {
  const idx = ys.map((v, i) => [v, i]).sort((a, b) => a[0] - b[0]);
  for (let k = 1; k < idx.length; k++) if (idx[k][0] - idx[k - 1][0] < gap) idx[k][0] = idx[k - 1][0] + gap;
  const out = [];
  idx.forEach(([v, i]) => { out[i] = v; });
  return out;
}

function drawSide({ d3, theme, tooltip, svg, x0, y0, w, h, cell, tierColour }) {
  const g = svg.append("g").attr("transform", `translate(${x0},${y0})`);
  const grey = theme.role.neutral, bp = theme.role.pressure;
  // (i) shares
  const gi = g.append("g");
  const hi = h * 0.5;
  gi.append("text").attr("class", "panel-title").attr("x", 0).attr("y", 14).text("Who serves on break points");
  const rows = cell.tiers.flatMap(t => [{ t, kind: "reg", v: t.share_reg }, { t, kind: "bp", v: t.share_bp }]);
  const yb = d3.scaleBand().domain(cell.tiers.map(t => t.tier)).range([28, hi - 22]).paddingInner(0.3);
  const ys = d3.scaleBand().domain(["reg", "bp"]).range([0, yb.bandwidth()]).padding(0.1);
  const labelW = 92;
  const xb = d3.scaleLinear().domain([0, Math.max(0.5, d3.max(rows, r => r.v))]).range([labelW, w - 36]);
  const bars = gi.selectAll("rect").data(rows).join("rect")
    .attr("x", labelW).attr("y", r => yb(r.t.tier) + ys(r.kind)).attr("height", ys.bandwidth())
    .attr("width", r => xb(r.v) - labelW).attr("fill", r => r.kind === "bp" ? bp : grey).attr("fill-opacity", 0.85);
  tooltip.attach(bars, r => [`${TIER_NAME[r.t.tier]}, ${r.kind === "bp" ? "break-point" : "regular"} serves`, [["Share of the facet's serves", pct(r.v, 1)], ["Players", num(r.t.n_players)]]]);
  gi.selectAll("text.v").data(rows).join("text").attr("class", "tick v").attr("x", r => xb(r.v) + 4)
    .attr("y", r => yb(r.t.tier) + ys(r.kind) + ys.bandwidth() / 2).attr("dy", "0.32em").text(r => pct(r.v, 0));
  gi.selectAll("text.l").data(cell.tiers).join("text").attr("class", "tick l").attr("x", 0)
    .attr("y", t => yb(t.tier) + yb.bandwidth() / 2).attr("dy", "0.32em").attr("fill", t => tierColour[t.tier]).text(t => TIER_NAME[t.tier]);
  gi.append("text").attr("class", "axis-title").attr("x", labelW).attr("y", hi - 6).text("Share of the serves, %");

  // (ii) mean per-server change with CI
  const gii = g.append("g").attr("transform", `translate(0,${hi + 6})`);
  const h2 = h - hi - 6;
  const p = cell.paired;
  gii.append("text").attr("class", "panel-title").attr("x", 0).attr("y", 14).text("Each server vs. themselves");
  const lim = Math.max(2, Math.ceil(Math.max(Math.abs(p.ci[0]), Math.abs(p.ci[1])) + 0.5));
  const xc = d3.scaleLinear().domain([-lim, lim]).range([22, w - 22]);
  const yc = h2 * 0.5;
  gii.append("line").attr("class", "ref-tick").attr("x1", xc(0)).attr("x2", xc(0)).attr("y1", yc - 16).attr("y2", yc + 16);
  gii.append("line").attr("stroke", theme.color.ink).attr("stroke-width", 2).attr("x1", xc(p.ci[0])).attr("x2", xc(p.ci[1])).attr("y1", yc).attr("y2", yc);
  const dot = gii.append("circle").attr("cx", xc(p.mean_diff)).attr("cy", yc).attr("r", 6)
    // Filled = CI excludes 0 (book rule: significant = filled).
    .attr("fill", p.ci[0] > 0 || p.ci[1] < 0 ? theme.color.ink : theme.color.surface).attr("stroke", theme.color.ink).attr("stroke-width", 1.5);
  tooltip.attach(dot, () => ["Mean per-server change on break points", [["Change", kmh(p.mean_diff)], ["95% CI", kmhCI(p.ci)],
    ["Median change", kmh(p.median_diff)], ["Servers slower on break points", pct(p.share_slower, 0)], ["Servers", num(p.n_players)]]]);
  gii.append("text").attr("class", "point-label").attr("x", xc(p.mean_diff)).attr("y", yc - 12).attr("text-anchor", "middle")
    .text(`${kmh(p.mean_diff)} ${kmhCI(p.ci).replace(/ km\/h/g, "")}`);
  [-lim, 0, lim].forEach(v => gii.append("text").attr("class", "tick").attr("x", xc(v)).attr("y", yc + 30).attr("text-anchor", "middle").text(v === 0 ? "0" : kmh(v).replace(" km/h", "")));
  gii.append("text").attr("class", "axis-title").attr("x", (xc(-lim) + xc(lim)) / 2).attr("y", yc + 46).attr("text-anchor", "middle").text("Break point − regular, km/h (95% CI)");
  gii.append("text").attr("class", "tick").attr("x", (xc(-lim) + xc(lim)) / 2).attr("y", yc + 60).attr("text-anchor", "middle").text(`n = ${num(p.n_players)} servers`);

  return (s01, s12) => { gi.attr("opacity", s01); gii.attr("opacity", s12); };
}

/* ---------- controls, legend, note ---------- */

function colours(d3, theme) {
  const ramp = d3.interpolateRgb(theme.palette.sequential.low, theme.palette.sequential.high);
  return { slow: ramp(0.4), mid: ramp(0.68), fast: ramp(1) };
}

function buildControls(container, state, onChange) {
  const wrap = append(container, "div", "chart-controls");
  const syncs = [["Serve", "serve", SERVES], ["Gender", "gender", GENDERS], ["Serves", "set", SETS]].map(([label, key, choices]) => {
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

function legendHTML(d3, theme) {
  const c = colours(d3, theme);
  const dot = col => `<svg viewBox="0 0 18 12"><circle cx="9" cy="6" r="4" fill="${col}"/></svg>`;
  const line = (col, w, dash = "") => `<svg viewBox="0 0 18 12"><line x1="1" x2="17" y1="6" y2="6" stroke="${col}" stroke-width="${w}" ${dash ? `stroke-dasharray="${dash}"` : ""}/></svg>`;
  return [
    `<span>${dot(theme.role.neutral)}regular points</span>`,
    `<span>${dot(theme.role.pressure)}break points</span>`,
    `<span>${line(c.slow, 3)}${line(c.mid, 3)}${line(c.fast, 3)}speed thirds (slow → fast); width = share of break-point serves</span>`,
    `<span>${line(c.mid, 1)}one server (step 3)</span>`,
    `<span>${line(theme.color.ink3, 2, "5 3")}third with fewer than 30 servers</span>`
  ].join("");
}

function noteText(data, cell, nPlayers, state) {
  const m = data.meta;
  return `Sample H: ${m.description}, ${num(m.matches)} matches, ${m.period}. ` +
    `${state.serve === 1 ? "First" : "Second"} serves, ${state.set === "in" ? "landed in only" : "faults included"}; ` +
    `${num(nPlayers)} servers with ${m.player_threshold}. Step 1 = pooled median of all serves; step 2 = mean of the players' own medians ` +
    `within each third of regular-point speed (within gender); step 3 = each server's median, regular → break point, with the mean ` +
    `per-server change and ${m.ci_method}. Single servers are drawn without hover. Source: ${m.source}.`;
}

function append(parent, tag, className) {
  const e = document.createElement(tag);
  if (className) e.className = className;
  parent.append(e);
  return e;
}
