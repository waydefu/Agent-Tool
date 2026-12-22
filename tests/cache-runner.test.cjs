'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createCacheRunner, listSources } = require('../shared/hud-launcher');

function tmpDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'cache-runner-'));
}

test('來源檔沒變時沿用上次結果，不重跑', async () => {
  const dir = tmpDir();
  const db = path.join(dir, 'state.db');
  fs.writeFileSync(db, 'a');
  let runs = 0;
  const runner = createCacheRunner({ run: async () => `{"n":${++runs}}`, sources: () => [db] });
  assert.equal(await runner.get(), '{"n":1}');
  assert.equal(await runner.get(), '{"n":1}');
  assert.equal(runs, 1);
});

test('來源檔大小或修改時間改變就重跑', async () => {
  const dir = tmpDir();
  const db = path.join(dir, 'state.db');
  fs.writeFileSync(db, 'a');
  let runs = 0;
  const runner = createCacheRunner({ run: async () => `{"n":${++runs}}`, sources: () => [db, `${db}-wal`] });
  await runner.get();
  fs.writeFileSync(`${db}-wal`, 'wal'); // 新出現的 WAL 也算變動
  assert.equal(await runner.get(), '{"n":2}');
  fs.appendFileSync(db, 'b');
  assert.equal(await runner.get(), '{"n":3}');
});

test('超過 maxAgeMs 一定重算，讓與時間有關的內容保持正確', async () => {
  const dir = tmpDir();
  const db = path.join(dir, 'state.db');
  fs.writeFileSync(db, 'a');
  let t = 1000;
  let runs = 0;
  const runner = createCacheRunner({ run: async () => `{"n":${++runs}}`, sources: () => [db], maxAgeMs: 120000, now: () => t });
  await runner.get();
  t += 119999;
  await runner.get();
  assert.equal(runs, 1);
  t += 2;
  await runner.get();
  assert.equal(runs, 2);
});

test('執行失敗（回傳 null）不快取，下一輪照樣重試', async () => {
  const dir = tmpDir();
  const db = path.join(dir, 'state.db');
  fs.writeFileSync(db, 'a');
  let runs = 0;
  const runner = createCacheRunner({ run: async () => (++runs === 1 ? null : '{"ok":1}'), sources: () => [db] });
  assert.equal(await runner.get(), null);
  assert.equal(await runner.get(), '{"ok":1}');
  assert.equal(runs, 2);
});

test('列不出來源時不快取，每次都重跑', async () => {
  let runs = 0;
  const runner = createCacheRunner({ run: async () => `{"n":${++runs}}`, sources: () => { throw new Error('boom'); } });
  await runner.get();
  await runner.get();
  assert.equal(runs, 2);
});

test('listSources 列出目錄本身與符合條件的檔案；目錄不存在回傳空陣列', () => {
  const dir = tmpDir();
  fs.writeFileSync(path.join(dir, 'b.db'), '');
  fs.writeFileSync(path.join(dir, 'a.db-wal'), '');
  fs.writeFileSync(path.join(dir, 'note.txt'), '');
  assert.deepEqual(listSources(dir, (n) => /\.db(-wal)?$/.test(n)), [dir, path.join(dir, 'a.db-wal'), path.join(dir, 'b.db')]);
  assert.deepEqual(listSources(path.join(dir, 'missing'), () => true), []);
});
