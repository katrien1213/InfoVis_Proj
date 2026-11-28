// Shot 17 · 2:35–2:40 · Chapter 1 takeaway on black (template C): the script's ON SCREEN line in two parts, then a
// one-line recap of the two numbers behind it (runs groups and repeat − switch effect, from the JSON files).

import { loadJSON } from "../../Shared_Vis/data.js";
import { pct } from "../../Shared_Vis/format.js";
import { label, fadeIn } from "../js/kit.js";

export async function build(tl, stage, ctx) {
  const { S, shot, onscreen } = ctx;
  const T = shot.start;
  const [he, mcp, rs] = await Promise.all(["he_minimax_runs", "mcp_minimax_runs", "mcp_repeat_switch"]
    .map(f => loadJSON(`../Data/processed/ch2/${f}.json`)));
  const gs = [he, mcp].flatMap(d => d.groups.filter(g => g.gender !== "all"));
  const rng = k => [Math.min(...gs.map(g => g[k])), Math.max(...gs.map(g => g[k]))].map(v => pct(v, 1)).join("–");
  const e = rs.groups.find(g => g.gender === "all" && g.subset === "all").effect;
  const sgn = v => `${v >= 0 ? "+" : "−"}${Math.abs(v * 100).toFixed(1)}`;

  const text = onscreen[0] ?? "Servers aren't perfectly random. It costs them nothing.";
  const [a, b] = text.split(/(?<=\.)\s+/);
  const l1 = label(stage, { x: 960, y: 400, align: "center", size: 56, cls: "light", color: S.colors.onDark, text: a });
  const l2 = label(stage, { x: 960, y: 480, align: "center", size: 56, cls: "light", color: S.colors.onDark, text: b ?? "" });
  const recap = label(stage, { x: 960, y: 600, align: "center", size: 20, color: S.colors.onDarkMuted,
    text: `Switch too often: ${rng("share_too_many_switches")} of sequences vs ${rng("cal_expected_too_many")} by chance  ·  repeat − switch: ${sgn(e.diff)} pp [${sgn(e.ci[0])}, ${sgn(e.ci[1])}]` });
  fadeIn(tl, l1, T + 0.45, { dur: 0.6, rise: 12 });
  fadeIn(tl, l2, T + 1.4, { dur: 0.6, rise: 12 });
  fadeIn(tl, recap, T + 2.3, { dur: 0.5 });
  return {};
}
