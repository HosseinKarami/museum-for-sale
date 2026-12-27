import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { Catalog } from '../server/catalog.ts';

const realFetch = globalThis.fetch;
const realWarn = console.warn;
const link = (click: number) => `https://shop.com/products/1?variantId=7&_gsid=a&shcgid=cat&shclid=clk_${click}`;
const product = (id: string, click: number) => ({
  title: 'Trilobite',
  variants: [{
    id: `${id}${click ? `?shcgid=cat&shclid=clk_${click}` : ''}`, url: click ? link(click) : 'https://shop.test/1', price: { amount: 5900, currency: 'USD' }, seller: { name: 'Shop' },
    media: [{ type: 'image', url: 'https://cdn.test/a.jpg' }], ...(click && { placement: { type: 'affiliate', commission: { percentage: { value: 12.5 } } } }),
  }],
});

interface Call { url: string; auth: string | undefined; tool: string; profile: string; catalog: { catalog_id?: string; ids?: string[] } }
/** Stands in for Shopify: tracked links for anyone with a pass and a catalog ID, unless the test says otherwise. */
function pretend(odd: (call: Call, count: number) => { status?: number; body?: object } | undefined = () => undefined): Call[] {
  const calls: Call[] = [];
  globalThis.fetch = (async (url: string, init: { headers: Record<string, string>; body: string }) => {
    const { params } = JSON.parse(init.body);
    const call: Call = { url: String(url), auth: init.headers['Authorization'], tool: params?.name, profile: params?.arguments.meta['ucp-agent'].profile, catalog: params?.arguments.catalog ?? {} };
    calls.push(call);
    const usual = call.url.includes('/auth/')
      ? { access_token: `x.${Buffer.from(JSON.stringify({ exp: Date.now() / 1000 + 3600 })).toString('base64url')}.y` }
      : { result: { structuredContent: { products: (call.catalog.ids ?? ['gid://shopify/ProductVariant/7']).map((id) => product(id, call.auth && call.catalog.catalog_id ? calls.length : 0)) } } };
    const { status = 200, body = usual } = odd(call, calls.length) ?? {};
    return new Response(JSON.stringify(body), { status });
  }) as unknown as typeof fetch;
  return calls;
}
const shopify = (calls: Call[]) => calls.filter((call) => call.tool);
const KEYS = { SHOPIFY_CLIENT_ID: 'cat', SHOPIFY_CLIENT_SECRET: 'cat', SHOPIFY_CATALOG_ID: 'cat' };
const IDS = Array.from({ length: 26 }, (_, i) => String(i + 1));
let warnings: string[] = [];
const listen = () => {
  warnings = [];
  console.warn = (text: string) => warnings.push(text);
};
afterEach(() => {
  globalThis.fetch = realFetch;
  console.warn = realWarn;
});

test('without a key it asks anonymously, ten at a time, and claims nothing', async () => {
  const calls = pretend();
  const catalog = new Catalog({}, 1);
  const pieces = await catalog.lookup(IDS);
  assert.equal(pieces.length, 26);
  assert.ok(pieces.every((piece) => !piece.earns && !piece.promoted));
  assert.deepEqual(calls.map((call) => [call.auth, call.catalog.catalog_id, call.catalog.ids!.length]), [[undefined, undefined, 10], [undefined, undefined, 10], [undefined, undefined, 6]]);
  assert.equal(await catalog.lookupAfresh(IDS), null, 'own links gain nothing without a key');
});

