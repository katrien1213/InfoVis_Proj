// Shot 15 · 2:05–2:20 · Figure 1.1(c) runs test. Top: the site's animation (Chapter2_Vis/Chap1.1c_RunsAnim.js,
// slider "1.1c-runs") builds one real first-serve sequence tile by tile; the switch counter and the z pointer follow.
// Bottom (video-drawn, data from he_minimax_runs.json / mcp_minimax_runs.json groups): for each sample × gender, the
// share of sequences that switch "too often" (z ≥ 1.96), observed vs expected if directions were random
// (cal_expected_too_many). These are the numbers behind "about 2%" and "7 to 8%" (PLAN §3.4).

import { loadJSON } from "../../Shared_Vis/data.js";
import { pct, num } from "../../Shared_Vis/format.js";
import { setAnimPos, stageRect } from "../js/charts.js";
import { chartShot, CHAPTER1 } from "../js/scene.js";
import { svg, fadeIn, tween, pulseRect, figTag, html } from "../js/kit.js";

const FILES = { H: "../Data/processed/ch2/he_minimax_runs.json", M: "../Data/processed/ch2/mcp_minimax_runs.json" };

export async function build(tl, stage, ctx) {
  const { S } = ctx;
  const [he, mcp] = await Promise.all([loadJSON(FILES.H), loadJSON(FILES.M)]);

  const { m, layer, T } = await chartShot(tl, stage, ctx, {
    kicker: CHAPTER1, title: "Humans aren't random: servers switch too often",
    sub: "Figure 1.1(c) · one server's first serves, in order: dark = T, light = Wide, bar = a switch",
    file: "./Chapter2_Vis/Chap1.1c_RunsAnim.js", renderWidth: 1000, displayWidth: S.safe.content.x1 - S.safe.content.x0,
    source: `Runs test (Wald–Wolfowitz) per server × court side × match · H ${num(he.meta.matches)} matches ${he.meta.period} · M ${num(mcp.meta.matches)} matches ${mcp.meta.period}`
  });

  // Tile by tile, evenly (one serve every ~0.2 s), then the verdict.
  const n = window.__anim["1.1c-runs"].steps;
  const b0 = T + 0.9, b1 = T + 5.6;
  ctx.track(p => setAnimPos("1.1c-runs", p), [{ t: b0, v: 0 }, { t: b1, v: n - 1, ease: "none" }]);
  setAnimPos("1.1c-runs", n - 1);
  const big = [...m.chart.querySelectorAll(".anim-readout-big")];
  big.forEach((el, i) => pulseRect(tl, S, layer, stageRect(el), S.colors.ink, b1 + 0.2 + i * 0.25, el));

  // --- Population dumbbells under the strip.
  const groups = [["H", "M", he], ["H", "W", he], ["M", "M", mcp], ["M", "W", mcp]].map(([s, g, d]) => {
    const r = d.groups.find(x => x.gender === g);
    return { label: `${s} · ${g === "M" ? "Men" : "Women"}`, obs: r.share_too_many_switches, exp: r.cal_expected_too_many, n: r.sequences };
  });
  const top = m.frame.offsetTop + m.height + 40;
  const wrap = html(stage, "div", "");
  const x0 = S.safe.content.x0, W = S.safe.content.x1 - x0, H = S.safe.chart.y1 - top - 10;
  Object.assign(wrap.style, { position: "absolute", left: `${x0}px`, top: `${top}px`, width: `${W}px`, height: `${H}px` });
  const g = svg(wrap, "svg", { width: W, height: H, viewBox: `0 0 ${W} ${H}`, style: "position:absolute;left:0;top:0;overflow:visible" });
  const txt = (x, y, s, o = {}) => { const e = svg(g, "text", { x, y, "font-family": "var(--serif)", "font-size": o.size ?? 20, fill: o.fill ?? S.colors.ink, "text-anchor": o.anchor ?? "start", "font-weight": o.weight ?? 400, opacity: o.opacity ?? 1 }); e.textContent = s; return e; };
  const l = 230, r = W - 360, xmax = 0.1, x = v => l + (v / xmax) * (r - l);
  const rowH = Math.min(62, (H - 90) / 4), y0 = 70;
  const head = txt(0, 22, "ALL SEQUENCES · SHARE THAT SWITCH “TOO OFTEN” (z ≥ 1.96)", { size: 15, fill: S.colors.ink2, weight: 600 });
  head.setAttribute("letter-spacing", "1.2");
  [0, 0.02, 0.04, 0.06, 0.08, 0.1].forEach(v => {
    svg(g, "line", { x1: x(v), x2: x(v), y1: y0 - 18, y2: y0 + rowH * 4 - 10, stroke: S.colors.grid });
    txt(x(v), y0 + rowH * 4 + 14, pct(v), { anchor: "middle", size: 17, fill: S.colors.ink3 });
  });
  const items = groups.map((d, i) => {
    const y = y0 + rowH * i + rowH / 2 - 8;
    const row = svg(g, "g", { opacity: 0 });
    const t1 = svg(row, "text", { x: l - 14, y: y + 6, "text-anchor": "end", "font-family": "var(--serif)", "font-size": 20, "font-weight": 600, fill: S.colors.ink });
    t1.textContent = d.label;
    const seg = svg(row, "line", { x1: x(d.exp), x2: x(d.exp), y1: y, y2: y, stroke: S.role.server, "stroke-width": 3 });
    svg(row, "circle", { cx: x(d.exp), cy: y, r: 8, fill: S.colors.paper, stroke: S.colors.ink3, "stroke-width": 2.5 });
    const obs = svg(row, "circle", { cx: x(d.exp), cy: y, r: 9, fill: S.role.server });
    const v = svg(row, "text", { x: r + 24, y: y + 6, "font-family": "var(--serif)", "font-size": 20, fill: S.colors.ink, opacity: 0 });
    v.innerHTML = `<tspan font-weight="600" fill="${S.role.server}">${pct(d.obs, 1)}</tspan><tspan fill="${S.colors.ink3}"> vs ${pct(d.exp, 1)} if random · ${num(d.n)} seq.</tspan>`;
    return { row, seg, obs, v, d };
  });
  const legend = txt(l, 46, "", { size: 17, fill: S.colors.ink2 });
  legend.innerHTML = `<tspan fill="${S.colors.ink3}">○ expected if directions were random</tspan><tspan dx="28" fill="${S.role.server}">● observed</tspan>`;

  const c0 = T + 5.9;
  fadeIn(tl, wrap, c0, { dur: 0.3 });
  items.forEach((it, i) => {
    const t = c0 + 0.15 + i * 0.12;
    tween(tl, it.row, { opacity: 0 }, { opacity: 1 }, t, 0.3);
    tl.fromTo(it.obs, { attr: { cx: x(it.d.exp) } }, { attr: { cx: x(it.d.obs) }, duration: 0.9, ease: "power2.out", immediateRender: false }, t + 0.25);
    tl.fromTo(it.seg, { attr: { x2: x(it.d.exp) } }, { attr: { x2: x(it.d.obs) }, duration: 0.9, ease: "power2.out", immediateRender: false }, t + 0.25);
    tween(tl, it.v, { opacity: 0 }, { opacity: 1 }, t + 1.0, 0.3);
  });
  const tag = figTag(wrap, S, { x: r + 24, y: 8, text: "observed vs random" });
  fadeIn(tl, tag, c0 + 0.2, { dur: 0.3 });

  return { thumb: m.frame };
}
