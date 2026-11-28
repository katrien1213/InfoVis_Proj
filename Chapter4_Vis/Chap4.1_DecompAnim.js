// Figure 4.1, animation layer (animation.md 4.1): the break-point gap, naive → same player → same score.
// A three-step slider over the comparison levels of mcp_bp_decomp.json (pooled, paired, score; the "same games"
// level is left out as in animation.md). Nine metric rows; each step leaves a ghost at the previous estimate.
// The static figure above keeps its own COMPARE buttons; this block has its own GENDER and SERVER RANK filters.
// Colours: orange-red = break point (the differences are break point − comparison).

import { createSlider, between } from "../Shared_Vis/anim/sliderController.js";
import { stageLayers } from "../Shared_Vis/anim/layers.js";
import { lerp } from "../Shared_Vis/anim/interp.js";
import { diffRows } from "../Shared_Vis/anim/diffRows.js";
import { animShell, pp, swatch } from "../Shared_Vis/anim/ui.js";
import { num } from "../Shared_Vis/format.js";

const DATA = "Data/processed/ch4/mcp_bp_decomp.json";
const ANIM_ID = "4.1-decomp";
const LEVELS = [["pooled", "Naive"], ["paired", "Same player, same match"], ["score", "Same score"]];
const GENDERS = [["all", "All"], ["M", "Men"], ["W", "Women"]];
const TIERS = [["all", "All"], ["Top 10", "Top 10"], ["11–50", "11–50"], ["51–100", "51–100"], [">100", ">100"]];

export const meta = {
  id: "Chap4.1-anim",
  title: "The break-point gap, compared three ways",
  takeaway: "Compared with themselves in the same match, servers lose most of the naive break-point gap.",
  data: [DATA]
};

export async function render(container, ctx) {
  const { d3, theme, tooltip, loadJSON } = ctx;
  const data = await loadJSON(DATA);
  const metrics = data.levels_summary.map(m => ({ key: m.metric, label: m.label, unit: m.unit, bold: m.metric === "won" }));
  animShell(container, ctx, {
    id: ANIM_ID, defaults: { gender: "all", tier: "all" },
    controls: [["Gender", "gender", GENDERS], ["Server rank", "tier", TIERS]],
    legend: () => legendHTML(theme),
    note: s => noteText(data, s),
    mount: ({ plot, state, isStatic }) => {
      const values = LEVELS.map(([level]) => Object.fromEntries(metrics.map(m => {
        const c = data.cells.find(x => x.gender === state.gender && x.tier === state.tier && x.level === level && x.metric === m.key);
        if (!c) return [m.key, null];
        const n = c.n_units ?? c.n_bp;
        return [m.key, { diff: c.diff, ci: c.diff_ci, n, masked: n < 30 }];
      })));
      const steps = LEVELS.map(([, label], i) => ({ label, caption: caption(i, values) }));
      return createSlider(plot, {
        d3, id: ANIM_ID, label: "Comparison", steps, static: isStatic, initial: state.pos,
        build: (el, { small }) => {
          const W = small ? 330 : Math.max(theme.size.minWidth, el.clientWidth || 720);
          // Title + nine rows + shared axis (diffRows' layout), so no empty band under the plot.
          const H = small ? 18 + metrics.length * 18 + 6 : 36 + 22 + metrics.length * 28 + 36;
          const { svg } = stageLayers(d3, el, W, H, { label: "Break point − comparison for nine serve metrics" });
          const readout = svg.append("text").attr("class", small ? "anim-readout" : "anim-readout-big").attr("x", W - 4).attr("y", small ? 12 : 22).attr("text-anchor", "end");
          const rows = diffRows({ d3, theme, tooltip, svg, x0: 0, y0: small ? 18 : 36, width: W, rows: metrics, values, small,
            colour: theme.role.pressure, title: small ? null : "Break point − other points, by metric" });
          return pos => {
            rows.draw(pos);
            const { a, b, t } = between(pos, values.length);
            const w = [values[a].won, values[b].won];
            readout.text(w[0] && w[1] ? `Points won: ${pp(lerp(w[0].diff, w[1].diff, t))}` : "");
          };
        }
      });
    }
  });
}

/** Captions from the data; the wording follows the signs and sizes of the "points won" row. */
function caption(i, values) {
  const w = values.map(v => v.won?.diff);
  if (w.some(v => v == null)) return "";
  const fewer = v => `${Math.abs(v * 100).toFixed(1)} pp ${v < 0 ? "fewer" : "more"}`;
  if (i === 0) return `Naively, servers win ${fewer(w[0])} break points.`;
  if (i === 1) {
    const most = Math.abs(w[1]) < Math.abs(w[0]) / 2;
    return `Compare each server with themselves in the same match: ${most ? "most of the gap disappears" : "the gap stays"} (${pp(w[1])}).`;
  }
  return `Compare 30-40 with 30-30 instead: ${pp(w[2])}. What remains is small, and comes from the other side of the net (4.3).`;
}

function legendHTML(theme) {
  const c = theme.role.pressure;
  return [`<span>${swatch.dot(c)}95% CI excludes 0</span>`, `<span>${swatch.dot(theme.color.surface, c)}CI includes 0</span>`,
    `<span><svg viewBox="0 0 18 12"><circle cx="5" cy="6" r="4" fill="${c}" fill-opacity="0.2"/><line x1="9" x2="17" y1="6" y2="6" stroke="${c}" stroke-dasharray="3 2"/></svg>previous comparison</span>`,
    `<span>${swatch.dot(c, c, 4).replace("<circle", "<circle opacity=\"0.35\"")}fewer than 30 break points / units (faded)</span>`].join("");
}

function noteText(data, s) {
  const m = data.meta, l = m.levels;
  return `Sample M: ${m.description}, ${num(+m.matches)} matches, ${m.period}; in charted matches only. ` +
    `${s.gender === "all" ? "Men and women" : s.gender === "M" ? "Men" : "Women"}, server rank ${s.tier === "all" ? "any" : s.tier}. ` +
    `Naive = ${l.pooled}; same player = ${l.paired}; same score = ${l.score}. Break point = ${m.break_point}. CI: ${m.ci_method}.`;
}
