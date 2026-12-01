'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');
const { createOwnerGuard } = require('../shared/cdp-owner');
const { resolveMacExe, macExeTrusted, macListenerPid, macExePath, macOwnerOk, macAppRunning, macQuitApp, macDialog, macConfirm } = require('../shared/mac-app');

const XML = (name) => `<?xml version="1.0"?><plist><dict><key>CFBundleExecutable</key>\n\t<string>${name}</string></dict></plist>`;
function bundle(home, name, { exe = ['Electron'], plist = XML('Electron'), electron = true } = {}) {
  const root = path.join(home, 'Applications', name, 'Contents');
  fs.mkdirSync(path.join(root, 'MacOS'), { recursive: true });
  for (const f of exe) fs.writeFileSync(path.join(root, 'MacOS', f), '');
  fs.writeFileSync(path.join(root, 'Info.plist'), plist);
  if (electron) fs.mkdirSync(path.join(root, 'Frameworks', 'Electron Framework.framework'), { recursive: true });
  return path.join(home, 'Applications', name);
}
const tmpHome = (t) => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-tool-mac-')); t.after(() => fs.rmSync(d, { recursive: true, force: true })); return d; };

test('macOS app lookup reads CFBundleExecutable and skips non-Electron bundles', (t) => {
  const home = tmpHome(t);
  assert.equal(resolveMacExe('antigravity', { env: {}, home }), null);
  const ag = bundle(home, 'Antigravity.app', { exe: ['Electron', 'extra'] });
  assert.equal(resolveMacExe('antigravity', { env: {}, home }), path.join(ag, 'Contents/MacOS/Electron'));
  // 原生 ChatGPT.app 沒有 Electron Framework，不能當成可掛除錯埠的目標。
  bundle(home, 'ChatGPT.app', { exe: ['ChatGPT'], plist: XML('ChatGPT'), electron: false });
  assert.equal(resolveMacExe('codex', { env: {}, home }), null);
  const codex = bundle(home, 'Codex.app', { exe: ['Codex'], plist: 'bplist00 binary' });
  assert.equal(resolveMacExe('codex', { env: {}, home }), path.join(codex, 'Contents/MacOS/Codex'));
  assert.equal(resolveMacExe('hermes', { env: { AGENT_TOOL_HERMES_EXE: '/opt/x/Hermes' }, home }), '/opt/x/Hermes');
  // 新版 ChatGPT.app（內建 Codex）：框架改名為 Codex Framework.framework，仍須被認出是 Electron。
  for (const marker of ['asar', 'plist']) {
    const h = tmpHome(t);
    const app = bundle(h, 'ChatGPT.app', { exe: ['ChatGPT'], plist: marker === 'plist' ? 'bplist00 ElectronAsarIntegrity' : XML('ChatGPT'), electron: false });
    fs.mkdirSync(path.join(app, 'Contents/Frameworks/Codex Framework.framework'), { recursive: true });
    if (marker === 'asar') { fs.mkdirSync(path.join(app, 'Contents/Resources')); fs.writeFileSync(path.join(app, 'Contents/Resources/app.asar'), ''); }
    assert.equal(resolveMacExe('codex', { env: {}, home: h }), path.join(app, 'Contents/MacOS/ChatGPT'), marker);
  }
  assert.equal(resolveMacExe('antigravity', { env: { AGENT_TOOL_ANTIGRAVITY_EXE: ag + '/' }, home }), path.join(ag, 'Contents/MacOS/Electron'));
});

test('macOS trusted executable: main binary of the expected bundle in an Applications folder only', () => {
  const o = { env: {}, home: '/Users/me' };
  assert.equal(macExeTrusted('antigravity', '/Applications/Antigravity.app/Contents/MacOS/Electron', o), true);
  assert.equal(macExeTrusted('codex', '/Users/me/Applications/Codex.app/Contents/MacOS/Codex', o), true);
  assert.equal(macExeTrusted('hermes', '/Applications/Hermes.app/Contents/MacOS/Hermes', o), true);
  assert.equal(macExeTrusted('codex', '/Applications/Antigravity.app/Contents/MacOS/Electron', o), false);
  assert.equal(macExeTrusted('antigravity', '/tmp/Antigravity.app/Contents/MacOS/Electron', o), false);
  assert.equal(macExeTrusted('antigravity', '/Users/other/Applications/Antigravity.app/Contents/MacOS/Electron', o), false);
  assert.equal(macExeTrusted('antigravity', '/Applications/Antigravity.app/Contents/MacOS/', o), false);
  assert.equal(macExeTrusted('antigravity', '/Applications/Antigravity.app/Contents/MacOS/a/b', o), false);
  assert.equal(macExeTrusted('antigravity', '/Applications/Antigravity.app/Contents/Frameworks/Antigravity Helper.app/Contents/MacOS/Antigravity Helper', o), false);
  assert.equal(macExeTrusted('antigravity', '/Applications/Antigravity.app/Contents/MacOS/../../../evil', o), false);
  assert.equal(macExeTrusted('antigravity', 'Electron', o), false);
  assert.equal(macExeTrusted('antigravity', undefined, o), false);
  const env = { AGENT_TOOL_HERMES_EXE: '/opt/hermes/Hermes.app' };
  assert.equal(macExeTrusted('hermes', '/opt/hermes/Hermes.app/Contents/MacOS/Hermes', { env, home: '/Users/me' }), true);
  assert.equal(macExeTrusted('hermes', '/opt/other/Hermes.app/Contents/MacOS/Hermes', { env, home: '/Users/me' }), false);
  assert.equal(macExeTrusted('hermes', '/opt/x/Hermes', { env: { AGENT_TOOL_HERMES_EXE: '/opt/x/Hermes' }, home: '/Users/me' }), true);
});

