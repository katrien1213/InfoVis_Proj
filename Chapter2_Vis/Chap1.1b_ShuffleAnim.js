// Figure 1.1, animation layer for panel (b) (animation.md 1.1(b)): real payoffs vs shuffled payoffs.
// Two steps. Top: the p-value histogram of 1.1 (b) (same 20 bins), bar heights move from real to shuffled.
// Bottom: a "gap strip", one dot per unit (key = unit id) at |T − Wide| win rate; each dot slides to its gap after one
// shuffle of who won each point (seed 42), yet the cloud as a whole barely changes. The dashed line is the mean gap
// over 1000 shuffles. Like 1.1(a), it follows the 1.1 figure's DATA / VIEW / serve / points / gender via the bus.
// Colours: server blue (unit marks), grey for the reference line.

import { createSlider, between } from "../Shared_Vis/anim/sliderController.js";
import { stageLayers } from "../Shared_Vis/anim/layers.js";
import { lerp } from "../Shared_Vis/anim/interp.js";
import { append } from "../Shared_Vis/anim/ui.js";
import { pct, num } from "../Shared_Vis/format.js";

const DATA = "Data/processed/ch2/minimax_shuffle_states.json";
const ANIM_ID = "1.1b-shuffle";
const DEFAULT = { source: "he", view: "split", serve: 1, subset: "all", gender: "all" };
const GENDER_NAME = { M: "Men", W: "Women", all: "All" };

export const meta = {
  id: "Chap1.1b-anim",
  title: "Real payoffs vs shuffled payoffs",
  takeaway: "Shuffle who won each point and the T–Wide gaps stay just as big: the differences are noise.",
  data: [DATA]
};

const unsubs = new WeakMap();
const positions = new WeakMap();
const ppAbs = v => `${(v * 100).toFixed(1)} pp`;

export async function render(container, ctx) {
  const { d3, theme, tooltip, bus, loadJSON, options = {} } = ctx;
  const data = await loadJSON(DATA);
  unsubs.get(container)?.();
  let handle = null;
  const mount = s => {
    if (handle) positions.set(container, handle.pos);
    handle?.destroy();
    container.replaceChildren();
    handle = draw(container, { d3, theme, tooltip, data, s: { ...DEFAULT, ...s }, isStatic: Boolean(options.static), initial: positions.get(container) ?? 0 });
  };
  mount(bus?.latest?.("minimax:state"));
  if (bus) unsubs.set(container, bus.on("minimax:state", mount));
}

function draw(container, { d3, theme, tooltip, data, s, isStatic, initial }) {
  const src = data.meta.sources[s.source];
  const genders = s.view === "split" ? ["M", "W"] : [s.gender];
  const panels = genders.map(g => ({
    gender: g,
    group: data.groups.find(x => x.source === s.source && x.serve_no === s.serve && x.subset === s.subset && x.gender === g),
    units: data.units.filter(u => u.source === s.source && u.serve_no === s.serve && u.subset === s.subset && (g === "all" || u.gender === g))
  }));

  const head = append(container, "p", "chart-subnote");
  head.textContent = `${src.description} (${src.period}) · ${s.serve === 1 ? "1st" : "2nd"} serves · ${s.subset === "all" ? "all points" : "break points"}` +
    (s.view === "split" ? " · men and women" : ` · ${GENDER_NAME[s.gender]}`) + (isStatic ? "." : ". Change these with the buttons of the figure above.");
  const legend = append(container, "div", "figure-legend");
  legend.innerHTML = legendHTML(theme);
  const plot = append(container, "div", "chart-plot");
  const note = append(container, "p", "data-note");
  note.textContent = noteText(data, src, s, panels);

  const steps = data.meta.steps.map((label, i) => ({ label, caption: caption(i, panels) }));
  // Shared scales across both steps and both panels, so the motion is the only thing that changes.
  const histMax = d3.max(panels.flatMap(p => p.group ? p.group.hist.flat() : [])) || 1;
  const gaps = panels.flatMap(p => p.units.flatMap(u => u.gap));
  const gapMax = Math.min(0.5, Math.ceil((d3.quantile(gaps, 0.99) ?? 0.3) * 20) / 20) || 0.3;

  return createSlider(plot, {
    d3, id: ANIM_ID, label: "Real or shuffled payoffs", steps, static: isStatic, initial,
    build: (el, { small }) => {
      const row = append(el, "div", "anim-panels");
      row.style.display = "grid";
      row.style.gridTemplateColumns = small ? "minmax(0, 1fr)" : `repeat(${panels.length}, minmax(0, 1fr))`;
      row.style.gap = "16px";
      const draws = panels.map(p => buildPanel({ d3, theme, tooltip, el: append(row, "div"), small, panel: p, histMax, gapMax,
        label: s.view === "split" ? GENDER_NAME[p.gender] : null }));
      return pos => draws.forEach(f => f(pos));
    }
  });
}

