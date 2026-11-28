// Interpolation helpers for slider states. Marks are joined by a stable key so the same element moves between
// steps (object constancy); a mark present in only one step fades in or out instead of popping.

export const lerp = (a, b, t) => (a == null ? b : b == null ? a : a + (b - a) * t);

/** Linear interpolation between two equal-length numeric arrays (e.g. axis domains). */
export const lerpArray = (a, b, t) => a.map((v, i) => lerp(v, b[i], t));

/**
 * Joins two arrays of items by key. Returns [{ key, a, b, opacity }]: `a` / `b` are the items in each step
 * (missing → the other one, so positions stay put), opacity fades items that exist on one side only.
 */
export function joinByKey(as, bs, key, t) {
  const ma = new Map(as.map(d => [key(d), d]));
  const mb = new Map(bs.map(d => [key(d), d]));
  const keys = new Set([...ma.keys(), ...mb.keys()]);
  return [...keys].map(k => {
    const a = ma.get(k), b = mb.get(k);
    return { key: k, a: a ?? b, b: b ?? a, opacity: a && b ? 1 : a ? 1 - t : t };
  });
}

/** 0 → 1 as pos moves from step `from` to step `to` (clamped); for elements that fade in during one transition. */
export const fadeBetween = (pos, from, to) => Math.max(0, Math.min(1, (pos - from) / (to - from)));
