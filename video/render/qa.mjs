// Quality checks for the video. Writes video/qa/contact.png and video/qa/report.md.
//
//   node video/render/qa.mjs [--video path.mp4] [--from s] [--to s] [--every 5]
//
// Checks: contact sheet (one frame every 5 s); empty frames (1 s sampling); live-page layout (subtitle zone, safe
// margins, minimum font size, ≤ 6 text elements per frame); subtitle timing; every number on screen or in a subtitle
// against the conclusions doc and the shot's own data files; causal wording in Shot 27; shots still marked ⏳.
// Layout checks run on the page itself (not the MP4), so they are exact; --from/--to limit them to a range.

import { readFileSync, existsSync, mkdirSync, readdirSync, writeFileSync, statSync, rmSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { run, ensureServer } from "./tools.mjs";
import { chromium } from "playwright";

const VIDEO = join(dirname(fileURLToPath(import.meta.url)), "..");
const ROOT = join(VIDEO, "..");
const QA = join(VIDEO, "qa");
const style = JSON.parse(readFileSync(join(VIDEO, "config/style.json"), "utf8"));
const shots = JSON.parse(readFileSync(join(VIDEO, "config/shots.json"), "utf8")).shots;
const subs = JSON.parse(readFileSync(join(VIDEO, "config/subtitles.json"), "utf8"));
const CONCLUSIONS = join(ROOT, "CourtIsAChessBoard_Conclusion");

function args() {
  const a = process.argv.slice(2), o = { video: null, from: 0, to: null, every: 5 };
  for (let i = 0; i < a.length; i++) {
    if (a[i] === "--video") o.video = a[++i];
    else if (a[i] === "--from") o.from = +a[++i];
    else if (a[i] === "--to") o.to = +a[++i];
    else if (a[i] === "--every") o.every = +a[++i];
    else throw new Error(`Unknown argument ${a[i]}`);
  }
  if (!o.video) {   // newest MP4 in video/out
    const mp4 = readdirSync(join(VIDEO, "out")).filter(f => f.endsWith(".mp4")).map(f => join(VIDEO, "out", f));
    o.video = mp4.sort((x, y) => statSync(y).mtimeMs - statSync(x).mtimeMs)[0] ?? null;
  }
  return o;
}

const shotAt = t => shots.find(s => t >= s.start && t < s.end) ?? shots[shots.length - 1];
const nearBoundary = t => shots.some(s => Math.abs(t - s.start) < 0.6 || Math.abs(t - s.end) < 0.6);
const probeDuration = f => +run("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", f]).trim();

/** Extracts JPG thumbnails at the given times. */
function thumbs(video, times, width, dir) {
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  return times.map((t, i) => {
    const file = join(dir, `${String(i).padStart(4, "0")}.jpg`);
    run("ffmpeg", ["-v", "error", "-ss", t.toFixed(3), "-i", video, "-frames:v", "1", "-vf", `scale=${width}:-2`, "-q:v", "3", "-y", file]);
    return { t, file };
  });
}

