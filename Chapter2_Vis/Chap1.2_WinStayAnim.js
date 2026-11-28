// Figure 1.2, animation layer for panel (d) (animation.md 1.2): win-stay, all points vs break points.
// Two steps. One row per gender: the probability of repeating the previous direction after a won point (blue) and
// after a lost point (grey), each with its CI, joined by a segment whose width grows with the gap. 50% reference.
// The gap and its CI are printed at the right. The break-point caption was chosen in Python from the interaction
// test (winstay_states.json `interaction`), so it never claims more than the data supports.

import { createSlider, between } from "../Shared_Vis/anim/sliderController.js";
import { stageLayers } from "../Shared_Vis/anim/layers.js";
import { lerp } from "../Shared_Vis/anim/interp.js";
import { animShell, pp, swatch } from "../Shared_Vis/anim/ui.js";
import { pct, num } from "../Shared_Vis/format.js";

const DATA = "Data/processed/ch2/winstay_states.json";
const ANIM_ID = "1.2-winstay";
const SUBSETS = ["all", "break_point"];
const ROWS = [["M", "Men"], ["W", "Women"]];

export const meta = {
  id: "Chap1.2-anim",
  title: "Win-stay: all points vs break points",
  takeaway: "On break points the win-stay gap widens for women; men barely change.",
  data: [DATA]
};

export async function render(container, ctx) {
  const { d3, theme, tooltip, loadJSON } = ctx;
  const data = await loadJSON(DATA);
  animShell(container, ctx, {
    id: ANIM_ID, defaults: {},
    legend: () => legendHTML(theme),
    note: () => noteText(data),
    mount: ({ plot, state, isStatic }) => {
      const steps = data.meta.steps.map((label, i) => ({ label, caption: data.meta.captions[i] }));
      return createSlider(plot, {
        d3, id: ANIM_ID, label: "Points compared", steps, static: isStatic, initial: state.pos, printColumns: 2,
        build: (el, { small }) => buildChart({ d3, theme, tooltip, el, small, data })
      });
    }
  });
}

