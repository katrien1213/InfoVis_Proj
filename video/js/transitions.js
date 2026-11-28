// Shot-to-shot transitions (videomaster prompt §二.3). The timeline calls planExits() once all scenes are built;
// scenes call chapterCard() / bgTo() themselves where the transition is part of their own choreography.
//
//   "X"  crossfade (cold open): previous shot fades while the next scene runs its own entrance.
//   "A"  same figure evolves: the previous shot stays; the next scene changes it and shares its exit.
//   "B"  new chart: previous chart flies into a corner thumbnail (top-left, at most two); its other elements fade;
//        the new chart enters from the right (scene side, see enterFromRight).
//   "C"  chapter cut: everything fades to #0A0A0A; the next scene shows a chapter card on dark, then lifts the bg.
//   "cut" plain dark cut (0.4 s out, 0.15 s dark, 0.4 s in).

import { label, fadeIn, fadeOut } from "./kit.js";

const gsap = window.gsap;

/** Background colour of the whole stage (one layer under all shots). */
export function bgTo(tl, from, to, at, dur = 0.4) {
  const bg = document.getElementById("bg");
  tl.fromTo(bg, { backgroundColor: from }, { backgroundColor: to, duration: dur, ease: "power1.inOut", immediateRender: false }, at);
  return at + dur;
}

/** New chart enters: translateX(+100px) and opacity 0 → rest (TYPE B, 0.6 s). */
export function enterFromRight(tl, S, el, at) {
  const B = S.motion.typeB;
  tl.fromTo(el, { x: B.enterX, autoAlpha: 0 }, { x: 0, autoAlpha: 1, duration: B.duration, ease: B.ease, immediateRender: false }, at);
  return at + B.duration;
}

/**
 * Chapter card on dark (TYPE C): number 80 px / 600 centred, title 36 px / 300 rising in 0.3 s later, hold 1.5 s,
 * fade. Returns the time the card has gone.
 */
export function chapterCard(tl, S, parent, { number, title }, at) {
  const C = S.motion.typeC;
  const num = label(parent, { x: 960, y: 430, align: "center", size: S.type.chapterNumber, cls: "semi num", text: number, color: S.colors.onDark });
  const ttl = label(parent, { x: 960, y: 548, align: "center", size: S.type.chapterSubtitle, cls: "light", text: title, color: S.colors.onDark });
  fadeIn(tl, num, at, { dur: C.numberIn });
  fadeIn(tl, ttl, at + C.titleDelay, { dur: C.numberIn, rise: C.titleRise });
  const out = at + C.titleDelay + C.numberIn + C.hold;
  fadeOut(tl, [num, ttl], out, { dur: C.fade });
  return out + C.fade;
}

/**
 * Plans every shot container's visibility and exit from shots.json `in` types.
 * shots[i].el = container; built[i] = what the scene returned ({ thumb } = element to become a thumbnail).
 */
