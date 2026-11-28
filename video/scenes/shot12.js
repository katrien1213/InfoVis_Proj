// Shot 12 · 1:37–1:50 · Figure 1.1(a): raw → shrunk win rates (Chapter2_Vis/Chap1.1a_ShrinkAnim.js, slider
// "1.1a-shrink"). The raw cloud is explained first (subtitles 1–2, markers ① ②), then the dots slide onto the
// diagonal as subtitle 3 lands (TYPE A inside the shot: the title's "raw" swaps to "shrunk").
// Rail numbers come from minimax_shrink_states.json (readouts, kappa steps).

import { loadJSON } from "../../Shared_Vis/data.js";
import { setAnimPos, stageRect } from "../js/charts.js";
import { chartShot, CHAPTER1 } from "../js/scene.js";
import { rail, marker, markerIn, fadeIn, swapWord, ring, ringIn } from "../js/kit.js";

const DATA = "../Data/processed/ch2/minimax_shrink_states.json";

export async function build(tl, stage, ctx) {
  const { S } = ctx;
  const data = await loadJSON(DATA);
  const src = data.meta.sources.he;
  const kappas = src.kappa_steps["1"];
  const rd = g => data.readouts.find(r => r.source === "he" && r.serve_no === 1 && r.subset === "all" && r.gender === g);
  const all = rd("all"), men = rd("M"), women = rd("W");
  const last = kappas.length - 1;

  const { m, hdr, layer, T } = await chartShot(tl, stage, ctx, {
    kicker: CHAPTER1,
    titleHTML: `Win rates with T vs Wide, <span class="swap" data-swap="state"><span>raw</span><span>shrunk</span></span>, per server`,
    sub: "Figure 1.1(a) · Hawk-Eye first serves · men (left) and women (right)",
    file: "./Chapter2_Vis/Chap1.1a_ShrinkAnim.js", renderWidth: 1000, displayWidth: S.layout.chartRight - S.safe.content.x0,
    source: `Sample H · ${src.matches} matches (AO, RG singles) · ${src.period} · ${all.n_units} server × court units · first serves`
  });

  // Raw first; the shrink rides in with subtitle 3.
  const cue = i => ctx.cues[i]?.start ?? T + 2.4 + i * 2.65;
  const s0 = cue(2) - 0.9, s1 = s0 + 2.2;
  ctx.track(p => setAnimPos("1.1a-shrink", p), [{ t: s0, v: 0 }, { t: s1, v: last, ease: "power2.inOut" }]);
  swapWord(tl, hdr[0], "state", s0 + 0.2);

  // Anchors measured at rest (raw state): one large dot far from the diagonal, the diagonal, the readouts.
  setAnimPos("1.1a-shrink", 0);
  const svgs = [...m.chart.querySelectorAll(".anim-panels svg, .chart-plot svg")].filter(s => s.querySelector(".ref-tick"));
  const menSvg = svgs[0];
  const dots = [...menSvg.querySelectorAll("circle")].map(c => ({ c, r: +c.getAttribute("r"), cx: +c.getAttribute("cx"), cy: +c.getAttribute("cy") }));
  const diag = stageRect(menSvg.querySelector(".ref-tick"));
  // A big dot well off the diagonal (in SVG units the diagonal is y = x mirrored, so use the screen distance).
  const off = dots.filter(d => d.r >= 4).map(d => ({ ...d, s: stageRect(d.c) }))
    .map(d => ({ ...d, dist: Math.abs((d.s.cx - diag.x) / diag.w - (1 - (d.s.cy - diag.y) / diag.h)) }))
    .sort((a, b) => b.dist - a.dist)[0];
  const readouts = svgs.map(s => s.querySelector(".anim-readout")).filter(Boolean).map(stageRect);

  const m1 = off ? marker(layer, S, { x: off.s.cx + 18, y: off.s.cy - 18, n: 1 }) : null;
  const ring1 = off ? ring(layer, { cx: off.s.cx, cy: off.s.cy, r: off.s.w / 2 + 6, color: S.colors.ink, width: 1.6 }) : null;
  const m2 = marker(layer, S, { x: diag.x + diag.w * 0.86, y: diag.y + diag.h * 0.14 + 26, n: 2 });
  const m3 = marker(layer, S, { x: readouts[0].x - 20, y: readouts[0].cy, n: 3 });

  const R = rail(stage, S, { x: S.rail.x, y: S.safe.chart.y0 + 30, w: S.rail.w });
  const notes = [
    R.add({ n: 1, head: "One dot, one server", body: `A server on one side of the court (deuce or ad), first serves. Size = serves; filled = p < 0.05.` }),
    R.add({ n: 2, head: "The diagonal", body: "T and Wide win equally often: what equilibrium predicts." }),
    R.add({ n: 3, head: "Shrinkage", body: `Each rate is blended with the server's own average, as if up to <b>${Math.round(kappas[last])}</b> more serves had been played at it: small-sample noise goes, real differences stay.` }),
    R.add({ n: null, head: "Mean distance to the diagonal", body: `All ${all.n_units} units <b>${all.mean_dist_pp[0].toFixed(1)} → ${all.mean_dist_pp[last].toFixed(1)} pp</b> · men ${men.mean_dist_pp[0].toFixed(1)} → ${men.mean_dist_pp[last].toFixed(1)} · women ${women.mean_dist_pp[0].toFixed(1)} → ${women.mean_dist_pp[last].toFixed(1)}` })
  ];
  if (m1) { markerIn(tl, m1, cue(0)); ringIn(tl, ring1, cue(0)); }
  fadeIn(tl, notes[0], cue(0) + 0.1, { dur: 0.4, rise: 8 });
  markerIn(tl, m2, cue(1));
  fadeIn(tl, notes[1], cue(1) + 0.1, { dur: 0.4, rise: 8 });
  // The ringed dot is a raw-state anchor: it leaves as the cloud starts to move.
  if (ring1) tl.fromTo([ring1, m1], { opacity: 1 }, { opacity: 0, duration: 0.3, immediateRender: false }, s0);
  markerIn(tl, m3, s0 + 0.3);
  fadeIn(tl, notes[2], s0 + 0.4, { dur: 0.4, rise: 8 });
  fadeIn(tl, notes[3], s1 + 0.2, { dur: 0.4, rise: 8 });

  return { thumb: m.frame };
}
