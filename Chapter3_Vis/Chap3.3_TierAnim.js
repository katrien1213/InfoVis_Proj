// Figure 3.3, supplementary animation (animation.md 3.3): from outside the top 100 to the top 10.
// Four steps (>100, 51–100, 11–50, Top 10). Upper group "Skill": the six 3.3 (a) indicators on the within-gender
// percentile scale (0–100). Lower group "Tactics": net rate (2.2), diversity (2.3), forehand-drive share (A4), each
// on its own scale (players' 10th–90th percentile range, unit labelled). Every row draws the current tier's value
// with its CI and a light trail back to the >100 position: long trails = skills change with rank, short = tactics don't.
// Colours: neutral (dark slate) dots, light grey trails; a hollow dot marks a cell with n < 30.

import { createSlider, between } from "../Shared_Vis/anim/sliderController.js";
import { stageLayers } from "../Shared_Vis/anim/layers.js";
import { lerp } from "../Shared_Vis/anim/interp.js";
import { animShell, swatch } from "../Shared_Vis/anim/ui.js";
import { pct, num } from "../Shared_Vis/format.js";

const DATA = "Data/processed/ch3/skill_tactics_tier_states.json";
const ANIM_ID = "3.3-tier";
const GENDERS = [["M", "Men"], ["W", "Women"]];
const TIER_LABEL = { ">100": "Outside top 100", "51–100": "51–100", "11–50": "11–50", "Top 10": "Top 10" };

export const meta = {
  id: "Chap3.3-anim",
  title: "From outside the top 100 to the top 10",
  takeaway: "Top-10 players: better on every skill, but they serve, attack and vary their shots in the same way.",
  data: [DATA]
};

export async function render(container, ctx) {
  const { d3, theme, tooltip, loadJSON } = ctx;
  const data = await loadJSON(DATA);
  animShell(container, ctx, {
    id: ANIM_ID, defaults: { gender: "M" },
    controls: [["Gender", "gender", GENDERS]],
    legend: () => legendHTML(theme),
    note: s => noteText(data, s),
    mount: ({ plot, state, isStatic }) => {
      const tiers = data.meta.tiers_order;
      const steps = tiers.map((t, i) => ({ label: TIER_LABEL[t] ?? t, caption: data.meta.captions[i] }));
      const skill = data.meta.indicators.map(ind => ({
        label: ind.label, unit: "pct",
        cells: tiers.map(t => data.skill.find(c => c.gender === state.gender && c.tier === t && c.key === ind.key))
      }));
      const tacticKeys = [...new Set(data.tactics.map(c => c.key))];
      const tactics = tacticKeys.map(k => {
        const cells = tiers.map(t => data.tactics.find(c => c.gender === state.gender && c.tier === t && c.key === k));
        const range = data.tactic_ranges.find(r => r.gender === state.gender && r.key === k);
        return { label: cells[0].label, unit: cells[0].unit, source: cells[0].source, cells, range };
      });
      return createSlider(plot, {
        d3, id: ANIM_ID, label: "Ranking tier", steps, static: isStatic, initial: state.pos, printColumns: 2,
        build: (el, { small }) => buildChart({ d3, theme, tooltip, el, small, skill, tactics })
      });
    }
  });
}

const fmt = (v, unit) => unit === "pct" ? `${v.toFixed(0)}th pct` : unit === "share" ? pct(v, 1) : v.toFixed(3);
const isMasked = c => c.masked ?? c.n < 30;

