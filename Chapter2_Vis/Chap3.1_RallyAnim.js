// Figure 3.1, animation layer (animation.md 3.1): the serve's edge fades but never disappears.
// A six-step slider over the paired rally-length bins (0–2, 3–4, …, 11+; each odd length paired with the next even
// one, so MCP's odd/even zigzag cancels). Left: one proportion bar, server share vs returner share, with the 50%
// mark and the share of all points that end in this bin. Right: the server's edge (server share − 50%) by bin;
// bins already passed are solid, those ahead light grey, the current one a large dot with its CI.
// Data: rally_win_by_role.json `balanced` (src/ch2_rally_win_by_role.py), used as is.
// Colours: blue = server, orange = returner (book convention).

import { createSlider, between } from "../Shared_Vis/anim/sliderController.js";
import { stageLayers } from "../Shared_Vis/anim/layers.js";
import { lerp } from "../Shared_Vis/anim/interp.js";
import { pct, num } from "../Shared_Vis/format.js";

const DATA = "Data/processed/ch2/rally_win_by_role.json";
const ANIM_ID = "3.1-rally";
const GENDERS = [["all", "All"], ["M", "Men"], ["W", "Women"]];
const SURFACES = [["all", "All"], ["Hard", "Hard"], ["Clay", "Clay"], ["Grass", "Grass"]];
const PLAY_MS = 800;   // animation.md: 800 ms per bin while playing

export const meta = {
  id: "Chap3.1-anim",
  title: "The server's edge, rally length by rally length",
  takeaway: "The server's edge fades in long rallies, but never disappears.",
  data: [DATA]
};

const states = new WeakMap();
const pp = v => `${v >= 0 ? "+" : "−"}${Math.abs(v * 100).toFixed(1)} pp`;
const shotsText = bin => bin === "0–2" ? "Points decided by the serve or the return"
  : bin.endsWith("+") ? `Rallies of ${bin.slice(0, -1)} shots or more` : `Rallies of ${bin} shots`;

export async function render(container, ctx) {
  const { d3, theme, tooltip, loadJSON, options = {} } = ctx;
  const data = await loadJSON(DATA);
  const state = states.get(container) ?? { gender: "all", surface: "all", pos: 0 };
  states.set(container, state);
  window.__anim?.[ANIM_ID]?.destroy();
  container.replaceChildren();
  const isStatic = Boolean(options.static);
  const sync = isStatic ? null : buildControls(container, state, () => mount());
  const legend = append(container, "div", "figure-legend");
  legend.innerHTML = legendHTML(theme);
  const plot = append(container, "div", "chart-plot");
  const note = append(container, "p", "data-note");
  let handle = null;
  mount();

  function mount() {
    if (handle) state.pos = handle.pos;
    handle?.destroy();
    plot.replaceChildren();
    sync?.();
    const order = data.balanced_bins;
    const cells = order.map(b => data.balanced.find(c => c.gender === state.gender && c.surface === state.surface && c.bin === b));
    handle = createSlider(plot, {
      d3, id: ANIM_ID, label: "Rally length", steps: captions(cells), static: isStatic, initial: state.pos, playMs: PLAY_MS, printColumns: 3,
      build: (el, { small }) => buildChart({ d3, theme, tooltip, el, small, cells })
    });
    note.textContent = noteText(data, cells, state);
  }
}

/** Step labels and captions; every number comes from the cells. */
function captions(cells) {
  const last = cells.length - 1;
  return cells.map((c, i) => {
    const won = pct(c.server_rate, 0);
    let caption = `${shotsText(c.bin)}: the server wins ${won}.`;
    if (i === 0) caption = `Points decided by the serve or the return: the server wins ${won}.`;
    if (i === last) {
      const above = c.server_ci_low > 0.5;
      caption = `Even after ${c.bin.replace("+", "")} shots, the server still wins ${won}. ` +
        (above ? "The edge fades, but never disappears." : "The edge fades to within the uncertainty of 50%.");
    }
    return { label: c.bin, caption };
  });
}