async function videoChecks(page, o) {
  if (!o.video || !existsSync(o.video)) return { contact: null, empty: [], note: "No MP4 found in video/out; contact sheet and empty-frame check skipped." };
  const dur = probeDuration(o.video);
  const offset = /preview_(\d+)-/.exec(o.video)?.[1] ? +/preview_(\d+)-/.exec(o.video)[1] : 0;   // previews start at --from
  const every = [];
  // Offset by half a step: shot boundaries fall on whole multiples of 5 s and would show only the dark hold.
  for (let t = o.every / 2; t < dur - 0.01; t += o.every) every.push(t);
  const sheet = thumbs(o.video, every, 480, join(QA, "thumbs"));
  const dense = [];
  for (let t = 0.5; t < dur; t += 1) dense.push(t);
  const small = thumbs(o.video, dense, 160, join(QA, "thumbs_1s"));

  const uri = f => `data:image/jpeg;base64,${readFileSync(f).toString("base64")}`;
  const cells = sheet.map(s => `<figure><img src="${uri(s.file)}"><figcaption>${(s.t + offset).toFixed(0)} s · ${shotAt(s.t + offset).label}</figcaption></figure>`).join("");
  await page.setViewportSize({ width: 6 * 488 + 16, height: 400 });
  await page.setContent(`<style>body{margin:8px;background:#222;font:14px system-ui;color:#ddd;display:grid;grid-template-columns:repeat(6,480px);gap:8px}
    figure{margin:0}img{width:480px;display:block}figcaption{padding:3px 0}</style>${cells}`);
  await page.evaluate(() => Promise.all([...document.images].map(i => i.decode())));
  const contact = join(QA, "contact.png");
  await page.screenshot({ path: contact, fullPage: true });

  // A frame is "empty" when its luminance barely varies (a flat field of one colour).
  await page.setContent("<canvas></canvas>");
  const empty = [];
  for (const s of small) {
    const sd = await page.evaluate(async src => {
      const img = new Image(); img.src = src; await img.decode();
      const c = document.querySelector("canvas"); c.width = img.width; c.height = img.height;
      const g = c.getContext("2d"); g.drawImage(img, 0, 0);
      const d = g.getImageData(0, 0, c.width, c.height).data;
      let sum = 0, sq = 0, n = 0;
      for (let i = 0; i < d.length; i += 4) { const y = 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]; sum += y; sq += y * y; n++; }
      return Math.sqrt(sq / n - (sum / n) ** 2);
    }, uri(s.file));
    // Expected: the opening, shot boundaries, and closing cards on black (shots with darkAt).
    const darkCard = shots.some(x => x.darkAt != null && s.t + offset >= x.start + x.darkAt && s.t + offset < x.end);
    if (sd < 1.5) empty.push({ t: s.t + offset, sd, expected: nearBoundary(s.t + offset) || s.t + offset < 0.6 || darkCard });
  }
  return { contact, empty, dur, video: o.video };
}

