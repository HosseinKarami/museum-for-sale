import assert from 'node:assert/strict';
import { test } from 'node:test';
import { toPiece, type Piece } from '../server/catalog.ts';
import { DEBUTS, type Debut } from '../server/debuts.ts';
import { fromYear, matching } from '../server/years.ts';
import { FIRST_YEAR, LAST_YEAR } from '../src/span.ts';

const raw = {
  title: 'Trilobite <b>fossil</b>',
  variants: [{ id: 'gid://shopify/ProductVariant/42?shop=1', url: 'https://www.shop.com/p?a=1&_gsid=x', seller: { name: 'Shop' }, price: { amount: 2000, currency: 'USD' }, availability: { available: true }, media: [{ type: 'image', url: 'https://cdn.shopify.com/a.jpg' }] }],
};
const change = (fields: object) => [{ ...raw, variants: [{ ...raw.variants[0], ...fields }] }].flatMap(toPiece);

test('a product becomes a piece, and its link is not touched', () => {
  assert.deepEqual(toPiece(raw), [{ id: '42', title: 'Trilobite fossil', store: 'Shop', price: 2000, url: 'https://www.shop.com/p?a=1&_gsid=x', image: 'https://cdn.shopify.com/a.jpg', earns: false, promoted: false }]);
});

test('sold out, foreign prices, bad links and missing photos are left out', () => {
  assert.deepEqual(change({ availability: { available: false } }), []);
  assert.deepEqual(change({ price: { amount: 124000, currency: 'ZAR' } }), []);
  assert.deepEqual(change({ url: 'javascript:alert(1)' }), []);
  assert.deepEqual(change({ media: [] }), []);
});

test('a shop without a name goes by its address', () => {
  assert.equal(change({ seller: {} })[0]!.store, 'shop.com');
});

const named = (title: string, price = 2000): Piece => ({ id: title, title, store: 's', price, url: 'https://s', image: 'https://i', earns: false, promoted: false });
const kept = (year: number, ...titles: string[]) => fromYear(titles.map((t) => named(t)), year).map((p) => p.title);

test('only things named after that exact year count', () => {
  assert.deepEqual(kept(1977, 'Vogue 1977 January', 'Part 19775', '1977-1980 parts', 'Hot Wheels 1978', '(1977) postcard'), ['Vogue 1977 January', '(1977) postcard']);
});

test('new things with an old year on them stay out', () => {
  assert.deepEqual(kept(1977, 'Vintage 1977 T-Shirt', '1977 birthday mug', '1977 poster reprint', 'Playboy March 1977', 'Vogue May 1977'), ['Vogue May 1977']);
  assert.deepEqual(fromYear([named('1977 postcard', 100)], 1977), []);
});

test('a decade or a guess is not that year', () => {
  assert.deepEqual(kept(1970, "Main Street Durham New Hampshire 1970's Postcard", 'Vanity Fair Sept 1970'), ['Vanity Fair Sept 1970']);
  assert.deepEqual(kept(1982, 'c1982 Vintage Postcard', 'circa 1982 magazine', '1956-1982 magazines'), []);
});

test('the worst of an old year stays off the wall, and so do "no image" pictures', () => {
  assert.deepEqual(kept(1939, "1939 JANUARY 17 LOOK MAGAZINE - COLOR PICTURES OF HITLER'S", 'Life Magazine April 17, 1939'), ['Life Magazine April 17, 1939']);
  assert.deepEqual(kept(1967, 'LIFE Magazine July 28, 1967 ("Newark: The Predictable Insurrection")', 'Patriot Magazine 1967'), ['Patriot Magazine 1967']);
  assert.deepEqual(fromYear([{ ...named('Look Magazine March 13, 1962'), image: 'https://cdn.shopify.com/a/70e3.gif?v=1' }], 1962), []);
});

const first = (debut: Debut, ...titles: string[]) => matching(titles.map((t) => named(t)), debut)?.title;

test('a debut is the thing itself, not merchandise with its name on it', () => {
  assert.equal(first(['album', 'Rumours', '', 'rumours'], 'Rumours T-Shirt', 'Fleetwood Mac Rumours Poster', 'Rumours book', 'Fleetwood Mac - Rumours (Vinyl LP)'), 'Fleetwood Mac - Rumours (Vinyl LP)');
  assert.equal(first(['book', 'Hat', '', 'cat hat'], 'The Cat in the Hat Plush Hat', 'The Cat in the Hat by Dr. Seuss - Hardcover'), 'The Cat in the Hat by Dr. Seuss - Hardcover');
  assert.equal(first(['toy', 'Hoop', '', 'hula hoop -rope'], 'Hula Hoop Razzle Dazzle Jump Rope', 'Wham-O 3 in 1 Hula Hoop'), 'Wham-O 3 in 1 Hula Hoop');
  assert.equal(first(['game', 'SNES', '', 'super nintendo/snes -classic'], 'Super Nintendo Classic Edition', 'SNES Console'), 'SNES Console');
});

test('every year has something of its own, and two things from 1950 on', () => {
  for (let year = FIRST_YEAR; year <= LAST_YEAR; year++) assert.equal(DEBUTS[year]?.length, year < 1950 ? 1 : 2, String(year));
  assert.equal(Object.keys(DEBUTS).length, LAST_YEAR - FIRST_YEAR + 1);
  const names = Object.values(DEBUTS).flat().map((debut) => debut[1]);
  assert.equal(new Set(names).size, names.length, 'the same thing is in two years');
});
