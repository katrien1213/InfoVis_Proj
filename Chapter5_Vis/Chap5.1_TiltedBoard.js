// Figure 5.1 — The tilted chessboard. A perspective 8×8 board (plain geometry) tilts as a 4-step slider adds the
// study's findings: Choices (no edge, board level) → + The serve → + Skill → + Break points.
// Two tilt axes: front–back = server ↔ returner (3.1, then 4.3 pulls it back); left–right = stronger ↔ weaker (3.3).
// Angles come precomputed from conclusion_ledger.json (pp × deg_per_pp, src/ch5_ledger.py); the slider can rest
// between steps (angles interpolate linearly) but captions show only on whole steps. Static (#print) / compact: last step.

import { num } from "../Shared_Vis/format.js";
import { board } from "../Shared_Vis/palette.js";
import { renumber } from "../Shared_Vis/figures.js";
// The ledger stores pre-restructure figure numbers; renumber() maps them (old "4.2" = Appendix A8, not the new 4.2).

const DATA = "Data/processed/ch5/conclusion_ledger.json";

export const meta = {
  id: "5.1",
  title: "The tilted chessboard",
  takeaway: "Tactical choices leave the board level; the serve and skill tilt it, and break points tilt it back a little.",
  data: [DATA]
};

const CONFIG = {
  captions: {
    choices: "Every tactical choice: no edge.",
    serve: "The rules tilt it: the serve.",
    skill: "Skill tilts it further: the better player.",
    break_points: "Break points tilt it back a little: the returner adjusts."
  },
  transitionMs: 500,
  camera: { elevationDeg: 34, distance: 21 },   // camera in front of the server's edge, looking down at the board
  board: { half: 4, thickness: 0.45 },          // 8 squares of 1 unit; slab thickness for depth
  colours: board,   // court tones from palette.js
  gaugeRange: { pp: 5, r: 0.5 },                // a gauge needle reaches ±60° at these values
  thumb: 16
};

const states = new WeakMap();
const reduce = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;

export async function render(container, ctx) {
  const { d3, theme, tooltip, loadJSON, options = {} } = ctx;
  const data = await loadJSON(DATA);
  states.get(container)?.stop?.();
  container.replaceChildren();

  const steps = data.board.steps;
  const last = steps.length - 1;
  const rows = new Map(data.rows.map(r => [r.id, r]));
  const isStatic = Boolean(options.static || options.compact);
  const state = { v: isStatic ? last : (states.get(container)?.v ?? 0), anim: null };
  states.set(container, { get v() { return state.v; }, stop: () => state.anim?.interrupt?.() });

  if (!options.compact) {
    append(container, "p", "chart-takeaway", data.summary);
    container.append(legend(theme));
  }

  const width = Math.max(320, container.clientWidth || 720);
  const height = options.compact ? Math.round(width * 0.6) : Math.round(Math.min(560, Math.max(340, width * 0.66)));
  const svg = d3.select(container).append("svg").attr("viewBox", `0 0 ${width} ${height}`).attr("role", "img")
    .attr("aria-label", "A chessboard that tilts toward the server and the stronger player as findings are added")
    .style("width", "100%").style("height", "auto").style("display", "block");
  const scene = makeScene(svg, width, height, theme, options.compact);
  const gauges = options.compact ? null : makeGauges(svg, d3, width, theme, tooltip, rows, steps[0].rows);
  const caption = options.compact ? null : append(container, "p", "board-caption");
  if (caption) Object.assign(caption.style, { textAlign: "center", fontSize: "1.15em", minHeight: "1.5em", margin: "4px 0 8px", fontStyle: "italic" });

  const slider = isStatic ? null : makeSlider(container, steps, state, go, drag);
  const readout = options.compact ? null : append(container, "div", "board-readout");
  if (!options.compact) {
    append(container, "p", "board-note",
      `Schematic: 1 pp = ${data.board.deg_per_pp}° of tilt; angles show the direction and rough size of each effect, not a measurement.`)
      .style.cssText = "color: var(--ink-3); font-size: var(--fs-s); margin: 6px 0 0;";
    append(container, "p", "data-note", noteText(data));
  }

  draw(state.v);

  // Smoothly move to a whole step (tick click, arrow keys); dragging calls draw directly.
  function go(target) {
    target = Math.max(0, Math.min(last, target));
    state.anim?.interrupt();
    const from = state.v;
    if (reduce() || from === target) return draw(target);
    state.anim = d3.select(container).transition().duration(CONFIG.transitionMs).ease(d3.easeCubicInOut)
      .tween("tilt", () => t => draw(from + (target - from) * t));
  }
  function drag(v) { state.anim?.interrupt(); draw(v); }

  function draw(v) {
    state.v = v;
    const a = anglesAt(steps, v);
    scene.update(a.serve, a.skill);
    gauges?.update(Math.max(0, 1 - v));                    // the "no edge" gauges belong to the first step
    slider?.update(v);
    const whole = Math.abs(v - Math.round(v)) < 1e-3 ? Math.round(v) : null;
    if (caption) caption.textContent = whole === null ? "" : CONFIG.captions[steps[whole].key];
    if (readout) readout.innerHTML = readoutHTML(steps, rows, whole, a, data.board.deg_per_pp, isStatic);
    attachReadoutTips(readout, rows, tooltip);
  }
}

