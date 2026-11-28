// Figure 2.1, animation layer (animation.md 2.1): from straight to wide shots.
// A continuous slider over 2° angle bins (ticks at the figure's quintile edges). Left: the receiving half court seen
// from behind the hitter, the opponent's next contact points for the current bin (canvas cloud, cross-fading between
// bins), their median position as a large dot, and a bar showing the median distance from the centre line.
// Right: hitter's points won, opponent errors and the hitter's own errors (out / net) by angle, with CI bands and a
// cursor at the current angle. Data: angle_states.json (src/anim_states_more.py), consistent with 2.1's bins.
// Colours: neutral only (dark slate, greys); the hitter is not "the server" here, so the role hues are not used.

import { createSlider, between } from "../Shared_Vis/anim/sliderController.js";
import { stageLayers } from "../Shared_Vis/anim/layers.js";
import { lerp } from "../Shared_Vis/anim/interp.js";
import { animShell, swatch } from "../Shared_Vis/anim/ui.js";
import { COURT, drawCourt } from "../Shared_Vis/court.js";
import { pct, num } from "../Shared_Vis/format.js";

const DATA = "Data/processed/ch1/angle_states.json";
const ANIM_ID = "2.1-angle";
const GENDERS = [["all", "All"], ["M", "Men"], ["W", "Women"]];
const DEPTH = [0, 20], SIDE = [-6, 10];   // metres shown: net → 8 m behind the baseline; centre line ± a doubles alley

export const meta = {
  id: "Chap2.1-anim",
  title: "From straight to wide",
  takeaway: "Wider shots pull the opponent further from the centre, yet the hitter wins about the same share of points.",
  data: [DATA]
};

export async function render(container, ctx) {
  const { d3, theme, tooltip, loadJSON } = ctx;
  const data = await loadJSON(DATA);
  animShell(container, ctx, {
    id: ANIM_ID, defaults: { gender: "all" },
    controls: [["Gender", "gender", GENDERS]],
    legend: () => legendHTML(theme),
    note: s => noteText(data, s),
    mount: ({ plot, state, isStatic }) => {
      const cells = data.cells.filter(c => c.gender === state.gender).sort((a, b) => a.bin - b.bin);
      const clouds = cells.map(c => data.points.find(p => p.gender === state.gender && p.bin === c.bin)?.pts ?? []);
      const n = cells.length;
      const label = c => c.bin === n - 1 ? `${c.lo_deg}°+` : `${c.lo_deg}–${c.hi_deg}°`;
      const caps = captions(cells);
      const all = cells.map((c, i) => ({ label: label(c), caption: i === 0 ? caps.first : i === n - 1 ? caps.last : "" }));
      // Ticks at the bins holding 2.1's quintile edges (plus both ends).
      const ticks = [...new Set([0, ...data.meta.quintile_edges_deg.slice(1, -1).map(e => Math.min(n - 1, Math.floor(e / 2))), n - 1])];
      const pick = isStatic ? [0, Math.floor((n - 1) / 2), n - 1] : null;
      return createSlider(plot, {
        d3, id: ANIM_ID, label: "Shot angle", steps: pick ? pick.map(i => all[i]) : all, static: isStatic, initial: state.pos,
        mode: "continuous", tickIndices: ticks, printColumns: 3,
        build: (el, { small }) => {
          const drawAt = buildChart({ d3, theme, tooltip, el, small, cells, clouds, edges: data.meta.quintile_edges_deg });
          return pos => drawAt(pick ? pick[Math.round(pos)] : pos);
        }
      });
    }
  });
}

/** Same rules as src/anim_states_more.py, applied to the selected gender. */
function captions(cells) {
  const first = cells[0], last = cells[cells.length - 1];
  const outMore = last.own_error_ci[0] > first.own_error_ci[1];
  const won = Math.abs(last.won_rate - first.won_rate) < 0.03 ? "the same share of points"
    : `${pct(last.won_rate, 0)} of points (vs ${pct(first.won_rate, 0)})`;
  return {
    first: `A straight shot: the opponent receives about ${first.median_from_centre_m.toFixed(1)} m from the centre.`,
    last: `The widest shots pull the opponent ${last.median_from_centre_m.toFixed(1)} m wide, yet the hitter wins ${won}` +
      (outMore ? "; more of these shots also land out." : ".")
  };
}

