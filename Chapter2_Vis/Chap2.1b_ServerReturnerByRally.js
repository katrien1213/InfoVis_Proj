// Figure 3.1 (formerly 2.1b) — the server's edge by rally length. (a) Share of points won by the server and by
// the returner per rally-length bin (match-bootstrap CIs), with the server's edge (server rate − 50%) as a line
// and CI band on the "equal shots per player" bins (each bin pairs an odd and an even length); MCP's own bins
// as a toggle. (b) "Why the bins are paired": points by exact rally length — with MCP's count the last counted
// shot always belongs to the point winner, so odd lengths go to the server. Collapsed on screen; after the
// caption in print. Reads JSON only.

import { pct, ci, num } from "../Shared_Vis/format.js";

const pp = (v, d = 1) => `${v >= 0 ? "+" : "−"}${Math.abs(v * 100).toFixed(d)} pp`;

// Produced by src/ch2_rally_win_by_role.py; fields in Data/processed/ch2/rally_win_by_role.md.
const DATA = "Data/processed/ch2/rally_win_by_role.json";

export const meta = {
  id: "Chap2.1b",
  title: "Server and returner by rally length",
  takeaway: "The server's advantage fades as rallies get longer.",
  data: [DATA]
};

const GENDERS = [["all", "All"], ["M", "Men"], ["W", "Women"]];
const SURFACES = [["all", "All"], ["Hard", "Hard"], ["Clay", "Clay"], ["Grass", "Grass"]];
const BINSETS = [["balanced", "Equal shots per player"], ["mcp", "MCP bins (1–3, 4–6, 7–9, 10+)"]];
// Rally lengths covered by each bin label (double faults, length 0, sit in the first bin of either set).
const RANGES = { "0–2": [0, 2], "3–4": [3, 4], "5–6": [5, 6], "7–8": [7, 8], "9–10": [9, 10], "11+": [11, 99],
  "1–3": [0, 3], "4–6": [4, 6], "7–9": [7, 9], "10+": [10, 99] };
const DURATION = 300;
const states = new WeakMap();

export async function render(container, ctx) {
  const { d3, theme, tooltip, loadJSON, options = {} } = ctx;
  const compact = Boolean(options.compact);
  const data = await loadJSON(DATA);

  const state = states.get(container) ?? { gender: "all", surface: "all", binset: "balanced" };
  states.set(container, state);
  if (compact) Object.assign(state, { gender: "all", surface: "all", binset: "balanced" });
  const color = { server: theme.role.server, returner: theme.role.returner };

  container.replaceChildren();
  const sync = compact ? null : buildControls(container, state, () => update(true));
  const takeaway = compact ? null : append(container, "p", "chart-takeaway");
  const legend = compact ? null : append(container, "div", "figure-legend");
  if (legend) legend.innerHTML = legendHTML(theme, color);
  const plot = append(container, "div", "chart-plot");
  const note = compact ? null : append(container, "p", "data-note");
  // (b) explains a counting artefact, not a finding (fix.md 3.1 ①): collapsed on screen, and in print a small
  // figure after the caption.
  const why = compact ? null : buildWhy(container, { d3, theme, tooltip, color, static: Boolean(options.static) });

  const chart = buildChart({ d3, theme, tooltip, plot, compact, color, onBin: bin => why?.link(bin) });
  update(false);

  function update(animate) {
    const match = r => r.gender === state.gender && r.surface === state.surface;
    const bins = state.binset === "balanced" ? data.balanced_bins : data.bins;
    const cells = (state.binset === "balanced" ? data.balanced : data.cells).filter(match);
    chart.draw({ bins, cells, edge: state.binset === "balanced", animate });
    if (compact) return;
    sync();
    takeaway.textContent = takeawayText(cells, state);
    note.textContent = noteText(data, state);
    why.update(data.by_length.filter(match), bins);
  }
}

/* ---------- controls ---------- */

