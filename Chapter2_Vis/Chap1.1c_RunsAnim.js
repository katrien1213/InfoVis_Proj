// Figure 1.1, explanatory animation for panel (c) (animation.md 1.1(c)): see "switching too often" with your own eyes.
// Three real first-serve sequences from M (too often / about right / too rarely). A continuous slider runs from the
// first serve to the last; squares appear one by one (T and Wide in two neutral tones, not the server/returner hues),
// a short bar marks every change of direction, and the readouts and the z pointer follow the running counts in
// runs_example_sequences.json (each prefix's own expected switches and z). The static (c) panel above is unchanged.

import { createSlider, between } from "../Shared_Vis/anim/sliderController.js";
import { stageLayers } from "../Shared_Vis/anim/layers.js";
import { lerp } from "../Shared_Vis/anim/interp.js";
import { animShell, append, signed, swatch } from "../Shared_Vis/anim/ui.js";
import { num, pct } from "../Shared_Vis/format.js";

const DATA = "Data/processed/ch2/runs_example_sequences.json";
const ANIM_ID = "1.1c-runs";
const PLAY_MS = 300;   // animation.md: 300 ms per serve
const KIND_LABEL = { many: "Switches too often", normal: "About right", few: "Switches too rarely" };
const Z_MAX = 3.5;

export const meta = {
  id: "Chap1.1c-anim",
  title: "One server's sequence, serve by serve",
  takeaway: "A server who switches far more often than chance would is predictable in a way a runs test can see.",
  data: [DATA]
};

export async function render(container, ctx) {
  const { d3, theme, tooltip, loadJSON } = ctx;
  const data = await loadJSON(DATA);
  const kinds = data.sequences.map(q => [q.kind, KIND_LABEL[q.kind] ?? q.verdict]);
  animShell(container, ctx, {
    id: ANIM_ID, defaults: { kind: data.sequences[0].kind },
    controls: [["Sequence", "kind", kinds]],
    legend: () => legendHTML(theme),
    note: s => noteText(data, seqOf(data, s)),
    mount: ({ plot, state, isStatic }) => {
      const q = seqOf(data, state);
      // Each sequence starts from its first serve; Play then walks through it.
      if (state.lastKind !== state.kind) { state.pos = 0; state.lastKind = state.kind; }
      const all = q.dirs.map((d, i) => ({ label: `Serve ${i + 1}`, caption: i === q.n - 1 ? endCaption(q) : `Serve ${i + 1} of ${q.n}: ${d}, point ${q.won[i] ? "won" : "lost"}.` }));
      // The print view shows three moments (first, middle, last) rather than every serve.
      const pick = isStatic ? [0, Math.floor((q.n - 1) / 2), q.n - 1] : null;
      const steps = pick ? pick.map(i => all[i]) : all;
      const handle = createSlider(plot, {
        d3, id: ANIM_ID, label: "Serve number", steps, static: isStatic, initial: state.pos, playMs: PLAY_MS,
        mode: "continuous", tickIndices: [0, Math.floor((q.n - 1) / 2), q.n - 1], printColumns: 1,
        build: (el, { small }) => {
          const drawAt = buildChart({ d3, theme, tooltip, el, small, q });
          return pos => drawAt(pick ? pick[Math.round(pos)] : pos);
        }
      });
      if (!isStatic) {
        const link = append(plot, "p", "chart-subnote");
        link.textContent = `Across ${num(data.meta.all_sequences)} sequences, ${pct(data.meta.share_too_many_switches, 0)} switch too often, like the first one (see panel (c) above).`;
      }
      return handle;
    }
  });
}

const seqOf = (data, s) => data.sequences.find(q => q.kind === s.kind) ?? data.sequences[0];

function endCaption(q) {
  const closest = q.meets_threshold ? "" : " (the closest sequence available; none crosses the threshold)";
  return `${q.caption}${closest}`;
}