async function layoutChecks(page, o) {
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.goto("http://localhost:8080/video/index.html?render");
  await page.waitForFunction(() => window.__READY__ || window.__ERROR__, null, { timeout: 120000 });
  const err = await page.evaluate(() => window.__ERROR__);
  if (err) throw new Error(err);
  const to = Math.min(o.to ?? Infinity, await page.evaluate(() => window.__DURATION__));
  const issues = new Map(), counts = [];
  const C = style.safe.content;
  for (let t = o.from + 0.25; t < to; t += 0.5) {
    const found = await page.evaluate(({ t, C, minFont, zone }) => {
      window.__SEEK__(t);
      const opacityOf = el => { let o = 1; for (let e = el; e && e !== document.body; e = e.parentElement) { const cs = getComputedStyle(e);
        if (cs.visibility === "hidden" || cs.display === "none") return 0; o *= +cs.opacity; } return o; };
      const out = [];
      const desc = el => `${el.tagName.toLowerCase()}${el.className?.baseVal ?? el.className ? `.${String(el.className?.baseVal ?? el.className).split(" ").join(".")}` : ""}` +
        `${el.textContent && el.children.length === 0 ? ` "${el.textContent.slice(0, 30)}"` : ""}`;
      // Several containers can be visible at once (TYPE B thumbnails, TYPE A hand-overs): check them all.
      const visible = [...document.querySelectorAll(".shot")].filter(s => opacityOf(s) > 0.01);
      const shot = visible[visible.length - 1];
      let texts = 0;
      for (const sh of visible) {
        for (const el of sh.querySelectorAll(".t, text, line, path, circle, rect, .intro-big-num, td, th, .intro-aside div")) {
          const op = opacityOf(el);
          if (op < 0.02 || (el.getAttribute("opacity") !== null && +el.getAttribute("opacity") < 0.02)) continue;
          if (el.closest("defs, clipPath, .marker")) continue;   // numbered badges are 15 px by design
          const r = el.getBoundingClientRect();
          if (r.width === 0 && r.height === 0) continue;
          // Clipped away by an overflow-hidden frame (Shot 9 crop): invisible, not a layout fault.
          // Clipped away by any overflow-hidden ancestor (Shot 9 crop, Shot 19 window): invisible, not a layout fault.
          // Only the visible part counts: intersect with every overflow-hidden ancestor.
          let v = { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
          for (let a = el.parentElement; a && a !== sh; a = a.parentElement) {
            if (getComputedStyle(a).overflow !== "hidden") continue;
            const c = a.getBoundingClientRect();
            v = { left: Math.max(v.left, c.left), top: Math.max(v.top, c.top), right: Math.min(v.right, c.right), bottom: Math.min(v.bottom, c.bottom) };
          }
          if (v.right - v.left < 1 || v.bottom - v.top < 1) continue;
          const clippedRect = v.left !== r.left || v.top !== r.top || v.right !== r.right || v.bottom !== r.bottom;
          // Receding or in flight (TYPE B push, thumbnails, dimmed context): checked only while it can be read.
          if (op < 0.6) continue;
          const isText = el.matches(".t, text, .intro-big-num, td, th, .intro-aside div") && el.textContent.trim() && el.children.length === 0;
          if (el.matches(".t") && el.textContent.trim()) texts++;    // crowding: video overlay text only
          const rr = clippedRect ? v : r;
          if (rr.bottom > C.y1 + 1.5) out.push({ kind: "enters subtitle zone", el: desc(el), v: Math.round(rr.bottom) });
          else if (rr.top < C.y0 - 1.5 || rr.left < C.x0 - 1.5 || rr.right > C.x1 + 1.5) out.push({ kind: "outside safe margin", el: desc(el), v: `${Math.round(rr.left)},${Math.round(rr.top)}–${Math.round(rr.right)},${Math.round(rr.bottom)}` });
          // Effective size on the stage (site charts are CSS-scaled): glyph box height / 1.2. Receding or thumbnail
          // elements (effective opacity < 0.5) are context, not reading text, and are skipped.
          // HTML text: computed size × its on-stage scale (box height / layout height); SVG text: glyph box / 1.2.
          if (isText) {
            const fs = el instanceof SVGElement ? r.height / 1.2 : parseFloat(getComputedStyle(el).fontSize) * (el.offsetHeight ? r.height / el.offsetHeight : 1);
            if (fs < minFont - 0.5) out.push({ kind: "text below minimum size", el: desc(el), v: +fs.toFixed(1) });
          }
        }
      }
      for (const cue of document.querySelectorAll(".cue")) {
        if (opacityOf(cue) < 0.02) continue;
        texts++;
        const r = cue.getBoundingClientRect();
        if (r.top < 1080 - zone - 0.5 || r.bottom > 1080) out.push({ kind: "subtitle outside its zone", el: cue.dataset.cue, v: `${Math.round(r.top)}–${Math.round(r.bottom)}` });
      }
      return { out, texts, shot: shot?.dataset.shot ?? null };
    }, { t, C, minFont: style.qa.minTextPx, zone: style.safe.subtitleZone });
    counts.push({ t, texts: found.texts, shot: found.shot });
    for (const f of found.out) {
      const key = `${found.shot}|${f.kind}|${f.el}`;
      if (!issues.has(key)) issues.set(key, { ...f, shot: found.shot, t });
    }
  }
  return { issues: [...issues.values()], crowded: counts.filter(c => c.texts > style.qa.maxOverlayTexts) };
}

/** Seeking must be order-independent: the same time reached from before and from after gives identical pixels. */
async function determinismCheck(page, o) {
  const to = Math.min(o.to ?? Infinity, await page.evaluate(() => window.__DURATION__));
  const times = [0.2, 0.45, 0.7, 0.95].map(f => +(o.from + f * (to - o.from)).toFixed(3));
  const settle = () => page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
  const out = [];
  for (const t of times) {
    await page.evaluate(() => window.__SEEK__(0)); await page.evaluate(t => window.__SEEK__(t), t); await settle();
    const a = await page.screenshot();
    await page.evaluate(d => window.__SEEK__(d), to); await page.evaluate(t => window.__SEEK__(t), t); await settle();
    const b = await page.screenshot();
    out.push({ t, same: a.equals(b) });
  }
  return out;
}

function subtitleChecks() {
  const U = style.subtitles, out = [];
  const cues = subs.cues.slice().sort((a, b) => a.start - b.start);
  cues.forEach((c, i) => {
    if (c.end - c.start < U.minDuration - 1e-6) out.push(`${c.id}: shown ${(c.end - c.start).toFixed(2)} s (< ${U.minDuration} s)`);
    if (c.lines.length > U.maxLines) out.push(`${c.id}: ${c.lines.length} lines`);
    c.lines.forEach(l => { if (l.length > U.maxCharsPerLine) out.push(`${c.id}: line of ${l.length} chars`); });
    if (i && c.start < cues[i - 1].end + U.gap - 1e-6) out.push(`${c.id}: overlaps or is closer than ${U.gap} s to ${cues[i - 1].id}`);
    const shot = shots.find(s => s.id === c.shot);
    // Shots that hand over by X / A / B keep their frame to the end; only dark cuts fade early.
    const next = shots.find(s => s.id === shot.id + 1);
    const fadeAt = ["X", "A", "B"].includes(next?.in) ? shot.end - U.fade : shot.end - style.motion.cut.fadeOut - style.motion.cut.darkHold;
    if (c.end > fadeAt + 1e-6) out.push(`${c.id}: runs ${(c.end - fadeAt).toFixed(2)} s into ${shot.label}'s fade-out`);
  });
  return out;
}

// ---------- numbers ----------

const WORDS = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, forty: 40, hundred: 100 };
const NUM_RE = /[+−-]?\d[\d,]*(?:\.\d+)?(?:\s?(?:%|pp|km\/h|cm|metres|m\b))?/g;

