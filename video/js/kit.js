// Building blocks shared by every scene. Rules that keep seeking deterministic:
//  1. Every tween is a fromTo with immediateRender:false, so start values never depend on what was rendered before.
//  2. Site charts are never tweened from data by the video: GSAP tweens a plain proxy and its onUpdate calls the
//     site's own hook (charts.js). Video-only marks may be tweened directly.

const SVG_NS = "http://www.w3.org/2000/svg";
const gsap = window.gsap;

export function html(parent, tag, cls = "", text = "") {
  const el = document.createElement(tag);
  if (cls) el.className = cls;
  if (text !== "") el.textContent = text;
  parent.append(el);
  return el;
}

export function svg(parent, tag, attrs = {}) {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  parent.append(el);
  return el;
}

/** Full-stage SVG overlay in stage pixel coordinates. */
export function svgLayer(parent) {
  return svg(parent, "svg", { class: "layer", viewBox: "0 0 1920 1080", width: 1920, height: 1080 });
}

/**
 * Positioned text. (x, y) is the top-left of the text box (or top-centre / top-right per `align`).
 * Starts hidden: everything enters on the timeline.
 */
export function label(parent, { x, y, text, size, cls = "", color, align = "left", hidden = true, html: markup }) {
  const el = html(parent, "div", `t serif ${cls}${align === "left" ? "" : ` ${align}`}`);
  if (markup != null) el.innerHTML = markup; else el.textContent = text;
  Object.assign(el.style, { left: `${x}px`, top: `${y}px`, fontSize: `${size}px` });
  if (color) el.style.color = color;
  if (hidden) gsap.set(el, { autoAlpha: 0 });
  return el;
}

/**
 * Template A header (editorial): small-caps kicker (where we are), 36 px title (the finding or the figure), 20 px
 * subline (what is plotted). Returns [title, sub, kicker].
 */
export function header(parent, S, { kicker, title, sub, x = S.safe.content.x0, titleHTML }) {
  const H = S.header;
  const k = kicker ? label(parent, { x, y: H.kickerY, size: S.type.kicker, cls: "kicker caps semi", text: kicker }) : null;
  const t = label(parent, { x, y: H.titleY, size: S.type.shotTitle, cls: "shot-title", text: title, html: titleHTML });
  const s = sub ? label(parent, { x, y: H.subY, size: S.type.shotSub, cls: "shot-sub", text: sub }) : null;
  return [t, s, k];
}

/** Fades a header in: kicker, title, subline 0.1 s apart (motion.title). */
export function headerIn(tl, S, parts, at) {
  parts.filter(Boolean).reverse().forEach((el, i, arr) => fadeIn(tl, el, at + (arr.length - 1 - i) * 0.1, { dur: S.motion.title.duration }));
}

/**
 * Annotation rail (NYT / Pudding margin notes): numbered notes stacked in a column, each with a bold lead and a
 * short body. Numbers match markers placed on the chart with marker(). Notes start hidden.
 */
export function rail(parent, S, { x, y, w }) {
  let cy = y;
  return {
    add({ n, head, body, color }) {
      const el = html(parent, "div", "note");
      Object.assign(el.style, { left: `${x}px`, top: `${cy}px`, width: `${w}px` });
      el.innerHTML = `${n != null ? `<span class="note-n"${color ? ` style="background:${color}"` : ""}>${n}</span>` : ""}` +
        `<span class="note-h">${head}</span>${body ? `<div class="note-b">${body}</div>` : ""}`;
      gsap.set(el, { autoAlpha: 0 });
      cy += el.offsetHeight + S.rail.gap;
      return el;
    },
    get bottom() { return cy; }
  };
}

/** Numbered marker on a chart (matches a rail note). */
export function marker(layer, S, { x, y, n, color }) {
  const g = svg(layer, "g", { class: "marker", opacity: 0, transform: `translate(${x},${y})` });
  svg(g, "circle", { r: 13, fill: color ?? S.colors.ink, stroke: S.colors.paper, "stroke-width": 2 });
  const t = svg(g, "text", { "text-anchor": "middle", dy: "0.36em", fill: S.colors.paper, "font-size": 15, "font-weight": 600,
    "font-family": "var(--serif)" });
  t.textContent = n;
  return g;
}

export function markerIn(tl, g, at) {
  tl.fromTo(g, { opacity: 0, scale: 0.4, svgOrigin: "0 0" }, { opacity: 1, scale: 1, duration: 0.3, ease: "back.out(2)", immediateRender: false }, at);
  return at + 0.3;
}

/** Small-caps figure tag ("FIGURE 1.1 (a) · H · 784 MATCHES"). */
export function figTag(parent, S, { x, y, text, align = "left" }) {
  return label(parent, { x, y, size: S.type.kicker, cls: "caps fig-tag", text, align });
}

