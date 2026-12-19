'use strict';
// 實際執行三個啟動器（暫存副本＋假 App），驗證關閉、重開與鎖的交接。
// 副本改用臨時埠並改寫「App 是否在執行」的判斷，不會碰到使用者真正開著的 App。
const { describe, test } = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const APPS = {
  antigravity: { file: 'antigravity-zh-tw/launch-zh-tw.js', exe: 'AGENT_TOOL_ANTIGRAVITY_EXE', argv0: 'antigravity', port: /const CANDIDATE_PORTS = \[[^\]]*\];/, setPort: (p) => `const CANDIDATE_PORTS = [${p}];` },
  codex: { file: 'codex-cache-watch/launch-codex-hud.js', exe: 'AGENT_TOOL_CHATGPT_EXE', argv0: 'ChatGPT', port: /const PORT = \d+;/, setPort: (p) => `const PORT = ${p};`, running: 'isChatGptRunning' },
  hermes: { file: 'hermes-cache-watch/launch-hermes-hud.js', exe: 'AGENT_TOOL_HERMES_EXE', argv0: 'Hermes', port: /const PORT = \d+;/, setPort: (p) => `const PORT = ${p};`, running: 'isHermesRunning' },
};
const FAKE_APP = `const fs = require('fs'), e = process.env;
const port = Number(process.argv.find((a) => a.startsWith('--remote-debugging-port=')).split('=')[1]);
fs.appendFileSync(e.FAKE_STARTS, process.pid + '\\n');
// SIGSTOP is unreliable under PRoot, so the app freezes itself.
process.on('SIGUSR2', () => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 120000));
setTimeout(() => process.exit(), 120000); // never outlive an interrupted test run
require('http').createServer((q, r) => r.end('[]')).listen(port, '127.0.0.1');
`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const skip = process.platform !== 'linux' && 'needs Linux process names and signals';

function freePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.once('error', reject);
    srv.listen(0, '127.0.0.1', () => { const { port } = srv.address(); srv.close(() => resolve(port)); });
  });
}

async function until(what, cond, ms) {
  const end = Date.now() + ms;
  while (!cond()) {
    if (Date.now() > end) assert.fail(`timed out: ${what}`);
    await sleep(50);
  }
}

async function sandbox(t, name) {
  const app = APPS[name];
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `agent-tool-e2e-${name}-`));
  for (const d of ['shared', 'antigravity-zh-tw', 'codex-cache-watch', 'hermes-cache-watch', 'agy-cache-watch']) fs.cpSync(path.join(ROOT, d), path.join(dir, d), { recursive: true });
  for (const d of ['home', 'tmp', 'bin']) fs.mkdirSync(path.join(dir, d));
  const file = path.join(dir, app.file);
  let src = fs.readFileSync(file, 'utf8');
  const swap = (from, to) => { const next = src.replace(from, to); assert.notEqual(next, src, `cannot patch ${from}`); src = next; };
  swap(app.port, app.setPort(await freePort()));
  if (app.running) swap(`function ${app.running}() {`, `function ${app.running}() {\n  return fs.existsSync(${JSON.stringify(path.join(dir, 'open-without-port'))});`);
  if (name === 'hermes') swap('.find((p) => !IS_WIN && fs.existsSync(p))', '.find(() => false)'); // never run the real codex CLI
  fs.writeFileSync(file, src);

  const exe = (rel, body) => { const p = path.join(dir, rel); fs.writeFileSync(p, `#!/bin/bash\n${body}\n`, { mode: 0o755 }); return p; };
  fs.writeFileSync(path.join(dir, 'fake-app.js'), FAKE_APP);
  exe('bin/codex', 'exit 1');
  const starts = path.join(dir, 'starts');
  fs.writeFileSync(starts, '');
  const env = {
    PATH: `${path.join(dir, 'bin')}:${process.env.PATH}`,
    HOME: path.join(dir, 'home'),
    TMPDIR: path.join(dir, 'tmp'),
    FAKE_STARTS: starts,
    [app.exe]: exe('fake-app', `exec -a ${app.argv0} "${process.execPath}" "${path.join(dir, 'fake-app.js')}" "$@"`),
  };
  const launchers = [];
  const pids = () => fs.readFileSync(starts, 'utf8').split('\n').filter(Boolean).map(Number);
  const kill = (pid, sig) => { try { process.kill(pid, sig); } catch {} };
  t.after(async () => {
    await Promise.all(launchers.map((l) => l.exited || new Promise((r) => { l.child.once('exit', r); l.child.kill('SIGKILL'); })));
    for (const pid of pids()) kill(pid, 'SIGKILL');
    fs.rmSync(dir, { recursive: true, force: true });
  });
  return {
    dir, exe, pids, kill,
    flag: path.join(dir, 'open-without-port'),
    launch() {
      const l = { exited: false, child: spawn(process.execPath, [file], { env, stdio: 'ignore' }) };
      l.child.once('exit', () => { l.exited = true; });
      launchers.push(l);
      return l;
    },
  };
}

