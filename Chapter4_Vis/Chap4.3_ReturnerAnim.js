// Figure 4.3, animation layer (animation.md 4.3): the returner steps back, naive → same player → same score.
// The same three-step control as 4.1, so Chapter 4 reads "correcting" one way. Three parts:
//   (1) serve outcomes (aces, unreturned, server's points won) as differences with ghosts; at "Same score" the
//       server's points-won row fades out: that comparison is biased by construction (he_bp_returner.json meta).
//   (2) two zoomed strips drawn to scale (10 cm ticks): where the returner meets the first serve (grey = other points,
//       icon = break points) and where the return lands, measured from the server's baseline.
//   (3) returner metrics as differences.
// Optional (4): a score-state slider (0-0 … advantage returner) when he_returner_score_states.json has ≥ 30 paired
// units in every state; otherwise hidden and the reason is logged to the console.
// The static figure above keeps its ESTIMATE / COMPARE buttons. Colours: orange-red = break point, grey = other points.

import { createSlider, between } from "../Shared_Vis/anim/sliderController.js";
import { stageLayers } from "../Shared_Vis/anim/layers.js";
import { lerp, fadeBetween } from "../Shared_Vis/anim/interp.js";
import { diffRows } from "../Shared_Vis/anim/diffRows.js";
import { animShell, append, cm, swatch } from "../Shared_Vis/anim/ui.js";
import { num } from "../Shared_Vis/format.js";

const DATA = "Data/processed/ch4/he_bp_returner.json";
const SCORE = "Data/processed/ch4/he_returner_score_states.json";
const ANIM_ID = "4.3-returner";
const STEPS = [["bp", "naive", "Naive"], ["bp", "paired", "Same player, same match"], ["score", "paired", "Same score"]];
const GENDERS = [["all", "All"], ["M", "Men"], ["W", "Women"]];
const SERVER_ROWS = ["ace", "unret", "won"];
const RETURNER_ROWS = ["contact_depth", "return_depth", "return_in"];

export const meta = {
  id: "Chap4.3-anim",
  title: "On break points the returner steps back, whichever way you compare",
  takeaway: "Whichever way you compare, the returner steps back and the return lands shorter.",
  data: [DATA, SCORE]
};

export async function render(container, ctx) {
  const { d3, theme, tooltip, loadJSON } = ctx;
  const [data, score] = await Promise.all([loadJSON(DATA), loadJSON(SCORE).catch(() => null)]);
  const label = Object.fromEntries([...data.metrics.server, ...data.metrics.returner].map(m => [m.key, m]));
  const find = (g, [comp, mode], key) => data.results.find(r => r.gender === g && r.comparison === comp && r.mode === mode && r.metric === key);
  const cell = r => r && { diff: r.diff, ci: r.ci, n: r.n_units ?? r.n_b, masked: (r.n_units ?? r.n_b) < 30, a: r.value_a, b: r.value_b };

  animShell(container, ctx, {
    id: ANIM_ID, defaults: { gender: "all" },
    controls: [["Gender", "gender", GENDERS]],
    legend: () => legendHTML(theme),
    note: s => noteText(data, score, s),
    mount: ({ plot, state, isStatic }) => {
      const vals = STEPS.map(st => Object.fromEntries([...SERVER_ROWS, ...RETURNER_ROWS].map(k => [k, cell(find(state.gender, st, k))])));
      // "Same score, paired" points won is biased by construction: keep its value out of the plot, say why.
      vals[2].won = vals[2].won && { ...vals[1].won, note: "biased by construction, not shown" };
      const steps = STEPS.map((st, i) => ({ label: st[2], caption: caption(i, vals) }));
      const handle = createSlider(plot, {
        d3, id: ANIM_ID, label: "Comparison", steps, static: isStatic, initial: state.pos,
        build: (el, { small }) => buildChart({ d3, theme, tooltip, el, small, vals, label })
      });
      if (!isStatic) mountScoreMode({ d3, theme, plot, score });
      return handle;
    }
  });
}