function buildPanel({ d3, theme, tooltip, el, small, panel, histMax, gapMax, label }) {
  const W = small ? 260 : Math.max(300, el.clientWidth || 360);
  const histH = small ? 90 : 150, stripH = small ? 60 : 90;
  const m = { l: small ? 30 : 44, r: 10, t: small ? 36 : 44 };
  const gapTop = m.t + histH + (small ? 22 : 44);
  const H = gapTop + stripH + (small ? 30 : 40);
  const { svg } = stageLayers(d3, el, W, H, { label: "Histogram of p values and per-unit T–Wide gaps, real and shuffled" });
  const server = theme.role.server;
  const g = panel.group;
  svg.append("text").attr("class", "panel-title").attr("x", 0).attr("y", 12).text(`${label ? `${label} · ` : ""}${num(panel.units.length)} units`);
  if (!g) { svg.append("text").attr("class", "tick").attr("x", 0).attr("y", 40).text("No units for this selection."); return () => {}; }
  const readP = svg.append("text").attr("class", "anim-readout").attr("x", W - m.r).attr("y", 12).attr("text-anchor", "end");
  const readGap = svg.append("text").attr("class", "anim-readout").attr("x", W - m.r).attr("y", 28).attr("text-anchor", "end");

  // --- p-value histogram (20 equal bins on [0, 1], as 1.1 (b))
  const nb = g.hist[0].length;
  const x = d3.scaleLinear([0, 1], [m.l, W - m.r]);
  const y = d3.scaleLinear([0, histMax], [m.t + histH, m.t]).nice();
  y.ticks(small ? 2 : 4).forEach(v => {
    svg.append("line").attr("class", "grid-line").attr("x1", m.l).attr("x2", W - m.r).attr("y1", y(v)).attr("y2", y(v));
    svg.append("text").attr("class", "tick").attr("text-anchor", "end").attr("x", m.l - 4).attr("y", y(v)).attr("dy", "0.32em").text(num(v));
  });
  const bars = svg.append("g").selectAll("rect").data(d3.range(nb)).join("rect")
    .attr("x", i => x(i / nb) + 0.5).attr("width", Math.max(1, x(1 / nb) - x(0) - 1)).attr("fill", server).attr("fill-opacity", 0.75);
  svg.append("line").attr("class", "ref-tick").attr("x1", x(0.05)).attr("x2", x(0.05)).attr("y1", m.t - 4).attr("y2", m.t + histH);
  if (!small) svg.append("text").attr("class", "ref-label").attr("x", x(0.05) + 4).attr("y", m.t + 2).text("p = 0.05");
  // A flat histogram is what pure noise looks like: show the uniform expectation.
  const flat = panel.units.length / nb;
  svg.append("line").attr("stroke", theme.role.neutral).attr("stroke-dasharray", "4 3").attr("x1", m.l).attr("x2", W - m.r).attr("y1", y(flat)).attr("y2", y(flat));
  if (!small) svg.append("text").attr("class", "ref-label").attr("x", W - m.r).attr("y", y(flat) - 4).attr("text-anchor", "end").text("if all differences were noise");
  [0, 0.25, 0.5, 0.75, 1].forEach(v => svg.append("text").attr("class", "tick").attr("text-anchor", "middle").attr("x", x(v)).attr("y", m.t + histH + 13).text(v));
  if (!small) {
    svg.append("text").attr("class", "axis-title").attr("text-anchor", "middle").attr("x", (m.l + W - m.r) / 2).attr("y", m.t + histH + 30).text("p value of the T vs Wide test (units)");
    svg.append("text").attr("class", "axis-title").attr("transform", `translate(10,${m.t + histH / 2}) rotate(-90)`).attr("text-anchor", "middle").text("Units");
  }

  // --- gap strip: one dot per unit, y = a stable jitter from its id
  const gx = d3.scaleLinear([0, gapMax], [m.l, W - m.r]);
  const jit = id => { let h = 2166136261; for (const c of id) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return ((h >>> 0) % 1000) / 1000; };
  const gy = u => gapTop + 4 + jit(u.id) * (stripH - 8);
  gx.ticks(small ? 3 : 5).forEach(v => svg.append("text").attr("class", "tick").attr("text-anchor", "middle").attr("x", gx(v)).attr("y", gapTop + stripH + 13).text(`${Math.round(v * 100)}`));
  svg.append("text").attr("class", small ? "tick" : "axis-title").attr("text-anchor", "middle").attr("x", (m.l + W - m.r) / 2).attr("y", gapTop + stripH + (small ? 24 : 30))
    .text(small ? "|T − Wide| (pp)" : "|T − Wide| win-rate gap (pp), one dot per unit");
  const r = d3.scaleSqrt([0, d3.max(panel.units, u => u.n) || 1], [1.2, small ? 3 : 4.5]);
  const dots = svg.append("g").selectAll("circle").data(panel.units, u => u.id).join("circle")
    .attr("cy", gy).attr("r", u => r(u.n)).attr("fill", server).attr("fill-opacity", 0.35).attr("stroke", server).attr("stroke-opacity", 0.5).attr("stroke-width", 0.5);
  const nullX = gx(Math.min(gapMax, g.gap_mean_null_1000));
  svg.append("line").attr("stroke", theme.role.neutral).attr("stroke-dasharray", "4 3").attr("stroke-width", 1.5)
    .attr("x1", nullX).attr("x2", nullX).attr("y1", gapTop - 2).attr("y2", gapTop + stripH);
  const meanLine = svg.append("line").attr("stroke", theme.color.ink).attr("stroke-width", 2).attr("y1", gapTop - 2).attr("y2", gapTop + stripH);

  let cur = { a: 0, b: 0, t: 0 };
  const val = arr => lerp(arr[cur.a], arr[cur.b], cur.t);
  if (!small) tooltip.attach(dots, u => [`${u.label}`, [
    ["Gap, real", ppAbs(u.gap[0])], ["Gap, shuffled", ppAbs(u.gap[1])],
    ["p, real", u.p[0] < 0.001 ? "< 0.001" : u.p[0].toFixed(3)], ["p, shuffled", u.p[1] < 0.001 ? "< 0.001" : u.p[1].toFixed(3)], ["Serves", num(u.n)]]]);

  return pos => {
    cur = between(pos, 2);
    bars.attr("y", i => y(val([g.hist[0][i], g.hist[1][i]]))).attr("height", i => y(0) - y(val([g.hist[0][i], g.hist[1][i]])));
    dots.attr("cx", u => gx(Math.min(gapMax, val(u.gap))));
    const mg = val(g.mean_gap);
    meanLine.attr("x1", gx(Math.min(gapMax, mg))).attr("x2", gx(Math.min(gapMax, mg)));
    readP.text(`p < 0.05: ${pct(val(g.share_p05), 1)}`);
    readGap.text(`mean gap: ${(mg * 100).toFixed(1)} pp`);
  };
}

