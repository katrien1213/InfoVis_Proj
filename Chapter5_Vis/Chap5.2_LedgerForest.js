// Figure 5.2 — The chessboard ledger. Forest plot of the study's findings on one axis (effect on points won, pp),
// grouped as choices / structure / skill / pressure. A 3-step slider moves each row from the naive comparison to
// "same player, same match" to "same score"; rows that move leave a faint ghost at the previous step, rows without
// a corrected version stay still. Results that are not in pp (r, ρ, km/h, cm) sit in a note column.
// Data: conclusion_ledger.json (src/ch5_ledger.py). Static (#print) / compact: last step with the previous step's ghost.

import { num } from "../Shared_Vis/format.js";
import { renumber, renumberAnchor } from "../Shared_Vis/figures.js";
// The ledger stores pre-restructure figure numbers; renumber() maps them (old "4.2" = Appendix A8, not the new 4.2).

const DATA = "Data/processed/ch5/conclusion_ledger.json";

export const meta = {
  id: "5.2",
  title: "The chessboard ledger",
  takeaway: "Compared like with like, the tactical choices stay near zero, the serve and skill stay large, and most of the break-point gap goes away.",
  data: [DATA]
};

const CONFIG = {
  levels: [["naive", "Naive"], ["same_match", "Same player, same match"], ["same_score", "Same score"]],
  groups: { choice: "Choices", structure: "Structure: the serve", skill: "Execution: skill", pressure: "Pressure: break points" },
  pressureNote: "Most of the break-point gap was who was serving. What remains is the returner stepping back (4.3).",
  short: {
    choice_1_1a: "Same zone twice in a row", choice_1_1b: "Widest vs straightest shots", choice_2_1d: "Serve direction beyond chance",
    choice_2_1e_m: "Repeat vs switch serve (charted)", choice_2_1e_h: "Repeat vs switch serve (Hawk-Eye)",
    choice_4_2: "Riskiest vs safest players", choice_2_2c: "Tactical variety",
    structure_2_1b: "Server, all points", structure_2_1b_11: "Server, rallies of 11+ shots",
    skill_3_1a: "Top 10 vs outside top 100",
    pressure_4_2b: "Server on break points (charted)", pressure_4_2c: "First serves in on break points",
    pressure_4_2d: "Server on break points (Hawk-Eye)"
  },
  transitionMs: 400,
  rowH: 34, groupH: 26
};

const states = new WeakMap();
const reduce = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;

