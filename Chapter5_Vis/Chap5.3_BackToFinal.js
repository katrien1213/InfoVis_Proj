// Figure 5.3 — Back to the final. The Introduction's timeline (same controls, jump buttons and sparkline track)
// drives the win-probability curve of the 2025 Roland Garros final; an independent 3-step layer slider adds
// "+ Break points" (the book's break-point colour; filled = broken, hollow = saved) and "+ Biggest points"
// (the 10 highest-leverage points). Any timeline × layer combination is drawn from (k, layer) alone.
// Below: the principles table from conclusion_ledger.json, each row linking to its evidence.

import { CONFIG as INTRO, styleBlock } from "../Intro_Vis/Intro_ScoreTimeline.js";
import { makeTimeline } from "../Intro_Vis/intro_timeline.js";
import { makeCurve } from "../Intro_Vis/intro_panels.js";
import { append, surname, scoreLine } from "../Intro_Vis/intro_util.js";
import { pct } from "../Shared_Vis/format.js";
import { renumberText, renumber, renumberAnchor } from "../Shared_Vis/figures.js";
// The ledger stores pre-restructure figure numbers; renumber() maps them (old "4.2" = Appendix A8, not the new 4.2).

const FINAL = "Data/processed/intro/intro_winprob.json";
const LEDGER = "Data/processed/ch5/conclusion_ledger.json";

export const meta = {
  id: "5.3",
  title: "Back to the final",
  takeaway: "In the final, the biggest points came late and were decided quickly; the principles of the book, with how sure we are of each.",
  data: [FINAL, LEDGER]
};

const CONFIG = {
  layers: ["Win probability", "+ Break points", "+ Biggest points"],
  closing: "The court is a chessboard, but a tilted one: the serve and skill set the slope, and the tactics are played at the margins.",
  badgeGap: 18     // minimum spacing (px) between the numbered badges of the 10 biggest points
};

const states = new WeakMap();

export async function render(container, ctx) {
  const { d3, theme, tooltip, loadJSON, options = {} } = ctx;
  const [data, ledger] = await Promise.all([loadJSON(FINAL), loadJSON(LEDGER)]);
  const prev = states.get(container);
  prev?.stop?.();
  container.replaceChildren();

  const N = data.points.length;
  const players = data.summary.players;
  const isStatic = Boolean(options.static || options.compact);
  const width = Math.max(320, container.clientWidth || 720);
  const wide = width >= 700 && !options.compact;
  const plotW = wide ? width - INTRO.asideWidth - 16 : width;
  const margin = { top: 24, right: 16, bottom: 36, left: 50 };
  const state = { k: isStatic ? N : (prev?.k ?? N), layer: isStatic ? 2 : (prev?.layer ?? 0), input: "match", reveal: true, speed: 1 };
  const bpColour = theme.role.pressure;   // the book's break-point colour (3.1, 4.x)
  const X = {
    d3, theme, tooltip, data, players, state, cfg: INTRO, margin, plotW, width, isStatic,
    colour: p => INTRO.colour[p] ?? theme.color.ink,
    x: d3.scaleLinear([0, N], [0, plotW - margin.left - margin.right]),
    setK: k => setK(k)
  };

  const root = append(container, "div", "intro-root");
  if (!wide) root.classList.add("intro-narrow");
  if (!isStatic) root.tabIndex = 0;
  root.append(styleBlock(), localStyle());
  if (!options.compact) {
    append(root, "p", "chart-takeaway", `${ledger.final.summary_sentence} ${breakPointLine(ledger, players)}`);
    root.append(legend(X, bpColour));
  }

  const timeline = isStatic ? null : makeTimeline(root, X, { onChange: drawAt, ignoreKeysIn: ".layer-slider, .principles" });
  const layerUI = isStatic ? null : makeLayerSlider(root, state, v => { state.layer = v; drawAt(state.k); });

  const curve = makeCurve(root, X);
  const layers = makeLayers(curve, X, ledger, bpColour, n => setK(n));
  const info = options.compact ? null : append(root, "div", "final-info");

  if (!options.compact) {
    principlesTable(append(root, "div", "principles"), ledger);
    append(root, "p", "final-closing", CONFIG.closing);
    append(root, "p", "data-note", noteText(data, ledger));
  }

  curve.redraw(0);
  setK(state.k);
  states.set(container, { get k() { return state.k; }, get layer() { return state.layer; }, stop: () => { timeline?.stop(); tooltip.hide(); } });

  function setK(k) {
    if (timeline) timeline.setK(k);
    else { state.k = Math.max(0, Math.min(N, Math.round(k))); drawAt(state.k); }
  }
  function drawAt(k) {
    curve.update(k);
    layers.update(k, state.layer);
    layerUI?.update(state.layer);
    if (info) info.innerHTML = infoHTML(ledger, players, X, k, state.layer, bpColour);
  }
}