const lsof = (listen, txt) => (bin, args) => {
  assert.equal(bin, '/usr/sbin/lsof');
  if (args.includes('-sTCP:LISTEN')) { if (listen === null) throw new Error('exit 1'); return listen; }
  assert.deepEqual(args.slice(0, 3), ['-a', '-p', '4242']);
  return txt;
};
const TXT = 'p4242\nftxt\nn/Applications/Antigravity.app/Contents/MacOS/Electron\nftxt\nn/usr/lib/dyld\n';

test('macOS listener lookup requires a single loopback-only owner', () => {
  assert.equal(macListenerPid(9339, lsof('p4242\nf40\nn127.0.0.1:9339\n')), 4242);
  assert.equal(macListenerPid(9339, lsof('p4242\nf40\nn127.0.0.1:9339\nf41\nn[::1]:9339 (LISTEN)\n')), 4242);
  for (const bad of ['', 'p4242\nf40\nn*:9339\n', 'p4242\nf40\nn0.0.0.0:9339\n', 'p4242\nf40\nn[::]:9339\n', 'p4242\nf40\nn192.168.1.5:9339\n',
    'p4242\nf40\nn127.0.0.1:9339\nf41\nn*:9339\n', 'p4242\nf40\nn127.0.0.1:9340\n', 'p4242\nf40\nn127.0.0.1:9339\np4343\nf9\nn[::1]:9339\n',
    'f40\nn127.0.0.1:9339\n', 'p0\nf40\nn127.0.0.1:9339\n']) {
    assert.throws(() => macListenerPid(9339, lsof(bad)), Error, JSON.stringify(bad));
  }
});

test('macOS owner check uses the kernel-reported executable of the listener', () => {
  const o = { env: {}, home: '/Users/me' };
  assert.equal(macExePath(4242, lsof('', TXT)), '/Applications/Antigravity.app/Contents/MacOS/Electron');
  assert.throws(() => macExePath(4242, lsof('', 'p4242\n')));
  assert.equal(macOwnerOk('antigravity', 9339, lsof('p4242\nf40\nn127.0.0.1:9339\n', TXT), o), true);
  assert.equal(macOwnerOk('hermes', 9339, lsof('p4242\nf40\nn127.0.0.1:9339\n', TXT), o), false);
  assert.equal(macOwnerOk('antigravity', 9339, lsof('p4242\nf40\nn127.0.0.1:9339\n', 'p4242\nftxt\nn/usr/local/bin/node\n'), o), false);
});

test('macOS guard fails closed, caches a success and reports timeouts separately', () => {
  let calls = 0;
  const good = lsof('p4242\nf40\nn127.0.0.1:9339\n', TXT);
  const ok = createOwnerGuard('antigravity', 9339, (...a) => { calls += 1; return good(...a); }, () => 0, 10000, 'darwin');
  ok();
  ok();
  assert.equal(calls, 2); // 一次查監聽者、一次查執行檔，之後走快取
  for (const execute of [lsof(null), lsof('p4242\nf40\nn*:9339\n', TXT), lsof('p4242\nf40\nn127.0.0.1:9339\n', 'p4242\nftxt\nn/tmp/evil\n')]) {
    const bad = createOwnerGuard('antigravity', 9339, execute, () => 0, 10000, 'darwin');
    assert.throws(() => bad(), { code: 'UNTRUSTED_CDP' });
  }
  const slow = createOwnerGuard('codex', 9340, () => { const e = new Error('timed out'); e.code = 'ETIMEDOUT'; throw e; }, () => 0, 10000, 'darwin');
  assert.throws(() => slow(), { code: 'CDP_CHECK_TIMEOUT' });
});

test('macOS running check matches the exact main executable; dialog text is passed as arguments', () => {
  const exe = '/Applications/Codex.app/Contents/MacOS/Codex';
  const ps = (out) => (bin, args) => { assert.equal(bin, '/bin/ps'); assert.deepEqual(args, ['-axo', 'pid=,comm=']); return out; };
  assert.equal(macAppRunning(exe, ps(`    1 /sbin/launchd\n  812 ${exe}\n`)), true);
  assert.equal(macAppRunning(exe, ps('  9 /Applications/Codex.app/Contents/Frameworks/Codex Helper.app/Contents/MacOS/Codex Helper\n 10 /Applications/ChatGPT.app/Contents/MacOS/ChatGPT\n')), false);
  assert.equal(macAppRunning(null, ps(`5 ${exe}\n`)), false);
  assert.equal(macAppRunning(exe, () => { throw new Error('ps failed'); }), false);
  let seen;
  macDialog('T"itle', 'a" & (do shell script "id") & "', (bin, args) => { seen = { bin, args }; });
  assert.equal(seen.bin, '/usr/bin/osascript');
  assert.deepEqual(seen.args.slice(-2), ['T"itle', 'a" & (do shell script "id") & "']);
  assert.ok(seen.args.slice(0, -2).every((a) => !a.includes('do shell script')));
});