export async function render(container, ctx) {
  const { d3, theme, tooltip, loadJSON, options = {} } = ctx;
  const data = await loadJSON(DATA);
  states.get(container)?.stop?.();
  container.replaceChildren();

  const isStatic = Boolean(options.static || options.compact);
  const last = CONFIG.levels.length - 1;
  const state = { v: isStatic ? last : (states.get(container)?.v ?? 0), anim: null };
  states.set(container, { get v() { return state.v; }, stop: () => state.anim?.interrupt?.() });

  const main = data.rows.filter(r => r.axis === "main");
  const notes = data.rows.filter(r => r.axis === "note");
  // 2.3 is a correlation: it keeps its place among the choices, with its value in the note column.
  const rowsShown = data.rows.filter(r => r.axis === "main" || r.note_for === null);
  const notesFor = id => notes.filter(n => (n.note_for ?? n.id) === id);

  if (!options.compact) {
    append(container, "p", "chart-takeaway", meta.takeaway);
    container.append(legend(theme));
  }
  const slider = isStatic ? null : makeSlider(container, state, go, drag);

  const width = Math.max(320, container.clientWidth || 720);
  const wide = width >= 760 && !options.compact;
  const labelW = Math.min(250, Math.max(170, width * 0.3));
  const noteW = wide ? 200 : 0;
  const m = { top: 30, right: 14 + noteW, bottom: 44, left: labelW };
  const layout = layoutRows(rowsShown);
  const height = m.top + layout.height + m.bottom;
  const iw = width - m.left - m.right;

  const extent = d3.max(main.flatMap(r => CONFIG.levels.map(([k]) => r.estimates[k])
    .filter(e => !e.biased).flatMap(e => [e.value, e.ci_low, e.ci_high]).filter(v => v !== null).map(Math.abs)));
  const lim = Math.ceil(extent + 0.5);
  const x = d3.scaleLinear([-lim, lim], [0, iw]);

  const svg = d3.select(container).append("svg").attr("viewBox", `0 0 ${width} ${height}`).attr("role", "img")
    .attr("aria-label", "Forest plot of the study's findings, in percentage points of points won")
    .style("width", "100%").style("height", "auto").style("display", "block");
  const g = svg.append("g").attr("transform", `translate(${m.left},${m.top})`);

  // Axes and zero line.
  g.append("g").attr("transform", `translate(0,${layout.height})`).call(d3.axisBottom(x).ticks(Math.min(13, iw / 45)).tickFormat(v => v > 0 ? `+${v}` : v < 0 ? `−${-v}` : "0"))
    .call(a => a.append("text").attr("x", iw / 2).attr("y", 34).attr("text-anchor", "middle").attr("fill", theme.color.ink2)
      .text("Effect on points won (percentage points)"));
  g.append("g").call(d3.axisTop(x).ticks(Math.min(13, iw / 45)).tickFormat(() => ""));
  g.append("line").attr("x1", x(0)).attr("x2", x(0)).attr("y1", -6).attr("y2", layout.height).attr("stroke", theme.color.ink).attr("stroke-width", 1);
  g.append("text").attr("x", x(0) - 6).attr("y", -10).attr("text-anchor", "end").attr("font-size", 11).attr("fill", theme.color.ink3).text("← less");
  g.append("text").attr("x", x(0) + 6).attr("y", -10).attr("font-size", 11).attr("fill", theme.color.ink3).text("more →");
  if (wide) g.append("text").attr("x", iw + 16).attr("y", -10).attr("font-size", 11).attr("fill", theme.color.ink3).text("Not in percentage points");

  // Group headers, with the pressure note that fades in from the second step.
  for (const h of layout.headers) {
    g.append("text").attr("x", -m.left + 4).attr("y", h.y + 17).attr("font-size", 12).attr("font-weight", 600)
      .attr("fill", theme.color.ink).text(CONFIG.groups[h.group]);
    g.append("line").attr("x1", -m.left + 4).attr("x2", iw + noteW).attr("y1", h.y + 22).attr("y2", h.y + 22).attr("stroke", theme.color.rule);
  }
  const pHead = layout.headers.find(h => h.group === "pressure");
  const pressureNote = g.append("text").attr("x", x(-lim) + 4).attr("y", layout.pressureEnd + 16).attr("font-size", 12)
    .attr("font-style", "italic").attr("fill", theme.color.ink2).text(CONFIG.pressureNote)
    .attr("stroke", theme.color.surface).attr("stroke-width", 4).attr("paint-order", "stroke");
  if (pHead) fitText(pressureNote, iw + noteW - 8);

  // Rows.
  const rowG = g.selectAll("g.row").data(rowsShown, d => d.id).join("g").attr("class", "row")
    .attr("transform", d => `translate(0,${layout.y.get(d.id)})`).style("cursor", "pointer")
    .on("click", (ev, d) => { location.hash = renumberAnchor(d.fig_anchor); })
    .on("mouseenter", (ev, d) => tooltip.show(ev, `${CONFIG.short[d.id] ?? d.label} · Figure ${renumber(d.source_fig)}`, tipRows(d)))
    .on("mousemove", tooltip.move).on("mouseleave", tooltip.hide);
  rowG.append("rect").attr("x", -m.left).attr("y", -CONFIG.rowH / 2).attr("width", width).attr("height", CONFIG.rowH).attr("fill", "transparent");
  rowG.append("text").attr("x", -m.left + 14).attr("y", -2).attr("font-size", 12).attr("fill", theme.color.ink)
    .text(d => CONFIG.short[d.id] ?? d.label);
  rowG.append("text").attr("class", "sub").attr("x", -m.left + 14).attr("y", 11).attr("font-size", 10).attr("fill", theme.color.ink3);

  const isMain = d => d.axis === "main";
  const ghost = rowG.filter(isMain).append("g").attr("opacity", 0.28);
  ghost.append("line").attr("stroke", theme.color.ink2).attr("stroke-width", 2);
  ghost.append("path").attr("fill", theme.color.ink2);
  const cur = rowG.filter(isMain).append("g");
  cur.append("line").attr("class", "ci").attr("stroke", theme.color.ink).attr("stroke-width", 2);
  cur.append("path").attr("class", "mark").attr("stroke", theme.color.ink).attr("stroke-width", 1.5);
  const biasText = rowG.filter(d => d.estimates.same_score.biased).append("text").attr("x", x(0) + 8).attr("y", 4)
    .attr("font-size", 11).attr("font-style", "italic").attr("fill", theme.color.ink2).text(d => `biased by construction, see ${renumber(d.source_fig)}`)
    .attr("stroke", theme.color.surface).attr("stroke-width", 4).attr("paint-order", "stroke");
  rowG.filter(d => !isMain(d)).append("text").attr("x", x(0) + 8).attr("y", 4).attr("font-size", 11).attr("fill", theme.color.ink3)
    .text(wide ? "not in pp — see notes →" : "not in pp — see notes below");

  // Notes (right column when wide, a list below otherwise).
  const noteText = wide ? rowG.append("text").attr("x", iw + 16).attr("y", 4).attr("font-size", 11).attr("fill", theme.color.ink2) : null;
  const noteList = wide || options.compact ? null : append(container, "ul", "ledger-notes");
  if (noteList) noteList.style.cssText = "margin: 6px 0 0; padding-left: 18px; font-size: var(--fs-s); color: var(--ink-2);";

  if (!options.compact) {
    append(container, "p", "data-note", noteTextLine(data));
  }

  const sym = (d, size) => d3.symbol(d.sample === "H" ? d3.symbolCircle : d3.symbolSquare, size)();
  draw(state.v);

  function go(target) {
    target = Math.max(0, Math.min(last, target));
    state.anim?.interrupt();
    const from = state.v;
    if (reduce() || from === target) return draw(target);
    state.anim = d3.select(container).transition().duration(CONFIG.transitionMs).ease(d3.easeCubicInOut)
      .tween("level", () => t => draw(from + (target - from) * t));
  }
  function drag(v) { state.anim?.interrupt(); draw(v); }

  function draw(v) {
    state.v = v;
    slider?.update(v);
    const whole = Math.abs(v - Math.round(v)) < 1e-3 ? Math.round(v) : null;
    // Ghost = the previous whole step: the step below when resting on a step, the floor when between steps.
    const ghostLevel = whole === null ? Math.floor(v) : Math.max(0, whole - 1);
    const shownLevel = Math.round(v);

    cur.each(function (d) {
      const e = at(d, v), s = d3.select(this);
      const hide = biasedShare(d, v);
      s.attr("opacity", 1 - hide);
      s.select("line.ci").attr("x1", e.lo === null ? x(e.value) : x(e.lo)).attr("x2", e.hi === null ? x(e.value) : x(e.hi));
      s.select("path.mark").attr("d", sym(d, 70)).attr("transform", `translate(${x(e.value)},0)`)
        // Book rule (fix.md ②): filled = 95% CI excludes 0; hollow = includes 0 or no CI in the source.
        .attr("fill", e.lo !== null && (e.lo > 0 || e.hi < 0) ? theme.color.ink : theme.color.surface);
    });
    ghost.each(function (d) {
      const gE = level(d, ghostLevel), nowE = at(d, v), s = d3.select(this);
      const same = d.no_correction || gE.biased || (whole === 0) || Math.abs(gE.value - nowE.value) < 0.05;
      s.attr("display", same ? "none" : null);
      s.select("line").attr("x1", x(gE.ci_low ?? gE.value)).attr("x2", x(gE.ci_high ?? gE.value));
      s.select("path").attr("d", sym(d, 60)).attr("transform", `translate(${x(gE.value)},0)`);
    });
    biasText.attr("opacity", d => biasedShare(d, v));
    rowG.select("text.sub").text(d => subText(d, shownLevel));
    pressureNote.attr("opacity", Math.max(0, Math.min(1, (v - 0.5) * 2)));

    const noteFor = d => notesFor(d.id).map(n => noteValue(n, shownLevel)).join("; ");
    noteText?.text(d => noteFor(d));
    if (noteList) noteList.innerHTML = rowsShown.filter(d => notesFor(d.id).length)
      .map(d => `<li><b>${esc(CONFIG.short[d.id] ?? d.label)}</b> (Figure ${esc(renumber(d.source_fig))}): ${esc(noteFor(d))}</li>`).join("");
  }
}

