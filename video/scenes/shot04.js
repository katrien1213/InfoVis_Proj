// Shot 4 · 0:30–0:40 · Prologue 0.3 points-that-mattered bubbles. TYPE A from Shot 3: the curve rises and recedes
// (opacity 0.3), the title's changing words swap, and the bubble strip appears beneath it on the same point axis
// (both panels are rendered at the same width, so their x scales coincide).
// Reuses Intro_ScoreTimeline.js { panel: "bubbles" }. The site's two layouts — every point equal, sized by
// leverage — are read from its own circles; the swell interpolates each circle between them (same element,
// object constancy). Video-only: rings on the ten biggest points, callout, readout pulse, source tag.

import { loadJSON } from "../../Shared_Vis/data.js";
import { mountChart, setIntroK, clickButton, stageRect } from "../js/charts.js";
import { svgLayer, fadeIn, tween, swapWord, pulseRect, ring, ringIn, callout, calloutIn, lerp } from "../js/kit.js";

const DATA = "../Data/processed/intro/intro_winprob.json";

export async function build(tl, stage, ctx) {
  const { S, shot } = ctx;
  const T = shot.start;
  const data = await loadJSON(DATA);
  const N = data.points.length;
  const P = ctx.shared.prologue;

  // 2. The bubbles, rendered at the curve's width so the point axes line up.
  const bb = await mountChart(stage, { file: shot.source.file, options: shot.source.options,
    x: 80, y: 0, renderWidth: 1000, displayWidth: 1760 });
  setIntroK(bb.chart, N);   // every point played: filled in the colour of the player who won it

  // Both panels must fit the chart area: scale them by one factor f about their shared left edge, so the x scales
  // still coincide (curve: tweened 1 → f; bubbles: f from the start).
  const top = S.safe.chart.y0 - 6, bottom = S.safe.chart.y1 - 14, gap = 18;
  const f = Math.min(1, (bottom - top - gap) / (P.curve.height + bb.height));
  const yB = top + P.curve.height * f + gap;
  bb.frame.style.top = `${yB}px`;
  window.gsap.set(bb.frame, { scale: f, transformOrigin: "0 0" });

  // 1. The curve moves up, shrinks to f and recedes; the title swaps "win probability" → "the points that mattered".
  const rise = parseFloat(P.curve.frame.style.top) - top;
  tween(tl, P.curve.frame, { y: 0, scale: 1, autoAlpha: 1, transformOrigin: "0 0" },
    { y: -rise, scale: f, autoAlpha: S.motion.focus.dim }, T, 0.8, "power2.inOut");
  tween(tl, P.layer, { autoAlpha: 1 }, { autoAlpha: 0 }, T, 0.4, "power1.inOut");
  swapWord(tl, P.title, "panel", T + 0.15);
  tween(tl, P.sub, { autoAlpha: 1 }, { autoAlpha: 0 }, T, 0.25, "power1.in");

  const circles = [...bb.chart.querySelectorAll(".intro-panel-plot circle")];
  const read = () => circles.map(c => ({ x: +c.getAttribute("cx"), y: +c.getAttribute("cy"), r: +c.getAttribute("r") }));
  const sized = read();                       // the site's default: area ∝ leverage
  clickButton(bb.chart, "Every point equal"); // the site's equal layout (instant under reduced motion)
  const equal = read();
  const place = t => circles.forEach((c, i) => {
    c.setAttribute("cx", lerp(equal[i].x, sized[i].x, t));
    c.setAttribute("cy", lerp(equal[i].y, sized[i].y, t));
    c.setAttribute("r", lerp(equal[i].r, sized[i].r, t));
  });

  const sub = document.createElement("div");
  sub.className = "t serif shot-sub";
  Object.assign(sub.style, { left: P.sub.style.left, top: P.sub.style.top, fontSize: P.sub.style.fontSize });
  sub.textContent = "Prologue 0.3 · each bubble is one point, sized by how much it could swing the match (leverage)";
  stage.append(sub);
  window.gsap.set(sub, { autoAlpha: 0 });
  fadeIn(tl, sub, T + 0.35, { dur: 0.3 });
  fadeIn(tl, bb.frame, T + 0.5, { dur: S.motion.chartIn.duration, rise: 24 });

  const s0 = T + 1.3, s1 = T + 3.4;
  ctx.track(place, [{ t: s0, v: 0 }, { t: s1, v: 1, ease: "power2.inOut" }]);

  // 3. Rings on the ten biggest points (measured at the sized layout), left to right.
  place(1);
  const key = "lev_match";
  const top10 = data.points.slice().sort((a, b) => b[key] - a[key]).slice(0, 10).sort((a, b) => a.n - b.n);
  const byN = new Map(circles.map(c => [c.__data__?.n, c]));
  const layer = svgLayer(stage);
  const rings = top10.map(p => {
    const r = stageRect(byN.get(p.n));
    return { r, el: ring(layer, { cx: r.cx, cy: r.cy, r: r.w / 2 + 5, color: S.colors.ink, width: 1.4 }) };
  });
  const r0 = s1 + 0.3;
  rings.forEach((x, i) => ringIn(tl, x.el, r0 + i * 0.06, 0.35));

  const won = pl => top10.filter(p => p.winner === pl).length;
  const leftmost = rings[0].r;
  const c = callout(layer, stage, S, { anchor: { x: leftmost.cx - leftmost.w / 2 - 6, y: leftmost.cy },
    labelAt: { x: leftmost.cx - 470, y: yB + 4 }, text: "The 10 points that mattered most" });
  calloutIn(tl, S, c, r0 + 0.5);

  // 4. The site's readout "Alcaraz · 6 won" pulses with the subtitle that says it.
  const rows = [...bb.chart.querySelectorAll(".intro-aside-row")];
  const champRow = rows.filter(r => r.textContent.includes(data.summary.champion.split(" ").pop())).pop();
  const cueAt = i => ctx.cues[i]?.start ?? (r0 + 1 + i * 2.6);
  if (champRow) pulseRect(tl, S, layer, stageRect(champRow), S.player[data.summary.champion], cueAt(1) + 0.3, champRow);
  if (won(data.summary.champion) !== 6) console.warn("Shot 4: the subtitle says six, the data say", won(data.summary.champion));

  place(0);
  return {};
}