/** Captions use the selected groups' numbers; "just as big" only when the shuffled mean is within 1 pp of the real one. */
function caption(i, panels) {
  const ok = panels.filter(p => p.group);
  if (!ok.length) return "";
  const list = k => ok.map(p => `${ok.length > 1 ? `${GENDER_NAME[p.gender].toLowerCase()} ` : ""}${ppAbs(p.group.mean_gap[k])}`).join(", ");
  if (i === 0) return `Real serves: mean gap between T and Wide is ${list(0)}.`;
  const same = ok.every(p => Math.abs(p.group.mean_gap[1] - p.group.mean_gap[0]) < 0.01);
  return same ? `Shuffle who won each point, and the gap is just as big: ${list(1)}. The differences are noise.`
    : `Shuffle who won each point: the gap becomes ${list(1)}.`;
}

function legendHTML(theme) {
  const c = theme.role.server, n = theme.role.neutral, k = theme.color.ink;
  return [
    `<span><svg viewBox="0 0 18 12"><rect x="2" y="2" width="14" height="10" fill="${c}" fill-opacity="0.75"/></svg>units per p-value bin</span>`,
    `<span><svg viewBox="0 0 18 12"><circle cx="9" cy="6" r="4" fill="${c}" fill-opacity="0.35" stroke="${c}"/></svg>one server × court unit (size = serves)</span>`,
    `<span><svg viewBox="0 0 18 12"><line x1="9" x2="9" y1="0" y2="12" stroke="${k}" stroke-width="2"/></svg>mean gap (current step)</span>`,
    `<span><svg viewBox="0 0 18 12"><line x1="9" x2="9" y1="0" y2="12" stroke="${n}" stroke-width="1.5" stroke-dasharray="3 2"/></svg>mean gap over 1000 shuffles</span>`
  ].join("");
}

function noteText(data, src, s, panels) {
  const n = panels.reduce((k, p) => k + p.units.length, 0);
  const sample = s.source === "he" ? "H" : "M";
  const charted = s.source === "mcp" ? " In charted matches only (volunteer-charted, skewed toward popular players and big matches)." : "";
  return `Sample ${sample}: ${src.description}, ${num(src.matches)} matches, ${src.period}; ${num(n)} server × court units. ` +
    `Shuffled = ${data.meta.shuffle}. Histogram: ${data.meta.hist}. Gaps beyond the axis end (99th percentile) are drawn at its edge.${charted}`;
}
