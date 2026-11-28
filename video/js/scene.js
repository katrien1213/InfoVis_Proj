// The common shape of a chart shot (template A): editorial header, one site chart, source tag, overlay layer.
// Scenes add their own choreography on top (tracks, callouts, rail notes).

import { mountChart, fitHeight, cropTo } from "./charts.js";
import { header, headerIn, sourceTag, svgLayer, fadeIn } from "./kit.js";
import { enterFromRight, titleX } from "./transitions.js";

/**
 * @param o.kicker, o.title | o.titleHTML, o.sub      header text
 * @param o.file, o.options, o.bus, o.frameClass       site module (see charts.mountChart)
 * @param o.x, o.y, o.renderWidth, o.displayWidth      frame geometry (y defaults to the chart area top)
 * @param o.source                                     one-line data note (sample, matches, period)
 * @param o.crop, o.maxHeight                         crop at an element (selector or fn(chart)); fit to a height
 * @returns { m, hdr, layer, T } — m = mountChart result; layer = overlay SVG above the chart
 */
export async function chartShot(tl, stage, ctx, o) {
  const { S, shot } = ctx;
  const T = shot.start + (o.at ?? 0);      // o.at: start later (after a chapter card)
  const hdr = header(stage, S, { kicker: o.kicker, title: o.title, titleHTML: o.titleHTML, sub: o.sub, x: titleX(S, ctx.thumbs) });
  headerIn(tl, S, hdr, T + 0.3);
  const m = await mountChart(stage, { file: o.file, options: o.options, bus: o.bus, frameClass: o.frameClass,
    x: o.x ?? S.safe.content.x0, y: o.y ?? S.safe.chart.y0, renderWidth: o.renderWidth, displayWidth: o.displayWidth });
  if (o.crop) cropTo(m, typeof o.crop === "function" ? o.crop(m.chart) : m.chart.querySelector(o.crop));
  fitHeight(m, o.maxHeight ?? (S.safe.chart.y1 - (o.y ?? S.safe.chart.y0)));
  if (shot.in === "B" && !o.at) enterFromRight(tl, S, m.frame, T + 0.15);
  else fadeIn(tl, m.frame, T + 0.5, { dur: S.motion.chartIn.duration, rise: 16 });
  const layer = svgLayer(stage);
  if (o.source) fadeIn(tl, sourceTag(stage, S, o.source), T + 0.8, { dur: 0.4 });
  return { m, hdr, layer, T };
}

/** Kicker for Chapter 1 shots (title from Shared_Vis/figures.js CHAPTERS). */
export const CHAPTER1 = "Chapter 1 · An old question from Wimbledon";
export const CHAPTER2 = "Chapter 2 · Every visible edge is priced in";
export const CHAPTER3 = "Chapter 3 · So who wins?";
export const CHAPTER4 = "Chapter 4 · The one moment the board tilts";
export const FINALE = "Finale · The board, revisited";
