// Master timeline. Builds every shot onto one paused GSAP timeline and exposes the recording hooks:
//   window.__READY__     true once fonts, data, site charts and all scenes are built
//   window.__DURATION__  length of the film in seconds
//   window.__SEEK__(s)   jump to s seconds and synchronously redraw every site chart from its keyframe tracks
//
// Site charts are driven by *tracks*: piecewise keyframes [{ t, v, ease }] in absolute seconds whose value is a pure
// function of master.time(). After every master render each track computes its value and, if it changed, calls the
// site hook (charts.js). Seeking in any order therefore lands on the same picture.

import { forceReducedMotion, boostCanvasResolution } from "./charts.js";
forceReducedMotion();      // before any site chart code runs (see charts.js)
boostCanvasResolution();   // sharp canvas layers under the CSS scale

import * as palette from "../../Shared_Vis/palette.js";
import { loadJSON } from "../../Shared_Vis/data.js";
import { buildSubtitles } from "./subtitles.js";
import { mountDev } from "./dev.js";
import { planExits, thumbsAtEntry, bgTo } from "./transitions.js";

const gsap = window.gsap;
const params = new URLSearchParams(location.search);
const DEV = params.has("dev");
window.__READY__ = false;

function fail(error) {
  console.error(error);
  window.__ERROR__ = String(error?.stack ?? error);
  const box = document.getElementById("error");
  box.hidden = false;
  box.textContent = `Video page failed to build:\n${window.__ERROR__}`;
}

const cssVar = name => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

/** Style tokens → CSS custom properties, so the stylesheet never hard-codes a value. */
function applyStyle(S) {
  const set = (k, v) => document.documentElement.style.setProperty(k, v);
  const C = S.colors, U = S.subtitles, T = S.type;
  set("--dark", C.dark); set("--on-dark", C.onDark); set("--on-dark-muted", C.onDarkMuted);
  set("--serif", S.fonts.serif); set("--caps-tracking", S.fonts.capsTracking);
  set("--fs-title", `${T.shotTitle}px`); set("--fs-sub", `${T.shotSub}px`); set("--fs-source", `${T.sourceTag}px`);
  set("--sub-size", `${T.subtitle}px`); set("--sub-weight", U.weight); set("--sub-lh", U.lineHeight);
  set("--sub-bar", C.subtitleBar); set("--sub-text", C.subtitleText); set("--sub-radius", `${U.radius}px`);
  set("--server", S.role.server); set("--cmp-arrow", S.motion.compare.arrowColor); set("--fs-quote", `${S.type.quote}px`);
  set("--fs-note-h", `${S.rail.head}px`); set("--fs-note-b", `${S.rail.body}px`);
  set("--sub-bottom", `${U.bottom}px`); set("--sub-pad-x", `${U.padX}px`); set("--sub-pad-y", `${U.padY}px`);
}

/** Value of a keyframe track at time t. keys sorted by t; each key's ease shapes the segment that ends at it. */
function trackValue(keys, t) {
  if (t <= keys[0].t) return keys[0].v;
  for (let i = 1; i < keys.length; i++) {
    const a = keys[i - 1], b = keys[i];
    if (t < b.t) {
      const ease = gsap.parseEase(b.ease ?? "power2.inOut");
      const k = (t - a.t) / (b.t - a.t);
      return a.v + (b.v - a.v) * ease(k);
    }
  }
  return keys[keys.length - 1].v;
}

/**
 * Section tracker (top-right): PROLOGUE · QUESTION · 1 · 2 · 3 · 4 · FINALE, the current one underlined. Its
 * opacity follows the stage background (visible on paper, gone on black), so chapter cards and dark cuts hide it
 * without extra tweens. Returns the per-frame draw callback.
 */
function mountTracker(S, shots) {
  const el = document.createElement("div");
  el.id = "tracker";
  el.style.top = `${S.tracker.y}px`;
  const spans = S.tracker.sections.map(([key, text]) => {
    const sp = document.createElement("span");
    sp.textContent = text;
    sp.dataset.section = key;
    el.append(sp);
    return sp;
  });
  document.getElementById("stage").append(el);
  const bg = document.getElementById("bg");
  return now => {
    const shot = shots.find(s => now >= s.start && now < s.end) ?? shots[shots.length - 1];
    spans.forEach(sp => sp.classList.toggle("on", sp.dataset.section === shot.section));
    const [r, g, b] = (getComputedStyle(bg).backgroundColor.match(/\d+/g) ?? [0, 0, 0]).map(Number);
    const lum = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
    el.style.opacity = String(Math.max(0, Math.min(1, (lum - 0.5) / 0.45)));
  };
}

