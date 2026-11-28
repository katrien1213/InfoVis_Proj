// Shared tooltip. Reuses the page's single #tooltip element and the existing
// .chart-tooltip styles so every figure's tooltip looks the same.

const node = () => document.querySelector("#tooltip");

const escape = value => String(value).replace(/[&<>"]/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[ch]));

/** rows: [[label, value], ...]; values are already formatted strings. */
export function show(event, title, rows = []) {
  const tip = node();
  if (!tip) return;
  tip.innerHTML = `<strong>${escape(title)}</strong>${rows.map(([label, value]) =>
    `<div class="tt-row"><span>${escape(label)}</span><span>${escape(value)}</span></div>`).join("")}`;
  tip.hidden = false;
  move(event);
}

export function move(event) {
  const tip = node();
  if (!tip || tip.hidden) return;
  let x = event.clientX;
  let y = event.clientY;
  // Keyboard focus has no pointer position: anchor to the focused element instead.
  if (!x && !y && event.target?.getBoundingClientRect) {
    const box = event.target.getBoundingClientRect();
    x = box.right;
    y = box.top;
  }
  const { offsetWidth: w, offsetHeight: h } = tip;
  tip.style.left = `${Math.min(x + 14, window.innerWidth - w - 8)}px`;
  tip.style.top = `${y + 14 + h > window.innerHeight ? y - h - 10 : y + 14}px`;
}

export function hide() {
  const tip = node();
  if (tip) tip.hidden = true;
}

/** Wires mouse and keyboard handlers on a d3 selection; rowsFor(d) returns [title, rows]. */
export function attach(selection, rowsFor) {
  selection
    .attr("tabindex", 0)
    .on("mouseenter focus", (event, d) => { const [title, rows] = rowsFor(d); show(event, title, rows); })
    .on("mousemove", move)
    .on("mouseleave blur", hide);
}