function buildChart({ d3, theme, tooltip, el, small, vals, label }) {
  const W = small ? 330 : Math.max(theme.size.minWidth, el.clientWidth || 720);
  const rowsOf = keys => keys.map(k => ({ key: k, label: label[k].label, unit: label[k].unit, bold: k === "won" || k === "contact_depth" }));
  const sRowH = small ? 16 : 26, gap = small ? 10 : 26;
  const h1 = (small ? 14 : 22) + 3 * sRowH + (small ? 4 : 34);
  const stripH = small ? 54 : 92;
  const h3 = (small ? 14 : 22) + 3 * sRowH + (small ? 4 : 34);
  const H = h1 + gap + stripH + gap + h3;
  const { svg } = stageLayers(d3, el, W, H, { label: "Serve outcomes, return position and return depth on break points" });
  const bp = theme.role.pressure;
  const serverRows = diffRows({ d3, theme, tooltip, svg, x0: 0, y0: 0, width: W, rows: rowsOf(SERVER_ROWS), values: vals, small, rowH: sRowH,
    colour: bp, title: small ? null : "(1) Serve outcomes: break point − comparison",
    rowOpacity: (k, pos) => k === "won" ? 1 - 0.75 * fadeBetween(pos, 1, 2) : 1 });
  const strips = drawStrips({ d3, theme, tooltip, svg, y0: h1 + gap, W, H: stripH, vals, small });
  const returnerRows = diffRows({ d3, theme, tooltip, svg, x0: 0, y0: h1 + gap + stripH + gap, width: W, rows: rowsOf(RETURNER_ROWS), values: vals, small,
    rowH: sRowH, colour: bp, title: small ? null : "(3) The returner: break point − comparison",
    axisTitle: "Break point − comparison (percentage points; distances in cm on their own rows; CI 95%)" });
  return pos => { serverRows.draw(pos); strips(pos); returnerRows.draw(pos); };
}

/** (2) Two strips drawn to scale: return contact (m behind the returner's baseline) and return landing (m from the server's baseline). */
function drawStrips({ d3, theme, tooltip, svg, y0, W, H, vals, small }) {
  const g = svg.append("g").attr("transform", `translate(0,${y0})`);
  const bp = theme.role.pressure, grey = theme.role.neutral;
  if (!small) g.append("text").attr("class", "panel-title").attr("x", 0).attr("y", 12).text("(2) To scale: where the returner meets the serve, and where the return lands");
  const half = (W - 20) / 2;
  const parts = [
    { key: "contact_depth", x0: 0, title: "Return contact, behind the returner's baseline", word: d => d >= 0 ? "further back" : "further forward" },
    { key: "return_depth", x0: half + 20, title: "Return landing, from the server's baseline", word: d => d >= 0 ? "shorter" : "deeper" }
  ];
  const top = small ? 6 : 24;
  const draws = parts.map(p => {
    const gp = g.append("g").attr("transform", `translate(${p.x0},${top})`);
    // 2 m window around the comparison position of the first step: wide enough for every step, at a true scale.
    const base = vals[0][p.key]?.a ?? 1;
    const x = d3.scaleLinear().domain([base - 1, base + 1]).range([8, half - 8]);
    const yLine = small ? 26 : 44;
    gp.append("text").attr("class", small ? "tick" : "axis-title").attr("x", 8).attr("y", small ? 6 : 10).text(small ? p.key === "contact_depth" ? "Contact" : "Landing" : p.title);
    gp.append("line").attr("stroke", theme.color.ink3).attr("x1", x.range()[0]).attr("x2", x.range()[1]).attr("y1", yLine).attr("y2", yLine);
    const ticks = d3.range(Math.ceil((base - 1) * 10), Math.floor((base + 1) * 10) + 1).map(v => v / 10);
    gp.selectAll("line.t").data(ticks).join("line").attr("class", "t").attr("stroke", theme.color.ink3)
      .attr("x1", v => x(v)).attr("x2", v => x(v)).attr("y1", yLine).attr("y2", v => yLine + (Math.abs(v * 2 - Math.round(v * 2)) < 1e-6 ? 7 : 3));
    if (!small) gp.selectAll("text.t").data(ticks.filter(v => Math.abs(v * 2 - Math.round(v * 2)) < 1e-6)).join("text").attr("class", "tick t")
      .attr("x", v => x(v)).attr("y", yLine + 18).attr("text-anchor", "middle").text(v => `${v.toFixed(1)} m`);
    const regular = gp.append("line").attr("stroke", grey).attr("stroke-width", 3).attr("y1", yLine - 16).attr("y2", yLine);
    const icon = gp.append("g");
    if (p.key === "contact_depth") {   // a small returner figure
      icon.append("circle").attr("cy", -24).attr("r", 4).attr("fill", bp);
      icon.append("path").attr("d", "M0,-20 L0,-8 M-6,-16 L6,-16 M0,-8 L-5,0 M0,-8 L5,0").attr("stroke", bp).attr("stroke-width", 2).attr("fill", "none");
    } else icon.append("circle").attr("cy", -5).attr("r", 5).attr("fill", bp);
    const arrow = gp.append("line").attr("stroke", theme.color.ink).attr("stroke-width", 1.3).attr("marker-end", "url(#anim-arrow)");
    const lab = gp.append("text").attr("class", "point-label").attr("text-anchor", "middle").attr("y", yLine - 34);
    return pos => {
      const { a, b, t } = between(pos, vals.length);
      const A = vals[a][p.key], B = vals[b][p.key];
      if (!A || !B) return;
      const va = lerp(A.a, B.a, t), vb = lerp(A.b, B.b, t);
      regular.attr("x1", x(va)).attr("x2", x(va));
      icon.attr("transform", `translate(${x(vb)},${yLine})`);
      const d = vb - va;
      // The arrow runs from the other-points position to the break-point one, at true scale.
      arrow.attr("x1", x(va)).attr("x2", x(vb) - Math.sign(d) * 3).attr("y1", yLine - 8).attr("y2", yLine - 8).attr("opacity", Math.abs(x(vb) - x(va)) > 6 ? 1 : 0);
      lab.attr("x", (x(va) + x(vb)) / 2).text(small ? cm(d) : `${cm(d)} ${p.word(d)}`);
    };
  });
  // Arrow head, defined once per SVG.
  svg.append("defs").append("marker").attr("id", "anim-arrow").attr("viewBox", "0 0 8 8").attr("refX", 6).attr("refY", 4)
    .attr("markerWidth", 7).attr("markerHeight", 7).attr("orient", "auto").append("path").attr("d", "M0,0 L8,4 L0,8 Z").attr("fill", theme.color.ink);
  return pos => draws.forEach(f => f(pos));
}

