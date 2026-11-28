// Shot 1 · 0:00–0:05 · Court draws itself on black; one serve, one bounce; title line.
// New (video-only): court lines to ITF dimensions from Shared_Vis/court.js (COURT), drawn with stroke-dashoffset.

import { COURT } from "../../Shared_Vis/court.js";
import { svgLayer, svg, label, fadeIn, drawStroke, tween } from "../js/kit.js";

export function build(tl, stage, ctx) {
  const { S, shot, onscreen } = ctx;
  const T = shot.start;
  const ink = S.colors.onDark, muted = S.colors.onDarkMuted;
  const layer = svgLayer(stage);

  // Top view, court length across the screen. 44 px per metre keeps the doubles court (23.77 × 10.97 m)
  // inside the safe box with room for the title below.
  const k = 44, cx = 960, cy = 455;
  const X = m => cx + m * k, Y = m => cy + m * k;
  const { halfLength: L, serviceLine: SL, singlesHalfWidth: W, doublesHalfWidth: D } = COURT;
  const line = (x1, y1, x2, y2, w = 2) => svg(layer, "line", { x1: X(x1), y1: Y(y1), x2: X(x2), y2: Y(y2), stroke: ink, "stroke-width": w, "stroke-linecap": "square" });

  // Drawing order follows how a court is laid out: the frame, the singles lines, the service boxes, the net.
  const groups = [
    [line(-L, -D, L, -D), line(L, D, -L, D), line(-L, D, -L, -D), line(L, -D, L, D)],
    [line(-L, -W, L, -W), line(L, W, -L, W)],
    [line(-SL, -W, -SL, W), line(SL, W, SL, -W), line(-SL, 0, SL, 0)],
    [line(0, -D - 0.9, 0, D + 0.9, 3)]
  ];
  // Centre marks on the baselines.
  groups[2].push(line(-L, 0, -L + 0.3, 0), line(L, 0, L - 0.3, 0));

  let t = T + 0.25;
  groups.forEach((g, i) => {
    g.forEach((el, j) => drawStroke(tl, el, t + j * 0.06, 0.9 - i * 0.1, "power2.inOut"));
    t += 0.38;
  });

  // One serve from the deuce side to the T, then the bounce (the script's single sound cue).
  const from = [-L - 0.4, 0.6], bounce = [SL - 0.35, -0.25];
  const path = svg(layer, "line", { x1: X(from[0]), y1: Y(from[1]), x2: X(bounce[0]), y2: Y(bounce[1]),
    stroke: muted, "stroke-width": 1, "stroke-dasharray": "2 6" });
  const ball = svg(layer, "circle", { cx: X(bounce[0]), cy: Y(bounce[1]), r: 6, fill: ink, opacity: 0 });
  const ringEl = svg(layer, "circle", { cx: X(bounce[0]), cy: Y(bounce[1]), r: 6, fill: "none", stroke: ink, "stroke-width": 1.5, opacity: 0 });
  const tb = T + 2.05;
  tween(tl, path, { opacity: 0, attr: { x2: X(from[0]), y2: Y(from[1]) } }, { opacity: 1, attr: { x2: X(bounce[0]), y2: Y(bounce[1]) } }, tb, 0.45, "power1.in");
  tween(tl, ball, { opacity: 0, attr: { r: 2 } }, { opacity: 1, attr: { r: 6 } }, tb + 0.45, 0.12, "power2.out");
  tween(tl, ringEl, { opacity: 0.9, attr: { r: 6 } }, { opacity: 0, attr: { r: 46 } }, tb + 0.45, 0.9, "power2.out");
  tween(tl, path, { opacity: 1 }, { opacity: 0 }, tb + 0.9, 0.6, "power1.inOut");

  // Title: the script's ON SCREEN line.
  const title = label(stage, { x: 960, y: Y(D) + 74, align: "center", size: S.type.shotTitle - 8, cls: "caps light",
    color: ink, text: onscreen[0] ?? "Roland Garros · Men's Final · 2025" });
  fadeIn(tl, title, T + 2.9, { dur: 0.6, rise: 12 });

  return {};
}