function buildChart({ d3, theme, tooltip, el, small, cells, clouds, edges }) {
  const W = small ? 560 : Math.max(theme.size.minWidth, el.clientWidth || 820);
  const H = small ? 260 : 400;
  const pad = { t: small ? 18 : 26, b: small ? 26 : 44 };
  const courtH = H - pad.t - pad.b;
  const courtW = courtH * (SIDE[1] - SIDE[0]) / (DEPTH[1] - DEPTH[0]);
  const { svg, ctx, clear } = stageLayers(d3, el, W, H, { canvas: true, label: "Opponent's next contact and point outcomes by shot angle" });
  const accent = theme.role.accent, grey = theme.role.neutral;

  // ---- court (vertical: net at the bottom, the opponent's baseline above)
  const sy = d3.scaleLinear(SIDE, [0, courtW]);           // lateral → screen x
  const sx = d3.scaleLinear(DEPTH, [pad.t + courtH, pad.t]); // depth from the net → screen y
  const cg = svg.append("g");
  cg.append("rect").attr("x", 0).attr("y", pad.t).attr("width", courtW).attr("height", courtH).attr("fill", "none").attr("stroke", theme.color.rule);
  drawCourt(cg, sx, sy, { half: true, orientation: "vertical" }).attr("stroke", theme.color.ink3).attr("fill", "none");
  cg.append("text").attr("class", "panel-title").attr("x", 0).attr("y", pad.t - 8).text(small ? "Opponent's next contact" : "Where the opponent hits the next shot");
  if (!small) {
    cg.append("text").attr("class", "tick").attr("x", courtW / 2).attr("y", pad.t + courtH + 14).attr("text-anchor", "middle").text("net (hitter on this side)");
    cg.append("text").attr("class", "tick").attr("x", sy(-COURT.doublesHalfWidth) + 3).attr("y", sx(COURT.halfLength) - 4).text("baseline");
    cg.append("text").attr("class", "tick").attr("x", courtW / 2).attr("y", pad.t + courtH + 30).attr("text-anchor", "middle").text("ball went to the right →");
  }
  const median = cg.append("circle").attr("r", small ? 5 : 8).attr("fill", accent).attr("stroke", theme.color.surface).attr("stroke-width", 1.5);
  const barY = sx(DEPTH[1] - 1.2);
  const bar = cg.append("line").attr("stroke", accent).attr("stroke-width", 2.5).attr("y1", barY).attr("y2", barY).attr("x1", sy(0));
  cg.append("line").attr("stroke", accent).attr("x1", sy(0)).attr("x2", sy(0)).attr("y1", barY - 5).attr("y2", barY + 5);
  const barEnd = cg.append("line").attr("stroke", accent).attr("y1", barY - 5).attr("y2", barY + 5);
  const barText = cg.append("text").attr("class", "anim-readout").attr("y", barY - 8);

  // ---- rates by angle
  const x0 = courtW + (small ? 46 : 70), x1 = W - (small ? 70 : 120);
  const mid = c => c.bin === cells.length - 1 ? c.lo_deg + 1 : (c.lo_deg + c.hi_deg) / 2;
  const x = d3.scaleLinear([0, mid(cells[cells.length - 1])], [x0, x1]);
  const series = [
    { key: "won", short: "Points won", colour: accent, dash: null },
    { key: "opp_error", short: "Opp. error", colour: grey, dash: "5 3" },
    { key: "own_error", short: "Out / net", colour: grey, dash: "1.5 2.5" }
  ];
  const yMax = d3.max(cells.flatMap(c => series.map(s => c[`${s.key}_ci`][1])));
  const y = d3.scaleLinear([0, Math.min(1, yMax + 0.05)], [pad.t + courtH, pad.t]).nice();
  y.ticks(small ? 4 : 5).forEach(v => {
    svg.append("line").attr("class", "grid-line").attr("x1", x0).attr("x2", x1).attr("y1", y(v)).attr("y2", y(v));
    svg.append("text").attr("class", "tick").attr("text-anchor", "end").attr("x", x0 - 5).attr("y", y(v)).attr("dy", "0.32em").text(pct(v, 0));
  });
  svg.append("text").attr("class", "tick").attr("text-anchor", "middle").attr("x", x1).attr("y", pad.t + courtH + 14).text(`${cells[cells.length - 1].lo_deg}°+`);
  edges.slice(0, -1).forEach(e => {
    if (e > x.domain()[1]) return;
    svg.append("text").attr("class", "tick").attr("text-anchor", "middle").attr("x", x(e)).attr("y", pad.t + courtH + 14).text(`${e}°`);
  });
  if (!small) {
    svg.append("text").attr("class", "axis-title").attr("text-anchor", "middle").attr("x", (x0 + x1) / 2).attr("y", H - 8).text("Shot angle (°), ticks at 2.1's quintile edges");
    svg.append("text").attr("class", "axis-title").attr("transform", `translate(${x0 - 40},${pad.t + courtH / 2}) rotate(-90)`).attr("text-anchor", "middle").text("Share of shots (%)");
  }
  const lines = series.map(s => {
    const band = d3.area().x(c => x(mid(c))).y0(c => y(c[`${s.key}_ci`][0])).y1(c => y(c[`${s.key}_ci`][1]));
    svg.append("path").attr("d", band(cells)).attr("fill", s.colour).attr("fill-opacity", 0.15);
    svg.append("path").attr("d", d3.line().x(c => x(mid(c))).y(c => y(c[`${s.key}_rate`]))(cells))
      .attr("fill", "none").attr("stroke", s.colour).attr("stroke-width", 2).attr("stroke-dasharray", s.dash);
    const lastC = cells[cells.length - 1];
    if (!small) svg.append("text").attr("class", "tick").attr("x", x1 + 6).attr("y", y(lastC[`${s.key}_rate`])).attr("dy", "0.32em").text(s.short);
    const dot = svg.append("circle").attr("r", small ? 3.5 : 5).attr("fill", s.colour).attr("stroke", theme.color.surface);
    return { ...s, dot };
  });
  const cursor = svg.append("line").attr("stroke", theme.color.ink).attr("stroke-width", 1).attr("y1", pad.t).attr("y2", pad.t + courtH);
  const readout = svg.append("text").attr("class", "anim-readout").attr("x", x0).attr("y", pad.t - 8);
  if (!small) tooltip.attach(median, () => ["Median next contact", [["From the centre", `${current().from.toFixed(2)} m`]]]);

  let cur = { a: 0, b: 0, t: 0 };
  const v = f => lerp(f(cells[cur.a]), f(cells[cur.b]), cur.t);
  const current = () => ({ from: v(c => c.median_from_centre_m) });
  const dotAt = (pts, alpha) => {
    if (alpha <= 0) return;
    ctx.globalAlpha = alpha;
    pts.forEach(([depth, side]) => { ctx.beginPath(); ctx.arc(sy(side), sx(Math.min(DEPTH[1], depth)), small ? 1.4 : 2, 0, 2 * Math.PI); ctx.fill(); });
  };

  return pos => {
    cur = between(pos, cells.length);
    clear();
    ctx.fillStyle = accent;
    const op = small ? 0.35 : 0.28;
    dotAt(clouds[cur.a], op * (1 - cur.t) * (cells[cur.a].masked ? 0.4 : 1));
    if (cur.b !== cur.a) dotAt(clouds[cur.b], op * cur.t * (cells[cur.b].masked ? 0.4 : 1));
    ctx.globalAlpha = 1;
    median.attr("cx", sy(v(c => c.median_side_m))).attr("cy", sx(v(c => c.median_depth_m)));
    const from = v(c => c.median_from_centre_m);
    bar.attr("x2", sy(from)); barEnd.attr("x1", sy(from)).attr("x2", sy(from));
    barText.attr("x", sy(from) + 6).text(`${from.toFixed(1)} m`);
    const ang = v(mid);
    cursor.attr("x1", x(ang)).attr("x2", x(ang));
    lines.forEach(s => s.dot.attr("cx", x(ang)).attr("cy", y(v(c => c[`${s.key}_rate`]))));
    const c = cells[Math.round(pos)];
    readout.text(`won ${pct(v(c => c.won_rate), 1)} · opp. error ${pct(v(c => c.opp_error_rate), 1)} · out/net ${pct(v(c => c.own_error_rate), 1)}` +
      (small ? "" : ` · n = ${num(c.n)}`));
  };
}

