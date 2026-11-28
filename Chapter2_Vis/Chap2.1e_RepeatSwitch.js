// Chap2.1e — Servers are predictable, but it doesn't cost them. (a) The weighted repeat − switch difference
// with its 95% CI over the shuffled-direction null band, then every server × match × court unit's difference
// as a strip (all points only). (b) Dose-response by the unit's 1.1 runs-test z. (c) Mechanisms. (d) Win-stay.
// Colours (palette.js): the repeat/switch choice is the server's, so the estimate and repeat marks are server blue,
// switch is neutral grey and the shuffled null band light grey; filled = 95% CI excludes 0, hollow = includes 0.
// fix.md 1.2: the unit strip is behind a "Show units" toggle (off by default) so the estimate, its CI and the null
// band are the main visual; a data-driven "can be ruled out" line sits under (a). JSON only.

import { pct, num } from "../Shared_Vis/format.js";
import { renumberText } from "../Shared_Vis/figures.js";

// Produced by src/ch2_repeat_switch.py; fields in the same-name .md files.
const FILES = { mcp: "Data/processed/ch2/mcp_repeat_switch.json", he: "Data/processed/ch2/he_repeat_switch.json" };

export const meta = {
  id: "Chap2.1e",
  title: "Servers are predictable, but it doesn't cost them",
  takeaway: "Repeating the previous serve direction wins no more points than switching; effects beyond about 1 percentage point can be ruled out.",
  data: [FILES.mcp, FILES.he]
};

const SOURCES = [["mcp", "MCP charted 2024–25"], ["he", "Hawk-Eye 2019–21"]];
const SUBSETS = [["all", "All points"], ["break_point", "Break points"]];
const GENDERS = [["all", "All"], ["M", "Men"], ["W", "Women"]];
const MIN_UNITS = 30;
const states = new WeakMap();
const pp = v => v == null ? "—" : `${v >= 0 ? "+" : "−"}${Math.abs(v * 100).toFixed(1)} pp`;
const pn = v => `${v >= 0 ? "+" : "−"}${Math.abs(v * 100).toFixed(1)}`;              // number only, for brackets
const ciTxt = c => c?.[0] == null ? "—" : `[${pn(c[0])}, ${pn(c[1])}]`;
const sig = c => c?.[0] != null && (c[0] > 0 || c[1] < 0);

/** Headline for one group; same rules as summary_sentence in src/ch2_repeat_switch.py. Exported for testing. */
export function takeawayFor(g) {
  const e = g.effect, ws = g.win_stay;
  if (e.diff == null) return "Too few pairs for this selection.";
  const [lo, hi] = e.ci;
  const head = `A repeated first-serve direction won ${pn(e.diff)} pp [${pn(lo)}, ${pn(hi)}] compared with a switch`;
  const stay = ` Servers repeated ${Math.round(ws.p_repeat_after_win * 100)}% of the time after winning the previous point on that court ` +
    `and ${Math.round(ws.p_repeat_after_loss * 100)}% after losing it.`;
  if (g.subset !== "all") return `${head} on break points (descriptive, few pairs per unit).${stay}`;
  let body;
  if (lo <= 0 && 0 <= hi) {
    const [side, bound] = e.diff >= 0 ? ["repeating", hi] : ["switching", -lo];
    body = `: a gain from ${side} larger than ${Math.abs(bound * 100).toFixed(1)} pp can be ruled out`;
  } else {
    body = `: repeating ${e.diff > 0 ? "gained" : "cost"} ${Math.abs(e.diff * 100).toFixed(1)} pp`;
  }
  if (g.null) body += `, and the estimate sits ${g.null.q025 <= e.diff && e.diff <= g.null.q975 ? "inside" : "outside"} the shuffled-direction null`;
  return `${head}${body}.${stay}`;
}

