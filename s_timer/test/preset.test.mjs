import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { loadLogic } from './load-logic.mjs';

const Logic = loadLogic(fileURLToPath(new URL('../index.html', import.meta.url)));
const D = Logic.DEFAULT_PRESETS;

test('defaults match the spec', () => {
  assert.equal(D.length, 3);
  assert.deepEqual(D[0], { name: '', minutes: 10, divisions: 2, warn: 30, start: 'sound3-2', warnSound: 'sound1-1', split: 'sound3-1', end: 'sound2-1', volume: 100 });
  assert.deepEqual([D[1].minutes, D[1].divisions, D[1].warn], [10, 1, 30]);
  assert.deepEqual([D[2].minutes, D[2].divisions, D[2].warn], [6, 3, 15]);
});

test('normalizePreset repairs field by field', () => {
  const p = Logic.normalizePreset({ name: '  ' + 'x'.repeat(30), minutes: 999, divisions: 0, warn: '30', start: 'bogus', warnSound: 'none', split: 'sound2-3', end: 5, volume: 250 }, D[0]);
  assert.equal(p.name.length, 20);
  assert.equal(p.minutes, 180); assert.equal(p.divisions, 1);
  assert.equal(p.warn, 30);            // string rejected -> fallback 30
  assert.equal(p.start, 'sound3-2');   // unknown key -> fallback
  assert.equal(p.warnSound, 'none'); assert.equal(p.split, 'sound2-3');
  assert.equal(p.end, 'sound2-1'); assert.equal(p.volume, 200);
});

test('warn that does not fit a segment becomes 0', () => {
  assert.equal(Logic.normalizePreset({ ...D[0], minutes: 1, divisions: 12, warn: 5 }, D[0]).warn, 0);   // segment 5 s
  assert.equal(Logic.normalizePreset({ ...D[0], minutes: 1, divisions: 2, warn: 29 }, D[0]).warn, 29);
  assert.equal(Logic.normalizePreset({ ...D[0], minutes: 1, divisions: 2, warn: 30 }, D[0]).warn, 0);
});

test('segmentSeconds is rounded down to whole seconds', () => {
  assert.equal(Logic.segmentSeconds({ minutes: 1, divisions: 11 }), 5);
  assert.equal(Logic.segmentSeconds({ minutes: 10, divisions: 2 }), 300);
  const p = { ...D[0], minutes: 1, divisions: 11 };
  assert.equal(Logic.validatePreset({ ...p, warn: 5 }), 'err_warn_segment');
  assert.equal(Logic.normalizePreset({ ...p, warn: 5 }, D[0]).warn, 0);
  assert.equal(Logic.validatePreset({ ...p, warn: 4 }), null);
  assert.equal(Logic.normalizePreset({ ...p, warn: 4 }, D[0]).warn, 4);
});

test('normalizeData always yields three presets', () => {
  for (const raw of [null, {}, { presets: 'x' }, { presets: [] }, { presets: [null, 7] }])
    assert.equal(Logic.normalizeData(raw).presets.length, 3);
  assert.deepEqual(Logic.normalizeData({ presets: [] }).presets, D);
  assert.equal(Logic.normalizeData({ presets: [D[2], D[2], D[2], D[2]] }).presets.length, 3);
  assert.equal(Logic.normalizeData({ presets: [{ ...D[0], minutes: 7 }] }).presets[1].minutes, 10);
  assert.equal(Logic.normalizeData(null).version, 1);
});

test('repairedCount', () => {
  assert.equal(Logic.repairedCount(null), 0);
  assert.equal(Logic.repairedCount(undefined), 0);
  assert.equal(Logic.repairedCount({ presets: D }), 0);
  assert.equal(Logic.repairedCount({ presets: [{ ...D[0], volume: 999 }, D[1], 'junk'] }), 2);
});

test('validatePreset', () => {
  const v = (patch) => Logic.validatePreset({ ...D[0], ...patch });
  assert.equal(v({}), null);
  assert.equal(v({ minutes: 0 }), 'err_minutes'); assert.equal(v({ minutes: 1.5 }), 'err_minutes'); assert.equal(v({ minutes: NaN }), 'err_minutes');
  assert.equal(v({ divisions: 13 }), 'err_divisions');
  assert.equal(v({ warn: 601 }), 'err_warn_range');
  assert.equal(v({ minutes: 1, divisions: 2, warn: 30 }), 'err_warn_segment');
  assert.equal(v({ name: 'x'.repeat(21) }), 'err_name');
});

test('names, summaries and sound labels', () => {
  assert.equal(Logic.presetName(D[0], 'ja'), '10分 2分割'); assert.equal(Logic.presetName(D[1], 'ja'), '10分');
  assert.equal(Logic.presetName(D[0], 'en'), '10 min ÷2'); assert.equal(Logic.presetName(D[1], 'en'), '10 min');
  assert.equal(Logic.presetName({ ...D[0], name: '課題' }, 'ja'), '課題');
  assert.equal(Logic.presetSummary(D[0], 'ja'), '10分 ・ 2分割 ・ 予告30秒');
  assert.equal(Logic.presetSummary({ ...D[1], warn: 0 }, 'ja'), '10分 ・ 分割なし ・ 予告なし');
  assert.equal(Logic.presetSummary(D[0], 'en'), '10 min · ÷2 · warn 30 s');
  assert.equal(Logic.presetSummary({ ...D[1], warn: 0 }, 'en'), '10 min · no split · no warning');
  assert.equal(Logic.soundLabel('none', 'ja'), 'なし'); assert.equal(Logic.soundLabel('sound1-2', 'ja'), '予鈴 2');
  assert.equal(Logic.soundLabel('sound2-3', 'ja'), '終了 3'); assert.equal(Logic.soundLabel('none', 'en'), 'None');
  assert.equal(Logic.soundLabel('sound3-1', 'en'), 'Tick 1');
  assert.equal(Logic.soundLabel('sound1-1', 'en'), 'Warning 1'); assert.equal(Logic.soundLabel('sound2-1', 'en'), 'End 1');
});

test('parseImportAll: data is normalized and repairs are counted', () => {
  const r = Logic.parseImportAll(JSON.stringify({ version: 1, data: { version: 1, presets: [{ ...D[0], volume: 999 }] } }), 1, 1);
  assert.equal(r.data.presets.length, 3); assert.equal(r.data.presets[0].volume, 200); assert.equal(r.skipped, 1);
  assert.equal(Logic.parseImportAll('not json', 1, 1).ok, false);
  assert.equal(Logic.parseImportAll(JSON.stringify({ version: 1, data: { version: 99, presets: [] } }), 1, 1).ok, false);
  assert.equal(Logic.parseImportAll(JSON.stringify({ version: 1, settings: {} }), 1, 1).data, undefined);
});