/* ---------- Values per level ---------- */

const KEYS = CONFIG.levels.map(([k]) => k);
const level = (d, i) => d.estimates[KEYS[i]];

/** Linear interpolation between neighbouring levels; a biased level is replaced by the one before it. */
function at(d, v) {
  const i = Math.min(KEYS.length - 2, Math.floor(v)), t = v - i;
  const a = level(d, i), b0 = level(d, i + 1), b = b0.biased ? a : b0;
  const lerp = (p, q) => p === null || q === null ? null : p + (q - p) * t;
  return { value: lerp(a.value, b.value), lo: lerp(a.ci_low, b.ci_low), hi: lerp(a.ci_high, b.ci_high) };
}

/** 0 → marks fully shown; 1 → hidden (only for a biased level, fading in over the last step). */
function biasedShare(d, v) {
  const idx = KEYS.findIndex(k => d.estimates[k].biased);
  return idx < 0 ? 0 : Math.max(0, Math.min(1, v - (idx - 1)));
}

function subText(d, shown) {
  const e = level(d, shown);
  const status = d.no_correction ? "no correction needed"
    : e.biased ? "same score biased by construction"
    : e.carried ? "no score control: step 2 kept"
    : null;
  const ci = d.axis === "main" && e.ci_low === null ? "no CI in source" : null;
  return [`Figure ${renumber(d.source_fig)}`, d.sample === "H" ? "Hawk-Eye" : "charted", status, ci].filter(Boolean).join(" · ");
}

