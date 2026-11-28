// Exports a slider animation as an MP4 (animation.md §0 ⑤): steps the slider at a fixed rate (30 fps), screenshots
// every frame, then calls ffmpeg.
//
//   node tests/export-video.js 4.2 [--seconds-per-step 1.5] [--hold 1]
//     → videos/<fig>/<animId>.mp4 (frames in videos/<fig>/<animId>_frames/, removed after a successful encode)
//
// ffmpeg must be on PATH (not a project dependency; e.g. `brew install ffmpeg`). Frames are taken with
// setPos(p, { instant: true }) at evenly spaced positions, so the video is deterministic and not tied to the
// browser's real-time playback. Easing within each step follows d3.easeCubicInOut, like the interactive tween.
import { chromium } from "playwright";
import { spawnSync } from "node:child_process";
import { mkdirSync, rmSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { startServer, pageUrl, animIds } from "./snapshot-sliders.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const FPS = 30;
const args = process.argv.slice(2);
const fig = args.find(a => !a.startsWith("--")) ?? "demo";
const opt = (name, dflt) => { const i = args.indexOf(`--${name}`); return i >= 0 ? Number(args[i + 1]) : dflt; };
const secondsPerStep = opt("seconds-per-step", 1.5);
const hold = opt("hold", 1);   // seconds held on each whole step, so the caption can be read
const easeCubicInOut = t => ((t *= 2) <= 1 ? t * t * t : (t -= 2) * t * t + 2) / 2;

if (spawnSync("ffmpeg", ["-version"]).error) {
  console.error("ffmpeg was not found on PATH. Install it (e.g. `brew install ffmpeg`) and run again.");
  process.exit(1);
}

const server = await startServer();
const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 1100, height: 1000 }, deviceScaleFactor: 2 });
  await page.goto(pageUrl(server.base, fig));
  for (const id of await animIds(page)) {
    const n = await page.evaluate(id => window.__anim[id].steps, id);
    const outDir = join(ROOT, "videos", fig);
    const frameDir = join(outDir, `${id}_frames`);
    mkdirSync(frameDir, { recursive: true });
    // Positions: hold on step 0, then for each step a tween (secondsPerStep) followed by a hold.
    const positions = [];
    const holdN = Math.round(hold * FPS), moveN = Math.round(secondsPerStep * FPS);
    for (let k = 0; k < holdN; k++) positions.push(0);
    for (let i = 0; i < n - 1; i++) {
      for (let k = 1; k <= moveN; k++) positions.push(i + easeCubicInOut(k / moveN));
      for (let k = 0; k < holdN; k++) positions.push(i + 1);
    }
    const el = await page.evaluateHandle(id => document.querySelector(`.anim-block[data-anim-id="${id}"]`).closest(".chart"), id);
    for (const [f, p] of positions.entries()) {
      await page.evaluate(([id, p]) => window.__anim[id].setPos(p, { instant: true }), [id, p]);
      await el.asElement().screenshot({ path: join(frameDir, `f${String(f).padStart(5, "0")}.png`) });
    }
    const out = join(outDir, `${id}.mp4`);
    // Even dimensions are required by yuv420p; pad by one pixel if needed.
    const r = spawnSync("ffmpeg", ["-y", "-framerate", String(FPS), "-i", join(frameDir, "f%05d.png"),
      "-vf", "pad=ceil(iw/2)*2:ceil(ih/2)*2:color=white", "-c:v", "libx264", "-pix_fmt", "yuv420p", out], { stdio: "inherit" });
    if (r.status === 0) { rmSync(frameDir, { recursive: true }); console.log(`${id}: ${positions.length} frames → ${out}`); }
    else { console.error(`ffmpeg failed for ${id}; frames kept in ${frameDir}`); process.exitCode = 1; }
  }
} finally {
  await browser.close();
  server.stop();
}