/* ---------- Layers on the curve ---------- */

function makeLayers(curve, X, ledger, bpColour, jump) {
  const { d3, theme, tooltip, data, players } = X;
  const { g, x, y, ih, iw } = curve;
  const prob = n => data.prob.match[n - 1];   // the state before point n, where the point was played for
  const bpG = g.append("g");
  const topG = g.append("g");

  const bps = ledger.final.break_points;
  const bpDots = bpG.selectAll("circle").data(bps).join("circle").attr("r", 4.2)
    .attr("cx", d => x(d.n - 1)).attr("cy", d => y(prob(d.n))).attr("stroke", bpColour).attr("stroke-width", 1.6)
    .attr("fill", d => d.saved ? theme.color.surface : bpColour).style("cursor", "pointer")
    .on("mouseenter", (ev, d) => tooltip.show(ev, `Break point · point ${d.n}`, [
      ["Score before", scoreLine({ ...d, tiebreak: false }, players)], ["Server", surname(d.server)],
      ["Outcome", d.saved ? "saved" : "broken"], [`P(${surname(players[0])} wins) before`, pct(prob(d.n), 1)]]))
    .on("mousemove", tooltip.move).on("mouseleave", tooltip.hide).on("click", (ev, d) => jump(d.n));

  // Numbered badges in a lane near the bottom of the plot, spread so they never overlap, joined to their points.
  const top = ledger.final.top10;
  const lane = ih - 14;
  const bx = dodge(top.map(t => x(t.n - 1)), CONFIG.badgeGap, 10, iw - 10);
  const badge = topG.selectAll("g.badge").data(top).join("g").attr("class", "badge").style("cursor", "pointer")
    .on("mouseenter", (ev, d) => tooltip.show(ev, `Biggest point #${d.rank} · point ${d.n}`, [
      ["Score before", scoreLine({ ...d }, players)], ["Server", surname(d.server)], ["Won by", surname(d.winner)],
      ["Rally length", d.rally === null ? "not coded" : `${d.rally} shot${d.rally === 1 ? "" : "s"}`],
      ["How it ended", d.method_label], ["Leverage", `${(d.lev * 100).toFixed(1)} pp`]]))
    .on("mousemove", tooltip.move).on("mouseleave", tooltip.hide).on("click", (ev, d) => jump(d.n));
  badge.append("line").attr("x1", (d, i) => bx[i]).attr("y1", lane - 8).attr("x2", d => x(d.n - 1)).attr("y2", d => y(prob(d.n)))
    .attr("stroke", theme.color.ink).attr("stroke-width", 0.8);
  badge.append("circle").attr("cx", d => x(d.n - 1)).attr("cy", d => y(prob(d.n))).attr("r", 2.5).attr("fill", theme.color.ink);
  badge.append("circle").attr("cx", (d, i) => bx[i]).attr("cy", lane).attr("r", 8.5)
    .attr("fill", theme.color.surface).attr("stroke", theme.color.ink).attr("stroke-width", 1.4);
  badge.append("text").attr("x", (d, i) => bx[i]).attr("y", lane + 4).attr("text-anchor", "middle").attr("font-size", 10)
    .attr("font-weight", 600).text(d => d.rank);

  return {
    // Layer decides what exists; k decides what is already played (later marks are faint).
    update(k, layer) {
      bpG.attr("display", layer >= 1 ? null : "none");
      topG.attr("display", layer >= 2 ? null : "none");
      bpDots.attr("opacity", d => d.n <= k ? 1 : 0.3);
      badge.attr("opacity", d => d.n <= k ? 1 : 0.35);
    }
  };
}

/** Spread sorted positions so neighbours are at least `gap` apart, keeping each cluster centred where possible. */
function dodge(xs, gap, lo, hi) {
  const order = xs.map((v, i) => [v, i]).sort((a, b) => a[0] - b[0]);
  const pos = order.map(([v]) => v);
  for (let i = 1; i < pos.length; i++) pos[i] = Math.max(pos[i], pos[i - 1] + gap);
  const shift = (pos[pos.length - 1] - order[order.length - 1][0] - (pos[0] - order[0][0])) / 2;
  for (let i = 0; i < pos.length; i++) pos[i] = pos[i] - shift;
  const over = Math.max(0, pos[pos.length - 1] - hi), under = Math.max(0, lo - pos[0]);
  const out = [];
  order.forEach(([, idx], i) => { out[idx] = pos[i] - over + under; });
  return out;
}

