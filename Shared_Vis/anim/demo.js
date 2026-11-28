// Controller demo on MOCK data (animation.md §0 verification): drag, snap, play, interrupt, arrow keys,
// reduced motion and the #print small multiples can all be exercised here without touching a real figure.
import { createSlider, between } from "./sliderController.js";
import { joinByKey, lerp } from "./interp.js";
import { stageLayers } from "./layers.js";

const DATA = "Data/processed/_mock/anim_demo.json";
export const meta = { id: "AnimDemo", title: "Slider controller demo (MOCK)", takeaway: "Mock data only.", data: [DATA] };

export async function render(container, ctx) {
  const { d3, theme, tooltip, loadJSON, options = {} } = ctx;
  window.__anim?.[meta.id]?.destroy();
  container.replaceChildren();
  const data = await loadJSON(DATA);
  const steps = data.steps;
  createSlider(container, {
    d3, id: meta.id, label: "Demo step", steps, static: options.static,
    allowBetween: options.allowBetween ?? true,
    build: (el, { small }) => {
      const W = small ? 240 : 520, H = small ? 220 : 380, m = small ? 20 : 44;
      const { svg } = stageLayers(d3, el, W, H, { label: "Mock scatter" });
      theme.addMockWatermark(svg, W, H);
      const x = d3.scaleLinear([0, 1], [m, W - 10]), y = d3.scaleLinear([0, 1], [H - m, 10]);
      svg.append("line").attr("class", "ref-tick").attr("x1", x(0)).attr("y1", y(0)).attr("x2", x(1)).attr("y2", y(1));
      if (!small) {
        svg.append("text").attr("class", "axis-title").attr("x", (m + W) / 2).attr("y", H - 8).attr("text-anchor", "middle").text("x (mock units)");
        svg.append("text").attr("class", "axis-title").attr("transform", `translate(12,${H / 2}) rotate(-90)`).attr("text-anchor", "middle").text("y (mock units)");
      }
      const r = d3.scaleSqrt([0, 200], [0, small ? 4 : 8]);
      const g = svg.append("g");
      const readout = svg.append("text").attr("class", "anim-readout").attr("x", W - 12).attr("y", 24).attr("text-anchor", "end");
      return pos => {
        const { a, b, t } = between(pos, steps.length);
        const pts = joinByKey(steps[a].points, steps[b].points, d => d.id, t)
          .map(d => ({ id: d.key, n: d.a.n, x: lerp(d.a.x, d.b.x, t), y: lerp(d.a.y, d.b.y, t) }));
        const dots = g.selectAll("circle").data(pts, d => d.id).join("circle")
          .attr("cx", d => x(d.x)).attr("cy", d => y(d.y)).attr("r", d => r(d.n))
          .attr("fill", theme.role.server).attr("fill-opacity", 0.5).attr("stroke", theme.role.server);
        if (!small) tooltip.attach(dots, d => [d.id, [["x", d.x.toFixed(2)], ["y", d.y.toFixed(2)], ["n", String(d.n)]]]);
        readout.text(`pos = ${pos.toFixed(2)} · mean |x − y| = ${(d3.mean(pts, d => Math.abs(d.x - d.y)) * 100).toFixed(1)}`);
      };
    }
  });
}