describe('launcher hand-over', { skip, concurrency: 4 }, () => {
  for (const name of Object.keys(APPS)) {
    test(`${name}: closing the app and reopening at once starts it again, with one launcher left`, async (t) => {
      const s = await sandbox(t, name);
      const first = s.launch();
      await until('first start', () => s.pids().length === 1, 15000);
      await sleep(3000);
      s.kill(s.pids()[0], 'SIGKILL');
      const second = s.launch();
      await until('app reopened', () => s.pids().length === 2, 12000);
      await until('old launcher gone', () => first.exited, 3000);
      await sleep(1500);
      const third = s.launch();
      await until('extra launcher leaves', () => third.exited, 12000);
      assert.equal(second.exited, false);
      assert.equal(s.pids().length, 2);
    });
  }

  for (const name of ['codex', 'hermes']) {
    test(`${name}: a frozen app keeps its launcher; force-closing it lets the next launch start at once`, async (t) => {
      const s = await sandbox(t, name);
      const first = s.launch();
      await until('first start', () => s.pids().length === 1, 15000);
      await sleep(3000);
      s.kill(s.pids()[0], 'SIGUSR2');
      const extra = s.launch();
      await until('extra launcher leaves', () => extra.exited, 15000);
      assert.equal(first.exited, false, 'a frozen app is not a closed app');

      // The first launcher is gone and a new one attaches while the app is still frozen.
      first.child.kill('SIGKILL');
      await until('first launcher killed', () => first.exited, 3000);
      const attached = s.launch();
      await sleep(9000);
      assert.equal(attached.exited, false);
      s.kill(s.pids()[0], 'SIGKILL');
      s.launch();
      await until('app reopened', () => s.pids().length === 2, 12000);
    });

    test(`${name}: a slow start behind a wrapper that exits 0 keeps the first launcher`, async (t) => {
      const s = await sandbox(t, name);
      // The wrapper hands the app to the background; its process exists (flag) but the port opens late.
      const real = fs.readFileSync(path.join(s.dir, 'fake-app'), 'utf8').split('\n')[1];
      s.exe('fake-app', `touch "${s.flag}"\n(sleep 15; ${real}) &\nexit 0`);
      const first = s.launch();
      await until('wrapper ran', () => fs.existsSync(s.flag), 10000);
      await sleep(12000); // past the hand-off grace period
      const extra = s.launch();
      await until('app started', () => s.pids().length === 1, 15000);
      await until('extra launcher leaves', () => extra.exited, 12000);
      assert.equal(first.exited, false);
      assert.equal(s.pids().length, 1);
    });

    test(`${name}: the "already running" dialog does not block a relaunch`, async (t) => {
      const s = await sandbox(t, name);
      const shown = path.join(s.dir, 'dialog-shown');
      s.exe('bin/zenity', `touch "${shown}"\nexec sleep 20`);
      fs.writeFileSync(s.flag, '');
      const first = s.launch();
      await until('dialog shown', () => fs.existsSync(shown), 15000);
      fs.unlinkSync(s.flag);
      s.launch();
      await until('app started', () => s.pids().length === 1, 12000);
      assert.equal(first.exited, false, 'the dialog is still open');
    });
  }

  test('codex: an accepted restart takes the lock back before starting the app', async (t) => {
    const s = await sandbox(t, 'codex');
    const file = path.join(s.dir, APPS.codex.file);
    const src = fs.readFileSync(file, 'utf8');
    const accepted = src.replace('const shouldRestart = bringExistingToFrontAndWarn();', 'const shouldRestart = true;');
    assert.notEqual(accepted, src);
    fs.writeFileSync(file, accepted);
    s.exe('bin/powershell', `rm -f "${s.flag}"`); // stands in for SafeClose closing the app
    fs.writeFileSync(s.flag, '');
    const first = s.launch();
    await until('app restarted', () => s.pids().length === 1, 15000);
    await sleep(1500);
    const extra = s.launch();
    await until('extra launcher leaves', () => extra.exited, 12000);
    assert.equal(first.exited, false);
    assert.equal(s.pids().length, 1);
  });

  test('codex: an app that refuses to quit leaves no lock behind the follow-up dialog', async (t) => {
    const s = await sandbox(t, 'codex');
    const file = path.join(s.dir, APPS.codex.file);
    const shown = path.join(s.dir, 'dialog-shown');
    let src = fs.readFileSync(file, 'utf8');
    for (const [from, to] of [
      ['const shouldRestart = bringExistingToFrontAndWarn();', 'const shouldRestart = true;'],
      ["        if (IS_MAC) macDialog('ChatGPT / Codex HUD',", "        execFileSync('zenity'); void (0,"], // macDialog only exists on macOS
    ]) { assert.ok(src.includes(from), from); src = src.replace(from, to); }
    fs.writeFileSync(file, src);
    s.exe('bin/powershell', 'exit 0');
    s.exe('bin/zenity', `touch "${shown}"\nexec sleep 20`);
    fs.writeFileSync(s.flag, '');
    const first = s.launch();
    await until('dialog shown', () => fs.existsSync(shown), 15000);
    fs.unlinkSync(s.flag);
    s.launch();
    await until('app started', () => s.pids().length === 1, 12000);
    assert.equal(first.exited, false, 'the dialog is still open');
  });
});
