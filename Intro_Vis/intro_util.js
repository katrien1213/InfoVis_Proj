// Small helpers shared by the Intro modules (not a chart; no meta/render).

export function append(parent, tag, className, text) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text !== undefined) el.textContent = text;
  parent.append(el);
  return el;
}

export function button(parent, label, onClick, className = "filter-button") {
  const b = append(parent, "button", className, label);
  b.type = "button";
  b.addEventListener("click", onClick);
  return b;
}

/** A row of mutually exclusive buttons; returns a setter that marks the active value. */
export function segmented(parent, label, options, current, onChange) {
  const row = append(parent, "div", "filter-row intro-seg");
  if (label) append(row, "span", "intro-seg-label", label);
  const buttons = options.map(([value, text]) => {
    const b = button(row, text, () => { mark(value); onChange(value); });
    b.dataset.value = String(value);
    return b;
  });
  const mark = value => buttons.forEach(b => b.setAttribute("aria-pressed", String(b.dataset.value === String(value))));
  mark(current);
  return mark;
}

export const surname = name => String(name).split(" ").slice(-1)[0];

let uid = 0;
/** Unique ids for clipPaths and markers: several figures can live on one page (print view). */
export const uniqueId = prefix => `${prefix}-${++uid}`;

/** Transition length, 0 when the reader asked the system for reduced motion. */
export const reducedMotion = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
export const dur = ms => reducedMotion() ? 0 : ms;

const GAME = { "0": 0, "15": 1, "30": 2, "40": 3, "AD": 4 };

/** Deuce court when an even number of points has been played in the game (same rule as src/ch2_serve_minimax.py). */
export function sideFromScore(pointsBefore, tiebreak) {
  const [a, b] = pointsBefore.split("-");
  const n = tiebreak ? Number(a) + Number(b) : GAME[a] + GAME[b];
  return n % 2 === 0 ? "deuce" : "ad";
}

/** Points of each player before a point: MCP `points_before` is server first. */
export function pointsByPlayer(point, players) {
  const [a, b] = point.points_before.split("-");
  const [s, o] = point.server === players[0] ? players : [players[1], players[0]];
  return { [s]: a, [o]: b };
}

/** "Set 2, games 3-1, 30-15 (Sinner serving)" — games and points listed Sinner first. */
export function scoreLine(point, players) {
  const p = pointsByPlayer(point, players);
  const [x, y] = players;
  return `Set ${point.set}, games ${point.games_before[x]}-${point.games_before[y]}, ` +
    `${point.tiebreak ? "tiebreak " : ""}${p[x]}-${p[y]} (${surname(x)}-${surname(y)})`;
}

/** Wald–Wolfowitz runs test on a T/Wide sequence, as runs_z in src/ch2_serve_minimax.py (z > 0 = switches often). */
export function runsZ(seq) {
  const n1 = seq.filter(s => s === "T").length, n = seq.length, n2 = n - n1;
  const switches = seq.slice(1).filter((s, i) => s !== seq[i]).length;
  if (!n1 || !n2) return { n, n_T: n1, n_Wide: n2, switches, expected: null, z: null };
  const eRuns = 1 + 2 * n1 * n2 / n;
  const v = 2 * n1 * n2 * (2 * n1 * n2 - n) / (n * n * (n - 1));
  return { n, n_T: n1, n_Wide: n2, switches, expected: eRuns - 1, z: v > 0 ? (switches + 1 - eRuns) / Math.sqrt(v) : null };
}

export const METHOD_LABEL = { ace: "Ace", serve_winner: "Serve not returned", winner: "Winner", forced_error: "Forced error",
  unforced_error: "Unforced error", double_fault: "Double fault", not_coded: "Not coded" };
