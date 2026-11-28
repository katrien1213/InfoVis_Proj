// Figure 1.1, animation layer for panel (a) (animation.md 1.1(a)): how noise manufactures "direction differences".
// One five-step slider moves every unit's T and Wide win rates from raw (κ = 0) to the shrunk values of 1.1
// (κ fitted per source × serve number), via κ = 25, 50, 100. Small units travel far, large ones barely move.
// Key = unit id (server | side | serve | subset), so each dot is the same element at every step. Split view:
// men and women side by side, one shared slider. Follows the 1.1 figure's DATA / VIEW / serve / points / gender
// through the bus ("minimax:state", emitted by Chap2.1d_ServeMinimax.js).
// Colours as 1.1 (a): server blue; significant (p < 0.05 in 1.1's test) = filled, otherwise hollow.

import { createSlider, between } from "../Shared_Vis/anim/sliderController.js";
import { stageLayers, useCanvas } from "../Shared_Vis/anim/layers.js";
import { lerp } from "../Shared_Vis/anim/interp.js";
import { pct, num } from "../Shared_Vis/format.js";

const DATA = "Data/processed/ch2/minimax_shrink_states.json";
const ANIM_ID = "1.1a-shrink";
const DEFAULT = { source: "he", view: "split", serve: 1, subset: "all", gender: "all" };
const GENDER_NAME = { M: "Men", W: "Women", all: "All" };

export const meta = {
  id: "Chap1.1a-anim",
  title: "From raw to shrunk win rates",
  takeaway: "Once small samples are pulled toward each server's average, the cloud sits on the diagonal: equal win rates.",
  data: [DATA]
};

const unsubs = new WeakMap();
const positions = new WeakMap();

export async function render(container, ctx) {
  const { d3, theme, tooltip, bus, loadJSON, options = {} } = ctx;
  const data = await loadJSON(DATA);
  unsubs.get(container)?.();
  let handle = null;
  // Re-mounting keeps the slider where the reader left it (filter changes, resize).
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
  const kappas = src.kappa_steps[String(s.serve)];
  const inFacet = u => u.source === s.source && u.serve_no === s.serve && u.subset === s.subset;
  const genders = s.view === "split" ? ["M", "W"] : [s.gender];
  const panels = genders.map(g => ({
    gender: g,
    units: data.units.filter(u => inFacet(u) && (g === "all" || u.gender === g)),
    readout: data.readouts.find(r => r.source === s.source && r.serve_no === s.serve && r.subset === s.subset && r.gender === g)
  }));
  const steps = kappas.map((k, i) => ({
    label: i === 0 ? "Raw" : i === kappas.length - 1 ? `Shrunk (κ = ${Math.round(k)})` : `κ = ${Math.round(k)}`,
    caption: i === 0 ? data.meta.captions.first : i === kappas.length - 1 ? data.meta.captions.last
      : `κ = ${Math.round(k)}: each win rate is blended with the server's average as if ${Math.round(k)} more serves had been won at that rate.`
  }));

  const head = append(container, "p", "chart-subnote");
  head.textContent = `${src.description} (${src.period}) · ${s.serve === 1 ? "1st" : "2nd"} serves · ${s.subset === "all" ? "all points" : "break points"}` +
    (s.view === "split" ? " · men and women" : ` · ${GENDER_NAME[s.gender]}`) + (isStatic ? "." : ". Change these with the buttons of the figure above.");
  const legend = append(container, "div", "figure-legend");
  legend.innerHTML = legendHTML(theme);
  const plot = append(container, "div", "chart-plot");
  const note = append(container, "p", "data-note");
  note.textContent = noteText(data, src, s, panels, kappas);

  // One domain for every step and both panels: the raw spread defines it, so shrinking is visible as motion.
  const vals = panels.flatMap(p => p.units.flatMap(u => u.steps[0]));
  const dom = vals.length ? [Math.max(0, Math.floor((d3.min(vals) - 0.02) * 20) / 20), Math.min(1, Math.ceil((d3.max(vals) + 0.02) * 20) / 20)] : [0, 1];
  const nMax = d3.max(panels.flatMap(p => p.units), u => u.n) || 1;

  return createSlider(plot, {
    d3, id: ANIM_ID, label: "Shrinkage strength κ", steps, static: isStatic, initial,
    build: (el, { small }) => {
      const row = append(el, "div", "anim-panels");
      row.style.display = "grid";
      // Print multiples are narrow: men above women inside each step instead of side by side.
      row.style.gridTemplateColumns = small ? "minmax(0, 1fr)" : `repeat(${panels.length}, minmax(0, 1fr))`;
      row.style.gap = "12px";
      const draws = panels.map(p => buildPanel({ d3, theme, tooltip, el: append(row, "div"), small, panel: p, dom, nMax, label: s.view === "split" ? GENDER_NAME[p.gender] : null }));
      return pos => draws.forEach(f => f(pos));
    }
  });
}

