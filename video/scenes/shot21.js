// Shot 21 · Chapter 3 card, then Figure 3.1's rally-length animation (Chapter2_Vis/Chap3.1_RallyAnim.js, slider
// "3.1-rally"): the server/returner bar slides from the shortest points to rallies of 11+ shots and stops short of
// 50 %. Rail numbers: rally_win_by_role.json `balanced` bins (odd/even lengths paired, as the figure).

import { loadJSON } from "../../Shared_Vis/data.js";
import { CHAPTERS, figureById } from "../../Shared_Vis/figures.js";
import { pct } from "../../Shared_Vis/format.js";
import { setAnimPos } from "../js/charts.js";
import { chartShot, CHAPTER3 } from "../js/scene.js";
import { rail, fadeIn } from "../js/kit.js";
import { chapterOpen } from "../js/transitions.js";

export async function build(tl, stage, ctx) {
  const { S, shot } = ctx;
  const data = await loadJSON("../Data/processed/ch2/rally_win_by_role.json");
  const bins = data.balanced.filter(b => b.gender === "all" && b.surface === "all");
  const first = bins[0], last = bins[bins.length - 1];
  const edge = b => `+${((b.server_rate - 0.5) * 100).toFixed(0)} pp`;

  const ch = CHAPTERS.find(c => c.id === 3);
  const at = chapterOpen(tl, S, stage, { number: "3", title: ch.title }, shot.start) - shot.start;
  const { m, T } = await chartShot(tl, stage, ctx, { at,
    kicker: CHAPTER3, title: figureById("3.1").title,
    sub: "Figure 3.1 · share of points won by server (blue) and returner (orange), by rally length",
    file: "./Chapter2_Vis/Chap3.1_RallyAnim.js", renderWidth: 1000, displayWidth: S.layout.chartRight - S.safe.content.x0,
    source: `Sample M · ${data.meta.matches} matches · ${data.meta.period} · ${data.meta.points.toLocaleString("en")} points · rally length incl. the serve · 95% CI: cluster bootstrap by match`
  });

  const n = window.__anim["3.1-rally"].steps;
  ctx.track(p => setAnimPos("3.1-rally", p), [{ t: T + 0.9, v: 0 }, { t: T + 3.0, v: n - 1, ease: "power2.inOut" }]);

  const R = rail(stage, S, { x: S.rail.x, y: S.safe.chart.y0 + 30, w: S.rail.w });
  const notes = [
    R.add({ n: 1, color: S.role.server, head: `${first.bin} shots: server ${pct(first.server_rate, 0)}`, body: `Points decided by the serve or the return. ${pct(first.share_of_points, 0)} of all points end here.` }),
    R.add({ n: 2, color: S.role.server, head: `${last.bin} shots: server ${pct(last.server_rate, 0)}`, body: `Still ${edge(last)} over an even split; ${pct(last.share_of_points, 0)} of points last this long.` }),
    R.add({ n: 3, head: "The edge fades, never vanishes", body: `${edge(first)} → ${edge(last)} over 50 % from the shortest to the longest rallies.` })
  ];
  const cue = i => ctx.cues[i]?.start ?? T + 2.8 + i * 3;
  [cue(1) + 0.3, cue(2) + 0.1, cue(2) + 1.6].forEach((t, i) => fadeIn(tl, notes[i], t, { dur: 0.4, rise: 8 }));
  return { thumb: m.frame };
}
