// Shot 13 · 1:50–2:00 · Figure 1.1(b): real payoffs → shuffled payoffs (Chapter2_Vis/Chap1.1b_ShuffleAnim.js,
// slider "1.1b-shuffle", default split view). The script's numbers (8.5 → 8.3) are the men's: the men's panel stays
// in focus and the women's recedes (opacity 0.3). 8.5 is the site's own readout; 8.3 is the mean over 1,000 shuffles
// (minimax_shuffle_states.json gap_mean_null_1000), the dashed line in the gap strip; the callout points at it.

import { loadJSON } from "../../Shared_Vis/data.js";
import { setAnimPos, stageRect } from "../js/charts.js";
import { chartShot, CHAPTER1 } from "../js/scene.js";
import { callout, calloutIn, tween, swapWord, pulseRect } from "../js/kit.js";

const DATA = "../Data/processed/ch2/minimax_shuffle_states.json";

export async function build(tl, stage, ctx) {
  const { S } = ctx;
  const data = await loadJSON(DATA);
  const grp = g => data.groups.find(x => x.source === "he" && x.serve_no === 1 && x.subset === "all" && x.gender === g);
  const men = grp("M");
  const src = data.meta.sources.he;

  const { m, hdr, layer, T } = await chartShot(tl, stage, ctx, {
    kicker: CHAPTER1,
    titleHTML: `T vs Wide gaps with <span class="swap" data-swap="pay"><span>real</span><span>shuffled</span></span> payoffs`,
    sub: "Figure 1.1(b) · top: p values of the T-vs-Wide test · bottom: each server's gap · men in focus",
    file: "./Chapter2_Vis/Chap1.1b_ShuffleAnim.js", x: S.safe.content.x0 + 8, renderWidth: 1000, displayWidth: S.safe.content.x1 - S.safe.content.x0 - 8,
    source: `Sample H · ${src.matches} matches · ${src.period} · first serves · shuffle = who won each point permuted within each server (seed 42)`
  });

  const panels = [...m.chart.querySelectorAll(".anim-panels > *")];
  const [menP, womenP] = panels;
  if (womenP) tween(tl, womenP, { opacity: 1 }, { opacity: S.motion.focus.dim }, T + 0.9, S.motion.focus.duration);

  const p0 = T + 1.1, p1 = p0 + 1.6;
  ctx.track(p => setAnimPos("1.1b-shuffle", p), [{ t: p0, v: 0 }, { t: p1, v: 1, ease: "power2.inOut" }]);
  swapWord(tl, hdr[0], "pay", p0 + 0.2);

  // Anchors in the men's panel: the readout "mean gap", and the dashed 1,000-shuffle line in the gap strip.
  setAnimPos("1.1b-shuffle", 0);
  const texts = [...menP.querySelectorAll("text")];
  const gapRead = texts.find(t => /^mean gap:/.test(t.textContent));
  const pRead = texts.find(t => /^p < 0\.05:/.test(t.textContent));
  const nullLine = [...menP.querySelectorAll("line")].find(l => l.getAttribute("stroke-dasharray") === "4 3" && l.getAttribute("stroke-width") === "1.5");
  const cue = i => ctx.cues[i]?.start ?? T + 2.1 + i * 2.65;

  if (gapRead) pulseRect(tl, S, layer, stageRect(gapRead), S.colors.ink, cue(0) + 0.2, gapRead);
  if (nullLine) {
    const r = stageRect(nullLine);
    const c = callout(layer, stage, S, { anchor: { x: r.cx, y: r.cy },
      labelAt: { x: r.cx + 300, y: r.cy - 14 }, html: `<b>${(men.gap_mean_null_1000 * 100).toFixed(1)} pp</b>: mean gap over 1,000 shuffles` });
    calloutIn(tl, S, c, cue(1) + 0.1);
  }
  if (pRead) {
    const r = stageRect(pRead);
    const note = callout(layer, stage, S, { anchor: { x: r.x - 8, y: r.cy }, labelAt: { x: r.x - 470, y: r.y - 4 },
      text: "share of servers with p < 0.05: chance alone gives 5%", size: 18 });
    calloutIn(tl, S, note, p1 + 0.3);
  }

  return { thumb: m.frame };
}
