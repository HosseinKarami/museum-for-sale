// Screenshots of the museum while it is running.
// Usage: node tools/shots.ts <folder> [--phone] [--at=-1,0,2.5] [--year=1977]
import { chromium } from '@playwright/test';
import { EXHIBITS } from '../src/exhibits.ts';

const [folder = '.', ...flags] = process.argv.slice(2);
const phone = flags.includes('--phone');
const stops = (flags.find((flag) => flag.startsWith('--at='))?.slice(5) ?? '-1,0,1,2').split(',').map(Number);
const year = flags.find((flag) => flag.startsWith('--year='))?.slice(7);
const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=metal', '--enable-gpu'] });
const context = await browser.newContext(phone ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true } : { viewport: { width: 1440, height: 810 }, deviceScaleFactor: 1 });

/** Opens the page close to the stop, so there is no long walk to wait for. */
async function shoot(stop: number): Promise<void> {
  const page = await context.newPage();
  page.on('console', (message) => message.type() === 'error' && console.log('console:', message.text()));
  page.on('pageerror', (error) => console.log('error:', error.message));
  const near = Math.min(EXHIBITS.length - 1, Math.round(stop));
  await page.goto(`http://127.0.0.1:5182/museum-for-sale/#${year ?? (near >= 0 ? EXHIBITS[near]!.key : '')}`);
  await page.waitForFunction(() => document.documentElement.dataset.place && document.fonts.status === 'loaded' && document.querySelector('.buy, .offer img'));
  await page.evaluate((to) => {
    document.documentElement.style.scrollSnapType = 'none';
    scrollTo(0, (to + 1) * document.querySelector<HTMLElement>('#entrance')!.offsetHeight);
  }, stop);
  await page.waitForTimeout(3000);
  await page.screenshot({ path: `${folder}/${phone ? 'phone' : 'desk'}${year ? `-${year}` : ''}-${stop}.jpg`, type: 'jpeg', quality: 86 });
  await page.close();
}

// A few tabs at a time, so the graphics card isn't swamped.
const queue = [...stops];
await Promise.all([0, 1, 2].map(async () => {
  for (let stop = queue.shift(); stop !== undefined; stop = queue.shift()) {
    const now = stop;
    // The dev server may refresh a page once, right after the code changed.
    await shoot(now).catch(() => shoot(now));
  }
}));
await browser.close();
