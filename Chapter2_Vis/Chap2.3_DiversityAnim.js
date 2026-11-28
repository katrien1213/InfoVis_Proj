// Figure 2.3, animation layer for panel (a) (animation.md 2.3): the diversity–winning link, raw vs rank-controlled.
// Two steps. Every player-match (key = match|player) moves on a straight line from (diversity, points won) to the
// residuals of both after regressing on both players' log ranks (the rank-controlled view of 2.3). The axes rescale
// smoothly between the two ranges; the OLS line and the r readout follow. Men filled, women hollow (gender = shape).
// 1,196 points stay below the 2,000-mark canvas threshold, so this is plain SVG.

import { createSlider, between } from "../Shared_Vis/anim/sliderController.js";
import { stageLayers } from "../Shared_Vis/anim/layers.js";
import { lerp, lerpArray } from "../Shared_Vis/anim/interp.js";
import { animShell, signed, swatch } from "../Shared_Vis/anim/ui.js";
import { pct, num } from "../Shared_Vis/format.js";

const DATA = "Data/processed/ch2/diversity_states.json";
const ANIM_ID = "2.3-diversity";
const GENDERS = [["all", "All"], ["M", "Men"], ["W", "Women"]];
const VIEWS = ["raw", "rank_controlled"];

export const meta = {
  id: "Chap2.3-anim",
  title: "Diversity and winning, raw vs controlling for rank",
  takeaway: "Account for who they were playing, and the link between variety and winning disappears.",
  data: [DATA]
};

export async function render(container, ctx) {
  const { d3, theme, tooltip, loadJSON } = ctx;
  const data = await loadJSON(DATA);
  animShell(container, ctx, {
    id: ANIM_ID, defaults: { gender: "all" },
    controls: [["Gender", "gender", GENDERS]],
    legend: () => legendHTML(theme),
    note: s => noteText(data, s),
    mount: ({ plot, state, isStatic }) => {
      const pts = data.points.filter(p => state.gender === "all" || p.gender === state.gender);
      const stats = VIEWS.map(v => data.stats.find(s => s.gender === state.gender && s.view === v));
      const steps = [{ label: "Raw", caption: captionRaw(stats[0]) }, { label: "Controlling for both players' ranks", caption: captionCtl(stats[1]) }];
      return createSlider(plot, {
        d3, id: ANIM_ID, label: "Raw or rank-controlled", steps, static: isStatic, initial: state.pos, printColumns: 2,
        build: (el, { small }) => buildChart({ d3, theme, tooltip, el, small, pts, stats })
      });
    }
  });
}

const fmtR = r => signed(r, 2);
const ciIncludes0 = ci => ci[0] <= 0 && ci[1] >= 0;

function captionRaw(s) {
  const dir = s.r < 0 ? "fewer" : "more";
  return `Raw: more varied players win slightly ${dir} points (r = ${fmtR(s.r)}).`;
}

function captionCtl(s) {
  return ciIncludes0(s.r_ci) ? `Account for who they were playing, and the link disappears (r = ${fmtR(s.r)}).`
    : `Account for who they were playing: a link remains (r = ${fmtR(s.r)}).`;
}

