// Stand-in for shots not built yet (Stages B/C): shows the shot number, time and planned source so the dev
// preview and the timing of the whole film can be checked end to end.

import { label, fadeIn } from "../js/kit.js";

const mmss = s => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`;

export function build(master, stage, ctx) {
  const { shot, S } = ctx;
  const T = shot.start, dark = shot.bg === "dark";
  const muted = dark ? S.colors.onDarkMuted : S.colors.ink3;
  const head = label(stage, { x: 960, y: 420, align: "center", size: S.type.tick, cls: "caps", color: muted,
    text: `Shot ${shot.id} · ${mmss(shot.start)}–${mmss(shot.end)} · ${shot.section}` });
  const title = label(stage, { x: 960, y: 480, align: "center", size: S.type.shotTitle, cls: "light", color: dark ? S.colors.onDark : S.colors.ink,
    text: shot.title });
  const note = label(stage, { x: 960, y: 550, align: "center", size: S.type.tick, color: muted,
    text: `⏳ placeholder · ${shot.figure ? `figure ${shot.figure} · ` : ""}${shot.logic}` });
  fadeIn(master, head, T + 0.4);
  fadeIn(master, title, T + 0.6);
  fadeIn(master, note, T + 0.9);
}
