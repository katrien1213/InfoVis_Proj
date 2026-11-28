// Shot 20 · Figure 2.3, raw → controlling for both players' ranks (Chapter2_Vis/Chap2.3_DiversityAnim.js, slider
// "2.3-diversity"): the fit line flattens; the site's r readout updates. Then the stage drops to black for the
// chapter takeaway (ON SCREEN). Rail numbers: diversity_states.json stats (raw vs controlled r with CI, n).

import { loadJSON } from "../../Shared_Vis/data.js";
import { setAnimPos } from "../js/charts.js";
import { chartShot, CHAPTER2 } from "../js/scene.js";
import { rail, fadeIn, tween, swapWord, label } from "../js/kit.js";
import { bgTo } from "../js/transitions.js";

const r2 = v => `${v < 0 ? "−" : "+"}${Math.abs(v).toFixed(2)}`;

export async function build(tl, stage, ctx) {
  const { S, onscreen } = ctx;
  const data = await loadJSON("../Data/processed/ch2/diversity_states.json");
  const st = view => data.stats.find(s => s.gender === "all" && s.view === view);
  const raw = st("raw"), ctl = data.stats.find(s => s.gender === "all" && s.view !== "raw");

  const { m, hdr, T } = await chartShot(tl, stage, ctx, {
    kicker: CHAPTER2,
    titleHTML: `Variety and points won, <span class="swap" data-swap="v"><span>raw</span><span>accounting for who played whom</span></span>`,
    sub: "Figure 2.3 · one dot per player-match: shot-variety index vs share of points won",
    file: "./Chapter2_Vis/Chap2.3_DiversityAnim.js", renderWidth: 1000, displayWidth: S.layout.chartRight - S.safe.content.x0,
    source: `Sample M · ${data.meta.period} · ${raw.n.toLocaleString("en")} player-matches · control: both players' ranks (OLS residuals) · r with 95% bootstrap CI`
  });

  const p0 = T + 0.9, p1 = T + 2.7;
  ctx.track(p => setAnimPos("2.3-diversity", p), [{ t: p0, v: 0 }, { t: p1, v: 1, ease: "power2.inOut" }]);
  swapWord(tl, hdr[0], "v", p0 + 0.2);

  const R = rail(stage, S, { x: S.rail.x, y: S.safe.chart.y0 + 40, w: S.rail.w });
  const notes = [
    R.add({ n: 1, head: "Raw", body: `More varied players win slightly fewer points: r = <b>${r2(raw.r)}</b> [${r2(raw.r_ci[0])}, ${r2(raw.r_ci[1])}].` }),
    R.add({ n: 2, head: "Who played whom", body: `With both players' ranks held fixed: r = <b>${r2(ctl.r)}</b> [${r2(ctl.r_ci[0])}, ${r2(ctl.r_ci[1])}]. The link disappears.` })
  ];
  fadeIn(tl, notes[0], T + 0.5, { dur: 0.4, rise: 8 });
  fadeIn(tl, notes[1], p1 + 0.1, { dur: 0.4, rise: 8 });

  // Chapter takeaway on black.
  // The container (and any pinned thumbnails) fade at shot.darkAt via planExits; the card lives outside it.
  const tCard = ctx.shot.start + ctx.shot.darkAt;
  bgTo(tl, S.colors.paper, S.colors.dark, tCard, 0.5);
  const line = label(stage.parentElement, { x: 960, y: 470, align: "center", size: 56, cls: "light", color: S.colors.onDark,
    text: onscreen.find(t => /priced in/i.test(t)) ?? "Every visible edge is already priced in." });
  line.dataset.owner = "shot20";
  fadeIn(tl, line, tCard + 0.5, { dur: 0.6, rise: 12 });
  tween(tl, line, { autoAlpha: 1 }, { autoAlpha: 0 }, ctx.shot.end - 0.55, 0.4, "power1.inOut");
  return { thumb: m.frame };
}