function legendHTML(theme) {
  const a = theme.role.accent, g = theme.role.neutral;
  return [`<span><svg viewBox="0 0 18 12"><circle cx="5" cy="6" r="1.6" fill="${a}" opacity="0.5"/><circle cx="12" cy="4" r="1.6" fill="${a}" opacity="0.5"/><circle cx="10" cy="9" r="1.6" fill="${a}" opacity="0.5"/></svg>opponent's next contact (≤ 300 per bin)</span>`,
    `<span>${swatch.dot(a, theme.color.surface, 5)}median contact point</span>`,
    `<span>${swatch.line(a, 2)}points won by the hitter</span>`, `<span>${swatch.line(g, 2, "5 3")}opponent's next shot is an error</span>`,
    `<span>${swatch.line(g, 2, "1.5 2.5")}hitter's shot out / in the net</span>`, `<span>${swatch.rect(a).replace("<rect", "<rect fill-opacity=\"0.15\"")}95% CI</span>`].join("");
}

function noteText(data, s) {
  const m = data.meta;
  const n = d3sum(data.cells.filter(c => c.gender === s.gender).map(c => c.n));
  return `Sample H: ${m.description}, ${num(m.matches)} matches, ${m.period}; ${num(n)} shots (${s.gender === "all" ? "men and women" : s.gender === "M" ? "men" : "women"}). ` +
    `Shots: ${m.shot_rule}. Angle: ${m.angle}. Bins: ${m.bins}. Distance: ${m.distance}. Points: ${m.points}. CI: ${m.ci_method}.`;
}

const d3sum = xs => xs.reduce((a, b) => a + b, 0);
