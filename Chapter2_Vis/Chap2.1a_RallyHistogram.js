// Chap2.1a — How many shots do points last? Share of points per rally-length bin,
// filterable by gender and surface, with an optional case-match overlay and a
// Hawk-Eye cross-check. Reads pre-aggregated JSON only; computes no statistics.

import { pct, ci, num } from "../Shared_Vis/format.js";

// Produced by src/ch2_rally_hist.py; fields documented in Data/processed/ch2/rally_hist.md.
const DATA = "Data/processed/ch2/rally_hist.json";

export const meta = {
  id: "Chap2.1a",
  title: "Rally-length distribution",
  // Fallback only: the figure page shows the data file's `summary` sentence.
  takeaway: "Most points in charted matches end within three shots.",
  data: [DATA]
};

const GENDERS = [["all", "All"], ["M", "Men"], ["W", "Women"]];
const SURFACES = [["all", "All"], ["Hard", "Hard"], ["Clay", "Clay"], ["Grass", "Grass"]];
const GENDER_LABEL = Object.fromEntries(GENDERS);
const DURATION = 300;

// Selections survive the re-render that app.js triggers on resize.
const states = new WeakMap();

export async function render(container, ctx) {
  const { d3, theme, loadJSON, options = {} } = ctx;
  const compact = Boolean(options.compact);
  const data = await loadJSON(DATA);

  const state = states.get(container) ?? { gender: "all", surface: "all", caseId: "", he: false };
  states.set(container, state);
  if (compact) Object.assign(state, { gender: "all", surface: "all", caseId: "", he: false });

  container.replaceChildren();
  const ui = compact ? null : buildControls(container, data, state, () => update(true));
  const takeaway = compact ? null : append(container, "p", "chart-takeaway");
  const legend = compact ? null : append(container, "div", "figure-legend");
  const plot = append(container, "div", "chart-plot");
  const note = compact ? null : append(container, "p", "data-note");

  const chart = buildChart(d3, theme, plot, data, compact, ctx.tooltip, state);
  update(false);

  function update(animate) {
    const slice = rowsFor(data.share, state.gender, state.surface);
    const heRows = rowsFor(data.crosscheck_he?.share ?? [], state.gender, state.surface);
    const heOn = state.he && heRows.length > 0;
    const kase = data.cases?.find(c => c.match_id === state.caseId) ?? null;

    chart.draw({ slice, heRows: heOn ? heRows : [], kase, animate });
    if (compact) return;
    ui.sync(heRows.length > 0);
    takeaway.textContent = takeawayText(data.bins, slice, state);
    legend.innerHTML = legendHTML(theme, state, slice, heOn, kase);
    note.textContent = noteText(data, slice, heOn ? heRows : null);
  }
}

/* ---------- data lookups (no statistics, only selection) ---------- */

function rowsFor(rows, gender, surface) {
  return rows.filter(r => r.gender === gender && r.surface === surface);
}

const byBin = rows => new Map(rows.map(r => [r.bin, r]));

/* ---------- controls ---------- */

function buildControls(container, data, state, onChange) {
  const wrap = append(container, "div", "chart-controls");

  const segment = (label, key, choices) => {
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
  };
  const syncGender = segment("Gender", "gender", GENDERS);
  const syncSurface = segment("Surface", "surface", SURFACES);

  const row = append(wrap, "div", "filter-row");
  const selLabel = append(row, "label", "chart-select-label");
  append(selLabel, "span", "filter-label").textContent = "Overlay a case match";
  const select = append(selLabel, "select", "chart-select");
  [["", "None"], ...(data.cases ?? []).map(c => [c.match_id, c.label])].forEach(([value, text]) => {
    const o = append(select, "option");
    o.value = value;
    o.textContent = text;
  });
  select.addEventListener("change", () => { state.caseId = select.value; onChange(); });

  const toggleLabel = append(row, "label", "chart-toggle");
  const box = append(toggleLabel, "input");
  box.type = "checkbox";
  box.addEventListener("change", () => { state.he = box.checked; onChange(); });
  append(toggleLabel, "span").textContent = "Compare with Hawk-Eye (2019–2021 AO/RG)";
  const hint = append(row, "span", "toggle-hint");

  return {
    sync(heAvailable) {
      syncGender();
      syncSurface();
      select.value = state.caseId;
      box.checked = state.he && heAvailable;
      box.disabled = !heAvailable;
      toggleLabel.classList.toggle("is-disabled", !heAvailable);
      hint.textContent = heAvailable ? "" : heUnavailableReason(state.surface);
      toggleLabel.title = hint.textContent;
    }
  };
}

