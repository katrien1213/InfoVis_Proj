// Dev helper: loads the video page headless, prints page errors, and screenshots the given times.
//   node video/render/probe.mjs <outDir> t1 t2 ...   (seconds; screenshots at 1920×1080, dsf 1)
//   PROBE_EVAL="<js expression>" prints its JSON value at each time (debugging layout).
//   PROBE_WARM="from:to:step" seeks through that range first, without screenshots (reproduces qa.mjs's sweep).
import { createServer } from "node:http";
import { existsSync, statSync, createReadStream, mkdirSync } from "node:fs";
import { join, dirname, extname, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../..");
const MIME = { ".html": "text/html", ".js": "text/javascript", ".json": "application/json", ".css": "text/css", ".csv": "text/csv" };
const [out, ...times] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const server = createServer((req, res) => {
  const p = normalize(join(ROOT, decodeURIComponent(new URL(req.url, "http://x").pathname)));
  if (!p.startsWith(ROOT) || !existsSync(p) || statSync(p).isDirectory()) { res.writeHead(404).end(); return; }
  res.writeHead(200, { "Content-Type": MIME[extname(p)] ?? "application/octet-stream" });
  createReadStream(p).pipe(res);
});
await new Promise(r => server.listen(0, r));
const port = server.address().port;
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, reducedMotion: "reduce" });
page.on("pageerror", e => console.log("PAGEERROR", e.message));
page.on("console", m => { if (["error", "warning"].includes(m.type())) console.log("CONSOLE", m.type(), m.text()); });
page.on("requestfailed", r => console.log("REQFAIL", r.url()));
page.on("response", r => { if (r.status() >= 400) console.log("HTTP", r.status(), r.url()); });
await page.goto(`http://localhost:${port}/video/index.html?render`);
await page.waitForFunction(() => window.__READY__ || window.__ERROR__, null, { timeout: 90000 });
const err = await page.evaluate(() => window.__ERROR__);
if (err) console.log("ERROR", err);
else {
  console.log("duration", await page.evaluate(() => window.__DURATION__));
  if (process.env.PROBE_WARM) {
    const [a, b, st] = process.env.PROBE_WARM.split(":").map(Number);
    await page.evaluate(([a, b, st]) => { for (let t = a; t < b; t += st) window.__SEEK__(t); }, [a, b, st]);
  }
  for (const t of times) {
    await page.evaluate(t => window.__SEEK__(t), +t);
    const n = +(process.env.PROBE_RAF ?? 2);
    await page.evaluate(n => new Promise(r => { const f = k => k ? requestAnimationFrame(() => f(k - 1)) : r(); f(n); }), n);
    if (process.env.PROBE_EVAL) console.log(t, JSON.stringify(await page.evaluate(process.env.PROBE_EVAL)));
    await page.screenshot({ path: join(out, `t${String(t).replace(".", "_")}.png`) });
  }
}
await browser.close();
server.close();
