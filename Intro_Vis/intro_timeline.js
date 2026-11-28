// Timeline control for the 2025 Roland Garros final, shared by the Introduction and Figure 5.3:
// play/pause with speeds (slower near championship points), single steps, a range slider whose track is a
// win-probability sparkline (sets, championship points), jump buttons, and arrow keys (Shift = previous/next game).
// It owns k (0 = before the first point, N = after the last) and calls onChange(k); panels redraw from k alone.
//
// X needs: d3, theme, data (intro_winprob.json), players, colour(name), cfg {speeds, playMs, slowMs, slowWindow,
// sparkHeight, thumb}, width, state {k, speed}.

import { append, button, segmented, reducedMotion } from "./intro_util.js";

export function makeTimeline(root, X, { onChange, ignoreKeysIn = "" }) {
  const { d3, data, state, cfg } = X;
  const N = data.points.length;
  let timer = null;
  root.prepend(timelineStyle(cfg));
  const ui = controls(root, X, { setK, togglePlay, stop, isPlaying: () => Boolean(timer) });

  // Arrow keys anywhere in root (except inside ignoreKeysIn): 1 point; with Shift, to the previous / next game.
  const gameStarts = data.points.filter(p => p.points_before === "0-0").map(p => p.n - 1).concat(N);
  root.addEventListener("keydown", event => {
    if (ignoreKeysIn && event.target.closest?.(ignoreKeysIn)) return;
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    event.preventDefault();
    stop();
    const fwd = event.key === "ArrowRight";
    if (!event.shiftKey) return setK(state.k + (fwd ? 1 : -1));
    const k = fwd ? gameStarts.find(g => g > state.k) : gameStarts.filter(g => g < state.k).pop();
    setK(k ?? (fwd ? N : 0));
  });

  function setK(k) {
    state.k = Math.max(0, Math.min(N, Math.round(k)));
    ui.update(state.k);
    onChange(state.k);
  }
  function delay() {
    const next = state.k + 1;
    const near = data.summary.championship_points.some(c => Math.abs(next - c.n) <= cfg.slowWindow);
    return (near ? cfg.slowMs : cfg.playMs) / state.speed;
  }
  function step() {
    if (state.k >= N) return stop();
    setK(state.k + 1);
    timer = d3.timeout(step, delay());
  }
  function togglePlay() {
    if (timer) return stop();
    if (state.k >= N) setK(0);
    timer = d3.timeout(step, delay());
    ui.update(state.k);
  }
  function stop() {
    timer?.stop();
    timer = null;
    ui.update(state.k);
  }
  return { setK, stop };
}

