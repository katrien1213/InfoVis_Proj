// Intro panels 0.1–0.3: scoreboard, win-probability curve, leverage bubbles.
// Each make*() builds its DOM once and returns update(k): a pure redraw from the slider position k
// (0 = before the first point, N = after the last). Nothing accumulates between calls, so dragging
// 0 → N → 0 leaves every panel exactly as a direct jump would (tablecontent.md check).

import { append, surname, uniqueId, dur, pointsByPlayer, scoreLine, METHOD_LABEL } from "./intro_util.js";
import { pct, num } from "../Shared_Vis/format.js";

const esc = v => String(v).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const pp = v => `${(v * 100).toFixed(1)} pp`;
// Zero-length "transitions" are applied at once, so the print page and the self-check never see a half-drawn state.
const tr = (sel, ms) => ms ? sel.interrupt().transition().duration(ms) : sel.interrupt();

/* ---------- 0.1 Scoreboard ---------- */

export function makeScoreboard(parent, X) {
  const { data, players, colour } = X;
  const N = data.points.length;
  const root = append(parent, "div", "intro-scoreboard");
  const big = append(root, "div", "intro-big");
  const bigNum = {};
  for (const p of players) {
    const cell = append(big, "div", "intro-big-cell");
    append(cell, "div", "intro-big-name", surname(p)).style.color = colour(p);
    bigNum[p] = append(cell, "div", "intro-big-num", "0");
    append(cell, "div", "intro-big-unit", "points won");
  }
  const table = append(root, "table", "intro-score-table");
  const status = append(root, "p", "intro-status");
  const final = append(root, "div", "intro-final");
  append(final, "p", "intro-final-score", data.summary.final_text);
  append(final, "p", "intro-final-line", data.summary.final_line);
  final.style.opacity = 0;

  function update(k) {
    const won = k ? data.points[k - 1].won_so_far : Object.fromEntries(players.map(p => [p, 0]));
    players.forEach(p => { bigNum[p].textContent = num(won[p]); });
    const done = data.sets.filter(s => s.last <= k);
    const next = k < N ? data.points[k] : null;
    const pts = next ? pointsByPlayer(next, players) : null;
    const head = `<tr><th></th>${done.map(s => `<th>Set ${s.set}</th>`).join("")}${next ? `<th>Set ${next.set}</th><th>${next.tiebreak ? "Tiebreak" : "Game"}</th>` : ""}</tr>`;
    const rows = players.map(p => {
      const sets = done.map(s => {
        const g = s.games[p];
        // Tiebreak score shown Sackmann style: the set loser's points, on the loser's row.
        const tb = s.tiebreak && s.winner !== p ? `<sup>${s.tiebreak_loser_points}</sup>` : "";
        return `<td class="${s.winner === p ? "won" : ""}">${g}${tb}</td>`;
      }).join("");
      const serving = next?.server === p ? `<span class="intro-serve-dot" title="serving" style="background:${colour(p)}"></span>` : "";
      const cur = next ? `<td>${next.games_before[p]}</td><td class="pts">${esc(pts[p])}</td>` : "";
      return `<tr><th scope="row"><span style="color:${colour(p)}">${esc(surname(p))}</span>${serving}</th>${sets}${cur}</tr>`;
    }).join("");
    table.innerHTML = `<thead>${head}</thead><tbody>${rows}</tbody>`;

    const cp = next?.championship_point_for;
    status.textContent = k === 0 ? `Before the first point · ${surname(next.server)} to serve`
      : k === N ? `Match over after ${N} points`
      : `After point ${k} of ${N}${cp ? ` · next: championship point for ${surname(cp)}` : ""}`;
    const f = X.d3.select(final).interrupt();
    if (k === N) f.transition().duration(dur(700)).style("opacity", 1); else f.style("opacity", 0);
  }
  return { update };
}

/* ---------- 0.2 Win-probability curve ---------- */