export async function render(container, ctx) {
  const { d3, theme, tooltip, loadJSON, options = {} } = ctx;
  const compact = Boolean(options.compact);
  const state = states.get(container) ?? { source: "mcp", subset: "all", gender: "all", units: false };
  states.set(container, state);
  if (compact) Object.assign(state, { source: "mcp", subset: "all", gender: "all", units: false });

  container.replaceChildren();
  const sync = compact ? null : buildControls(container, state, () => draw());
  const takeaway = compact ? null : append(container, "p", "chart-takeaway");
  const legend = compact ? null : append(container, "div", "figure-legend");
  if (legend) legend.innerHTML = legendHTML(theme);
  const plotA = append(container, "div", "chart-plot");
  const ruledOut = compact ? null : append(container, "p", "chart-subnote robust-line");
  const plotBC = compact ? null : append(container, "div", "chart-plot");
  const plotD = compact ? null : append(container, "div", "chart-plot");
  const note = compact ? null : append(container, "p", "data-note");
  await draw();

  async function draw() {
    const doc = await loadJSON(FILES[state.source]);
    const g = doc.groups.find(x => x.gender === state.gender && x.subset === state.subset);
    const units = state.subset === "all" ? doc.units.filter(u => u.diff != null && (state.gender === "all" || u.gender === state.gender)) : [];
    plotA.replaceChildren();
    drawEffect({ d3, theme, tooltip, plot: plotA, g, units, compact, showUnits: state.units && !compact, subset: state.subset });
    if (compact) return;
    sync();
    ruledOut.textContent = ruledOutText(g);
    plotBC.replaceChildren();
    drawDoseAndMech({ d3, theme, tooltip, plot: plotBC, g });
    plotD.replaceChildren();
    drawWinStay({ d3, theme, tooltip, plot: plotD, g });
    takeaway.textContent = takeawayFor(g);
    note.textContent = noteText(doc, g, state);
  }
}

/* ---------- controls ---------- */

function buildControls(container, state, onChange) {
  const wrap = append(container, "div", "chart-controls");
  const UNITS = [[false, "Hide units"], [true, "Show units"]];
  const syncs = [["Data", "source", SOURCES], ["Points", "subset", SUBSETS], ["Gender", "gender", GENDERS], ["Units", "units", UNITS]].map(([label, key, choices]) => {
    const row = append(wrap, "div", "filter-row");
    row.setAttribute("role", "group");
    row.setAttribute("aria-label", label);
    append(row, "span", "filter-label").textContent = label;
    const buttons = choices.map(([value, text]) => {
      const b = append(row, "button", "filter-button");
      b.type = "button";
      b.textContent = text;
      b.addEventListener("click", () => { state[key] = value; onChange(); });
      return [value, b];
    });
    return () => buttons.forEach(([value, b]) => b.setAttribute("aria-pressed", String(state[key] === value)));
  });
  return () => syncs.forEach(s => s());
}

/* ---------- (a) effect + unit strip ---------- */

function nullTip(nl) {
  return nl ? [["Shuffled-direction null 2.5% / 50% / 97.5%", `${pp(nl.q025)} / ${pp(nl.q50 ?? nl.mean)} / ${pp(nl.q975)}`]] : [];
}