function buildChart({ d3, theme, tooltip, el, small, data }) {
  const W = small ? 340 : Math.max(theme.size.minWidth, el.clientWidth || 720);
  const rowH = small ? 46 : 64, top = small ? 22 : 34;
  const H = top + ROWS.length * rowH + (small ? 26 : 44);
  const m = { l: small ? 52 : 80, r: small ? 70 : 170 };
  const { svg } = stageLayers(d3, el, W, H, { label: "Probability of repeating the serve direction after a won or lost point, men and women" });
  const cellOf = (g, sub) => data.rows.find(r => r.gender === g && r.subset === sub);
  const rows = ROWS.map(([g, label]) => ({ g, label, cells: SUBSETS.map(sub => cellOf(g, sub)) }));
  const vals = rows.flatMap(r => r.cells.flatMap(c => [...c.after_win_ci, ...c.after_loss_ci])).concat(0.5);
  const x = d3.scaleLinear([d3.min(vals) - 0.01, d3.max(vals) + 0.01], [m.l, W - m.r]).nice();
  const yRow = i => top + i * rowH + rowH / 2;
  const win = theme.role.server, loss = theme.role.neutral;

  x.ticks(small ? 4 : 6).forEach(v => {
    svg.append("line").attr("class", "grid-line").attr("x1", x(v)).attr("x2", x(v)).attr("y1", top).attr("y2", top + ROWS.length * rowH);
    svg.append("text").attr("class", "tick").attr("text-anchor", "middle").attr("x", x(v)).attr("y", top + ROWS.length * rowH + 14).text(pct(v, 0));
  });
  svg.append("line").attr("class", "ref-tick").attr("x1", x(0.5)).attr("x2", x(0.5)).attr("y1", top - 6).attr("y2", top + ROWS.length * rowH);
  svg.append("text").attr("class", "ref-label").attr("text-anchor", "middle").attr("x", x(0.5)).attr("y", top - 10).text("50%");
  if (!small) {
    svg.append("text").attr("class", "axis-title").attr("text-anchor", "middle").attr("x", (m.l + W - m.r) / 2).attr("y", H - 6)
      .text("Repeats the previous serve direction on that court (%)");
    svg.append("text").attr("class", "panel-title").attr("x", W - m.r + 14).attr("y", top - 10).text("won − lost");
  }

  const draws = rows.map((r, i) => {
    const gRow = svg.append("g");
    const y = yRow(i);
    gRow.append("text").attr("class", "axis-title").attr("x", 0).attr("y", y).attr("dy", "0.32em").text(r.label);
    const seg = gRow.append("line").attr("stroke", theme.color.ink2).attr("stroke-linecap", "round").attr("y1", y).attr("y2", y);
    const mk = (colour, dy) => ({
      ci: gRow.append("line").attr("stroke", colour).attr("stroke-width", 1.5).attr("y1", y + dy).attr("y2", y + dy),
      dot: gRow.append("circle").attr("r", small ? 4.5 : 6.5).attr("cy", y + dy).attr("fill", colour).attr("stroke", theme.color.surface).attr("stroke-width", 1.2)
    });
    // CIs drawn slightly above/below the line so overlapping intervals stay readable.
    const w = mk(win, -6), l = mk(loss, 6);
    const diffText = gRow.append("text").attr("class", small ? "tick" : "anim-readout").attr("x", W - m.r + 14).attr("y", y).attr("dy", "0.32em");
    let cur = { a: 0, b: 0, t: 0 };
    const v = f => lerp(f(r.cells[cur.a]), f(r.cells[cur.b]), cur.t);
    if (!small) {
      const tip = key => () => {
        const c = r.cells[Math.round(cur.a + cur.t)];
        const isWin = key === "after_win";
        return [`${r.label}, ${c.subset === "all" ? "all points" : "break points"}`, [
          [isWin ? "Repeat after a won point" : "Repeat after a lost point", `${pct(c[key], 1)} [${pct(c[`${key}_ci`][0], 1)}, ${pct(c[`${key}_ci`][1], 1)}]`],
          ["Pairs", num(isWin ? c.n_after_win : c.n_after_loss)]]];
      };
      tooltip.attach(w.dot, tip("after_win"));
      tooltip.attach(l.dot, tip("after_loss"));
    }
    return pos => {
      cur = between(pos, SUBSETS.length);
      const aw = v(c => c.after_win), al = v(c => c.after_loss), d = v(c => c.diff);
      seg.attr("x1", x(aw)).attr("x2", x(al)).attr("stroke-width", 1.5 + Math.abs(d) * (small ? 40 : 70));
      w.dot.attr("cx", x(aw)); l.dot.attr("cx", x(al));
      w.ci.attr("x1", x(v(c => c.after_win_ci[0]))).attr("x2", x(v(c => c.after_win_ci[1])));
      l.ci.attr("x1", x(v(c => c.after_loss_ci[0]))).attr("x2", x(v(c => c.after_loss_ci[1])));
      diffText.text(small ? pp(d) : `${pp(d)} [${pp(v(c => c.diff_ci[0]))}, ${pp(v(c => c.diff_ci[1]))}]`);
    };
  });
  return pos => draws.forEach(f => f(pos));
}

function legendHTML(theme) {
  return [`<span>${swatch.dot(theme.role.server)}after a won point</span>`, `<span>${swatch.dot(theme.role.neutral)}after a lost point</span>`,
    `<span>${swatch.line(theme.color.ink2, 4)}gap (thicker = larger)</span>`, `<span>${swatch.line(theme.role.server, 1.5)}95% CI</span>`].join("");
}

function noteText(data) {
  const m = data.meta;
  const inter = data.interaction.filter(r => r.gender !== "all")
    .map(r => `${r.gender === "M" ? "men" : "women"} ${pp(r.interaction)} [${pp(r.ci[0])}, ${pp(r.ci[1])}]${r.significant ? "" : ", not significant"}`).join("; ");
  return `Sample M: ${m.description}, ${num(m.matches)} matches, ${m.period}; in charted matches only. Pairs: ${m.pairs}. ` +
    `${m.win_stay}. Break points vs other points (interaction): ${inter}; ${m.interaction}.`;
}