test('macOS restart: SIGTERM only to the verified main process, never forced, and only after confirmation', async () => {
  const exe = '/Applications/ChatGPT.app/Contents/MacOS/ChatGPT';
  const helper = '/Applications/ChatGPT.app/Contents/Frameworks/ChatGPT Helper.app/Contents/MacOS/ChatGPT Helper';
  const world = (procs, txt = {}) => (bin, args) => {
    if (bin === '/bin/ps') return Object.entries(procs()).map(([pid, comm]) => `${pid} ${comm}`).join('\n') + '\n';
    assert.equal(bin, '/usr/sbin/lsof');
    const pid = args[2];
    return `p${pid}\nftxt\nn${txt[pid] || procs()[pid]}\n`;
  };
  const opts = (execute, killed) => ({ execute, kill: (pid) => killed.push(pid), sleep: async () => {}, waitMs: 1000, stepMs: 500 });

  let alive = { 700: exe, 701: helper, 702: '/usr/local/bin/node' };
  let killed = [];
  assert.equal(await macQuitApp(exe, opts(world(() => alive), { push: (pid) => { killed.push(pid); alive = { 702: alive[702] }; } })), true);
  assert.deepEqual(killed, [700]);

  // App 不肯結束（例如跳出確認）：回報失敗，不會再送別的訊號。
  killed = [];
  assert.equal(await macQuitApp(exe, opts(world(() => ({ 700: exe })), killed)), false);
  assert.deepEqual(killed, [700]);

  // argv[0] 自稱是 ChatGPT、但核心回報的執行檔不同：不送訊號。
  killed = [];
  assert.equal(await macQuitApp(exe, opts(world(() => ({ 900: exe }), { 900: '/tmp/evil' }), killed)), false);
  assert.deepEqual(killed, []);
  assert.equal(await macQuitApp(exe, opts(world(() => ({ 702: '/usr/local/bin/node' })), killed)), false);
  assert.equal(await macQuitApp(null, opts(world(() => ({ 700: exe })), killed)), false);
  assert.deepEqual(killed, []);

  let seen;
  const say = (out) => (bin, args) => { seen = { bin, args }; if (out === null) throw new Error('User canceled.'); return out; };
  assert.equal(macConfirm('T', 'M" & (do shell script "id")', '重新啟動', '取消', say('button returned:重新啟動\n')), true);
  assert.equal(seen.bin, '/usr/bin/osascript');
  assert.deepEqual(seen.args.slice(-4), ['T', 'M" & (do shell script "id")', '重新啟動', '取消']);
  assert.ok(seen.args.slice(0, -4).every((a) => !a.includes('do shell script')));
  assert.equal(macConfirm('T', 'M', 'Restart', 'Cancel', say(null)), false);
  assert.equal(macConfirm('T', 'M', 'Restart', 'Cancel', say('button returned:Cancel\n')), false);
});

test('macOS .command launchers are executable and start an existing launcher script', () => {
  for (const [file, script] of [['antigravity-zh-tw/launch-zh-tw.command', 'launch-zh-tw.js'], ['antigravity-zh-tw/launch-en.command', 'launch-zh-tw.js --lang=en'],
    ['codex-cache-watch/launch-codex-hud.command', 'launch-codex-hud.js'], ['codex-cache-watch/launch-codex-hud-en.command', 'launch-codex-hud.js --lang=en']]) {
    const text = fs.readFileSync(file, 'utf8');
    assert.ok(text.startsWith('#!/bin/bash\n'), file);
    assert.ok(!text.includes('\r'), file + ' must use LF line endings');
    assert.ok(text.includes(` ${script}\n`), file);
    assert.ok(fs.existsSync(path.join(path.dirname(file), script.split(' ')[0])), file);
    if (process.platform !== 'win32') assert.ok(fs.statSync(file).mode & 0o111, file + ' must be executable');
  }
});

// 只在 macOS 執行：用真正的 lsof 對本測試行程開的監聽埠驗證解析結果（合成資料以外的實機依據）。
test('macOS lsof integration: real listener maps to this node executable', { skip: process.platform !== 'darwin' }, async () => {
  const listen = (host) => new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.once('error', reject);
    srv.listen(0, host, () => resolve(srv));
  });
  const loop = await listen('127.0.0.1');
  const wide = await listen('0.0.0.0');
  try {
    const pid = macListenerPid(loop.address().port);
    assert.equal(pid, process.pid);
    assert.equal(macExePath(pid), fs.realpathSync(process.execPath));
    assert.throws(() => macListenerPid(wide.address().port), /loopback/);
  } finally {
    loop.close();
    wide.close();
  }
});
