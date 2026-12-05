import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { loadLogic } from './load-logic.mjs';

const Logic = loadLogic(fileURLToPath(new URL('../index.html', import.meta.url)));
const D = Logic.DEFAULT_PRESETS;
const secs = (p) => Logic.buildSchedule(p).map((e) => [e.atMs / 1000, e.kind]);

test('10 min, 2 parts, warn 30', () => {
  assert.deepEqual(secs(D[0]), [[0, 'start'], [270, 'warn'], [300, 'split'], [570, 'warn'], [600, 'end']]);
  assert.deepEqual(Logic.buildSchedule(D[0]).map((e) => e.segment), [1, 1, 1, 2, 2]);
});
test('10 min, 3 parts rounds split points', () => {
  assert.deepEqual(secs({ ...D[0], divisions: 3, warn: 0 }), [[0, 'start'], [200, 'split'], [400, 'split'], [600, 'end']]);
});
test('no split, no warning', () => {
  assert.deepEqual(secs({ ...D[1], warn: 0 }), [[0, 'start'], [600, 'end']]);
});
test('events are strictly ordered for every valid small preset', () => {
  for (let m = 1; m <= 3; m++) for (let n = 1; n <= 12; n++) for (const w of [0, 1, 4, 5, 14]) {
    const p = { ...D[0], minutes: m, divisions: n, warn: w };
    if (Logic.validatePreset(p)) continue;
    const at = Logic.buildSchedule(p).map((e) => e.atMs);
    for (let i = 1; i < at.length; i++) assert.ok(at[i] > at[i - 1], `${m}/${n}/${w}`);
  }
});
test('advance fires what was crossed, once', () => {
  let s = Logic.start(D[0], 1000);
  let r = Logic.advance(s, 1000); assert.deepEqual(r.fired.map((e) => e.kind), ['start']); s = r.state;
  r = Logic.advance(s, 1000 + 269999); assert.deepEqual(r.fired, []); s = r.state;
  r = Logic.advance(s, 1000 + 270000); assert.deepEqual(r.fired.map((e) => e.kind), ['warn']); s = r.state;
  r = Logic.advance(s, 1000 + 270200); assert.deepEqual(r.fired, []);
});
test('advance after a long gap fires several and ends at the scheduled time', () => {
  const s = Logic.advance(Logic.start(D[0], 0), 0).state;
  const r = Logic.advance(s, 900000);
  assert.deepEqual(r.fired.map((e) => e.kind), ['warn', 'split', 'warn', 'end']);
  assert.equal(r.state.phase, 'idle'); assert.equal(r.endedAt, 600000);
  assert.deepEqual(Logic.advance({ phase: 'idle' }, 5), { state: { phase: 'idle' }, fired: [], endedAt: null });
});
test('advance does not mutate its input', () => {
  const s = Logic.start(D[0], 0);
  Logic.advance(s, 900000);
  assert.equal(s.next, 0);
});
test('isLate, keepAwakeUntil', () => {
  assert.equal(Logic.isLate({ atMs: 1000 }, 3000), false); assert.equal(Logic.isLate({ atMs: 1000 }, 3001), true);
  assert.equal(Logic.keepAwakeUntil(600000, 5), 900000); assert.equal(Logic.keepAwakeUntil(600000, 0), null);
});
test('elapsed, segment, format, sound, gain', () => {
  const s = Logic.start(D[0], 1000);
  assert.equal(Logic.elapsedMs(s, 500), 0); assert.equal(Logic.elapsedMs(s, 1000 + 999999), 600000);
  assert.equal(Logic.elapsedMs({ phase: 'idle' }, 9), 0);
  assert.equal(Logic.segmentAt(D[0], 0), 1); assert.equal(Logic.segmentAt(D[0], 299999), 1);
  assert.equal(Logic.segmentAt(D[0], 300000), 2); assert.equal(Logic.segmentAt(D[0], 600000), 2);
  assert.equal(Logic.formatElapsed(0), '0:00'); assert.equal(Logic.formatElapsed(299999), '4:59');
  assert.equal(Logic.formatElapsed(600000), '10:00'); assert.equal(Logic.formatElapsed(10800000), '180:00');
  assert.equal(Logic.soundFor(D[0], 'warn'), 'sound1-1'); assert.equal(Logic.soundFor(D[0], 'start'), 'sound3-2');
  assert.equal(Logic.gainFor(0), 0); assert.equal(Logic.gainFor(150), 1.5); assert.equal(Logic.gainFor(999), 2);
});

test('IDLE is frozen so it cannot be mutated by accident', () => {
  assert.ok(Object.isFrozen(Logic.IDLE));
  assert.deepEqual(Logic.IDLE, { phase: 'idle' });
});

test('statusFor precedence', () => {
  const base = { running: false, wakeFailed: false, storageOk: true, endedAt: null, audioFailed: false, audioSuspended: false };
  const f = (o) => Logic.statusFor({ ...base, ...o });
  const audio = { state: 'error', key: 'status_audio_failed' };
  assert.deepEqual(f({ audioFailed: true, running: true, wakeFailed: true, storageOk: false, endedAt: 1 }), audio);
  assert.deepEqual(f({ audioFailed: true }), audio);
  const paused = { state: 'error', key: 'status_audio_suspended' };
  assert.deepEqual(f({ audioFailed: true, audioSuspended: true, running: true }), audio);
  assert.deepEqual(f({ running: true, audioSuspended: true, wakeFailed: true, storageOk: false }), paused);
  assert.deepEqual(f({ audioSuspended: true }), { state: 'ok', key: 'status_idle' });
  assert.deepEqual(f({ audioSuspended: true, endedAt: 1 }), { state: 'ok', key: 'status_ended' });
  assert.deepEqual(f({ running: true, wakeFailed: true, storageOk: false }), { state: 'warn', key: 'status_no_wakelock' });
  assert.deepEqual(f({ storageOk: false }), { state: 'warn', key: 'status_storage_unavailable' });
  assert.deepEqual(f({ running: true, storageOk: false }), { state: 'warn', key: 'status_storage_unavailable' });
  assert.deepEqual(f({ running: true }), { state: 'ok', key: 'status_running' });
  assert.deepEqual(f({ endedAt: 1 }), { state: 'ok', key: 'status_ended' });
  assert.deepEqual(f({}), { state: 'ok', key: 'status_idle' });
  assert.deepEqual(f({ wakeFailed: true, endedAt: 1 }), { state: 'ok', key: 'status_ended' });
  assert.deepEqual(f({ wakeFailed: true }), { state: 'ok', key: 'status_idle' });
});
