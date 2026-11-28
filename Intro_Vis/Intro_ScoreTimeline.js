// Prologue 0.1–0.4 — the 2025 Roland Garros final, point by point, driven by one timeline slider.
// Each prologue page (Shared_Vis/figures.js) mounts this module with ctx.options.panel = scoreboard | curve |
// bubbles | replay and shows the timeline plus that panel; the position k is shared across the four pages, so
// moving from 0.1 to 0.2 keeps the reader on the same point. Without options.panel every panel is drawn.
// Controls (slider over a win-probability sparkline, play/pause, single steps, keyboard, jump buttons) set one
// number k (0 = before the first point, 385 = after the last); every panel is redrawn from k alone:
//   0.1 scoreboard · 0.2 win-probability curve · 0.3 leverage bubbles · 0.4 championship-point replay,
// then the serve-guessing game. No scroll triggers. Static mode (print page, compact) shows k = 385 without controls.
// Data: Data/processed/intro/intro_winprob.json (src/intro_winprob.py; fields in intro_winprob.md).

import { append, button, segmented, surname, dur } from "./intro_util.js";
import { makeTimeline } from "./intro_timeline.js";
import { makeScoreboard, makeCurve, makeBubbles } from "./intro_panels.js";
import { makeReplay } from "./intro_replay.js";
import { renderServeGame } from "./Intro_ServeGame.js";
import { pct } from "../Shared_Vis/format.js";
import { player } from "../Shared_Vis/palette.js";

const DATA = "Data/processed/intro/intro_winprob.json";

export const meta = {
  id: "Intro",
  title: "The 2025 Roland Garros final, point by point",
  takeaway: "Sinner won one point more and was 99% to win on championship point; Alcaraz won the title.",
  data: [DATA]
};

// Everything a reader of the code might want to tune (tablecontent.md: speeds and colours in config).
// Exported (with styleBlock) for Figure 5.3, which reuses this timeline, curve and colours.
export const CONFIG = {
  // The two players' book colours (palette.js): used only in the prologue and Chapter 5.
  colour: player,
  playMs: 80,          // per point
  slowMs: 600,         // per point within slowWindow points of a championship point
  slowWindow: 5,
  speeds: [0.5, 1, 2],
  rallyMs: 600,        // per shot in the replay
  curveHeight: 240,
  cpLabelAt: [0.3, 0.93], // y (probability) of the championship-point labels: Sinner's, Alcaraz's
  bubbleHeight: 150,
  asideWidth: 190,
  sparkHeight: 40,
  thumb: 14,           // range thumb width (px), set in the CSS below; the sparkline is inset by half of it
  // Demo player for "Skip": a person "being random" usually switches too often.
  demoGuesses: ["T", "Wide", "T", "Wide", "Wide", "T", "Wide", "T", "T", "Wide", "T", "Wide", "T", "Wide", "Wide", "T", "Wide", "T", "Wide", "T"]
};

const cleanups = new WeakMap();   // container -> cleanup of the previous draw in that container
// Reader's place and toggles, shared by the four prologue pages (and kept across resize re-renders).
const shared = { k: 0, input: "match", reveal: true, sized: true, speed: 1 };