function buildChart({ d3, theme, tooltip, el, small, cells }) {
  const width = small ? 320 : Math.max(theme.size.minWidth, el.clientWidth || 760);
  const side = small || width >= 600;
  const leftW = side ? width * (small ? 0.42 : 0.4) : width;
  const height = small ? 190 : side ? 300 : 520;
  const { svg } = stageLayers(d3, el, width, height, { label: "Share of points won by server and returner, by rally length" });
  const server = theme.role.server, returner = theme.role.returner;
  const hatch = theme.addMaskedPattern(svg);

  /* left: proportion bar */
  const bx = d3.scaleLinear().domain([0, 1]).range([small ? 4 : 8, leftW - (small ? 10 : 24)]);
  const barY = small ? 70 : 110, barH = small ? 34 : 56;
  const gBar = svg.append("g");
  gBar.append("text").attr("class", "panel-title").attr("x", 0).attr("y", small ? 12 : 14).text(small ? "Points won" : "Who wins the point");
  const binLabel = gBar.append("text").attr("class", small ? "anim-readout" : "anim-readout-big").attr("x", bx(0)).attr("y", barY - (small ? 12 : 18));
  const segS = gBar.append("rect").attr("y", barY).attr("height", barH).attr("fill", server);
  const segR = gBar.append("rect").attr("y", barY).attr("height", barH).attr("fill", returner);
  const segMask = gBar.append("rect").attr("y", barY).attr("height", barH).attr("fill", hatch).attr("opacity", 0);
  const ciS = gBar.append("line").attr("stroke", theme.color.ink).attr("stroke-width", 1.5).attr("y1", barY + barH / 2).attr("y2", barY + barH / 2);
  gBar.append("line").attr("class", "ref-tick").attr("x1", bx(0.5)).attr("x2", bx(0.5)).attr("y1", barY - 6).attr("y2", barY + barH + 6);
  gBar.append("text").attr("class", "ref-label").attr("x", bx(0.5)).attr("y", barY + barH + 18).attr("text-anchor", "middle").text("50%");
  // Labels sit inside the segments: light text on blue, dark text on orange (orange has low contrast with the page).
  const labS = gBar.append("text").attr("class", "anim-readout").attr("y", barY + barH / 2).attr("dy", "0.32em").style("fill", theme.color.surface);
  const labR = gBar.append("text").attr("class", "anim-readout").attr("y", barY + barH / 2).attr("dy", "0.32em").attr("text-anchor", "end");
  if (!small) {
    gBar.append("text").attr("class", "tick").attr("x", bx(0)).attr("y", barY + barH + 18).text("server");
    gBar.append("text").attr("class", "tick").attr("x", bx(1)).attr("y", barY + barH + 18).attr("text-anchor", "end").text("returner");
  }
  const shareLine = gBar.append("text").attr("class", "axis-title").attr("x", bx(0)).attr("y", barY + barH + (small ? 34 : 44));
  const nLine = small ? null : gBar.append("text").attr("class", "tick").attr("x", bx(0)).attr("y", barY + barH + 62);
  const hover = gBar.append("rect").attr("x", bx(0)).attr("y", barY).attr("width", bx(1) - bx(0)).attr("height", barH).attr("fill", "transparent");

  /* right: the server's edge by bin */
  const g = svg.append("g").attr("transform", side ? `translate(${leftW + (small ? 10 : 28)},0)` : `translate(0,${300})`);
  const rw = side ? width - leftW - (small ? 10 : 28) : width;
  const rh = side ? height : 220;
  const m = small ? { l: 30, r: 6, t: 22, b: 22 } : { l: 48, r: 10, t: 30, b: 46 };
  const x = d3.scalePoint().domain(cells.map(c => c.bin)).range([m.l + 10, rw - m.r - 10]);
  const yMax = Math.max(0.16, d3.max(cells, c => c.server_ci_high - 0.5) + 0.02);
  const y = d3.scaleLinear().domain([-0.02, yMax]).range([rh - m.b, m.t]).nice();
  g.append("text").attr("class", "panel-title").attr("x", 0).attr("y", small ? 12 : 14).text("Server's edge over 50%");
  y.ticks(small ? 3 : 5).forEach(v => {
    g.append("line").attr("class", "grid-line").attr("x1", m.l).attr("x2", rw - m.r).attr("y1", y(v)).attr("y2", y(v));
    g.append("text").attr("class", "tick").attr("text-anchor", "end").attr("x", m.l - 5).attr("y", y(v)).attr("dy", "0.32em").text(v === 0 ? "0" : pp(v).replace(".0 pp", " pp"));
  });
  g.append("line").attr("class", "ref-tick").attr("x1", m.l).attr("x2", rw - m.r).attr("y1", y(0)).attr("y2", y(0));
  cells.forEach(c => g.append("text").attr("class", "tick").attr("text-anchor", "middle").attr("x", x(c.bin)).attr("y", rh - m.b + 14).text(c.bin));
  if (!small) {
    g.append("text").attr("class", "axis-title").attr("text-anchor", "middle").attr("x", (m.l + rw - m.r) / 2).attr("y", rh - 8).text("Rally length (shots, serve included)");
    g.append("text").attr("class", "axis-title").attr("text-anchor", "middle").attr("transform", `translate(11,${(m.t + rh - m.b) / 2}) rotate(-90)`).text("Server share − 50% (pp)");
  }
  const edge = c => c.server_rate - 0.5;
  const pts = cells.map(c => [x(c.bin), y(edge(c))]);
  g.append("path").attr("d", d3.line()(pts)).attr("fill", "none").attr("stroke", theme.role.neutralLight).attr("stroke-width", 2);
  const ghost = g.selectAll("circle.ghost").data(cells).join("circle").attr("class", "ghost")
    .attr("cx", c => x(c.bin)).attr("cy", c => y(edge(c))).attr("r", small ? 2.5 : 3.5);
  const walked = g.append("path").attr("fill", "none").attr("stroke", server).attr("stroke-width", small ? 2 : 2.5);
  const ci = g.append("line").attr("stroke", server).attr("stroke-width", small ? 1.5 : 2);
  const dot = g.append("circle").attr("r", small ? 5 : 8).attr("fill", server).attr("stroke", theme.color.surface).attr("stroke-width", 2);
  const dotLabel = g.append("text").attr("class", "point-label");

  let cur = cells[0];
  const tipRows = c => [`${shotsText(c.bin)}`, [["Server won", `${pct(c.server_rate, 1)} [${pct(c.server_ci_low, 1)}, ${pct(c.server_ci_high, 1)}]`],
    ["Returner won", pct(c.returner_rate, 1)], ["Edge", pp(edge(c))], ["Points", num(c.n)], ["Share of all points", pct(c.share_of_points, 1)]]];
  if (!small) {
    tooltip.attach(ghost, tipRows);
    tooltip.attach(hover, () => tipRows(cur));
    tooltip.attach(dot, () => tipRows(cur));
  }

  return pos => {
    const { a, b, t } = between(pos, cells.length);
    const A = cells[a], B = cells[b];
    const L = k => lerp(A[k], B[k], t);
    const s = L("server_rate");
    cur = t < 0.5 ? A : B;
    // Bar: the two segments always sum to 100% (returner = 1 − server, as in the data).
    segS.attr("x", bx(0)).attr("width", bx(s) - bx(0));
    segR.attr("x", bx(s)).attr("width", bx(1) - bx(s));
    segMask.attr("x", bx(0)).attr("width", bx(1) - bx(0)).attr("opacity", cur.masked ? 0.6 : 0);
    ciS.attr("x1", bx(L("server_ci_low"))).attr("x2", bx(L("server_ci_high")));
    labS.attr("x", bx(0) + 8).text(pct(s, 0));
    labR.attr("x", bx(1) - 8).text(pct(1 - s, 0));
    binLabel.text(t === 0 ? `${A.bin} shots` : `${A.bin} → ${B.bin}`);
    shareLine.text(`${pct(L("share_of_points"), 0)} of all points end here`);
    nLine?.text(`n = ${num(Math.round(L("n")))} points${cur.masked ? " (masked: n < 30)" : ""}`);
    // Line: solid up to the current position, grey beyond.
    const upto = pts.slice(0, a + 1).concat(t > 0 ? [[lerp(pts[a][0], pts[b][0], t), lerp(pts[a][1], pts[b][1], t)]] : []);
    walked.attr("d", d3.line()(upto));
    ghost.attr("fill", (c, i) => i <= a ? server : theme.role.neutralLight);
    const cx = lerp(x(A.bin), x(B.bin), t);
    dot.attr("cx", cx).attr("cy", y(s - 0.5));
    ci.attr("x1", cx).attr("x2", cx).attr("y1", y(L("server_ci_low") - 0.5)).attr("y2", y(L("server_ci_high") - 0.5));
    // Label beside the dot, on the side facing the middle of the chart, so it never meets the axis labels.
    const right = pos < (cells.length - 1) / 2;
    dotLabel.attr("x", cx + (right ? 12 : -12)).attr("y", y(s - 0.5) - 10).attr("text-anchor", right ? "start" : "end").text(pp(s - 0.5));
  };
}

