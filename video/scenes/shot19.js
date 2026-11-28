// Shot 19 · Figure 2.2, the net puzzle (Chapter1_Vis/Chap1.2_NetPuzzle.js, static), told in the script's order with
// a clipped window over the figure (NYT scrollytelling): (b) how often players win at the net is shown first, (a) how
// often they come in is wiped in, then the window pans down to (c) why — approach shots come off balls that already
// favour the player. Paper masks inside the frame hide what is not yet told. Rail numbers: volley_win_rate.json
// ("All ranked"), net_rate_by_tier.json (Top 10 vs >100), net_selection.json (prev_short, prev_defensive).

import { loadJSON } from "../../Shared_Vis/data.js";
import { figureById } from "../../Shared_Vis/figures.js";
import { pct } from "../../Shared_Vis/format.js";
import { mountChart } from "../js/charts.js";
import { header, headerIn, html, rail, fadeIn, tween, sourceTag } from "../js/kit.js";
import { enterFromRight, titleX } from "../js/transitions.js";
import { CHAPTER2 } from "../js/scene.js";

export async function build(tl, stage, ctx) {
  const { S, shot } = ctx;
  const T = shot.start;
  const D = "../Data/processed/ch1/";
  const [vol, tier, sel] = await Promise.all(["volley_win_rate", "net_rate_by_tier", "net_selection"].map(f => loadJSON(`${D}${f}.json`)));
  const v = (measure, t = "All ranked") => vol.cells.find(c => c.gender === "all" && c.surface === "all" && c.tier === t && c.measure === measure).rate;
  const nr = (g, t) => tier.cells.find(c => c.gender === g && c.surface === "all" && c.tier === t).mean;
  const sr = m => sel.rows.find(r => r.gender === "all" && r.measure === m);
  const [tTop, tLow] = [tier.tiers[0], tier.tiers[tier.tiers.length - 1]];

  const hdr = header(stage, S, { kicker: CHAPTER2, title: "Players win at the net, yet the best don't come in more",
    sub: "Figure 2.2 · (b) how often they win there · (a) how often they come in · (c) when they come in", x: titleX(S, ctx.thumbs) });
  headerIn(tl, S, hdr, T + 0.3);

  // Window (clip) over the chart column; the frame pans inside it.
  // x0 + 24: the (c) row labels are right-aligned and reach left of the frame's edge.
  const x0 = S.safe.content.x0 + 24, y0 = S.safe.chart.y0, W = S.layout.chartRight - x0, H = S.safe.chart.y1 - y0 - 30;
  const win = html(stage, "div", "");
  Object.assign(win.style, { position: "absolute", left: `${x0}px`, top: `${y0}px`, width: `${W}px`, height: `${H}px`, overflow: "hidden" });
  // Rendered at 900 so its 10–11 px value labels reach ~16 px; the pan absorbs the extra height.
  const m = await mountChart(win, { file: "./Chapter1_Vis/Chap1.2_NetPuzzle.js", x: 0, y: 0, renderWidth: 900, displayWidth: W });
  window.gsap.set(m.frame, { autoAlpha: 1 });
  window.gsap.set(win, { autoAlpha: 0 });
  enterFromRight(tl, S, win, T + 0.15);

  // Regions in frame px: the (a)|(b) split from (b)'s panel title; (c) = the second plot.
  const [plotAB, plotC] = [...m.chart.querySelectorAll(":scope > .chart-plot")];
  const fr = m.frame.getBoundingClientRect();
  const rel = el => { const r = el.getBoundingClientRect(); return { x: r.left - fr.left, y: r.top - fr.top, w: r.width, h: r.height }; };
  const bTitle = [...plotAB.querySelectorAll("text")].find(t => /^\(b\)/.test(t.textContent));
  // (b) starts at its own y-axis label ("% won"), which sits left of its title.
  const bAxis = [...plotAB.querySelectorAll("text")].filter(t => /^% won/.test(t.textContent.trim())).map(rel).sort((p, q) => p.x - q.x)[0];
  const ab = rel(plotAB), c = rel(plotC), bx = Math.min(rel(bTitle).x, bAxis?.x ?? Infinity) - 10;
  const mask = (r, origin) => {
    const el = html(m.frame, "div", "");
    Object.assign(el.style, { position: "absolute", left: `${r.x}px`, top: `${r.y}px`, width: `${r.w}px`, height: `${r.h}px`, background: S.colors.paper, transformOrigin: origin });
    return el;
  };
  const maskA = mask({ x: ab.x - 4, y: ab.y + 4, w: bx - ab.x + 4, h: ab.h }, "100% 50%");
  const maskC = mask({ x: c.x - 4, y: c.y - 6, w: c.w + 8, h: c.h + 12 }, "50% 0%");

  const cue = i => ctx.cues[i]?.start ?? T + 3.2 + i * 3.7;
  const tA = cue(0) + 1.4, tPan = cue(1) - 0.5;
  tl.fromTo(maskA, { scaleX: 1 }, { scaleX: 0, duration: 0.8, ease: "power2.inOut", immediateRender: false }, tA);
  const pan = Math.max(0, c.y + c.h + 10 - H);
  tween(tl, m.frame, { y: 0 }, { y: -pan }, tPan, 0.9, "power2.inOut");
  tl.fromTo(maskC, { scaleY: 1 }, { scaleY: 0, duration: 0.7, ease: "power2.inOut", immediateRender: false }, tPan + 0.4);

  const R = rail(stage, S, { x: S.rail.x, y: S.safe.chart.y0 + 20, w: S.rail.w });
  const notes = [
    R.add({ n: "b", head: `${pct(v("net"), 0)} won at the net`, body: `All ranked players: net points ${pct(v("net"), 1)}, approach points ${pct(v("approach"), 1)}, points with a volley ${pct(v("volley"), 1)}.` }),
    R.add({ n: "a", head: "No more net play at the top", body: `Share of points at the net, ${tTop} vs ${tLow}: men <b>${pct(nr("M", tTop), 0)} vs ${pct(nr("M", tLow), 0)}</b>, women <b>${pct(nr("W", tTop), 0)} vs ${pct(nr("W", tLow), 0)}</b>.` }),
    R.add({ n: "c", head: "They pick their moment", body: `Coming in off a short ball: <b>${pct(sr("prev_short").approach.value, 0)}</b> vs ${pct(sr("prev_short").baseline.value, 0)} for other groundstrokes; off a slice, lob or drop: ${pct(sr("prev_defensive").approach.value, 0)} vs ${pct(sr("prev_defensive").baseline.value, 0)}.` })
  ];
  [cue(0) + 0.1, tA + 0.2, tPan + 0.6].forEach((t, i) => fadeIn(tl, notes[i], t, { dur: 0.4, rise: 8 }));
  fadeIn(tl, sourceTag(stage, S, `Sample M · ${vol.meta.matches} matches · ${vol.meta.period} · 95% CI: cluster bootstrap by match · ${figureById("2.2").id}`), T + 0.8, { dur: 0.4 });
  return { thumb: win };
}