export function makeCurve(parent, X) {
  const { d3, theme, tooltip, data, players, colour, state, cfg } = X;
  const [S, A] = players;
  const N = data.points.length;
  const row = append(parent, "div", "intro-panel-row");
  const box = append(row, "div", "intro-panel-plot");
  const aside = append(row, "div", "intro-aside");

  const m = X.margin, W = X.plotW, H = cfg.curveHeight;
  const iw = W - m.left - m.right, ih = H - m.top - m.bottom;
  const x = X.x, y = d3.scaleLinear([0, 1], [ih, 0]);
  const svg = d3.select(box).append("svg").attr("viewBox", `0 0 ${W} ${H}`).attr("role", "img")
    .attr("aria-label", `Probability that ${S} wins the match after each point`);
  const g = svg.append("g").attr("transform", `translate(${m.left},${m.top})`);

  setBands(g, X, ih, true);
  g.append("g").attr("transform", `translate(0,${ih})`).call(d3.axisBottom(x).ticks(Math.min(10, iw / 70)).tickSizeOuter(0))
    .call(a => a.append("text").attr("x", iw).attr("y", 28).attr("text-anchor", "end").attr("fill", theme.color.ink2).text("Point number"));
  g.append("g").call(d3.axisLeft(y).tickValues([0, 0.25, 0.5, 0.75, 1]).tickFormat(v => pct(v)).tickSizeOuter(0))
    .call(a => a.append("text").attr("transform", "rotate(-90)").attr("x", -ih / 2).attr("y", -36).attr("text-anchor", "middle")
      .attr("fill", theme.color.ink2).text(`P(${surname(S)} wins match)`));
  g.append("line").attr("x1", 0).attr("x2", iw).attr("y1", y(0.5)).attr("y2", y(0.5))
    .attr("stroke", theme.color.ink3).attr("stroke-dasharray", "3 3");

  const clipId = uniqueId("intro-played");
  const clipRect = svg.append("defs").append("clipPath").attr("id", clipId).append("rect")
    .attr("x", -2).attr("y", -m.top).attr("height", H);
  const area = side => d3.area().x((d, i) => x(i)).y0(y(0.5)).y1(d => y(side > 0 ? Math.max(d, 0.5) : Math.min(d, 0.5)));
  const line = d3.line().x((d, i) => x(i)).y(d => y(d));
  const up = g.append("path").attr("fill", colour(S)).attr("fill-opacity", 0.25).attr("clip-path", `url(#${clipId})`);
  const down = g.append("path").attr("fill", colour(A)).attr("fill-opacity", 0.25).attr("clip-path", `url(#${clipId})`);
  const future = g.append("path").attr("fill", "none").attr("stroke", theme.color.ink3).attr("stroke-opacity", 0.45).attr("stroke-width", 1.2);
  const played = g.append("path").attr("fill", "none").attr("stroke", theme.color.ink).attr("stroke-width", 1.6).attr("clip-path", `url(#${clipId})`);

  // Championship points: fixed marks at the state before each one (peak probability for the player holding it).
  const cps = data.summary.championship_points;
  const cpG = g.append("g");
  const cpDots = cpG.selectAll("circle").data(cps).join("circle").attr("r", 3.5)
    .attr("fill", theme.color.surface).attr("stroke", d => colour(d.player)).attr("stroke-width", 1.8);
  const cpGroups = d3.groups(cps, d => d.player);
  // Labels sit in empty space on the far side of 50% from their dots (Sinner's dots are near 100%, Alcaraz's near 0%),
  // joined by a leader line, so they never cover the curve or the cursor label.
  const labelY = pl => y(pl === S ? cfg.cpLabelAt[0] : cfg.cpLabelAt[1]);
  const cpLeaders = cpG.selectAll("line").data(cpGroups).join("line").attr("stroke", ([p]) => colour(p)).attr("stroke-width", 0.8);
  const cpLabels = cpG.selectAll("text").data(cpGroups).join("text").attr("font-size", 11).attr("text-anchor", "end")
    .attr("fill", ([p]) => colour(p)).attr("stroke", theme.color.surface).attr("stroke-width", 3).attr("paint-order", "stroke");

  const cursor = g.append("g").attr("pointer-events", "none");
  cursor.append("line").attr("y1", 0).attr("y2", ih).attr("stroke", theme.color.ink).attr("stroke-width", 1);
  const cursorDot = cursor.append("circle").attr("r", 4).attr("fill", theme.color.ink);
  const cursorText = cursor.append("text").attr("font-size", 12).attr("font-weight", 600)
    .attr("stroke", theme.color.surface).attr("stroke-width", 3).attr("paint-order", "stroke");

  // Hover anywhere on the curve: read the probability at that point; click to move the slider there.
  g.append("rect").attr("width", iw).attr("height", ih).attr("fill", "transparent").style("cursor", "pointer")
    .on("mousemove", event => {
      const k = Math.max(0, Math.min(N, Math.round(x.invert(d3.pointer(event)[0]))));
      const p = data.prob[state.input][k];
      tooltip.show(event, k ? `After point ${k}` : "Before the first point",
        [[`P(${surname(S)} wins)`, pct(p, 1)], [`P(${surname(A)} wins)`, pct(1 - p, 1)], ["Model input", data.meta.input_labels[state.input]]]);
    })
    .on("mouseleave", tooltip.hide)
    .on("click", event => X.setK(Math.round(x.invert(d3.pointer(event)[0]))));

  function drawSeries(ms) {
    const p = data.prob[state.input];
    tr(up, ms).attr("d", area(1)(p));
    tr(down, ms).attr("d", area(-1)(p));
    tr(future, ms).attr("d", line(p));
    tr(played, ms).attr("d", line(p));
    tr(cpDots, ms).attr("cx", d => x(d.n - 1)).attr("cy", d => y(d.p_before[state.input]));
    tr(cpLabels.text(([pl, rows]) => cpText(pl, rows)), ms)
      .attr("x", ([, rows]) => x(rows[0].n - 1) - 4).attr("y", ([pl]) => labelY(pl) + 4);
    tr(cpLeaders, ms).attr("x1", ([, rows]) => x(rows[0].n - 1)).attr("x2", ([, rows]) => x(rows[0].n - 1))
      .attr("y1", ([, rows]) => y(rows[0].p_before[state.input])).attr("y2", ([pl]) => labelY(pl));
    future.attr("display", state.reveal ? null : "none");
  }
  function cpText(pl, rows) {
    const peak = d3.max(rows, r => pl === S ? r.p_before[state.input] : 1 - r.p_before[state.input]);
    // A single championship point gets the short form so the label stays clear of the other player's marks.
    const lead = rows.length > 1 ? `${rows.length} championship points: ` : "";
    return `${lead}${surname(pl)} ${pct(peak, 1)} to win`;
  }

  function update(k) {
    const p = data.prob[state.input][k];
    clipRect.attr("width", x(k) + 2);
    cursor.attr("transform", `translate(${x(k)},0)`);
    cursorDot.attr("cy", y(p));
    const fav = p >= 0.5 ? S : A;
    // Label beside the dot, inside the plot (above it unless the dot is near the top).
    cursorText.text(`${surname(fav)} ${pct(p >= 0.5 ? p : 1 - p)}`).attr("fill", colour(fav))
      .attr("y", y(p) < 24 ? y(p) + 18 : y(p) - 10).attr("x", x(k) > iw - 70 ? -6 : 6)
      .attr("text-anchor", x(k) > iw - 70 ? "end" : "start");
    const inp = data.meta.inputs;
    aside.innerHTML = `<div class="intro-aside-k">${k ? `After point ${k}` : "Before the first point"}</div>
      <div class="intro-aside-big" style="color:${colour(fav)}">${esc(surname(fav))} ${pct(p >= 0.5 ? p : 1 - p, 1)}</div>
      <div class="intro-aside-note">to win the match. Model input (${esc(data.meta.input_labels[state.input])}): serve points won —
      ${players.map(pl => `${esc(surname(pl))} ${pct(inp[pl][state.input].p, 1)} (n = ${num(inp[pl][state.input].points)})`).join(", ")}.</div>`;
  }
  return {
    update,
    redraw: ms => { drawSeries(ms); update(state.k); },
    // Plot group and scales, so Figure 5.3 can draw its layers on the same axes.
    g, x, y, iw, ih
  };
}

