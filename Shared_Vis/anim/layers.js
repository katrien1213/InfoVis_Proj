// Drawing layers for animated figures: SVG for axes, labels and legends; a canvas underneath for dense marks.
// Both use the same viewBox coordinates: the canvas has the SVG's aspect ratio and is scaled by CSS with it,
// so a chart computes one set of scales and draws on either layer.

/** Above this many marks a layer is drawn on canvas (animation.md §0 ③). */
export const CANVAS_THRESHOLD = 2000;
export const useCanvas = n => n > CANVAS_THRESHOLD;

/** A positioned wrapper holding an optional canvas under an SVG, both width × height in viewBox units. */
export function stageLayers(d3, parent, width, height, { canvas = false, label = "" } = {}) {
  const wrap = document.createElement("div");
  wrap.className = "anim-layers";
  parent.append(wrap);
  let ctx = null, cnv = null;
  if (canvas) {
    cnv = document.createElement("canvas");
    cnv.className = "anim-canvas";
    // Backing store at device resolution for the widest the figure is likely shown (CSS scales it down).
    const dpr = Math.min(3, window.devicePixelRatio || 1);
    cnv.width = Math.round(width * dpr);
    cnv.height = Math.round(height * dpr);
    cnv.setAttribute("aria-hidden", "true");
    wrap.append(cnv);
    ctx = cnv.getContext("2d");
    ctx.scale(dpr, dpr);
  }
  const svg = d3.select(wrap).append("svg").attr("viewBox", `0 0 ${width} ${height}`).attr("role", "img").attr("aria-label", label);
  return {
    svg, ctx, wrap,
    clear() { if (ctx) ctx.clearRect(0, 0, width, height); }
  };
}
