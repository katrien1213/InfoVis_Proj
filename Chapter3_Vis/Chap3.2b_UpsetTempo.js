// Chap3.2b — Did the underdogs change the tempo? For each underdog case match: the match's mean rally
// length and share of points over within 3 shots (large dot, 95% CI) against a baseline strip of other
// charted matches (small dots; mean with 95% CI), with the z-score of the deviation. JSON only.

import { pct, num } from "../Shared_Vis/format.js";

// Produced by src/ch3_upset_tempo.py; fields in the same-name .md files.
const IDS = [
  "20250604-W-Roland_Garros-QF-Lois_Boisson-Mirra_Andreeva",
  "20250602-M-Roland_Garros-R16-Alexander_Bublik-Jack_Draper",
  "20240713-W-Wimbledon-F-Jasmine_Paolini-Barbora_Krejcikova"
];
const FILES = IDS.map(id => `Data/processed/ch3/upset_deviation_${id}.json`);

export const meta = {
  id: "Chap3.2b",
  title: "Do underdogs change the tempo?",
  takeaway: "Two of the three underdog wins were played at the favourite's usual tempo; Bublik–Draper ran shorter than Draper's four other charted matches (z = −2.7, a small baseline).",
  data: FILES
};

const SPLITS = [["all", "All points"], ["underdog_serving", "Underdog serving"], ["favourite_serving", "Favourite serving"]];
const BASES = [["favourite_all", "Favourite's other matches"], ["favourite_surface", "…same surface"], ["underdog_all", "Underdog's own matches"]];
const METRICS = [
  { key: "mean_rally", title: "Mean rally length (shots)", fmt: v => v.toFixed(1) },
  { key: "within3", title: "Points over within 3 shots", fmt: v => pct(v, 0) }
];
const states = new WeakMap();

export async function render(container, ctx) {
  const { d3, theme, tooltip, loadJSON, options = {} } = ctx;
  const compact = Boolean(options.compact);
  const files = await Promise.all(FILES.map(f => loadJSON(f)));

  const state = states.get(container) ?? { split: "all", base: "favourite_all" };
  states.set(container, state);
  if (compact) Object.assign(state, { split: "all", base: "favourite_all" });

  container.replaceChildren();
  const sync = compact ? null : buildControls(container, state, () => draw());
  const takeaway = compact ? null : append(container, "p", "chart-takeaway");
  const legend = compact ? null : append(container, "div", "figure-legend");
  if (legend) legend.innerHTML = legendHTML(theme);
  const plot = append(container, "div", "chart-plot");
  const note = compact ? null : append(container, "p", "data-note");
  draw();

  function draw() {
    plot.replaceChildren();
    drawRows({ d3, theme, tooltip, plot, files, state, compact });
    if (compact) return;
    sync();
    takeaway.textContent = meta.takeaway;
    note.textContent = noteText(files, state);
  }
}

/* ---------- controls ---------- */

function buildControls(container, state, onChange) {
  const wrap = append(container, "div", "chart-controls");
  const syncs = [["Points", "split", SPLITS], ["Baseline", "base", BASES]].map(([label, key, choices]) => {
    const row = append(wrap, "div", "filter-row");
    row.setAttribute("role", "group");
    row.setAttribute("aria-label", label);
    append(row, "span", "filter-label").textContent = label;
    const buttons = choices.map(([value, text]) => {
      const b = append(row, "button", "filter-button");
      b.type = "button";
      b.textContent = text;
      b.addEventListener("click", () => { state[key] = value; onChange(); });
      return [value, b];
    });
    return () => buttons.forEach(([value, b]) => b.setAttribute("aria-pressed", String(state[key] === value)));
  });
  return () => syncs.forEach(s => s());
}

/* ---------- rows: one per case match, one panel per metric ---------- */

