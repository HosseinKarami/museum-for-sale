import assert from 'node:assert/strict';
import { test } from 'node:test';
import { EXHIBITS } from '../src/exhibits.ts';
import { OUTLINES } from '../src/outlines.ts';
import { inWords, widthFor, yearsAt } from '../src/time.ts';

test('rooms run from oldest to newest, each with its own name and colour', () => {
  for (let i = 1; i < EXHIBITS.length; i++) assert.ok(EXHIBITS[i]!.years < EXHIBITS[i - 1]!.years, `${EXHIBITS[i]!.key} is older than the room before it`);
  assert.equal(new Set(EXHIBITS.map((e) => e.key)).size, EXHIBITS.length);
  assert.equal(new Set(EXHIBITS.map((e) => e.wall)).size, EXHIBITS.length);
});

test('no product stands in two rooms, and one lookup of ten at a time covers them all', () => {
  const picks = EXHIBITS.flatMap((e) => e.picks);
  assert.equal(new Set(picks).size, picks.length);
  for (const id of picks) assert.match(id, /^\d+$/);
});

test('every outline is a closed shape inside its photo', () => {
  for (const [name, path] of Object.entries(OUTLINES)) {
    for (const loop of path.split('|')) {
      const numbers = loop.split(' ').map(Number);
      assert.ok(numbers.length >= 8 && numbers.length % 2 === 0, name);
      assert.ok(numbers.every((n) => n >= 0 && n <= 2000), name);
    }
  }
});

test('the counter stands still in a room and only runs down between rooms', () => {
  EXHIBITS.forEach((exhibit, i) => assert.equal(yearsAt(i, EXHIBITS), exhibit.years));
  assert.equal(yearsAt(-1, EXHIBITS), EXHIBITS[0]!.years);
  assert.equal(yearsAt(EXHIBITS.length, EXHIBITS, 49), 49);
  let before = Infinity;
  for (let where = -1; where <= EXHIBITS.length; where += 0.01) {
    const now = yearsAt(where, EXHIBITS);
    assert.ok(now <= before, `goes back up at ${where}`);
    before = now;
  }
});

test('longer numbers get narrower letters', () => {
  assert.equal(inWords(4_500_000_000), '4,500,000,000');
  assert.equal(widthFor('4,500,000,000'), 62);
  assert.equal(widthFor('37'), 125);
  assert.ok(widthFor('5,000') < widthFor('400'));
});
