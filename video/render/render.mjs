// Frame-by-frame recorder + ffmpeg compositor for video/index.html.
//
//   node video/render/render.mjs [--from s] [--to s] [--scale 1|0.5] [--fps 30] [--no-subs] [--no-compose]
//
// Full scale: viewport 1920×1080 at deviceScaleFactor 2 (3840×2160 PNGs), lanczos-downscaled to 1920×1080.
// --scale 0.5: deviceScaleFactor 1, output 960×540 (quick preview). Frames are named by their global frame number,
// so a cut-off run resumes where it stopped (existing frames are skipped) and partial ranges line up.
// Reuses a server already on :8080 if it serves this project; otherwise starts a small static server.

import { readFileSync, existsSync, mkdirSync, writeFileSync, statSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { run, ensureServer } from "./tools.mjs";
import { chromium } from "playwright";

const VIDEO = join(dirname(fileURLToPath(import.meta.url)), "..");
const ROOT = join(VIDEO, "..");
const PORT = 8080;

function args() {
  const a = process.argv.slice(2), o = { from: 0, to: null, scale: 1, fps: 30, subs: true, compose: true };
  for (let i = 0; i < a.length; i++) {
    const k = a[i];
    if (k === "--from") o.from = +a[++i];
    else if (k === "--to") o.to = +a[++i];
    else if (k === "--scale") o.scale = +a[++i];
    else if (k === "--fps") o.fps = +a[++i];
    else if (k === "--no-subs") o.subs = false;
    else if (k === "--no-compose") o.compose = false;
    else throw new Error(`Unknown argument ${k}`);
  }
  return o;
}

const tag = o => `${o.scale === 1 ? "" : `_s${o.scale}`}${o.subs ? "" : "_nosubs"}`;

async function record(o) {
  const shots = JSON.parse(readFileSync(join(VIDEO, "config/shots.json"), "utf8")).shots;
  const framesDir = join(VIDEO, "out", `frames${tag(o)}`);
  mkdirSync(framesDir, { recursive: true });

  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: o.scale === 1 ? 2 : 1, reducedMotion: "reduce" });
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  page.on("console", m => { if (m.type() === "error" || m.type() === "warning") errors.push(m.text()); });
  await page.goto(`http://localhost:${PORT}/video/index.html?render${o.subs ? "" : "&nosubs"}`);
  await page.waitForFunction(() => window.__READY__ || window.__ERROR__, null, { timeout: 120000 });
  const err = await page.evaluate(() => window.__ERROR__);
  if (err) throw new Error(`Page failed: ${err}`);

  const duration = await page.evaluate(() => window.__DURATION__);
  const to = Math.min(o.to ?? duration, duration);
  const f0 = Math.round(o.from * o.fps), f1 = Math.round(to * o.fps);   // [f0, f1)
  const perShot = new Map();
  let made = 0, skipped = 0;
  const t0 = Date.now();
  for (let f = f0; f < f1; f++) {
    const file = join(framesDir, `${String(f).padStart(6, "0")}.png`);
    if (existsSync(file) && statSync(file).size > 0) { skipped++; continue; }
    const start = Date.now();
    await page.evaluate(t => window.__SEEK__(t), f / o.fps);
    await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
    await page.screenshot({ path: file });
    const ms = Date.now() - start;
    const shot = shots.find(s => f / o.fps >= s.start && f / o.fps < s.end)?.label ?? "end";
    const acc = perShot.get(shot) ?? { n: 0, ms: 0 };
    acc.n++; acc.ms += ms; perShot.set(shot, acc);
    made++;
    if (made % 150 === 0) console.log(`  frame ${f} (${(f / o.fps).toFixed(1)} s), avg ${(acc.ms / acc.n / 1000).toFixed(3)} s/frame in ${shot}`);
  }
  await browser.close();
  return { framesDir, f0, f1, made, skipped, seconds: (Date.now() - t0) / 1000, perShot, errors, duration };
}

