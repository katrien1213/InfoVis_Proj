// Slider animation controller shared by every animated figure (animation.md §0). See README.md in this folder.
//
// Model: one float `pos` in [0, n − 1]; step i is the i-th precomputed state. The chart supplies
// build(el, { small }) → draw(pos), and interpolates between floor(pos) and ceil(pos) itself (it knows its keys).
// The controller only moves `pos`:
//   dragging        → pos follows the pointer, drawn once per animation frame, no easing;
//   release / tick / arrow keys / play → pos is tweened (config.duration, config.ease).
// Tweening a number rather than DOM transitions makes interruption free: a new target simply starts a new tween
// from wherever pos is now, so there is never a jump.
// options.static (the #print page) and prefers-reduced-motion change the behaviour: see staticMultiples and `instant`.

export const config = {
  duration: 600,      // ms per tween (release, tick click, keyboard)
  playMs: 1200,       // ms per step while playing (tween + a pause so the caption can be read)
  ease: "easeCubicInOut",
  resolution: 1000    // slider positions per step (continuous dragging)
};

const reducedMotion = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
const el = (parent, tag, cls) => { const e = document.createElement(tag); if (cls) e.className = cls; parent.append(e); return e; };
const isWhole = p => Math.abs(p - Math.round(p)) < 1e-6;

/** Splits pos into the two neighbouring steps and the fraction between them. */
export function between(pos, n) {
  const p = Math.max(0, Math.min(n - 1, pos));
  const a = Math.floor(p), b = Math.min(n - 1, a + 1);
  return { a, b, t: b === a ? 0 : p - a };
}

/**
 * @param container element the slider block is appended to (the chart's own container)
 * @param o.d3        d3 module (for the timer and easing)
 * @param o.id        figure id, used for window.__anim[id] (Playwright hook) and aria labels
 * @param o.label     what the slider controls, for screen readers ("Shrinkage strength")
 * @param o.steps     [{ label, caption }]; caption is shown only while pos sits on that step
 * @param o.mode      "stepped" (tick labels, snapping) or "continuous" (labels only at o.tickIndices)
 * @param o.allowBetween  stepped mode: may the slider rest between two steps? (default true)
 * @param o.tickIndices   which steps get a visible tick label (default: all in stepped mode)
 * @param o.build     (el, { small }) => draw(pos)
 * @param o.static    render every step as a static small multiple instead of controls (print)
 * @param o.initial   starting position (default 0)
 * @param o.playMs    override config.playMs for this figure
 * @param o.printColumns  small multiples per row on the #print page (default: all steps, at most 6)
 */
