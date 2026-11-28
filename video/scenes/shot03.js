// Shot 3 · 0:15–0:30 · Prologue 0.2 win-probability curve: climbs to the championship points (99.1 %), holds,
// then collapses. Reuses Intro_ScoreTimeline.js { panel: "curve" } with "Reveal future" switched off so the curve
// draws left to right with k. Video-only: header (with a swap slot for Shot 4), readout pulse, ring, source tag.
// The chart frame is shared with Shot 4 (TYPE A: the same figure grows a second panel).

import { loadJSON } from "../../Shared_Vis/data.js";
import { mountChart, setIntroK, clickButton, stageRect } from "../js/charts.js";
import { header, headerIn, sourceTag, svgLayer, fadeIn, pulseRect, ring, ringIn } from "../js/kit.js";
import { enterFromRight, titleX } from "../js/transitions.js";
import { CONFIG as INTRO } from "../../Intro_Vis/Intro_ScoreTimeline.js";

const DATA = "../Data/processed/intro/intro_winprob.json";

export async function build(tl, stage, ctx) {
  const { S, shot } = ctx;
  const T = shot.start;
  const data = await loadJSON(DATA);
  const N = data.points.length;
  const S1 = data.summary.players[0];
  const cps = data.summary.championship_points.filter(c => c.player === S1);
  const kHold = cps[0].n - 1;          // state just before the first championship point (p = cps[0].p_before)

  // "win probability" swaps to "the points that mattered" in Shot 4 (figures.js titles 0.2 → 0.3).
  const x0 = titleX(S, ctx.thumbs);
  const [title, sub, kick] = header(stage, S, { x: x0, kicker: "Prologue · The final",
    titleHTML: `The 2025 Roland Garros final: <span class="swap" data-swap="panel"><span>win probability</span><span>the points that mattered</span></span>`,
    sub: "Prologue 0.2 · chance that Sinner wins the match, after each point (Markov model, this match's serve rates)" });
  headerIn(tl, S, [title, sub, kick], T + 0.35);

  // Taller curve for the 1080p frame: the module exports its CONFIG, so the video sets the height at runtime
  // (the site file and the site's own rendering are unchanged). Shot 4 needs curve + bubbles to fit 170..940.
  INTRO.curveHeight = 300;
  const cv = await mountChart(stage, { file: shot.source.file, options: shot.source.options,
    x: 80, y: 0, renderWidth: 1000, displayWidth: 1760 });
  cv.frame.style.top = `${Math.round((S.safe.chart.y0 + S.safe.chart.y1 - cv.height) / 2)}px`;
  clickButton(cv.chart, "Reveal future");          // off: no grey future line, the curve is drawn by k
  enterFromRight(tl, S, cv.frame, T + 0.15);

  const kUp0 = T + 1.0, kUp1 = T + 4.6, kDown0 = T + 10.0, kDown1 = T + 12.2;
  ctx.track(k => setIntroK(cv.chart, k), [
    { t: kUp0, v: 0 }, { t: kUp1, v: kHold, ease: "power1.inOut" },
    { t: kDown0, v: kHold }, { t: kDown1, v: N, ease: "power1.inOut" }]);

  // Measure at the hold state: the big readout and the championship-point dots.
  setIntroK(cv.chart, kHold);
  const layer = svgLayer(stage);
  const big = cv.chart.querySelector(".intro-aside-big");
  const cueAt = i => ctx.cues[i]?.start;
  pulseRect(tl, S, layer, stageRect(big), S.player[S1], kUp1 + 0.2, big);
  const dots = [...cv.chart.querySelectorAll("svg circle")].filter(c => c.getAttribute("stroke") === S.player[S1] && c.getAttribute("r") === "3.5");
  if (dots.length) {
    const rs = dots.map(stageRect);
    const cx = (Math.min(...rs.map(r => r.cx)) + Math.max(...rs.map(r => r.cx))) / 2;
    const cy = (Math.min(...rs.map(r => r.cy)) + Math.max(...rs.map(r => r.cy))) / 2;
    ringIn(tl, ring(layer, { cx, cy, r: 26, color: S.player[S1], width: 2 }), (cueAt(1) ?? kUp1 + 2.8) - 0.1, 0.5);
  }

  const src = sourceTag(stage, S, `Sample C · 1 match in charted matches (Match Charting Project) · ${N} points · model input: each player's serve points won in this match`);
  fadeIn(tl, src, T + 0.6, { dur: 0.4 });

  ctx.shared.prologue = { curve: cv, title, sub, layer, src };
  return { thumb: cv.frame };
}