/** One-line "data note" above the subtitle zone: sample, matches, period, definition hint. */
export function sourceTag(parent, S, text) {
  return label(parent, { x: S.safe.content.x0, y: S.safe.sourceTagY - S.type.sourceTag, size: S.type.sourceTag, cls: "source-tag", text });
}

/**
 * Number (or short text) that can be highlighted: wrapper with a same-colour bar behind the text.
 * Returns { wrap, text, bar }.
 */
export function hlLabel(parent, { x, y, text, size, cls = "", color, barColor, align = "left" }) {
  const wrap = html(parent, "div", `hl${align === "left" ? "" : ` ${align}`}`);
  Object.assign(wrap.style, { left: `${x}px`, top: `${y}px` });
  const bar = html(wrap, "div", "bar");
  bar.style.background = barColor ?? color ?? "currentColor";
  const t = html(wrap, "div", `t serif ${cls}`, text);
  Object.assign(t.style, { position: "relative", fontSize: `${size}px` });
  if (color) t.style.color = color;
  gsap.set(wrap, { autoAlpha: 0 });
  return { wrap, text: t, bar };
}

const E = (S, key) => S.motion[key];

export function fadeIn(tl, el, at, { dur = 0.4, ease = "power2.out", rise = 0, x = 0, preset = true } = {}) {
  const from = { autoAlpha: 0 }, to = { autoAlpha: 1, duration: dur, ease, immediateRender: false };
  if (rise) { from.y = rise; to.y = 0; }
  if (x) { from.x = x; to.x = 0; }
  // Anything that fades in is hidden before it does (a fromTo with immediateRender:false hides nothing early).
  // Only visibility is preset, not the rise offset, so scenes can still measure the element at its resting place.
  if (preset) gsap.set(el, { autoAlpha: 0 });
  tl.fromTo(el, from, to, at);
  return at + dur;
}

export function fadeOut(tl, el, at, { dur = 0.3, ease = "power1.inOut" } = {}) {
  tl.fromTo(el, { autoAlpha: 1 }, { autoAlpha: 0, duration: dur, ease, immediateRender: false }, at);
  return at + dur;
}

/** Any tween with explicit start values. */
export function tween(tl, target, from, to, at, dur, ease = "power2.inOut") {
  tl.fromTo(target, from, { ...to, duration: dur, ease, immediateRender: false }, at);
  return at + dur;
}

/**
 * Proxy tween whose onUpdate calls `apply(value)` (a site hook). The proxy is re-applied on every master render
 * while the tween is active, and the end value is applied once the tween is passed (GSAP renders the end state
 * when seeking past it), so any seek lands on the right chart state.
 */
export function drive(tl, apply, from, to, at, dur, ease = "power2.inOut") {
  const p = { v: from };
  tl.fromTo(p, { v: from }, { v: to, duration: dur, ease, immediateRender: false, onUpdate: () => apply(p.v) }, at);
  return at + dur;
}

/** Draws a stroked SVG element along its length (lines grow from their start point). */
export function drawStroke(tl, el, at, dur, ease = "power2.inOut") {
  const len = el.getTotalLength();
  el.setAttribute("stroke-dasharray", `${len} ${len}`);
  el.setAttribute("stroke-dashoffset", len);
  tl.fromTo(el, { attr: { "stroke-dashoffset": len } }, { attr: { "stroke-dashoffset": 0 }, duration: dur, ease, immediateRender: false }, at);
  return at + dur;
}

/** Highlight: 1 → 1.05 → 1 with the same-colour bar at opacity 0.12 for the pulse (style.json motion.pulse). */
export function pulse(tl, S, h, at) {
  const P = E(S, "pulse"), half = P.duration / 2;
  tl.fromTo(h.wrap, { scale: 1 }, { scale: P.scale, duration: half, ease: "power2.out", immediateRender: false }, at);
  tl.fromTo(h.wrap, { scale: P.scale }, { scale: 1, duration: half, ease: "power2.in", immediateRender: false }, at + half);
  tl.fromTo(h.bar, { opacity: 0 }, { opacity: P.barOpacity, duration: half, ease: "power2.out", immediateRender: false }, at);
  tl.fromTo(h.bar, { opacity: P.barOpacity }, { opacity: 0, duration: half, ease: "power2.in", immediateRender: false }, at + P.duration);
  return at + P.duration;
}

/**
 * Pulse for an element that already exists (e.g. a number inside a site chart): scales it and shows a bar behind
 * it on the overlay layer. `rect` = stageRect(el) taken at rest.
 */
