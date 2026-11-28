// Extracts SUBTITLE and ON SCREEN lines from videoscript_EN.md and schedules the subtitles on the master timeline.
// Output: video/config/subtitles.json, video/out/subtitles.srt, video/qa/timing_report.md.
//
// Scheduling rule (videomaster prompt §三.4): a subtitle group starts at its shot's subAnchor (after the motion
// stops); each cue lasts max(2.5 s, chars × secondsPerChar); cues are 0.15 s apart. Cues longer than two 42-char
// lines are split at clause boundaries first. ON SCREEN lines are listed (scenes draw them) but not scheduled.
//
// Usage: node video/tools/build_subtitles.mjs

import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";

const VIDEO = join(dirname(fileURLToPath(import.meta.url)), "..");
const ROOT = join(VIDEO, "..");
const style = JSON.parse(readFileSync(join(VIDEO, "config/style.json"), "utf8"));
const shotsDoc = JSON.parse(readFileSync(join(VIDEO, "config/shots.json"), "utf8"));
const script = readFileSync(join(ROOT, "videoscript_EN.md"), "utf8");
const S = style.subtitles;
const overridesPath = join(VIDEO, "config/subtitle_overrides.json");
const overrides = existsSync(overridesPath) ? JSON.parse(readFileSync(overridesPath, "utf8")) : {};
const fadeOutLead = style.motion.cut.fadeOut + style.motion.cut.darkHold;

const clean = s => s.replace(/\*\*|\*/g, "").replace(/\s+/g, " ").trim();

