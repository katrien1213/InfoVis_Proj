// Intro panel 0.4: championship-point replay on a schematic court.
// MCP records direction and depth codes, not coordinates, so positions are drawn from the codes:
//   serve: wide / body / T inside the deuce or ad box;
//   rally shot direction 1/2/3 = to a right-hander's forehand side / middle / backhand side (both players are right-handed);
//   depth 7/8/9 = shallow / deep / very deep (mostly coded on returns only; missing -> middle depth).
// The server is always drawn at the bottom, so shots by the server go up and the returner's come down.

import { append, button, surname, uniqueId, sideFromScore, reducedMotion } from "./intro_util.js";

// Schematic court in its own units (not to scale): singles court 120 wide x 280 long, net at y = 160.
const C = { left: 40, right: 160, top: 20, bottom: 300, net: 160, service: 75, W: 200, H: 320 };
const DEPTH = { "7": 52, "8": 92, "9": 124 };          // distance from the net
const LANE = { "1": -40, "2": 0, "3": 40 };            // offset from the centre line, receiver's forehand = negative
const SERVE_X = { wide: 52, body: 30, T: 8 };          // distance from the centre line inside the service box
const SHOT_WORD = { groundstroke: "groundstroke", slice: "slice", volley: "volley", drop: "drop shot", lob: "lob",
  overhead: "overhead", swinging_volley: "swinging volley", half_volley: "half volley", trick: "trick shot", serve: "serve" };
const DIR_WORD = { "1": "to the forehand side", "2": "down the middle", "3": "to the backhand side" };
const OUTCOME_WORD = { winner: "winner", ace: "ace", forced: "forced error", unforced: "unforced error", fault: "fault", double_fault: "double fault" };

export function makeReplay(parent, X) {
  const { d3, data, colour, cfg } = X;
  const cps = data.summary.championship_points;
  const cpByN = new Map(cps.map((c, i) => [c.n, { ...c, index: i }]));
  const root = append(parent, "div", "intro-replay");
  let timer = null, current = null, j = 0;

  function stop() { timer?.stop(); timer = null; }

  function update(k) {
    // The replay belongs to the point just played (k = n): the reader has seen how it ended.
    const cp = cpByN.get(k);
    if (cp?.n === current?.n) return;
    stop();
    current = cp ?? null;
    root.replaceChildren();
    if (!cp) {
      append(root, "p", "intro-replay-hint",
        "Stop on a championship point (buttons above) to replay its rally on a schematic court.");
      return;
    }
    const point = data.points[cp.n - 1];
    const shots = point.shots;
    const holder = cps.filter(c => c.player === cp.player);
    const which = holder.length > 1 ? ` ${holder.indexOf(holder.find(c => c.n === cp.n)) + 1} of ${holder.length}` : "";
    append(root, "p", "intro-replay-title",
      `Championship point${which} for ${surname(cp.player)} · point ${cp.n} · ${cp.saved ? "saved" : "converted"}`);
    if (!shots.length) { append(root, "p", "intro-replay-hint", "No shot codes for this point."); return; }

    const svg = d3.select(root).append("svg").attr("viewBox", `0 0 ${C.W} ${C.H}`).attr("class", "intro-court")
      .attr("role", "img").attr("aria-label", `Schematic replay of point ${cp.n}`);
    const markers = arrowMarkers(svg, X);
    drawCourt(svg, X);
    const side = sideFromScore(point.points_before, point.tiebreak);
    const full = Object.fromEntries(X.players.map(p => [surname(p), p]));
    const path = shotPath(shots, side).map(d => ({ ...d, hitterFull: full[d.hitter] }));
    const lines = svg.append("g");
    const caption = append(root, "p", "intro-replay-caption");

    const controls = append(root, "div", "intro-replay-controls");
    const slider = append(controls, "input");
    Object.assign(slider, { type: "range", min: 1, max: shots.length, step: 1, value: shots.length });
    slider.setAttribute("aria-label", "Shot in the rally");
    const play = button(controls, "Play rally", () => playRally());
    if (reducedMotion() || X.isStatic) play.disabled = true;
    slider.addEventListener("input", () => { stop(); draw(Number(slider.value)); });
    append(root, "p", "intro-replay-foot", "schematic: MCP records direction and depth codes, not coordinates");

    function draw(upTo) {
      j = upTo;
      slider.value = upTo;
      const segs = path.slice(0, upTo);
      lines.selectAll("g.shot").data(segs, (d, i) => i).join(enter => {
        const s = enter.append("g").attr("class", "shot");
        s.append("line").attr("stroke-width", 2);
        s.append("circle").attr("r", 3.5);
        s.append("text").attr("font-size", 10).attr("dy", "0.35em");
        return s;
      }).each(function (d, i) {
        const s = d3.select(this), last = i === upTo - 1;
        const c = colour(d.hitterFull);
        s.attr("opacity", last ? 1 : 0.35);
        s.select("line").attr("x1", d.from[0]).attr("y1", d.from[1]).attr("x2", d.to[0]).attr("y2", d.to[1])
          .attr("stroke", c).attr("stroke-dasharray", d.miss ? "4 3" : null).attr("marker-end", `url(#${markers[d.hitterFull]})`);
        s.select("circle").attr("cx", d.to[0]).attr("cy", d.to[1]).attr("fill", d.miss ? "none" : c).attr("stroke", c);
        s.select("text").attr("x", d.to[0] + (d.to[0] > 100 ? -8 : 8)).attr("y", d.to[1])
          .attr("text-anchor", d.to[0] > 100 ? "end" : "start").attr("fill", c)
          .text(last && d.end ? OUTCOME_WORD[d.end] : String(i + 1));
      });
      const d = path[upTo - 1];
      caption.textContent = `Shot ${upTo} of ${shots.length} · ${d.hitter} · ${describe(d.shot)}` +
        (d.end ? ` · ${OUTCOME_WORD[d.end]}` : "");
    }

    function playRally() {
      stop();
      let i = j >= shots.length ? 1 : j + 1;
      draw(i);
      timer = d3.interval(() => {
        if (i >= shots.length) return stop();
        draw(++i);
      }, cfg.rallyMs);
    }

    draw(shots.length);
  }
  return { update, stop };
}