function drawRows({ d3, theme, tooltip, plot, files, state, compact }) {
  const width = Math.max(theme.size.minWidth, plot.clientWidth || 720);
  const stack = !compact && width < 600;                 // metrics side by side, or stacked on narrow screens
  const metrics = compact ? METRICS.slice(0, 1) : METRICS;
  const gap = 28, label = compact ? 14 : 40, band = compact ? 34 : 64, axis = compact ? 14 : 22;
  const pw = stack || compact ? width : (width - gap) / 2;
  const panelH = band + axis;
  const rowH = label + (stack ? panelH * 2 + 8 : panelH) + 18;
  const height = files.length * rowH;
  const svg = d3.select(plot).append("svg").attr("viewBox", `0 0 ${width} ${height}`).attr("role", "img")
    .attr("aria-label", "Rally tempo in three underdog wins compared with baseline matches");
  const caseColour = theme.role.accent;   // the case match: neutral emphasis, not a role colour

  // One x scale per metric across the three matches, so their deviations can be compared.
  const scales = Object.fromEntries(metrics.map(mt => {
    const vals = files.flatMap(f => {
      const c = f.case[state.split], b = f.baselines[state.base][state.split];
      return [...c[`${mt.key}_ci`], c[mt.key], ...b.matches.map(x => x[mt.key]), ...(b[mt.key].ci ?? [])];
    }).filter(v => v != null);
    const [lo, hi] = d3.extent(vals);
    const pad = (hi - lo) * 0.06;
    return [mt.key, d3.scaleLinear().domain([lo - pad, hi + pad]).range([8, pw - 8]).nice()];
  }));

  files.forEach((f, i) => {
    const mt0 = f.match;
    const row = svg.append("g").attr("transform", `translate(0,${i * rowH})`);
    if (!compact) {
      row.append("text").attr("class", "panel-title").attr("x", 0).attr("y", 13)
        .text(`${mt0.event}: ${mt0.underdog} (#${mt0.underdog_rank}) beat ${mt0.favourite} (#${mt0.favourite_rank})`);
      const base = f.baselines[state.base];
      row.append("text").attr("class", "tick").attr("x", 0).attr("y", 30)
        .text(`Baseline: ${BASES.find(b => b[0] === state.base)[1].replace("…", "favourite's other matches, ")}` +
          ` — ${base.focal}${base.surface ? `, ${base.surface}` : ""}; ${num(base[state.split].n_matches)} matches` +
          (mt0.below_upset_threshold ? ` · rank gap ${mt0.rank_gap} < ${mt0.upset_threshold}: not an upset by the threshold` : ""));
    } else {
      row.append("text").attr("class", "tick").attr("x", 0).attr("y", 10).text(`${mt0.underdog} v ${mt0.favourite}`);
    }
    metrics.forEach((mt, j) => {
      const ox = stack || compact ? 0 : j * (pw + gap);
      const oy = label + (stack ? j * (panelH + 8) : 0);
      drawPanel({ d3, theme, tooltip, g: row.append("g").attr("transform", `translate(${ox},${oy})`),
        f, mt, x: scales[mt.key], band, pw, state, caseColour, compact, showTitle: !compact && (i === 0 || stack) });
    });
  });
}