function drawEffect({ d3, theme, tooltip, plot, g, units, compact, showUnits, subset }) {
  const width = Math.max(theme.size.minWidth, plot.clientWidth || 720);
  const e = g.effect, nl = g.null;
  const ink = theme.role.server, grey = theme.role.neutral, band = theme.role.neutralLight;
  const hasUnits = showUnits && units.length > 0;
  // Without the unit strip, (a) is the figure's main visual: taller, with larger marks and labelled references.
  const big = !compact && !showUnits;
  const hA = compact ? 70 : big ? 170 : 96;
  const hS = compact ? 0 : showUnits ? (hasUnits ? 186 : 28) : 0;
  const height = hA + hS;
  const svg = d3.select(plot).append("svg").attr("viewBox", `0 0 ${width} ${height}`).attr("role", "img")
    .attr("aria-label", "Repeat − switch difference in first-serve win rate, with the shuffled-direction null");

  // (a) the effect on its own, honest axis: wide enough for the CI and the null band, always including 0.
  const ext = Math.max(0.01, ...[e.ci?.[0], e.ci?.[1], e.diff, nl?.q025, nl?.q975].filter(v => v != null).map(Math.abs)) * 1.4;
  const x = d3.scaleLinear().domain([-ext, ext]).range([compact ? 8 : 150, width - 16]);
  const yE = compact ? 32 : big ? 84 : 50;
  const bandH = big ? 64 : 32, markR = big ? 8 : 6, ciW = big ? 4 : 2.5;
  if (!compact) {
    svg.append("text").attr("class", "panel-title").attr("x", 0).attr("y", 12).text("(a) Repeat − switch, first-serve points won");
    svg.append("text").attr("class", "tick").attr("x", 0).attr("y", yE + 4).style("fill", theme.color.ink).text("Weighted mean, 95% CI");
  }
  if (nl) svg.append("rect").attr("class", "null-band").attr("x", x(nl.q025)).attr("width", x(nl.q975) - x(nl.q025))
    .attr("y", yE - bandH / 2).attr("height", bandH).attr("fill", band).attr("fill-opacity", 0.55);
  svg.append("line").attr("class", "axis-line zero-line").attr("x1", x(0)).attr("x2", x(0)).attr("y1", yE - bandH / 2 - 8).attr("y2", yE + bandH / 2 + 6);
  x.ticks(5).forEach(v => svg.append("text").attr("class", "tick").attr("x", x(v)).attr("y", yE + bandH / 2 + 20).attr("text-anchor", "middle").text(pp(v).replace(".0 pp", " pp")));
  if (big) {
    // Name the two references on the plot, so they read without the legend.
    svg.append("text").attr("class", "ref-label").attr("x", x(0) + 4).attr("y", yE + bandH / 2 + 34).text("0 = repeating and switching win equally often");
    if (nl) svg.append("text").attr("class", "ref-label").attr("x", x(nl.q025)).attr("y", yE - bandH / 2 - 4)
      .text("grey band: shuffled-direction null, 2.5–97.5%");
  }
  if (e.diff != null) {
    const sigE = e.ci[0] != null && (e.ci[0] > 0 || e.ci[1] < 0);
    if (e.ci[0] != null) svg.append("line").attr("x1", x(e.ci[0])).attr("x2", x(e.ci[1])).attr("y1", yE).attr("y2", yE).attr("stroke", ink).attr("stroke-width", ciW);
    const mk = theme.sigMark(sigE, ink, theme.color.surface);
    const m = svg.append("circle").attr("cx", x(e.diff)).attr("cy", yE).attr("r", markR).attr("fill", mk.fill).attr("stroke", mk.stroke).attr("stroke-width", 2);
    tooltip.attach(m, () => ["Repeat − switch (weighted by pairs)", [["Difference", `${pp(e.diff)} ${ciTxt(e.ci)}`],
      ["Win rate: repeat / switch", `${pct(e.win_repeat_pooled, 1)} / ${pct(e.win_switch_pooled, 1)}`],
      ["Units / pairs", `${num(e.n_units)} / ${num(e.n_pairs)}`], ...nullTip(nl),
      ...(nl ? [["Observed percentile in the null", pct(nl.observed_percentile, 0)]] : [])]]);
    if (!compact) svg.append("text").attr("class", "point-label").attr("x", x(e.diff)).attr("y", yE - markR - (big ? 10 : 16))
      .attr("text-anchor", "middle").attr("font-weight", 600).text(`${pp(e.diff)} ${ciTxt(e.ci)}`);
  }
  if (compact || !showUnits) return;

  // Unit strip, or one line instead of an empty axis.
  const y0 = hA;
  if (!hasUnits) {
    svg.append("text").attr("class", "na-label").attr("x", 0).attr("y", y0 + 18)
      .text("Unit-level detail is shown for all points only; break points have too few pairs per unit.");
    return;
  }
  const lim = 0.5;
  const xs = d3.scaleLinear().domain([-lim, lim]).range([150, width - 16]);
  const mid = y0 + 96, bh = 110;   // below the title and subtitle
  svg.append("text").attr("class", "panel-title").attr("x", 0).attr("y", y0 + 14).text(`Each server × match × court (${num(units.length)} units)`);
  svg.append("text").attr("class", "tick").attr("x", 0).attr("y", y0 + 30).text("dot size = pairs; values beyond ±50 pp at the edge");
  if (nl) svg.append("rect").attr("class", "null-band").attr("x", xs(nl.q025)).attr("width", Math.max(1, xs(nl.q975) - xs(nl.q025)))
    .attr("y", mid - bh / 2).attr("height", bh).attr("fill", band).attr("fill-opacity", 0.38);
  [-0.4, -0.2, 0, 0.2, 0.4].forEach(v => {
    svg.append("line").attr("class", v ? "grid-line" : "axis-line").attr("x1", xs(v)).attr("x2", xs(v)).attr("y1", mid - bh / 2).attr("y2", mid + bh / 2);
    svg.append("text").attr("class", "tick").attr("x", xs(v)).attr("y", mid + bh / 2 + 13).attr("text-anchor", "middle").text(pp(v).replace(".0 pp", " pp"));
  });
  const r = d3.scaleSqrt().domain([0, d3.max(units, u => u.n_rep + u.n_sw)]).range([0.8, 3.2]);
  const clip = v => Math.max(-lim, Math.min(lim, v));
  const jit = i => mid - bh / 2 + 4 + ((i * 7919) % 997) / 997 * (bh - 8);
  const dots = svg.append("g").selectAll("circle").data(units).join("circle")
    .attr("cx", u => xs(clip(u.diff))).attr("cy", (u, i) => jit(i)).attr("r", u => r(u.n_rep + u.n_sw))
    .attr("fill", grey).attr("fill-opacity", 0.25);
  tooltip.attach(dots, u => [`${u.server_label} — ${u.side} court`, [["Match", u.match_id],
    ["Repeat", `${pct(u.w_rep / u.n_rep, 0)} of ${num(u.n_rep)}`], ["Switch", `${pct(u.w_sw / u.n_sw, 0)} of ${num(u.n_sw)}`],
    ["Repeat − switch", pp(u.diff)], ["Runs z (1.1)", u.z == null ? "—" : u.z.toFixed(2)], ...nullTip(nl)]]);
  dots.attr("tabindex", null);   // thousands of dots: keyboard focus would be unusable
  if (e.diff != null) svg.append("line").attr("x1", xs(e.diff)).attr("x2", xs(e.diff)).attr("y1", mid - bh / 2).attr("y2", mid + bh / 2)
    .attr("stroke", ink).attr("stroke-width", 2);
}

