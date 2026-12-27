// Walks through the museum like a visitor would, on a computer and on a phone. Never opens a shop's link.
// Usage: npm start (or npm run dev), then in another window: npm run visit
import { chromium, type BrowserContextOptions, type Page } from '@playwright/test';
import { EXHIBITS } from '../src/exhibits.ts';
import { inWords } from '../src/time.ts';

const HOME = process.argv[2] ?? 'http://127.0.0.1:5182/museum-for-sale/';
const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=metal', '--enable-gpu'] });
const results: [boolean, string][] = [];
const check = (name: string, ok: boolean, detail = '') => results.push([ok, ok || !detail ? name : `${name}: ${detail}`]);
const computer: BrowserContextOptions = { viewport: { width: 1440, height: 810 } };
const phone: BrowserContextOptions = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true };

async function visit(name: string, options: BrowserContextOptions, act: (page: Page, errors: string[]) => Promise<void>, before?: (page: Page) => Promise<unknown>): Promise<void> {
  const context = await browser.newContext(options);
  const page = await context.newPage();
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => message.type() === 'error' && errors.push(message.text()));
  try {
    await before?.(page);
    await act(page, errors);
  } catch (error) {
    check(name, false, (error as Error).message.split('\n')[0]);
  }
  await context.close();
}

const at = (page: Page, key: string) => page.waitForSelector(`#${key}[data-active]`, { timeout: 8000, state: 'attached' });
const ready = (page: Page) => page.waitForSelector('.buy', { state: 'attached', timeout: 15_000 });
const pieces = await (async () => {
  const page = await browser.newPage();
  const answer = page.waitForResponse((r) => r.url().endsWith('/api/exhibits'));
  await page.goto(HOME);
  const { pieces } = (await (await answer).json()) as { pieces: Record<string, { url: string; price: number; earns: boolean; promoted: boolean } | null> };
  await page.close();
  return pieces;
})();
const missing = EXHIBITS.filter((exhibit) => !pieces[exhibit.key]).map((exhibit) => exhibit.key);
check('every room has something for sale today', missing.length === 0, missing.join(', '));
/** Everything in a link except the click ID, which is different for every visitor. */
const plain = (url = '') => url.replace(/([?&](?:_gsid|shclid)=)[^&]+/g, '$1');
const clickId = (url: string | null) => /[?&]shclid=([^&]+)/.exec(url ?? '')?.[1];
const earning = Object.values(pieces).some((piece) => piece?.earns);
const mock = (body: object, status = 200) => (page: Page) => page.route('**/api/exhibits*', (route) => route.fulfill({ status, json: body }));

const walk = (from: number, to: number) => visit(`walk ${from}`, computer, async (page, errors) => {
  await page.goto(`${HOME}#${EXHIBITS[from]!.key}`);
  await ready(page);
  for (let i = from; i < to; i++) {
    const { key, years } = EXHIBITS[i]!;
    await at(page, key);
    await page.waitForSelector(`#${key}[data-placed]`, { state: 'attached', timeout: 10_000 });
    await page.waitForFunction((text) => document.querySelector('#number')!.textContent === text, inWords(years), { timeout: 4000 });
    const link = await page.$eval(`#${key} .buy`, (a) => ({ href: a.getAttribute('href')!, target: (a as HTMLAnchorElement).target, rel: (a as HTMLAnchorElement).rel }));
    const note = await page.textContent(`#${key} .paid`);
    const { url, earns, promoted } = pieces[key] ?? {};
    check(`${key}: object, counter and link are right`, plain(link.href) === plain(url) && link.target === '_blank' && link.rel === (promoted ? 'sponsored noopener' : 'noopener'), plain(JSON.stringify(link)));
    check(`${key}: says whether it pays`, note === `${promoted ? 'Promoted ' : ''}${earns ? 'We may earn a commission if you buy.' : ''}`, note ?? '');
    if (i < to - 1) await page.keyboard.press('ArrowDown');
  }
  check(`rooms ${from + 1} to ${to}: no errors`, errors.length === 0, errors[0]);
});