test('with a key everything takes one request, links are untouched and rates stay on the server', async () => {
  const calls = pretend();
  const catalog = new Catalog(KEYS, 1);
  const [pieces, found] = await Promise.all([catalog.lookup(IDS), catalog.search('trilobite')]);
  assert.equal(calls.filter((call) => call.url.includes('/auth/')).length, 1, 'one pass is enough');
  assert.equal(shopify(calls).length, 2);
  assert.ok(shopify(calls).every((call) => call.auth?.startsWith('Bearer ') && call.catalog.catalog_id === 'cat'));
  assert.match(shopify(calls).find((call) => call.tool === 'lookup_catalog')!.profile, /\/draft\//, 'only the draft version tracks lookups');
  assert.doesNotMatch(shopify(calls).find((call) => call.tool === 'search_catalog')!.profile, /draft/);
  for (const piece of [...pieces, ...found]) {
    assert.match(piece.url, /^https:\/\/shop\.com\/products\/1\?variantId=7&_gsid=a&shcgid=cat&shclid=clk_\d+$/);
    assert.ok(piece.earns && piece.promoted && /^\d+$/.test(piece.id));
  }
  assert.ok(!JSON.stringify(pieces).includes('12.5'));
});

test('visitors share one answer, and can ask for links of their own', async () => {
  const calls = pretend();
  const catalog = new Catalog(KEYS, 1);
  const [first] = await catalog.lookup(IDS);
  const [second] = await catalog.lookup(IDS);
  assert.equal(second!.url, first!.url);
  assert.equal(shopify(calls).length, 1);
  const [mine] = (await catalog.lookupAfresh(IDS))!;
  const [yours] = (await catalog.lookupAfresh(IDS))!;
  assert.equal(new Set([first!.url, mine!.url, yours!.url]).size, 3);
  assert.equal((await catalog.lookup(IDS))[0]!.url, first!.url, 'the shared answer stays as it was');
});

test('on a busy day visitors share links instead of making the line longer', async () => {
  pretend();
  const catalog = new Catalog(KEYS, 15);
  await catalog.lookup(IDS);
  const searches = Array.from({ length: 12 }, (_, i) => catalog.search(`thing ${i}`));
  await new Promise((done) => setTimeout(done, 5));
  assert.equal(await catalog.lookupAfresh(IDS), null);
  await Promise.all(searches);
  assert.ok(await catalog.lookupAfresh(IDS));
});

test('a refused key costs the commission, not the museum', async () => {
  listen();
  const calls = pretend((call) => (call.url.includes('/auth/') ? { status: 401 } : undefined));
  const catalog = new Catalog(KEYS, 1);
  const pieces = await catalog.lookup(IDS);
  assert.equal(pieces.length, 26);
  assert.ok(pieces.every((piece) => !piece.earns));
  assert.match(warnings.join(), /refused the key/);
  await catalog.search('trilobite');
  assert.equal(calls.filter((call) => call.url.includes('/auth/')).length, 1, 'it leaves the key alone for a minute');
});

test('if Shopify changes its draft version, the museum still fills', async () => {
  listen();
  pretend((call) => (call.profile?.includes('/draft/') ? { body: { error: { message: 'Unknown version' } } } : undefined));
  const pieces = await new Catalog(KEYS, 1).lookup(IDS);
  assert.equal(pieces.length, 26);
  assert.ok(pieces.every((piece) => !piece.earns));
  assert.equal(warnings.length, 1);
});

test('an expired pass is replaced, and "not enrolled" is reported', async () => {
  listen();
  let expired = true;
  const calls = pretend((call) => (call.tool && expired ? ((expired = false), { status: 401 }) : undefined));
  assert.ok((await new Catalog(KEYS, 1).search('trilobite'))[0]!.earns);
  assert.deepEqual(calls.map((call) => call.url.includes('/auth/')), [true, false, true, false]);
  assert.equal(warnings.length, 0);

  pretend((call) => (call.tool ? { body: { result: { structuredContent: { products: [product('gid://shopify/ProductVariant/7', 0)], messages: [{ code: 'unauthorized', content: 'Not enrolled' }] } } } } : undefined));
  const [piece] = await new Catalog(KEYS, 1).search('trilobite');
  assert.equal(piece!.earns, false);
  assert.match(warnings.join(), /Not enrolled/);
});
