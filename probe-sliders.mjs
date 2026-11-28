// probe-sliders.mjs — 探测页面里的图表和控件长什么样
// 用法: node probe-sliders.mjs        (或 URL=http://127.0.0.1:5502/ node probe-sliders.mjs)
// 把输出整段复制给我

import { chromium } from 'playwright';

const URL = process.env.URL || 'http://localhost:8080/';

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
await page.goto(URL, { waitUntil: 'networkidle', timeout: 60000 });
await page.waitForTimeout(2000);

// 滚一遍全页，触发懒加载 / IntersectionObserver
await page.evaluate(async () => {
  const h = document.body.scrollHeight;
  for (let y = 0; y < h; y += 800) {
    window.scrollTo(0, y);
    await new Promise(r => setTimeout(r, 120));
  }
  window.scrollTo(0, 0);
});
await page.waitForTimeout(2500);

const rep = await page.evaluate(() => {
  const L = [];
  const desc = e => {
    const r = e.getBoundingClientRect();
    return [
      e.tagName.toLowerCase(),
      e.id ? '#' + e.id : '',
      e.className && typeof e.className === 'string'
        ? '.' + e.className.trim().split(/\s+/).slice(0, 4).join('.') : '',
      e.type ? `type=${e.type}` : '',
      e.getAttribute('role') ? `role=${e.getAttribute('role')}` : '',
      e.hasAttribute('min') ? `min=${e.getAttribute('min')}` : '',
      e.hasAttribute('max') ? `max=${e.getAttribute('max')}` : '',
      e.hasAttribute('value') ? `value=${e.getAttribute('value')}` : '',
      `${Math.round(r.width)}x${Math.round(r.height)}`,
    ].filter(Boolean).join(' ');
  };

  L.push('== PAGE ==');
  L.push('title: ' + document.title);
  L.push('scrollHeight: ' + document.body.scrollHeight);
  L.push(`svg:${document.querySelectorAll('svg').length}  canvas:${document.querySelectorAll('canvas').length}  section:${document.querySelectorAll('section').length}  figure:${document.querySelectorAll('figure').length}`);

  L.push('\n== SECTION / FIGURE IDS ==');
  document.querySelectorAll('section[id], figure[id], div[id*="fig"], div[id*="chart"]').forEach(e => {
    const r = e.getBoundingClientRect();
    if (r.width > 200) L.push('  ' + desc(e));
  });

  L.push('\n== ALL <input> ==');
  const ins = document.querySelectorAll('input');
  if (!ins.length) L.push('  (none)');
  ins.forEach(e => L.push('  ' + desc(e)));

  L.push('\n== ALL <button> (first 40) ==');
  const bs = [...document.querySelectorAll('button')].slice(0, 40);
  if (!bs.length) L.push('  (none)');
  bs.forEach(e => L.push('  ' + desc(e) + '  text="' + (e.textContent || '').trim().slice(0, 30) + '"'));

  L.push('\n== [role=slider] / aria ==');
  const ar = document.querySelectorAll('[role=slider],[aria-valuenow],[role=tablist],[role=tab]');
  if (!ar.length) L.push('  (none)');
  ar.forEach(e => L.push('  ' + desc(e)));

  L.push('\n== CUSTOM ELEMENTS (tag with dash) ==');
  const ce = new Set();
  document.querySelectorAll('*').forEach(e => {
    if (e.tagName.includes('-')) ce.add(e.tagName.toLowerCase());
  });
  L.push(ce.size ? '  ' + [...ce].join(', ') : '  (none)');

  L.push('\n== id/class 里含 slid|range|step|scrub|control|toggle|phase|state|nav ==');
  const re = /slid|range|step|scrub|control|toggle|phase|state|nav|knob|handle|track/i;
  let n = 0;
  document.querySelectorAll('*').forEach(e => {
    if (n >= 60) return;
    const cls = typeof e.className === 'string' ? e.className : '';
    if (re.test(e.id) || re.test(cls)) { L.push('  ' + desc(e)); n++; }
  });
  if (!n) L.push('  (none)');

  L.push('\n== LINKS (可能图表在子页面) ==');
  const hrefs = new Set();
  document.querySelectorAll('a[href]').forEach(a => {
    const h = a.getAttribute('href');
    if (h && !h.startsWith('http')) hrefs.add(h);
  });
  L.push(hrefs.size ? '  ' + [...hrefs].slice(0, 30).join('  ') : '  (none)');

  return L.join('\n');
});

console.log(rep);
await browser.close();