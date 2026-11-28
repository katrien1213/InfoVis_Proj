// Mounts the website's own chart modules on the video stage and exposes the hooks the timeline uses to drive them.
// Nothing here draws a chart: each module's render(container, ctx) does, exactly as app.js → mountChart() calls it.
//
// Differences from the site, all on the video side:
//  - ctx.loadJSON / loadCSV prefix "../" because this page lives in video/ and modules fetch "Data/processed/...";
//  - the chart renders at `renderWidth` (its own responsive layout) and the frame is CSS-scaled to `displayWidth`,
//    so the site's 10–15 px text reaches 16–24 px on the 1080p stage;
//  - no ResizeObserver: the stage never changes size;
//  - reduced motion is forced (see forceReducedMotion), so site code takes its instant paths.

import * as theme from "../../Shared_Vis/theme.js";
import * as tooltip from "../../Shared_Vis/tooltip.js";
import * as bus from "../../Shared_Vis/bus.js";
import { loadJSON, loadCSV } from "../../Shared_Vis/data.js";

const D3_URL = "https://cdn.jsdelivr.net/npm/d3@7.9.0/+esm";
let d3Promise = null;
export const loadD3 = () => (d3Promise ??= import(D3_URL));

// Site modules fetch "Data/processed/…" relative to the page; resolve against the project root instead, so any
// page (video/index.html, video/tools/mount_test.html) loads the same files.
const ROOT = new URL("../../", import.meta.url);
const fromRoot = p => /^(https?:)?\/\//.test(p) ? p : new URL(p, ROOT).href;
const siteJSON = p => loadJSON(fromRoot(p));

/**
 * The site's modules check `matchMedia("(prefers-reduced-motion: reduce)")` (intro_util.dur, 5.1/5.2 reduce(),
 * sliderController). Reporting "reduce" makes every site redraw synchronous and instant, so the GSAP timeline is
 * the only clock — in the dev preview as well as in Playwright (which also sets reducedMotion: "reduce").
 * Must run before any site module is imported.
 */
export function forceReducedMotion() {
  const real = window.matchMedia?.bind(window);
  window.matchMedia = query => /prefers-reduced-motion:\s*reduce/.test(query)
    ? { matches: true, media: query, onchange: null, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {}, dispatchEvent: () => false }
    : real(query);
}

/**
 * Canvas layers (Shared_Vis/anim/layers.js) size their backing store from window.devicePixelRatio, capped at 3.
 * The video shows charts CSS-scaled ~1.6× and records at deviceScaleFactor 2, so a canvas needs ~3.2 device px per
 * unit to stay sharp. Reporting 3 to the site code (the cap) keeps canvases at ≤ 7 % upscale; it changes only the
 * backing-store size, not layout or what Chromium renders.
 */
export function boostCanvasResolution(dpr = 3) {
  Object.defineProperty(window, "devicePixelRatio", { configurable: true, get: () => dpr });
}

/**
 * Creates a positioned frame on `parent` and renders a site module into it.
 * @param o.file          module path relative to the project root, as in Shared_Vis/figures.js ("./Intro_Vis/…")
 * @param o.options       ctx.options for the module (e.g. { panel: "curve" })
 * @param o.x, o.y        top-left of the frame on the stage (px)
 * @param o.renderWidth   width the module lays itself out for
 * @param o.displayWidth  width on the stage; scale = displayWidth / renderWidth
 * @returns { frame, inner, chart, mod, scale, height } — height is the scaled height on the stage.
 */
export async function mountChart(parent, o) {
  const d3 = await loadD3();
  const scale = o.displayWidth / o.renderWidth;
  const frame = document.createElement("div");
  frame.className = `chart-frame${o.frameClass ? ` ${o.frameClass}` : ""}`;
  Object.assign(frame.style, { left: `${o.x}px`, top: `${o.y}px`, width: `${o.displayWidth}px` });
  const inner = document.createElement("div");
  inner.className = "chart-scale";
  Object.assign(inner.style, { width: `${o.renderWidth}px`, transform: `scale(${scale})` });
  const chart = document.createElement("div");
  chart.className = "chart";
  inner.append(chart);
  frame.append(inner);
  parent.append(frame);

  const mod = await import(fromRoot(o.file));
  const ctx = { d3, theme, tooltip, bus: o.bus ?? bus, loadJSON: siteJSON, loadCSV: p => loadCSV(fromRoot(p), d3), options: { ...(o.options ?? {}) } };
  await mod.render(chart, ctx);
  const height = chart.offsetHeight * scale;
  frame.style.height = `${height}px`;
  // Hidden until its entrance tween: a fromTo with immediateRender:false does not hide anything before it starts.
  // (visibility:hidden keeps layout, so scenes can still measure the chart.)
  window.gsap.set(frame, { autoAlpha: 0 });
  return { frame, inner, chart, mod, scale, height, d3 };
}