/* ---------- Geometry ---------- */

function anglesAt(steps, v) {
  const i = Math.min(steps.length - 2, Math.floor(v)), t = v - i;
  const lerp = k => steps[i][k] + (steps[i + 1][k] - steps[i][k]) * t;
  return { serve: lerp("serve_deg"), skill: lerp("skill_deg") };
}

/**
 * Board-local point (x across, y up, z depth; z = −half is the server's edge nearest the camera) → world → screen.
 * serveDeg > 0 lowers the server's edge (rotation about x); skillDeg > 0 lowers the stronger player's side (+x).
 */
function projector(width, height, compact) {
  const { elevationDeg, distance } = CONFIG.camera;
  const el = elevationDeg * Math.PI / 180;
  const f = [0, -Math.sin(el), Math.cos(el)], u = [0, Math.cos(el), Math.sin(el)];
  const cam = [0, distance * Math.sin(el), -distance * Math.cos(el)];
  // The level board's half-width (4 units at ~distance) spans about a third of the width each side of centre.
  const focal = width * (compact ? 1.7 : 1.45);
  const cy = height * (compact ? 0.5 : 0.53);
  return (p, serveDeg, skillDeg) => {
    const th = serveDeg * Math.PI / 180, ph = skillDeg * Math.PI / 180;
    // Rx(θ): y' = y cosθ + z sinθ (z < 0 goes down), z' = −y sinθ + z cosθ; then Rz(φ): lowers +x.
    let [x, y, z] = p;
    [y, z] = [y * Math.cos(th) + z * Math.sin(th), -y * Math.sin(th) + z * Math.cos(th)];
    [x, y] = [x * Math.cos(ph) + y * Math.sin(ph), -x * Math.sin(ph) + y * Math.cos(ph)];
    const d = [x - cam[0], y - cam[1], z - cam[2]];
    const zc = d[1] * f[1] + d[2] * f[2];
    const yc = d[1] * u[1] + d[2] * u[2];
    return [width / 2 + focal * x / zc, cy - focal * yc / zc, zc];
  };
}

