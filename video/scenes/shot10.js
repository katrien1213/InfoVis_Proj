// Shot 10 · 1:20–1:32 · Equilibrium, explained. New schematic (no data, no numbers):
//  left  — the two "buttons": the server's chance of winning the point when serving T or Wide;
//  centre — a gauge of where the returner leans (Wide ↔ T);
//  right — the penalty-kick analogy: the keeper drifts toward the side that scores more.
// Sequence (script): equal → T pays more → the returner leans T → T shrinks back → equal ("equal win rates =
// equilibrium"). Heights are illustrative and labelled as such.

import { header, headerIn, svgLayer, svg, label, fadeIn, tween, rail, figTag } from "../js/kit.js";
import { titleX } from "../js/transitions.js";
import { CHAPTER1 } from "../js/scene.js";

export function build(tl, stage, ctx) {
  const { S, shot, onscreen } = ctx;
  const T = shot.start;
  const blue = S.role.server, orange = S.role.returner, ink = S.colors.ink, ink3 = S.colors.ink3;

  const hdr = header(stage, S, { kicker: CHAPTER1, title: "Equilibrium: every option pays the same",
    sub: "Schematic · the logic of a mixed strategy, before any data", x: titleX(S, ctx.thumbs) });
  headerIn(tl, S, hdr, T + 0.3);

  const wrap = document.createElement("div");
  const x0 = S.safe.content.x0, y0 = S.safe.chart.y0 + 10, W = S.layout.chartRight - x0, H = 700;
  Object.assign(wrap.style, { position: "absolute", left: `${x0}px`, top: `${y0}px`, width: `${W}px`, height: `${H}px` });
  stage.append(wrap);
  window.gsap.set(wrap, { autoAlpha: 0 });
  tl.fromTo(wrap, { autoAlpha: 0, x: 100 }, { autoAlpha: 1, x: 0, duration: S.motion.typeB.duration, ease: S.motion.typeB.ease, immediateRender: false }, T + 0.15);
  const g = svg(wrap, "svg", { width: W, height: H, viewBox: `0 0 ${W} ${H}`, style: "position:absolute;left:0;top:0;overflow:visible" });
  const t = (x, y, text, o = {}) => {
    const el = svg(g, "text", { x, y, "font-family": "var(--serif)", "font-size": o.size ?? S.type.label, fill: o.fill ?? ink,
      "text-anchor": o.anchor ?? "middle", "font-weight": o.weight ?? 400, "font-style": o.italic ? "italic" : "normal" });
    el.textContent = text;
    return el;
  };

  // --- Panel A: two buttons (bars), server's win chance. Baseline at y = 520.
  const base = 500, bw = 140, gapB = 80, ax = 60;
  const scale = v => v * 380;                       // illustrative units only
  const bars = ["T", "Wide"].map((name, i) => {
    const x = ax + i * (bw + gapB);
    const r = svg(g, "rect", { x, y: base, width: bw, height: 0, fill: blue });
    t(x + bw / 2, base + 34, `Serve ${name}`, { weight: 600 });
    return r;
  });
  svg(g, "line", { x1: ax - 20, x2: ax + 2 * bw + gapB + 20, y1: base, y2: base, stroke: ink, "stroke-width": 1.5 });
  t(ax - 20, 96, "Server's chance of winning the point", { anchor: "start", size: 20, fill: S.colors.ink2 });
  t(ax - 20, 122, "illustrative heights, not data", { anchor: "start", size: 16, fill: ink3, italic: true });

  // Bar heights over time (fraction of 1): equal → T up → (returner leans T) → T back → equal.
  const H0 = 0.55, Hup = 0.85;
  const keys = [[T + 0.9, H0, H0], [T + 2.3, Hup, H0], [T + 4.2, Hup, H0], [T + 5.8, H0, H0]];
  bars.forEach((r, i) => {
    tl.fromTo(r, { attr: { y: base, height: 0 } }, { attr: { y: base - scale(H0), height: scale(H0) }, duration: 0.7, ease: "power2.out", immediateRender: false }, T + 0.5);
    for (let j = 1; j < keys.length; j++) {
      const a = keys[j - 1][1 + i], b = keys[j][1 + i];
      if (a === b) continue;
      tl.fromTo(r, { attr: { y: base - scale(a), height: scale(a) } }, { attr: { y: base - scale(b), height: scale(b) }, duration: keys[j][0] - keys[j - 1][0] - 0.2, ease: "power2.inOut", immediateRender: false }, keys[j - 1][0] + 0.1);
    }
  });
  const eqLine = svg(g, "line", { x1: ax - 20, x2: ax + 2 * bw + gapB + 20, y1: base - scale(H0), y2: base - scale(H0), stroke: ink, "stroke-dasharray": "5 5", opacity: 0 });
  const eqText = label(wrap, { x: ax - 20, y: base - scale(H0) - 44, size: S.type.label, cls: "semi", color: ink,
    text: onscreen.find(s => /equilibrium/i.test(s)) ?? "equal win rates = equilibrium" });
  tween(tl, eqLine, { opacity: 0 }, { opacity: 1 }, T + 6.0, 0.4);
  fadeIn(tl, eqText, T + 6.1, { dur: 0.4, rise: 8 });
  const upNote = label(wrap, { x: ax + bw / 2, y: base - scale(Hup) - 40, size: 20, align: "center", color: blue, cls: "semi", text: "T pays more" });
  fadeIn(tl, upNote, T + 1.9, { dur: 0.3 });
  tween(tl, upNote, { autoAlpha: 1 }, { autoAlpha: 0 }, T + 4.4, 0.3);

  // --- Gauge: where the returner leans. Needle position −1 (Wide) … +1 (T).
  const gx = 790, gy = 380, gr = 120;
  svg(g, "path", { d: `M${gx - gr},${gy} A${gr},${gr} 0 0 1 ${gx + gr},${gy}`, fill: "none", stroke: S.colors.rule, "stroke-width": 10 });
  t(gx - gr - 6, gy + 32, "leans Wide", { size: 18, fill: S.colors.ink2 });
  t(gx + gr + 6, gy + 32, "leans T", { size: 18, fill: S.colors.ink2 });
  t(gx, gy - gr - 22, "Where the returner leans", { size: 20, fill: S.colors.ink2 });
  const needle = svg(g, "line", { x1: gx, y1: gy, x2: gx, y2: gy - gr + 8, stroke: orange, "stroke-width": 4, "stroke-linecap": "round", transform: `rotate(-35 ${gx} ${gy})` });
  svg(g, "circle", { cx: gx, cy: gy, r: 7, fill: orange });
  const rot = (a, b, at, d) => tl.fromTo(needle, { attr: { transform: `rotate(${a} ${gx} ${gy})` } }, { attr: { transform: `rotate(${b} ${gx} ${gy})` }, duration: d, ease: "power2.inOut", immediateRender: false }, at);
  rot(-35, 40, T + 2.7, 1.4);           // returner moves toward T after T paid more
  rot(40, 0, T + 4.6, 1.2);             // settles in between: mixes
  const why = label(wrap, { x: gx, y: gy + 58, size: 18, align: "center", color: S.colors.ink2, cls: "italic", text: "moves toward the side that pays" });
  fadeIn(tl, why, T + 2.9, { dur: 0.4 });

  // --- Penalty kick: goal, keeper (orange), two target spots; the keeper drifts with the gauge.
  const px = 1030, py = 210, gw = 300, gh = 120;
  svg(g, "path", { d: `M${px},${py + gh} V${py} H${px + gw} V${py + gh}`, fill: "none", stroke: ink, "stroke-width": 3 });
  t(px + gw / 2, py - 18, "A penalty kick, the same game", { size: 20, fill: S.colors.ink2 });
  const spots = [[px + 50, py + 40, "left"], [px + gw - 50, py + 40, "right"]].map(([x, y, s]) => {
    svg(g, "circle", { cx: x, cy: y, r: 16, fill: blue, opacity: 0.15 });
    return t(x, y + 72, s, { size: 18, fill: ink3 });
  });
  const keeper = svg(g, "rect", { x: px + gw / 2 - 14, y: py + 30, width: 28, height: gh - 30, fill: orange });
  tl.fromTo(keeper, { attr: { x: px + gw / 2 - 14 } }, { attr: { x: px + 40 } , duration: 1.4, ease: "power2.inOut", immediateRender: false }, T + 2.7);
  tl.fromTo(keeper, { attr: { x: px + 40 } }, { attr: { x: px + gw / 2 - 14 }, duration: 1.2, ease: "power2.inOut", immediateRender: false }, T + 4.6);
  // The kicker's ball on the bars' baseline, with the two aims (dotted), like the server's T / Wide.
  const bx = px + gw / 2, by = base - 10;
  [[px + 50, py + 40], [px + gw - 50, py + 40]].forEach(([x, y]) =>
    svg(g, "line", { x1: bx, y1: by, x2: x, y2: y + 16, stroke: blue, "stroke-width": 1.5, "stroke-dasharray": "3 5" }));
  svg(g, "circle", { cx: bx, cy: by, r: 10, fill: S.board.ball });
  t(bx, base + 34, "kicker", { size: 20, weight: 600 });
  t(gx, base + 34, "keeper / returner", { size: 20, weight: 600, fill: orange });
  void spots;

  const tag = figTag(stage, S, { x: x0, y: S.safe.sourceTagY - S.type.sourceTag, text: "Schematic · illustrative, no data" });
  fadeIn(tl, tag, T + 0.8, { dur: 0.4 });

  // Rail: the three ideas the next shots test.
  const R = rail(stage, S, { x: S.rail.x, y: S.safe.chart.y0 + 60, w: S.rail.w });
  const notes = [
    R.add({ n: 1, head: "Mix, don't pattern", body: "Each side randomises, so the other cannot profit from guessing." }),
    R.add({ n: 2, head: "Equal payoffs", body: "At equilibrium, <b>T and Wide win the same share</b> of the server's points." }),
    R.add({ n: 3, head: "Two testable predictions", body: "In real data the two win rates should match, and the order of serves should look random." })
  ];
  const cues = ctx.cues.map(c => c.start);
  [cues[0] ?? T + 3.2, cues[1] ?? T + 6.7, (cues[2] ?? T + 9.3) + 0.2].forEach((at, i) => fadeIn(tl, notes[i], at, { dur: 0.4, rise: 8 }));

  return { thumb: wrap };
}