function heUnavailableReason(surface) {
  if (surface === "Grass") return "Unavailable: Hawk-Eye has no grass matches (Wimbledon is not in the set).";
  if (surface === "all") return "Unavailable for All surfaces: Hawk-Eye covers only AO (hard) and Roland Garros (clay). Pick Hard or Clay.";
  return "Unavailable: no Hawk-Eye slice for this selection.";
}

/* ---------- chart ---------- */

function buildChart(d3, theme, plot, data, compact, tooltip, state) {
  const width = Math.max(theme.size.minWidth, plot.clientWidth || 640);
  const height = compact ? 140 : Math.round(Math.min(380, Math.max(260, width * 0.48)));
  const m = compact ? { top: 8, right: 8, bottom: 20, left: 8 } : { top: 24, right: 92, bottom: 46, left: 56 };

  const svg = d3.select(plot).append("svg")
    .attr("viewBox", `0 0 ${width} ${height}`)
    .attr("role", "img")
    .attr("aria-label", "Share of points by rally length");
  if (data.is_mock) theme.addMockWatermark(svg, width, height);
  const hatch = theme.addMaskedPattern(svg);

  // Fixed y domain across every slice, case and Hawk-Eye row, so switching filters
  // changes bar heights rather than the axis — slices stay visually comparable.
  const allRows = [...data.share, ...(data.crosscheck_he?.share ?? []), ...(data.cases ?? []).flatMap(c => c.bins)];
  const yMax = d3.max(allRows, r => Math.max(r.share, r.ci_high ?? 0)) * 1.12;
  const x = d3.scaleBand().domain(data.bins).range([m.left, width - m.right]).paddingInner(0.06).paddingOuter(0.03);
  const y = d3.scaleLinear().domain([0, yMax]).nice().range([height - m.bottom, m.top]);

  if (!compact) drawAxes(svg, x, y, width, height, m);
  else svg.append("g").selectAll("text").data(data.bins).join("text")
    .attr("class", "tick").attr("x", d => x(d) + x.bandwidth() / 2).attr("y", height - 6)
    .attr("text-anchor", "middle").text(d => d);

  const gBars = svg.append("g");
  const gWhisk = svg.append("g").attr("stroke", theme.color.ink).attr("stroke-width", 1);
  const gHe = svg.append("g").attr("class", "he-outline");
  const gCase = svg.append("g").attr("class", "case-overlay");
  const gLabels = svg.append("g");
  const gHit = svg.append("g");
  const empty = svg.append("text").attr("class", "na-label")
    .attr("x", (m.left + width - m.right) / 2).attr("y", (m.top + height - m.bottom) / 2)
    .attr("text-anchor", "middle");

  const cx = d => x(d.bin) + x.bandwidth() / 2;
  // Gender is a filter here, never a colour (fix.md ②).
  const fillFor = () => theme.role.accent;

  function draw({ slice, heRows, kase, animate }) {
    const t = svg.transition().duration(animate ? DURATION : 0);
    empty.text(slice.length ? "" : "No data for this selection.");
    const he = byBin(heRows);
    const cs = byBin(kase?.bins ?? []);

    gBars.selectAll("rect").data(slice, d => d.bin).join(
      enter => enter.append("rect").attr("x", d => x(d.bin)).attr("width", x.bandwidth())
        .attr("y", y(0)).attr("height", 0),
      update => update,
      exit => exit.transition(t).attr("y", y(0)).attr("height", 0).remove()
    )
      // Fill is set directly: a hatch url() can't be interpolated like a colour.
      .attr("fill", d => d.masked ? hatch : fillFor())
      .attr("stroke", d => d.masked ? fillFor() : "none")
      .transition(t)
      .attr("y", d => y(d.share)).attr("height", d => y(0) - y(d.share));

    // CI whisker as one path (vertical line + caps) so it transitions as a unit.
    const cap = Math.min(7, x.bandwidth() / 6);
    const whisker = d => `M${cx(d) - cap},${y(d.ci_low)}H${cx(d) + cap}M${cx(d)},${y(d.ci_low)}V${y(d.ci_high)}M${cx(d) - cap},${y(d.ci_high)}H${cx(d) + cap}`;
    gWhisk.selectAll("path").data(compact ? [] : slice, d => d.bin).join(
      enter => enter.append("path").attr("fill", "none").attr("d", whisker).attr("opacity", 0),
      update => update,
      exit => exit.remove()
    ).transition(t).attr("d", whisker).attr("opacity", 1);

    // Hawk-Eye: hollow dashed grey outline, narrower than the bar so both stay visible.
    const heW = x.bandwidth() * 0.62;
    gHe.selectAll("rect").data(heRows, d => d.bin).join(
      enter => enter.append("rect").attr("fill", "none").attr("stroke", theme.color.ink2)
        .attr("stroke-width", 1.5).attr("stroke-dasharray", "5 3")
        .attr("x", d => cx(d) - heW / 2).attr("width", heW).attr("y", y(0)).attr("height", 0),
      update => update,
      exit => exit.remove()
    ).transition(t).attr("y", d => y(d.share)).attr("height", d => y(0) - y(d.share));

    drawCase(kase, t);

    // Percentage label sits above whatever is tallest in the bin (CI cap, outline, diamond).
    const top = d => Math.max(d.ci_high ?? d.share, he.get(d.bin)?.share ?? 0, cs.get(d.bin)?.share ?? 0);
    gLabels.selectAll("text").data(slice, d => d.bin).join(
      enter => enter.append("text").attr("class", "point-label bar-value").attr("text-anchor", "middle")
        .attr("x", cx).attr("y", y(0) - 4),
      update => update,
      exit => exit.remove()
    ).text(d => pct(d.share)).transition(t).attr("y", d => y(top(d)) - 8);

    // One hit area per bin; its tooltip lists every visible layer for that bin.
    const hits = gHit.selectAll("rect").data(slice, d => d.bin).join("rect")
      .attr("class", "hit").attr("x", d => x(d.bin)).attr("width", x.bandwidth())
      .attr("y", m.top).attr("height", y(0) - m.top)
      .attr("aria-label", d => `${d.bin} shots: ${pct(d.share)} of points`);
    tooltip.attach(hits, d => [`Rally length ${d.bin} shots`, tooltipRows(d, he.get(d.bin), cs.get(d.bin), kase)]);
  }

  function drawCase(kase, t) {
    const rows = kase?.bins ?? [];
    const line = d3.line().x(cx).y(d => y(d.share));
    gCase.selectAll("path.case-line").data(rows.length ? [rows] : []).join(
      enter => enter.append("path").attr("class", "case-line").attr("fill", "none")
        .attr("stroke", theme.color.ink).attr("stroke-width", 1.5).attr("d", line),
      update => update,
      exit => exit.remove()
    ).transition(t).attr("d", line);

    const diamond = d3.symbol(d3.symbolDiamond, 64)();
    gCase.selectAll("path.case-mark").data(rows, d => d.bin).join(
      enter => enter.append("path").attr("class", "case-mark").attr("d", diamond)
        .attr("fill", theme.color.ink).attr("stroke", theme.color.surface).attr("stroke-width", 1.5)
        .attr("transform", d => `translate(${cx(d)},${y(d.share)})`),
      update => update,
      exit => exit.remove()
    ).transition(t).attr("transform", d => `translate(${cx(d)},${y(d.share)})`);

    const last = rows[rows.length - 1];
    gCase.selectAll("text.case-n").data(last ? [last] : []).join(
      enter => enter.append("text").attr("class", "point-label case-n").attr("dy", "0.32em"),
      update => update,
      exit => exit.remove()
    ).text(`n = ${num(kase?.n_points)} points`)
      // Right of the last bin, in the right margin, so it never sits on a bar.
      .transition(t).attr("x", d => x(d.bin) + x.bandwidth() + 6).attr("y", d => y(d.share));
  }

  return { draw };
}