function makeScene(svg, width, height, theme, compact) {
  const P = projector(width, height, compact);
  const { half: H, thickness: T } = CONFIG.board;
  const C = CONFIG.colours;
  const g = svg.append("g");
  const level = svg.append("g").attr("fill", "none").attr("stroke", theme.color.ink3).attr("stroke-dasharray", "4 4");
  const sides = g.append("g");
  const cells = g.append("g");
  const ball = g.append("g");
  const ballShadow = ball.append("ellipse").attr("fill", "rgba(0,0,0,0.18)");
  const ballDot = ball.append("circle").attr("fill", C.ball);
  const labels = g.append("g").attr("font-size", compact ? 10 : 13).attr("fill", theme.color.ink2).attr("text-anchor", "middle");
  const sq = [];
  for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) sq.push({ i, j, dark: (i + j) % 2 === 1 });
  const path = pts => `M${pts.map(p => `${p[0].toFixed(1)},${p[1].toFixed(1)}`).join("L")}Z`;
  const edgeLabels = compact ? [] : [
    { text: "Server", p: [0, 0, -H - 1.1] }, { text: "Returner", p: [0, 0, H + 0.7] },
    { text: "Stronger player", p: [H + 1.0, 0, 0], anchor: "start" }, { text: "Weaker player", p: [-H - 1.0, 0, 0], anchor: "end" }
  ];
  const levelPts = [[-H, 0, -H], [H, 0, -H], [H, 0, H], [-H, 0, H]].map(p => P(p, 0, 0));
  level.append("path").attr("d", path(levelPts));

  function update(serveDeg, skillDeg) {
    const at = (x, y, z) => P([x, y, z], serveDeg, skillDeg);
    const top = [[-H, 0, -H], [H, 0, -H], [H, 0, H], [-H, 0, H]].map(p => at(...p));
    const bot = [[-H, -T, -H], [H, -T, -H], [H, -T, H], [-H, -T, H]].map(p => at(...p));
    // Slab faces: front, left and right; the top squares are drawn after them and hide whatever is behind.
    const faces = [[top[0], top[1], bot[1], bot[0]], [top[3], top[0], bot[0], bot[3]], [top[1], top[2], bot[2], bot[1]]];
    sides.selectAll("path").data(faces).join("path").attr("d", path).attr("fill", C.edge).attr("stroke", C.edge);
    cells.selectAll("path").data(sq).join("path")
      .attr("d", d => path([[d.i - H, d.j - H], [d.i + 1 - H, d.j - H], [d.i + 1 - H, d.j + 1 - H], [d.i - H, d.j + 1 - H]].map(([x, z]) => at(x, 0, z))))
      .attr("fill", d => d.dark ? C.dark : C.light).attr("stroke", C.dark).attr("stroke-width", 0.5);
    // The ball rolls downhill: toward the server (−z) and the stronger side (+x), saturating near the edge.
    const bx = (H - 0.8) * Math.tanh(skillDeg / 8), bz = -(H - 0.8) * Math.tanh(serveDeg / 10);
    const R = 0.3;   // ball radius in squares
    const c = at(bx, R, bz), base = at(bx, 0, bz), r = Math.max(4, Math.abs(at(bx + R, R, bz)[0] - c[0]));
    ballShadow.attr("cx", base[0]).attr("cy", base[1]).attr("rx", r * 1.1).attr("ry", r * 0.4);
    ballDot.attr("cx", c[0]).attr("cy", c[1]).attr("r", r);
    labels.selectAll("text").data(edgeLabels).join("text").attr("text-anchor", d => d.anchor ?? "middle")
      .attr("x", d => at(...d.p)[0]).attr("y", d => at(...d.p)[1] + 4).text(d => d.text);
  }
  return { update };
}

/* ---------- Step 1: "no edge" gauges above the board ---------- */