const signed = (v, digits = 1) => `${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(v).toFixed(digits)}`;
const fmtPP = v => v === null ? "—" : `${signed(v)} pp`;

function noteValue(n, shown) {
  const e = level(n, shown);
  const ci = e.ci_low === null ? "" : ` [${signed(e.ci_low, n.unit === "r" || n.unit === "rho" ? 2 : 1)}, ${signed(e.ci_high, n.unit === "r" || n.unit === "rho" ? 2 : 1)}]`;
  if (n.unit === "r") return `r = ${signed(e.value, 2).replace("−0.00", "0.00")}${ci} (ranks controlled)`;
  if (n.unit === "rho") return `ρ ${n.id.endsWith("_m") ? "men" : "women"} ${signed(e.value, 2)}${ci}`;
  if (n.unit === "km/h") return `first-serve speed ${signed(e.value)} km/h${ci}`;
  if (n.unit === "cm") return `return contact ${signed(e.value, 0)} cm further back${ci.replace(/\.\d/g, "")}`;
  return `${e.value}`;
}

function tipRows(d) {
  if (d.axis !== "main") return [["Value", noteValue(d, 1)], ["Sample", d.sample], ["n", `${num(d.n)} ${d.n_label}`]];
  const rows = CONFIG.levels.map(([k, label]) => {
    const e = d.estimates[k];
    return [label, e.biased ? `${fmtPP(e.value)} (biased, not drawn)` : `${fmtPP(e.value)}${e.ci_low === null ? " (no CI)" : ` [${fmtPP(e.ci_low)}, ${fmtPP(e.ci_high)}]`}${e.carried ? " (kept)" : ""}`];
  });
  rows.push(["n", `${num(d.n)} ${d.n_label}`], ["Sample", d.sample === "H" ? "H (Hawk-Eye)" : "M (charted matches)"]);
  if (d.level_note) rows.push(["Note", d.level_note]);
  rows.push(["Click", `open Figure ${renumber(d.source_fig)}`]);
  return rows;
}

/* ---------- Layout and controls ---------- */

function layoutRows(rows) {
  const y = new Map(), headers = [];
  let cursor = 0, group = null, pressureEnd = 0;
  for (const r of rows) {
    if (r.group !== group) {
      group = r.group;
      headers.push({ group, y: cursor });
      cursor += CONFIG.groupH;
    }
    y.set(r.id, cursor + CONFIG.rowH / 2);
    cursor += CONFIG.rowH;
    if (group === "pressure") pressureEnd = cursor;
  }
  return { y, headers, pressureEnd, height: cursor + 24 };   // room for the pressure note below the last group
}