export function createSlider(container, o) {
  const { d3, steps } = o;
  const n = steps.length;
  const opts = { mode: "stepped", allowBetween: true, initial: 0, ...o };
  if (opts.static) return staticMultiples(container, opts);

  const block = el(container, "div", "anim-block");
  block.dataset.animId = o.id;
  const stage = el(block, "div", "anim-stage");
  const bar = el(block, "div", "anim-controls");
  const caption = el(block, "p", "anim-caption");
  caption.setAttribute("aria-live", "polite");

  const motionless = reducedMotion();
  const play = motionless ? null : el(bar, "button", "filter-button anim-play");
  if (play) { play.type = "button"; play.setAttribute("aria-label", "Play"); }
  const track = el(bar, "div", "anim-track");
  const input = el(track, "input", "anim-range");
  Object.assign(input, { type: "range", min: 0, max: (n - 1) * config.resolution, step: 1 });
  input.setAttribute("aria-label", `${opts.label} (${n} steps; arrow keys move one step)`);
  const ticks = el(track, "div", "anim-ticks");
  const tickIdx = opts.tickIndices ?? (opts.mode === "stepped" ? steps.map((_, i) => i) : [0, n - 1]);
  const tickButtons = tickIdx.map(i => {
    const b = el(ticks, "button", "anim-tick");
    b.type = "button";
    b.textContent = steps[i].label;
    b.style.left = `${n > 1 ? (i / (n - 1)) * 100 : 0}%`;
    // The first and last labels hang inwards so they never overflow the track.
    b.classList.toggle("anim-tick-first", i === 0);
    b.classList.toggle("anim-tick-last", i === n - 1 && n > 1);
    b.addEventListener("click", () => { stopPlay(); tweenTo(i); });
    return [i, b];
  });

  const draw = opts.build(stage, { small: false });
  let pos = clamp(opts.initial), timer = null, frame = 0, playing = false, playTimer = null;

  function clamp(p) { return Math.max(0, Math.min(n - 1, p)); }

  function paint() {
    frame = 0;
    draw(pos);
    input.value = Math.round(pos * config.resolution);
    const whole = isWhole(pos);
    const i = Math.round(pos);
    caption.textContent = whole ? (steps[i].caption ?? "") : "";
    caption.classList.toggle("is-hidden", !whole);
    input.setAttribute("aria-valuetext", whole ? `${steps[i].label}. ${steps[i].caption ?? ""}` : `between ${steps[Math.floor(pos)].label} and ${steps[Math.ceil(pos)].label}`);
    tickButtons.forEach(([k, b]) => b.setAttribute("aria-pressed", String(whole && k === i)));
  }

  // Dragging can fire many input events per frame; draw at most once per frame.
  function schedule() { if (!frame) frame = requestAnimationFrame(paint); }

  function stopTween() { if (timer) { timer.stop(); timer = null; } }

  /** Tween pos to target; returns a promise that resolves when it gets there (or is interrupted). */
  function tweenTo(target, duration = config.duration) {
    target = clamp(target);
    stopTween();
    if (motionless || duration <= 0 || Math.abs(target - pos) < 1e-9) { pos = target; paint(); return Promise.resolve(); }
    const from = pos, ease = d3[config.ease] ?? d3.easeCubicInOut;
    return new Promise(resolve => {
      timer = d3.timer(elapsed => {
        const k = Math.min(1, elapsed / duration);
        pos = from + (target - from) * ease(k);
        paint();
        if (k >= 1) { stopTween(); pos = target; resolve(); }
      });
    });
  }

  function stopPlay() {
    playing = false;
    clearTimeout(playTimer);
    if (play) { play.textContent = "▶ Play"; play.setAttribute("aria-label", "Play"); }
  }

  async function startPlay() {
    if (pos >= n - 1 - 1e-6) { pos = 0; paint(); }
    playing = true;
    play.textContent = "❚❚ Pause";
    play.setAttribute("aria-label", "Pause");
    const playMs = opts.playMs ?? config.playMs;
    while (playing && pos < n - 1 - 1e-6) {
      const next = Math.floor(pos + 1e-6) + 1;
      await tweenTo(next, Math.min(config.duration, playMs * 0.75));
      if (!playing || Math.abs(pos - next) > 1e-6) break;   // interrupted by the user
      if (next < n - 1) await new Promise(r => { playTimer = setTimeout(r, playMs - Math.min(config.duration, playMs * 0.75)); });
    }
    stopPlay();
  }

  play?.addEventListener("click", () => (playing ? stopPlay() : startPlay()));
  input.addEventListener("input", () => { stopPlay(); stopTween(); pos = clamp(+input.value / config.resolution); schedule(); });
  input.addEventListener("change", () => {
    if (opts.mode === "stepped" && !opts.allowBetween) tweenTo(Math.round(pos));
  });
  input.addEventListener("keydown", event => {
    const moves = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 };
    let target = null;
    if (event.key in moves) {
      const d = moves[event.key];
      // From between two steps, the first press goes to the neighbouring whole step in that direction.
      target = d > 0 ? Math.floor(pos + 1e-6) + 1 : Math.ceil(pos - 1e-6) - 1;
    } else if (event.key === "Home") target = 0;
    else if (event.key === "End") target = n - 1;
    if (target === null) return;
    event.preventDefault();
    stopPlay();
    tweenTo(target);
  });

  stopPlay();
  paint();

  const handle = {
    get pos() { return pos; },
    get steps() { return n; },
    /** instant: jump without a tween (snapshots, reduced motion). Returns a promise. */
    setPos(p, { instant = false } = {}) { stopPlay(); return instant ? (stopTween(), pos = clamp(p), paint(), Promise.resolve()) : tweenTo(p); },
    play: () => startPlay(),
    redraw: () => paint(),
    destroy() { stopPlay(); stopTween(); if (frame) cancelAnimationFrame(frame); if (window.__anim?.[o.id] === handle) delete window.__anim[o.id]; }
  };
  // Hook for tests/snapshot-sliders.js and tests/export-video.js (no effect on readers).
  (window.__anim ??= {})[o.id] = handle;
  return handle;
}

/** Print view: every step as a small static picture, side by side, each with its label and caption. */
function staticMultiples(container, opts) {
  const row = el(container, "div", "anim-multiples");
  row.style.setProperty("--anim-cols", String(opts.printColumns ?? Math.min(opts.steps.length, 6)));
  opts.steps.forEach((s, i) => {
    const cell = el(row, "figure", "anim-multiple");
    el(cell, "figcaption", "anim-multiple-label").textContent = `${i + 1}. ${s.label}`;
    const stage = el(cell, "div", "anim-stage");
    opts.build(stage, { small: true })(i);
    if (s.caption) el(cell, "p", "anim-multiple-caption").textContent = s.caption;
  });
  return { pos: 0, steps: opts.steps.length, setPos: () => Promise.resolve(), play() {}, redraw() {}, destroy() {} };
}