function makeGauges(svg, d3, width, theme, tooltip, rows, ids) {
  const g = svg.append("g");
  const R = Math.min(34, width / 18);
  const gap = Math.min(width / 3.2, 230);
  const xs = ids.map((_, i) => width / 2 + (i - (ids.length - 1) / 2) * gap);
  ids.forEach((id, i) => {
    const r = rows.get(id), e = r.estimates.same_match;
    const range = CONFIG.gaugeRange[r.unit] ?? 5;
    const k = g.append("g").attr("transform", `translate(${xs[i]},${R + 22})`).style("cursor", "default");
    const arc = d3.arc().innerRadius(R - 3).outerRadius(R).startAngle(-Math.PI / 3).endAngle(Math.PI / 3);
    k.append("path").attr("d", arc()).attr("fill", theme.color.rule);
    k.append("line").attr("y1", -R - 4).attr("y2", -R + 4).attr("stroke", theme.color.ink2);          // the 0 mark
    // The CI as a band on the dial, then the needle at the estimate.
    if (e.ci_low !== null) {
      const ang = v => Math.max(-1, Math.min(1, v / range)) * Math.PI / 3;
      k.append("path").attr("d", d3.arc().innerRadius(R - 9).outerRadius(R - 4).startAngle(ang(e.ci_low)).endAngle(ang(e.ci_high))())
        .attr("fill", theme.color.ink3).attr("opacity", 0.5);
    }
    const a = Math.max(-1, Math.min(1, e.value / range)) * 60;
    k.append("line").attr("y2", -R + 6).attr("stroke", theme.color.ink).attr("stroke-width", 2).attr("transform", `rotate(${a})`);
    k.append("circle").attr("r", 3).attr("fill", theme.color.ink);
    k.append("text").attr("y", 16).attr("text-anchor", "middle").attr("font-size", 12).attr("font-weight", 600)
      .text(fmt(e.value, r.unit));
    k.append("text").attr("y", 30).attr("text-anchor", "middle").attr("font-size", 11).attr("fill", theme.color.ink2)
      .text(`${renumber(r.source_fig)} · ${shortLabel(r)}`);
    k.append("rect").attr("x", -gap / 2 + 8).attr("y", -R - 8).attr("width", gap - 16).attr("height", R + 44).attr("fill", "transparent")
      .on("mouseenter", ev => tooltip.show(ev, r.label, tipRows(r))).on("mousemove", tooltip.move).on("mouseleave", tooltip.hide);
  });
  return { update: o => g.attr("opacity", o).attr("display", o < 0.02 ? "none" : null) };
}

/* ---------- Slider ---------- */

function makeSlider(container, steps, state, go, drag) {
  const last = steps.length - 1;
  const box = append(container, "div", "board-slider");
  box.style.cssText = `position: relative; margin: 4px 0 6px; padding-bottom: 30px;`;
  const input = append(box, "input");
  Object.assign(input, { type: "range", min: 0, max: last, step: 0.01, value: state.v });
  input.style.cssText = `width: 100%; margin: 0; accent-color: var(--ink);`;
  input.setAttribute("aria-label", "Add findings to the board");
  input.addEventListener("input", () => drag(Number(input.value)));
  input.addEventListener("keydown", ev => {
    // Arrow keys move whole steps (the native step of 0.01 would be too fine).
    const dir = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[ev.key];
    if (!dir) return;
    ev.preventDefault();
    const v = state.v;
    go(dir > 0 ? Math.min(last, Math.floor(v + 1e-6) + 1) : Math.max(0, Math.ceil(v - 1e-6) - 1));
  });
  const ticks = steps.map((s, i) => {
    const b = append(box, "button", "filter-button", s.tick);
    b.type = "button";
    // Native thumbs are inset by half their width at both ends; place labels to match.
    b.style.cssText = `position: absolute; top: 26px; transform: translateX(-50%); white-space: nowrap;
      left: calc(${CONFIG.thumb / 2}px + (100% - ${CONFIG.thumb}px) * ${i / last});`;
    if (i === 0) b.style.transform = "translateX(-12%)";
    if (i === last) b.style.transform = "translateX(-88%)";
    b.addEventListener("click", () => go(i));
    return b;
  });
  return {
    update(v) {
      input.value = v;
      input.setAttribute("aria-valuetext", Math.abs(v - Math.round(v)) < 1e-3 ? steps[Math.round(v)].tick : `between ${steps[Math.floor(v)].tick} and ${steps[Math.ceil(v)].tick}`);
      ticks.forEach((b, i) => b.setAttribute("aria-pressed", String(Math.abs(v - i) < 1e-3)));
    }
  };
}

/* ---------- Text ---------- */

