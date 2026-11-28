// Shot 7 · 0:55–1:03 · Title card. TYPE A from Shot 6: the schematic court fades as the chessboard rises out of
// it (rotationX 62° → 0, like a board lifted off the court). Reuses Chapter5_Vis/Chap5.1_TiltedBoard.js at its first
// step (flat), with the gauges, caption and controls hidden (frame class .board-flat): the board the film returns to
// in Shot 29.

import { mountChart } from "../js/charts.js";
import { label, fadeIn, tween } from "../js/kit.js";

export async function build(tl, stage, ctx) {
  const { S, shot, onscreen } = ctx;
  const T = shot.start;
  const Q = ctx.shared.question;

  // The court and its notes give way.
  tween(tl, [...Q.notes, Q.tag, ...Q.rest, ...Q.hdr.filter(Boolean)], { autoAlpha: 1 }, { autoAlpha: 0 }, T, 0.4, "power1.in");
  tween(tl, Q.wrap, { autoAlpha: 1, y: 0 }, { autoAlpha: 0, y: 30 }, T + 0.2, 0.7, "power2.in");

  const board = await mountChart(stage, { file: shot.source.file ?? "./Chapter5_Vis/Chap5.1_TiltedBoard.js",
    frameClass: "board-flat", x: 0, y: 0, renderWidth: 1000, displayWidth: 1080 });
  board.frame.style.left = `${960 - 540}px`;
  board.frame.style.top = `${S.safe.chart.y0 + 150}px`;
  // The 3D rise turns the inner (scaled) element about its bottom edge; the frame keeps a top-left origin for its
  // later flight to a thumbnail (Shot 8).
  window.gsap.set(board.inner, { transformOrigin: "50% 100%", transformPerspective: 1400 });
  tween(tl, board.frame, { autoAlpha: 0 }, { autoAlpha: 1 }, T + 0.35, 0.6, "power1.out");
  tween(tl, board.inner, { rotationX: 62, y: 40 }, { rotationX: 0, y: 0 }, T + 0.35, 1.6, "power3.out");

  // The script's ON SCREEN line, split at the dash: title, then the question.
  const [main, question] = (onscreen[0] ?? "The Court Is a Chessboard — Is there a winning formula in tennis?").split(/\s+—\s+/);
  const t1 = label(stage, { x: 960, y: S.safe.chart.y0 - 40, align: "center", size: S.type.chapterTitle, cls: "semi", text: main });
  const t2 = label(stage, { x: 960, y: S.safe.chart.y0 + 50, align: "center", size: S.type.chapterSubtitle, cls: "light italic", text: question });
  fadeIn(tl, t1, T + 1.3, { dur: 0.6, rise: 14 });
  fadeIn(tl, t2, T + 2.0, { dur: 0.6, rise: 10 });

  return { thumb: board.frame };
}
