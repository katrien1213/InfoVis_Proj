// Shot 24 · Chapter 4 card, then a scoreboard close-up at 30–40 on black (new, schematic): server 30 in blue,
// returner 40 in orange, BREAK POINT in the pressure colour. One data line underneath: how often this moment occurs
// in the Hawk-Eye matches (he_bp_returner.json, metric "won", naive: n_b break-point serves of n_a + n_b).

import { loadJSON } from "../../Shared_Vis/data.js";
import { CHAPTERS } from "../../Shared_Vis/figures.js";
import { pct, num } from "../../Shared_Vis/format.js";
import { html, label, fadeIn, tween } from "../js/kit.js";
import { chapterCard } from "../js/transitions.js";

export async function build(tl, stage, ctx) {
  const { S, shot } = ctx;
  const T = shot.start;
  const data = await loadJSON("../Data/processed/ch4/he_bp_returner.json");
  const won = data.results.find(r => r.metric === "won" && r.gender === "all" && r.mode === "naive" && r.perspective === "server");

  const ch = CHAPTERS.find(c => c.id === 4);
  const end = chapterCard(tl, S, stage, { number: "4", title: ch.title }, T + 0.15);

  // Scoreboard plate: two rows, hairlines, tabular figures. No box, no shadow.
  const plate = html(stage, "div", "plate");
  plate.innerHTML = `
    <div class="plate-row"><span class="plate-role" style="color:${S.role.server}">Server</span><span class="plate-pts num" style="color:${S.role.server}">30</span></div>
    <div class="plate-row"><span class="plate-role" style="color:${S.role.returner}">Returner</span><span class="plate-pts num" style="color:${S.role.returner}">40</span></div>`;
  Object.assign(plate.style, { left: "560px", top: "300px", width: "800px" });
  window.gsap.set(plate, { autoAlpha: 0 });
  fadeIn(tl, plate, end, { dur: 0.6, rise: 14 });
  const tag = label(stage, { x: 960, y: 230, align: "center", size: 28, cls: "caps semi", color: S.role.pressure, text: "Break point" });
  fadeIn(tl, tag, end + 0.4, { dur: 0.4 });
  // The returner's 40 is the one that matters: a single pulse.
  const forty = plate.querySelectorAll(".plate-pts")[1];
  tl.fromTo(forty, { scale: 1 }, { scale: 1.05, duration: 0.15, ease: "power2.out", immediateRender: false }, end + 1.0);
  tl.fromTo(forty, { scale: 1.05 }, { scale: 1, duration: 0.15, ease: "power2.in", immediateRender: false }, end + 1.15);

  const share = won.n_b / (won.n_a + won.n_b);
  const note = label(stage, { x: 960, y: 700, align: "center", size: 20, color: S.colors.onDarkMuted,
    text: `Hawk-Eye: ${num(won.n_b)} break-point serves in ${num(won.n_matches)} matches · ${pct(share, 1)} of all service points` });
  fadeIn(tl, note, end + 0.9, { dur: 0.5 });
  tween(tl, [plate, tag, note], { autoAlpha: 1 }, { autoAlpha: 0 }, shot.end - 0.55, 0.4, "power1.inOut");
  return {};
}
