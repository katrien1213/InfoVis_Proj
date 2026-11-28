// Shot 11 · 1:32–1:37 · ~3,000 serves (2001) vs 120,609 first serves (this study), as areas. New (video-only).
// Sources: CourtIsAChessBoard_Conclusion §1 (Walker & Wooders: about 3,000 serves from 10 matches; H: 120,609
// first serves with a direction, faults included). The ratio is computed, the big square is tiled at the small
// square's size so the "forty times" can be counted.

import { num } from "../../Shared_Vis/format.js";
import { header, headerIn, svg, label, fadeIn, tween, counter, figTag, rail } from "../js/kit.js";
import { titleX } from "../js/transitions.js";
import { CHAPTER1 } from "../js/scene.js";

const WW = { serves: 3000, matches: 10 };   // conclusions §1 background ("约 3,000 个发球", "10 场")
const OURS = 120609;                        // conclusions §0 table, sample H ("120,609 个有方向的一发(含失误)")

export function build(tl, stage, ctx) {
  const { S, shot } = ctx;
  const T = shot.start;
  const ratio = OURS / WW.serves;

  const hdr = header(stage, S, { kicker: CHAPTER1, title: `${Math.round(ratio)} times the evidence`,
    sub: "Serves analysed: the 2001 study vs this study, drawn as areas", x: titleX(S, ctx.thumbs) });
  headerIn(tl, S, hdr, T + 0.2);

  const wrap = document.createElement("div");
  const x0 = S.safe.content.x0, y0 = S.safe.chart.y0, W = S.safe.content.x1 - x0, H = 740;
  Object.assign(wrap.style, { position: "absolute", left: `${x0}px`, top: `${y0}px`, width: `${W}px`, height: `${H}px` });
  stage.append(wrap);
  window.gsap.set(wrap, { autoAlpha: 0 });
  tl.fromTo(wrap, { autoAlpha: 0, x: 100 }, { autoAlpha: 1, x: 0, duration: S.motion.typeB.duration, ease: S.motion.typeB.ease, immediateRender: false }, T + 0.1);
  const g = svg(wrap, "svg", { width: W, height: H, viewBox: `0 0 ${W} ${H}`, style: "position:absolute;left:0;top:0;overflow:visible" });

  // Areas: small side a, big side a·√ratio; both sit on one baseline.
  const a = 80, A = a * Math.sqrt(ratio), base = 560, sx = 180, bx = 560;
  const small = svg(g, "rect", { x: sx, y: base - a, width: a, height: a, fill: S.colors.ink2 });
  const big = svg(g, "rect", { x: bx, y: base - a, width: a, height: a, fill: S.role.server, "fill-opacity": 0.14, stroke: S.role.server, "stroke-width": 2 });
  tween(tl, small, { opacity: 0 }, { opacity: 1 }, T + 0.4, 0.3);
  tl.fromTo(big, { attr: { y: base - a, width: a, height: a } }, { attr: { y: base - A, width: A, height: A }, duration: 1.6, ease: "power2.inOut", immediateRender: false }, T + 0.8);

  // Tiles of 3,000 inside the big square.
  const n = Math.floor(A / a);
  const grid = svg(g, "g", { opacity: 0, stroke: S.role.server, "stroke-opacity": 0.45, "stroke-width": 1 });
  for (let i = 1; i <= n; i++) {
    svg(grid, "line", { x1: bx + i * a, x2: bx + i * a, y1: base - A, y2: base });
    svg(grid, "line", { x1: bx, x2: bx + A, y1: base - i * a, y2: base - i * a });
  }
  tween(tl, grid, { opacity: 0 }, { opacity: 1 }, T + 2.4, 0.5);

  // Labels and counters.
  const lab = (x, y, text, o = {}) => label(wrap, { x, y, size: o.size ?? S.type.label, cls: o.cls ?? "", color: o.color, text, align: o.align ?? "left" });
  const n1 = lab(sx, base + 18, num(WW.serves), { size: 56, cls: "num" });
  const d1 = label(wrap, { x: sx, y: base + 84, size: 18, color: S.colors.ink2, html: `serves<br>Walker & Wooders (2001)<br>${WW.matches} matches` });
  const n2 = lab(bx, base + 18, "0", { size: 56, cls: "num", color: S.role.server });
  const d2 = label(wrap, { x: bx, y: base + 84, size: 18, color: S.colors.ink2, html: "first serves with a tracked direction (faults included)<br>Hawk-Eye, this study" });
  fadeIn(tl, n1, T + 0.4, { dur: 0.3 });
  fadeIn(tl, d1, T + 0.5, { dur: 0.3 });
  fadeIn(tl, n2, T + 0.8, { dur: 0.3 });
  counter(tl, n2, 0, OURS, T + 0.8, 1.6, v => num(Math.round(v)), "power2.inOut");
  fadeIn(tl, d2, T + 1.0, { dur: 0.3 });
  const x40 = lab(bx + A + 40, base - A, `≈ ${Math.round(ratio)}×`, { size: 88, cls: "num semi", color: S.role.server });
  const x40d = lab(bx + A + 44, base - A + 104, `each tile = ${num(WW.serves)} serves`, { size: 18, color: S.colors.ink2 });
  fadeIn(tl, x40, T + 2.5, { dur: 0.4, rise: 10 });
  fadeIn(tl, x40d, T + 2.7, { dur: 0.3 });

  const tag = figTag(stage, S, { x: S.safe.content.x0, y: S.safe.sourceTagY - S.type.sourceTag, text: "Areas proportional to the number of serves · sources: conclusions doc §1" });
  fadeIn(tl, tag, T + 0.6, { dur: 0.3 });
  const R = rail(stage, S, { x: S.rail.x, y: S.safe.chart.y0 + 300, w: S.rail.w });
  const notes = [
    R.add({ n: 1, head: "2001", body: `About ${num(WW.serves)} serves from ${WW.matches} matches.` }),
    R.add({ n: 2, head: "This study", body: `${num(OURS)} first serves with a direction from ball tracking, plus the charted matches (M) as a second sample.` })
  ];
  fadeIn(tl, notes[0], T + 0.6, { dur: 0.4, rise: 8 });
  fadeIn(tl, notes[1], T + 1.2, { dur: 0.4, rise: 8 });
  return { thumb: wrap };
}
