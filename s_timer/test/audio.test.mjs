import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { loadLogic } from './load-logic.mjs';

const Logic = loadLogic(fileURLToPath(new URL('../index.html', import.meta.url)));

test('every sound file exists and is a RIFF container', () => {
  const files = Object.values(Logic.SOUND_FILES);
  assert.equal(files.length, 9);
  for (const f of files) {
    const path = fileURLToPath(new URL('../' + f, import.meta.url));
    assert.ok(existsSync(path), f);
    assert.equal(readFileSync(path).subarray(0, 4).toString('latin1'), 'RIFF', f);
  }
});
test('SOUND_KEYS is none plus the nine sounds', () => {
  assert.equal(Logic.SOUND_KEYS.length, 10);
  assert.equal(Logic.SOUND_KEYS[0], 'none');
});
