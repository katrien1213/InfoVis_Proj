// Screenshots every step and every midpoint (t = 0.5) of a figure's slider animation(s) (animation.md §0 ⑤).
//
//   node tests/snapshot-sliders.js 4.2            → snapshots/4.2/<animId>_step0.png, _mid0-1.png, …
//   node tests/snapshot-sliders.js demo --checks  → controller demo + the seven behaviour checks → snapshots/demo/
//   node tests/snapshot-sliders.js 4.2 --print    → also the figure's static small multiples on the #print page
//
// Starts its own static server (python -m http.server) from the project root, so nothing else has to be running.
// Animations register themselves on window.__anim[<id>] (Shared_Vis/anim/sliderController.js); the script jumps
// with setPos(p, { instant: true }) and shoots the figure container.
import { chromium } from "playwright";
import { spawn } from "node:child_process";
import { mkdirSync, writeFileSync, existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import net from "node:net";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const target = args.find(a => !a.startsWith("--")) ?? "demo";
const withChecks = args.includes("--checks");
const withPrint = args.includes("--print");

const freePort = () => new Promise(res => { const s = net.createServer(); s.listen(0, () => { const p = s.address().port; s.close(() => res(p)); }); });

export async function startServer() {
  const port = await freePort();
  const py = existsSync(join(ROOT, ".venv/bin/python")) ? join(ROOT, ".venv/bin/python") : "python3";
  const proc = spawn(py, ["-m", "http.server", String(port), "--bind", "127.0.0.1"], { cwd: ROOT, stdio: "ignore" });
  const base = `http://127.0.0.1:${port}/`;
  for (let i = 0; i < 50; i++) {
    try { if ((await fetch(base)).ok) return { base, stop: () => proc.kill() }; } catch { /* not up yet */ }
    await new Promise(r => setTimeout(r, 100));
  }
  proc.kill();
  throw new Error("static server did not start");
}

export const pageUrl = (base, fig, hash = "") => fig === "demo" ? `${base}Shared_Vis/anim/demo.html${hash}` : `${base}index.html#fig-${fig}`;

/** Waits until at least one animation has registered and returns their ids. */
export async function animIds(page) {
  await page.waitForFunction(() => window.__anim && Object.keys(window.__anim).length > 0, null, { timeout: 30000 });
  await page.waitForTimeout(300);   // let sibling mounts finish drawing
  return page.evaluate(() => Object.keys(window.__anim));
}

const frames = page => page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));

/** The element to shoot for an animation: its whole chart container (controls + caption included). */
async function shotTarget(page, id) {
  const handle = await page.evaluateHandle(id => {
    const block = [...document.querySelectorAll(".anim-block")].find(b => b.closest(".chart") && b.dataset.animId === id)
      ?? document.querySelector(".anim-block");
    return block.closest(".chart") ?? block;
  }, id);
  return handle.asElement();
}

async function snapshotAll(page, outDir) {
  const ids = await animIds(page);
  const errors = [];
  page.on("pageerror", e => errors.push(String(e)));
  for (const id of ids) {
    const n = await page.evaluate(id => window.__anim[id].steps, id);
    const el = await shotTarget(page, id);
    const positions = [];
    for (let i = 0; i < n; i++) { positions.push([i, `step${i}`]); if (i < n - 1) positions.push([i + 0.5, `mid${i}-${i + 1}`]); }
    for (const [p, name] of positions) {
      await page.evaluate(([id, p]) => window.__anim[id].setPos(p, { instant: true }), [id, p]);
      await frames(page);
      await el.screenshot({ path: join(outDir, `${id}_${name}.png`) });
    }
    console.log(`${id}: ${positions.length} screenshots`);
  }
  return errors;
}

/** #print page: each animation of the figure must show one static small multiple per step and no controls. */
async function snapshotPrint(browser, base, fig, outDir) {
  const page = await browser.newPage({ viewport: { width: 1100, height: 1000 } });
  await page.goto(`${base}index.html#print`);
  await page.waitForSelector("body[data-print-ready=true]", { timeout: 180000 });
  const prefix = `print-${fig.replace(/\W/g, "-")}-`;
  const mounts = page.locator(`[id^="${prefix}"]:has(.anim-multiples)`);
  const results = [];
  for (let i = 0; i < await mounts.count(); i++) {
    const m = mounts.nth(i);
    const id = await m.getAttribute("id");
    const multiples = await m.locator(".anim-multiple").count();
    const controls = await m.locator(".anim-controls").count();
    await m.screenshot({ path: join(outDir, `print_${id}.png`) });
    results.push({ id, multiples, controls, pass: multiples > 1 && controls === 0 });
  }
  await page.close();
  return results;
}

/* ---------- the seven controller checks (demo only) ---------- */

