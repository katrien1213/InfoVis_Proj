// Shot 16 · 2:20–2:35 · Figure 1.2: can opponents exploit the over-switching? (Chapter2_Vis/Chap2.1e_RepeatSwitch.js,
// static). Panel (a) — repeat − switch, one dot with its CI inside the grey shuffled-direction band — is the subject;
// panels (b)–(d) recede to 0.3. The rail gives both samples' estimates (mcp/he_repeat_switch.json groups[0].effect,
// null band q025–q975); the last subtitle lands with a ring on the CI's upper end.

import { loadJSON } from "../../Shared_Vis/data.js";
import { stageRect } from "../js/charts.js";
import { chartShot, CHAPTER1 } from "../js/scene.js";
import { rail, fadeIn, tween, ring, ringIn, callout, calloutIn } from "../js/kit.js";
import { figureById } from "../../Shared_Vis/figures.js";

const FILES = { M: "../Data/processed/ch2/mcp_repeat_switch.json", H: "../Data/processed/ch2/he_repeat_switch.json" };
const sgn = v => `${v >= 0 ? "+" : "−"}${Math.abs(v * 100).toFixed(1)}`;

export async function build(tl, stage, ctx) {
  const { S } = ctx;
  const [mcp, he] = await Promise.all([loadJSON(FILES.M), loadJSON(FILES.H)]);
  const eM = mcp.groups.find(g => g.gender === "all" && g.subset === "all"), eH = he.groups.find(g => g.gender === "all" && g.subset === "all");
  const fmtCI = e => `${sgn(e.effect.diff)} pp [${sgn(e.effect.ci[0])}, ${sgn(e.effect.ci[1])}]`;

  const { m, layer, T } = await chartShot(tl, stage, ctx, {
    kicker: CHAPTER1, title: figureById("1.2").title,
    sub: "Figure 1.2 · first-serve points won after repeating the last direction, minus after switching",
    file: "./Chapter2_Vis/Chap2.1e_RepeatSwitch.js", renderWidth: 1000, displayWidth: S.layout.chartRight - S.safe.content.x0,
    source: `Sample M · ${mcp.meta.matches} matches · ${mcp.meta.period} · ${eM.effect.n_pairs.toLocaleString("en")} serve pairs · 95% CI: cluster bootstrap by match`
  });

  // Focus: panel (a) only; (b)–(d) recede.
  const plots = [...m.chart.querySelectorAll(":scope > .chart-plot")];
  if (plots.length > 1) tween(tl, plots.slice(1), { opacity: 1 }, { opacity: S.motion.focus.dim }, T + 0.9, S.motion.focus.duration);

  // Anchors in panel (a): the estimate dot (largest hollow circle) and its CI line.
  const a = plots[0];
  const dot = [...a.querySelectorAll("circle")].sort((p, q) => +q.getAttribute("r") - +p.getAttribute("r"))[0];
  const ci = [...a.querySelectorAll("line")].sort((p, q) => +q.getAttribute("stroke-width") - +p.getAttribute("stroke-width"))[0];
  const cue = i => ctx.cues[i]?.start ?? T + 3 + i * 2.65;

  if (dot) ringIn(tl, ring(layer, { ...(r => ({ cx: r.cx, cy: r.cy, r: r.w / 2 + 8 }))(stageRect(dot)), color: S.role.server, width: 2 }), cue(1));
  if (ci) {
    const r = stageRect(ci);
    const c = callout(layer, stage, S, { anchor: { x: r.x + r.w, y: r.cy }, labelAt: { x: r.x + r.w + 18, y: r.cy - 22 }, size: 18,
      html: `upper end <b>${sgn(eM.effect.ci[1])} pp</b>:<br>a bigger edge is ruled out` });
    calloutIn(tl, S, c, cue(2) + 0.1);
  }

  const R = rail(stage, S, { x: S.rail.x, y: S.safe.chart.y0 + 30, w: S.rail.w });
  const notes = [
    R.add({ n: 1, head: "Charted matches (M)", body: `Repeat − switch: <b>${fmtCI(eM)}</b>` }),
    R.add({ n: 2, head: "Hawk-Eye (H)", body: `<b>${fmtCI(eH)}</b>. Opposite sign, same verdict: no edge.` }),
    R.add({ n: 3, head: "The grey band", body: `What shuffling the directions produces by chance (2.5–97.5%: ${sgn(eM.null.q025)} to ${sgn(eM.null.q975)} pp). The estimate sits inside it.` })
  ];
  [cue(1) + 0.2, cue(1) + 1.2, cue(2) + 0.6].forEach((t, i) => fadeIn(tl, notes[i], t, { dur: 0.4, rise: 8 }));

  return { thumb: m.frame };
}
