// Tennis court drawn to real dimensions (metres, ITF).
//
// Coordinate convention (verified against Hawk-Eye in S3, Data/interim/figures/he_coords_check.png):
// x along the court length with the net at x = 0 and baselines at ±11.885; y across the
// court with the centre line at y = 0 and singles sidelines at ±4.115. Normalised Hawk-Eye
// shots (S3) put the hitter at x < 0 hitting toward +x, with +y on the hitter's left.

export const COURT = {
  halfLength: 11.885,      // net to baseline (rounded to 11.89 m in CLAUDE.md)
  serviceLine: 6.40,       // net to service line
  singlesHalfWidth: 4.115, // singles width 8.23 m
  doublesHalfWidth: 5.485, // doubles width 10.97 m
  netHeightCentre: 0.914,
  netHeightPost: 1.07
};

/**
 * Draws court lines into a d3 group. sx maps court x (length), sy maps court y (width).
 * half: true draws only the far half (x >= 0), which is how most landing charts read.
 * orientation: "horizontal" (default) puts court x on the screen's x axis;
 * "vertical" puts court x on the screen's y axis (sx then returns screen y, sy screen x),
 * e.g. net at the bottom and baseline at the top, as seen from behind the hitter.
 */
export function drawCourt(g, sx, sy, { half = false, doubles = true, orientation = "horizontal" } = {}) {
  const { halfLength: L, serviceLine: S, singlesHalfWidth: W, doublesHalfWidth: D } = COURT;
  const x0 = half ? 0 : -L;
  const outer = doubles ? D : W;
  const lines = [
    // baselines and sidelines
    [x0, -outer, L, -outer], [x0, outer, L, outer], [L, -outer, L, outer],
    [x0, -W, L, -W], [x0, W, L, W],
    // service lines and centre service line
    [S, -W, S, W], [0, 0, S, 0]
  ];
  if (!half) lines.push([-L, -outer, -L, outer], [-S, -W, -S, W], [-S, 0, 0, 0]);

  // Court point -> screen [x, y] for either orientation.
  const pt = orientation === "vertical" ? (cx, cy) => [sy(cy), sx(cx)] : (cx, cy) => [sx(cx), sy(cy)];
  const seg = (sel, a, b) => sel
    .attr("x1", d => pt(...a(d))[0]).attr("y1", d => pt(...a(d))[1])
    .attr("x2", d => pt(...b(d))[0]).attr("y2", d => pt(...b(d))[1]);

  const court = g.append("g").attr("class", "court");
  seg(court.selectAll("line.court-line").data(lines).join("line").attr("class", "court-line"),
    d => [d[0], d[1]], d => [d[2], d[3]]);
  seg(court.append("line").datum(null).attr("class", "court-net"),
    () => [0, -outer - 0.4], () => [0, outer + 0.4]);
  return court;
}
