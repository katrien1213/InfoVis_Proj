// Visual tokens for every chart. Ink colours and type come from style.css custom properties;
// data colours come from palette.js.

const css = name => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

export const color = {
  get surface() { return css("--surface") || "#fcfcfb"; },
  get ink() { return css("--ink") || "#1a1a19"; },
  get ink2() { return css("--ink-2") || "#52514e"; },
  get ink3() { return css("--ink-3") || "#8a8984"; },
  get rule() { return css("--rule") || "#e4e3df"; },
  get grid() { return css("--grid") || "#ecebe7"; },
  get accent() { return css("--accent") || "#184f95"; }
};

// All data colours live in palette.js (fix.md ②). The old `categorical` and `facetColor` constants are gone:
// colour now follows a role (server, returner, pressure, neutral), and gender is a shape, not a colour.
export * as palette from "./palette.js";
export { role, player, sigMark, genderMark, genderLabel } from "./palette.js";

export const font = {
  get family() { return css("--font") || "Georgia, serif"; },
  small: 11,
  label: 12,
  body: 14
};

export const size = {
  minWidth: 320,
  margin: { top: 16, right: 16, bottom: 44, left: 52 },
  compactMargin: { top: 4, right: 4, bottom: 4, left: 4 }
};

// Cells with n < MASK_N are drawn with a hatch instead of being dropped (CLAUDE.md).
export const MASK_N = 30;
export const MASKED_PATTERN_ID = "masked-hatch";

/** Adds the diagonal hatch pattern used for masked (n < 30) cells; idempotent per SVG. */
export function addMaskedPattern(svg) {
  if (svg.select(`#${MASKED_PATTERN_ID}`).size()) return `url(#${MASKED_PATTERN_ID})`;
  const pattern = svg.append("defs").append("pattern")
    .attr("id", MASKED_PATTERN_ID).attr("width", 6).attr("height", 6)
    .attr("patternUnits", "userSpaceOnUse").attr("patternTransform", "rotate(45)");
  pattern.append("rect").attr("width", 6).attr("height", 6).attr("fill", color.surface);
  pattern.append("line").attr("x1", 0).attr("y1", 0).attr("x2", 0).attr("y2", 6)
    .attr("stroke", color.ink3).attr("stroke-width", 1.5);
  return `url(#${MASKED_PATTERN_ID})`;
}

/** Large diagonal "MOCK" text behind the marks, so mock data is never mistaken for results. */
export function addMockWatermark(svg, width, height) {
  svg.append("text")
    .attr("class", "mock-watermark")
    .attr("x", width / 2).attr("y", height / 2)
    .attr("text-anchor", "middle").attr("dominant-baseline", "middle")
    .attr("transform", `rotate(-18 ${width / 2} ${height / 2})`)
    .attr("font-size", Math.max(36, Math.min(width, height) / 3))
    .text("MOCK");
}
