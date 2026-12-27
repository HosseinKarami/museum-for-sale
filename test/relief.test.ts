import assert from 'node:assert/strict';
import { test } from 'node:test';
import { tidy } from '../src/relief.ts';

test('a wobbly traced box gets straight sides and keeps its size', () => {
  const loop: [number, number][] = [];
  const wobble = (i: number) => Math.sin(i * 2.7) * 0.004;
  for (let i = 0; i < 50; i++) loop.push([i / 50, wobble(i)]);
  for (let i = 0; i < 50; i++) loop.push([1 + wobble(i), i / 50]);
  for (let i = 0; i < 50; i++) loop.push([1 - i / 50, 1 + wobble(i)]);
  for (let i = 0; i < 50; i++) loop.push([wobble(i), 1 - i / 50]);
  const clean = tidy(loop, 1);
  assert.ok(clean.length <= 30, `${clean.length} points left`);
  const xs = clean.map((p) => p[0]);
  assert.ok(Math.abs(Math.max(...xs) - Math.min(...xs) - 1) < 0.02);
  assert.ok(clean.flat().every(Number.isFinite));
});
