// Shot 27 · Figure 4.3 with the role switch (brief §二.3). Site module Chapter4_Vis/Chap4.3_ReturnerAnim.js, slider
// "4.3-returner", steps naive → same match (step 1: +14 cm / 13 cm; the last step, same score, is a different
// comparison). The second slider (return contact by score) is cropped away.
// Role switch, video side, in place: the server panel (1) recedes to 0.2 (a paper layer at 0.8), the returner panels
// (2)–(3) grow out from their zero line (paper masks shrink away from it), and the corner tag goes SERVER → RETURNER.
// At the last subtitle panel (1) comes back. No causal wording anywhere (dose-response: he_bp_dose.json, n.s.).

import { loadJSON } from "../../Shared_Vis/data.js";
import { figureById } from "../../Shared_Vis/figures.js";
import { setAnimPos } from "../js/charts.js";
import { chartShot, CHAPTER4 } from "../js/scene.js";
import { rail, fadeIn, html, roleTag } from "../js/kit.js";

const cm = v => `${v < 0 ? "−" : "+"}${Math.round(Math.abs(v) * 100)} cm`;
const pp = v => `${v < 0 ? "−" : "+"}${Math.abs(v * 100).toFixed(1)} pp`;

export async function build(tl, stage, ctx) {
  const { S } = ctx;
  const D = "../Data/processed/ch4/";
  const [ret, dose, simp] = await Promise.all([loadJSON(`${D}he_bp_returner.json`), loadJSON(`${D}he_bp_dose.json`), loadJSON(`${D}he_serve_speed_simpson.json`)]);
  const r = (metric, mode = "paired") => ret.results.find(x => x.comparison === "bp" && x.gender === "all" && x.metric === metric && x.mode === mode);
  const speed = simp.cells.find(x => x.gender === "all" && x.serve_no === 1 && x.set === "all").paired;
  const fit = dose.fits.all;

  const { m, T } = await chartShot(tl, stage, ctx, {
    kicker: CHAPTER4, title: figureById("4.3").title,
    sub: "Figure 4.3 · break point minus the same players' other points, same match (Hawk-Eye)",
    file: "./Chapter4_Vis/Chap4.3_ReturnerAnim.js", renderWidth: 1000, displayWidth: S.layout.chartRight - S.safe.content.x0,
    crop: ".anim-block",
    source: `Sample H · ${ret.meta?.period ?? "2019–2021"} · first serves · 95% CI: cluster bootstrap by match · distances to scale in (2)`
  });

  ctx.track(p => setAnimPos("4.3-returner", p), [{ t: T + 0.9, v: 0 }, { t: T + 2.7, v: 1, ease: "power2.inOut" }]);

  // Regions from the site's own panel titles, in frame px.
  const fr = m.frame.getBoundingClientRect();
  const titles = [...m.chart.querySelectorAll("text.panel-title, .panel-title")];
  const at = re => titles.find(t => re.test(t.textContent));
  const y1 = at(/^\(1\)/), y2 = at(/^\(2\)/);
  const relY = el => el.getBoundingClientRect().top - fr.top;
  const top1 = relY(y1) - 6, top2 = relY(y2) - 8, bottom = parseFloat(m.frame.style.height);
  const zeroTick = [...m.chart.querySelectorAll("text")].filter(t => /^\+0 pp$/.test(t.textContent.trim())).pop();
  const x0 = zeroTick ? zeroTick.getBoundingClientRect().left + zeroTick.getBoundingClientRect().width / 2 - fr.left : fr.width / 2;
  const W = parseFloat(m.frame.style.width);
  const layer = (x, y, w, h, op, origin) => {
    const el = html(m.frame, "div", "");
    Object.assign(el.style, { position: "absolute", left: `${x}px`, top: `${y}px`, width: `${w}px`, height: `${h}px`, background: S.colors.paper, opacity: op, transformOrigin: origin, pointerEvents: "none" });
    return el;
  };
  const dim1 = layer(0, top1, W, top2 - top1, 0, "50% 50%");
  const maskL = layer(0, top2, x0, bottom - top2, 1, "0% 50%");
  const maskR = layer(x0, top2, W - x0, bottom - top2, 1, "100% 50%");

  const cue = i => ctx.cues[i]?.start ?? T + 5 + i * 2.8;
  const tSwitch = cue(1) - 0.6;
  // 1. SERVER: the returner panels are not shown yet.
  const tag = roleTag(stage, S, { x: S.rail.x, y: S.safe.chart.y0, text: "Server", color: S.role.server });
  fadeIn(tl, tag.el, T + 0.6, { dur: 0.3 });
  // 2. Switch: server recedes (0.5 s), returner grows from zero (1.0 s, power2.out), tag recolours.
  tl.fromTo(dim1, { opacity: 0 }, { opacity: 0.8, duration: S.motion.roleSwitch.dimDuration, ease: "power1.inOut", immediateRender: false }, tSwitch);
  tl.fromTo([maskL, maskR], { scaleX: 1 }, { scaleX: 0, duration: S.motion.roleSwitch.grow, ease: "power2.out", immediateRender: false }, tSwitch + 0.3);
  tag.set(tl, "Returner", S.role.returner, tSwitch);
  // 3. Last line: the server's free points — panel (1) comes back.
  tl.fromTo(dim1, { opacity: 0.8 }, { opacity: 0, duration: 0.5, ease: "power1.inOut", immediateRender: false }, cue(2));

  const R = rail(stage, S, { x: S.rail.x, y: S.safe.chart.y0 + 50, w: S.rail.w });
  const notes = [
    R.add({ n: 1, color: S.role.server, head: "The server: same choices", body: `First-serve speed, each server vs themselves: <b>${speed.mean_diff >= 0 ? "+" : "−"}${Math.abs(speed.mean_diff).toFixed(1)} km/h</b> (Figure 4.2); direction choices as in Chapter 1.` }),
    R.add({ n: 2, color: S.role.returner, head: "The returner: half a step back", body: `Return contact <b>${cm(r("contact_depth").diff)}</b> further behind the baseline; returns land <b>${cm(r("return_depth").diff).replace("+", "")}</b> shorter; returns in play ${pp(r("return_in").diff)}.` }),
    R.add({ n: 3, color: S.role.server, head: "The server's free points", body: `Aces <b>${pp(r("ace", "paired").diff)}</b> (naive ${pp(r("ace", "naive").diff)}); unreturned first serves <b>${pp(r("unret", "paired").diff)}</b> (naive ${pp(r("unret", "naive").diff)}).` }),
    R.add({ n: null, head: "Not a measured cause", body: `Returners who stepped back further did not take away more unreturned serves: ${fit.slope_per_10cm_pp >= 0 ? "+" : "−"}${Math.abs(fit.slope_per_10cm_pp).toFixed(2)} pp per 10 cm [${fit.slope_per_10cm_pp_ci.map(v => v.toFixed(2)).join(", ")}].` })
  ];
  [cue(0) + 0.2, tSwitch + 0.8, cue(2) + 0.3, cue(2) + 1.4].forEach((t, i) => fadeIn(tl, notes[i], t, { dur: 0.4, rise: 8 }));
  return { thumb: m.frame };
}
