// Page furniture shared by the animation layers: filter buttons, legend, data note and the mount / re-mount cycle.
// Keeps every animation module down to its data and its drawing.

const remembered = new WeakMap();

export function append(parent, tag, className) {
  const e = document.createElement(tag);
  if (className) e.className = className;
  parent.append(e);
  return e;
}

/** Rows of toggle buttons ([label, stateKey, [[value, text], …]]); returns a function that syncs aria-pressed. */
export function filterControls(container, state, rows, onChange) {
  const wrap = append(container, "div", "chart-controls");
  const syncs = rows.map(([label, key, choices]) => {
    const row = append(wrap, "div", "filter-row");
    row.setAttribute("role", "group");
    row.setAttribute("aria-label", label);
    append(row, "span", "filter-label").textContent = label;
    const buttons = choices.map(([value, text]) => {
      const b = append(row, "button", "filter-button");
      b.type = "button";
      b.textContent = text;
      b.addEventListener("click", () => { state[key] = value; onChange(); });
      return [value, b];
    });
    return () => buttons.forEach(([value, b]) => b.setAttribute("aria-pressed", String(state[key] === value)));
  });
  return () => syncs.forEach(s => s());
}

/**
 * Standard animation block: [filters] [legend] [plot] [data note]. `mount({ plot, state, isStatic })` builds the slider
 * and returns its handle (or null); it is called again on every filter change, starting from the same slider position.
 * `legend(state)` and `note(state)` return HTML / text and are refreshed on every mount.
 */
export function animShell(container, ctx, { id, defaults, controls = [], legend = null, note = null, mount }) {
  const isStatic = Boolean(ctx.options?.static);
  const state = remembered.get(container) ?? { pos: 0, ...defaults };
  remembered.set(container, state);
  window.__anim?.[id]?.destroy();
  container.replaceChildren();
  const sync = isStatic || !controls.length ? null : filterControls(container, state, controls, () => redraw());
  const legendEl = legend ? append(container, "div", "figure-legend") : null;
  const plot = append(container, "div", "chart-plot");
  const noteEl = note ? append(container, "p", "data-note") : null;
  let handle = null;
  function redraw() {
    if (handle) state.pos = handle.pos;
    handle?.destroy();
    plot.replaceChildren();
    sync?.();
    if (legendEl) legendEl.innerHTML = legend(state);
    if (noteEl) noteEl.textContent = note(state);
    handle = mount({ plot, state, isStatic });
  }
  redraw();
  return { state, redraw };
}

/* ---------- formatting ---------- */

const sign = v => (v >= 0 ? "+" : "−");
export const pp = (v, d = 1) => v == null ? "—" : `${sign(v)}${Math.abs(v * 100).toFixed(d)} pp`;
export const cm = (v, d = 0) => v == null ? "—" : `${sign(v)}${Math.abs(v * 100).toFixed(d)} cm`;
export const signed = (v, d = 2) => v == null ? "—" : `${sign(v)}${Math.abs(v).toFixed(d)}`;
export const excludes0 = ci => ci && ci[0] != null && ci[1] != null && (ci[0] > 0 || ci[1] < 0);

/** Small inline SVG swatches for HTML legends. */
export const swatch = {
  dot: (fill, stroke = fill, r = 4) => `<svg viewBox="0 0 18 12"><circle cx="9" cy="6" r="${r}" fill="${fill}" stroke="${stroke}" stroke-width="1.3"/></svg>`,
  line: (stroke, w = 2, dash = "") => `<svg viewBox="0 0 18 12"><line x1="1" x2="17" y1="6" y2="6" stroke="${stroke}" stroke-width="${w}" ${dash ? `stroke-dasharray="${dash}"` : ""}/></svg>`,
  rect: fill => `<svg viewBox="0 0 18 12"><rect x="1" y="1" width="16" height="10" fill="${fill}"/></svg>`
};
