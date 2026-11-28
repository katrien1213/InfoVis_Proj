// Shot 30 · Back to the final (Chapter5_Vis/Chap5.3_BackToFinal.js): the win-probability curve frozen on the last
// point, layers added one by one (break points, then the ten biggest points) through the site's layer slider; the
// 193 – 192 scoreboard fades in slowly under it. Then the end card on black (ON SCREEN): title, project URL (⏳,
// PLAN §3.10), data credits. Rail values: conclusion_ledger.json `final`.

import { loadJSON } from "../../Shared_Vis/data.js";
import { setRangeValue } from "../js/charts.js";
import { chartShot, FINALE } from "../js/scene.js";
import { rail, fadeIn, tween, label, html } from "../js/kit.js";
import { bgTo } from "../js/transitions.js";

export async function build(tl, stage, ctx) {
  const { S, shot, onscreen } = ctx;
  const [ledger, final] = await Promise.all([loadJSON("../Data/processed/ch5/conclusion_ledger.json"), loadJSON("../Data/processed/intro/intro_winprob.json")]);
  const F = ledger.final, [P1, P2] = final.summary.players;
  const sur = p => p.split(" ").pop();

  const { m, T } = await chartShot(tl, stage, ctx, {
    kicker: FINALE, title: "Back to the final",
    sub: "Figure 5.3 · the 2025 Roland Garros final, every point, with the book's findings as layers",
    file: "./Chapter5_Vis/Chap5.3_BackToFinal.js", renderWidth: 1000, displayWidth: S.safe.content.x1 - S.safe.content.x0,
    crop: ".intro-panel-row", maxHeight: 570,
    source: `Sample C · ${final.meta.event} · ${final.points.length} points · Match Charting Project`
  });

  const slider = ".layer-slider input[type=range]";
  ctx.track(v => setRangeValue(m.chart, Math.round(v), slider), [{ t: T + 0.2, v: 0 }, { t: T + 1.6, v: 0 }, { t: T + 1.61, v: 1, ease: "none" }, { t: T + 3.4, v: 1 }, { t: T + 3.41, v: 2, ease: "none" }]);

  // 193 – 192, slow fade under the curve.
  const yS = m.frame.offsetTop + m.height + 30;
  const score = html(stage, "div", "final-score num");
  Object.assign(score.style, { left: `${S.safe.content.x0}px`, top: `${yS}px` });
  score.innerHTML = `<span style="color:${S.player[P1]}">${sur(P1)} ${final.summary.points_won[P1]}</span><span class="dash"> – </span>` +
    `<span style="color:${S.player[P2]}">${final.summary.points_won[P2]} ${sur(P2)}</span>`;
  window.gsap.set(score, { autoAlpha: 0 });
  fadeIn(tl, score, T + 1.0, { dur: 2.0, ease: "power1.inOut" });

  // Full-width curve: the two notes sit to the right of the score line instead of in the rail.
  const R = rail(stage, S, { x: 1010, y: yS - 14, w: S.safe.content.x1 - 1010 });
  const bs = F.by_server;
  const notes = [
    R.add({ n: 1, color: S.role.pressure, head: `${F.break_points.length} break points`, body: [P1, P2].map(p => `${sur(p)} served ${bs[p].served}, saved ${bs[p].saved}`).join(" · ") + "." }),
    R.add({ n: 2, head: "The ten biggest points", body: F.summary_sentence })
  ];
  fadeIn(tl, notes[0], T + 1.8, { dur: 0.4, rise: 8 });
  fadeIn(tl, notes[1], T + 3.6, { dur: 0.4, rise: 8 });

  // End card on black.
  // The container (and any pinned thumbnails) fade at shot.darkAt via planExits; the card lives outside it.
  const tCard = ctx.shot.start + ctx.shot.darkAt;
  bgTo(tl, S.colors.paper, S.colors.dark, tCard, 0.5);
  const text = onscreen.find(t => /Data:/.test(t)) ?? "";
  const credits = (text.match(/Data:.*$/) ?? ["Data: Match Charting Project (Jeff Sackmann, CC BY-NC-SA 4.0); Hawk-Eye via seracio/hawkeye."])[0];
  const host = stage.parentElement;
  const t1 = label(host, { x: 960, y: 400, align: "center", size: S.type.chapterTitle, cls: "semi", color: S.colors.onDark, text: "The Court Is a Chessboard" });
  const t2 = label(host, { x: 960, y: 490, align: "center", size: S.type.chapterSubtitle, cls: "light", color: S.colors.onDarkMuted, text: "⏳ project URL" });
  const t3 = label(host, { x: 960, y: 610, align: "center", size: 20, color: S.colors.onDarkMuted, text: credits });
  [t1, t2, t3].forEach((el, i) => {
    fadeIn(tl, el, tCard + 0.5 + i * 0.3, { dur: 0.6, rise: i ? 0 : 12 });
    tween(tl, el, { autoAlpha: 1 }, { autoAlpha: 0 }, shot.end - 0.55, 0.4, "power1.inOut");
  });
  return {};
}
