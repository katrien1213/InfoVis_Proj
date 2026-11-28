// probe2.mjs — 抓 JS 报错和加载失败的文件
// 用法: node probe2.mjs
// 把输出整段贴给我

import { chromium } from 'playwright';

const URL = process.env.URL || 'http://localhost:8080/';

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });

const log = [];
page.on('console', m => log.push(`[console.${m.type()}] ${m.text()}`.slice(0, 300)));
page.on('pageerror', e => log.push(`[PAGEERROR] ${e.message}`.slice(0, 500)));
page.on('requestfailed', r =>
  log.push(`[FAILED] ${r.failure()?.errorText}  ${r.url()}`.slice(0, 300)));
page.on('response', r => {
  if (r.status() >= 400) log.push(`[HTTP ${r.status()}] ${r.url()}`.slice(0, 300));
});

console.log('opening', URL);
await page.goto(URL, { waitUntil: 'networkidle', timeout: 60000 });
await page.waitForTimeout(4000);

let state = await page.evaluate(() => ({
  h: document.body.scrollHeight,
  svg: document.querySelectorAll('svg').length,
  btn: document.querySelectorAll('button').length,
}));
console.log('\n== 初始加载后 ==');
console.log(`scrollHeight=${state.h}  svg=${state.svg}  button=${state.btn}`);

// 试试跳到某一章
console.log('\n== 跳转 #chapter-1 后 ==');
await page.goto(URL + '#chapter-1', { waitUntil: 'networkidle' });
await page.waitForTimeout(4000);
state = await page.evaluate(() => ({
  h: document.body.scrollHeight,
  svg: document.querySelectorAll('svg').length,
  btn: document.querySelectorAll('button').length,
}));
console.log(`scrollHeight=${state.h}  svg=${state.svg}  button=${state.btn}`);

console.log('\n== 控制台 / 错误 / 加载失败 ==');
console.log(log.length ? log.join('\n') : '(没有任何输出，说明 JS 可能根本没执行)');

console.log('\n== body 最前面 1200 个字符 ==');
console.log(await page.evaluate(() => document.body.innerHTML.slice(0, 1200)));

await browser.close();