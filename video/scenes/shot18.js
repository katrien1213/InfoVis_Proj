// Shot 18 · Chapter 2 card, then Figure 2.1's angle animation (Chapter1_Vis/Chap2.1_AngleAnim.js, slider
// "2.1-angle", canvas contact cloud). The rail separates the two width measures so the subtitle's "1.7 metres" has
// a visible source (PLAN §3.5): the slider's extreme 2° bins (angle_states.json cells: 2.3 → 4.8 m) and the widest
// vs straightest fifth (he_angle_bins.json rows: 2.1 → 3.8 m, +1.7 m). Points-won and own-error lines are the site's.

import { loadJSON } from "../../Shared_Vis/data.js";
import { CHAPTERS, figureById } from "../../Shared_Vis/figures.js";
import { pct } from "../../Shared_Vis/format.js";
import { setAnimPos } from "../js/charts.js";
import { chartShot, CHAPTER2 } from "../js/scene.js";
import { rail, fadeIn } from "../js/kit.js";
import { chapterOpen } from "../js/transitions.js";

export async function build(tl, stage, ctx) {
  const { S, shot } = ctx;
  const [st, bins] = await Promise.all([loadJSON("../Data/processed/ch1/angle_states.json"), loadJSON("../Data/processed/ch1/he_angle_bins.json")]);
  const cells = st.cells.filter(c => c.gender === "all").sort((a, b) => a.bin - b.bin);
  const first = cells[0], last = cells[cells.length - 1];
  const q = bins.rows.filter(r => r.gender === "all" && r.surface === "all" && r.band === "all").sort((a, b) => a.bin_index - b.bin_index);
  const q0 = q[0], q4 = q[q.length - 1];

  const ch = CHAPTERS.find(c => c.id === 2);
  const at = chapterOpen(tl, S, stage, { number: "2", title: ch.title }, shot.start) - shot.start;

  const { m, T } = await chartShot(tl, stage, ctx, { at,
    kicker: CHAPTER2, title: figureById("2.1").title.replace(/, but.*/, ""),
    sub: "Figure 2.1 · rally shots by angle: where the opponent hits the next ball (left), what happens to the point (right)",
    file: "./Chapter1_Vis/Chap2.1_AngleAnim.js", renderWidth: 1000, displayWidth: S.layout.chartRight - S.safe.content.x0,
    source: `Sample H · ${st.meta.matches} matches · ${st.meta.period} · ${(st.meta.shots).toLocaleString("en")} rally shots (serves excluded) · 2° angle bins`
  });

  const n = window.__anim["2.1-angle"].steps;
  const a0 = T + 0.9, a1 = T + 3.2;
  ctx.track(p => setAnimPos("2.1-angle", p), [{ t: a0, v: 0 }, { t: a1, v: n - 1, ease: "power2.inOut" }]);

  const R = rail(stage, S, { x: S.rail.x, y: S.safe.chart.y0 + 20, w: S.rail.w });
  const notes = [
    R.add({ n: 1, head: "Wider angle, wider opponent", body: `Straightest bin <b>${first.median_from_centre_m.toFixed(1)} m</b> from the centre → widest <b>${last.median_from_centre_m.toFixed(1)} m</b>. Widest fifth vs straightest fifth: ${q0.mean_opp_from_centre_m.toFixed(1)} → ${q4.mean_opp_from_centre_m.toFixed(1)} m, <b>+${(q4.mean_opp_from_centre_m - q0.mean_opp_from_centre_m).toFixed(1)} m</b>.` }),
    R.add({ n: 2, head: "Points won barely move", body: `${pct(first.won_rate, 1)} at the straightest bin, ${pct(last.won_rate, 1)} at the widest.` }),
    R.add({ n: 3, head: "Own errors climb", body: `Hitter's shot out or in the net: <b>${pct(first.own_error_rate, 0)} → ${pct(last.own_error_rate, 0)}</b>.` })
  ];
  const cue = i => ctx.cues[i]?.start ?? T + 3 + i * 2.7;
  [cue(0) + 0.2, cue(1) + 0.2, cue(3) - 0.4].forEach((t, i) => fadeIn(tl, notes[i], t, { dur: 0.4, rise: 8 }));
  return { thumb: m.frame };
}