/** Shot number → { groups: [[line…]…], onscreen: [text…], pending: [text…] } */
function parseScript(md) {
  const out = new Map();
  let cur = null, group = null;
  for (const raw of md.split(/\r?\n/)) {
    const head = raw.match(/^\*\*Shot (\d+) ·/);
    if (head) { cur = { groups: [], onscreen: [], pending: [] }; out.set(Number(head[1]), cur); group = null; continue; }
    if (!cur) continue;
    if (/^(##|---)/.test(raw)) { cur = null; continue; }
    const on = raw.match(/▶ ON SCREEN[^:]*:\s*(.+)$/);
    if (on) { cur.onscreen.push(clean(on[1])); continue; }
    if (/^- 🎙 SUBTITLE/.test(raw)) { group = []; cur.groups.push(group); continue; }
    if (/^- ⏳/.test(raw)) { cur.pending.push(clean(raw.replace(/^- ⏳/, ""))); group = null; continue; }
    if (/^- /.test(raw)) { group = null; continue; }               // another top-level bullet ends the group
    const line = raw.match(/^\s{2,}- (.+)$/);
    if (line && group) { const text = clean(line[1]); group.push(overrides[text]?.text ?? text); }
  }
  return out;
}

/** Greedy word wrap; returns lines of at most `max` chars. */
function wrap(text, max) {
  const lines = [];
  let line = "";
  for (const w of text.split(" ")) {
    if (line && (line + " " + w).length > max) { lines.push(line); line = w; } else line = line ? `${line} ${w}` : w;
  }
  if (line) lines.push(line);
  return lines.length === 2 ? balance(text, max) : lines;
}

/** Two-line cues: pick the break that makes the lines most even, so no single word is left hanging. */
function balance(text, max) {
  const words = text.split(" ");
  let best = null;
  for (let i = 1; i < words.length; i++) {
    const a = words.slice(0, i).join(" "), b = words.slice(i).join(" ");
    if (a.length > max || b.length > max) continue;
    const score = Math.max(a.length, b.length);
    if (!best || score < best.score) best = { score, lines: [a, b] };
  }
  return best.lines;
}

/** Splits a line that does not fit two subtitle lines, preferring sentence, dash, colon, then comma breaks. */
function splitCue(text) {
  const max = S.maxCharsPerLine;
  if (wrap(text, max).length <= S.maxLines) return [text];
  for (const re of [/(?<=[.?!])\s+/, /\s+(?=—)/, /(?<=:)\s+/, /(?<=,)\s+/]) {
    const parts = text.split(re);
    if (parts.length < 2) continue;
    // Merge neighbouring parts back while they still fit.
    const merged = [];
    for (const p of parts) {
      const last = merged[merged.length - 1];
      if (last && wrap(`${last} ${p}`, max).length <= S.maxLines) merged[merged.length - 1] = `${last} ${p}`;
      else merged.push(p);
    }
    if (merged.length > 1) return merged.flatMap(splitCue);
  }
  return [text]; // cannot split further; qa.mjs reports it
}

const parsed = parseScript(script);
const cues = [], onscreen = [], report = [];
let srtIndex = 0;

for (const shot of shotsDoc.shots) {
  const p = parsed.get(shot.id) ?? { groups: [], onscreen: [], pending: [] };
  // A cue must be gone before a dark cut starts; shots that hand over by X/A/B keep their frame to the end.
  const next = shotsDoc.shots.find(x => x.id === shot.id + 1);
  const limit = shot.end - (["X", "A", "B"].includes(next?.in) ? S.fade : fadeOutLead);
  let t = null, overflow = 0, shortest = Infinity;
  p.groups.forEach((group, gi) => {
    const anchor = shot.start + (shot.subAnchors[gi] ?? shot.subAnchors[shot.subAnchors.length - 1] ?? 2.5);
    t = Math.max(anchor, t ?? anchor);
    group.flatMap(splitCue).forEach(text => {
      const dur = Math.max(S.minDuration, text.length * S.secondsPerChar);
      const cue = { id: `s${String(shot.id).padStart(2, "0")}-${cues.filter(c => c.shot === shot.id).length + 1}`,
        shot: shot.id, group: gi, kind: "subtitle", text, lines: wrap(text, S.maxCharsPerLine),
        start: +t.toFixed(3), end: +(t + dur).toFixed(3) };
      cues.push(cue);
      shortest = Math.min(shortest, dur);
      overflow = Math.max(overflow, cue.end - limit);
      t = cue.end + S.gap;
    });
  });
  p.onscreen.forEach((text, i) => onscreen.push({ id: `o${String(shot.id).padStart(2, "0")}-${i + 1}`, shot: shot.id, kind: "onscreen", text }));
  report.push({ shot: shot.id, label: shot.label, planned: shot.end - shot.start,
    cues: cues.filter(c => c.shot === shot.id).length, shortest: shortest === Infinity ? null : shortest,
    overflow: overflow > 0 ? +overflow.toFixed(2) : 0, pending: p.pending });
}

const srtTime = s => {
  const ms = Math.round(s * 1000), h = Math.floor(ms / 3600000), m = Math.floor(ms / 60000) % 60, sec = Math.floor(ms / 1000) % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")},${String(ms % 1000).padStart(3, "0")}`;
};
const srt = cues.map(c => `${++srtIndex}\n${srtTime(c.start)} --> ${srtTime(c.end)}\n${c.lines.join("\n")}\n`).join("\n");

let commit = "unknown";
try { commit = execFileSync("git", ["-C", ROOT, "log", "-1", "--format=%h"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim() || "none"; } catch { commit = "none"; }

mkdirSync(join(VIDEO, "out"), { recursive: true });
mkdirSync(join(VIDEO, "qa"), { recursive: true });
writeFileSync(join(VIDEO, "config/subtitles.json"), JSON.stringify({
  _comment: "Generated by video/tools/build_subtitles.mjs from videoscript_EN.md and config/shots.json; do not edit by hand.",
  source: "videoscript_EN.md", commit, cues, onscreen }, null, 2) + "\n");
writeFileSync(join(VIDEO, "out/subtitles.srt"), srt);

const total = shotsDoc.shots[shotsDoc.shots.length - 1].end;
const md = [
  "# Timing report", "", `Generated by \`video/tools/build_subtitles.mjs\`. Total planned length ${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")} (${total} s).`, "",
  "Overflow = how far the last cue runs past the start of the shot's fade-out (shot end − 0.55 s). Non-zero means the shot must grow or the anchor move earlier.", "",
  "| Shot | Planned (s) | Cues | Shortest cue (s) | Overflow (s) | Pending |", "|---|---|---|---|---|---|",
  ...report.map(r => `| ${r.label} | ${r.planned} | ${r.cues} | ${r.shortest?.toFixed(2) ?? "—"} | ${r.overflow ? `**${r.overflow}**` : 0} | ${r.pending.join("; ")} |`)
].join("\n") + "\n";
writeFileSync(join(VIDEO, "qa/timing_report.md"), md);

console.log(`${cues.length} subtitle cues, ${onscreen.length} on-screen lines; ${report.filter(r => r.overflow).length} shots overflow (see video/qa/timing_report.md).`);
for (const r of report.filter(r => r.overflow)) console.log(`  overflow ${r.label}: +${r.overflow} s`);