function drawPanel({ d3, theme, tooltip, g, f, mt, x, band, pw, state, caseColour, compact, showTitle }) {
  const c = f.case[state.split];
  const b = f.baselines[state.base][state.split];
  const yStrip = band * 0.3, yBase = band * 0.62, yCase = band * 0.88;

  g.append("rect").attr("x", 0).attr("y", 0).attr("width", pw).attr("height", band).attr("fill", theme.color.grid).attr("fill-opacity", 0.35);
  const ticks = x.ticks(compact ? 3 : 5);
  g.selectAll("line.grid-line").data(ticks).join("line").attr("class", "grid-line")
    .attr("x1", v => x(v)).attr("x2", v => x(v)).attr("y1", 0).attr("y2", band);
  g.selectAll("text.tick.x").data(ticks).join("text").attr("class", "tick x").attr("text-anchor", "middle")
    .attr("x", v => x(v)).attr("y", band + 12).text(v => mt.key === "within3" ? pct(v, 0) : d3.format("~g")(v));
  if (showTitle) g.append("text").attr("class", "axis-title").attr("x", pw / 2).attr("y", band + (compact ? 12 : 24))
    .attr("text-anchor", "middle").text(mt.title);

  // Baseline matches: small dots, filled = the focal player won. Deterministic jitter keeps redraws stable.
  const jitter = k => ((k * 37) % 11 - 5) * (band * 0.035);
  const dots = g.append("g").selectAll("circle").data(b.matches).join("circle")
    .attr("cx", d => x(d[mt.key])).attr("cy", (d, k) => yStrip + jitter(k)).attr("r", compact ? 2.5 : 3.5)
    .attr("fill", d => d.won ? theme.color.ink3 : theme.color.surface).attr("stroke", theme.color.ink3).attr("stroke-width", 1.2);
  tooltip.attach(dots, d => [`${d.event} v ${d.opponent}`, [
    [mt.title, mt.fmt(d[mt.key])], ["Surface", d.surface], [`${f.baselines[state.base].focal}`, d.won ? "won" : "lost"],
    ["Points", num(d.n_points)]]]);

  // Baseline mean with its 95% CI, unless too few matches.
  if (!b.insufficient && b[mt.key].mean != null) {
    const [lo, hi] = b[mt.key].ci;
    g.append("path").attr("stroke", theme.color.ink).attr("stroke-width", 1.5).attr("fill", "none")
      .attr("d", `M${x(lo)},${yBase - 4}V${yBase + 4}M${x(lo)},${yBase}H${x(hi)}M${x(hi)},${yBase - 4}V${yBase + 4}`);
    const mean = g.append("rect").attr("x", x(b[mt.key].mean) - 1.5).attr("y", yBase - 7).attr("width", 3).attr("height", 14)
      .attr("fill", theme.color.ink);
    tooltip.attach(mean, () => [`Baseline mean (${num(b.n_matches)} matches)`, [
      [mt.title, `${mt.fmt(b[mt.key].mean)} [${mt.fmt(lo)}, ${mt.fmt(hi)}]`], ["SD across matches", b[mt.key].sd?.toFixed(3) ?? "—"]]]);
  } else if (!compact) {
    g.append("text").attr("class", "na-label").attr("x", 6).attr("y", yBase + 4)
      .text(b.n_matches === 0 ? "No other charted matches: no baseline" : `Only ${b.n_matches} baseline matches (< 3): no z`);
  }

  // The case match: large dot with its CI and the z label.
  const [clo, chi] = c[`${mt.key}_ci`];
  g.append("line").attr("x1", x(clo)).attr("x2", x(chi)).attr("y1", yCase).attr("y2", yCase).attr("stroke", caseColour).attr("stroke-width", 2);
  const dot = g.append("circle").attr("cx", x(c[mt.key])).attr("cy", yCase).attr("r", compact ? 4 : 6)
    .attr("fill", caseColour).attr("stroke", theme.color.surface).attr("stroke-width", 1.5);
  const z = b.z[mt.key];
  tooltip.attach(dot, () => [`${f.match.event}: ${f.match.underdog} v ${f.match.favourite}`, [
    [mt.title, `${mt.fmt(c[mt.key])} [${mt.fmt(clo)}, ${mt.fmt(chi)}]`], ["Points", num(c.n_points)],
    ["z vs baseline", z == null ? "—" : z.toFixed(2)]]]);
  if (!compact && z != null) {
    // Label past the end of the CI line so it never sits on top of it.
    const right = x(chi) < pw * 0.8;
    g.append("text").attr("class", "point-label").attr("font-weight", Math.abs(z) >= 2 ? 700 : 400)
      .attr("x", right ? x(chi) + 6 : x(clo) - 6).attr("y", yCase + 4).attr("text-anchor", right ? "start" : "end")
      .text(`z = ${z >= 0 ? "+" : "−"}${Math.abs(z).toFixed(1)}`);
  }
}

/* ---------- text ---------- */

function legendHTML(theme) {
  const dot = (fill, stroke, r = 4) => `<svg width="14" height="12" aria-hidden="true"><circle cx="7" cy="6" r="${r}" fill="${fill}" stroke="${stroke}" stroke-width="1.2"/></svg>`;
  return [`<span>${dot(theme.role.accent, theme.role.accent, 5)}This match, 95% CI</span>`,
    `<span><svg width="22" height="12" aria-hidden="true"><path d="M2 3V9M2 6H20M20 3V9" stroke="${theme.color.ink}" stroke-width="1.5" fill="none"/><rect x="10" y="1" width="3" height="10" fill="${theme.color.ink}"/></svg>Baseline mean, 95% CI</span>`,
    `<span>${dot(theme.color.ink3, theme.color.ink3)}Baseline match, won · ${dot(theme.color.surface, theme.color.ink3)}lost</span>`,
    `<span>z = (this match − baseline mean) ÷ baseline SD; |z| ≥ 2 in bold</span>`].join("");
}

function noteText(files, state) {
  const mm = files[0].meta;
  const split = SPLITS.find(s => s[0] === state.split)[1].toLowerCase();
  return `Sample C: the three underdog case matches (2024–2025), each against baselines from sample M (MCP-charted Grand Slams ` +
    `and Tour Finals, 2024–2025), this match excluded. In charted matches. Points: ${split}; in baseline matches "favourite serving" ` +
    `means the baseline player served. Rally length: ${mm.rally_length}. Within 3 shots: ${mm.within3}. ` +
    `CIs: this match — ${mm.ci_case}; baseline — ${mm.ci_baseline}. z needs ≥ 3 baseline matches. ` +
    `One match against a few others: z describes how unusual the tempo was, not why.`;
}

function append(parent, tag, className) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  parent.append(el);
  return el;
}
