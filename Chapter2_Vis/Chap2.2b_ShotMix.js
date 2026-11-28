// Chap2.2b — Shot-type mix. 100% stacked bars of the 10 exclusive shot-type categories for
// all players, by rank tier, and for both players of each case match. Clicking a legend item
// "focuses" that category: every bar re-aligns so it starts at 0, and its 95% CI is drawn,
// which makes one category comparable across bars. Reads pre-aggregated JSON only.

import { pct, ci, num } from "../Shared_Vis/format.js";
import { shotType } from "../Shared_Vis/palette.js";

// Produced by src/ch2_shot_share.py; fields in Data/processed/ch2/shot_share.md.
const DATA = "Data/processed/ch2/shot_share.json";

export const meta = {
  id: "Chap2.2b",
  title: "Shot-type mix",
  takeaway: "Drives make up most shots; the mix varies more between players than between rank tiers.",
  data: [DATA]
};

// Colour families: drives blue, slices green, net shots purple, touch shots orange; FH darker than BH.
const COLORS = shotType;   // shot-type identity colours, from palette.js
const GENDERS = [["all", "All"], ["M", "Men"], ["W", "Women"]];
const SURFACES = [["all", "All"], ["Hard", "Hard"], ["Clay", "Clay"], ["Grass", "Grass"]];
const DURATION = 300;
const states = new WeakMap();

export async function render(container, ctx) {
  const { d3, theme, tooltip, loadJSON, options = {} } = ctx;
  const compact = Boolean(options.compact);
  const data = await loadJSON(DATA);

  const state = states.get(container) ?? { gender: "all", surface: "all", focus: null };
  states.set(container, state);
  if (compact) Object.assign(state, { gender: "all", surface: "all", focus: null });

  container.replaceChildren();
  const sync = compact ? null : buildControls(container, state, () => update(true));
  const takeaway = compact ? null : append(container, "p", "chart-takeaway");
  const legend = compact ? null : append(container, "div", "figure-legend legend-buttons");
  const plot = append(container, "div", "chart-plot");
  const note = compact ? null : append(container, "p", "data-note");

  const rowsFor = () => buildRows(data, state, compact);
  const chart = buildChart({ d3, theme, tooltip, plot, data, rowCount: rowsFor().length, compact });
  update(false);

  function update(animate) {
    chart.draw(rowsFor(), state.focus, animate);
    if (compact) return;
    sync();
    legend.innerHTML = "";
    legendButtons(legend, data.categories, state, () => update(true));
    takeaway.textContent = takeawayText(data, state);
    note.textContent = noteText(data, state);
  }
}

/* ---------- rows (lookup only) ---------- */

function buildRows(data, state, compact) {
  const group = (block, gender, label) => data.groups.find(g => g.block === block && g.gender === gender &&
    g.surface === state.surface && g.label === label);
  const rows = [{ header: "All players" }];
  for (const [g, label] of [["all", "All players"], ["M", "Men"], ["W", "Women"]]) {
    rows.push(toRow(group("overall", g, label), label, `overall|${g}`));
  }
  if (compact) return rows;
  const gName = { all: "all players", M: "men", W: "women" }[state.gender];
  rows.push({ header: `By rank tier (${gName})` });
  for (const t of data.tiers) rows.push(toRow(group("tier", state.gender, t), t, `tier|${t}`));
  rows.push({ header: "Case matches (one match each; filters do not apply)" });
  for (const c of data.cases) {
    rows.push({ subheader: c.label });
    for (const p of c.players) {
      rows.push({ key: `case|${c.match_id}|${p.player}`, label: `${p.player}${p.won ? " (won)" : ""}`,
                  n: `${num(p.n_shots)} shots`, shares: p.shares, masked: false, isCase: true });
    }
  }
  return rows;
}

function toRow(g, label, key) {
  if (!g) return { key, label, shares: [], n: "no data", masked: true };
  return { key, label, shares: g.shares, masked: g.masked,
           n: `${num(g.n_player_matches)} player-matches · ${num(g.n_shots)} shots` };
}

/* ---------- controls ---------- */