/* ---------- 0.3 Leverage bubbles ---------- */

export function makeBubbles(parent, X) {
  const { d3, theme, tooltip, data, players, colour, state, cfg } = X;
  const [S, A] = players;
  const N = data.points.length;
  const row = append(parent, "div", "intro-panel-row");
  const box = append(row, "div", "intro-panel-plot");
  const aside = append(row, "div", "intro-aside");

  const m = { ...X.margin, top: 8 }, W = X.plotW, H = cfg.bubbleHeight;
  const iw = W - m.left - m.right, ih = H - m.top - m.bottom;
  const x = X.x;
  const svg = d3.select(box).append("svg").attr("viewBox", `0 0 ${W} ${H}`).attr("role", "img")
    .attr("aria-label", "Every point as a bubble sized by how much it could change the match");
  const g = svg.append("g").attr("transform", `translate(${m.left},${m.top})`);
  setBands(g, X, ih, false);
  g.append("g").attr("transform", `translate(0,${ih})`).call(d3.axisBottom(x).ticks(Math.min(10, iw / 70)).tickSizeOuter(0))
    .call(a => a.append("text").attr("x", iw).attr("y", 28).attr("text-anchor", "end").attr("fill", theme.color.ink2).text("Point number"));

  // Layouts depend on the model input and the size toggle; each is simulated once (d3-force is deterministic).
  const layouts = new Map();
  const rMax = Math.max(4, Math.min(10, iw / 85));
  function layout() {
    const key = `${state.input}|${state.sized}`;
    if (layouts.has(key)) return layouts.get(key);
    const lev = data.points.map(p => p[`lev_${state.input}`]);
    const r = d3.scaleSqrt([0, d3.max(lev)], [0, rMax]);  // area ∝ leverage
    const rEq = r(d3.mean(lev));
    const nodes = data.points.map((p, i) => ({ n: p.n, r: state.sized ? Math.max(0.8, r(lev[i])) : rEq, x: x(p.n), y: ih / 2 }));
    const sim = d3.forceSimulation(nodes)
      .force("x", d3.forceX(d => x(d.n)).strength(1))
      .force("y", d3.forceY(ih / 2).strength(0.05))
      .force("collide", d3.forceCollide(d => d.r + 0.3).iterations(2)).stop();
    for (let i = 0; i < 220; i++) sim.tick();
    const out = new Map(nodes.map(d => [d.n, { x: d.x, y: Math.max(d.r, Math.min(ih - d.r, d.y)), r: d.r }]));
    layouts.set(key, out);
    return out;
  }

  const cursor = g.append("line").attr("y1", 0).attr("y2", ih).attr("stroke", theme.color.ink).attr("pointer-events", "none");
  const circles = g.append("g").selectAll("circle").data(data.points, d => d.n).join("circle")
    .attr("stroke-width", 0.8).style("cursor", "pointer")
    .on("mouseenter", (event, d) => tooltip.show(event, `Point ${d.n}`, [
      ["Score before", scoreLine(d, players)], ["Server", surname(d.server)], ["Won by", surname(d.winner)],
      ["Rally length", d.rally === null ? "not coded" : `${d.rally} shot${d.rally === 1 ? "" : "s"}`],
      ["How it ended", METHOD_LABEL[d.method] ?? d.method], ["Leverage", pp(d[`lev_${state.input}`])]]))
    .on("mousemove", tooltip.move).on("mouseleave", tooltip.hide)
    .on("click", (event, d) => X.setK(d.n));

  function place(ms) {
    const L = layout();
    tr(circles, ms).attr("cx", d => L.get(d.n).x).attr("cy", d => L.get(d.n).y).attr("r", d => L.get(d.n).r);
  }

  function update(k) {
    cursor.attr("x1", x(k)).attr("x2", x(k));
    circles.attr("fill", d => d.n <= k ? colour(d.winner) : "none")
      .attr("fill-opacity", 0.85)
      .attr("stroke", d => d.n <= k ? theme.color.surface : theme.color.ink3);
    const key = `lev_${state.input}`;
    const playedPts = data.points.slice(0, k);
    const sum = pl => d3.sum(playedPts, p => p.winner === pl ? p[key] : 0);
    const top10 = data.points.slice().sort((a, b) => b[key] - a[key]).slice(0, 10).filter(p => p.n <= k);
    const cnt = pl => top10.filter(p => p.winner === pl).length;
    aside.innerHTML = `<div class="intro-aside-k">Leverage won, points 1–${k}</div>
      ${players.map(pl => `<div class="intro-aside-row"><span style="color:${colour(pl)}">${esc(surname(pl))}</span><b>${(sum(pl) * 100).toFixed(0)} pp</b></div>`).join("")}
      <div class="intro-aside-k" style="margin-top:8px">10 biggest points of the match: ${top10.length} played</div>
      ${players.map(pl => `<div class="intro-aside-row"><span style="color:${colour(pl)}">${esc(surname(pl))}</span><b>${cnt(pl)} won</b></div>`).join("")}`;
  }
  return {
    update,
    redraw: ms => { place(ms); update(state.k); }
  };
}

/** Light background band per set, aligned with the shared x scale. */
function setBands(g, X, ih, labels) {
  const { data, x, theme } = X;
  data.sets.forEach((s, i) => {
    if (i % 2) g.append("rect").attr("x", x(s.first - 1)).attr("width", x(s.last) - x(s.first - 1)).attr("height", ih).attr("fill", theme.color.grid);
    if (labels) g.append("text").attr("x", (x(s.first - 1) + x(s.last)) / 2).attr("y", -8).attr("text-anchor", "middle")
      .attr("font-size", 11).attr("fill", theme.color.ink3).text(`Set ${s.set}`);
  });
}
