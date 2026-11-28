// Shot 23 · Figure 3.4, upset winners vs typical winners (Chapter3_Vis/Chap3.2a_UpsetDotplot.js, static).
// The script's picture ("every dot inside the grey band") does not hold: several indicators fall outside ±2 pp
// (PLAN §3.6). What holds for all 14 is that none survives the Holm correction — the rail says exactly that, with the
// counts computed from upset_dotplot.json (scope all, gender all, delta_ref).

import { loadJSON } from "../../Shared_Vis/data.js";
import { figureById } from "../../Shared_Vis/figures.js";
import { chartShot, CHAPTER3 } from "../js/scene.js";
import { rail, fadeIn } from "../js/kit.js";

const sg = v => `${v < 0 ? "−" : "+"}${Math.abs(v).toFixed(1)}`;

export async function build(tl, stage, ctx) {
  const { S } = ctx;
  const data = await loadJSON("../Data/processed/ch3/upset_dotplot.json");
  const rows = data.rows.filter(r => r.gender === "all" && r.scope === "all");
  const lab = k => data.indicators.find(i => i.key === k)?.label ?? k;
  const band = 2;
  const inside = rows.filter(r => Math.abs(r.delta_ref.mean) <= band);
  const outside = rows.filter(r => Math.abs(r.delta_ref.mean) > band).sort((a, b) => a.delta_ref.mean - b.delta_ref.mean);
  const minHolm = Math.min(...rows.map(r => r.delta_ref.p_holm));
  const g = data.meta.groups["all|all"];

  const { m, T } = await chartShot(tl, stage, ctx, {
    kicker: CHAPTER3, title: figureById("3.4").title,
    sub: "Figure 3.4 · upset winners minus winners of evenly ranked matches, 14 indicators (pp)",
    file: "./Chapter3_Vis/Chap3.2a_UpsetDotplot.js", renderWidth: 1000, displayWidth: S.layout.chartRight - S.safe.content.x0,
    source: `Sample M · ${data.meta.period} · ${g.upset} upsets (rank gap ≥ ${data.meta.gap_threshold}) vs ${g.reference} evenly ranked matches · 95% CI: bootstrap by match`
  });

  const R = rail(stage, S, { x: S.rail.x, y: S.safe.chart.y0 + 30, w: S.rail.w });
  const notes = [
    R.add({ n: 1, head: `${g.upset} upsets`, body: `Underdog won with a rank gap of at least ${data.meta.gap_threshold}; compared with ${g.reference} matches between evenly ranked players.` }),
    R.add({ n: 2, head: `${inside.length} of ${rows.length} inside ±${band} pp`, body: `Outside: ${outside.map(r => `${lab(r.indicator).toLowerCase()} ${sg(r.delta_ref.mean)}`).join(", ")}.` }),
    R.add({ n: 3, head: "None survives correction", body: `Holm-adjusted over ${rows.length} indicators, the smallest p is <b>${minHolm.toFixed(2)}</b>.` })
  ];
  [T + 0.7, T + 1.3, T + 2.6].forEach((t, i) => fadeIn(tl, notes[i], t, { dur: 0.4, rise: 8 }));
  return { thumb: m.frame };
}