async function main() {
  const [style, shotsDoc, subs, d3] = await Promise.all([
    loadJSON("config/style.json"), loadJSON("config/shots.json"), loadJSON("config/subtitles.json"),
    import("https://cdn.jsdelivr.net/npm/d3@7.9.0/+esm")
  ]);
  // Data colours come from the site's palette; paper and ink from the site's style.css (one source of truth).
  const S = { ...style, role: palette.role, player: palette.player, board: palette.board };
  S.colors = { ...S.colors, paper: cssVar("--surface"), ink: cssVar("--ink"), ink2: cssVar("--ink-2"),
    ink3: cssVar("--ink-3"), rule: cssVar("--rule"), grid: cssVar("--grid") };
  applyStyle(S);
  if (params.has("nosubs")) document.body.classList.add("nosubs");
  // Load every face scenes use before anything is measured: document.fonts.ready only covers faces already
  // requested, and a width measured in the fallback font leaves gaps (swap slots, callouts, rail heights).
  const family = '"Source Serif 4"';
  await Promise.all(["300", "400", "600", "italic 300", "italic 400"].map(w => document.fonts.load(`${w} 36px ${family}`, "Aa0")));
  await document.fonts.ready;

  const master = gsap.timeline({ paused: true });
  const tracks = [];   // { keys, apply, last }
  const draws = [];    // free-form per-frame callbacks (video-only marks)
  const redrawAll = () => {
    const now = master.time();
    for (const tr of tracks) {
      const v = trackValue(tr.keys, now);
      if (tr.last !== v) { tr.last = v; tr.apply(v); }
    }
    for (const fn of draws) fn(now);
  };
  master.eventCallback("onUpdate", redrawAll);

  const shotsRoot = document.getElementById("shots");
  const shots = shotsDoc.shots;
  const modules = await Promise.all(shots.map(s =>
    import(s.status === "built" ? `../scenes/${s.label}.js` : "../scenes/placeholder.js")));
  const thumbs = thumbsAtEntry(S, shots);
  const shared = {};   // hand-over between scenes (TYPE A: the previous shot's chart frames)

  // Background starts dark (the film opens on black).
  master.fromTo(document.getElementById("bg"), { backgroundColor: S.colors.dark },
    { backgroundColor: S.colors.dark, duration: 0.001, immediateRender: false }, 0);

  // Scenes are built in order: some mount site charts (async) and later scenes read what earlier ones shared.
  const built = [];
  for (let i = 0; i < shots.length; i++) {
    const shot = shots[i];
    const el = document.createElement("div");
    el.className = `shot${shot.bg === "dark" ? " on-dark" : ""}`;
    el.dataset.shot = shot.label;
    shotsRoot.append(el);
    shot.el = el;
    master.addLabel(shot.label, shot.start);
    const ctx = {
      shot, S, d3, shared, thumbs: thumbs[i], prev: shots[i - 1], next: shots[i + 1],
      onscreen: subs.onscreen.filter(o => o.shot === shot.id).map(o => o.text),
      cues: subs.cues.filter(c => c.shot === shot.id),
      track: (apply, keys) => { tracks.push({ keys: [...keys].sort((a, b) => a.t - b.t), apply, last: undefined }); },
      draw: fn => draws.push(fn)
    };
    built[i] = (await modules[i].build(master, el, ctx)) ?? {};
  }

  // Background at dark cuts: to dark with the outgoing shot, back to paper as the next one starts (unless the
  // next scene manages its own background, e.g. a chapter card).
  const cut = S.motion.cut;
  shots.forEach((s, i) => {
    const next = shots[i + 1];
    if (!next || !["cut", "C"].includes(next.in)) return;
    // endsDark: the scene already went to black itself (a closing card), so no paper → dark tween here.
    if (s.bg !== "dark" && !s.endsDark) bgTo(master, S.colors.paper, S.colors.dark, s.end - cut.fadeOut - cut.darkHold, cut.fadeOut);
    if (next.bg !== "dark" && !next.bgManaged) bgTo(master, S.colors.dark, S.colors.paper, next.start, cut.fadeIn);
  });

  planExits(master, S, shots, built);
  draws.push(mountTracker(S, shots));
  buildSubtitles(master, S, document.getElementById("subtitles"), subs.cues);

  const duration = shots[shots.length - 1].end;
  master.set({}, {}, duration);    // pad so the timeline length equals the last shot's end
  window.__DURATION__ = duration;
  window.__SEEK__ = seconds => { master.seek(seconds, false); redrawAll(); return master.time(); };
  window.__MASTER__ = master;
  window.__SEEK__(0);

  if (DEV) mountDev(master, shots, redrawAll);
  window.__READY__ = true;
}

main().catch(fail);