function buildControls(container, state, onChange) {
  const wrap = append(container, "div", "chart-controls");
  const syncs = [["Rank tiers for", "gender", GENDERS], ["Surface", "surface", SURFACES]].map(([label, key, choices]) => {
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

// The legend doubles as the focus control: one button per category, plus "none".
function legendButtons(el, cats, state, onChange) {
  append(el, "span", "filter-label").textContent = "Align on";
  for (const c of [null, ...cats]) {
    const b = append(el, "button", "legend-button");
    b.type = "button";
    b.setAttribute("aria-pressed", String(state.focus === c));
    b.innerHTML = c ? `<i class="swatch" style="background:${COLORS[c]}"></i>${c}` : "none";
    b.addEventListener("click", () => { state.focus = c; onChange(); });
  }
}

/* ---------- chart ---------- */

function buildChart({ d3, theme, tooltip, plot, data, rowCount, compact }) {
  const width = Math.max(theme.size.minWidth, plot.clientWidth || 680);
  const labelW = compact ? 70 : Math.min(190, width * 0.28), nW = compact ? 0 : 0;
  const barH = compact ? 12 : 15, step = compact ? 18 : 21, headerH = compact ? 14 : 26, top = compact ? 4 : 22;
  const height = top + rowCount * step + 40 + (compact ? 0 : 24 * data.cases.length);
  const svg = d3.select(plot).append("svg").attr("role", "img")
    .attr("aria-label", "Shot-type shares as 100% stacked bars");
  const hatch = theme.addMaskedPattern(svg);
  const x = d3.scaleLinear().domain([0, 1]).range([labelW, width - 12 - nW]);

  const gAxis = svg.append("g");
  gAxis.selectAll("text").data([0, 0.25, 0.5, 0.75, 1]).join("text").attr("class", "tick").attr("text-anchor", "middle")
    .attr("x", d => x(d)).attr("y", top - 8).text(d => pct(d));
  const gGrid = svg.append("g");
  const gRows = svg.append("g");

  function layout(rows) {
    let y = top;
    return rows.map(r => {
      const h = r.header ? headerH : r.subheader ? (compact ? 12 : 17) : step;
      const out = { ...r, y };
      y += h;
      return out;
    });
  }

  function draw(rows, focus, animate) {
    const t = svg.transition().duration(animate ? DURATION : 0);
    const placed = layout(rows);
    const total = placed.at(-1).y + step + 8;
    svg.attr("viewBox", `0 0 ${width} ${total}`);
    gGrid.selectAll("line").data([0, 0.25, 0.5, 0.75, 1]).join("line").attr("class", "grid-line")
      .attr("x1", d => x(d)).attr("x2", d => x(d)).attr("y1", top - 2).attr("y2", total - 6);

    // Segment order: the focused category first so it starts at 0 on every bar.
    const order = focus ? [focus, ...data.categories.filter(c => c !== focus)] : data.categories;
    const segs = r => {
      let acc = 0;
      return order.map(cat => {
        const s = r.shares.find(d => d.cat === cat) ?? { cat, share: 0, count: 0 };
        const seg = { ...s, x0: acc, x1: acc + s.share, row: r };
        acc += s.share;
        return seg;
      });
    };

    const g = gRows.selectAll("g.row").data(placed, d => d.key ?? d.header ?? d.subheader).join(
      enter => enter.append("g").attr("class", "row"),
      update => update,
      exit => exit.remove()
    ).attr("transform", d => `translate(0,${d.y})`);

    g.selectAll("text.row-label").data(d => [d]).join("text").attr("class", d => d.header ? "panel-title row-label"
      : d.subheader ? "tick row-label sub" : "tick row-label")
      .attr("x", d => d.header ? 0 : d.subheader ? 0 : labelW - 8)
      .attr("y", d => d.header ? headerH - 8 : d.subheader ? 12 : barH / 2 + 3)
      .attr("text-anchor", d => d.header || d.subheader ? "start" : "end")
      .style("fill", d => d.subheader ? theme.color.ink2 : null)
      .text(d => d.header ?? d.subheader ?? d.label);

    const bars = g.filter(d => d.shares);
    const rects = bars.selectAll("rect.seg").data(d => segs(d), s => s.cat).join(
      enter => enter.append("rect").attr("class", "seg").attr("y", 0).attr("height", barH)
        .attr("x", s => x(s.x0)).attr("width", s => Math.max(0, x(s.x1) - x(s.x0)))
    ).attr("fill", s => COLORS[s.cat]).attr("stroke", theme.color.surface).attr("stroke-width", 0.6)
      .attr("opacity", s => focus && s.cat !== focus ? 0.45 : 1);
    rects.transition(t).attr("x", s => x(s.x0)).attr("width", s => Math.max(0, x(s.x1) - x(s.x0)));
    tooltip.attach(rects, s => [`${s.row.label}: ${s.cat}`, [
      ["Share", `${pct(s.share, 1)} ${ci(s.ci_low, s.ci_high, 1)}`],
      ["Shots", num(s.count)], ["Group", s.row.n], ...(s.row.masked ? [["Note", "masked (fewer than 30 player-matches)"]] : [])]]);
    rects.attr("tabindex", null);

    bars.selectAll("rect.mask").data(d => d.masked ? [d] : []).join("rect").attr("class", "mask")
      .attr("x", x(0)).attr("width", x(1) - x(0)).attr("height", barH).attr("fill", hatch).attr("opacity", 0.55)
      .style("pointer-events", "none");

    // CI of the focused category, at its right end (it starts at 0).
    bars.selectAll("path.focus-ci").data(d => {
      const s = focus && d.shares.find(v => v.cat === focus);
      return s ? [s] : [];
    }).join("path").attr("class", "focus-ci").attr("fill", "none").attr("stroke", theme.color.ink).attr("stroke-width", 1.2)
      .transition(t).attr("d", s => `M${x(s.ci_low)},${barH / 2}H${x(s.ci_high)}M${x(s.ci_low)},${barH / 2 - 4}V${barH / 2 + 4}M${x(s.ci_high)},${barH / 2 - 4}V${barH / 2 + 4}`);
    bars.selectAll("text.focus-label").data(d => {
      const s = focus && d.shares.find(v => v.cat === focus);
      return s ? [s] : [];
    }).join("text").attr("class", "point-label focus-label").attr("y", barH / 2 + 3.5)
      .text(s => pct(s.share, 1)).transition(t).attr("x", s => x(s.ci_high) + 5);
  }

  return { draw };
}

/* ---------- text ---------- */

// String assembly from the JSON only.
function takeawayText(data, state) {
  const get = (block, g, label) => data.groups.find(x => x.block === block && x.gender === g && x.surface === state.surface && x.label === label);
  const share = (grp, cat) => grp?.shares.find(s => s.cat === cat)?.share;
  const all = get("overall", "all", "All players");
  if (!all) return "No data for this selection.";
  const cat = state.focus ?? "FH drive";
  const top = get("tier", state.gender, "Top 10"), low = get("tier", state.gender, ">100");
  const g = { all: "players", M: "men", W: "women" }[state.gender];
  return `Drives make up ${pct(share(all, "FH drive") + share(all, "BH drive"))} of all shots and slices ` +
    `${pct(share(all, "FH slice") + share(all, "BH slice"))}; ${cat.toLowerCase()}: ${pct(share(top, cat), 1)} for top-10 ${g} ` +
    `vs ${pct(share(low, cat), 1)} outside the top 100 — ${state.surface === "all" ? "all surfaces" : state.surface.toLowerCase()}.`;
}

function noteText(data, state) {
  const mm = data.meta;
  return `Sample ${mm.sample}: ${mm.description}, ${mm.period}, ${num(mm.matches)} matches, ${num(mm.player_matches)} ` +
    `player-matches, ${num(mm.shots)} shots. Categories use only mutually exclusive MCP ShotTypes rows (` +
    Object.entries(mm.rows_used).map(([k, v]) => `${k} = ${v}`).join(", ") + `). Share: ${mm.share_definition}. ` +
    `CIs: ${mm.ci_method}. Click a legend item to align all bars on that category. Case matches = sample C. In charted matches only.`;
}

function append(parent, tag, className) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  parent.append(el);
  return el;
}