function buildControls(container, state, onChange) {
  const wrap = append(container, "div", "chart-controls");
  const syncs = [["Gender", "gender", GENDERS], ["Surface", "surface", SURFACES], ["Bins", "binset", BINSETS]]
    .map(([label, key, choices]) => {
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

/* ---------- (a) points won by rally length, with the server's edge ---------- */

function buildChart({ d3, theme, tooltip, plot, compact, color, onBin }) {
  const width = Math.max(theme.size.minWidth, plot.clientWidth || 680);
  const A = compact ? { top: 8, h: 130 } : { top: 24, h: 250 };
  const height = compact ? A.top + A.h + 24 : A.top + A.h + 70;
  const left = compact ? 8 : 52, right = compact ? 8 : 70;
  const svg = d3.select(plot).append("svg").attr("viewBox", `0 0 ${width} ${height}`).attr("role", "img")
    .attr("aria-label", "Share of points won by server and returner by rally length, with the server's edge over 50%");
  const hatch = theme.addMaskedPattern(svg);

  const xa = d3.scaleBand().range([left, width - right]).paddingInner(0.3).paddingOuter(0.08);
  const xr = d3.scaleBand().domain(["server", "returner"]).padding(0.06);
  const ya = d3.scaleLinear().domain([0, 1]).range([A.top + A.h, A.top]);
  const baseA = A.top + A.h;
  if (!compact) {
    svg.append("text").attr("class", "panel-title").attr("x", 0).attr("y", A.top - 10)
      .text("(a) Share of points won, by rally length");
    const ticks = [0, 0.25, 0.5, 0.75, 1];
    svg.append("g").selectAll("line").data(ticks).join("line").attr("class", "grid-line")
      .attr("x1", left).attr("x2", width - right).attr("y1", d => ya(d)).attr("y2", d => ya(d));
    svg.append("g").selectAll("text").data(ticks).join("text").attr("class", "tick").attr("x", left - 8)
      .attr("y", d => ya(d)).attr("dy", "0.32em").attr("text-anchor", "end").text(d => pct(d));
    svg.append("text").attr("class", "axis-title").attr("transform", `translate(14,${A.top + A.h / 2}) rotate(-90)`)
      .attr("text-anchor", "middle").text("Points won (%)");
    svg.append("text").attr("class", "axis-title").attr("x", (left + width - right) / 2).attr("y", baseA + 54)
      .attr("text-anchor", "middle").text("Rally length (shots, MCP count: incl. serve, excl. the error shot)");
  }
  svg.append("line").attr("class", "axis-line").attr("x1", left).attr("x2", width - right).attr("y1", baseA).attr("y2", baseA);
  svg.append("line").attr("x1", left).attr("x2", width - right).attr("y1", ya(0.5)).attr("y2", ya(0.5))
    .attr("stroke", theme.color.ink2).attr("stroke-dasharray", "3 3");
  // Right axis: the server's edge (server rate − 50%) on the same geometry, so the dashed 50% line is "no edge".
  const gEdgeAxis = svg.append("g");
  const gA = svg.append("g"), gAW = svg.append("g").attr("stroke", theme.color.ink), gEdge = svg.append("g"),
    gAL = svg.append("g"), gAX = svg.append("g"), gAH = svg.append("g");

  const fillFor = (role, d) => d.masked ? hatch : role === "server" ? color.server : theme.color.surface;

  function draw({ bins, cells, edge, animate }) {
    const t = svg.transition().duration(animate ? DURATION : 0);
    xa.domain(bins);
    xr.range([0, xa.bandwidth()]);
    const roles = cells.flatMap(c => ["server", "returner"].map(role => ({ ...c, role, rate: c[`${role}_rate`],
      lo: c[`${role}_ci_low`], hi: c[`${role}_ci_high`] })));
    const k = d => `${d.bin}|${d.role}`;
    const bx = d => xa(d.bin) + xr(d.role);

    gA.selectAll("rect").data(roles, k).join(
      enter => enter.append("rect").attr("x", bx).attr("width", xr.bandwidth()).attr("y", baseA).attr("height", 0),
      update => update,
      exit => exit.transition(t).attr("height", 0).attr("y", baseA).remove()
    ).attr("fill", d => fillFor(d.role, d)).attr("stroke", d => color[d.role]).attr("stroke-width", d => d.role === "server" ? 0 : 1.5)
      .attr("fill-opacity", d => d.role === "server" && edge ? 0.55 : 1)
      .attr("data-bin", d => d.bin).attr("class", "mark")
      .transition(t).attr("x", bx).attr("width", xr.bandwidth()).attr("y", d => ya(d.rate ?? 0)).attr("height", d => baseA - ya(d.rate ?? 0));

    const cap = Math.min(4, xr.bandwidth() / 4);
    const cx = d => bx(d) + xr.bandwidth() / 2;
    gAW.selectAll("path").data(roles, k).join("path").attr("fill", "none").attr("data-bin", d => d.bin)
      .transition(t).attr("d", d => d.rate == null ? "" :
        `M${cx(d) - cap},${ya(d.lo)}H${cx(d) + cap}M${cx(d)},${ya(d.lo)}V${ya(d.hi)}M${cx(d) - cap},${ya(d.hi)}H${cx(d) + cap}`);
    if (!compact) {
      gAL.selectAll("text").data(roles, k).join("text").attr("class", "point-label").attr("text-anchor", "middle")
        .style("font-size", "9.5px").text(d => pct(d.rate)).transition(t).attr("x", cx).attr("y", d => ya(d.hi ?? d.rate) - 4);
    }
    drawEdge(edge ? cells : [], cx);

    gAX.selectAll("text.bin").data(cells, d => d.bin).join("text").attr("class", "tick bin")
      .attr("text-anchor", "middle").style("fill", theme.color.ink2).style("font-size", compact ? null : "12px")
      .text(d => d.bin).transition(t).attr("x", d => xa(d.bin) + xa.bandwidth() / 2).attr("y", baseA + 15);
    if (!compact) {
      // Small and on its own line below the bin label, so it never crowds the axis labels (fix.md 3.1 ②).
      gAX.selectAll("text.n").data(cells, d => d.bin).join("text").attr("class", "tick n").attr("text-anchor", "middle")
        .style("font-size", "9px").style("fill", theme.color.ink3)
        .text(d => `${num(d.n)} pts · ${pct(d.share_of_points)}`)
        .transition(t).attr("x", d => xa(d.bin) + xa.bandwidth() / 2).attr("y", baseA + 30);
    }
    const hits = gAH.selectAll("rect").data(cells, d => d.bin).join("rect").attr("class", "hit")
      .attr("x", d => xa(d.bin)).attr("width", xa.bandwidth()).attr("y", A.top).attr("height", A.h)
      .attr("aria-label", d => `Rally length ${d.bin}: server won ${pct(d.server_rate)}`);
    tooltip.attach(hits, d => [`Rally length ${d.bin} shots`, [
      ["Server won", `${pct(d.server_rate, 1)} ${ci(d.server_ci_low, d.server_ci_high, 1)}`],
      ["Server's edge over 50%", `${pp(d.server_rate - 0.5)} [${pp(d.server_ci_low - 0.5)}, ${pp(d.server_ci_high - 0.5)}]`],
      ["Returner won", `${pct(d.returner_rate, 1)} ${ci(d.returner_ci_low, d.returner_ci_high, 1)}`],
      ["Points", `${num(d.n)} (${pct(d.share_of_points, 1)} of all)`]]]);
    hits.on("mouseenter.link focus.link", (e, d) => onBin(d.bin)).on("mouseleave.link blur.link", () => onBin(null));
  }

  // Line and CI band through the server bars: edge = server rate − 50%, read on the right-hand axis.
  function drawEdge(cells, cx) {
    gEdge.selectAll("*").remove();
    gEdgeAxis.selectAll("*").remove();
    if (!cells.length) return;
    const pts = cells.filter(c => c.server_rate != null).map(c => ({ ...c, x: cx({ bin: c.bin, role: "server" }) }));
    gEdge.append("path").attr("fill", color.server).attr("fill-opacity", 0.16)
      .attr("d", d3.area().x(p => p.x).y0(p => ya(p.server_ci_low)).y1(p => ya(p.server_ci_high))(pts));
    gEdge.append("path").attr("fill", "none").attr("stroke", color.server).attr("stroke-width", 2)
      .attr("d", d3.line().x(p => p.x).y(p => ya(p.server_rate))(pts));
    gEdge.selectAll("circle").data(pts).join("circle").attr("cx", p => p.x).attr("cy", p => ya(p.server_rate)).attr("r", 3)
      .attr("fill", color.server).attr("stroke", "var(--surface)");
    if (compact) return;
    // Inside the plot, above the % labels: the first label runs right from its bar, the last runs left.
    const half = xr.bandwidth() / 2;
    [pts[0], pts[pts.length - 1]].forEach((p, i) => gEdge.append("text").attr("class", "point-label")
      .attr("x", p.x + (i ? half : -half)).attr("y", ya(p.server_ci_high) - 20).attr("text-anchor", i ? "end" : "start")
      .style("fill", color.server).style("font-weight", 600)
      .text(`edge ${pp(p.server_rate - 0.5)} [${pp(p.server_ci_low - 0.5)}, ${pp(p.server_ci_high - 0.5)}]`));
    const x = width - right;
    [0, 0.25, 0.5].forEach(v => gEdgeAxis.append("text").attr("class", "tick").attr("x", x + 6).attr("y", ya(0.5 + v))
      .attr("dy", "0.32em").style("fill", color.server).text(pp(v, 0)));
    gEdgeAxis.append("text").attr("class", "axis-title").attr("text-anchor", "middle").style("fill", color.server)
      .attr("transform", `translate(${width - 8},${ya(0.75)}) rotate(90)`).text("Server's edge");
  }

  return { draw };
}

/* ---------- (b) why the bins are paired ---------- */

function buildWhy(container, { d3, theme, tooltip, color, static: isStatic }) {
  // Print: a plain block after the caption, drawn at once. Screen: collapsed, drawn when first opened.
  const wrap = isStatic ? append(container, "div", "chart-why") : append(container, "details", "chart-explore");
  const title = append(wrap, isStatic ? "p" : "summary", isStatic ? "panel-heading" : null);
  title.textContent = "Why the bins are paired: points by exact rally length";
  const plot = append(wrap, "div", "chart-plot");
  let last = null, svg = null;
  if (!isStatic) wrap.addEventListener("toggle", () => { if (wrap.open && last) draw(...last); });

  function update(lengths, bins) {
    last = [lengths, bins];
    if (isStatic || wrap.open) draw(lengths, bins);
  }

  function draw(lengths, bins) {
    plot.replaceChildren();
    const width = Math.max(theme.size.minWidth, plot.clientWidth || 680);
    const left = 52, right = 34, top = 14, h = isStatic ? 80 : 120;
    const base = top + h, height = base + (isStatic ? 52 : 70);
    svg = d3.select(plot).append("svg").attr("viewBox", `0 0 ${width} ${height}`).attr("role", "img")
      .attr("aria-label", "Points by exact rally length, split by who won the point");
    const labels = d3.range(0, 21).map(String).concat("21+");
    const xb = d3.scaleBand().domain(labels).range([left, width - right]).padding(0.14);
    const total = d3.sum(lengths, d => d.n);
    const rows = lengths.map(d => ({ ...d, share: d.n / total, serverShare: d.server_won / total }));
    const yb = d3.scaleLinear().domain([0, d3.max(rows, d => d.share) * 1.1]).nice().range([base, top]);
    const fs = isStatic ? "8.5px" : null;
    yb.ticks(3).forEach(v => {
      svg.append("line").attr("class", "grid-line").attr("x1", left).attr("x2", width - right).attr("y1", yb(v)).attr("y2", yb(v));
      svg.append("text").attr("class", "tick").attr("x", left - 8).attr("y", yb(v)).attr("dy", "0.32em").attr("text-anchor", "end")
        .style("font-size", fs).text(pct(v));
    });
    svg.append("line").attr("class", "axis-line").attr("x1", left).attr("x2", width - right).attr("y1", base).attr("y2", base);
    svg.append("g").selectAll("text").data(labels).join("text").attr("class", "tick").style("font-size", fs)
      .attr("x", d => xb(d) + xb.bandwidth() / 2).attr("y", base + 12).attr("text-anchor", "middle").text(d => d);
    svg.append("text").attr("class", "axis-title").attr("transform", `translate(14,${top + h / 2}) rotate(-90)`)
      .attr("text-anchor", "middle").text("Share of points");
    svg.append("text").attr("class", "axis-title").attr("x", (left + width - right) / 2).attr("y", height - 4)
      .attr("text-anchor", "middle").text("Exact rally length (0 = double fault); brackets: the bins used in (a)");
    // Stacked: server-won part (solid) under returner-won part (outline); for lengths <= 20 one part is empty.
    const parts = rows.flatMap(d => [
      { ...d, role: "server", y0: 0, y1: d.serverShare }, { ...d, role: "returner", y0: d.serverShare, y1: d.share }]);
    svg.append("g").selectAll("rect").data(parts).join("rect").attr("class", "len-mark").attr("data-length", d => d.length)
      .attr("x", d => xb(d.label)).attr("width", xb.bandwidth()).attr("y", d => yb(d.y1))
      .attr("height", d => Math.max(0, yb(d.y0) - yb(d.y1)))
      .attr("fill", d => d.role === "server" ? color.server : theme.color.surface)
      .attr("stroke", d => color[d.role]).attr("stroke-width", d => d.role === "server" ? 0 : 1.2);
    const hits = svg.append("g").selectAll("rect").data(rows).join("rect").attr("class", "hit")
      .attr("x", d => xb(d.label)).attr("width", xb.bandwidth()).attr("y", top).attr("height", h);
    tooltip.attach(hits, d => [`Rally length ${d.label}`, [["Points", `${num(d.n)} (${pct(d.share, 1)})`],
      ["Won by server", `${num(d.server_won)} (${pct(d.server_won / d.n, 1)})`]]]);
    hits.attr("tabindex", null);
    // Brackets: which exact lengths each bin of (a) covers.
    bins.forEach(b => {
      const [lo, hi] = RANGES[b];
      const x0 = xb(String(lo)), x1 = xb(hi > 20 ? "21+" : String(hi)) + xb.bandwidth();
      const g = svg.append("g").attr("class", "bracket").attr("data-bin", b);
      g.append("path").attr("fill", "none").attr("stroke", theme.color.ink3).attr("d", `M${x0 + 1},${base + 18}V${base + 23}H${x1 - 1}V${base + 18}`);
      g.append("text").attr("class", "tick").attr("text-anchor", "middle").style("font-size", fs)
        .attr("x", (x0 + x1) / 2).attr("y", base + 34).text(b);
    });
  }

  // Hovering a bin in (a) highlights the exact lengths it contains here (when open).
  function link(bin) {
    if (!svg) return;
    const range = bin ? RANGES[bin] : null;
    svg.classed("is-linking", Boolean(bin));
    svg.selectAll(".len-mark").classed("is-active", function () {
      const L = +this.getAttribute("data-length");
      return range ? L >= range[0] && L <= range[1] : false;
    });
    svg.selectAll(".bracket").classed("is-active", function () { return this.getAttribute("data-bin") === bin; });
  }

  return { update, link };
}

/* ---------- text ---------- */

function sliceName({ gender, surface }) {
  const g = { all: "men and women", M: "men", W: "women" }[gender];
  return `${g}, ${surface === "all" ? "all surfaces" : surface.toLowerCase()}`;
}

// String assembly from the JSON rates only.
function takeawayText(cells, state) {
  const first = cells[0], last = cells[cells.length - 1];
  if (!first || !last) return "No data for this selection.";
  if (state.binset === "mcp") {
    return `MCP bins: the server won ${cells.map(c => pct(c.server_rate)).join(", ")} of points (${cells.map(c => c.bin).join(", ")} shots) — ` +
      `the zigzag reflects odd vs even lengths (see "Why the bins are paired") — ${sliceName(state)}.`;
  }
  const edge = c => `${pp(c.server_rate - 0.5)} [${pp(c.server_ci_low - 0.5)}, ${pp(c.server_ci_high - 0.5)}]`;
  const verb = last.server_ci_low > 0.5 ? "and still" : "and";
  return `The server's edge over 50% is ${edge(first)} when the serve or return decides the point (${first.bin} shots), ` +
    `${verb} ${edge(last)} in rallies of ${last.bin} shots — ${sliceName(state)}.`;
}

function noteText(data, state) {
  const mm = data.meta, rec = mm.reconciliation;
  const src = state.binset === "mcp"
    ? `(a) MCP Rally table, ${num(mm.matches)} matches, ${num(mm.points)} points. ${mm.row_meaning} (agreement ${pct(rec.suffix_is_server_exact, 1)} and ${pct(rec.pl1_won_is_row_server_exact, 1)}).`
    : `(a) Bins pair each odd length with the next even one, from the parsed points (635 matches); "0–2" includes double faults.`;
  return `Sample ${mm.sample}: ${mm.description}, ${mm.period}. ${src} Rally length: ${mm.rally_definition}. ` +
    `Why the bins are paired: in the data the server won ${pct(data.parity.server_rate_odd_lengths)} of odd-length and ` +
    `${pct(data.parity.server_rate_even_lengths)} of even-length points: the last counted shot belongs to the point's winner. ` +
    `Server and returner bars describe the same points. Error bars: ${mm.ci_method}. In charted matches only.`;
}

function legendHTML(theme, color) {
  const icon = inner => `<svg width="18" height="12" viewBox="0 0 18 12" aria-hidden="true">${inner}</svg>`;
  return [
    `<span>${icon(`<rect x="2" y="1" width="14" height="10" fill="${color.server}"/>`)}Server won</span>`,
    `<span>${icon(`<rect x="1" y="3" width="16" height="6" fill="${color.server}" fill-opacity="0.16"/><path d="M1 6H17" stroke="${color.server}" stroke-width="2"/>`)}Server's edge over 50% (right axis), 95% CI band</span>`,
    `<span>${icon(`<rect x="2.5" y="1.5" width="13" height="9" fill="${theme.color.surface}" stroke="${color.returner}" stroke-width="1.5"/>`)}Returner won</span>`,
    `<span>${icon(`<path d="M6 2H12M9 2V10M6 10H12" stroke="${theme.color.ink}" fill="none"/>`)}95% CI (cluster bootstrap by match)</span>`,
    `<span>${icon(`<path d="M1 6H17" stroke="${theme.color.ink2}" stroke-dasharray="3 3"/>`)}50%</span>`
  ].join("");
}

function append(parent, tag, className) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  parent.append(el);
  return el;
}