/* ---------- (b) dose-response + (c) mechanisms ---------- */

function dotRows({ d3, theme, tooltip, svg, w, rows, title, top, rowH, labelW, footnote }) {
  const vals = rows.flatMap(r => [r.diff, ...(r.ci ?? [])]).filter(v => v != null);
  const ext = Math.max(0.01, d3.max(vals, Math.abs) ?? 0.01) * 1.15;
  const x = d3.scaleLinear().domain([-ext, ext]).range([labelW, w - 8]);
  svg.append("text").attr("class", "panel-title").attr("x", 0).attr("y", 12).text(title);
  const h = rows.length * rowH;
  svg.append("line").attr("class", "axis-line").attr("x1", x(0)).attr("x2", x(0)).attr("y1", top - 6).attr("y2", top + h);
  [-ext / 1.15, 0, ext / 1.15].forEach(v => svg.append("text").attr("class", "tick").attr("x", x(v)).attr("y", top + h + 14).attr("text-anchor", "middle").text(pp(v).replace(".0 pp", " pp")));
  rows.forEach((r, i) => {
    const y = top + i * rowH + rowH / 2;
    svg.append("text").attr("class", "tick").attr("x", 0).attr("y", y + 4).style("fill", theme.color.ink).text(r.label);
    if (r.diff == null) {
      svg.append("text").attr("class", "na-label").attr("x", labelW).attr("y", y + 4).text("not available");
      return;
    }
    const s = sig(r.ci) && !r.faint;
    const gr = svg.append("g").attr("opacity", r.faint ? 0.4 : 1);
    const col = theme.role.server, mk = theme.sigMark(s, col, theme.color.surface);
    if (r.ci?.[0] != null) gr.append("line").attr("x1", x(r.ci[0])).attr("x2", x(r.ci[1])).attr("y1", y).attr("y2", y).attr("stroke", col).attr("stroke-width", 1.6);
    const c = gr.append("circle").attr("cx", x(r.diff)).attr("cy", y).attr("r", 4.5).attr("fill", mk.fill).attr("stroke", mk.stroke).attr("stroke-width", 1.6);
    tooltip.attach(c, () => [r.label, r.tip]);
    if (s && r.labelSig) gr.append("text").attr("class", "point-label").attr("x", Math.min(x(r.diff), w - 90)).attr("y", y - 7)
      .attr("text-anchor", "middle").text(`${pp(r.diff)} ${ciTxt(r.ci)}`);
  });
  if (footnote) svg.append("text").attr("class", "ref-label").attr("x", 0).attr("y", top + h + 30).text(footnote);
}