/* ---------- Layer slider ---------- */

function makeLayerSlider(root, state, onChange) {
  const last = CONFIG.layers.length - 1, thumb = 16;
  const box = append(root, "div", "layer-slider");
  append(box, "span", "intro-seg-label", "Layers:");
  const wrap = append(box, "div", "layer-track");
  const input = append(wrap, "input");
  Object.assign(input, { type: "range", min: 0, max: last, step: 1, value: state.layer });
  input.setAttribute("aria-label", "Layers on the win-probability curve");
  input.addEventListener("input", () => onChange(Number(input.value)));
  const ticks = CONFIG.layers.map((label, i) => {
    const b = append(wrap, "button", "filter-button", label);
    b.type = "button";
    b.style.cssText = `position: absolute; top: 24px; white-space: nowrap; left: calc(${thumb / 2}px + (100% - ${thumb}px) * ${i / last});
      transform: translateX(${i === 0 ? "-12%" : i === last ? "-88%" : "-50%"});`;
    b.addEventListener("click", () => onChange(i));
    return b;
  });
  return {
    update(v) {
      input.value = v;
      input.setAttribute("aria-valuetext", CONFIG.layers[v]);
      ticks.forEach((b, i) => b.setAttribute("aria-pressed", String(i === v)));
    }
  };
}

/* ---------- Text panels ---------- */

function breakPointLine(ledger, players) {
  const by = ledger.final.by_server;
  return `On break points the server won ${players.map(p => `${pct(by[p].server_won_rate)} for ${surname(p)} (${by[p].saved} of ${by[p].served})`).join(" and ")}.`;
}

function infoHTML(ledger, players, X, k, layer, bpColour) {
  const f = ledger.final;
  if (layer === 0) return `<p class="final-hint">Add layers above: break points, then the 10 points that mattered most.</p>`;
  const played = f.break_points.filter(b => b.n <= k).length;
  let html = `<p><span class="final-swatch" style="background:${bpColour}"></span><b>Break points</b> (${played} of ${f.break_points.length} played): ` +
    `${esc(breakPointLine(ledger, players))} Filled = broken, hollow = saved.</p>`;
  if (layer >= 2) {
    const rows = f.top10.map(t => `<tr class="${t.n <= k ? "" : "future"}"><td>${t.rank}</td><td>${t.n}</td>
      <td>${esc(scoreLine({ ...t }, players))}</td><td style="color:${X.colour(t.server)}">${esc(surname(t.server))}</td>
      <td>${t.rally ?? "—"}</td><td>${esc(t.method_label)}</td><td style="color:${X.colour(t.winner)}">${esc(surname(t.winner))}</td>
      <td>${(t.lev * 100).toFixed(1)}</td></tr>`).join("");
    html += `<p><b>The 10 biggest points</b> (leverage = swing in ${esc(surname(players[0]))}'s win probability): ${esc(f.summary_sentence)}</p>
      <div class="final-table-wrap"><table class="final-table"><thead><tr><th>#</th><th>Point</th><th>Score before</th><th>Server</th>
      <th>Rally</th><th>How it ended</th><th>Won by</th><th>pp</th></tr></thead><tbody>${rows}</tbody></table></div>
      <p class="final-hint">Rows in grey are not yet played at the current point of the timeline.</p>`;
  }
  return html;
}

function principlesTable(el, ledger) {
  append(el, "h3", "principles-title", "Principles for winning, from the evidence");
  const table = append(el, "table", "principles-table");
  table.innerHTML = `<thead><tr><th>Principle</th><th>Evidence</th><th>Confidence</th></tr></thead><tbody>${ledger.principles.map((p, i) =>
    `<tr data-i="${i}" tabindex="0" title="${esc(p.reason)}"><td>${esc(p.principle)}</td>
      <td>${p.figures.map((f, j) => `<a href="${esc(renumberAnchor(p.anchors[j]))}">${esc(renumber(f))}</a>`).join(", ")}</td>
      <td><span class="conf conf-${p.confidence.toLowerCase()}">${esc(p.confidence)}</span></td></tr>`).join("")}</tbody>`;
  // Whole row opens the first evidence figure; the figure links inside open their own.
  table.querySelectorAll("tbody tr").forEach(tr => {
    const p = ledger.principles[Number(tr.dataset.i)];
    const open = () => { location.hash = renumberAnchor(p.anchors[0]); };
    tr.addEventListener("click", ev => { if (!ev.target.closest("a")) open(); });
    tr.addEventListener("keydown", ev => { if (ev.key === "Enter") open(); });
  });
  append(el, "p", "final-hint", "Confidence is computed from the evidence intervals by a fixed rule (conclusion_ledger.md): " +
    "High = every interval supports the statement, Medium = partly, Low = not supported.");
}

