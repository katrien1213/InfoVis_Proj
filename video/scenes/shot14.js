// Shot 14 · 2:00–2:05 · The script's line "For both men and women, T and Wide pay the same." with ⏳ (PLAN §3.3),
// next to what the robustness test says per group: randomisation (Fisher) p values, T vs Wide only.
// Source: CourtIsAChessBoard_Conclusion §1.1 ("随机化 Fisher 检验 p 值: H 男 0.548, H 女 0.674, M 男 0.802, M 女 0.027").
// These four values are not in a processed JSON yet; they are quoted from the conclusions doc and flagged.

import { header, headerIn, svg, label, fadeIn, tween, figTag } from "../js/kit.js";
import { titleX } from "../js/transitions.js";
import { CHAPTER1 } from "../js/scene.js";

const P = [   // conclusions doc §1.1, robustness check
  { sample: "H", who: "Men", p: 0.548 }, { sample: "H", who: "Women", p: 0.674 },
  { sample: "M", who: "Men", p: 0.802 }, { sample: "M", who: "Women", p: 0.027 }
];
const LINE = "For both men and women, T and Wide pay the same.";

export function build(tl, stage, ctx) {
  const { S, shot } = ctx;
  const T = shot.start;
  const hdr = header(stage, S, { kicker: CHAPTER1, title: "Does every direction pay the same?",
    sub: "Randomisation test of “T and Wide win equally often”, per sample and gender", x: titleX(S, ctx.thumbs) });
  headerIn(tl, S, hdr, T + 0.2);

  // Left: the line, as the script has it, marked pending.
  const x0 = S.safe.content.x0, y0 = S.safe.chart.y0 + 90;
  const line = label(stage, { x: x0, y: y0, size: 44, cls: "light", text: LINE.replace(/, T/, ",\nT") });
  line.style.whiteSpace = "pre-line";
  line.style.lineHeight = "1.25";
  const pend = label(stage, { x: x0, y: y0 + 140, size: S.type.label, color: S.role.pressure, cls: "semi",
    text: "⏳ wording pending: women in charted matches deviate (p = 0.027)" });
  fadeIn(tl, line, T + 0.4, { dur: 0.5, rise: 10 });
  fadeIn(tl, pend, T + 2.4, { dur: 0.4 });

  // Right: dot plot of p on [0, 1] with the 0.05 line.
  const wrap = document.createElement("div");
  const gx = 980, gy = S.safe.chart.y0 + 60, W = S.safe.content.x1 - gx, H = 520;
  Object.assign(wrap.style, { position: "absolute", left: `${gx}px`, top: `${gy}px`, width: `${W}px`, height: `${H}px` });
  stage.append(wrap);
  window.gsap.set(wrap, { autoAlpha: 0 });
  tl.fromTo(wrap, { autoAlpha: 0, x: 100 }, { autoAlpha: 1, x: 0, duration: S.motion.typeB.duration, ease: S.motion.typeB.ease, immediateRender: false }, T + 0.15);
  const g = svg(wrap, "svg", { width: W, height: H, viewBox: `0 0 ${W} ${H}`, style: "position:absolute;left:0;top:0;overflow:visible" });
  const l = 190, r = W - 30, x = p => l + p * (r - l), rowH = 84, top = 70;
  const txt = (x, y, s, o = {}) => { const e = svg(g, "text", { x, y, "font-family": "var(--serif)", "font-size": o.size ?? 20, fill: o.fill ?? S.colors.ink, "text-anchor": o.anchor ?? "start", "font-weight": o.weight ?? 400 }); e.textContent = s; return e; };
  [0, 0.25, 0.5, 0.75, 1].forEach(v => { svg(g, "line", { x1: x(v), x2: x(v), y1: top - 20, y2: top + rowH * 4, stroke: S.colors.grid }); txt(x(v), top + rowH * 4 + 26, String(v), { anchor: "middle", size: 17, fill: S.colors.ink3 }); });
  txt((l + r) / 2, top + rowH * 4 + 58, "p value (randomisation test, T vs Wide)", { anchor: "middle", size: 18, fill: S.colors.ink2 });
  svg(g, "line", { x1: x(0.05), x2: x(0.05), y1: top - 34, y2: top + rowH * 4, stroke: S.role.pressure, "stroke-width": 2 });
  txt(x(0.05) + 6, top - 40, "0.05", { size: 17, fill: S.role.pressure, weight: 600 });
  txt(l - 10, top - 40, "sample · gender", { anchor: "end", size: 15, fill: S.colors.ink3 });
  P.forEach((d, i) => {
    const y = top + rowH * i + rowH / 2;
    const sig = d.p < 0.05;
    const colour = sig ? S.role.pressure : S.colors.ink2;
    txt(l - 10, y + 6, `${d.sample} · ${d.who}`, { anchor: "end", weight: 600 });
    svg(g, "line", { x1: l, x2: r, y1: y, y2: y, stroke: S.colors.rule });
    // Gender as shape (site rule): men filled, women hollow.
    const dot = svg(g, "circle", { cx: x(0), cy: y, r: 10, fill: d.who === "Men" ? colour : S.colors.paper, stroke: colour, "stroke-width": 2.5 });
    const val = txt(x(d.p) + (d.p > 0.9 ? -16 : 16), y - 16, `p = ${d.p.toFixed(3)}`, { size: 18, fill: colour, weight: sig ? 600 : 400, anchor: d.p > 0.9 ? "end" : "start" });
    tl.fromTo(dot, { attr: { cx: x(0) } }, { attr: { cx: x(d.p) }, duration: 0.9, ease: "power2.out", immediateRender: false }, T + 0.7 + i * 0.15);
    tween(tl, val, { opacity: 0 }, { opacity: 1 }, T + 1.5 + i * 0.15, 0.3);
  });
  const tag = figTag(stage, S, { x: x0, y: S.safe.sourceTagY - S.type.sourceTag,
    text: "H = Hawk-Eye 2019–21 · M = Match Charting Project 2024–25 · values: conclusions doc §1.1 (not yet in a processed file) ⏳" });
  fadeIn(tl, tag, T + 0.8, { dur: 0.3 });
  return { thumb: wrap };
}
