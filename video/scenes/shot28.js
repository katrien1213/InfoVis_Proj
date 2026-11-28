// Shot 28 · Finale card, then Figure 5.2, the ledger (Chapter5_Vis/Chap5.2_LedgerForest.js): every test on one
// ruler. The ledger is too tall to show whole at a readable size, so it sits in a clipped window at ~1.5× (site text
// ≥ 15 px) and the window pans, scrollytelling style: first the choices (all on zero), then down to the serve, skill
// and break-point rows while the level moves Naive → Same score (range input, step 0.01) as the script says.
// Light server-blue bands mark the serve and skill groups. Rail values: conclusion_ledger.json rows.

import { loadJSON } from "../../Shared_Vis/data.js";
import { CHAPTERS, figureById } from "../../Shared_Vis/figures.js";
import { mountChart, setRangeValue, cropTo } from "../js/charts.js";
import { header, headerIn, html, rail, fadeIn, tween, sourceTag } from "../js/kit.js";
import { chapterOpen } from "../js/transitions.js";
import { FINALE } from "../js/scene.js";

const pp = v => `${v < 0 ? "−" : "+"}${Math.abs(v).toFixed(1)}`;

export async function build(tl, stage, ctx) {
  const { S, shot } = ctx;
  const data = await loadJSON("../Data/processed/ch5/conclusion_ledger.json");
  // estimates.{naive, same_match, same_score} are { value, ci, … }: unwrap to values.
  const row = id => Object.fromEntries(Object.entries(data.rows.find(r => r.id === id).estimates).map(([k, v]) => [k, v?.value ?? v]));
  const choicePP = data.rows.filter(r => r.group === "choice" && r.unit === "pp").map(r => r.estimates.same_score?.value ?? r.estimates.same_score);

  const ch = CHAPTERS.find(c => c.id === 5);
  const T = chapterOpen(tl, S, stage, { number: "5", title: ch.title }, shot.start);
  const hdr = header(stage, S, { kicker: FINALE, title: "Every test on one ruler",
    sub: `Figure ${figureById("5.2").id} · each finding as an effect with its 95% CI, from naive to like-with-like comparisons` });
  headerIn(tl, S, hdr, T + 0.3);

  // Window over the chart column; the ledger is rendered narrow and shown at ~1.5×.
  const x0 = S.safe.content.x0, y0 = S.safe.chart.y0, W = S.layout.chartRight - x0, H = S.safe.chart.y1 - y0 - 24;
  const win = html(stage, "div", "");
  Object.assign(win.style, { position: "absolute", left: `${x0}px`, top: `${y0}px`, width: `${W}px`, height: `${H}px`, overflow: "hidden" });
  const m = await mountChart(win, { file: "./Chapter5_Vis/Chap5.2_LedgerForest.js", x: 0, y: 0, renderWidth: 900, displayWidth: W });
  const forest = [...m.chart.querySelectorAll("svg")].sort((a, b) => b.getBoundingClientRect().height - a.getBoundingClientRect().height)[0];
  cropTo(m, forest);
  window.gsap.set(m.frame, { autoAlpha: 1 });
  window.gsap.set(win, { autoAlpha: 0 });
  fadeIn(tl, win, T + 0.4, { dur: S.motion.chartIn.duration, rise: 16 });

  // Frame-relative positions of the group headings (to pan to them and to band them).
  const fr = m.frame.getBoundingClientRect();
  const texts = [...forest.querySelectorAll("text")];
  const headY = s => { const t = texts.find(x => x.textContent.trim() === s); return t ? t.getBoundingClientRect().top - fr.top : null; };
  const yServe = headY("Structure: the serve"), ySkill = headY("Execution: skill"), yPress = headY("Pressure: break points");
  const panTo = Math.max(0, Math.min(m.height - H, (yServe ?? 0) - 40));

  const cue = i => ctx.cues[i]?.start ?? T + 2.8 + i * 2.7;
  const tPan = cue(0) + 1.2;
  tween(tl, m.frame, { y: 0 }, { y: -panTo }, tPan, 1.0, "power2.inOut");
  const last = +m.chart.querySelector("input[type=range]").max;
  ctx.track(v => setRangeValue(m.chart, v), [{ t: tPan + 0.6, v: 0 }, { t: tPan + 2.8, v: last, ease: "power2.inOut" }]);

  // Bands inside the frame, so they pan with the rows.
  const band = (a, b) => {
    if (a == null || b == null) return null;
    const el = html(m.frame, "div", "");
    Object.assign(el.style, { position: "absolute", left: "0px", top: `${a - 6}px`, width: `${W}px`, height: `${b - a - 2}px`, background: S.role.server, opacity: 0, pointerEvents: "none" });
    return el;
  };
  [band(yServe, ySkill), band(ySkill, yPress)].filter(Boolean).forEach(b => tween(tl, b, { opacity: 0 }, { opacity: 0.1 }, cue(1) + 0.4, 0.4));

  const R = rail(stage, S, { x: S.rail.x, y: S.safe.chart.y0 + 30, w: S.rail.w });
  const notes = [
    R.add({ n: 1, head: "Choices sit on zero", body: `Tactical choices: ${pp(Math.min(...choicePP))} to ${pp(Math.max(...choicePP))} pp; variety r = ${row("choice_2_2c").same_score.toFixed(2)}.` }),
    R.add({ n: 2, color: S.role.server, head: "The serve", body: `Server's points won above 50 %: <b>${pp(row("structure_2_1b").same_score)} pp</b>; still ${pp(row("structure_2_1b_11").same_score)} pp in rallies of 11+ shots.` }),
    R.add({ n: 3, color: S.role.server, head: "Skill", body: `Top 10 vs outside the top 100: <b>${pp(row("skill_3_1a").same_score)} pp</b> of points won.` }),
    R.add({ n: 4, color: S.role.pressure, head: "Break points shrink", body: `Charted: naive ${pp(row("pressure_4_2b").naive)} → same match ${pp(row("pressure_4_2b").same_match)} pp. Speed: ${pp(row("note_4_2c_speed").naive)} → ${pp(row("note_4_2c_speed").same_match)} km/h.` })
  ];
  [cue(0) + 0.2, cue(1) + 0.3, cue(1) + 1.0, cue(1) + 1.8].forEach((t, i) => fadeIn(tl, notes[i], t, { dur: 0.4, rise: 8 }));
  fadeIn(tl, sourceTag(stage, S, "Samples H and M · each row's source figure in small print · ■ charted (M) ● Hawk-Eye (H) · filled = CI excludes 0"), T + 0.8, { dur: 0.4 });
  return { thumb: win };
}