export function pulseRect(tl, S, layer, rect, color, at, targetEl) {
  const P = E(S, "pulse"), half = P.duration / 2;
  const bar = svg(layer, "rect", { x: rect.x - 6, y: rect.y + rect.h * 0.08, width: rect.w + 12, height: rect.h * 0.88, fill: color, opacity: 0 });
  tl.fromTo(bar, { opacity: 0 }, { opacity: P.barOpacity, duration: half, ease: "power2.out", immediateRender: false }, at);
  tl.fromTo(bar, { opacity: P.barOpacity }, { opacity: 0, duration: half, ease: "power2.in", immediateRender: false }, at + P.duration * 2);
  if (targetEl) {
    gsap.set(targetEl, { transformOrigin: "50% 60%" });
    tl.fromTo(targetEl, { scale: 1 }, { scale: P.scale, duration: half, ease: "power2.out", immediateRender: false }, at);
    tl.fromTo(targetEl, { scale: P.scale }, { scale: 1, duration: half, ease: "power2.in", immediateRender: false }, at + half);
  }
  return at + P.duration;
}

/**
 * Callout: a thin leader from the label to the anchor, ending in a small dot, plus the label (20–24 px).
 * anchor {x, y}; labelAt {x, y} = top-left of the label; returns { g, text } (both hidden until calloutIn).
 */
export function callout(layer, parent, S, { anchor, labelAt, text, html: markup, color, size }) {
  const g = svg(layer, "g", { opacity: 0 });
  const ink = color ?? S.colors.ink;
  const sz = size ?? S.type.label;
  const t = label(parent, { x: labelAt.x, y: labelAt.y, size: sz, text, html: markup, color, cls: "knock" });
  // The leader leaves the label from the edge facing the anchor, so it never crosses the text.
  const w = t.offsetWidth, h = t.offsetHeight;
  let d;
  if (anchor.x > labelAt.x + w) {
    const sx = labelAt.x + w + 10, sy = labelAt.y + h / 2;
    d = `M${sx},${sy} H${Math.max(sx, anchor.x)} V${anchor.y}`;
  } else if (anchor.x < labelAt.x) {
    const sx = labelAt.x - 10, sy = labelAt.y + h / 2;
    d = `M${sx},${sy} H${Math.min(sx, anchor.x)} V${anchor.y}`;
  } else {
    const sx = anchor.x, sy = anchor.y < labelAt.y ? labelAt.y - 6 : labelAt.y + h + 6;
    d = `M${sx},${sy} V${anchor.y}`;
  }
  const path = svg(g, "path", { d, fill: "none", stroke: ink, "stroke-width": 1.2 });
  svg(g, "circle", { cx: anchor.x, cy: anchor.y, r: 3, fill: ink });
  return { g, path, text: t };
}

export function calloutIn(tl, S, c, at) {
  const M = E(S, "callout");
  const len = c.path.getTotalLength();
  c.path.setAttribute("stroke-dasharray", `${len} ${len}`);
  tl.fromTo(c.g, { opacity: 0 }, { opacity: 1, duration: 0.01, immediateRender: false }, at);
  tl.fromTo(c.path, { attr: { "stroke-dashoffset": len } }, { attr: { "stroke-dashoffset": 0 }, duration: M.duration, ease: M.ease, immediateRender: false }, at);
  tl.fromTo(c.text, { autoAlpha: 0, y: 6 }, { autoAlpha: 1, y: 0, duration: M.duration, ease: M.ease, immediateRender: false }, at + M.duration * 0.6);
  return at + M.duration * 1.6;
}

export function calloutOut(tl, c, at, dur = 0.3) {
  tl.fromTo([c.g, c.text], { autoAlpha: 1 }, { autoAlpha: 0, duration: dur, ease: "power1.inOut", immediateRender: false }, at);
  return at + dur;
}

/** Highlight ring around a mark (drawn clockwise from 12 o'clock). */
export function ring(layer, { cx, cy, r, color, width = 1.6 }) {
  return svg(layer, "circle", { cx, cy, r, fill: "none", stroke: color, "stroke-width": width, opacity: 0,
    transform: `rotate(-90 ${cx} ${cy})` });
}

export function ringIn(tl, el, at, dur = 0.4) {
  const len = el.getTotalLength();
  el.setAttribute("stroke-dasharray", `${len} ${len}`);
  tl.fromTo(el, { opacity: 0, attr: { "stroke-dashoffset": len } }, { opacity: 1, attr: { "stroke-dashoffset": 0 }, duration: dur, ease: "power2.out", immediateRender: false }, at);
  return at + dur;
}

/**
 * Inline word swap (TYPE A titles): put `<span class="swap" data-swap="key"><span>old</span><span>new</span></span>`
 * in a title; this slides the old word up and out and the new word up and in; the rest of the line stays.
 */
