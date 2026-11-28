// Dev helper: screenshots one site module mounted the way the video mounts it (video/tools/mount_test.html).
//   node video/render/mount_probe.mjs <out.png> "<query string>" [dsf]
import { createServer } from "node:http";
import { existsSync, statSync, createReadStream } from "node:fs";
import { join, dirname, extname, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../..");
const MIME = { ".html": "text/html", ".js": "text/javascript", ".json": "application/json", ".css": "text/css", ".csv": "text/csv" };
const [out, query, dsf = "1"] = process.argv.slice(2);
const server = createServer((req, res) => {
  const p = normalize(join(ROOT, decodeURIComponent(new URL(req.url, "http://x").pathname)));
  if (!p.startsWith(ROOT) || !existsSync(p) || statSync(p).isDirectory()) { res.writeHead(404).end(); return; }
  res.writeHead(200, { "Content-Type": MIME[extname(p)] ?? "application/octet-stream" });
  createReadStream(p).pipe(res);
});
await new Promise(r => server.listen(0, r));
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: +dsf, reducedMotion: "reduce" });
page.on("pageerror", e => console.log("PAGEERROR", e.message));
await page.goto(`http://localhost:${server.address().port}/video/tools/mount_test.html?${query}`);
await page.waitForFunction(() => window.__INFO__, null, { timeout: 60000 });
console.log(JSON.stringify(await page.evaluate(() => window.__INFO__)));
await page.screenshot({ path: out });
await browser.close(); server.close();