function makeSlider(container, state, go, drag) {
  const last = CONFIG.levels.length - 1, thumb = 16;
  const box = append(container, "div", "ledger-slider");
  box.style.cssText = "position: relative; margin: 2px 0 10px; padding-bottom: 30px;";
  const input = append(box, "input");
  Object.assign(input, { type: "range", min: 0, max: last, step: 0.01, value: state.v });
  input.style.cssText = "width: 100%; margin: 0; accent-color: var(--ink);";
  input.setAttribute("aria-label", "Comparison: naive, same player and match, same score");
  input.addEventListener("input", () => drag(Number(input.value)));
  input.addEventListener("keydown", ev => {
    const dir = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[ev.key];
    if (!dir) return;
    ev.preventDefault();
    go(dir > 0 ? Math.min(last, Math.floor(state.v + 1e-6) + 1) : Math.max(0, Math.ceil(state.v - 1e-6) - 1));
  });
  const ticks = CONFIG.levels.map(([, label], i) => {
    const b = append(box, "button", "filter-button", label);
    b.type = "button";
    b.style.cssText = `position: absolute; top: 26px; white-space: nowrap; left: calc(${thumb / 2}px + (100% - ${thumb}px) * ${i / last});
      transform: translateX(${i === 0 ? "-12%" : i === last ? "-88%" : "-50%"});`;
    b.addEventListener("click", () => go(i));
    return b;
  });
  return {
    update(v) {
      input.value = v;
      const whole = Math.abs(v - Math.round(v)) < 1e-3;
      input.setAttribute("aria-valuetext", whole ? CONFIG.levels[Math.round(v)][1] : "between steps");
      ticks.forEach((b, i) => b.setAttribute("aria-pressed", String(Math.abs(v - i) < 1e-3)));
    }
  };
}

/** Shrinks a long SVG line to fit (font size), so the pressure note never runs past the chart. */
function fitText(sel, maxW) {
  const node = sel.node();
  const w = node.getComputedTextLength?.() ?? 0;
  if (w > maxW) sel.attr("font-size", Math.max(9, 12 * maxW / w));
}

function legend(theme) {
  const el = document.createElement("div");
  el.className = "figure-legend";
  const ink = theme.color.ink;
  el.innerHTML =
    `<span><svg viewBox="0 0 12 12"><circle cx="6" cy="6" r="4" fill="${ink}"/></svg>Hawk-Eye (H)</span>` +
    `<span><svg viewBox="0 0 12 12"><rect x="2" y="2" width="8" height="8" fill="${ink}"/></svg>charted matches (M)</span>` +
    `<span><svg viewBox="0 0 18 12"><line x1="0" y1="6" x2="18" y2="6" stroke="${ink}" stroke-width="2"/></svg>95% CI</span>` +
    `<span>filled: 95% CI excludes 0 · <svg viewBox="0 0 12 12"><rect x="2" y="2" width="8" height="8" fill="${theme.color.surface}" stroke="${ink}" stroke-width="1.5"/></svg>hollow: CI includes 0, or no CI in the source</span>` +
    `<span><svg viewBox="0 0 18 12"><line x1="0" y1="6" x2="18" y2="6" stroke="${theme.color.ink2}" stroke-width="2" opacity="0.3"/><rect x="5" y="2" width="8" height="8" fill="${theme.color.ink2}" opacity="0.3"/></svg>previous step</span>`;
  return el;
}

function noteTextLine(data) {
  const s = data.meta.samples;
  return `Samples: M = ${s.M} (in charted matches); H = ${s.H}. Each value is read from its chapter's data via ` +
    `conclusion_ledger.json, not re-estimated. "Same player, same match" pairs each server or player with themselves ` +
    `(A8 and 4.2: the same player across matches); "same score" compares 30-40 / AD-out with 30-30 / deuce. Rows without ` +
    `a corrected version keep one value. Click a row to open its figure.`;
}

function append(parent, tag, className, text) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text !== undefined) el.textContent = text;
  parent.append(el);
  return el;
}

const esc = v => String(v).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