export async function render(container, ctx) {
  const { d3, theme, tooltip, loadJSON, options = {} } = ctx;
  const data = await loadJSON(DATA);
  cleanups.get(container)?.();
  container.replaceChildren();
  const panel = options.panel ?? "all";
  const show = name => panel === "all" || panel === name;

  const N = data.points.length;
  const players = data.summary.players;
  const isStatic = Boolean(options.static || options.compact);
  const width = Math.max(320, container.clientWidth || 800);
  const wide = width >= 700 && !options.compact;
  const plotW = wide ? width - CONFIG.asideWidth - 16 : width;
  const margin = { top: 24, right: 16, bottom: 36, left: 50 };
  const state = { ...shared, k: isStatic ? N : shared.k };
  const X = {
    d3, theme, tooltip, data, players, state, cfg: CONFIG, margin, plotW, width, isStatic,
    colour: p => CONFIG.colour[p] ?? theme.color.ink,
    x: d3.scaleLinear([0, N], [0, plotW - margin.left - margin.right]),
    setK: k => setK(k)
  };

  const root = append(container, "div", "intro-root");
  if (!wide) root.classList.add("intro-narrow");   // side columns drop below the plots so the SVGs keep full width
  if (!isStatic) root.tabIndex = 0;   // arrow keys work after clicking anywhere in the view
  root.append(styleBlock());
  if (!options.compact) append(root, "p", "chart-takeaway", takeaway(data));
  if (!options.compact) root.append(legend(X));

  // The shared timeline (also used by Figure 5.3) owns k; panels redraw from it.
  const timeline = isStatic ? null
    : makeTimeline(root, X, { onChange: drawAt, ignoreKeysIn: ".intro-game, .intro-replay-controls" });

  const top = append(root, "div", "intro-top");
  const board = options.compact || !show("scoreboard") ? null : makeScoreboard(top, X);
  const replay = options.compact || !show("replay") ? null : makeReplay(top, X);

  if (!isStatic && (show("curve") || show("bubbles"))) {
    const t = append(root, "div", "intro-toggles");
    segmented(t, "Model input:", [["match", "this match"], ["charted", "2024–25 charted matches"]], state.input,
      v => { state.input = v; curve?.redraw(dur(500)); bubbles?.redraw(dur(500)); });
    if (show("curve")) {
      const rev = button(t, "Reveal future", () => {
        state.reveal = !state.reveal; rev.setAttribute("aria-pressed", String(state.reveal)); curve.redraw(0);
      });
      rev.setAttribute("aria-pressed", String(state.reveal));
    }
  }
  // The compact view (Chapter 5) is the curve alone.
  const curve = show("curve") || options.compact ? makeCurve(root, X) : null;
  if (!isStatic && show("bubbles")) {
    segmented(append(root, "div", "intro-toggles"), "Bubbles:", [["false", "Every point equal"], ["true", "Size by importance"]],
      String(state.sized), v => { state.sized = v === "true"; bubbles.redraw(dur(600)); });
  }
  const bubbles = options.compact || !show("bubbles") ? null : makeBubbles(root, X);

  if (!options.compact) append(root, "p", "data-note", noteText(data));
  if (!isStatic && show("replay")) renderServeGame(append(root, "div"), X);

  curve?.redraw(0);
  bubbles?.redraw(0);
  setK(state.k);

  if (!isStatic && new URLSearchParams(location.search).has("check")) selfCheck(root, setK, N, state);

  cleanups.set(container, () => { timeline?.stop(); replay?.stop(); tooltip.hide(); });
  // Keep the shared state current so the next prologue page (or a resize re-render) resumes where the reader was.
  function remember() { if (!isStatic) Object.assign(shared, state); }

  function setK(k) {
    if (timeline) timeline.setK(k);
    else { state.k = Math.max(0, Math.min(N, Math.round(k))); drawAt(state.k); }
  }
  function drawAt(k) {
    board?.update(k);
    curve?.update(k);
    bubbles?.update(k);
    replay?.update(k);
    remember();
  }
}

/* ---------- Text ---------- */

function takeaway(data) {
  const s = data.summary;
  const [S, A] = s.players;
  const cp = s.championship_points.filter(c => c.player === S);
  const peak = Math.max(...cp.map(c => c.p_before.match));
  return `${surname(S)} won ${s.points_won[S]} points to ${surname(A)}'s ${s.points_won[A]} and held ${cp.length} championship points ` +
    `at up to ${pct(peak)} to win (model with this match's serve rates); ${surname(s.champion)} won the title.`;
}

function noteText(data) {
  const m = data.meta, c = m.checks;
  return `Sample C: ${m.event} men's final, one match in charted matches (Match Charting Project), ${c.points} points; ` +
    `${c.not_coded.length} (points ${c.not_coded.join(", ")}) have no outcome code and are shown as "not coded". ` +
    `Win probability: independent-points Markov model (${m.model}); input = each player's serve points won ` +
    `(${m.input_labels.match}, or ${m.input_labels.charted}). Leverage = ${m.leverage_definition}, in percentage points. ` +
    `Checks: points won equal MCP Overview; set scores equal the official score; Monte Carlo at 0–0 within ` +
    `${c.monte_carlo.match.abs_diff_pp.toFixed(2)} pp of the model (100,000 matches, seed 42).`;
}

function legend(X) {
  const el = document.createElement("div");
  el.className = "figure-legend";
  const dot = (fill, stroke) => `<svg viewBox="0 0 12 12"><circle cx="6" cy="6" r="4.5" fill="${fill}" stroke="${stroke}" stroke-width="1.2"/></svg>`;
  el.innerHTML = X.players.map(p => `<span>${dot(X.colour(p), X.colour(p))}${surname(p)}: point won / favoured</span>`).join("") +
    `<span>${dot("none", X.theme.color.ink3)}point not yet played</span>` +
    `<span><svg viewBox="0 0 18 12"><line x1="0" y1="6" x2="18" y2="6" stroke="${X.theme.color.ink3}" stroke-opacity="0.6" stroke-width="1.5"/></svg>future (Reveal future)</span>` +
    `<span>${dot(X.theme.color.surface, X.theme.color.ink)}championship point</span>`;
  return el;
}

/* ---------- Self-check (?check in the URL) ---------- */

