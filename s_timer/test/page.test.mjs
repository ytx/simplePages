import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { loadLogic } from './load-logic.mjs';

const html = fileURLToPath(new URL('../index.html', import.meta.url));
const src = readFileSync(html, 'utf8');
const Logic = loadLogic(html);
const ui = src.match(/<script id="app-ui">([\s\S]*?)<\/script>/);

test('no external resources and no innerHTML', () => {
  for (const m of src.matchAll(/<link\s[^>]*>/g)) {
    assert.match(m[0], /rel="(manifest|apple-touch-icon)"/, m[0]);
    assert.match(m[0], /href="(manifest\.webmanifest|icons\/[\w.-]+\.png)"/, m[0]);
  }
  assert.doesNotMatch(src, /<script\s[^>]*src=/);
  // 許す URL は GitHub のリポジトリと、共有用に文字として持つこのページ自身の公開 URL だけ(どちらも読み込みには使わない)。
  assert.doesNotMatch(src, /https?:\/\/(?!github\.com\/ytx\/simplePages|ytx\.github\.io\/simplePages\/s_timer\/')/);
  assert.doesNotMatch(src, /innerHTML/);
});

test('no emoji and no bold', () => {
  assert.doesNotMatch(src, /[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}]/u);
  // 太字は経過時間(同梱書体の 700)の 1 か所だけ。@font-face の宣言は数えない。
  const css = src.replace(/@font-face\s*\{[^}]*\}/g, '');
  const bold = css.match(/[^{}]*\{[^{}]*font-weight:\s*(bold|[5-9]00)[^{}]*\}/g) || [];
  assert.equal(bold.length, 1);
  assert.match(bold[0], /^\s*#elapsed \{/);
  assert.doesNotMatch(src, /<(b|strong)[\s>]/);
});

test('font faces reference files that exist', () => {
  assert.equal((src.match(/@font-face/g) || []).length, 124);
  const urls = [...new Set([...src.matchAll(/url\((fonts\/zen-maru-gothic\/zmg-[47]00-\d{3}\.woff2)\)/g)].map((m) => m[1]))];
  assert.equal(urls.length, 124);
  for (const u of urls) assert.ok(existsSync(fileURLToPath(new URL('../' + u, import.meta.url))), u);
  assert.ok(existsSync(fileURLToPath(new URL('../fonts/zen-maru-gothic/OFL.txt', import.meta.url))));
  assert.match(src, /--font: 'Zen Maru Gothic'/);
  assert.match(src, /credit_font/);
});

test('script ids and top-level names', () => {
  assert.match(src, /<script id="app-logic">/);
  assert.match(src, /<script id="app-ui">/);
  assert.match(src, /^const Logic = /m);
  assert.match(src, /^const App = /m);
  assert.equal((src.match(/^(?:const|let|var|function|class) \w+/gm) || []).filter((l) => !/ (Logic|App)$/.test(l)).length, 0, 'only Logic and App at top level');
});

test('shell ids and settings sections in order', () => {
  for (const id of ['toolbar', 'page-title', 'status-bar', 'tabbar', 'tab-timer', 'tab-settings', 'sheet', 'sheet-title', 'sheet-body', 'sheet-ok', 'dialog'])
    assert.match(src, new RegExp(`id="${id}"`), id);
  const order = ['display', 'timer', 'data', 'about'].map((s) => src.indexOf(`data-section="${s}"`));
  assert.ok(order.every((i) => i >= 0));
  assert.deepEqual([...order].sort((a, b) => a - b), order);
  assert.doesNotMatch(src, /data-section="(general|calc)"/);
  assert.doesNotMatch(src, /<dialog id="settings"/);
});

test('tab bar has exactly two tabs', () => {
  assert.deepEqual([...src.matchAll(/data-tab="(\w+)"/g)].map((m) => m[1]), ['timer', 'settings']);
  assert.match(src, /<button class="tab"[^>]*data-tab="timer"[^>]*><svg[^>]*><use href="#icon-timer"/);
  assert.match(src, /<symbol id="icon-timer"/);
});

test('share button sits after the tabs and opens a dialog with a static QR code', () => {
  const nav = src.match(/<nav id="tabbar">([\s\S]*?)<\/nav>/)[1];
  assert.ok(nav.indexOf('id="btn-share"') > nav.indexOf('data-tab="settings"'));
  const btn = nav.match(/<button id="btn-share"[^>]*>/)[0];
  assert.doesNotMatch(btn, /data-tab|role="tab"/);
  const dlg = src.match(/<dialog id="share"[\s\S]*?<\/dialog>/)[0];
  assert.match(dlg, /<svg id="share-qr" viewBox="0 0 37 37"[^>]*shape-rendering="crispEdges"/);
  assert.match(dlg, /<rect width="37" height="37" fill="#fff"\/><path fill="#000" d="M[\dMhvz -]+"\/>/);
  assert.match(dlg, /id="share-url"/);
  assert.match(ui[1], /const SHARE_URL = 'https:\/\/ytx\.github\.io\/simplePages\/s_timer\/';/);
});

test('toolbar has theme, zoom, lang, help and settings only', () => {
  const bar = src.match(/<header id="toolbar">([\s\S]*?)<\/header>/)[1];
  assert.deepEqual([...bar.matchAll(/id="(btn-[\w-]+)"/g)].map((m) => m[1]), ['btn-theme', 'btn-zoom-out', 'btn-zoom-in', 'btn-lang', 'btn-help', 'btn-settings']);
  assert.doesNotMatch(src, /btn-fullscreen|requestFullscreen/);
});

test('every data-i18n key and every tr() / t() key exists in ja and en', () => {
  const keys = new Set();
  for (const m of src.matchAll(/data-i18n(?:-label|-placeholder)?="([^"]+)"/g)) keys.add(m[1]);
  for (const m of src.matchAll(/\bt\(\s*[^,]+,\s*'([^']+)'/g)) keys.add(m[1]);
  for (const m of src.matchAll(/\btr\(\s*'([^']+)'/g)) keys.add(m[1]);
  for (const m of src.matchAll(/ABOUT = \{[\s\S]*?credits: \[([^\]]*)\]/g)) for (const k of m[1].matchAll(/'(\w+)'/g)) keys.add(k[1]);
  for (const k of keys) {
    assert.equal(typeof Logic.I18N.ja[k], 'string', `ja ${k}`);
    assert.equal(typeof Logic.I18N.en[k], 'string', `en ${k}`);
  }
  assert.deepEqual(Object.keys(Logic.I18N.ja).sort(), Object.keys(Logic.I18N.en).sort());
});

test('app-ui has no duplicate top-level function declarations', () => {
  assert.ok(ui);
  const names = [...ui[1].matchAll(/^  (?:async )?function (\w+)\(/gm)].map((x) => x[1]);
  assert.ok(names.length > 10);
  const dup = names.filter((n, i) => names.indexOf(n) !== i);
  assert.deepEqual(dup, []);
});

test('storage keys and display-only keys', () => {
  assert.match(ui[1], /STORAGE_KEY = `simplePages\.\$\{PAGE\}`/);
  assert.match(ui[1], /PAGE = 's_timer'/);
  assert.match(ui[1], /DATA_KEY = `simplePages\.\$\{PAGE\}\.data`/);
  assert.match(src, /<title>等分タイマー<\/title>/);
  assert.match(ui[1], /ABOUT = \{\s*page: 's_timer'/);
  const m = ui[1].match(/DISPLAY_ONLY_KEYS = new Set\(\[([^\]]*)\]\)/);
  assert.deepEqual([...m[1].matchAll(/'(\w+)'/g)].map((x) => x[1]).sort(), ['keepAwake', 'lang', 'preset', 'theme', 'zoom']);
});

test('settings fields cannot be widened by input intrinsic width (iOS)', () => {
  assert.match(src, /\.field \{[^}]*grid-template-columns: minmax\(0, 1fr\) minmax\(0, 1fr\)/);
  assert.match(src, /\.field > input, \.field > select \{ width: 100%; min-width: 0;/);
  assert.match(src, /input, select, textarea \{ font-size: max\(16px, var\(--fs-base\)\); \}/);
});

test('data tab has a copy-text button before import-from-text', () => {
  assert.match(src, /id="data-copy-text"[^>]*>[\s\S]{0,200}id="data-import-text"/);
  assert.match(src, /navigator\.clipboard/);
  assert.match(src, /execCommand\('copy'\)/);
});

test('PWA manifest and icons', () => {
  const dir = new URL('../', import.meta.url);
  const manifest = JSON.parse(readFileSync(fileURLToPath(new URL('manifest.webmanifest', dir)), 'utf8'));
  assert.equal(manifest.name, '等分タイマー');
  assert.equal(manifest.short_name, 's_timer');
  assert.equal(manifest.display, 'standalone');
  assert.equal(manifest.start_url, './');
  assert.equal(manifest.scope, './');
  assert.equal(manifest.theme_color, '#0f766e');
  assert.ok(manifest.icons.length >= 2);
  for (const icon of manifest.icons) {
    assert.match(icon.src, /^icons\//);
    assert.ok(existsSync(fileURLToPath(new URL(icon.src, dir))), icon.src);
  }
  assert.ok(existsSync(fileURLToPath(new URL('icons/apple-touch-icon.png', dir))));
  assert.match(src, /<link rel="manifest" href="manifest\.webmanifest">/);
  assert.match(src, /<link rel="apple-touch-icon" href="icons\/apple-touch-icon\.png">/);
  assert.match(src, /<meta name="theme-color" content="#0f766e">/);
  assert.match(src, /--accent: #0f766e;/);
  assert.match(src, /apple-mobile-web-app-capable/);
});

test('spike directory is gone', () => {
  assert.ok(!existsSync(fileURLToPath(new URL('../../spike_etimer', import.meta.url))));
});

test('app-ui script parses', () => {
  assert.doesNotThrow(() => new Function(ui[1]));
});

test('app-logic script parses', () => {
  const logic = src.match(/<script id="app-logic">([\s\S]*?)<\/script>/);
  assert.doesNotThrow(() => new Function(logic[1]));
});

test('timer tab elements exist', () => {
  for (const id of ['preset-tabs', 'elapsed', 'total', 'progress', 'btn-edit', 'btn-start'])
    assert.match(src, new RegExp(`id="${id}"`), id);
});

test('wake lock is requested and guarded', () => {
  assert.match(src, /navigator\.wakeLock\.request\('screen'\)/);
  assert.match(src, /'wakeLock' in navigator/);
});

test('error state has a red dot and message colour', () => {
  assert.match(src, /#status-dot\[data-state="error"\] \{ background: var\(--error\); \}/);
  assert.match(src, /#status-message\[data-state="error"\] \{ color: var\(--error\); \}/);
});

test('sound files are fetched only through SOUND_FILES', () => {
  const calls = [...src.matchAll(/fetch\(([^)]*)\)/g)].map((m) => m[1].trim());
  assert.ok(calls.length >= 1);
  for (const c of calls) assert.match(c, /^Logic\.SOUND_FILES\[/, c);
  assert.doesNotMatch(src, /new Audio\(|<audio/);
});
test('audio graph has gain and compressor', () => {
  assert.match(src, /createGain\(\)/); assert.match(src, /createDynamicsCompressor\(\)/);
  assert.match(src, /decodeAudioData/);
});
test('edit sheet is blocked while a start is pending, and the audio session is set on context creation', () => {
  assert.match(src, /function openEditSheet\(\) \{\s*if \(isRunning\(\) \|\| starting\) return;/);
  assert.match(src, /\$\('#btn-edit'\)\.disabled = isRunning\(\) \|\| starting;/);
  assert.match(src, /setAudioSession\(\);\s*try \{\s*audioCtx = new Ctor\(\)/);
});

test('help button and dialog, first-open flag', () => {
  assert.match(src, /id="btn-help"/); assert.match(src, /<dialog id="help"/);
  assert.match(ui[1], /HELP_SEEN_KEY = `simplePages\.\$\{PAGE\}\.helpSeen`/);
  for (let i = 1; i <= 4; i++) assert.match(src, new RegExp(`data-i18n="help_${i}"`));
});
test('keepAwake setting lives in the timer section', () => {
  const sec = src.slice(src.indexOf('data-section="timer"'), src.indexOf('data-section="data"'));
  assert.match(sec, /data-setting="keepAwake"/);
});
test('display section binds theme, lang and zoom', () => {
  const sec = src.slice(src.indexOf('data-section="display"'), src.indexOf('data-section="timer"'));
  for (const k of ['theme', 'lang', 'zoom']) assert.match(sec, new RegExp(`data-setting="${k}"`));
});
test('about credits name the sounds', () => {
  assert.match(src, /Mixkit/);
});
test('the repaired notice replaces import_skipped, and status_saved is gone', () => {
  assert.doesNotMatch(src, /import_skipped|status_saved/);
  assert.equal(Logic.I18N.ja.status_repaired, '{n} 件のプリセットを修正しました');
  assert.equal(Logic.I18N.en.status_repaired, 'Repaired {n} presets');
});
test('unreferenced midsleep leftovers are gone, dark accent is teal', () => {
  for (const id of ['icon-add', 'icon-copy', 'icon-chevron-left', 'icon-chevron-right']) assert.doesNotMatch(src, new RegExp(id));
  assert.doesNotMatch(src, /seg-row|seg-group|8c9bf5/);
  assert.equal((src.match(/--accent: #5eead4;/g) || []).length, 2);
  for (const m of src.matchAll(/<symbol id="(icon-[\w-]+)"/g)) assert.ok(src.includes(`#${m[1]}`), m[1]);
});
test('timer tab shows only presets, edit, the timer block and start', () => {
  const pane = src.match(/<section class="tab-pane active" id="tab-timer">([\s\S]*?)<\/section>/)[1];
  assert.doesNotMatch(pane, /preset-summary|id="segment"|id="volume"/);
  const row = pane.match(/<div class="preset-row">([\s\S]*?)<\/div>\s*<div class="timer-main">/)[1];
  assert.ok(row.indexOf('id="btn-edit"') > row.indexOf('id="preset-tabs"'));
  assert.match(pane, /<div class="timer-main">\s*<div id="elapsed">[\s\S]*id="total"[\s\S]*id="progress"/);
  assert.doesNotMatch(src, /presetSummary|segmentAt|segment_of|sum_join/);
});
test('elapsed size is capped by width and height, with a smaller size for six characters', () => {
  assert.match(src, /--fs-elapsed: min\(calc\(min\([^;]*dvh\) \* var\(--zoom\)\), [\d.]+vw\);/);
  assert.match(src, /--fs-elapsed-long: min\(calc\(min\([^;]*dvh\) \* var\(--zoom\)\), [\d.]+vw\);/);
  assert.match(src, /#elapsed\.long \{ font-size: var\(--fs-elapsed-long\); \}/);
  assert.match(ui[1], /classList\.toggle\('long', totalMs >= 6000000\)/);
});
