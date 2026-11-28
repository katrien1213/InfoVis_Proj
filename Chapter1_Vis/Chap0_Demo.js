// Pipeline check, not a real figure: proves D3 loading, JSON fetch, tooltip,
// responsive SVG, CI whiskers, masked hatch and the MOCK watermark all work.
// Delete this file and its CHARTS entry once real Chapter 1 charts exist.

import { pct, ci, num, nLabel } from "../Shared_Vis/format.js";

const DATA = "Data/processed/_mock/chap0_demo.json";

export const meta = {
  id: "Chap0",
  title: "Pipeline check (demo)",
  takeaway: "MOCK — not a result. Checks that charts load, resize and show tooltips.",
  data: [DATA]
};

const GENDER_LABEL = { M: "Men", W: "Women" };

export async function render(container, ctx) {
  const { d3, theme, tooltip, loadJSON, options = {} } = ctx;
  const compact = Boolean(options.compact);
  const data = await loadJSON(DATA);
  container.replaceChildren();

  const rows = data.rows;
  const bins = [...new Set(rows.map(d => d.rally_bin))];
  const genders = [...new Set(rows.map(d => d.gender))];
  const totalN = d3.sum(rows, d => d.n);

  if (!compact) container.append(legend(theme, genders));

  // Width follows the container; the viewBox keeps the drawing crisp at any size.
  const width = Math.max(theme.size.minWidth, container.clientWidth || 640);
  const height = compact ? 120 : Math.round(Math.min(360, Math.max(240, width * 0.45)));
  const m = compact ? theme.size.compactMargin : theme.size.margin;

  const svg = d3.select(container).append("svg")
    .attr("viewBox", `0 0 ${width} ${height}`)
    .attr("role", "img")
    .attr("aria-label", `${data.metric} by rally length and gender (mock data)`);

  // Watermark first so it sits behind the marks.
  if (data.is_mock) theme.addMockWatermark(svg, width, height);
  const hatch = theme.addMaskedPattern(svg);

  const x = d3.scaleBand().domain(bins).range([m.left, width - m.right]).paddingInner(0.25).paddingOuter(0.1);
  const xg = d3.scaleBand().domain(genders).range([0, x.bandwidth()]).padding(0.08);
  const y = d3.scaleLinear().domain([0, 1]).range([height - m.bottom, m.top]);
  // Gender is a shape, never a colour (fix.md ②): women's bars are hollow.
  const fill = g => theme.genderMark(g, theme.role.accent, theme.color.surface).fill;

  if (!compact) drawAxes(svg, { x, y, width, height, m, metric: data.metric });

  const cell = svg.append("g").selectAll("g").data(rows).join("g")
    .attr("transform", d => `translate(${x(d.rally_bin) + xg(d.gender)},0)`);

  cell.append("rect")
    .attr("class", "mark")
    .attr("y", d => y(d.value)).attr("height", d => y(0) - y(d.value))
    .attr("width", xg.bandwidth())
    .attr("fill", d => d.masked ? hatch : fill(d.gender))
    .attr("stroke", theme.role.accent).attr("stroke-width", 1.4);

  // CI whisker: vertical line with caps.
  const cx = xg.bandwidth() / 2;
  const cap = Math.min(6, xg.bandwidth() / 4);
  const whisker = cell.append("g").attr("stroke", theme.color.ink).attr("stroke-width", 1);
  whisker.append("line").attr("x1", cx).attr("x2", cx).attr("y1", d => y(d.ci_low)).attr("y2", d => y(d.ci_high));
  whisker.append("line").attr("x1", cx - cap).attr("x2", cx + cap).attr("y1", d => y(d.ci_low)).attr("y2", d => y(d.ci_low));
  whisker.append("line").attr("x1", cx - cap).attr("x2", cx + cap).attr("y1", d => y(d.ci_high)).attr("y2", d => y(d.ci_high));

  // Full-height transparent hit area: thin bars are hard to hover otherwise.
  const hit = cell.append("rect")
    .attr("class", "hit")
    .attr("y", m.top).attr("height", y(0) - m.top).attr("width", xg.bandwidth())
    .attr("aria-label", d => `${GENDER_LABEL[d.gender]}, rally ${d.rally_bin}: ${pct(d.value)}`);
  tooltip.attach(hit, d => [
    `${GENDER_LABEL[d.gender] ?? d.gender} · rally ${d.rally_bin} shots`,
    [[data.metric, pct(d.value, 1)], ["95% CI", ci(d.ci_low, d.ci_high, 1)], ["Points", num(d.n)],
      ...(d.masked ? [["Note", "masked (n < 30)"]] : [])]
  ]);

  if (!compact) {
    const note = document.createElement("p");
    note.className = "data-note";
    note.textContent = `Data: sample ${data.sample} (mock), ${num(data.matches)} matches, ${data.period}; ${nLabel(totalN)} points. ` +
      `Whiskers: ${data.ci_method} CI. In charted matches only (MCP is volunteer-annotated).`;
    container.append(note);
  }
}

function drawAxes(svg, { x, y, width, height, m, metric }) {
  svg.append("g").attr("class", "grid")
    .selectAll("line").data(y.ticks(5)).join("line")
    .attr("class", "grid-line")
    .attr("x1", m.left).attr("x2", width - m.right)
    .attr("y1", d => y(d)).attr("y2", d => y(d));

  svg.append("g").attr("transform", `translate(${m.left},0)`)
    .call(g => g.selectAll("text").data(y.ticks(5)).join("text")
      .attr("class", "tick").attr("x", -6).attr("y", d => y(d)).attr("dy", "0.32em")
      .attr("text-anchor", "end").text(d => pct(d)));

  svg.append("line").attr("class", "axis-line")
    .attr("x1", m.left).attr("x2", width - m.right).attr("y1", y(0)).attr("y2", y(0));

  svg.append("g").selectAll("text").data(x.domain()).join("text")
    .attr("class", "tick").attr("x", d => x(d) + x.bandwidth() / 2).attr("y", y(0) + 16)
    .attr("text-anchor", "middle").text(d => d);

  svg.append("text").attr("class", "axis-title")
    .attr("x", (m.left + width - m.right) / 2).attr("y", height - 6)
    .attr("text-anchor", "middle").text("Rally length (shots, bin)");

  svg.append("text").attr("class", "axis-title")
    .attr("transform", `translate(12,${(m.top + height - m.bottom) / 2}) rotate(-90)`)
    .attr("text-anchor", "middle").text(`${metric} (%)`);
}

// HTML legend reuses the site's .figure-legend / .swatch styles.
function legend(theme, genders) {
  const fill = g => theme.genderMark(g, theme.role.accent, theme.color.surface).fill;
  const div = document.createElement("div");
  div.className = "figure-legend";
  div.setAttribute("aria-label", "Legend");
  div.innerHTML = genders.map(g =>
    `<span><i class="swatch" style="background:${fill(g)};border:1.4px solid ${theme.role.accent}"></i>${GENDER_LABEL[g] ?? g}</span>`).join("") +
    `<span><i class="swatch masked-swatch"></i>Masked: n &lt; ${theme.MASK_N}, interpret with caution</span>` +
    `<span>— 95% CI</span>`;
  return div;
}
