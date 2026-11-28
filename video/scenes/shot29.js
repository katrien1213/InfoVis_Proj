// Shot 29 · Figure 5.1, the tilting chessboard (Chapter5_Vis/Chap5.1_TiltedBoard.js, range input step 0.01): the
// board starts flat (choices), then tilts — the serve, skill, break points — one tilt per subtitle. Gauges and the
// site's step caption stay (cropped below the caption). Rail values: conclusion_ledger.json rows (same match).

import { loadJSON } from "../../Shared_Vis/data.js";
import { figureById } from "../../Shared_Vis/figures.js";
import { setRangeValue } from "../js/charts.js";
import { chartShot, FINALE } from "../js/scene.js";
import { rail, fadeIn } from "../js/kit.js";

const pp = v => `${v < 0 ? "−" : "+"}${Math.abs(v).toFixed(1)}`;

export async function build(tl, stage, ctx) {
  const { S } = ctx;
  const data = await loadJSON("../Data/processed/ch5/conclusion_ledger.json");
  const row = id => { const e = data.rows.find(r => r.id === id).estimates.same_match; return e?.value ?? e; };

  const { m, T } = await chartShot(tl, stage, ctx, {
    kicker: FINALE, title: figureById("5.1").title,
    sub: `Figure 5.1 · schematic: 1 pp of edge = ${data.board.deg_per_pp}° of tilt toward the side it favours`,
    file: "./Chapter5_Vis/Chap5.1_TiltedBoard.js", renderWidth: 1100, displayWidth: S.layout.chartRight - S.safe.content.x0,
    crop: ".board-caption",
    source: "Angles show the direction and rough size of each effect, not a measurement · values from the ledger (Figure 5.2)"
  });

  // One tilt per subtitle: serve (1), skill (2), break points (3).
  const cue = i => ctx.cues[i]?.start ?? T + 1.2 + i * 3;
  const keys = [{ t: T + 0.2, v: 0 }];
  [1, 2, 3].forEach(i => keys.push({ t: cue(i - 1) + 0.2, v: i - 1 }, { t: cue(i - 1) + 1.6, v: i, ease: "power2.inOut" }));
  ctx.track(v => setRangeValue(m.chart, v), keys);

  const R = rail(stage, S, { x: S.rail.x, y: S.safe.chart.y0 + 30, w: S.rail.w });
  const notes = [
    R.add({ n: 1, color: S.role.server, head: "The serve", body: `<b>${pp(row("structure_2_1b"))} pp</b> for the server, on every point.` }),
    R.add({ n: 2, color: S.role.server, head: "Skill", body: `<b>${pp(row("skill_3_1a"))} pp</b> for the top 10 over players outside the top 100.` }),
    R.add({ n: 3, color: S.role.returner, head: "Break points", body: `The server gives back <b>${pp(row("pressure_4_2d"))} pp</b> within the same match; the returner has stepped back.` })
  ];
  [0, 1, 2].forEach(i => fadeIn(tl, notes[i], cue(i) + 1.4, { dur: 0.4, rise: 8 }));
  return { thumb: m.frame };
}