/**
 * A bus that hears nothing and tells no one. The static 1.1 figure broadcasts its filter state ("minimax:state") and
 * the 1.1(a)/(b) animations rebuild themselves when they hear it; mounting 1.1 twice in the film would rebuild charts
 * already on stage. Give such a mount this bus instead.
 */
export const isolatedBus = { on: () => () => {}, emit() {}, latest() {} };

/**
 * Shrinks a mounted chart so it is at most maxH tall on the stage (charts taller than the chart area). Keeps the
 * frame's style box equal to what is shown, so thumbnails and stageRect stay right.
 */
export function fitHeight(m, maxH) {
  if (m.height <= maxH) return m;
  const s = m.scale * maxH / m.height;
  m.inner.style.transform = `scale(${s})`;
  m.frame.style.width = `${parseFloat(m.inner.style.width) * s}px`;
  m.frame.style.height = `${maxH}px`;
  return Object.assign(m, { scale: s, height: maxH });
}

/** Crops a mounted chart at the bottom of `el` (an element inside it): the rest is hidden by the frame. */
export function cropTo(m, el, pad = 8) {
  const top = m.chart.getBoundingClientRect().top, r = el.getBoundingClientRect();
  const k = m.chart.getBoundingClientRect().height / m.chart.offsetHeight;
  const h = ((r.bottom - top) / k + pad) * m.scale;
  Object.assign(m.frame.style, { height: `${h}px`, overflow: "hidden" });
  return Object.assign(m, { height: h });
}

/* ---------- Hooks that move a site chart (all synchronous) ---------- */

/** Prologue (Intro_ScoreTimeline): the timeline's range input; its "input" handler calls setK(k). */
export function setIntroK(chart, k) {
  const input = chart.querySelector(".intro-slider");
  if (!input) throw new Error("Prologue slider (.intro-slider) not found");
  const v = String(Math.round(k));
  if (input.value === v) return;
  input.value = v;
  input.dispatchEvent(new Event("input", { bubbles: true }));
}

/** Slider figures (Shared_Vis/anim/sliderController.js): window.__anim[id].setPos(p, { instant: true }). */
export function setAnimPos(id, pos) {
  const h = window.__anim?.[id];
  if (!h) throw new Error(`window.__anim["${id}"] not found`);
  h.setPos(pos, { instant: true });
}

/** Chapter 5 boards (5.1, 5.2): a range input with step 0.01 whose "input" handler draws directly. */
export function setRangeValue(chart, value, selector = "input[type=range]") {
  const input = chart.querySelector(selector);
  if (!input) throw new Error(`range input ${selector} not found`);
  input.value = String(value);
  input.dispatchEvent(new Event("input", { bubbles: true }));
}

/** Clicks a (hidden) site button by its visible text, e.g. "Every point equal". Used once at build time only. */
export function clickButton(chart, text) {
  const b = [...chart.querySelectorAll("button")].find(x => x.textContent.trim() === text);
  if (!b) throw new Error(`button "${text}" not found`);
  b.click();
  return b;
}

/**
 * Stage coordinates of an element inside a (scaled, possibly dev-preview-scaled) frame. Call while the frame is at
 * rest (build time or inside a draw callback), never mid-transform if the result must be the resting position.
 */
export function stageRect(el) {
  const stage = document.getElementById("stage");
  const s = stage.getBoundingClientRect();
  const k = s.width / 1920;
  const r = el.getBoundingClientRect();
  return { x: (r.left - s.left) / k, y: (r.top - s.top) / k, w: r.width / k, h: r.height / k,
    cx: (r.left - s.left + r.width / 2) / k, cy: (r.top - s.top + r.height / 2) / k };
}
