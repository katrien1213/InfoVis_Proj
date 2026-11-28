// Shot 2 · 0:05–0:15 · Prologue 0.1 scoreboard counts through 385 points and freezes at 193 – 192.
// Reuses the site module Intro_Vis/Intro_ScoreTimeline.js { panel: "scoreboard" }, driven through its own
// timeline input (setIntroK). Video-only: header, highlight pulses, the ON SCREEN line, source tag.

import { loadJSON } from "../../Shared_Vis/data.js";
import { figureById } from "../../Shared_Vis/figures.js";
import { mountChart, setIntroK, stageRect } from "../js/charts.js";
import { header, headerIn, sourceTag, label, svgLayer, fadeIn, pulseRect, rail } from "../js/kit.js";
import { pct, num } from "../../Shared_Vis/format.js";
import { bgTo } from "../js/transitions.js";

const DATA = "../Data/processed/intro/intro_winprob.json";

export async function build(tl, stage, ctx) {
  const { S, shot, onscreen } = ctx;
  const T = shot.start;
  const data = await loadJSON(DATA);
  const N = data.points.length;
  const [P1, P2] = data.summary.players;
  const champ = data.summary.champion;

  // Cold-open crossfade: black lifts to paper while the court fades (shot 1 container, planExits "X").
  bgTo(tl, S.colors.dark, S.colors.paper, T, 0.7);

  const hdr = header(stage, S, { kicker: "Prologue · The final", title: figureById("0.1").title,
    sub: `Prologue 0.1 · all ${N} points of the match, point by point` });
  headerIn(tl, S, hdr, T + 0.35);

  const sb = await mountChart(stage, { file: shot.source.file, options: shot.source.options,
    x: 0, y: 0, renderWidth: 600, displayWidth: 1260 });
  // The scoreboard is narrower than its render width: shrink the frame to the content (so its TYPE B thumbnail
  // is the scoreboard, not empty paper) and centre the block (scoreboard + the title line under it).
  setIntroK(sb.chart, N);
  const content = sb.chart.querySelector(".intro-scoreboard");
  const right = el => el.offsetLeft + el.offsetWidth;   // both measured inside .intro-scoreboard (unscaled px)
  const cw = Math.max(...[...content.querySelectorAll(".intro-big-cell"), content.querySelector("table")].map(right)) * sb.scale;
  const ch = content.offsetHeight * sb.scale;
  const blockH = ch + 130, area = S.safe.chart;
  sb.frame.style.width = `${cw}px`;
  sb.frame.style.height = `${ch}px`;
  // Centred in the chart column (left of the annotation rail).
  sb.frame.style.left = `${Math.round((S.safe.content.x0 + S.layout.chartRight) / 2 - cw / 2)}px`;
  sb.frame.style.top = `${Math.round(area.y0 + (area.y1 - area.y0 - blockH) / 2 - sb.chart.querySelector(".intro-root").offsetTop * sb.scale)}px`;
  fadeIn(tl, sb.frame, T + 0.6, { dur: S.motion.chartIn.duration, rise: 16 });

  // Fast-forward through the match, then freeze on the last point.
  const k0 = T + 1.0, k1 = T + 4.3;
  ctx.track(k => setIntroK(sb.chart, k), [{ t: k0, v: 0 }, { t: k1, v: N, ease: "power1.inOut" }]);

  // Measure the two totals at the final state; the track restores k on the first seek.
  const nums = [...sb.chart.querySelectorAll(".intro-big-num")];
  const rects = nums.map(stageRect);
  const layer = svgLayer(stage);
  const cue = i => ctx.cues[i]?.start ?? (k1 + 0.4 + i * 2.6);
  pulseRect(tl, S, layer, rects[0], S.player[P1], cue(0) + 0.1, nums[0]);
  pulseRect(tl, S, layer, rects[1], S.player[P2], cue(1) + 0.1, nums[1]);

  // ON SCREEN (beat, then): "Alcaraz won the title." — under the scoreboard, in the champion's colour.
  const box = stageRect(content);
  const won = label(stage, { x: rects[0].x, y: box.y + box.h + 34, size: 44, cls: "semi", color: S.player[champ],
    text: onscreen.find(t => /title/i.test(t)) ?? `${champ.split(" ").pop()} won the title.` });
  const line = label(stage, { x: rects[0].x, y: box.y + box.h + 92, size: S.type.label, cls: "muted", text: data.summary.final_text });
  fadeIn(tl, won, T + 7.9, { dur: 0.5, rise: 10 });
  fadeIn(tl, line, T + 8.2, { dur: 0.4 });

  // Annotation rail: four facts about the match, all from intro_winprob.json, entering as the count freezes.
  const sets = data.sets, tb = sets.filter(x => x.tiebreak);
  const inp = data.meta.inputs, sur = p => p.split(" ").pop();
  const R = rail(stage, S, { x: S.rail.x, y: S.safe.chart.y0 + 40, w: S.rail.w });
  const notes = [
    R.add({ n: 1, head: `${data.summary.points_won[P1]} – ${data.summary.points_won[P2]}`,
      body: `${sur(P1)} won one point more: <b>${pct(data.summary.points_won[P1] / N, 1)}</b> of ${N}.` }),
    R.add({ n: 2, head: `${tb.length} tiebreaks`,
      body: `Sets ${tb.map(x => x.set).join(", ").replace(/, (\d+)$/, " and $1")} went to tiebreaks; ${sur(champ)} won ${tb.filter(x => x.winner === champ).length} of them.` }),
    R.add({ n: 3, head: "Serve points won",
      body: [P1, P2].map(p => `${sur(p)} <b>${pct(inp[p].match.p, 1)}</b> (n = ${num(inp[p].match.points)})`).join(" · ") + ": almost identical." }),
    R.add({ n: 4, head: "Not coded",
      body: `${data.meta.checks.not_coded.length} points have no outcome code in the chart (points ${data.meta.checks.not_coded.join(", ")}).` })
  ];
  [cue(0) - 0.2, cue(0) + 1.0, cue(1) + 0.3, cue(1) + 1.4].forEach((t, i) => fadeIn(tl, notes[i], t, { dur: 0.4, rise: 8 }));

  const src = sourceTag(stage, S, `Sample C · 1 match in charted matches (Match Charting Project) · ${data.meta.event} · ${N} points`);
  fadeIn(tl, src, T + 1.0, { dur: 0.4 });

  return { thumb: sb.frame };
}