function buildChart({ d3, theme, el, small, q, tooltip }) {
  const W = small ? 640 : Math.max(theme.size.minWidth, el.clientWidth || 760);
  const gaugeW = small ? 150 : Math.min(220, W * 0.28);
  const rowW = W - gaugeW - 24;
  const cell = Math.min(26, rowW / q.n);
  const H = small ? 112 : 136;
  const top = small ? 26 : 34;
  const { svg } = stageLayers(d3, el, W, H, { label: `First serves of ${q.server}, T or Wide, with running switch count and z` });
  const tone = { T: theme.role.accent, Wide: theme.role.neutralLight };
  svg.append("text").attr("class", "panel-title").attr("x", 0).attr("y", 14).text(`${q.server} · ${q.match} · ${q.side} court · ${q.n} first serves`);

  // Squares and switch bars; opacity rises as the slider passes each serve, so they appear one by one.
  const g = svg.append("g");
  const serves = q.dirs.map((d, i) => ({ d, i }));
  const squares = g.selectAll("rect").data(serves).join("rect")
    .attr("x", s => s.i * cell + 1).attr("y", top).attr("width", cell - 2).attr("height", cell - 2)
    .attr("fill", s => tone[s.d]).attr("stroke", theme.color.ink3).attr("stroke-width", 0.5);
  const letters = g.selectAll("text.lbl").data(serves).join("text").attr("class", "tick").attr("text-anchor", "middle")
    .attr("x", s => s.i * cell + cell / 2).attr("y", top + cell + 11).attr("font-size", Math.min(10, cell * 0.45))
    .text(s => (cell >= 16 ? (s.d === "T" ? "T" : "W") : ""));
  const switches = q.dirs.map((d, i) => i > 0 && d !== q.dirs[i - 1] ? i : null).filter(i => i != null);
  const bars = g.selectAll("line.sw").data(switches).join("line").attr("stroke", theme.color.ink).attr("stroke-width", 2)
    .attr("x1", i => i * cell).attr("x2", i => i * cell).attr("y1", top - 6).attr("y2", top + cell + 2);
  if (!small) tooltip.attach(squares, s => [`Serve ${s.i + 1}`, [["Direction", s.d], ["Point", q.won[s.i] ? "won by server" : "lost"]]]);

  const readA = svg.append("text").attr("class", small ? "anim-readout" : "anim-readout-big").attr("x", 0).attr("y", top + cell + (small ? 40 : 56));
  const readB = svg.append("text").attr("class", small ? "anim-readout" : "anim-readout-big").attr("x", small ? 260 : Math.min(rowW * 0.6, 380)).attr("y", top + cell + (small ? 40 : 56));

  // z gauge: −3.5 … 3.5 with marks at ±1.96 and 0.
  const gx0 = W - gaugeW, gy = top + 24;
  const z = d3.scaleLinear([-Z_MAX, Z_MAX], [gx0, W - 6]);
  svg.append("rect").attr("x", z(-1.96)).attr("width", z(1.96) - z(-1.96)).attr("y", gy - 6).attr("height", 12).attr("fill", theme.color.grid);
  svg.append("line").attr("stroke", theme.color.ink3).attr("x1", z(-Z_MAX)).attr("x2", z(Z_MAX)).attr("y1", gy).attr("y2", gy);
  [-1.96, 0, 1.96].forEach(v => {
    svg.append("line").attr("stroke", theme.color.ink2).attr("x1", z(v)).attr("x2", z(v)).attr("y1", gy - 8).attr("y2", gy + 8);
    svg.append("text").attr("class", "tick").attr("text-anchor", "middle").attr("x", z(v)).attr("y", gy + 20).text(v === 0 ? "0" : signed(v, 2));
  });
  svg.append("text").attr("class", "tick").attr("x", z(-Z_MAX)).attr("y", gy + 34).text("← too rarely");
  svg.append("text").attr("class", "tick").attr("text-anchor", "end").attr("x", z(Z_MAX)).attr("y", gy + 34).text("too often →");
  const pointer = svg.append("path").attr("d", "M0,0 L-6,-11 L6,-11 Z").attr("fill", theme.color.ink);
  const verdict = svg.append("text").attr("class", "anim-readout").attr("text-anchor", "middle").attr("x", (gx0 + W) / 2).attr("y", gy + 52);

  return pos => {
    const { a, b, t } = between(pos, q.n);
    const shown = s => Math.max(0, Math.min(1, pos - s.i + 1));
    squares.attr("opacity", shown);
    letters.attr("opacity", shown);
    bars.attr("opacity", i => Math.max(0, Math.min(1, pos - i + 1)));
    const k = q.steps[Math.round(pos)];
    readA.text(`Switches: ${k.switches}` + (k.expected == null ? "" : ` (expected ${k.expected.toFixed(1)})`));
    const za = q.steps[a].z, zb = q.steps[b].z;
    const zv = za == null ? zb : zb == null ? za : lerp(za, zb, t);
    readB.text(zv == null ? "z = —" : `z = ${signed(zv, 2)}`);
    pointer.attr("opacity", zv == null ? 0 : 1).attr("transform", `translate(${z(Math.max(-Z_MAX, Math.min(Z_MAX, zv ?? 0)))},${gy - 3})`);
    // The verdict fades in over the last serve only.
    verdict.text(q.verdict).attr("opacity", Math.max(0, pos - (q.n - 2)));
  };
}

function legendHTML(theme) {
  return [`<span>${swatch.rect(theme.role.accent)}T serve</span>`, `<span>${swatch.rect(theme.role.neutralLight)}Wide serve</span>`,
    `<span><svg viewBox="0 0 18 12"><line x1="9" x2="9" y1="0" y2="12" stroke="${theme.color.ink}" stroke-width="2"/></svg>change of direction</span>`,
    `<span>shaded band: |z| &lt; 1.96 (consistent with random switching)</span>`].join("");
}

function noteText(data, q) {
  const m = data.meta;
  return `Sample M: ${m.description}, ${m.period}; in charted matches only. Example: ${q.server}, ${q.match} (${q.match_id}). ` +
    `Selection: ${m.selection}. Running values: ${m.running}. Final z here = ${signed(q.z, 3)}; z in panel (c) = ${signed(q.z_in_figure, 3)}.`;
}