function drawAxes(svg, x, y, width, height, m) {
  const ticks = y.ticks(5);
  svg.append("g").selectAll("line").data(ticks).join("line")
    .attr("class", "grid-line").attr("x1", m.left).attr("x2", width - m.right)
    .attr("y1", d => y(d)).attr("y2", d => y(d));
  svg.append("g").selectAll("text").data(ticks).join("text")
    .attr("class", "tick").attr("x", m.left - 8).attr("y", d => y(d)).attr("dy", "0.32em")
    .attr("text-anchor", "end").text(d => pct(d));
  svg.append("line").attr("class", "axis-line")
    .attr("x1", m.left).attr("x2", width - m.right).attr("y1", y(0)).attr("y2", y(0));
  svg.append("g").selectAll("text").data(x.domain()).join("text")
    .attr("class", "tick").attr("x", d => x(d) + x.bandwidth() / 2).attr("y", y(0) + 16)
    .attr("text-anchor", "middle").text(d => d);
  svg.append("text").attr("class", "axis-title")
    .attr("x", (m.left + width - m.right) / 2).attr("y", height - 6)
    .attr("text-anchor", "middle").text("Rally length (shots)");
  svg.append("text").attr("class", "axis-title")
    .attr("transform", `translate(14,${(m.top + height - m.bottom) / 2}) rotate(-90)`)
    .attr("text-anchor", "middle").text("Share of all points (%)");
}