async function runChecks(browser, base, outDir) {
  const results = {};
  const ctx = await browser.newContext({ viewport: { width: 900, height: 900 } });
  const page = await ctx.newPage();
  const pos = () => page.evaluate(() => window.__anim.AnimDemo.pos);
  const shot = name => page.locator("#demo").screenshot({ path: join(outDir, `check_${name}.png`) });

  // 1 drag: the slider follows the pointer, ending between steps (allowBetween = true).
  await page.goto(pageUrl(base, "demo"));
  await animIds(page);
  const box = await page.locator(".anim-range").boundingBox();
  await page.mouse.move(box.x + 8, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.37, box.y + box.height / 2, { steps: 12 });
  const during = await pos();
  await page.mouse.up();
  await page.waitForTimeout(700);
  const after = await pos();
  results.drag = { pass: during > 0.4 && during < 1.1 && Math.abs(after - during) < 1e-6, during, after };
  await shot("drag");

  // 2 snap: with allowBetween = false, release tweens to the nearest whole step.
  await page.goto(pageUrl(base, "demo").replace("demo.html", "demo.html?snap=1"));
  await animIds(page);
  const b2 = await page.locator(".anim-range").boundingBox();
  await page.mouse.move(b2.x + 8, b2.y + b2.height / 2);
  await page.mouse.down();
  await page.mouse.move(b2.x + b2.width * 0.62, b2.y + b2.height / 2, { steps: 12 });
  await page.mouse.up();
  await page.waitForTimeout(900);
  const snapped = await pos();
  results.snap = { pass: Math.abs(snapped - Math.round(snapped)) < 1e-6, pos: snapped };
  await shot("snap");

  // 3 play: from step 0 to the last step; caption visible at the end.
  await page.goto(pageUrl(base, "demo"));
  await animIds(page);
  await page.click(".anim-play");
  await page.waitForFunction(() => window.__anim.AnimDemo.pos >= 2 - 1e-6, null, { timeout: 10000 });
  await page.waitForTimeout(100);
  const cap = await page.textContent(".anim-caption");
  results.play = { pass: (await pos()) === 2 && cap.includes("step 3"), caption: cap };
  await shot("play");

  // 4 interrupt: retarget mid-tween; the position must change continuously (no jump) and end at the new target.
  await page.evaluate(() => window.__anim.AnimDemo.setPos(0, { instant: true }));
  const trace = await page.evaluate(async () => {
    const a = window.__anim.AnimDemo, xs = [];
    let on = true;
    const sample = () => { xs.push(a.pos); if (on) requestAnimationFrame(sample); };
    sample();
    a.setPos(2);
    await new Promise(r => setTimeout(r, 250));
    await a.setPos(0.5);
    on = false;
    return xs;
  });
  const maxJump = Math.max(...trace.slice(1).map((x, i) => Math.abs(x - trace[i])));
  results.interrupt = { pass: maxJump < 0.25 && Math.abs((await pos()) - 0.5) < 1e-6 && Math.max(...trace) > 0.3, maxJump, peak: Math.max(...trace) };
  await shot("interrupt");

  // 5 arrow keys: one whole step per press, also from between two steps.
  await page.evaluate(() => window.__anim.AnimDemo.setPos(0.4, { instant: true }));
  await page.focus(".anim-range");
  await page.keyboard.press("ArrowRight");
  await page.waitForTimeout(700);
  const k1 = await pos();
  await page.keyboard.press("ArrowRight");
  await page.waitForTimeout(700);
  const k2 = await pos();
  await page.keyboard.press("ArrowLeft");
  await page.waitForTimeout(700);
  const k3 = await pos();
  results.keys = { pass: k1 === 1 && k2 === 2 && k3 === 1, sequence: [k1, k2, k3] };
  await shot("keys");
  await ctx.close();

  // 6 reduced motion: no play button, a tick click jumps at once.
  const rctx = await browser.newContext({ viewport: { width: 900, height: 900 }, reducedMotion: "reduce" });
  const rp = await rctx.newPage();
  await rp.goto(pageUrl(base, "demo"));
  await animIds(rp);
  const hasPlay = await rp.locator(".anim-play").count();
  await rp.locator(".anim-tick").last().click();
  const immediate = await rp.evaluate(() => window.__anim.AnimDemo.pos);
  results.reducedMotion = { pass: hasPlay === 0 && immediate === 2, playButtons: hasPlay, posRightAfterClick: immediate };
  await rp.locator("#demo").screenshot({ path: join(outDir, "check_reduced_motion.png") });
  await rctx.close();

  // 7 print: every step as a static small multiple, no controls.
  const pctx = await browser.newContext({ viewport: { width: 1000, height: 700 } });
  const pp = await pctx.newPage();
  await pp.goto(pageUrl(base, "demo", "#print"));
  await pp.waitForSelector("body[data-ready=true]");
  const cells = await pp.locator(".anim-multiple").count();
  const controls = await pp.locator(".anim-controls").count();
  results.print = { pass: cells === 3 && controls === 0, multiples: cells, controls };
  await pp.locator("#demo").screenshot({ path: join(outDir, "check_print.png") });
  await pctx.close();
  return results;
}

async function main() {
  const outDir = join(ROOT, "snapshots", target);
  mkdirSync(outDir, { recursive: true });
  const server = await startServer();
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1100, height: 1000 } });
    const consoleErrors = [];
    page.on("console", m => { if (m.type() === "error") consoleErrors.push(m.text()); });
    await page.goto(pageUrl(server.base, target));
    const errors = await snapshotAll(page, outDir);
    if (consoleErrors.length || errors.length) console.log("Console errors:", [...consoleErrors, ...errors]);
    if (withPrint && target !== "demo") {
      const res = await snapshotPrint(browser, server.base, target, outDir);
      res.forEach(r => console.log(`${r.pass ? "PASS" : "FAIL"} print ${r.id}: ${r.multiples} multiples, ${r.controls} controls`));
      if (!res.length) { console.log("FAIL print: no animation found on the #print page"); process.exitCode = 1; }
    }
    if (withChecks && target === "demo") {
      const results = await runChecks(browser, server.base, outDir);
      writeFileSync(join(outDir, "checks.json"), JSON.stringify(results, null, 2));
      for (const [k, v] of Object.entries(results)) console.log(`${v.pass ? "PASS" : "FAIL"} ${k}`, JSON.stringify(v));
      if (Object.values(results).some(v => !v.pass)) process.exitCode = 1;
    }
    console.log(`Saved to ${outDir}`);
  } finally {
    await browser.close();
    server.stop();
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main().catch(e => { console.error(e); process.exit(1); });
