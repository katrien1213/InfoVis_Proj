// Dev preview (?dev): scrubber, timecode, shot labels, play/pause, 0.5×/1×/2×, safe-area toggle.
// Keys: space = play/pause, ←/→ = ∓1 s. Playback uses the master timeline itself (GSAP ticker), so what plays here
// is exactly what the recorder seeks to.

const gsap = window.gsap;

export function mountDev(master, shots, redrawAll) {
  document.body.classList.add("dev");
  const frame = document.getElementById("frame"), stage = document.getElementById("stage");
  const fit = () => {
    const s = Math.min(1, (innerWidth - 24) / 1920, (innerHeight - 170) / 1080);
    stage.style.transform = `scale(${s})`;
    Object.assign(frame.style, { width: `${1920 * s}px`, height: `${1080 * s}px` });
  };
  fit();
  addEventListener("resize", fit);

  const dev = document.getElementById("dev");
  dev.hidden = false;
  const D = master.duration();
  dev.innerHTML = `
    <div class="row">
      <button data-act="play">▶ Play</button>
      <input type="range" min="0" max="${D}" step="0.001" value="0" aria-label="Timeline position">
      <span class="tc"></span>
    </div>
    <div class="row">
      Speed <button data-rate="0.5">0.5×</button><button data-rate="1" class="on">1×</button><button data-rate="2">2×</button>
      <label><input type="checkbox" data-act="safe"> show safe areas</label>
      <span style="opacity:.6">space = play/pause · ←/→ = ∓1 s</span>
    </div>
    <div class="row labels">${shots.map(s =>
      `<button data-t="${s.start}" class="${s.status === "built" ? "" : "placeholder"}" title="${s.title}">${s.label}</button>`).join("")}</div>`;

  const range = dev.querySelector("input[type=range]");
  const tc = dev.querySelector(".tc");
  const playBtn = dev.querySelector("[data-act=play]");
  const fmt = t => `${Math.floor(t / 60)}:${(t % 60).toFixed(2).padStart(5, "0")}`;
  const current = t => shots.find(s => t >= s.start && t < s.end) ?? shots[shots.length - 1];
  const sync = () => {
    const t = master.time();
    range.value = t;
    tc.textContent = `${fmt(t)} / ${fmt(D)} · ${current(t).label} · f${Math.round(t * 30)}`;
    playBtn.textContent = master.paused() ? "▶ Play" : "❚❚ Pause";
  };
  const seek = t => { master.seek(Math.max(0, Math.min(D, t)), false); redrawAll(); sync(); };
  const toggle = () => { if (master.time() >= D) seek(0); master.paused(!master.paused()); sync(); };

  gsap.ticker.add(() => { if (!master.paused()) sync(); });
  range.addEventListener("input", () => { master.pause(); seek(+range.value); });
  playBtn.addEventListener("click", toggle);
  dev.querySelectorAll("[data-rate]").forEach(b => b.addEventListener("click", () => {
    master.timeScale(+b.dataset.rate);
    dev.querySelectorAll("[data-rate]").forEach(x => x.classList.toggle("on", x === b));
  }));
  dev.querySelector("[data-act=safe]").addEventListener("change", e => { document.getElementById("safe-overlay").hidden = !e.target.checked; });
  dev.querySelectorAll("[data-t]").forEach(b => b.addEventListener("click", () => { master.pause(); seek(+b.dataset.t); }));
  addEventListener("keydown", e => {
    if (e.target.tagName === "INPUT" && e.target.type !== "range" && e.target.type !== "checkbox") return;
    if (e.code === "Space") { e.preventDefault(); toggle(); }
    else if (e.code === "ArrowLeft") { e.preventDefault(); master.pause(); seek(master.time() - 1); }
    else if (e.code === "ArrowRight") { e.preventDefault(); master.pause(); seek(master.time() + 1); }
  });
  sync();
}
