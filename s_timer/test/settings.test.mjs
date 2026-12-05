import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { loadLogic } from './load-logic.mjs';

const Logic = loadLogic(fileURLToPath(new URL('../index.html', import.meta.url)));

test('schema has exactly the spec keys', () => {
  assert.deepEqual(Object.keys(Logic.SCHEMA).sort(), ['keepAwake', 'lang', 'preset', 'theme', 'zoom']);
});
test('defaults', () => {
  const s = Logic.resolveSettings(Logic.SCHEMA, null, {});
  assert.equal(s.preset, 1); assert.equal(s.keepAwake, 5); assert.equal(s.zoom, 100);
});
test('preset and keepAwake clamp; junk falls back', () => {
  const r = (q) => Logic.resolveSettings(Logic.SCHEMA, null, q);
  assert.equal(r({ preset: '9' }).preset, 3);
  assert.equal(r({ preset: '0' }).preset, 1);
  assert.equal(r({ preset: 'abc' }).preset, 1);
  assert.equal(r({ keepAwake: '999' }).keepAwake, 60);
  assert.equal(r({ keepAwake: '-1' }).keepAwake, 0);
});
test('URL query beats stored settings', () => {
  assert.equal(Logic.resolveSettings(Logic.SCHEMA, { preset: 2 }, { preset: '3' }).preset, 3);
});
test('i18n ja and en have the same keys', () => {
  assert.deepEqual(Object.keys(Logic.I18N.ja).sort(), Object.keys(Logic.I18N.en).sort());
});