function numericLeaves(file) {
  const vals = [];
  const walk = v => {
    if (typeof v === "number") vals.push(v);
    else if (Array.isArray(v)) { vals.push(v.length); v.forEach(walk); }
    else if (v && typeof v === "object") Object.values(v).forEach(walk);
    else if (typeof v === "string") for (const m of v.matchAll(/-?\d+(?:\.\d+)?/g)) vals.push(+m[0]);
  };
  if (file.endsWith(".csv")) {
    // CSV sources: row count and the sum of every numeric column (scenes show counts and totals).
    const [head, ...rows] = readFileSync(join(ROOT, file), "utf8").trim().split(/\r?\n/).map(l => l.split(","));
    vals.push(rows.length);
    head.forEach((_, j) => { const v = rows.map(r => +r[j]); if (v.every(Number.isFinite)) vals.push(v.reduce((a, b) => a + b, 0)); });
    return vals;
  }
  try { walk(JSON.parse(readFileSync(join(ROOT, file), "utf8"))); } catch { /* not JSON */ }
  return vals;
}

function numberChecks() {
  const conclusions = readFileSync(CONCLUSIONS, "utf8").replace(/−/g, "-");
  const items = [];
  const add = (shot, text, where, pending = false) => {
    for (const m of text.matchAll(NUM_RE)) {
      const raw = m[0].trim();
      const digits = raw.replace(/[^\d.,\-−+]/g, "").replace(/−/g, "-");
      const plain = digits.replace(/,/g, "").replace(/^\+/, "");
      if (/^(19|20)\d\d$/.test(plain) && !raw.includes("%")) continue;   // years
      items.push({ shot, raw, plain, where, pending });
    }
    for (const w of text.toLowerCase().match(/\b[a-z]+\b/g) ?? []) if (w in WORDS) items.push({ shot, raw: w, plain: String(WORDS[w]), where, word: true });
  };
  for (const c of subs.cues) add(c.shot, c.text, "subtitle");
  for (const c of subs.onscreen) add(c.shot, c.text, "on screen");
  for (const s of shots) for (const n of s.numbers ?? []) add(s.id, n.text, "scene", !!n.pending);

  return items.map(it => {
    const shot = shots.find(s => s.id === it.shot);
    const v = +it.plain, dec = (it.plain.split(".")[1] ?? "").length, tol = 0.5 * 10 ** -dec + 1e-9;
    const absPlain = it.plain.replace(/^-/, "");
    const inDoc = new RegExp(`(^|[^\\d.])-?${absPlain.replace(".", "\\.")}([^\\d]|$)`).test(conclusions.replace(/(\d),(\d{3})/g, "$1$2"));
    const files = (shot.data ?? []).filter(f => /\.(json|csv)$/.test(f));
    // Totals across a shot's files (Shot 8: H + M) count as sourced too.
    const csv = files.filter(f => f.endsWith(".csv")).map(numericLeaves);
    const sums = csv.length === 2 ? csv[0].flatMap(a => csv[1].map(b => a + b)) : [];
    const leaf = files.find(f => numericLeaves(f).concat(sums).some(x => Math.abs(Math.abs(x) - Math.abs(v)) < tol || Math.abs(Math.abs(x * 100) - Math.abs(v)) < tol));
    return { ...it, label: shot.label, inDoc, json: leaf ?? null };
  });
}

function causalCheck() {
  const words = /\b(because|so|leads? to|which leads to|causes?|caused)\b/i;
  return subs.cues.filter(c => c.shot === 27 && words.test(c.text)).map(c => `${c.id}: "${c.text}"`);
}

