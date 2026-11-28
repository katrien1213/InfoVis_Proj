// capture-sliders.mjs — 自动录制网站上所有带 slider 的 D3 图表
//
// 用法:
//   1. 先启动本地服务器:  npx http-server -p 8080 -c-1
//   2. 另开一个终端:      node capture-sliders.mjs
//   3. 只录某一张图:      node capture-sliders.mjs 1-1
//   4. 换地址:            URL=http://127.0.0.1:5502/ node capture-sliders.mjs
//
// 输出: exports/<图表名>.mp4  (2 倍分辨率, CRF 16 高清)

import { chromium } from 'playwright';
import { execFileSync } from 'node:child_process';
import { mkdirSync, rmSync } from 'node:fs';
import path from 'node:path';

// ─── 参数 ────────────────────────────────────────────────
const URL      = process.env.URL || 'http://localhost:8080/';
const OUT      = 'exports';
const SCALE    = 2;      // 2 = 两倍分辨率。想要 4K 级别改成 3
const FPS      = 30;
const SWEEP    = 3.5;    // slider 从头推到尾的秒数
const HOLD     = 0.6;    // 两端各停留的秒数
const PINGPONG = true;   // 推到底后再推回来
const SETTLE   = 0;      // 每帧额外等待 ms。画面有拖影就改成 40
const VW = 1600, VH = 1000;
// ─────────────────────────────────────────────────────────

const ONLY = process.argv[2] || null;
const ease = t => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

const browser = await chromium.launch();
const page = await browser.newPage({
  viewport: { width: VW, height: VH },
  deviceScaleFactor: SCALE,
});

console.log('opening', URL);
await page.goto(URL, { waitUntil: 'networkidle', timeout: 60000 });
await page.evaluate(() => document.fonts && document.fonts.ready);
await page.waitForTimeout(2500);

// 找出每个 slider 所属的图表容器
const figs = await page.evaluate(() => {
  const seen = new Set();
  const out = [];
  document.querySelectorAll('input[type=range]').forEach((s, i) => {
    let n = s;
    while (n && n !== document.body) {
      const r = n.getBoundingClientRect();
      if (r.width >= 600 && r.height >= 380) break;
      n = n.parentElement;
    }
    if (!n || n === document.body) n = s.parentElement;
    if (seen.has(n)) return;
    seen.add(n);
    const raw = n.id || s.id || s.getAttribute('aria-label') || 'fig' + (i + 1);
    const name = raw.replace(/[^A-Za-z0-9_.-]+/g, '-').slice(0, 48);
    n.setAttribute('data-cap', name);
    s.setAttribute('data-capslider', name);
    out.push({
      name,
      min: Number(s.min || 0),
      max: Number(s.max || 100),
      step: Number(s.step || 1),
    });
  });
  return out;
});

if (!figs.length) {
  console.log('没有找到 input[type=range]。检查页面是否完全加载，或者 slider 用了自定义元素。');
  await browser.close();
  process.exit(0);
}
console.log(`找到 ${figs.length} 张带 slider 的图表:`);
figs.forEach(f => console.log('   ', f.name, `[${f.min} → ${f.max}]`));

mkdirSync(OUT, { recursive: true });

for (const f of figs) {
  if (ONLY && !f.name.includes(ONLY)) continue;

  const dir = path.join(OUT, '_frames', f.name);
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });

  const el = page.locator(`[data-cap="${f.name}"]`);
  await el.scrollIntoViewIfNeeded();
  await page.waitForTimeout(500);

  const hold = Math.round(HOLD * FPS);
  const sweep = Math.round(SWEEP * FPS);
  const ts = [];
  for (let i = 0; i < hold; i++) ts.push(0);
  for (let i = 1; i <= sweep; i++) ts.push(ease(i / sweep));
  for (let i = 0; i < hold; i++) ts.push(1);
  if (PINGPONG) {
    for (let i = sweep - 1; i >= 0; i--) ts.push(ease(i / sweep));
    for (let i = 0; i < hold; i++) ts.push(0);
  }

  process.stdout.write(`录制 ${f.name} (${ts.length} 帧) `);
  let k = 0;
  for (const t of ts) {
    const v = f.min + t * (f.max - f.min);
    await page.evaluate(
      ({ name, v, step, min }) => {
        const s = document.querySelector(`[data-capslider="${name}"]`);
        const snapped = step > 0 ? min + Math.round((v - min) / step) * step : v;
        const set = Object.getOwnPropertyDescriptor(
          HTMLInputElement.prototype, 'value').set;
        set.call(s, String(snapped));
        s.dispatchEvent(new Event('input', { bubbles: true }));
        s.dispatchEvent(new Event('change', { bubbles: true }));
      },
      { name: f.name, v, step: f.step, min: f.min }
    );
    if (SETTLE) await page.waitForTimeout(SETTLE);
    await el.screenshot({
      path: path.join(dir, String(k++).padStart(5, '0') + '.png'),
    });
    if (k % 30 === 0) process.stdout.write('.');
  }
  process.stdout.write('\n');

  const mp4 = path.join(OUT, f.name + '.mp4');
  execFileSync('ffmpeg', [
    '-y', '-framerate', String(FPS),
    '-i', path.join(dir, '%05d.png'),
    '-vf', 'crop=floor(iw/2)*2:floor(ih/2)*2',
    '-c:v', 'libx264', '-preset', 'slow', '-crf', '16',
    '-pix_fmt', 'yuv420p', mp4,
  ], { stdio: ['ignore', 'ignore', 'inherit'] });
  console.log('   →', mp4);
}

await browser.close();
console.log('\n完成。视频在 ' + OUT + '/ ，帧文件在 ' + OUT + '/_frames/ (可以删掉)');