/** (4) Optional score-state slider: contact depth, each score vs the returner's other returns in the match. */
function mountScoreMode({ d3, theme, plot, score }) {
  if (!score) { console.info("[4.3 animation] score-state mode hidden: he_returner_score_states.json not found."); return; }
  if (!score.meta.enabled) { console.info(`[4.3 animation] score-state mode hidden: ${score.meta.reason}.`); return; }
  const wrap = append(plot, "div", "anim-score-mode");
  append(wrap, "h4", "panel-heading").textContent = "(4) Score by score: how far back the returner stands (all players)";
  const states = score.states;
  createSlider(wrap, {
    d3, id: "4.3-score", label: "Score", steps: states.map(s => ({ label: s.state, caption: `${s.state}: ${cm(s.diff_m)} vs the returner's other returns in the match (95% CI ${cm(s.ci[0])} to ${cm(s.ci[1])}; ${num(s.n_units)} returner-matches).` })),
    build: el => {
      const W = Math.max(theme.size.minWidth, el.clientWidth || 720), H = 120;
      const { svg } = stageLayers(d3, el, W, H, { label: "Return contact depth by score" });
      const ext = d3.max(states.flatMap(s => s.ci.map(Math.abs))) * 100 + 5;
      const x = d3.scaleLinear().domain([-ext, ext]).range([40, W - 40]);
      const yL = 70;
      svg.append("line").attr("stroke", theme.color.ink3).attr("x1", x(-ext)).attr("x2", x(ext)).attr("y1", yL).attr("y2", yL);
      d3.range(Math.ceil(-ext / 10) * 10, ext, 10).forEach(v => {
        svg.append("line").attr("stroke", theme.color.ink3).attr("x1", x(v)).attr("x2", x(v)).attr("y1", yL).attr("y2", yL + (v % 50 === 0 ? 7 : 3));
        if (v % 20 === 0) svg.append("text").attr("class", "tick").attr("x", x(v)).attr("y", yL + 20).attr("text-anchor", "middle").text(`${v > 0 ? "+" : ""}${v} cm`);
      });
      svg.append("line").attr("stroke", theme.role.neutral).attr("stroke-width", 3).attr("x1", x(0)).attr("x2", x(0)).attr("y1", yL - 16).attr("y2", yL);
      svg.append("text").attr("class", "ref-label").attr("x", x(0)).attr("y", yL - 20).attr("text-anchor", "middle").text("other returns");
      svg.append("text").attr("class", "axis-title").attr("x", W / 2).attr("y", H - 6).attr("text-anchor", "middle").text("Return contact, cm further back (+) or forward (−) than the returner's other returns");
      const ci = svg.append("line").attr("stroke", theme.role.pressure).attr("stroke-width", 2).attr("y1", yL - 6).attr("y2", yL - 6);
      const dot = svg.append("circle").attr("r", 6).attr("cy", yL - 6).attr("fill", theme.role.pressure);
      const lab = svg.append("text").attr("class", "anim-readout").attr("y", yL - 18).attr("text-anchor", "middle");
      return pos => {
        const { a, b, t } = between(pos, states.length);
        const d = lerp(states[a].diff_m, states[b].diff_m, t) * 100;
        dot.attr("cx", x(d));
        ci.attr("x1", x(lerp(states[a].ci[0], states[b].ci[0], t) * 100)).attr("x2", x(lerp(states[a].ci[1], states[b].ci[1], t) * 100));
        lab.attr("x", x(d)).text(`${d >= 0 ? "+" : "−"}${Math.abs(d).toFixed(0)} cm`);
      };
    }
  });
}

