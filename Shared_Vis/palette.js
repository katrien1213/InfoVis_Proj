// The book's one colour source (fix.md ②). Every chart reads colours from here (via theme.palette or a
// direct import); chart files must not contain hex literals (tests/test_palette_usage.py enforces it).
//
// Encoding rules, the same in every figure:
//   server = blue, returner = orange, break point / pressure = orange-red, neutral comparison = grey;
//   gender is never a colour: men = filled circle, women = hollow circle (or separate facets);
//   significant = filled mark, not significant = hollow mark;
//   Sinner and Alcaraz (prologue, Chapter 5) have their own two colours, used nowhere else.
//
// Validated with the dataviz validator (src/palette_check.mjs, light surface #fdfdfb, all pairs):
//   role + player hues pass CVD separation (worst ΔE 10.0 deutan, target ≥ 8) and the normal-vision floor
//   (worst ΔE 17.5); returner orange vs pressure orange-red: ΔE 19.0 deutan, 20.7 tritan.
//   WARN: returner orange has 2.2:1 contrast with the page, so orange marks always carry a text label or tooltip.
// No DOM access at import time, so Node can import this file for the check.

export const role = {
  server: "#2a78d6",
  returner: "#e69f00",
  pressure: "#c8411b",     // break points and other pressure points
  neutral: "#8a8983",      // comparison group, "other points", reference lines
  neutralLight: "#c9c7c0", // pooled / secondary rows that should recede
  accent: "#3d4955"        // neutral emphasis (dark slate): highlights without implying a role
};

export const player = {
  "Jannik Sinner": "#009e73",
  "Carlos Alcaraz": "#9c4f96"
};

// Diverging scales run from the neutral accent through a warm grey midpoint to the pressure colour, so
// "more on break points" always reads as orange-red and nothing borrows the server/returner hues.
export const diverging = { low: role.accent, mid: "#f4f3ef", high: role.pressure };

// Single-hue sequential ramp (server blue), for densities.
export const sequential = { low: "#eaf2fb", high: "#08519c" };

// Identity colours for shot types (Appendix A4 and the 3.2 Sankey nodes). Paired light/dark steps keep
// forehand vs backhand of the same family together. Used only where the categories are shot types.
export const shotType = {
  "FH drive": "#2166ac", "BH drive": "#92c5de", "FH slice": "#1b7837", "BH slice": "#a6dba0",
  "Volley": "#762a83", "Half-volley": "#9970ab", "Swinging volley": "#c2a5cf", "Overhead": "#5e3c99",
  "Drop shot": "#e66101", "Lob": "#fdb863"
};

// Shot classes in the 3.2 sequence Sankey; outcomes use ink greys and the pressure colour for errors.
export const shotClass = {
  FH: shotType["FH drive"], BH: shotType["BH drive"], Slice: shotType["FH slice"], Net: shotType.Volley,
  "Drop/lob/other": shotType.Lob, Winner: "#1c1c1a", "Forced error": role.neutral, "Unforced error": role.pressure
};

// Court surface tones for the Chapter 5 board (not data colours).
export const board = { light: "#ebe8e1", dark: "#b7b2a6", edge: "#8f8a7e", ball: "#1a1a19" };

/** Fill and stroke for a mark that is filled when significant and hollow otherwise. */
export const sigMark = (significant, colour, surface = "#fdfdfb") =>
  ({ fill: significant ? colour : surface, stroke: colour });

/** Gender as shape, never colour: men filled, women hollow. */
export const genderMark = (gender, colour, surface = "#fdfdfb") =>
  ({ fill: gender === "W" ? surface : colour, stroke: colour });

export const genderLabel = { M: "Men", W: "Women" };
