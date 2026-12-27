// Shows what the last room hangs for every year, so someone can look through it.
// Usage: node tools/years.ts <folder> [1957,1958,1990]
import { writeFileSync } from 'node:fs';
import { chromium } from '@playwright/test';
import { Catalog } from '../server/catalog.ts';
import { FIRST_YEAR, LAST_YEAR } from '../src/span.ts';
import { finds, type Find } from '../server/years.ts';

const [folder = '.', only] = process.argv.slice(2);
try {
  process.loadEnvFile('.env');
} catch {
  // Works without a key too, but paid products can change the results, so look at what visitors will see.
}
const catalog = new Catalog(process.env);
const years = only ? only.split(',').map(Number) : Array.from({ length: LAST_YEAR - FIRST_YEAR + 1 }, (_, i) => FIRST_YEAR + i);
const found: Record<number, Find[]> = {};
const queue = [...years];
// Ten years at a time. The catalog itself keeps to Shopify's five searches a second.
await Promise.all(
  Array.from({ length: 10 }, async () => {
    for (let year = queue.shift(); year; year = queue.shift()) {
      found[year] = await finds(year, (query) => catalog.search(query)).catch((error: Error) => {
        console.log(year, error.message);
        return [];
      });
    }
  }),
);
const missing = years.filter((year) => found[year]!.length < 3);
console.log(`${years.length} years, ${missing.length} with fewer than 3 pieces: ${missing.join(', ')}`);
writeFileSync(`${folder}/years.json`, JSON.stringify(found, null, 1));

const browser = await chromium.launch({ channel: 'chrome' });
const css =
  'body{margin:6px;font:11px sans-serif;display:grid;grid-template-columns:repeat(4,1fr);gap:6px}section{display:flex;gap:4px;border:1px solid #ccc;padding:3px}b{font-size:15px;width:36px}figure{margin:0;width:112px}img{width:112px;height:96px;object-fit:contain;background:#eee}';
const sheets: number[][] = [];
for (let i = 0; i < years.length; i += 32) sheets.push(years.slice(i, i + 32));
const card = (find: Find) =>
  `<figure><img src="${find.image}${find.image.includes('?') ? '&' : '?'}width=224"><br><i>${find.said}</i><br>${find.title.replaceAll('<', '').slice(0, 58)} $${find.price / 100}</figure>`;
await Promise.all(
  sheets.map(async (group, i) => {
    const page = await browser.newPage({ viewport: { width: 1640, height: 900 } });
    await page.setContent(`<style>${css}</style>${group.map((year) => `<section><b>${year}</b>${found[year]!.map(card).join('')}</section>`).join('')}`);
    await page.waitForLoadState('networkidle', { timeout: 20_000 }).catch(() => {});
    await page.screenshot({ path: `${folder}/years-${i}.jpg`, type: 'jpeg', quality: 80, fullPage: true });
  }),
);
await browser.close();