/** Captions follow the signs in the data. */
function caption(i, vals) {
  const v = k => vals[i][k]?.diff;
  if (i === 0) {
    const drop = v("ace") < 0 && v("unret") < 0;
    return drop ? "On break points, aces and unreturned serves drop." : "On break points, aces and unreturned serves do not drop.";
  }
  if (i === 1) {
    const smaller = Math.abs(v("unret")) < Math.abs(vals[0].unret?.diff ?? 0);
    return `Against the same opponent in the same match, the drop is ${smaller ? "smaller but real" : "as large"}, and the returner stands about ` +
      `${Math.abs(v("contact_depth") * 100).toFixed(0)} cm further ${v("contact_depth") >= 0 ? "back" : "forward"}.`;
  }
  const back = vals.every(s => (s.contact_depth?.diff ?? 0) > 0), shorter = vals.every(s => (s.return_depth?.diff ?? 0) > 0);
  return back && shorter ? "Whichever way you compare, the returner steps back and the return lands shorter."
    : "Compared at the same score, the returner's position and return depth change less consistently.";
}

function legendHTML(theme) {
  const c = theme.role.pressure;
  return [`<span>${swatch.dot(c)}95% CI excludes 0</span>`, `<span>${swatch.dot(theme.color.surface, c)}CI includes 0</span>`,
    `<span><svg viewBox="0 0 18 12"><circle cx="5" cy="6" r="4" fill="${c}" fill-opacity="0.2"/><line x1="9" x2="17" y1="6" y2="6" stroke="${c}" stroke-dasharray="3 2"/></svg>previous comparison</span>`,
    `<span>${swatch.line(theme.role.neutral, 3)}other points (to scale)</span>`, `<span>${swatch.dot(c)}break points (to scale)</span>`].join("");
}

function noteText(data, score, s) {
  const m = data.meta;
  return `Sample H: ${m.description}, ${num(m.matches)} matches, ${m.period}. ${s.gender === "all" ? "Men and women" : s.gender === "M" ? "Men" : "Women"}. ` +
    `Naive = ${m.modes.naive}; same player = ${m.modes.paired} (server × match, a fixed opponent; returner × match); same score = 30-40 / AD-out ` +
    `vs 30-30 / deuce, paired. The server's points won at the same score is not shown: ${m.score_paired_caveat.split(":")[0]}. ` +
    `Contact = ${m.definitions.contact_depth}; landing = ${m.definitions.return_depth}. CI: ${m.ci_method}.` +
    (score?.meta?.enabled ? ` (4): ${score.meta.unit}; ${score.meta.ci_method}.` : "");
}
