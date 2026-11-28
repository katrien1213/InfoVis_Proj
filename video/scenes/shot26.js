// Shot 26 · Figure 4.1, naive → same player-match (Chapter4_Vis/Chap4.1_DecompAnim.js, slider "4.1-decomp",
// steps 0 → 1; the last step, same score, is not part of this sentence). The "points won" row slides toward zero and
// leaves its ghost. Beside the chart, the brief's number comparison: −3.5 struck through, arrow, counter to −1.0,
// then the label. Values: mcp_bp_decomp.json levels_summary (metric "Points won": pooled.diff → paired.diff).

import { loadJSON } from "../../Shared_Vis/data.js";
import { figureById } from "../../Shared_Vis/figures.js";
import { setAnimPos } from "../js/charts.js";
import { chartShot, CHAPTER4 } from "../js/scene.js";
import { compareReveal, swapWord, fadeIn, label } from "../js/kit.js";

const pp = v => `${v < 0 ? "−" : "+"}${Math.abs(v).toFixed(1)}`;

export async function build(tl, stage, ctx) {
  const { S } = ctx;
  const data = await loadJSON("../Data/processed/ch4/mcp_bp_decomp.json");
  const won = data.levels_summary.find(r => /^points won$/i.test(r.label)) ?? data.levels_summary.find(r => r.metric === "won");
  const from = won.pooled.diff * 100, to = won.paired.diff * 100;

  const { m, hdr, T } = await chartShot(tl, stage, ctx, {
    kicker: CHAPTER4,
    titleHTML: `The break-point gap, <span class="swap" data-swap="c"><span>all serves</span><span>same server, same match</span></span>`,
    sub: "Figure 4.1 · break point minus other service points, nine serve metrics (pp; filled = CI excludes 0)",
    file: "./Chapter4_Vis/Chap4.1_DecompAnim.js", renderWidth: 1000, displayWidth: 1190,
    source: `Sample M · ${data.meta.matches} matches · ${data.meta.period} · ${data.meta.service_points.toLocaleString("en")} service points · 95% CI: cluster bootstrap by match`
  });

  const p0 = T + 0.9, p1 = T + 2.7;
  ctx.track(p => setAnimPos("4.1-decomp", p), [{ t: p0, v: 0 }, { t: p1, v: 1, ease: "power2.inOut" }]);
  swapWord(tl, hdr[0], "c", p0 + 0.2);

  const x = 64 + 1190 + 50;
  const k = label(stage, { x, y: S.safe.chart.y0 + 150, size: S.type.kicker, cls: "caps semi", color: S.colors.ink2, text: "Server's points won on break points" });
  fadeIn(tl, k, T + 0.8, { dur: 0.3 });
  compareReveal(tl, stage, S, { x, y: S.safe.chart.y0 + 190, from, to, fmt: v => pp(v), unit: "", color: S.role.pressure,
    label: "pp · each server vs themselves, same match", at: p1 - 0.2 });
  return { thumb: m.frame };
}