function pendingList() {
  return shots.flatMap(s => {
    const why = [];
    if (s.status !== "built") why.push("placeholder scene");
    if (s.pending) why.push(s.pending);
    for (const n of s.numbers ?? []) if (n.pending) why.push(`number ${n.text} unverified`);
    for (const t of [...subs.cues, ...subs.onscreen].filter(c => c.shot === s.id)) if (t.text.includes("⏳")) why.push(`⏳ in "${t.text}"`);
    return why.length ? [`${s.label}: ${why.join("; ")}`] : [];
  });
}

// ---------- main ----------

const o = args();
mkdirSync(QA, { recursive: true });
const server = await ensureServer(ROOT, 8080);
const browser = await chromium.launch();
const page = await browser.newPage({ reducedMotion: "reduce" });
const vid = await videoChecks(page, o);
const lay = await layoutChecks(page, o);
const det = await determinismCheck(page, o);
await browser.close();
server?.close();
const subIssues = subtitleChecks();
const nums = numberChecks();
const causal = causalCheck();
const pending = pendingList();

const red = s => `🔴 ${s}`;
const md = [
  "# Video QA report", "",
  `Generated by \`video/render/qa.mjs\`. Video: ${vid.video ? vid.video.replace(ROOT + "/", "") : "none"}${vid.dur ? ` (${vid.dur.toFixed(2)} s)` : ""}.` +
    ` Layout range ${o.from}–${o.to ?? "end"} s.`, "",
  "## Contact sheet", "", vid.contact ? "`video/qa/contact.png` (one frame every 5 s)." : vid.note, "",
  "## Empty frames (1 s sampling)", "",
  vid.empty.length ? vid.empty.map(e => `- ${e.t.toFixed(1)} s (${shotAt(e.t).label}), luminance sd ${e.sd.toFixed(2)}${e.expected ? " — expected (opening black, shot boundary or a card on black)" : ` — ${red("unexpected")}`}`).join("\n") : "None.", "",
  "## Layout (live page, every 0.5 s)", "",
  lay.issues.length ? lay.issues.map(i => `- ${red(i.kind)} · ${i.shot} @ ${i.t.toFixed(2)} s · ${i.el} (${i.v})`).join("\n") : "No element enters the subtitle zone or the safe margins; no text below the minimum size.", "",
  lay.crowded.length ? `More than ${style.qa.maxOverlayTexts} text elements at: ${[...new Set(lay.crowded.map(c => `${c.shot} @ ${c.t.toFixed(1)} s (${c.texts})`))].slice(0, 30).join(", ")}` : `At most ${style.qa.maxOverlayTexts} text elements in every sampled frame.`, "",
  "## Determinism (seek from start vs from end)", "",
  det.map(d => `- ${d.t.toFixed(2)} s: ${d.same ? "identical" : red("pixels differ")}`).join("\n"), "",
  "## Subtitle timing", "",
  subIssues.length ? subIssues.map(s => `- ${s}`).join("\n") : "All cues ≥ 2.5 s, ≤ 2 lines of ≤ 42 characters, no overlaps, all inside their shot.", "",
  "## Numbers vs sources", "",
  "Source = the conclusions document (`CourtIsAChessBoard_Conclusion`) or a numeric value in the shot's own data files (`shots.json` → data).",
  "Number words are listed for a manual check (they cannot be matched reliably).", "",
  "| Shot | Where | Number | Conclusions doc | Shot data | Status |", "|---|---|---|---|---|---|",
  ...nums.map(n => {
    const ok = n.inDoc || n.json;
    const status = n.word ? "check by hand" : n.pending ? red("pending (⏳)") : ok ? "ok" : red("no source found");
    return `| ${n.label} | ${n.where} | ${n.raw} | ${n.inDoc ? "yes" : "—"} | ${n.json ? n.json.replace("Data/processed/", "") : "—"} | ${status} |`;
  }), "",
  "## Shot 27 causal wording", "", causal.length ? causal.map(c => `- ${red(c)}`).join("\n") : "No because / so / leads to / causes in Shot 27's subtitles.", "",
  "## Still pending (⏳)", "", pending.length ? pending.map(p => `- ${p}`).join("\n") : "Nothing pending.", ""
].join("\n");
writeFileSync(join(QA, "report.md"), md);
const reds = (md.match(/🔴/g) ?? []).length;
console.log(`QA report: video/qa/report.md (${reds} red items). Contact sheet: ${vid.contact ?? "skipped"}.`);
