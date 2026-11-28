// Shot 25 · Figure 4.2, Simpson's paradox (Chapter4_Vis/Chap4.2_SimpsonAnim.js, slider "4.2-simpson", canvas):
// (1) pooled: one line drops 174 → 171 km/h; (2) three speed thirds, each flat or rising; (3) every server against
// themselves: +0.7 km/h. The site's readout is pulsed at (1) and (3); the rail explains the paradox with
// he_serve_speed_simpson.json (cells[gender all, serve 1, set all]: pooled, tiers, paired).

import { loadJSON } from "../../Shared_Vis/data.js";
import { figureById } from "../../Shared_Vis/figures.js";
import { pct } from "../../Shared_Vis/format.js";
import { setAnimPos, stageRect } from "../js/charts.js";
import { chartShot, CHAPTER4 } from "../js/scene.js";
import { rail, fadeIn, swapWord, pulseRect } from "../js/kit.js";

const kmh = v => `${v < 0 ? "−" : "+"}${Math.abs(v).toFixed(1)} km/h`;
const NAME = { slow: "slowest", mid: "middle", fast: "fastest" };

export async function build(tl, stage, ctx) {
  const { S } = ctx;
  const data = await loadJSON("../Data/processed/ch4/he_serve_speed_simpson.json");
  const c = data.cells.find(x => x.gender === "all" && x.serve_no === 1 && x.set === "all");
  const slow = c.tiers.find(t => t.tier === "slow");

  const { m, hdr, layer, T } = await chartShot(tl, stage, ctx, {
    kicker: CHAPTER4,
    titleHTML: `Serve speed on break points, <span class="swap" data-swap="s"><span>pooled</span><span>each server vs themselves</span></span>`,
    sub: "Figure 4.2 · median first-serve speed, regular points → break points",
    file: "./Chapter4_Vis/Chap4.2_SimpsonAnim.js", renderWidth: 1000, displayWidth: S.layout.chartRight - S.safe.content.x0,
    source: `Sample H · ${data.meta.matches} matches · ${data.meta.period} · first serves · ${c.n_players_drawn} servers with ≥ 10 break-point serves · CI: bootstrap by player`
  });

  const cue = i => ctx.cues[i]?.start ?? T + 2.4 + i * 3;
  const s1 = cue(0) + 2.6, s2 = s1 + 1.8;
  ctx.track(p => setAnimPos("4.2-simpson", p), [{ t: s1, v: 0 }, { t: s1 + 1.4, v: 1, ease: "power2.inOut" }, { t: s2, v: 1 }, { t: s2 + 1.4, v: 2, ease: "power2.inOut" }]);
  swapWord(tl, hdr[0], "s", s2 + 0.2);

  // The site's big readout ("Pooled: −3.0 km/h" → "Each server: +0.7 km/h"), pulsed at each end state.
  setAnimPos("4.2-simpson", 0);
  const read = [...m.chart.querySelectorAll("text")].find(t => /^Pooled:/.test(t.textContent));
  if (read) {
    pulseRect(tl, S, layer, stageRect(read), S.role.pressure, cue(0) + 0.2, read);
    pulseRect(tl, S, layer, stageRect(read), S.role.server, s2 + 1.6, read);
  }

  const R = rail(stage, S, { x: S.rail.x, y: S.safe.chart.y0 + 20, w: S.rail.w });
  const notes = [
    R.add({ n: 1, color: S.role.pressure, head: "Pooled: slower", body: `Median first serve ${c.pooled.reg.toFixed(0)} → <b>${c.pooled.bp.toFixed(0)} km/h</b> on break points.` }),
    R.add({ n: 2, head: "Within every speed third: not slower", body: c.tiers.map(t => `${NAME[t.tier]} ${kmh(t.mean_diff)}`).join(" · ") }),
    R.add({ n: 3, color: S.role.server, head: `Each server: ${kmh(c.paired.mean_diff)}`, body: `[${kmh(c.paired.ci[0]).replace(" km/h", "")}, ${kmh(c.paired.ci[1])}] · ${c.paired.n_players} servers against themselves.` }),
    R.add({ n: 4, head: "Why the pooled line drops", body: `The slowest third serves <b>${pct(slow.share_bp, 0)}</b> of break-point serves but ${pct(slow.share_reg, 0)} of regular ones: slower servers face more break points.` })
  ];
  [cue(0) + 0.3, s1 + 1.0, s2 + 1.4, cue(2) + 0.2].forEach((t, i) => fadeIn(tl, notes[i], t, { dur: 0.4, rise: 8 }));
  return { thumb: m.frame };
}