function controls(root, X, api) {
  const { d3, data, state, cfg, width } = X;
  const N = data.points.length;
  const box = append(root, "div", "intro-controls");
  const row = append(box, "div", "filter-row");
  const play = button(row, "▶ Play", () => api.togglePlay());
  if (reducedMotion()) {
    play.disabled = true;
    play.title = "Playback is off because your system asks for reduced motion; drag the slider instead.";
  }
  segmented(row, "", cfg.speeds.map(s => [s, `${s}×`]), state.speed, v => { state.speed = Number(v); });
  button(row, "◀ 1 point", () => { api.stop(); api.setK(state.k - 1); });
  button(row, "1 point ▶", () => { api.stop(); api.setK(state.k + 1); });
  const label = append(row, "span", "intro-k-label");

  // The slider track is a sparkline of the win probability, with set boundaries and championship points.
  const track = append(box, "div", "intro-track");
  track.style.height = `${cfg.sparkHeight + 26}px`;
  const tw = width, H = cfg.sparkHeight;
  const sx = d3.scaleLinear([0, N], [cfg.thumb / 2, tw - cfg.thumb / 2]);
  const sy = d3.scaleLinear([0, 1], [H - 2, 2]);
  const svg = d3.select(track).append("svg").attr("viewBox", `0 0 ${tw} ${H + 26}`).attr("width", "100%")
    .attr("aria-hidden", "true");
  data.sets.forEach((s, i) => {
    if (i % 2) svg.append("rect").attr("x", sx(s.first - 1)).attr("width", sx(s.last) - sx(s.first - 1)).attr("height", H).attr("fill", X.theme.color.grid);
    svg.append("text").attr("x", (sx(s.first - 1) + sx(s.last)) / 2).attr("y", H + 22).attr("text-anchor", "middle")
      .attr("font-size", 10).attr("fill", X.theme.color.ink3).text(`Set ${s.set}`);
  });
  const p = data.prob.match;
  const [S, A] = X.players;
  for (const [side, who] of [[1, S], [-1, A]]) {
    svg.append("path").attr("fill", X.colour(who)).attr("fill-opacity", 0.3)
      .attr("d", d3.area().x((d, i) => sx(i)).y0(sy(0.5)).y1(d => sy(side > 0 ? Math.max(d, 0.5) : Math.min(d, 0.5)))(p));
  }
  svg.append("path").attr("fill", "none").attr("stroke", X.theme.color.ink2).attr("stroke-width", 1)
    .attr("d", d3.line().x((d, i) => sx(i)).y(d => sy(d))(p));
  for (const c of data.summary.championship_points) {
    svg.append("path").attr("d", `M${sx(c.n - 1)},${H + 1}l-4,7h8z`).attr("fill", X.colour(c.player));
  }
  const slider = append(track, "input", "intro-slider");
  Object.assign(slider, { type: "range", min: 0, max: N, step: 1, value: state.k });
  slider.setAttribute("aria-label", `Point of the match, 0 to ${N}`);
  // Read the value before stop(): stop() re-syncs the slider to the current k and would undo the drag.
  slider.addEventListener("input", () => { const v = Number(slider.value); api.stop(); api.setK(v); });

  const jumps = append(box, "div", "filter-row intro-jumps");
  append(jumps, "span", "intro-seg-label", "Jump to:");
  data.sets.forEach(s => button(jumps, `End of set ${s.set}`, () => { api.stop(); api.setK(s.last); }));
  data.summary.championship_points.filter(c => c.player === S)
    .forEach((c, i) => button(jumps, `Championship point ${i + 1}`, () => { api.stop(); api.setK(c.n); }));
  button(jumps, "Final point", () => { api.stop(); api.setK(N); });

  return {
    update(k) {
      slider.value = k;
      slider.setAttribute("aria-valuetext", k ? `after point ${k}` : "before the first point");
      label.textContent = k ? `Point ${k} of ${N}` : `Before point 1 of ${N}`;
      play.textContent = api.isPlaying() ? "❚❚ Pause" : "▶ Play";
    }
  };
}

/** Styles for the controls; the range track is transparent so the sparkline shows through. */
function timelineStyle(cfg) {
  const s = document.createElement("style");
  s.textContent = `
.intro-controls { position: sticky; top: 0; z-index: 2; background: var(--surface); padding: 6px 0 4px; border-bottom: 1px solid var(--rule); margin-bottom: 10px; }
.intro-seg { display: inline-flex; gap: 2px; align-items: center; margin: 0 6px 0 0; }
.intro-seg-label { color: var(--ink-3); font-size: var(--fs-s); margin-right: 4px; }
.intro-k-label { margin-left: auto; color: var(--ink-2); font-variant-numeric: tabular-nums; }
.intro-track { position: relative; margin: 4px 0; }
.intro-track svg { position: absolute; inset: 0; display: block; }
.intro-slider { position: absolute; left: 0; right: 0; top: 0; width: 100%; height: ${cfg.sparkHeight}px; margin: 0; background: transparent; -webkit-appearance: none; appearance: none; cursor: pointer; }
.intro-slider::-webkit-slider-runnable-track { height: ${cfg.sparkHeight}px; background: transparent; }
.intro-slider::-moz-range-track { height: ${cfg.sparkHeight}px; background: transparent; }
.intro-slider::-webkit-slider-thumb { -webkit-appearance: none; width: ${cfg.thumb}px; height: ${cfg.sparkHeight}px; border-radius: 3px; background: rgba(26,26,25,.18); border: 2px solid var(--ink); box-sizing: border-box; }
.intro-slider::-moz-range-thumb { width: ${cfg.thumb}px; height: ${cfg.sparkHeight}px; border-radius: 3px; background: rgba(26,26,25,.18); border: 2px solid var(--ink); box-sizing: border-box; }
.intro-slider:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.intro-jumps { flex-wrap: wrap; }
`;
  return s;
}