/* ---------- text ---------- */

function tooltipRows(d, he, cs, kase) {
  const rows = [
    ["Share of points", pct(d.share, 1)],
    ["95% CI", ci(d.ci_low, d.ci_high, 1)],
    ["Points in bin", num(d.count)],
    ["Points in slice", num(d.n_points)],
    ["Matches", num(d.n_matches)]
  ];
  if (d.masked) rows.push(["Note", "masked (n < 30)"]);
  if (he) rows.push(["Hawk-Eye share", `${pct(he.share, 1)} ${ci(he.ci_low, he.ci_high, 1)}`],
    ["Hawk-Eye points / matches", `${num(he.count)} / ${num(he.n_matches)}`]);
  if (cs) rows.push([`Case: ${kase.label}`, `${pct(cs.share, 1)} (${num(cs.count)} of ${num(kase.n_points)})`]);
  return rows;
}

function sliceName(state) {
  const g = GENDER_LABEL[state.gender];
  const s = state.surface === "all" ? "all surfaces" : state.surface.toLowerCase();
  return `${state.gender === "all" ? "Men and women" : g}, ${s}`;
}

// Plain string assembly from the JSON shares; no inference.
function takeawayText(bins, slice, state) {
  const rows = byBin(slice);
  const first = rows.get(bins[0]);
  const last = rows.get(bins[bins.length - 1]);
  if (!first || !last) return "No data for this selection.";
  const upTo = bins[0].split("–").pop();
  const atLeast = parseInt(bins[bins.length - 1], 10);
  return `${pct(first.share)} of points end within ${upTo} shots; ${pct(last.share)} last ${atLeast} shots or more (${sliceName(state)}).`;
}

function noteText(data, slice, heRows) {
  const mm = data.meta;
  let text = `Sample ${mm.sample}: ${mm.description}, ${mm.period}, ${num(mm.matches)} matches, ${num(mm.points)} points. ` +
    `Rally length follows ${mm.rally_definition}. Error bars: ${mm.ci_method}. In charted matches only.`;
  if (slice.length) text += ` This slice: ${num(slice[0].n_points)} points, ${num(slice[0].n_matches)} matches.`;
  if (heRows?.length) {
    const h = data.crosscheck_he.meta;
    text += ` Outline: Sample ${h.sample}, ${h.description}, ${h.period}; this slice ${num(heRows[0].n_points)} points, ` +
      `${num(heRows[0].n_matches)} matches (${num(h.excluded_points)} points with invalid rally length excluded overall).`;
  }
  if (data.is_mock) text += " MOCK DATA — not results.";
  return text;
}

function legendHTML(theme, state, slice, heOn, kase) {
  const fill = theme.role.accent;
  const icon = inner => `<svg width="18" height="12" viewBox="0 0 18 12" aria-hidden="true">${inner}</svg>`;
  const items = [
    `<span>${icon(`<rect x="2" y="1" width="14" height="10" fill="${fill}"/>`)}Sample M (${sliceName(state)})</span>`,
    `<span>${icon(`<path d="M6 2H12M9 2V10M6 10H12" stroke="${theme.color.ink}" fill="none"/>`)}95% CI (bootstrap)</span>`
  ];
  if (slice.some(d => d.masked)) items.push(`<span><i class="swatch masked-swatch"></i>Masked: n &lt; ${theme.MASK_N}</span>`);
  if (heOn) items.push(`<span>${icon(`<rect x="3" y="1.5" width="12" height="9" fill="none" stroke="${theme.color.ink2}" stroke-width="1.5" stroke-dasharray="4 2"/>`)}Hawk-Eye 2019–2021 (outline)</span>`);
  if (kase) items.push(`<span>${icon(`<path d="M0 6H18" stroke="${theme.color.ink}" stroke-width="1.5"/><path d="M9 1L14 6L9 11L4 6Z" fill="${theme.color.ink}"/>`)}Case: ${escapeHTML(kase.label)} (${kase.gender === "M" ? "men" : "women"}, ${kase.surface.toLowerCase()})</span>`);
  return items.join("");
}

/* ---------- small DOM helpers ---------- */

function append(parent, tag, className) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  parent.append(el);
  return el;
}

const escapeHTML = text => String(text).replace(/[&<>"]/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[ch]));
