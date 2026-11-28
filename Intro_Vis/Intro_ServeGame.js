// Intro game: guess Sinner's first serve (T or Wide), 20 rounds, then compare the reader's own
// switching pattern with professional servers (runs-test z of Figure 1.1).
// The reader's guesses live only in this closure; nothing is stored (CLAUDE.md: no localStorage).

import { append, button, surname, runsZ, scoreLine } from "./intro_util.js";
import { pct } from "../Shared_Vis/format.js";

export function renderServeGame(parent, X) {
  const { d3, theme, data, players, cfg } = X;
  const S = players[0];
  const serves = data.game.serves;
  const court = data.meta.game.court;
  const root = append(parent, "section", "intro-game");
  append(root, "h3", "intro-game-title", `Your turn: read ${surname(S)}'s serve`);
  append(root, "p", "intro-game-lead",
    `${serves.length} of ${surname(S)}'s first serves to the ${court} court in this final, in order (T or Wide only; faults included). ` +
    "For each one, guess where it went.");
  const body = append(root, "div");
  start();

  function start() {
    const guesses = [];
    body.replaceChildren();
    const card = append(body, "div", "intro-game-card");
    const strip = append(body, "div", "intro-game-strip");
    const row = append(body, "div", "filter-row");
    const bT = button(row, "T", () => guess("T"));
    const bW = button(row, "Wide", () => guess("Wide"));
    button(row, "Skip: show a demo player", () => finish(cfg.demoGuesses, true), "filter-button filter-button-quiet");
    const result = append(body, "p", "intro-game-result");
    result.setAttribute("aria-live", "polite");
    ask();

    function ask() {
      const s = serves[guesses.length];
      const [a, b] = players.map(p => s.games_before[p]);
      const point = { ...s, set: s.sets_before[S] + s.sets_before[players[1]] + 1, tiebreak: a === 6 && b === 6, server: S };
      card.textContent = `Serve ${guesses.length + 1} of ${serves.length} · ${scoreLine(point, players)} · ${s.side} court`;
    }
    function guess(g) {
      const s = serves[guesses.length];
      guesses.push(g);
      const hit = g === s.direction;
      result.textContent = `${surname(S)} served ${s.direction}. You said ${g}: ${hit ? "read it." : "missed."}`;
      const cell = append(strip, "span", `intro-game-cell ${hit ? "hit" : "miss"}`, s.direction === "T" ? "T" : "W");
      cell.title = `Serve ${guesses.length}: you ${g}, served ${s.direction}`;
      if (guesses.length === serves.length) { bT.disabled = bW.disabled = true; finish(guesses, false); } else ask();
    }
  }

  function finish(guesses, demo) {
    const hits = guesses.filter((g, i) => g === serves[i].direction).length;
    const z = runsZ(guesses);
    body.querySelector(".intro-game-end")?.remove();   // a second Skip replaces the previous result
    body.querySelectorAll(".intro-game-card ~ .filter-row button").forEach(b => { if (b.textContent !== "Skip: show a demo player") b.disabled = true; });
    const end = append(body, "div", "intro-game-end");
    const who = demo ? "The demo player" : "You";
    append(end, "p", "intro-game-score",
      `${who} read ${hits} of ${serves.length} serves (${pct(hits / serves.length)}). ` +
      (z.z === null ? `${who} always picked one side, so the switching test is undefined.`
        : `${who} switched ${z.switches} times (independent choice: ${z.expected.toFixed(1)}), runs z = ${z.z.toFixed(2)}.`));
    if (demo) append(end, "p", "intro-game-note", "Demo player: a preset sequence that switches more than chance, as people guessing at random tend to do.");
    drawZ(end, z.z, demo);
    button(append(end, "div", "filter-row"), "Play again", start);
  }

  function drawZ(parent, readerZ, demo) {
    const pz = data.game.pro_z, sz = data.game.sinner_z.z;
    const W = Math.max(320, Math.min(X.width, 720)), H = 200, m = { top: 36, right: 16, bottom: 40, left: 46 };
    const iw = W - m.left - m.right, ih = H - m.top - m.bottom;
    const bins = pz.counts.map((c, i) => ({ x0: pz.edges[i], x1: pz.edges[i + 1], c }));
    const x = d3.scaleLinear([pz.edges[0], pz.edges[pz.edges.length - 1]], [0, iw]);
    const y = d3.scaleLinear([0, d3.max(bins, b => b.c)], [ih, 0]).nice();
    const svg = d3.select(parent).append("svg").attr("viewBox", `0 0 ${W} ${H}`).attr("role", "img")
      .attr("aria-label", "Runs-test z of professional first-serve sequences, with the reader's z");
    const g = svg.append("g").attr("transform", `translate(${m.left},${m.top})`);
    g.append("rect").attr("x", x(-1.96)).attr("width", x(1.96) - x(-1.96)).attr("height", ih).attr("fill", theme.color.grid);
    g.selectAll("rect.bar").data(bins).join("rect").attr("class", "bar")
      .attr("x", b => x(b.x0) + 0.5).attr("width", b => x(b.x1) - x(b.x0) - 1).attr("y", b => y(b.c)).attr("height", b => ih - y(b.c))
      .attr("fill", theme.color.ink3);
    g.append("g").attr("transform", `translate(0,${ih})`).call(d3.axisBottom(x).ticks(9))
      .call(a => a.append("text").attr("x", iw / 2).attr("y", 32).attr("text-anchor", "middle").attr("fill", theme.color.ink2)
        .text("Runs-test z (< 0 switches too rarely, > 0 too often)"));
    g.append("g").call(d3.axisLeft(y).ticks(4))
      .call(a => a.append("text").attr("transform", "rotate(-90)").attr("x", -ih / 2).attr("y", -34).attr("text-anchor", "middle")
        .attr("fill", theme.color.ink2).text("Sequences"));
    const marks = [[sz, `${surname(S)} here`, X.colour(S)]];
    if (readerZ !== null) marks.push([readerZ, demo ? "Demo" : "You", theme.color.ink]);
    marks.forEach(([v, label, c], i) => {
      const xv = x(Math.max(pz.edges[0], Math.min(pz.edges[pz.edges.length - 1], v)));
      g.append("line").attr("x1", xv).attr("x2", xv).attr("y1", -4).attr("y2", ih).attr("stroke", c).attr("stroke-width", 2);
      g.append("text").attr("x", xv).attr("y", -24 + i * 12).attr("dx", xv > iw * 0.7 ? -4 : 4).attr("text-anchor", xv > iw * 0.7 ? "end" : "start")
        .attr("font-size", 11).attr("fill", c).text(`${label} (z = ${v.toFixed(2)})`);
    });
    append(parent, "p", "intro-game-note",
      `Bars: ${pz.n.toLocaleString("en-US")} first-serve sequences of professional servers in charted matches (Figure 1.1); ` +
      `shaded band |z| < 1.96, where ${pct(1 - pz.share_abs_ge_196)} of them fall. ${surname(S)}'s ${data.game.sinner_z.n} serves here: ` +
      `${data.game.sinner_z.switches} switches against ${data.game.sinner_z.expected.toFixed(1)} expected.`);
  }
}
