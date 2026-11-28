import { chromium } from 'playwright';

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
await page.goto('http://localhost:8080/');
await page.waitForTimeout(2000);
await page.screenshot({ path: 'test.png' });
await browser.close();
console.log('done: test.png');
