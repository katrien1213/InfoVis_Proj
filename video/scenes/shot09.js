// Shot 9 · 1:10–1:20 · Chapter 1 card (TYPE C), then template B: quote panel left (dark, blue rule, lines in
// stagger), Figure 1.1 right (Chapter2_Vis/Chap2.1d_ServeMinimax.js, men's row: shrunk win rates + p values).
// After the narration the panel fades and the chart expands to full width.
// The panel paraphrases the 2001 finding as worded in the conclusions doc (§1 background). The exact quotation is
// pending (⏳, PLAN §3.9); the panel says so.

import { CHAPTERS, figureById } from "../../Shared_Vis/figures.js";
import { mountChart, isolatedBus } from "../js/charts.js";
import { html, label, fadeIn, tween, header, headerIn } from "../js/kit.js";
import { chapterCard, bgTo } from "../js/transitions.js";
import { CHAPTER1 } from "../js/scene.js";

export async function build(tl, stage, ctx) {
  const { S, shot } = ctx;
  const T = shot.start;
  const ch = CHAPTERS.find(c => c.id === 1);

  // 1. Chapter card on black.
  const cardEnd = chapterCard(tl, S, stage, { number: "1", title: ch.title }, T + 0.15);

  // 2. Template B. The left 40 % stays dark (the quote panel); the right side lifts to paper.
  const panelW = 768;
  const panel = html(stage, "div", "quote-panel");
  panel.style.width = `${panelW}px`;
  window.gsap.set(panel, { autoAlpha: 0 });
  tl.fromTo(panel, { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.01, immediateRender: false }, cardEnd - 0.4);
  bgTo(tl, S.colors.dark, S.colors.paper, cardEnd - 0.3, 0.5);

  const qx = 120, qy = 300;
  const rule = html(panel, "div", "q-rule");
  Object.assign(rule.style, { top: `${qy - 6}px`, height: "0px" });
  tween(tl, rule, { height: 0 }, { height: 300 }, cardEnd - 0.1, 0.6, "power2.out");
  const kick = label(panel, { x: qx, y: qy - 60, size: S.type.kicker, cls: "caps semi", color: S.colors.onDarkMuted, text: "The 2001 test · in brief" });
  const lines = [
    ["Walker and Wooders asked whether top servers", ""],
    ["mix T and Wide the way game theory predicts.", ""],
    ["Win rates: consistent with equilibrium.", "semi"],
    ["Switching: too frequent to be random.", "semi"]
  ].map(([text, cls], i) => label(panel, { x: qx, y: qy + i * 38 + (i >= 2 ? 26 : 0), size: S.type.quote, cls: `quote-line ${cls}`, color: S.colors.onDark, text }));
  const cite = label(panel, { x: qx, y: qy + 220, size: 18, color: S.colors.onDarkMuted, cls: "italic",
    html: "Walker & Wooders (2001), “Minimax Play at Wimbledon”,<br>American Economic Review" });
  const note = label(panel, { x: qx, y: qy + 280, size: S.type.kicker, color: S.colors.onDarkMuted,
    text: "≈ 3,000 serves from 10 matches · paraphrase; exact quotation ⏳" });
  fadeIn(tl, kick, cardEnd, { dur: 0.4 });
  lines.forEach((l, i) => fadeIn(tl, l, cardEnd + 0.15 + i * S.motion.quote.lineStagger, { dur: S.motion.quote.line, rise: 8 }));
  fadeIn(tl, cite, cardEnd + 0.9, { dur: 0.5 });
  fadeIn(tl, note, cardEnd + 1.1, { dur: 0.5 });

  // 3. Figure 1.1, men's row, in the right 60 %, later expanded to full width. The chart sits in a wrapper whose box
  //    is the expanded rect, so the TYPE B thumbnail (Shot 10) can move the wrapper while the chart keeps its expansion.
  const fig = figureById("1.1");
  const rx = panelW + 52, rw = S.safe.content.x1 - rx;
  const hdr = header(stage, S, { kicker: CHAPTER1, title: fig.title, sub: "Figure 1.1 · Hawk-Eye first serves, men · each dot one server × court side", x: rx });
  headerIn(tl, S, hdr, cardEnd + 0.1);

  const wrap = html(stage, "div", "");
  wrap.style.position = "absolute";
  // Rendered narrow (760) so the site's 11–12 px text reads at ~16 px in the 60 % column.
  const m = await mountChart(wrap, { file: "./Chapter2_Vis/Chap2.1d_ServeMinimax.js", bus: isolatedBus, x: 0, y: 0, renderWidth: 760, displayWidth: rw });
  // Crop to the legend + the men's row (the first .minimax-row).
  const row = m.chart.querySelector(".minimax-row");
  const cropH = (row.offsetTop + row.offsetHeight + 8) * m.scale;
  Object.assign(m.frame.style, { height: `${cropH}px`, overflow: "hidden" });
  // Expansion factor: full width, unless the cropped chart would then run past the chart area.
  const k = Math.min((S.safe.content.x1 - S.safe.content.x0) / rw, (S.safe.chart.y1 - S.safe.chart.y0) / cropH);
  const yFull = S.safe.chart.y0, xFull = Math.round((S.safe.content.x0 + S.safe.content.x1 - rw * k) / 2), yHalf = Math.round(S.safe.chart.y0 + (S.safe.chart.y1 - S.safe.chart.y0 - cropH) / 2) - 40;
  Object.assign(wrap.style, { left: `${xFull}px`, top: `${yFull}px`, width: `${rw * k}px`, height: `${cropH * k}px` });
  Object.assign(m.frame.style, { left: `${rx - xFull}px`, top: `${yHalf - yFull}px` });
  window.gsap.set(m.frame, { transformOrigin: "0 0" });
  tl.fromTo(m.frame, { x: 100, autoAlpha: 0 }, { x: 0, autoAlpha: 1, duration: S.motion.typeB.duration, ease: S.motion.typeB.ease, immediateRender: false }, cardEnd + 0.2);

  // 4. Panel out, chart to full width; the header follows to the left edge.
  const tOut = T + 8.55;
  tween(tl, panel, { autoAlpha: 1 }, { autoAlpha: 0 }, tOut, 0.4, "power1.inOut");
  tween(tl, m.frame, { x: 0, y: 0, scale: 1 }, { x: -(rx - xFull), y: -(yHalf - yFull), scale: k }, tOut + 0.1, 0.9, "power3.inOut");
  tween(tl, hdr.filter(Boolean), { x: 0 }, { x: -(rx - S.safe.content.x0) }, tOut + 0.1, 0.9, "power3.inOut");

  return { thumb: wrap };
}