/** Screen segments for each shot (court units). */
function shotPath(shots, side) {
  const server = shots[0][0];
  const sign = side === "deuce" ? 1 : -1;                        // deuce: server stands right of centre (bottom end)
  let from = [100 + sign * 14, C.bottom + 6];
  const out = [];
  for (const shot of shots) {
    const [hitter, , , category, , direction, depth, outcome] = shot;
    const up = hitter === server;                                 // server's shots go to the top half
    let to;
    if (category === "serve") {
      // Serve lands cross-court in the top half: deuce -> screen-left box, ad -> screen-right box.
      to = [100 - sign * (SERVE_X[direction] ?? 30), C.net - C.service + 14];
      if (outcome === "fault" || outcome === "double_fault") to = [to[0], C.net - C.service - 8];
    } else {
      // The receiver at the top faces down, so their forehand side is screen left; at the bottom it is screen right.
      const lane = LANE[direction] ?? 0;
      const dist = DEPTH[depth] ?? DEPTH["8"];
      to = [100 + (up ? lane : -lane), up ? C.net - dist : C.net + dist];
    }
    const miss = ["fault", "double_fault", "forced", "unforced"].includes(outcome);
    out.push({ from, to, hitter, hitterFull: null, shot, miss, end: outcome === "in_play" ? null : outcome });
    // The next hitter plays the ball from a little behind where it bounced.
    from = category === "serve" && miss ? [100 + sign * 14, C.bottom + 6] : [to[0], to[1] + (up ? -16 : 16)];
  }
  return out;
}

function describe(shot) {
  const [, , serveNo, category, wing, direction] = shot;
  if (category === "serve") return `${serveNo === 1 ? "first" : "second"} serve, ${direction ?? "direction not coded"}`;
  const w = wing === "fh" ? "forehand " : wing === "bh" ? "backhand " : "";
  return `${w}${SHOT_WORD[category] ?? category} ${DIR_WORD[direction] ?? ""}`.trim();
}

function drawCourt(svg, X) {
  const { theme } = X;
  const g = svg.append("g").attr("stroke", theme.color.ink3).attr("fill", "none").attr("stroke-width", 1);
  g.append("rect").attr("x", C.left).attr("y", C.top).attr("width", C.right - C.left).attr("height", C.bottom - C.top)
    .attr("fill", theme.color.grid);
  for (const y of [C.net - C.service, C.net + C.service]) g.append("line").attr("x1", C.left).attr("x2", C.right).attr("y1", y).attr("y2", y);
  g.append("line").attr("x1", 100).attr("x2", 100).attr("y1", C.net - C.service).attr("y2", C.net + C.service);
  g.append("line").attr("x1", C.left - 8).attr("x2", C.right + 8).attr("y1", C.net).attr("y2", C.net)
    .attr("stroke", theme.color.ink).attr("stroke-width", 2);
}

function arrowMarkers(svg, X) {
  const defs = svg.append("defs");
  const ids = {};
  for (const p of X.players) {
    ids[p] = uniqueId("intro-arrow");
    defs.append("marker").attr("id", ids[p]).attr("viewBox", "0 -4 8 8").attr("refX", 8).attr("markerWidth", 6)
      .attr("markerHeight", 6).attr("orient", "auto").append("path").attr("d", "M0,-4L8,0L0,4").attr("fill", X.colour(p));
  }
  return ids;
}
