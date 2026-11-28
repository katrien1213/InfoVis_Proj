// Shot 8 · 1:03–1:10 · The two data sources, side by side. New (video-only), all numbers from the shared match
// tables: Data/processed/shared/matches_he.csv (rows, he_pbp_points) and matches_mcp.csv (rows, n_points).
// Each card: what it is, period and events, two counters, one square per match (filled = men, hollow = women:
// the site's gender-as-shape rule), and what is recorded per shot.

import { loadCSV } from "../../Shared_Vis/data.js";
import { num } from "../../Shared_Vis/format.js";
import { header, headerIn, html, svg, fadeIn, counter, figTag } from "../js/kit.js";
import { titleX } from "../js/transitions.js";

const FILES = { he: "../Data/processed/shared/matches_he.csv", mcp: "../Data/processed/shared/matches_mcp.csv" };

export async function build(tl, stage, ctx) {
  const { S, shot, d3 } = ctx;
  const T = shot.start;
  const [he, mcp] = await Promise.all([loadCSV(FILES.he, d3), loadCSV(FILES.mcp, d3)]);
  const sum = (rows, k) => d3.sum(rows, r => +r[k] || 0);
  const years = rows => d3.extent(rows, r => +r.year);
  const events = rows => [...new Set(rows.map(r => String(r.tournament).trim()))];
  const pretty = e => e.replace(/_/g, " ").replace(/\b\w/g, c => c.toUpperCase());

  const hdr = header(stage, S, { kicker: "The question · the evidence", title: "Two ways of watching tennis, point by point",
    sub: "Every match in the two shared match tables the book is built on", x: titleX(S, ctx.thumbs) });
  headerIn(tl, S, hdr, T + 0.3);

  const cards = [
    { key: "H", rows: he, pts: sum(he, "he_pbp_points"), name: "Hawk-Eye ball tracking",
      what: `${events(he).map(pretty).join(" and ")} singles · ${years(he).join("–")}`,
      rec: "Recorded: the ball at every hit, peak, net crossing and bounce (x, y, z), and both players' positions." },
    { key: "M", rows: mcp, pts: sum(mcp, "n_points"), name: "Match Charting Project",
      what: `Grand Slams and Tour Finals · ${years(mcp).join("–")} · charted by volunteers`,
      rec: "Recorded: every shot's type and direction, how each point ended, and the score." }
  ];

  // Card geometry: two columns in the content box; no boxes, no shadows: a 2 px rule on top, hairlines inside.
  const wrap = html(stage, "div", "cards");
  const x0 = S.safe.content.x0, x1 = S.safe.content.x1, gap = 64, colW = (x1 - x0 - gap) / 2, y0 = S.safe.chart.y0 + 6;
  Object.assign(wrap.style, { position: "absolute", left: `${x0}px`, top: `${y0}px`, width: `${x1 - x0}px`, height: "690px" });
  window.gsap.set(wrap, { autoAlpha: 0 });
  fadeIn(tl, wrap, T + 0.15, { dur: 0.01 });

  cards.forEach((c, i) => {
    const col = html(wrap, "div", "card");
    Object.assign(col.style, { position: "absolute", left: `${i * (colW + gap)}px`, top: "0px", width: `${colW}px` });
    col.innerHTML = `
      <div class="card-rule"></div>
      <div class="card-kicker caps">Sample ${c.key}</div>
      <div class="card-name">${c.name}</div>
      <div class="card-what">${c.what}</div>
      <div class="card-nums">
        <div><div class="card-big num" data-k="m">0</div><div class="card-lab">matches</div></div>
        <div><div class="card-big num" data-k="p">0</div><div class="card-lab">points</div></div>
      </div>
      <div class="card-waffle"></div>
      <div class="card-rec">${c.rec}</div>`;
    const t = T + 0.4 + i * 0.35;
    fadeIn(tl, col, t, { dur: 0.5, rise: 14 });
    counter(tl, col.querySelector('[data-k="m"]'), 0, c.rows.length, t + 0.4, 1.8, v => num(Math.round(v)), "power2.out");
    counter(tl, col.querySelector('[data-k="p"]'), 0, c.pts, t + 0.4, 1.8, v => num(Math.round(v)), "power2.out");

    // One square per match, in table order (men first, then women), filled row by row as the counters run.
    const sorted = c.rows.slice().sort((a, b) => (a.gender > b.gender ? 1 : a.gender < b.gender ? -1 : 0));
    const cols = 56, sz = 9, g = 2;
    const rows = Math.ceil(sorted.length / cols);
    const box = col.querySelector(".card-waffle");
    const sv = svg(box, "svg", { width: cols * (sz + g), height: rows * (sz + g), viewBox: `0 0 ${cols * (sz + g)} ${rows * (sz + g)}` });
    const rowsG = d3.range(rows).map(() => svg(sv, "g", { opacity: 0 }));
    sorted.forEach((r, j) => {
      const men = r.gender === "M";
      svg(rowsG[Math.floor(j / cols)], "rect", { x: (j % cols) * (sz + g) + 0.75, y: Math.floor(j / cols) * (sz + g) + 0.75,
        width: sz - 1.5, height: sz - 1.5, fill: men ? S.colors.ink2 : S.colors.paper, stroke: S.colors.ink2, "stroke-width": 1.2 });
    });
    rowsG.forEach((rg, j) => tl.fromTo(rg, { opacity: 0 }, { opacity: 1, duration: 0.12, immediateRender: false }, t + 0.4 + (j / rows) * 1.7));
    const m = sorted.filter(r => r.gender === "M").length;
    const leg = figTag(col, S, { x: 0, y: 0, text: `■ men ${num(m)} · □ women ${num(sorted.length - m)} · one square per match` });
    Object.assign(leg.style, { position: "relative", display: "block", marginTop: "8px", left: "0", top: "0" });
    fadeIn(tl, leg, t + 1.6, { dur: 0.3 });
    box.after(leg);
  });

  // Together: the two tables' totals (the chapters use subsets: PLAN §3.1).
  const total = html(wrap, "div", "card-total");
  total.innerHTML = `Together <b class="num">${num(he.length + mcp.length)}</b> matches and <b class="num">${num(cards[0].pts + cards[1].pts)}</b> points in the two match tables. ` +
    `<span class="muted">Each chapter uses the matches its question needs.</span>`;
  total.style.top = `${Math.max(...[...wrap.querySelectorAll(".card")].map(c => c.offsetHeight)) + 30}px`;
  wrap.style.height = `${total.offsetTop + total.offsetHeight}px`;
  fadeIn(tl, total, T + 2.6, { dur: 0.5, rise: 8 });

  const src = figTag(stage, S, { x: S.safe.content.x0, y: S.safe.sourceTagY - S.type.sourceTag,
    text: "Data: Hawk-Eye via seracio/hawkeye · Match Charting Project (Jeff Sackmann / Tennis Abstract, CC BY-NC-SA 4.0)" });
  fadeIn(tl, src, T + 0.8, { dur: 0.4 });

  return { thumb: wrap };
}