function drawDoseAndMech({ d3, theme, tooltip, plot, g }) {
  const width = Math.max(theme.size.minWidth, plot.clientWidth || 720);
  const stack = width < 620;
  const colW = stack ? width : (width - 28) / 2;
  const rowH = 30, top = 34;
  const tiers = g.dose.filter(d => d.tier !== "no runs z");   // the tiny "no z" group is described in the note instead
  const showAce = (() => { const a = g.mechanisms.find(m => m.metric === "ace"); return a && sig(a.ci) && !sig(g.effect.ci); })();
  const hB = top + tiers.length * rowH + 24, hC = top + g.mechanisms.length * rowH + (showAce ? 40 : 24);
  const height = stack ? hB + hC + 16 : Math.max(hB, hC);
  const svg = d3.select(plot).append("svg").attr("viewBox", `0 0 ${width} ${height}`).attr("role", "img")
    .attr("aria-label", "Repeat − switch by runs-test tier, and mechanism differences");
  dotRows({ d3, theme, tooltip, svg, w: colW, top, rowH, labelW: 130, title: "(b) By how much the server switches (1.1 runs z)",
    rows: tiers.map(d => ({ label: `${d.tier} (${num(d.n_units)})`, diff: d.diff, ci: d.ci, faint: d.n_units < MIN_UNITS,
      tip: [["Repeat − switch", `${pp(d.diff)} ${ciTxt(d.ci)}`], ["Units / pairs", `${num(d.n_units)} / ${num(d.n_pairs)}`],
        ...(d.n_units < MIN_UNITS ? [["Note", `fewer than ${MIN_UNITS} units`]] : [])] })) });
  const gC = svg.append("g").attr("transform", stack ? `translate(0,${hB + 16})` : `translate(${colW + 28},0)`);
  dotRows({ d3, theme, tooltip, svg: gC, w: colW, top, rowH, labelW: 150, title: "(c) Mechanisms: repeat − switch",
    footnote: showAce ? "Repeats produce slightly more aces, but not more points won." : null,
    rows: g.mechanisms.map(m => ({ label: m.label, diff: m.diff, ci: m.ci, labelSig: true,
      tip: m.diff == null ? [["Status", "not available"]] : [["Repeat", pct(m.repeat, 1)], ["Switch", pct(m.switch, 1)], ["Difference", `${pp(m.diff)} ${ciTxt(m.ci)}`]] })) });
}

