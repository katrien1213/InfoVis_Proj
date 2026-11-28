// Shot 6 · 0:45–0:55 · The question. Schematic top view of a first serve to the deuce court: the server (blue)
// can aim T or Wide; the returner (orange) leans one way, then the other. New (video-only); court to ITF
// dimensions (Shared_Vis/court.js). No data, no numbers: labelled "schematic".

import { COURT } from "../../Shared_Vis/court.js";
import { header, headerIn, svgLayer, svg, label, fadeIn, tween, drawStroke, rail, marker, markerIn, figTag } from "../js/kit.js";

export function build(tl, stage, ctx) {
  const { S, shot } = ctx;
  const T = shot.start;
  const blue = S.role.server, orange = S.role.returner, ink = S.colors.ink, faint = S.colors.ink3;

  const hdr = header(stage, S, { kicker: "The question", title: "Server picks, returner guesses",
    sub: "Schematic · one first serve to the deuce court, seen from above" });
  headerIn(tl, S, hdr, T + 0.3);

  // Court in the chart column; the annotation rail takes the right.
  const wrap = document.createElement("div");
  const k = 50, W0 = 2 * COURT.halfLength * k + 140, H0 = 2 * COURT.doublesHalfWidth * k + 120;
  const left = Math.round((S.safe.content.x0 + S.layout.chartRight - W0) / 2), top = S.safe.chart.y0 + 40;
  Object.assign(wrap.style, { position: "absolute", left: `${left}px`, top: `${top}px`, width: `${W0}px`, height: `${H0}px` });
  stage.append(wrap);
  const layer = svg(wrap, "svg", { width: W0, height: H0, viewBox: `0 0 ${W0} ${H0}`, style: "position:absolute;left:0;top:0;overflow:visible" });
  const cx = W0 / 2, cy = H0 / 2;
  const X = m => cx + m * k, Y = m => cy + m * k;
  const { halfLength: L, serviceLine: SL, singlesHalfWidth: W, doublesHalfWidth: D } = COURT;

  // Target zones in the receiver's deuce box (x 0..SL, y −W..0): T half and Wide half.
  const zoneT = svg(layer, "rect", { x: X(0), y: Y(-W / 2), width: SL * k, height: (W / 2) * k, fill: blue, opacity: 0 });
  const zoneW = svg(layer, "rect", { x: X(0), y: Y(-W), width: SL * k, height: (W / 2) * k, fill: blue, opacity: 0 });

  const lines = [[-L, -D, L, -D], [L, D, -L, D], [-L, D, -L, -D], [L, -D, L, D], [-L, -W, L, -W], [L, W, -L, W],
    [-SL, -W, -SL, W], [SL, W, SL, -W], [-SL, 0, SL, 0], [0, -D - 0.6, 0, D + 0.6]]
    .map(([a, b, c, d], i) => svg(layer, "line", { x1: X(a), y1: Y(b), x2: X(c), y2: Y(d), stroke: i === 9 ? ink : faint, "stroke-width": i === 9 ? 2 : 1.4 }));
  lines.forEach((l, i) => drawStroke(tl, l, T + 0.4 + i * 0.04, 0.7));

  // Players: server behind the baseline right of the centre mark; returner behind the far baseline, deuce side.
  const srv = [-L - 0.5, 0.8], ret = [L + 0.7, -2.6];
  const server = svg(layer, "circle", { cx: X(srv[0]), cy: Y(srv[1]), r: 11, fill: blue, opacity: 0 });
  const returner = svg(layer, "g", { opacity: 0, transform: `translate(${X(ret[0])},${Y(ret[1])})` });
  svg(returner, "circle", { r: 11, fill: orange });
  tween(tl, server, { opacity: 0 }, { opacity: 1 }, T + 1.1, 0.3);
  tween(tl, returner, { opacity: 0 }, { opacity: 1 }, T + 1.2, 0.3);

  // The two options: arrows to T and Wide, drawn from the server.
  const tgtT = [SL - 0.5, -0.45], tgtW = [SL - 0.6, -W + 0.45];
  const arrow = (to, id) => {
    const g = svg(layer, "g", {});
    const p = svg(g, "path", { d: `M${X(srv[0]) + 14},${Y(srv[1])} L${X(to[0])},${Y(to[1])}`, stroke: blue, "stroke-width": 2.5, fill: "none", "stroke-dasharray": "0" });
    svg(g, "circle", { cx: X(to[0]), cy: Y(to[1]), r: 6, fill: "none", stroke: blue, "stroke-width": 2 });
    return { g, p, id };
  };
  const aT = arrow(tgtT, "T"), aW = arrow(tgtW, "W");
  drawStroke(tl, aT.p, T + 1.6, 0.6, "power2.out");
  drawStroke(tl, aW.p, T + 2.1, 0.6, "power2.out");
  tween(tl, [zoneT, zoneW], { opacity: 0 }, { opacity: 0.1 }, T + 1.6, 0.6);
  const lab = (x, y, text, color, align = "left") => label(stage, { x: left + x, y: top + y, size: S.type.label, cls: "semi", color, text, align });
  const lT = lab(X(tgtT[0]) + 14, Y(tgtT[1]) - 4, "T", blue);
  const lW = lab(X(tgtW[0]) + 14, Y(tgtW[1]) - 30, "Wide", blue);
  fadeIn(tl, lT, T + 2.0, { dur: 0.3 });
  fadeIn(tl, lW, T + 2.5, { dur: 0.3 });

  // The guessing: zones alternate as the returner leans toward one, then the other.
  const leanTo = (dy, at) => {
    tween(tl, returner, { attr: { transform: `translate(${X(ret[0])},${Y(ret[1])})` } },
      { attr: { transform: `translate(${X(ret[0])},${Y(ret[1] + dy)})` } }, at, 0.5, "power2.inOut");
    tween(tl, returner, { attr: { transform: `translate(${X(ret[0])},${Y(ret[1] + dy)})` } },
      { attr: { transform: `translate(${X(ret[0])},${Y(ret[1])})` } }, at + 0.9, 0.45, "power2.inOut");
  };
  leanTo(1.4, T + 3.2);           // toward the T
  tween(tl, zoneT, { opacity: 0.1 }, { opacity: 0.22 }, T + 3.2, 0.4);
  tween(tl, zoneT, { opacity: 0.22 }, { opacity: 0.1 }, T + 4.1, 0.4);
  leanTo(-1.4, T + 4.8);          // toward the sideline
  tween(tl, zoneW, { opacity: 0.1 }, { opacity: 0.22 }, T + 4.8, 0.4);
  tween(tl, zoneW, { opacity: 0.22 }, { opacity: 0.1 }, T + 5.7, 0.4);

  // Role labels beside the players (16 px caps role tags + a plain description).
  const tagS = lab(X(srv[0]) - 10, Y(srv[1]) + 22, "SERVER", blue);
  const tagR = lab(X(ret[0]) + 10, Y(ret[1]) - 52, "RETURNER", orange, "right");
  [tagS, tagR].forEach(t => { t.classList.add("caps"); t.style.fontSize = `${S.type.roleTag + 2}px`; });
  fadeIn(tl, tagS, T + 1.2, { dur: 0.3 });
  fadeIn(tl, tagR, T + 1.3, { dur: 0.3 });

  const m1 = marker(layer, S, { x: X(srv[0]) + 30, y: Y(srv[1]) - 26, n: 1, color: blue });
  const m2 = marker(layer, S, { x: X(ret[0]) - 44, y: Y(ret[1]) + 40, n: 2, color: orange });
  const m3 = marker(layer, S, { x: X(SL / 2), y: Y(-W) - 26, n: 3 });
  const tag = figTag(stage, S, { x: left + 70, y: top + H0 - 26, text: "Schematic · not data · court to scale (ITF)" });
  fadeIn(tl, tag, T + 1.0, { dur: 0.4 });

  const R = rail(stage, S, { x: S.rail.x, y: S.safe.chart.y0 + 60, w: S.rail.w });
  const notes = [
    R.add({ n: 1, color: blue, head: "The server's choice", body: "Aim down the middle (<b>T</b>) or out to the sideline (<b>Wide</b>)." }),
    R.add({ n: 2, color: orange, head: "The returner's guess", body: "Leans one way before the serve arrives. Guess right, and the serve comes back." }),
    R.add({ n: 3, head: "A guessing game", body: "If either side becomes predictable, the other can cash in." })
  ];
  [[m1, notes[0], T + 2.6], [m2, notes[1], T + 3.4], [m3, notes[2], T + 5.2]].forEach(([m, n, t]) => {
    markerIn(tl, m, t); fadeIn(tl, n, t + 0.1, { dur: 0.4, rise: 8 });
  });

  ctx.shared.question = { wrap, notes, hdr, tag, rest: [lT, lW, tagS, tagR] };
  return {};
}