function buildPanel({ d3, theme, tooltip, el, small, panel, dom, nMax, label }) {
  const W = small ? 260 : Math.max(280, el.clientWidth || 360);
  const H = small ? 240 : Math.min(W, 380);
  const m = small ? { l: 30, r: 8, t: 40, b: 24 } : { l: 48, r: 12, t: 40, b: 44 };
  const units = panel.units;
  const canvas = useCanvas(units.length);
  const { svg, ctx, clear } = stageLayers(d3, el, W, H, { canvas, label: "Win rate with T serves against Wide serves per server and court" });
  const x = d3.scaleLinear().domain(dom).range([m.l, W - m.r]);
  const y = d3.scaleLinear().domain(dom).range([H - m.b, m.t]);
  const server = theme.role.server;
  const r = d3.scaleSqrt().domain([0, nMax]).range([0, small ? 4 : 7]);
  const op = d3.scaleSqrt().domain([0, nMax]).range([0.1, 0.75]);

  const ticks = x.ticks(small ? 4 : 5);
  svg.append("g").selectAll("line").data(ticks).join("line").attr("class", "grid-line").attr("x1", v => x(v)).attr("x2", v => x(v)).attr("y1", m.t).attr("y2", H - m.b);
  svg.append("g").selectAll("line").data(ticks).join("line").attr("class", "grid-line").attr("x1", m.l).attr("x2", W - m.r).attr("y1", v => y(v)).attr("y2", v => y(v));
  svg.append("line").attr("class", "ref-tick").attr("x1", x(dom[0])).attr("y1", y(dom[0])).attr("x2", x(dom[1])).attr("y2", y(dom[1]));
  svg.selectAll("text.tx").data(ticks).join("text").attr("class", "tick").attr("text-anchor", "middle").attr("x", v => x(v)).attr("y", H - m.b + 14).text(v => pct(v));
  svg.selectAll("text.ty").data(ticks).join("text").attr("class", "tick").attr("text-anchor", "end").attr("x", m.l - 5).attr("y", v => y(v)).attr("dy", "0.32em").text(v => pct(v));
  if (!small) {
    svg.append("text").attr("class", "ref-label").attr("x", x(dom[1]) - 4).attr("y", y(dom[1]) + 14).attr("text-anchor", "end").text("equal = minimax");
    svg.append("text").attr("class", "axis-title").attr("text-anchor", "middle").attr("x", (m.l + W - m.r) / 2).attr("y", H - 8).text("Points won with T serves");
    svg.append("text").attr("class", "axis-title").attr("text-anchor", "middle").attr("transform", `translate(11,${(m.t + H - m.b) / 2}) rotate(-90)`).text("…with Wide serves");
  }
  svg.append("text").attr("class", "panel-title").attr("x", 0).attr("y", 12).text(`${label ? `${label} · ` : ""}${num(units.length)} units`);
  const readout = svg.append("text").attr("class", "anim-readout").attr("x", small ? 0 : W - m.r).attr("y", small ? 30 : 30).attr("text-anchor", small ? "start" : "end");

  // Hollow (not significant) first, so the few significant units sit on top.
  const sorted = [...units].sort((a, b) => a.sig - b.sig || b.n - a.n);
  const g = svg.append("g");
  const dots = canvas ? null : g.selectAll("circle").data(sorted, u => u.id).join("circle")
    .attr("r", u => Math.max(1.5, r(u.n)))
    .attr("fill", u => u.sig ? server : theme.color.surface).attr("fill-opacity", u => u.sig ? Math.min(0.9, op(u.n) + 0.2) : 0.6)
    .attr("stroke", server).attr("stroke-opacity", u => Math.min(1, op(u.n) + 0.2)).attr("stroke-width", 0.8);
  let current = { a: 0, b: 0, t: 0 };
  const at = u => [lerp(u.steps[current.a][0], u.steps[current.b][0], current.t), lerp(u.steps[current.a][1], u.steps[current.b][1], current.t)];
  if (dots && !small) tooltip.attach(dots, u => {
    const [tw, ww] = at(u);
    return [`${u.label}, ${u.side === "both" ? "both courts" : `${u.side} court`}`, [
      ["T: won / serves", `${num(u.won_T)} / ${num(u.n_T)} (raw ${pct(u.steps[0][0], 0)})`],
      ["Wide: won / serves", `${num(u.won_Wide)} / ${num(u.n_Wide)} (raw ${pct(u.steps[0][1], 0)})`],
      ["Now drawn at", `T ${pct(tw, 1)}, Wide ${pct(ww, 1)}`],
      ["Prior (server's average)", pct(u.prior, 1)],
      ["p (1.1 test)", u.p < 0.001 ? "< 0.001" : u.p.toFixed(3)], ["Serves", num(u.n)]]];
  });

  return pos => {
    current = between(pos, units[0]?.steps.length ?? 1);
    if (dots) dots.attr("cx", u => x(at(u)[0])).attr("cy", u => y(at(u)[1]));
    else {
      clear();
      sorted.forEach(u => {
        const [tw, ww] = at(u);
        ctx.beginPath();
        ctx.arc(x(tw), y(ww), Math.max(1.5, r(u.n)), 0, 2 * Math.PI);
        ctx.globalAlpha = u.sig ? Math.min(0.9, op(u.n) + 0.2) : 0.6;
        ctx.fillStyle = u.sig ? server : theme.color.surface;
        ctx.fill();
        ctx.strokeStyle = server;
        ctx.stroke();
      });
      ctx.globalAlpha = 1;
    }
    const d = panel.readout?.mean_dist_pp;
    if (d) readout.text(`${small ? "distance" : "mean distance to diagonal"}: ${lerp(d[current.a], d[current.b], current.t).toFixed(1)} pp`);
  };
}