/* ---------- (d) win-stay ---------- */

function drawWinStay({ d3, theme, tooltip, plot, g }) {
  const width = Math.max(theme.size.minWidth, plot.clientWidth || 720);
  const height = 92, ws = g.win_stay;
  const svg = d3.select(plot).append("svg").attr("viewBox", `0 0 ${width} ${height}`).attr("role", "img")
    .attr("aria-label", "Share of repeats after a won and after a lost previous point on that court");
  svg.append("text").attr("class", "panel-title").attr("x", 0).attr("y", 12).text("(d) Win-stay: how often servers repeat after the previous point on that court was…");
  // Narrow domain: the two points and their CIs, always including the 50% reference.
  const vals = [ws.p_repeat_after_win, ws.p_repeat_after_loss, ...ws.ci_after_win, ...ws.ci_after_loss, 0.5].filter(v => v != null);
  const [lo, hi] = d3.extent(vals);
  const pad = (hi - lo) * 0.15 || 0.01;
  const x = d3.scaleLinear().domain([lo - pad, hi + pad]).range([80, width - 200]);
  const yW = 38, yL = 62;
  x.ticks(5).forEach(v => {
    svg.append("line").attr("class", Math.abs(v - 0.5) < 1e-9 ? "axis-line" : "grid-line").attr("x1", x(v)).attr("x2", x(v)).attr("y1", 26).attr("y2", 72);
    svg.append("text").attr("class", "tick").attr("x", x(v)).attr("y", 86).attr("text-anchor", "middle").text(pct(v, 0));
  });
  if (!x.ticks(5).some(v => Math.abs(v - 0.5) < 1e-9)) svg.append("line").attr("class", "axis-line").attr("x1", x(0.5)).attr("x2", x(0.5)).attr("y1", 26).attr("y2", 72);
  [["won", ws.p_repeat_after_win, ws.ci_after_win, ws.n_after_win, yW, theme.role.server], ["lost", ws.p_repeat_after_loss, ws.ci_after_loss, ws.n_after_loss, yL, theme.role.neutral]]
    .forEach(([k, v, ci, n, y, c]) => {
      svg.append("text").attr("class", "tick").attr("x", 0).attr("y", y + 4).style("fill", theme.color.ink).text(`…${k}`);
      if (ci?.[0] != null) svg.append("line").attr("x1", x(ci[0])).attr("x2", x(ci[1])).attr("y1", y).attr("y2", y).attr("stroke", c).attr("stroke-width", 1.6);
      const dot = svg.append("circle").attr("cx", x(v)).attr("cy", y).attr("r", 5).attr("fill", c);
      tooltip.attach(dot, () => [`Previous point ${k}`, [["Repeated", `${pct(v, 1)} [${pct(ci[0], 1)}, ${pct(ci[1], 1)}]`], ["Pairs", num(n)]]]);
    });
  // Difference label next to the pair, vertically centred between the two rows.
  const right = Math.max(x(ws.ci_after_win[1] ?? ws.p_repeat_after_win), x(ws.ci_after_loss[1] ?? ws.p_repeat_after_loss));
  svg.append("text").attr("class", "point-label").attr("x", right + 12).attr("y", (yW + yL) / 2 + 4).text(`difference ${pp(ws.diff)} ${ciTxt(ws.ci)}`);
}

/* ---------- text ---------- */