/** Voice-over clips placed at their shot start; music ducked 12 dB while any clip plays. */
function audioInputs(o, from, to) {
  const voDir = join(VIDEO, "audio/voiceover"), music = join(VIDEO, "audio/music.mp3");
  const shots = JSON.parse(readFileSync(join(VIDEO, "config/shots.json"), "utf8")).shots;
  const clips = existsSync(voDir) ? shots.map(s => ({ s, file: join(voDir, `shot${String(s.id).padStart(2, "0")}.wav`) }))
    .filter(c => existsSync(c.file) && c.s.end > from && c.s.start < to) : [];
  if (!clips.length && !existsSync(music)) return null;
  const inputs = [], filters = [], mix = [];
  clips.forEach((c, i) => {
    inputs.push("-i", c.file);
    const delay = Math.max(0, Math.round((c.s.start - from) * 1000));
    filters.push(`[${i + 1}:a]adelay=${delay}|${delay}[vo${i}]`);
    mix.push(`[vo${i}]`);
  });
  if (existsSync(music)) {
    inputs.push("-i", music);
    const m = clips.length + 1;
    const duck = clips.map(c => `between(t,${(c.s.start - from).toFixed(2)},${(c.s.end - from).toFixed(2)})`).join("+") || "0";
    filters.push(`[${m}:a]atrim=0:${to - from},volume='if(${duck},0.251,1)':eval=frame[music]`);
    mix.push("[music]");
  }
  filters.push(`${mix.join("")}amix=inputs=${mix.length}:normalize=0[aout]`);
  return { inputs, filter: filters.join(";") };
}

function compose(o, r) {
  const n = r.f1 - r.f0;
  const [w, h] = o.scale === 1 ? [1920, 1080] : [Math.round(1920 * o.scale), Math.round(1080 * o.scale)];
  const whole = r.f0 === 0 && r.f1 >= Math.round(r.duration * o.fps);
  const name = whole && o.scale === 1 ? `court_is_a_chessboard${o.subs ? "" : "_nosubs"}.mp4`
    : `preview_${(r.f0 / o.fps).toFixed(0)}-${(r.f1 / o.fps).toFixed(0)}${tag(o)}.mp4`;
  const out = join(VIDEO, "out", name);
  const audio = audioInputs(o, r.f0 / o.fps, r.f1 / o.fps);
  const cmd = ["-y", "-framerate", String(o.fps), "-start_number", String(r.f0), "-i", join(r.framesDir, "%06d.png"),
    ...(audio?.inputs ?? []),
    "-frames:v", String(n), "-vf", `scale=${w}:${h}:flags=lanczos`,
    ...(audio ? ["-filter_complex", audio.filter, "-map", "0:v", "-map", "[aout]", "-c:a", "aac", "-b:a", "192k", "-shortest"] : []),
    "-c:v", "libx264", "-preset", "veryfast", "-crf", "18", "-pix_fmt", "yuv420p", "-r", String(o.fps), out];
  run("ffmpeg", cmd);
  return out;
}

function report(o, r, out) {
  const rows = [...r.perShot].map(([shot, a]) => ({ shot, avg: a.ms / a.n / 1000, n: a.n }));
  const slow = rows.filter(x => x.avg > 0.5);
  const made = rows.reduce((s, x) => s + x.n, 0), total = rows.reduce((s, x) => s + x.avg * x.n, 0);
  const md = [
    `# Render report`, "",
    `- Range ${(r.f0 / o.fps).toFixed(2)}–${(r.f1 / o.fps).toFixed(2)} s, ${r.f1 - r.f0} frames at ${o.fps} fps, scale ${o.scale}` +
      ` (deviceScaleFactor ${o.scale === 1 ? 2 : 1}), subtitles ${o.subs ? "burned in" : "off"}.`,
    `- Recorded ${r.made} frames, skipped ${r.skipped} existing; wall time ${r.seconds.toFixed(0)} s;` +
      ` average ${made ? (total / made).toFixed(3) : "—"} s/frame.`,
    `- Output: ${out ? out.replace(ROOT + "/", "") : "(not composed)"}`,
    `- Page errors/warnings: ${r.errors.length ? "" : "none"}`, ...r.errors.map(e => `  - ${e}`), "",
    "| Shot | Frames recorded | Avg s/frame |", "|---|---|---|",
    ...rows.map(x => `| ${x.shot} | ${x.n} | ${x.avg.toFixed(3)}${x.avg > 0.5 ? " **slow**" : ""} |`), "",
    slow.length ? `Shots over 0.5 s/frame: ${slow.map(x => x.shot).join(", ")} — move dense layers to canvas.` : "No shot over 0.5 s/frame."
  ].join("\n") + "\n";
  writeFileSync(join(VIDEO, "out", `render_report${tag(o)}.md`), md);
  console.log(md);
}

const o = args();
const server = await ensureServer(ROOT, PORT);
try {
  const r = await record(o);
  const out = o.compose ? compose(o, r) : null;
  report(o, r, out);
} finally {
  server?.close();
}