/* ---------- controls, legend, note ---------- */

function buildControls(container, state, onChange) {
  const wrap = append(container, "div", "chart-controls");
  const syncs = [["Gender", "gender", GENDERS], ["Surface", "surface", SURFACES]].map(([label, key, choices]) => {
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

function legendHTML(theme) {
  const sw = c => `<svg viewBox="0 0 18 12"><rect x="1" y="1" width="16" height="10" fill="${c}"/></svg>`;
  const ln = (c, w = 2) => `<svg viewBox="0 0 18 12"><line x1="1" x2="17" y1="6" y2="6" stroke="${c}" stroke-width="${w}"/></svg>`;
  return [`<span>${sw(theme.role.server)}server won</span>`, `<span>${sw(theme.role.returner)}returner won</span>`,
    `<span>${ln(theme.color.ink, 1.5)}95% CI (match bootstrap)</span>`,
    `<span>${ln(theme.role.server)}lengths passed</span>`, `<span>${ln(theme.role.neutralLight)}lengths ahead</span>`,
    `<span><svg viewBox="0 0 18 12"><rect x="1" y="1" width="16" height="10" fill="url(#${theme.MASKED_PATTERN_ID})" stroke="${theme.color.ink3}"/></svg>fewer than 30 points (masked)</span>`].join("");
}

function noteText(data, cells, state) {
  const m = data.meta;
  const n = cells.reduce((k, c) => k + (c?.n ?? 0), 0);
  return `Sample M: ${m.description}, ${num(m.matches)} matches, ${m.period}; in charted matches only. ` +
    `${state.gender === "all" ? "Men and women" : state.gender === "M" ? "Men" : "Women"}, ${state.surface === "all" ? "all surfaces" : state.surface}; ` +
    `${num(n)} points. Rally length: ${m.rally_definition}. Each odd length is paired with the next even one ` +
    `(MCP's last counted shot belongs to the point winner, so single lengths zigzag). CI: ${m.ci_method}.`;
}

function append(parent, tag, className) {
  const e = document.createElement(tag);
  if (className) e.className = className;
  parent.append(e);
  return e;
}