await Promise.all([
  walk(0, 7),
  walk(7, EXHIBITS.length),
  visit('computer', computer, async (page) => {
    await page.goto(HOME);
    await ready(page);
    await page.mouse.move(700, 300);
    await page.mouse.wheel(0, 500);
    await at(page, EXHIBITS[0]!.key);
    await page.waitForTimeout(700);
    await page.locator('#meteorite .label').hover();
    await page.mouse.wheel(0, 500);
    await at(page, EXHIBITS[1]!.key);
    check('scrolling works, also on top of a label', true);
    const speed = await page.evaluate(async () => {
      scrollTo(0, innerHeight * 7);
      const times: number[] = [];
      let last = performance.now();
      while (times.length < 120) await new Promise<void>((done) => requestAnimationFrame((now) => (times.push(now - last), (last = now), done())));
      return times.sort((a, b) => a - b)[60]!;
    });
    check('walking is smooth', speed < 25, `${speed.toFixed(1)} ms a frame`);
    await page.click('#plan button[aria-label="Nintendo Game Boy"]');
    await at(page, 'gameboy');
    check('the floor plan jumps to a room', true);
    await page.click('#about-open');
    check('About opens', await page.isVisible('#about'));
    await page.keyboard.press('Escape');
    check('About closes', !(await page.isVisible('#about')));
  }),
  visit('birth year', computer, async (page) => {
    await page.goto(`${HOME}#your-year`);
    await at(page, 'your-year');
    // The number of the room before fades out first.
    await page.waitForFunction(() => getComputedStyle(document.querySelector('#counter')!).opacity === '0', null, { timeout: 3000 });
    check('no number before a year is typed', true);
    await page.fill('#year', '1850');
    await page.click('#year-form button');
    check('a year too far back is explained', (await page.textContent('#year-note'))!.includes('1900'));
    await page.fill('#year', '1977');
    await page.keyboard.press('Enter');
    await page.waitForSelector('#year-list li', { timeout: 20_000 });
    const wall = await page.$$eval('#year-list li', (items) => items.map((item) => item.textContent!));
    check('1977 hangs Star Wars, a magazine and Rumours', wall.length === 3 && /Star Wars/.test(wall[0]!) && /Magazine from 1977/.test(wall[1]!) && /Rumours/.test(wall[2]!), wall.join(' | '));
    const age = inWords(new Date().getFullYear() - 1977);
    await page.waitForFunction((text) => document.querySelector('#number')!.textContent === text, age, { timeout: 5000 });
    check('the counter shows the visitor\'s age', true);
    await page.fill('#year', '2026');
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => document.querySelector('#year-list')!.textContent!.includes('World Cup'), null, { timeout: 20_000 });
    await page.waitForFunction(() => document.querySelector('#number')!.textContent === 'Now', null, { timeout: 5000 });
    check('2026 hangs the World Cup and says "Now"', true);
    if (earning) {
      check('the last room says it may earn, before the links', (await page.textContent('#year-paid + #year-list')) !== null && /We may earn a commission/.test((await page.textContent('#year-paid'))!));
      const links = await page.$$eval('#year-list li', (items) => items.map((item) => ({ url: item.querySelector('a')!.getAttribute('href')!, text: item.textContent!, rel: item.querySelector('a')!.rel })));
      const all = (await page.textContent('#year-paid'))!.startsWith('Promoted');
      check('the last room marks what is promoted', links.every(({ url, text, rel }) => clickId(url) && (all || text.includes('Promoted')) === (rel === 'sponsored noopener')));
    }
  }),
  visit('phone', phone, async (page, errors) => {
    await page.goto(`${HOME}#titanic`);
    await ready(page);
    await at(page, 'titanic');
    const sizes = await page.evaluate(() => {
      const box = (selector: string) => document.querySelector(selector)!.getBoundingClientRect();
      return { wide: document.documentElement.scrollWidth, buy: box('#titanic .buy').height, label: box('#titanic .label'), counter: box('#counter') };
    });
    check('phone: nothing sticks out sideways', sizes.wide <= 390, String(sizes.wide));
    check('phone: the buy button is big enough to tap', sizes.buy >= 44);
    check('phone: the label stays clear of the number', sizes.label.top > sizes.counter.bottom && sizes.label.bottom <= 844);
    // Still the same page, so this is somebody following a shared link while the museum is open.
    await page.goto(`${HOME}#1977`);
    await at(page, 'your-year');
    await page.waitForSelector('#year-list li', { timeout: 20_000 });
    check('a link to a year works while the museum is open', true);
    // On this screen the lowest frame ends 508 pixels from the top.
    await page.waitForTimeout(800);
    const top = (await page.locator('.year').boundingBox())!.y;
    check('phone: the last label stays clear of the frames', top >= 508, String(top));
    check('phone: no errors', errors.length === 0, errors[0]);
  }),
  ...(earning ? [visit('own links', computer, async (page) => {
    const asked: string[] = [];
    page.on('request', (request) => request.url().includes('/api/exhibits') && asked.push(request.url().split('?')[1] ?? 'shared'));
    await page.goto(HOME);
    await ready(page);
    await page.waitForTimeout(600);
    check('at the entrance, visitors share one answer', asked.join() === 'shared', asked.join());
    const href = () => page.getAttribute('#meteorite .buy', 'href');
    const shared = await href();
    await page.keyboard.press('ArrowDown');
    await at(page, 'meteorite');
    await page.waitForFunction((before) => document.querySelector('#meteorite .buy')!.getAttribute('href') !== before, shared, { timeout: 8000 });
    check('inside, a visitor gets links of their own', clickId(shared) !== clickId(await href()) && plain(shared!) === plain((await href())!));
    await page.keyboard.press('ArrowDown');
    await at(page, 'moon');
    check('and only asks once', asked.join() === 'shared,own', asked.join());
  })] : []),
  visit('replaced', computer, async (page) => {
    // The meteorite sells while someone is on their way in, and the next one takes its place.
    let calls = 0;
    await page.route('**/api/exhibits*', (route) => route.fulfill({ json: { pieces: { ...pieces, meteorite: { ...(calls++ ? pieces['moon'] : pieces['meteorite']), earns: true, store: calls > 1 ? 'Second Shop' : 'First Shop' } } } }));
    await page.goto(`${HOME}#meteorite`);
    await at(page, 'meteorite');
    await page.waitForFunction(() => document.querySelector('#meteorite .store')!.textContent!.includes('Second Shop'), null, { timeout: 5000 });
    check('a piece that sells on the way in is replaced', calls === 2, String(calls));
  }),
  visit('sold', computer, async (page) => {
    await page.goto(`${HOME}#moon`);
    await at(page, 'moon');
    await page.waitForFunction(() => document.querySelector('#moon .offer')!.textContent!.startsWith('Sold'), null, { timeout: 5000 });
    check('a sold piece says so and has no link', (await page.$$('#moon a')).length === 0);
  }, mock({ pieces: { ...pieces, moon: null } })),
  visit('shops down', computer, async (page) => {
    await page.goto(`${HOME}#moon`);
    await at(page, 'moon');
    await page.waitForFunction(() => document.querySelector('#moon .offer')!.textContent!.includes('Reload'), null, { timeout: 5000 });
    check('when the shops don\'t answer, the label says what to do', true);
  }, mock({ error: 'down' }, 502)),
  visit('no 3D', computer, async (page, errors) => {
    await page.goto(HOME);
    await ready(page);
    check('without 3D, every piece is still listed with its photo', (await page.locator('.label:visible img').count()) === EXHIBITS.length - missing.length);
    const loud = errors.filter((error) => !error.includes('WebGL'));
    check('without 3D: no errors', loud.length === 0, loud[0]);
  }, (page) => page.addInitScript(() => { HTMLCanvasElement.prototype.getContext = new Proxy(HTMLCanvasElement.prototype.getContext, { apply: (get, canvas, args) => (String(args[0]).startsWith('webgl') ? null : Reflect.apply(get, canvas, args)) }); })),
  visit('calm', { ...computer, reducedMotion: 'reduce' }, async (page) => {
    await page.goto(HOME);
    await ready(page);
    await page.keyboard.press('ArrowDown');
    await at(page, EXHIBITS[0]!.key);
    check('with less motion, rooms change without walking', true);
  }),
]);
await browser.close();
for (const [ok, name] of results) console.log(ok ? '  ok ' : 'FAIL ', name);
console.log(`${results.filter(([ok]) => ok).length} of ${results.length} passed`);
process.exitCode = results.every(([ok]) => ok) ? 0 : 1;
