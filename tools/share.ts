// Takes the picture people see when the museum is shared. It has to be running. Usage: node tools/share.ts
import { chromium } from '@playwright/test';

const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=metal', '--enable-gpu'] });
const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
await page.goto('http://127.0.0.1:5182/museum-for-sale/#meteorite');
await page.waitForSelector('#meteorite[data-placed]', { state: 'attached', timeout: 20_000 });
// A picture stays around for years and prices may only be shown for ten minutes, so this one has no price.
await page.addStyleTag({
  content: `header, .offer .store, .paid, .source { display: none !important }
    .label { width: 390px !important; padding: 26px 28px 28px !important }
    .label h2 { font-size: 34px !important } .label .age { font-size: 19px !important } .label .text { font-size: 18px !important }
    .buy { font-size: 0 !important; line-height: 0; align-content: center; min-height: 54px !important; padding: 0 26px !important } .buy::after { content: 'Buy it'; font-size: 20px; line-height: 1.2 }`,
});
await page.waitForTimeout(3000);
await page.screenshot({ path: 'public/share.jpg', type: 'jpeg', quality: 88 });
await browser.close();