function readoutHTML(steps, rows, whole, a, degPerPp, isStatic) {
  const angle = `Tilt: serve axis ${a.serve.toFixed(1)}°, skill axis ${a.skill.toFixed(1)}°`;
  // Static (print): list every step's evidence; interactive: the current whole step, or just the angles in between.
  const show = isStatic ? steps.map((_, i) => i) : whole === null ? [] : [whole];
  const items = show.flatMap(i => steps[i].rows.map(id => ({ step: steps[i], r: rows.get(id) })));
  const lines = items.map(({ step, r }) => {
    const e = r.estimates.same_match;
    return `<li data-row="${r.id}" tabindex="0"><b>${esc(step.tick)}</b> · ${esc(r.label)}: <b>${fmt(e.value, r.unit)}</b>` +
      `${e.ci_low === null ? " (no CI in the source)" : ` [${fmt(e.ci_low, r.unit)}, ${fmt(e.ci_high, r.unit)}]`}` +
      ` <span style="color:var(--ink-3)">— Figure ${esc(renumber(r.source_fig))}, sample ${r.sample}, n = ${num(r.n)} ${esc(r.n_label)}</span></li>`;
  }).join("");
  return `<p style="margin:0 0 4px;color:var(--ink-2)">${angle} (${degPerPp}° per pp)${whole === null && !isStatic ? " · between steps" : ""}</p>` +
    (lines ? `<ul style="margin:0;padding-left:18px;font-size:var(--fs-s)">${lines}</ul>` : "");
}

function attachReadoutTips(readout, rows, tooltip) {
  readout?.querySelectorAll("li[data-row]").forEach(li => {
    const r = rows.get(li.dataset.row);
    li.addEventListener("mouseenter", ev => tooltip.show(ev, r.label, tipRows(r)));
    li.addEventListener("focus", ev => tooltip.show(ev, r.label, tipRows(r)));
    li.addEventListener("mousemove", tooltip.move);
    li.addEventListener("mouseleave", tooltip.hide);
    li.addEventListener("blur", tooltip.hide);
  });
}

function tipRows(r) {
  const e = r.estimates.same_match;
  const rowsOut = [["Estimate", fmt(e.value, r.unit)], ["95% CI", e.ci_low === null ? "not in source" : `${fmt(e.ci_low, r.unit)} to ${fmt(e.ci_high, r.unit)}`],
    ["n", `${num(r.n)} ${r.n_label}`], ["Sample", r.sample === "H" ? "H (Hawk-Eye)" : "M (charted matches)"], ["Source", `Figure ${renumber(r.source_fig)}`]];
  if (r.id === "pressure_4_2d") rowsOut.splice(1, 0, ["Naive (pooled)", fmt(r.estimates.naive.value, "pp")]);
  return rowsOut;
}

const fmt = (v, unit) => v === null || v === undefined ? "—"
  : unit === "r" ? `r = ${v.toFixed(2).replace("-0.00", "0.00").replace("-", "−")}`
  : `${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(v).toFixed(1)} pp`;

const shortLabel = r => ({ choice_2_1d: "serve direction", choice_1_1b: "wide angles", choice_2_2c: "variety" }[r.id] ?? r.label);

function noteText(data) {
  const s = data.meta.samples;
  return `Samples: M = ${s.M} (in charted matches) for 1.1, 2.3, 3.1 and 3.3; H = ${s.H} for 2.1 and 4.3. ` +
    `Values are read from each chapter's data (conclusion_ledger.json), not re-estimated; break points use the same-match ` +
    `comparison (4.3), skill compares top-10 players with players outside the top 100, who face different opponents. ` +
    `Gauges: needle = estimate, grey band = 95% CI; the dial spans ±${CONFIG.gaugeRange.pp} pp (±${CONFIG.gaugeRange.r} for r).`;
}

function legend(theme) {
  const el = document.createElement("div");
  el.className = "figure-legend";
  el.innerHTML =
    `<span><svg viewBox="0 0 18 12"><rect width="9" height="12" fill="${CONFIG.colours.light}"/><rect x="9" width="9" height="12" fill="${CONFIG.colours.dark}"/></svg>the court as a board</span>` +
    `<span><svg viewBox="0 0 12 12"><circle cx="6" cy="6" r="4.5" fill="${CONFIG.colours.ball}"/></svg>rolls toward the side the odds favour</span>` +
    `<span><svg viewBox="0 0 18 12"><line x1="0" y1="6" x2="18" y2="6" stroke="${theme.color.ink3}" stroke-dasharray="4 3"/></svg>level board (no edge)</span>`;
  return el;
}

function append(parent, tag, className, text) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text !== undefined) el.textContent = text;
  parent.append(el);
  return el;
}

const esc = v => String(v).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