export function planExits(tl, S, shots, built) {
  const cut = S.motion.cut, T = S.thumbs, B = S.motion.typeB;
  const n = shots.length;
  const hideAt = new Array(n).fill(null);   // time the container is gone (null = resolved below)

  // Containers appear at their start (scenes fade their own content in).
  shots.forEach((s, i) => {
    tl.fromTo(s.el, { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.001, immediateRender: false }, s.start);
  });

  // Time of the next dark cut (C / cut / end) at or after shot i's end: everything still visible goes there.
  const cutAfter = i => {
    for (let j = i; j < n; j++) {
      const t = shots[j + 1]?.in ?? "end";
      if (t === "C" || t === "cut" || t === "end") return j;
    }
    return n - 1;
  };

  // Thumbnails: list of { i, slot } alive; shifts when a new one arrives; at most T.max.
  let alive = [];
  for (let i = 0; i < n; i++) {
    const s = shots[i], next = shots[i + 1], type = next?.in ?? "end";
    if (type === "B") {
      const el = built[i]?.thumb;
      const t0 = next.start;
      // Non-thumbnail content of shot i fades out quickly.
      const rest = [...s.el.children].filter(c => c !== el);
      if (rest.length) fadeOut(tl, rest, t0, { dur: 0.3 });
      // Older thumbnails shift one slot right; the oldest beyond max fades.
      alive = alive.map(a => ({ ...a, slot: a.slot + 1 }));
      alive.filter(a => a.slot >= T.max).forEach(a => { fadeOut(tl, a.el, t0, { dur: 0.3 }); hideAt[a.i] = t0 + 0.3; });
      alive.filter(a => a.slot < T.max).forEach(a => moveThumb(tl, S, a.el, a.slot - 1, a.slot, t0));
      alive = alive.filter(a => a.slot < T.max);
      if (el) {
        flyToThumb(tl, S, el, t0);
        alive.push({ i, el, slot: 0 });
      } else {
        hideAt[i] = t0 + 0.3;
      }
    } else if (type === "X") {
      fadeOut(tl, s.el, next.start, { dur: 0.8 });
      hideAt[i] = next.start + 0.8;
    } else if (type === "A") {
      // Resolved after the loop: shares the fate of the next shot.
    } else {
      // Dark cut at the end of shot i: this container, every alive thumbnail and every A-linked predecessor fade.
      // darkAt: the scene goes to black earlier itself (a closing card), so everything on paper leaves then.
      hideAt[i] = s.darkAt != null ? s.start + s.darkAt + cut.fadeOut : s.end - cut.darkHold;
      alive.forEach(a => { hideAt[a.i] = hideAt[i]; });
      alive = [];
    }
  }
  // A-links: the previous container goes when the next one goes.
  for (let i = n - 2; i >= 0; i--) if (shots[i + 1].in === "A" && hideAt[i] === null) hideAt[i] = hideAt[i + 1];
  // Anything unresolved (thumbnails still alive at the end) goes at the last cut.
  for (let i = 0; i < n; i++) if (hideAt[i] === null) hideAt[i] = shots[cutAfter(i)].end - cut.darkHold;

  // Fade each container out over cut.fadeOut, ending at hideAt (unless it already faded via X / overflow thumbs).
  shots.forEach((s, i) => {
    const end = hideAt[i];
    const type = shots[i + 1]?.in;
    if (type === "X") return;
    tl.fromTo(s.el, { autoAlpha: 1 }, { autoAlpha: 0, duration: cut.fadeOut, ease: "power1.inOut", immediateRender: false }, end - cut.fadeOut);
  });
  return hideAt;
}

function slotXform(S, el, slot) {
  const T = S.thumbs;
  const left = parseFloat(el.style.left), top = parseFloat(el.style.top), w = parseFloat(el.style.width), h = parseFloat(el.style.height);
  const k = Math.min(T.width / w, T.height / h);   // thumbnails stay inside the header band
  return { x: T.left + slot * (T.width + T.gap) - left, y: T.top - top, scale: k };
}

function flyToThumb(tl, S, el, at) {
  const B = S.motion.typeB, T = S.thumbs;
  const to = slotXform(S, el, 0);
  // One continuous move: leftwards push (85 %, faint) blending into the corner thumbnail.
  // Slot maths assume a top-left origin. Set it statically, once: as a tween value it is not applied when the
  // timeline jumps far forward (QA seeks, resumed renders), and wrappers default to the centre.
  gsap.set(el, { transformOrigin: "0 0" });
  tl.fromTo(el, { x: 0, y: 0, scale: 1, autoAlpha: 1 },
    { keyframes: [
      { x: B.pushX, scale: B.pushScale, autoAlpha: B.pushOpacity, duration: B.duration * 0.45, ease: "power2.in" },
      { x: to.x, y: to.y, scale: to.scale, autoAlpha: T.opacity, duration: B.duration * 0.75, ease: "power3.out" }
    ], immediateRender: false }, at);
}

function moveThumb(tl, S, el, fromSlot, toSlot, at) {
  const a = slotXform(S, el, fromSlot), b = slotXform(S, el, toSlot);
  tl.fromTo(el, { x: a.x, y: a.y, scale: a.scale }, { x: b.x, y: b.y, scale: b.scale, duration: S.motion.typeB.duration, ease: "power2.inOut", immediateRender: false }, at);
}

/** x where a new shot's title starts, given how many thumbnails are pinned when it enters. */
export function titleX(S, thumbs) {
  return thumbs ? S.thumbs.left + thumbs * (S.thumbs.width + S.thumbs.gap) + 8 : S.safe.content.x0;
}

/** Number of thumbnails pinned when each shot enters (so its title can start to their right). */
export function thumbsAtEntry(S, shots) {
  let alive = 0;
  return shots.map(s => {
    if (s.in === "B") alive = Math.min(S.thumbs.max, alive + 1);
    else if (s.in !== "A") alive = 0;
    return alive;
  });
}

/**
 * Opens a chapter (TYPE C, scene side): card on black from `at`, then the stage lifts to paper. Returns the time
 * the paper is back, i.e. when the chapter's first chart may enter.
 */
export function chapterOpen(tl, S, parent, { number, title }, at) {
  const end = chapterCard(tl, S, parent, { number, title }, at + 0.15);
  bgTo(tl, S.colors.dark, S.colors.paper, end - 0.35, 0.5);
  return end;
}
