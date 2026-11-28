// Locates ffmpeg/ffprobe: $FFMPEG_DIR, then PATH, then the usual Homebrew prefixes (the VS Code shell's PATH does not
// always include /opt/homebrew/bin).

import { existsSync } from "node:fs";
import { join, delimiter } from "node:path";
import { spawnSync } from "node:child_process";

export function bin(name) {
  const dirs = [process.env.FFMPEG_DIR, ...(process.env.PATH ?? "").split(delimiter), "/opt/homebrew/bin", "/usr/local/bin"].filter(Boolean);
  const hit = dirs.map(d => join(d, name)).find(p => existsSync(p));
  if (!hit) throw new Error(`${name} not found (looked in $FFMPEG_DIR, PATH, /opt/homebrew/bin, /usr/local/bin).`);
  return hit;
}

/** Runs a command; throws with the tail of stderr (or the spawn error) on failure. */
export function run(name, args) {
  const r = spawnSync(bin(name), args, { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  if (r.error) throw new Error(`${name} could not start: ${r.error.message}`);
  if (r.status !== 0) throw new Error(`${name} failed (exit ${r.status}):\n${(r.stderr ?? "").split("\n").slice(-15).join("\n")}`);
  return r.stdout;
}

// ---------- static server (render.mjs and qa.mjs) ----------

import { createServer } from "node:http";
import { statSync, createReadStream } from "node:fs";
import { extname, normalize } from "node:path";

const MIME = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".json": "application/json",
  ".css": "text/css", ".csv": "text/csv", ".woff2": "font/woff2", ".woff": "font/woff", ".ttf": "font/ttf", ".png": "image/png", ".svg": "image/svg+xml" };

/** Serves the project root on `port`, unless a server there already serves this project. Returns the server or null. */
export async function ensureServer(root, port = 8080) {
  try {
    const r = await fetch(`http://localhost:${port}/video/config/shots.json`);
    if (r.ok) { console.log(`Using the server already on :${port}.`); return null; }
  } catch { /* nothing listening */ }
  const server = createServer((req, res) => {
    const path = normalize(join(root, decodeURIComponent(new URL(req.url, "http://x").pathname)));
    if (!path.startsWith(root) || !existsSync(path) || statSync(path).isDirectory()) { res.writeHead(404).end(); return; }
    res.writeHead(200, { "Content-Type": MIME[extname(path)] ?? "application/octet-stream" });
    createReadStream(path).pipe(res);
  });
  await new Promise(r => server.listen(port, r));
  console.log(`Started a static server on :${port}.`);
  return server;
}