export function swapWord(tl, root, key, at, dur = 0.45) {
  const slot = root.querySelector(`.swap[data-swap="${key}"]`);
  const [a, b] = slot.children;
  const wa = a.offsetWidth, wb = b.offsetWidth;
  slot.style.width = `${wa}px`;
  gsap.set(b, { yPercent: 100, opacity: 0 });   // the incoming word waits below the slot
  // The slot resizes with the swap, so the rest of the line closes up instead of leaving a gap.
  tl.fromTo(slot, { width: wa }, { width: wb, duration: dur, ease: "power2.inOut", immediateRender: false }, at + dur * 0.25);
  tl.fromTo(a, { yPercent: 0, opacity: 1 }, { yPercent: -100, opacity: 0, duration: dur, ease: "power2.in", immediateRender: false }, at);
  tl.fromTo(b, { yPercent: 100, opacity: 0 }, { yPercent: 0, opacity: 1, duration: dur, ease: "power2.out", immediateRender: false }, at + dur * 0.5);
  return at + dur * 1.5;
}

/** Number counter on a text element: value from → to with fixed decimals and a format function. */
export function counter(tl, el, from, to, at, dur, fmt = v => v.toFixed(0), ease = "power1.inOut") {
  const p = { v: from };
  el.textContent = fmt(from);
  tl.fromTo(p, { v: from }, { v: to, duration: dur, ease, immediateRender: false, onUpdate: () => { el.textContent = fmt(p.v); } }, at);
  return at + dur;
}

export const clamp01 = v => Math.max(0, Math.min(1, v));
export const lerp = (a, b, t) => a + (b - a) * t;

/**
 * Role tag (16 px caps + 2 px underline in the role's colour), e.g. SERVER → RETURNER. Returns { el, set(tl, text,
 * color, at) } — the switch slides the old word up and the new word in, and recolours the underline.
 */
export function roleTag(parent, S, { x, y, text, color }) {
  const el = html(parent, "div", "role-tag caps semi");
  Object.assign(el.style, { left: `${x}px`, top: `${y}px`, color, borderBottomColor: color });
  el.innerHTML = `<span class="swap" data-swap="role"><span>${text}</span><span></span></span>`;
  gsap.set(el, { autoAlpha: 0 });
  return {
    el,
    set(tl, next, ncolor, at) {
      el.querySelector(".swap").children[1].textContent = next;
      swapWord(tl, el, "role", at, 0.4);
      tl.fromTo(el, { color: el.style.color, borderBottomColor: el.style.color }, { color: ncolor, borderBottomColor: ncolor, duration: 0.5, ease: "power1.inOut", immediateRender: false }, at);
    }
  };
}

/**
 * Number comparison (brief §二.3): old value with a strike-through, a thin arrow, the new value counting from the
 * old to the new (tabular figures, 0.8 s), then a short explanatory label (18 px, 0.6 opacity).
 */
export function compareReveal(tl, parent, S, { x, y, from, to, fmt, unit = "", label: text, color, at }) {
  const wrap = html(parent, "div", "compare");
  Object.assign(wrap.style, { left: `${x}px`, top: `${y}px` });
  wrap.innerHTML = `<span class="cmp-old num">${fmt(from)}${unit}<i class="strike"></i></span>` +
    `<span class="cmp-arrow"></span><span class="cmp-new num" style="color:${color}">${fmt(from)}${unit}</span>` +
    `<div class="cmp-label">${text}</div>`;
  const [old, arrow, neu, lab] = wrap.children;
  const strike = old.querySelector(".strike");
  gsap.set(wrap, { autoAlpha: 0 });
  fadeIn(tl, wrap, at, { dur: 0.3 });
  tl.fromTo(strike, { scaleX: 0 }, { scaleX: 1, duration: 0.35, ease: "power2.out", immediateRender: false }, at + 0.4);
  tl.fromTo(old, { opacity: 1 }, { opacity: 0.55, duration: 0.35, immediateRender: false }, at + 0.5);
  tl.fromTo(arrow, { scaleX: 0 }, { scaleX: 1, duration: 0.3, ease: "power2.out", immediateRender: false }, at + 0.6);
  const p = { v: from };
  tl.fromTo(p, { v: from }, { v: to, duration: S.motion.compare.counter, ease: "power1.inOut", immediateRender: false,
    onUpdate: () => { neu.textContent = `${fmt(p.v)}${unit}`; } }, at + 0.8);
  gsap.set(lab, { opacity: 0 });
  tl.fromTo(lab, { opacity: 0, y: 6 }, { opacity: 0.6, y: 0, duration: 0.4, immediateRender: false }, at + 1.7);
  return wrap;
}