function legendHTML(theme) {
  const c = theme.role.server;
  const dot = (fill, r = 4) => `<svg viewBox="0 0 18 12"><circle cx="9" cy="6" r="${r}" fill="${fill}" stroke="${c}"/></svg>`;
  return [
    `<span>${dot(c)}T and Wide win rates differ (p &lt; 0.05 in 1.1's test; fixed across steps)</span>`,
    `<span>${dot(theme.color.surface)}no detectable difference</span>`,
    `<span>${dot(theme.color.surface, 2)}${dot(theme.color.surface, 5)}size and opacity = number of serves</span>`
  ].join("");
}

function noteText(data, src, s, panels, kappas) {
  const n = panels.reduce((k, p) => k + p.units.length, 0);
  const sample = s.source === "he" ? "H" : "M";
  const charted = s.source === "mcp" ? " In charted matches only (volunteer-charted, skewed toward popular players and big matches)." : "";
  return `Sample ${sample}: ${src.description}, ${num(src.matches)} matches, ${src.period}; ${num(n)} server × court units. ` +
    `Each step blends a unit's win rate with the server's overall win rate on that serve: (won + κ·prior)/(serves + κ), ` +
    `κ = ${kappas.map(k => Math.round(k)).join(", ")}; the last step is 1.1's shrunk value. ` +
    `Filled dots keep their p < 0.05 from 1.1's test at every step. Readout: mean perpendicular distance of the units to the diagonal.${charted}`;
}

function append(parent, tag, className) {
  const e = document.createElement(tag);
  if (className) e.className = className;
  parent.append(e);
  return e;
}