function buildChart({ d3, theme, tooltip, el, small, skill, tactics }) {
  const W = small ? 360 : Math.max(theme.size.minWidth, el.clientWidth || 760);
  const rowH = small ? 18 : 30, labelW = small ? 120 : 230, right = small ? 46 : 90;
  const gap = small ? 26 : 44;
  const skillTop = small ? 16 : 26;
  const tacticTop = skillTop + skill.length * rowH + gap + (small ? 6 : 14);
  const H = tacticTop + tactics.length * rowH + (small ? 8 : 16);
  const { svg } = stageLayers(d3, el, W, H, { label: "Skill percentiles and tactic values by ranking tier" });
  const x0 = labelW, x1 = W - right;
  const dotC = theme.role.accent, trailC = theme.role.neutralLight;

  // ---- Skill: one shared 0–100 percentile axis
  const xs = d3.scaleLinear([0, 100], [x0, x1]);
  svg.append("text").attr("class", "panel-title").attr("x", 0).attr("y", skillTop - 10).text(small ? "Skill (percentile)" : "Skill · percentile among players of the same gender");
  [0, 25, 50, 75, 100].forEach(v => {
    svg.append("line").attr("class", v === 50 ? "ref-tick" : "grid-line").attr("x1", xs(v)).attr("x2", xs(v)).attr("y1", skillTop).attr("y2", skillTop + skill.length * rowH);
    svg.append("text").attr("class", "tick").attr("text-anchor", "middle").attr("x", xs(v)).attr("y", skillTop + skill.length * rowH + 13).text(v);
  });
  const skillRows = skill.map((r, i) => row(r, skillTop + i * rowH + rowH / 2, () => xs));

  // ---- Tactics: each row has its own scale (players' p10–p90, widened to fit every tier's CI)
  svg.append("text").attr("class", "panel-title").attr("x", 0).attr("y", tacticTop - 10).text(small ? "Tactics (own units)" : "Tactics · each row on its own scale (players' 10th–90th percentile)");
  const tacticRows = tactics.map((r, i) => {
    const y = tacticTop + i * rowH + rowH / 2;
    const lo = Math.min(r.range?.p10 ?? Infinity, ...r.cells.map(c => c.ci[0]));
    const hi = Math.max(r.range?.p90 ?? -Infinity, ...r.cells.map(c => c.ci[1]));
    const sc = d3.scaleLinear([lo, hi], [x0, x1]);
    svg.append("line").attr("class", "grid-line").attr("x1", x0).attr("x2", x1).attr("y1", y).attr("y2", y);
    svg.append("text").attr("class", "tick").attr("x", x0).attr("y", y + rowH / 2 - 1).text(fmt(lo, r.unit));
    svg.append("text").attr("class", "tick").attr("text-anchor", "end").attr("x", x1).attr("y", y + rowH / 2 - 1).text(fmt(hi, r.unit));
    return row({ ...r, label: small ? r.label : `${r.label} (${r.source})` }, y, () => sc);
  });

  function row(r, y, scale) {
    const g = svg.append("g");
    g.append("text").attr("class", small ? "tick" : "axis-title").attr("x", 0).attr("y", y).attr("dy", "0.32em").text(r.label);
    const trail = g.append("line").attr("stroke", trailC).attr("stroke-width", small ? 3 : 5).attr("stroke-linecap", "round").attr("y1", y).attr("y2", y);
    const ci = g.append("line").attr("stroke", dotC).attr("stroke-width", 1.5).attr("y1", y).attr("y2", y);
    const dot = g.append("circle").attr("cy", y).attr("r", small ? 3.5 : 5.5).attr("stroke", dotC).attr("stroke-width", 1.4);
    const val = g.append("text").attr("class", "tick").attr("x", W - right + 8).attr("y", y).attr("dy", "0.32em");
    let cur = { a: 0, b: 0, t: 0 };
    const value = c => r.unit === "pct" ? c.pct : c.mean;
    if (!small) tooltip.attach(dot, () => {
      const c = r.cells[Math.round(cur.a + cur.t)];
      return [r.label, [["Tier", c.tier], ["Value", fmt(value(c), r.unit)], ["95% CI", `${fmt(c.ci[0], r.unit)} – ${fmt(c.ci[1], r.unit)}`],
        ...(c.rate != null ? [["Pooled rate", pct(c.rate, 1)]] : []), ["n (player-matches)", num(c.n)]]];
    });
    return pos => {
      cur = between(pos, r.cells.length);
      const { a, b, t } = cur;
      const sc = scale();
      const v = lerp(value(r.cells[a]), value(r.cells[b]), t);
      trail.attr("x1", sc(value(r.cells[0]))).attr("x2", sc(v));
      ci.attr("x1", sc(lerp(r.cells[a].ci[0], r.cells[b].ci[0], t))).attr("x2", sc(lerp(r.cells[a].ci[1], r.cells[b].ci[1], t)));
      const masked = isMasked(r.cells[Math.round(pos)]);
      dot.attr("cx", sc(v)).attr("fill", masked ? theme.color.surface : dotC);
      val.text(fmt(v, r.unit));
    };
  }

  return pos => [...skillRows, ...tacticRows].forEach(f => f(pos));
}

function legendHTML(theme) {
  return [`<span>${swatch.dot(theme.role.accent)}current tier (with 95% CI)</span>`,
    `<span>${swatch.line(theme.role.neutralLight, 5)}trail from the "outside top 100" position</span>`,
    `<span>${swatch.dot(theme.color.surface, theme.role.accent)}fewer than 30 player-matches</span>`].join("");
}

function noteText(data, s) {
  const m = data.meta;
  const n = data.skill.filter(c => c.gender === s.gender && c.key === m.indicators[0].key).reduce((k, c) => k + c.n, 0);
  return `Sample M: ${m.description}, ${m.period}; in charted matches only; ${s.gender === "M" ? "men" : "women"}, ${num(n)} player-matches across the four tiers. ` +
    `Skill: ${m.skill}. Tactics: ${m.tactics}.`;
}