// Drags 0 → N → 0 and jumps at random; every panel must read the same at each k either way.
function selfCheck(root, setK, N, state) {
  const snap = () => [...root.querySelectorAll(".intro-scoreboard, .intro-aside, .intro-replay-title, .intro-k-label")]
    .map(e => e.textContent).join("|") +
    [...root.querySelectorAll(".intro-panel-plot circle")].map(c => c.getAttribute("fill")).join("");
  const start = state.k, ref = [];
  for (let k = 0; k <= N; k++) { setK(k); ref[k] = snap(); }
  const bad = [];
  for (let k = N; k >= 0; k--) { setK(k); if (snap() !== ref[k]) bad.push(k); }
  let seed = 42;
  for (let i = 0; i < 200; i++) {
    seed = (seed * 1664525 + 1013904223) % 2 ** 32;
    const k = seed % (N + 1);
    setK(k);
    if (snap() !== ref[k]) bad.push(k);
  }
  setK(start);
  console.info(`[Intro self-check] ${bad.length ? `MISMATCH at k = ${bad.slice(0, 20).join(", ")}` : `OK: sweep 0→${N}→0 and 200 random jumps match direct positions`}`);
}

/* ---------- Styles (scoped to .intro-root; style.css is left untouched) ---------- */

export function styleBlock() {
  const s = document.createElement("style");
  s.textContent = `
.intro-root { position: relative; }
.intro-root:focus { outline: none; }
.intro-top { display: flex; flex-wrap: wrap; gap: 16px 28px; align-items: flex-start; margin-bottom: 10px; }
.intro-scoreboard { flex: 1 1 320px; }
.intro-big { display: flex; gap: 28px; }
.intro-big-name { font-weight: 600; }
.intro-big-num { font-size: 52px; line-height: 1; font-variant-numeric: tabular-nums; }
.intro-big-unit { color: var(--ink-3); font-size: var(--fs-s); }
.intro-score-table { border-collapse: collapse; margin-top: 10px; font-variant-numeric: tabular-nums; }
.intro-score-table th, .intro-score-table td { padding: 2px 9px; text-align: center; border-bottom: 1px solid var(--rule); }
.intro-score-table thead th { color: var(--ink-3); font-weight: normal; font-size: var(--fs-s); }
.intro-score-table tbody th { text-align: left; white-space: nowrap; }
.intro-score-table td.won { font-weight: 700; }
.intro-score-table td.pts { background: var(--grid); }
.intro-score-table sup { font-size: 0.7em; }
.intro-serve-dot { display: inline-block; width: 7px; height: 7px; border-radius: 50%; margin-left: 6px; vertical-align: middle; }
.intro-status { color: var(--ink-2); margin: 6px 0 0; }
.intro-final { margin-top: 8px; }
.intro-final-score { font-size: 1.15em; font-weight: 600; margin: 0; }
.intro-final-line { font-style: italic; margin: 2px 0 0; }
.intro-replay { flex: 0 1 300px; min-width: 240px; }
.intro-court { width: 100%; max-width: 230px; display: block; }
.intro-replay-title { font-weight: 600; margin: 0 0 4px; }
.intro-replay-hint, .intro-replay-foot, .intro-game-note { color: var(--ink-3); font-size: var(--fs-s); }
.intro-replay-caption { margin: 4px 0; min-height: 2.6em; }
.intro-replay-controls { display: flex; gap: 8px; align-items: center; }
.intro-replay-controls input { flex: 1; accent-color: var(--ink); }
.intro-toggles { display: flex; flex-wrap: wrap; gap: 4px 10px; align-items: center; margin: 8px 0 2px; }
.intro-panel-row { display: flex; flex-wrap: wrap; gap: 0 16px; align-items: flex-start; }
.intro-panel-plot { flex: 1 1 ${CONFIG.asideWidth * 2}px; min-width: 0; }
.intro-panel-plot svg { width: 100%; height: auto; display: block; }
.intro-narrow .intro-panel-plot { flex-basis: 100%; }
.intro-narrow .intro-aside { flex-basis: 100%; padding-top: 4px; }
.intro-aside { flex: 0 0 ${CONFIG.asideWidth}px; font-size: var(--fs-s); color: var(--ink-2); padding-top: 18px; }
.intro-aside-big { font-size: 26px; font-weight: 600; }
.intro-aside-row { display: flex; justify-content: space-between; font-variant-numeric: tabular-nums; }
.intro-aside-row b { color: var(--ink); }
.intro-game { margin-top: 28px; padding-top: 12px; border-top: 1px solid var(--rule); }
.intro-game-card { margin: 8px 0; font-weight: 600; }
.intro-game-strip { display: flex; flex-wrap: wrap; gap: 3px; margin: 6px 0; }
.intro-game-cell { width: 20px; height: 20px; display: inline-flex; align-items: center; justify-content: center; font-size: 11px; border: 1px solid var(--ink-3); }
.intro-game-cell.hit { background: var(--ink); color: var(--surface); }
.intro-game-end svg { width: 100%; max-width: 720px; height: auto; display: block; }
@media (prefers-reduced-motion: reduce) { .intro-final { transition: none; } }
`;
  return s;
}