function buildChart({ d3, theme, tooltip, el, small, pts, stats }) {
  const W = small ? 320 : Math.max(theme.size.minWidth, Math.min(el.clientWidth || 720, 760));
  const H = small ? 240 : Math.round(Math.min(460, W * 0.62));
  const m = small ? { l: 40, r: 10, t: 26, b: 28 } : { l: 60, r: 16, t: 34, b: 48 };
  const { svg } = stageLayers(d3, el, W, H, { label: "Diversity against share of points won per player-match" });
  const key = ["raw", "res"];
  // Domain per step from that step's 1st–99th percentiles, so a few outliers don't squash the cloud.
  const dom = (k, j) => { const v = pts.map(p => p[k][j]).sort(d3.ascending); return [d3.quantile(v, 0.005), d3.quantile(v, 0.995)]; };
  const doms = key.map(k => ({ x: dom(k, 0), y: dom(k, 1) }));
  const sx = d3.scaleLinear().range([m.l, W - m.r]).clamp(true), sy = d3.scaleLinear().range([H - m.b, m.t]).clamp(true);
  const ink = theme.color.ink;

  const gGrid = svg.append("g"), gAxes = svg.append("g");
  if (!small) {
    svg.append("text").attr("class", "axis-title").attr("text-anchor", "middle").attr("x", (m.l + W - m.r) / 2).attr("y", H - 8).attr("data-role", "xt");
    svg.append("text").attr("class", "axis-title").attr("text-anchor", "middle").attr("transform", `translate(14,${(m.t + H - m.b) / 2}) rotate(-90)`).attr("data-role", "yt");
  }
  const xt = svg.select("[data-role=xt]"), yt = svg.select("[data-role=yt]");
  const surface = theme.color.surface;
  const dots = svg.append("g").selectAll("circle").data(pts, p => p.id).join("circle")
    .attr("r", small ? 1.8 : 3)
    .attr("fill", p => theme.genderMark(p.gender, ink, surface).fill).attr("stroke", ink).attr("stroke-width", 0.7)
    .attr("fill-opacity", 0.3).attr("stroke-opacity", 0.35);
  const fit = svg.append("line").attr("stroke", theme.role.accent).attr("stroke-width", 2.5);
  const readout = svg.append("text").attr("class", small ? "anim-readout" : "anim-readout-big").attr("x", W - m.r).attr("y", small ? 14 : 24).attr("text-anchor", "end");
  svg.append("text").attr("class", "panel-title").attr("x", 0).attr("y", small ? 12 : 14).text(`${num(pts.length)} player-matches`);

  if (!small) tooltip.attach(dots, p => [p.label, [["Match", p.match], ["Diversity", p.raw[0].toFixed(3)], ["Points won", pct(p.raw[1], 1)],
    ["Residual diversity", signed(p.res[0], 3)], ["Residual points won", `${signed(p.res[1] * 100, 1)} pp`]]]);

  return pos => {
    const { a, b, t } = between(pos, 2);
    sx.domain(lerpArray(doms[a].x, doms[b].x, t));
    sy.domain(lerpArray(doms[a].y, doms[b].y, t));
    const raw = a + t < 0.5;
    const xTicks = sx.ticks(small ? 4 : 6), yTicks = sy.ticks(small ? 4 : 5);
    gGrid.selectAll("line.gx").data(xTicks).join("line").attr("class", "grid-line gx").attr("x1", v => sx(v)).attr("x2", v => sx(v)).attr("y1", m.t).attr("y2", H - m.b);
    gGrid.selectAll("line.gy").data(yTicks).join("line").attr("class", "grid-line gy").attr("x1", m.l).attr("x2", W - m.r).attr("y1", v => sy(v)).attr("y2", v => sy(v));
    gAxes.selectAll("text.tx").data(xTicks).join("text").attr("class", "tick tx").attr("text-anchor", "middle").attr("x", v => sx(v)).attr("y", H - m.b + 14)
      .text(v => raw ? v.toFixed(2) : signed(v, 2));
    gAxes.selectAll("text.ty").data(yTicks).join("text").attr("class", "tick ty").attr("text-anchor", "end").attr("x", m.l - 5).attr("y", v => sy(v)).attr("dy", "0.32em")
      .text(v => raw ? pct(v, 0) : `${signed(v * 100, 0)} pp`);
    // Halfway between two unit systems the tick numbers mean nothing: fade them (and the axis titles) out mid-way.
    const labelOpacity = a === b ? 1 : Math.abs(t - 0.5) * 2;
    gAxes.attr("opacity", labelOpacity);
    xt.attr("opacity", labelOpacity); yt.attr("opacity", labelOpacity);
    xt.text(raw ? "Tactical diversity index (per player-match)" : "Diversity, residual after both players' ranks");
    yt.text(raw ? "Share of points won" : "Points won, residual after ranks (pp)");
    dots.attr("cx", p => sx(lerp(p[key[a]][0], p[key[b]][0], t))).attr("cy", p => sy(lerp(p[key[a]][1], p[key[b]][1], t)));
    // Each step's OLS line between that step's x-domain ends, endpoints interpolated in data space like the dots,
    // so the line stays on the moving cloud.
    const ends = [0, 1].map(e => {
      const at = k => { const xv = doms[k].x[e]; return [xv, stats[k].line.intercept + stats[k].line.slope * xv]; };
      const [pa, pb] = [at(a), at(b)];
      return [lerp(pa[0], pb[0], t), lerp(pa[1], pb[1], t)];
    });
    fit.attr("x1", sx(ends[0][0])).attr("y1", sy(ends[0][1])).attr("x2", sx(ends[1][0])).attr("y2", sy(ends[1][1]));
    const r = lerp(stats[a].r, stats[b].r, t), lo = lerp(stats[a].r_ci[0], stats[b].r_ci[0], t), hi = lerp(stats[a].r_ci[1], stats[b].r_ci[1], t);
    readout.text(small ? `r = ${fmtR(r)}` : `r = ${fmtR(r)} [${fmtR(lo)}, ${fmtR(hi)}]`);
  };
}

function legendHTML(theme) {
  const ink = theme.color.ink;
  return [`<span>${swatch.dot(ink, ink, 3.5).replace("<circle", "<circle fill-opacity=\"0.4\"")}men</span>`,
    `<span>${swatch.dot(theme.color.surface, ink, 3.5)}women</span>`,
    `<span>${swatch.line(theme.role.accent, 2.5)}least-squares line</span>`, `<span>r with 95% CI (bootstrap over matches)</span>`].join("");
}

function noteText(data, s) {
  const m = data.meta;
  const st = data.stats.find(x => x.gender === s.gender && x.view === "raw");
  return `Sample M: ${m.description}, ${m.period}; in charted matches only; ${num(st.n)} player-matches (${s.gender === "all" ? "men and women" : s.gender === "M" ? "men" : "women"}). ` +
    `Points: ${m.points}. Raw: ${m.raw}. Controlled: ${m.controlled}. r: ${m.r}. ` +
    `The figure's raw r over all ${num(st.fig_n ?? 0)} player-matches is ${fmtR(st.fig_r ?? m.raw_r_all_player_matches)}. Axes clip the outer 0.5% on each side.`;
}
