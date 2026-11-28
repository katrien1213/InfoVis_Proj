// Shot 5 · 0:40–0:45 · Template C: two sentences on black, one after the other.
// Text is the script's ON SCREEN line, split into its two sentences.

import { label, fadeIn } from "../js/kit.js";

export function build(tl, stage, ctx) {
  const { S, shot, onscreen } = ctx;
  const T = shot.start;
  const text = onscreen[0] ?? "The score tells you who won. It doesn't tell you why.";
  const [a, b] = text.split(/(?<=\.)\s+/);
  const size = 56;
  const l1 = label(stage, { x: 960, y: 452, align: "center", size, cls: "light", color: S.colors.onDark, text: a });
  // The last word carries the turn of the film; italic, not bigger.
  const l2 = label(stage, { x: 960, y: 532, align: "center", size, cls: "light", color: S.colors.onDark,
    html: (b ?? "").replace(/(\w+)\.$/, '<span class="italic">$1</span>.') });
  fadeIn(tl, l1, T + 0.45, { dur: 0.7, rise: 14 });
  fadeIn(tl, l2, T + 1.75, { dur: 0.7, rise: 14 });
  return {};
}
