// Shot 22 · Figure 3.3's rank animation (Chapter3_Vis/Chap3.3_TierAnim.js, slider "3.3-tier", men by default):
// from outside the top 100 to the top 10, the skill dots march right, the tactics dots stay. The two groups are
// bracketed on the overlay; rail numbers come from skill_tactics_tier_states.json (percentiles, tactic means).

import { loadJSON } from "../../Shared_Vis/data.js";
import { figureById } from "../../Shared_Vis/figures.js";
import { pct } from "../../Shared_Vis/format.js";
import { setAnimPos, stageRect } from "../js/charts.js";
import { chartShot, CHAPTER3 } from "../js/scene.js";
import { rail, fadeIn, svg, tween } from "../js/kit.js";

export async function build(tl, stage, ctx) {
  const { S } = ctx;
  const data = await loadJSON("../Data/processed/ch3/skill_tactics_tier_states.json");
  const order = data.meta.tiers_order;                      // > 100 … Top 10
  const lo = order[0], hi = order[order.length - 1];
  const sk = (key, t) => data.skill.find(s => s.gender === "M" && s.tier === t && s.key === key);
  const ta = (key, t) => data.tactics.find(s => s.gender === "M" && s.tier === t && s.key === key);
  const skills = [...new Set(data.skill.filter(s => s.gender === "M").map(s => s.key))];
  const gains = skills.map(k => sk(k, hi).pct - sk(k, lo).pct);
  const net = [ta("net_rate", lo), ta("net_rate", hi)];

  const { m, layer, T } = await chartShot(tl, stage, ctx, {
    kicker: CHAPTER3, title: figureById("3.3").title,
    sub: `Figure 3.3 · men · skill as percentile among players (top), tactics on their own scales (bottom), ${lo} → ${hi}`,
    file: "./Chapter3_Vis/Chap3.3_TierAnim.js", renderWidth: 1000, displayWidth: S.layout.chartRight - S.safe.content.x0,
    source: `Sample M · ${data.meta.period} · players' pooled rates by ranking tier · 95% CI: cluster bootstrap resampling players`
  });

  const n = window.__anim["3.3-tier"].steps;
  ctx.track(p => setAnimPos("3.3-tier", p), [{ t: T + 0.9, v: 0 }, { t: T + 3.1, v: n - 1, ease: "power2.inOut" }]);

  // Brackets on the left edge: SKILL rows (moving), TACTICS rows (staying), from the site's own row labels.
  const texts = [...m.chart.querySelectorAll("text")];
  const head = re => texts.find(t => re.test(t.textContent));
  const hs = head(/^Skill/), ht = head(/^Tactics/);
  if (hs && ht) {
    const a = stageRect(hs), b = stageRect(ht), plot = stageRect(m.frame);
    const bracket = (y0, y1, color) => {
      const p = svg(layer, "path", { d: `M${plot.x - 18},${y0} h-8 V${y1} h8`, fill: "none", stroke: color, "stroke-width": 2.5, opacity: 0 });
      tween(tl, p, { opacity: 0 }, { opacity: 1 }, T + 3.3, 0.3);
      return p;
    };
    bracket(a.y + a.h + 6, b.y - 14, S.role.server);
    bracket(b.y + b.h + 6, plot.y + plot.h - 10, S.colors.ink3);
  }

  const R = rail(stage, S, { x: S.rail.x, y: S.safe.chart.y0 + 30, w: S.rail.w });
  const notes = [
    R.add({ n: 1, color: S.role.server, head: "Skill moves", body: `${lo} → ${hi}: every skill row climbs, by <b>${Math.round(Math.min(...gains))}–${Math.round(Math.max(...gains))}</b> percentile points.` }),
    R.add({ n: 2, head: "Tactics stay", body: `Net points per point played: ${pct(net[0].mean, 1)} → ${pct(net[1].mean, 1)}. Variety and forehand share barely move.` }),
    R.add({ n: 3, head: "Same game, better", body: "The top 10 do what everyone does: serve, return, keep the ball in — more often." })
  ];
  const cue = i => ctx.cues[i]?.start ?? T + 3.4 + i * 2.9;
  [cue(0) + 0.2, cue(1) + 0.2, cue(2) + 0.1].forEach((t, i) => fadeIn(tl, notes[i], t, { dur: 0.4, rise: 8 }));
  return { thumb: m.frame };
}