function noteTextRaw(data, ledger) {
  const s = ledger.meta.samples;
  return `Sample C: ${data.meta.event} men's final (Match Charting Project), ${data.points.length} points; win probability from the ` +
    `same independent-points model as the Prologue (0.2; this match's serve rates). Break points: ${ledger.final.break_point_rule}; ` +
    `they match MCP's own break-point counts for both players. Principles: evidence from M = ${s.M} and H = ${s.H}, in charted matches.`;
}

function legend(X, bpColour) {
  const el = document.createElement("div");
  el.className = "figure-legend";
  const dot = (fill, stroke) => `<svg viewBox="0 0 12 12"><circle cx="6" cy="6" r="4.2" fill="${fill}" stroke="${stroke}" stroke-width="1.5"/></svg>`;
  el.innerHTML = X.players.map(p => `<span>${dot(X.colour(p), X.colour(p))}${surname(p)} favoured</span>`).join("") +
    `<span>${dot(bpColour, bpColour)}break point, broken</span><span>${dot(X.theme.color.surface, bpColour)}break point, saved</span>` +
    `<span><svg viewBox="0 0 18 18"><circle cx="9" cy="9" r="7.5" fill="${X.theme.color.surface}" stroke="${X.theme.color.ink}" stroke-width="1.4"/><text x="9" y="12.5" font-size="9" text-anchor="middle">1</text></svg>biggest points, by leverage</span>`;
  return el;
}

function localStyle() {
  const s = document.createElement("style");
  s.textContent = `
.layer-slider { display: flex; gap: 10px; align-items: flex-start; margin: 4px 0 12px; }
.layer-track { position: relative; flex: 1; padding-bottom: 30px; }
.layer-track input { width: 100%; margin: 0; accent-color: var(--ink); }
.final-info { font-size: var(--fs-s); color: var(--ink-2); margin-top: 6px; }
.final-info p { margin: 4px 0; }
.final-swatch { display: inline-block; width: 9px; height: 9px; border-radius: 50%; margin-right: 6px; vertical-align: middle; }
.final-table-wrap { overflow-x: auto; }
.final-table { border-collapse: collapse; font-variant-numeric: tabular-nums; }
.final-table th, .final-table td { padding: 2px 8px; border-bottom: 1px solid var(--rule); text-align: left; white-space: nowrap; }
.final-table th { color: var(--ink-3); font-weight: normal; }
.final-table tr.future td { color: var(--ink-3); }
.final-hint { color: var(--ink-3); font-size: var(--fs-s); }
.principles { margin-top: 22px; border-top: 1px solid var(--rule); padding-top: 10px; }
.principles-title { margin: 0 0 6px; }
.principles-table { border-collapse: collapse; width: 100%; }
.principles-table th { text-align: left; color: var(--ink-3); font-weight: normal; font-size: var(--fs-s); border-bottom: 1px solid var(--ink-3); padding: 4px 8px; }
.principles-table td { padding: 6px 8px; border-bottom: 1px solid var(--rule); vertical-align: top; }
.principles-table tbody tr { cursor: pointer; }
.principles-table tbody tr:hover, .principles-table tbody tr:focus { background: var(--grid); outline: none; }
.conf { display: inline-block; padding: 0 7px; border: 1px solid var(--ink-3); border-radius: 2px; font-size: var(--fs-s); }
.conf-high { background: var(--ink); color: var(--surface); border-color: var(--ink); }
.conf-low { border-style: dashed; color: var(--ink-2); }
.final-closing { font-style: italic; font-size: 1.1em; margin: 16px 0 6px; }
`;
  return s;
}

const esc = v => String(v).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

// JSON meta text predates the restructure: show the new figure numbers.
const noteText = (...args) => renumberText(noteTextRaw(...args));
