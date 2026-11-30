'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const locale = require('../antigravity-zh-tw/src/locale');

test('Traditional Chinese is the valid default locale; extra dictionaries are not exposed as locales', () => {
  assert.equal(locale.DEFAULT_LOCALE, 'zh-TW');
  assert.ok(locale.listLocales().includes('zh-TW'));
  assert.ok(!locale.listLocales().includes('zh-TW.extra'));
  assert.equal(locale.loadLocale().language, 'zh-TW');
});

test('merging invalid translations never overwrites the working dictionary', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-tool-merge-'));
  try {
    const src = path.join(dir, 'src');
    const locDir = path.join(src, 'locales');
    fs.mkdirSync(locDir, { recursive: true });
    fs.copyFileSync('antigravity-zh-tw/src/locale.js', path.join(src, 'locale.js'));
    fs.copyFileSync('antigravity-zh-tw/merge-extra.js', path.join(dir, 'merge-extra.js'));
    const dictionaryFile = path.join(locDir, 'zh-TW.json');
    const base = { language: 'zh-TW', text: { hello: '你好' }, patterns: [], valueMaps: {} };
    fs.writeFileSync(dictionaryFile, JSON.stringify(base), 'utf8');
    const extraFile = path.join(locDir, 'zh-TW.extra.json');
    const broken = { text: {}, actions: {}, levels: {}, permTargets: {}, presetExtra: {},
      patterns: [{ id: 'broken', pattern: '(', template: 'bad' }] };
    fs.writeFileSync(extraFile, JSON.stringify(broken), 'utf8');
    assert.throws(() => execFileSync(process.execPath, [path.join(dir, 'merge-extra.js')],
      { encoding: 'utf8', stdio: 'pipe' }));
    assert.deepEqual(JSON.parse(fs.readFileSync(dictionaryFile, 'utf8')), base,
      'bad regex must not overwrite the previously valid dictionary');

    fs.writeFileSync(extraFile, JSON.stringify({ ...broken, patterns: [], text: { thanks: '謝謝' } }), 'utf8');
    execFileSync(process.execPath, [path.join(dir, 'merge-extra.js')],
      { encoding: 'utf8', stdio: 'pipe' });
    const merged = JSON.parse(fs.readFileSync(dictionaryFile, 'utf8'));
    assert.equal(merged.text.thanks, '謝謝');
    assert.equal(merged.text.hello, '你好');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

// 在最小 DOM 替身中執行 engine.jsfrag，驗證翻譯引擎行為。
function loadEngine() {
  const vm = require('node:vm');
  const code = locale.buildPreloadFragment(locale.loadLocale('zh-TW'));
  const makeEl = (tagName, attrs = {}, parent = null) => ({
    tagName, parentElement: parent,
    getAttribute: (k) => attrs[k] ?? null,
    hasAttribute: (k) => k in attrs,
    closest(sel) {
      const classes = (attrs.class || '').split(/\s+/);
      const wanted = sel.split(',').map((s) => s.trim());
      for (let e = this; e; e = e.parentElement) {
        if (wanted.some((w) => w === e.tagName.toLowerCase() || (w.startsWith('.') && (e._classes || []).includes(w.slice(1))))) return e;
      }
      return null;
    },
  });
  const documentStub = { readyState: 'complete', documentElement: { setAttribute() {} }, addEventListener() {}, getElementById: () => null };
  const windowStub = {};
  const context = {
    window: windowStub, document: documentStub, Node: { ELEMENT_NODE: 1, TEXT_NODE: 3 },
    NodeFilter: { SHOW_TEXT: 4, SHOW_ELEMENT: 1 }, MutationObserver: class { observe() {} disconnect() {} },
    setTimeout() {}, console,
  };
  documentStub.createTreeWalker = () => ({ nextNode: () => null });
  vm.runInNewContext(code, context, { timeout: 2000 });
  return { window: windowStub, makeEl };
}

test('translateString does not expand $-sequences from captured text', () => {
  const { window } = loadEngine();
  for (const tail of ['$&', '$`', "$'", '$$', 'a $& b $` c $\' d $$ e']) {
    assert.equal(window.__agTranslateString(`Command: echo ${tail} done`), `指令：echo ${tail} done`);
  }
});

test('regex patterns never rewrite chat/markdown text, but UI labels still translate', () => {
  const { window, makeEl } = loadEngine();
  const text = (parent, value) => {
    const node = { nodeType: 3, nodeValue: value, parentElement: parent };
    window.__agTranslateNode(node);
    return node.nodeValue;
  };
  const message = 'Connected to the database successfully';
  const container = makeEl('DIV');
  container._classes = ['markdown'];
  assert.equal(text(makeEl('P'), message), message);
  assert.equal(text(makeEl('LI'), message), message);
  assert.equal(text(makeEl('SPAN', {}, container), message), message);
  assert.notEqual(text(makeEl('BUTTON'), 'Connected to devbox'), 'Connected to devbox');
  assert.notEqual(text(makeEl('SPAN'), 'Connected to devbox'), 'Connected to devbox');
});