/** The line under (a) (fix.md 1.2 ②): the largest gain the CI still allows, from the same rule as takeawayFor. */
export function ruledOutText(g) {
  const e = g.effect;
  if (e.diff == null || e.ci?.[0] == null) return "";
  const [lo, hi] = e.ci;
  if (lo <= 0 && 0 <= hi) {
    const [side, bound] = e.diff >= 0 ? ["repeating", hi] : ["switching", -lo];
    return `A gain from ${side} larger than ${Math.abs(bound * 100).toFixed(1)} pp can be ruled out (upper end of the 95% CI` +
      `${g.subset === "all" ? "" : "; break points, few pairs per unit"}).`;
  }
  return `Repeating ${e.diff > 0 ? "gained" : "cost"} ${Math.abs(e.diff * 100).toFixed(1)} pp; the 95% CI ${ciTxt(e.ci)} pp excludes 0.`;
}

function noteTextRaw(doc, g, state) {
  const m = doc.meta, ck = m.checks, lg = doc.groups.find(x => x.gender === state.gender && x.subset === "all")?.logit;
  const noz = g.dose.find(d => d.tier === "no runs z");
  const logit = lg ? `Fixed-effects logit (${m.logit}): odds ratio for repeat ${lg.repeat_odds_ratio.toFixed(3)} ` +
    `[${lg.repeat_or_ci[0].toFixed(3)}, ${lg.repeat_or_ci[1].toFixed(3)}], p = ${lg.p[0].toFixed(3)}, average marginal effect ${pp(lg.repeat_ame)}; ` +
    `${num(lg.n)} serves in ${num(lg.n_groups)} server × match groups${lg.rows_without_score ? `, ${num(lg.rows_without_score)} without a running score left out` : ""}. ` : "";
  return `Sample ${m.sample}: ${m.description}, ${m.period}, ${num(m.matches)} matches${m.sample === "M" ? ", in charted matches" : ""}. ` +
    `Pairs: ${m.pairs}; ${num(ck.pairs)} pairs in ${num(ck.sequences)} sequences (${pct(ck.share_without_previous, 1)} of serves start a sequence). ` +
    `They match the 1.1 runs-test input except ${ck.single_direction_sequences_ge_10} one-direction sequences (${ck.pairs_in_single_direction_sequences_ge_10} pairs). ` +
    `Payoff: ${m.payoff}. Effect: ${m.effect}; CI: ${m.ci_method}. Grey band: ${m.null}, 2.5–97.5% range. ` +
    `(b) tiers: ${m.tiers}${noz?.n_units ? `; ${num(noz.n_units)} units without a runs z (too few T/Wide serves) are omitted` : ""}; ` +
    `tiers with fewer than ${MIN_UNITS} units are faded. (c) ${m.mechanisms}. Filled dots: CI excludes 0. ${logit}` +
    `${doc.cross_source ? `MCP vs Hawk-Eye: ${doc.cross_source.note}` : ""}`;
}

function legendHTML(theme) {
  const dot = (c, o = 1, f = c) => `<svg width="14" height="12" aria-hidden="true"><circle cx="7" cy="6" r="4.5" fill="${f}" fill-opacity="${o}" stroke="${c}" stroke-width="1.4"/></svg>`;
  return [`<span>${dot(theme.role.server)}estimate, CI excludes 0 · ${dot(theme.role.server, 1, theme.color.surface)}CI includes 0</span>`,
    `<span>${dot(theme.role.server)}(d) after a won point · ${dot(theme.role.neutral)}after a lost point</span>`,
    `<span><i class="swatch" style="width:18px;background:${theme.role.neutralLight};opacity:0.55"></i>shuffled-direction null (2.5–97.5%)</span>`,
    `<span>${dot(theme.role.neutral, 0.3)}one server × match × court (Show units; size = pairs) · faded = fewer than ${MIN_UNITS} units</span>`].join("");
}

function append(parent, tag, className) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  parent.append(el);
  return el;
}

// JSON meta text predates the restructure: show the new figure numbers.
const noteText = (...args) => renumberText(noteTextRaw(...args));
