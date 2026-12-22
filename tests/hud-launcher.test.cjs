'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');
const { EventEmitter } = require('node:events');
const { spawn } = require('node:child_process');
const { evaluateTarget, createTargetInjector } = require('../shared/cdp-session');
const { createHudLoader, createSkillsBridge, acquireInstanceLock, acquireLauncherLock, createAppMonitor, isAppUp, releaseLock, defaultLockPath, privateLockDir } = require('../shared/hud-launcher');

class FakeWebSocket {
  constructor(url) {
    this.url = url;
    this.sent = [];
    this.closed = false;
    FakeWebSocket.instances.push(this);
    if (FakeWebSocket.onCreate) FakeWebSocket.onCreate(this);
  }
  send(raw) {
    const msg = JSON.parse(raw);
    this.sent.push(msg);
    if (FakeWebSocket.onSend) FakeWebSocket.onSend(this, msg);
  }
  close() {
    this.closed = true;
    if (this.onclose) this.onclose();
  }
}
FakeWebSocket.instances = [];
FakeWebSocket.onCreate = null;
FakeWebSocket.onSend = null;

test('evaluateTarget resolves on close, timeout, and constructor error', async () => {
  FakeWebSocket.instances = [];
  FakeWebSocket.onCreate = (ws) => { setImmediate(() => ws.onclose && ws.onclose()); };
  FakeWebSocket.onSend = null;
  assert.equal(await evaluateTarget({ webSocketDebuggerUrl: 'ws://127.0.0.1:9999/devtools/page/1' }, '1', { WebSocketImpl: FakeWebSocket }), false);
  assert.equal(await evaluateTarget({ webSocketDebuggerUrl: 'ws://127.0.0.1:9999/devtools/page/1' }, '1', { returnByValue: true, WebSocketImpl: FakeWebSocket }), null);

  FakeWebSocket.onCreate = () => {}; // never opens -> timeout
  assert.equal(await evaluateTarget({ webSocketDebuggerUrl: 'ws://127.0.0.1:9999/devtools/page/1' }, '1', { timeoutMs: 25, WebSocketImpl: FakeWebSocket }), false);

  const ThrowingWs = function () { throw new Error('boom'); };
  assert.equal(await evaluateTarget({ webSocketDebuggerUrl: 'ws://bad' }, '1', { returnByValue: true, WebSocketImpl: ThrowingWs }), null);
});

test('createTargetInjector skips closed target before settle and updates new-document script on reload', async () => {
  FakeWebSocket.instances = [];
  let scriptSeq = 0;
  FakeWebSocket.onCreate = (ws) => {
    setImmediate(() => { if (!ws.closed && ws.onopen) ws.onopen(); });
  };
  FakeWebSocket.onSend = (ws, msg) => {
    if (msg.method === 'Page.addScriptToEvaluateOnNewDocument') {
      const identifier = `scr-${++scriptSeq}`;
      setImmediate(() => ws.onmessage && ws.onmessage({ data: JSON.stringify({ id: msg.id, result: { identifier } }) }));
    }
  };

  const inj = createTargetInjector({ settleMs: 40, timeoutMs: 200, WebSocketImpl: FakeWebSocket });

  // Case 1: close before settleMs -> must NOT stay in has()
  const ok1 = await new Promise((resolve) => {
    const p = inj.inject({ id: 't1', webSocketDebuggerUrl: 'ws://127.0.0.1:9/devtools/page/t1' }, '/*v1*/');
    setTimeout(() => FakeWebSocket.instances[0].close(), 10);
    p.then(resolve);
  });
  assert.equal(ok1, false);
  assert.equal(inj.has('t1'), false);

  // Case 2: normal inject + reload removes previous addScriptToEvaluateOnNewDocument
  const ok2 = await inj.inject({ id: 't2', webSocketDebuggerUrl: 'ws://127.0.0.1:9/devtools/page/t2' }, '/*v1*/');
  assert.equal(ok2, true);
  assert.equal(inj.has('t2'), true);
  await new Promise((r) => setImmediate(r));
  const ws2 = FakeWebSocket.instances[1];
  const reloaded = inj.reload({ id: 't2' }, '/*v2*/');
  assert.equal(reloaded, true);
  assert.equal(ws2.sent.some((m) => m.method === 'Page.removeScriptToEvaluateOnNewDocument' && m.params.identifier === 'scr-2'), true);
  assert.equal(ws2.sent.filter((m) => m.method === 'Page.addScriptToEvaluateOnNewDocument' && m.params.source === '/*v2*/').length, 1);
  ws2.close();
  assert.equal(inj.has('t2'), false);
});

test('createSkillsBridge keeps dirty flag when push fails and clears once all targets succeed', async () => {
  let pushShouldOk = false;
  let pushes = 0;
  let action = '';
  const handled = [];
  const updater = {
    async checkUpdate() { return updater.getSnapshot(); },
    async handleAction(a) { handled.push(a); return updater.getSnapshot(); },
    getSnapshot: () => ({ supported: true, status: 'up_to_date', current: '1c4e022', latest: '1c4e022', message: '', hasInstaller: true }),
  };
  const bridge = createSkillsBridge({
    updater,
    ensureOwner: () => {},
    evaluate: async () => { pushes++; return pushShouldOk; },
    evalValue: async () => { const a = action; action = ''; return a; },
  });
  const list = [{ id: 'p1' }];
  const hasTarget = () => true;

  await bridge.step(list, { hasTarget, tick: 1 });
  assert.equal(pushes, 1);

  // Failed push must retry on the next step
  pushShouldOk = true;
  await bridge.step(list, { hasTarget, tick: 2 });
  assert.equal(pushes, 2);

  // Once succeeded, stays clean until markDirty / onChange
  await bridge.step(list, { hasTarget, tick: 3 });
  assert.equal(pushes, 2);

  action = 'check';
  await bridge.step(list, { hasTarget, tick: 4 });
  assert.deepEqual(handled, ['check']);
});

test('acquireInstanceLock recovers from stale Unix socket and rejects duplicate live instance', async () => {
  if (process.platform === 'win32') return;
  const sockPath = path.join(os.tmpdir(), `agent-tool-test-lock-${process.pid}-${Date.now()}.sock`);
  await new Promise((resolve) => {
    const s = net.createServer();
    s.listen(sockPath, () => s.close(resolve));
  });
  if (!fs.existsSync(sockPath)) fs.writeFileSync(sockPath, '');
  const first = await acquireInstanceLock({ lockPath: sockPath, isWin: false, probeTimeoutMs: 200 });
  assert.equal(first.acquired, true);
  assert.ok(first.server);

  const second = await acquireInstanceLock({ lockPath: sockPath, isWin: false, probeTimeoutMs: 200 });
  assert.equal(second.acquired, false);

  await new Promise((resolve) => first.server.close(resolve));
  try { fs.unlinkSync(sockPath); } catch {}
});

test('createTargetInjector removes superseded addScript reply, closes on post-settle onerror, and checks readyState', async () => {
  FakeWebSocket.instances = [];
  const pendingReplies = [];
  let seq = 0;
  FakeWebSocket.onCreate = (ws) => {
    ws.readyState = 1;
    setImmediate(() => { if (!ws.closed && ws.onopen) ws.onopen(); });
  };
  FakeWebSocket.onSend = (ws, msg) => {
    if (msg.method === 'Page.addScriptToEvaluateOnNewDocument') {
      const id = `scr-${++seq}`;
      pendingReplies.push(() => ws.onmessage && ws.onmessage({ data: JSON.stringify({ id: msg.id, result: { identifier: id } }) }));
    }
  };
  const inj = createTargetInjector({ settleMs: 20, timeoutMs: 200, WebSocketImpl: FakeWebSocket });
  assert.equal(await inj.inject({ id: 't3', webSocketDebuggerUrl: 'ws://127.0.0.1:9/devtools/page/t3' }, '/*v1*/'), true);
  const ws = FakeWebSocket.instances[0];
  // Trigger rapid reload BEFORE the first addScript reply arrives
  assert.equal(inj.reload({ id: 't3' }, '/*v2*/'), true);
  // Deliver stale reply for v1 first -> must be removed immediately
  pendingReplies.shift()();
  assert.equal(ws.sent.some((m) => m.method === 'Page.removeScriptToEvaluateOnNewDocument' && m.params.identifier === 'scr-1'), true);
  // Deliver latest reply for v2 -> kept, not removed
  pendingReplies.shift()();
  assert.equal(ws.sent.some((m) => m.method === 'Page.removeScriptToEvaluateOnNewDocument' && m.params.identifier === 'scr-2'), false);
  // Non-OPEN readyState returns false and cleans up
  ws.readyState = 3;
  assert.equal(inj.reload({ id: 't3' }, '/*v3*/'), false);
  assert.equal(inj.has('t3'), false);

  // Post-settle onerror must explicitly close ws and remove handle
  assert.equal(await inj.inject({ id: 't4', webSocketDebuggerUrl: 'ws://127.0.0.1:9/devtools/page/t4' }, '/*v1*/'), true);
  const ws4 = FakeWebSocket.instances[1];
  ws4.closed = false;
  ws4.onerror(new Error('net'));
  assert.equal(ws4.closed, true);
  assert.equal(inj.has('t4'), false);
});

test('createSkillsBridge preserves mid-flight onChange, skips evalValue when unsupported, and guards owner before polling', async () => {
  let pushes = 0;
  let polls = 0;
  let ownerChecks = 0;
  let supported = true;
  let bridge = null;
  const updater = {
    async checkUpdate() { return updater.getSnapshot(); },
    async handleAction() { return updater.getSnapshot(); },
    getSnapshot: () => ({ supported, status: supported ? 'up_to_date' : 'unsupported', current: supported ? '1c4e022' : '', latest: '', message: '', hasInstaller: true }),
  };
  bridge = createSkillsBridge({
    updater,
    ensureOwner: () => { ownerChecks++; },
    evaluate: async () => {
      pushes++;
      if (pushes === 1) bridge.onChange(); // mid-flight update must NOT be dropped
      return true;
    },
    evalValue: async () => { polls++; return ''; },
  });
  const list = [{ id: 'p1' }];
  const hasTarget = () => true;

  await bridge.step(list, { hasTarget, tick: 1 });
  assert.equal(pushes, 1);
  assert.equal(polls, 1);
  assert.equal(ownerChecks, 2, 'ensureOwner must run for both push and evalValue polling');

  await bridge.step(list, { hasTarget, tick: 2 });
  assert.equal(pushes, 2, 'mid-flight onChange must trigger a follow-up push');

  supported = false;
  bridge.onChange();
  await bridge.step(list, { hasTarget, tick: 3 });
  assert.equal(polls, 2, 'unsupported snapshot must skip evalValue polling');
});

test('createHudLoader does not poison mtime on transient read error and reloads after delete/recreate', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-tool-hud-loader-'));
  const file = path.join(dir, 'hud.js');
  const loader = createHudLoader(file, () => '/*prefix*/');
  assert.equal(loader.load(), false);
  assert.equal(loader.get(), '');

  // Create as a directory first so statSync succeeds but readFileSync throws EISDIR (transient error simulation)
  fs.mkdirSync(file);
  assert.equal(loader.load(), false);
  assert.equal(loader.get(), '');
  fs.rmdirSync(file);

  // Recreate with real content using future mtime
  fs.writeFileSync(file, '/*v1*/');
  const t1 = new Date(Date.now() + 2000);
  fs.utimesSync(file, t1, t1);
  assert.equal(loader.load(), true);
  assert.match(loader.get(), /\/\*prefix\*\/[\s\S]*\/\*v1\*\//);

  // Delete resets to empty
  fs.unlinkSync(file);
  assert.equal(loader.load(), true);
  assert.equal(loader.get(), '');

  fs.rmSync(dir, { recursive: true, force: true });
});

// 用真的子行程持有鎖：handler 決定它收到讓位請求時是否結束。
function spawnHolder(lockPath, yields) {
  const code = `require(${JSON.stringify(path.join(__dirname, '..', 'shared', 'hud-launcher.js'))})
    .acquireInstanceLock({ lockPath: ${JSON.stringify(lockPath)}, onYieldRequest: () => { if (${yields}) process.exit(0); } })
    .then((l) => { console.log(l.acquired ? 'held' : 'busy'); setInterval(() => {}, 1000); });`;
  const child = spawn(process.execPath, ['-e', code], { stdio: ['ignore', 'pipe', 'inherit'] });
  return new Promise((resolve, reject) => {
    child.once('error', reject);
    child.stdout.once('data', (d) => resolve({ child, out: String(d).trim() }));
  });
}

function tempLock(t) {
  if (process.platform === 'win32') return `\\\\.\\pipe\\agent-tool-test-${process.pid}-${Date.now()}`;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-tool-lock-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return path.join(dir, 'l.sock');
}

test('acquireLauncherLock takes over from a launcher whose app was closed', async (t) => {
  const lockPath = tempLock(t);
  const { child, out } = await spawnHolder(lockPath, true);
  t.after(() => child.kill());
  assert.equal(out, 'held');
  const lock = await acquireLauncherLock({ lockPath, isUp: async () => false, waitMs: 50, maxWaitMs: 15000 });
  assert.equal(lock.acquired, true);
  assert.equal(lock.up, false, 'caller must start the app');
  await new Promise((r) => lock.server.close(r));
});

test('acquireLauncherLock defers to a live app, waits out a starting one, and gives up at the deadline', async (t) => {
  const lockPath = tempLock(t);
  const { child } = await spawnHolder(lockPath, false);
  t.after(() => child.kill());
  const live = await acquireLauncherLock({ lockPath, isUp: async () => true, waitMs: 20 });
  assert.deepEqual([live.acquired, live.up], [false, true]);

  let calls = 0;
  const starting = await acquireLauncherLock({ lockPath, isUp: async () => ++calls > 2, waitMs: 20 });
  assert.deepEqual([starting.acquired, starting.up, calls], [false, true, 3]);

  const stuck = await acquireLauncherLock({ lockPath, isUp: async () => false, waitMs: 20, maxWaitMs: 100 });
  assert.deepEqual([stuck.acquired, stuck.up], [false, false]);
});

test('createSkillsBridge ignores update requests without an available update or inside the cooldown', async () => {
  let status = 'up_to_date';
  let clock = 0;
  const actions = [];
  const updater = {
    async checkUpdate() {},
    async handleAction(a) { actions.push(a); },
    getSnapshot: () => ({ supported: true, status }),
  };
  const bridge = createSkillsBridge({
    updater,
    now: () => clock,
    ensureOwner: () => {},
    evaluate: async () => true,
    evalValue: async () => 'update',
  });
  const step = (tick) => bridge.step([{ id: 'p' }], { hasTarget: () => true, tick });

  await step(1);
  assert.deepEqual(actions, [], 'no update available');
  status = 'update_available';
  await step(2);
  await step(3);
  assert.deepEqual(actions, ['update'], 'second request is inside the cooldown');
  clock = 60000;
  await step(4);
  assert.equal(actions.length, 2);
});

test('createSkillsBridge re-pushes unchanged state every repushEveryTicks', async () => {
  let pushes = 0;
  const bridge = createSkillsBridge({
    updater: { async checkUpdate() {}, getSnapshot: () => ({ supported: true, status: 'up_to_date' }) },
    ensureOwner: () => {},
    evaluate: async () => { pushes++; return true; },
    evalValue: async () => '',
  });
  for (let tick = 1; tick <= 30; tick++) await bridge.step([{ id: 'p' }], { hasTarget: () => true, tick });
  assert.equal(pushes, 3, 'first push, tick 15, tick 30');
});

const refused = Object.assign(new TypeError('fetch failed'), { cause: { code: 'ECONNREFUSED' } });
const timedOut = Object.assign(new Error('timed out'), { name: 'TimeoutError' });

test('createAppMonitor yields only when the app is really gone', () => {
  let clock = 0;
  const make = () => {
    const app = createAppMonitor({ now: () => clock, handoffGraceMs: 10000 });
    const child = new EventEmitter();
    app.watch(child);
    return { app, child };
  };

  // Still starting: never yields, however long it takes.
  let { app, child } = make();
  for (let i = 0; i < 90; i++) assert.equal(app.onMiss(refused), false);
  assert.equal(app.shouldYield(), false);
  assert.equal(app.onMiss(refused), true, 'gives up after the first-start limit');

  // Closed after being seen; a hung app (timeout) is not closed.
  ({ app } = make());
  app.onUp();
  assert.equal(app.shouldYield(), false);
  app.onMiss(timedOut);
  assert.equal(app.shouldYield(), false);
  app.onMiss(refused);
  assert.equal(app.shouldYield(), true);
  app.onUp();
  assert.equal(app.shouldYield(), false);
  for (let i = 0; i < 10; i++) assert.equal(app.onMiss(refused), false);
  assert.equal(app.onMiss(refused), true);

  // Crash, kill and spawn failure yield at once.
  for (const ev of [['exit', 1, null], ['exit', null, 'SIGSEGV'], ['error', new Error('ENOENT')]]) {
    ({ app, child } = make());
    child.emit(...ev);
    app.onMiss(refused);
    assert.equal(app.shouldYield(), true, String(ev));
  }

  // Exit 0 = handed off to an instance without a debug port: yields after the grace period.
  ({ app, child } = make());
  child.emit('exit', 0, null);
  app.onMiss(refused);
  clock += 9999;
  assert.equal(app.shouldYield(), false);
  clock += 1;
  assert.equal(app.shouldYield(), true);

  // Attached to a frozen app: keeps the long limit while it hangs, yields once it is closed.
  const frozen = createAppMonitor();
  frozen.onAttach();
  for (let i = 0; i < 90; i++) assert.equal(frozen.onMiss(timedOut), false);
  assert.equal(frozen.shouldYield(), false);
  frozen.onMiss(refused);
  assert.equal(frozen.shouldYield(), true);

  // Same exit, but the app process exists: it is starting slowly, so wait (with an upper bound).
  clock = 0;
  const slow = createAppMonitor({ now: () => clock, handoffGraceMs: 10000, slowStartMs: 60000, isRunning: () => true });
  const wrapper = new EventEmitter();
  slow.watch(wrapper);
  wrapper.emit('exit', 0, null);
  slow.onMiss(refused);
  clock = 59999;
  assert.equal(slow.shouldYield(), false);
  clock = 60000;
  assert.equal(slow.shouldYield(), true);
});

test('stale lock takeover probes twice and never deletes a socket that replaced the stale one',
  { skip: process.platform === 'win32' && 'named pipes leave no stale file' }, async (t) => {
    const lockPath = tempLock(t);
    const makeStale = async () => {
      const { child } = await spawnHolder(lockPath, false);
      await new Promise((r) => { child.once('exit', r); child.kill('SIGKILL'); });
      assert.ok(fs.existsSync(lockPath));
    };

    await makeStale();
    let probes = 0;
    const second = await acquireInstanceLock({ lockPath, probe: async () => ++probes === 2 });
    assert.deepEqual([second.acquired, probes], [false, 2], 'alive on the second probe');

    let winner = null;
    const loser = await acquireInstanceLock({
      lockPath,
      probe: async () => {
        if (!winner) { fs.unlinkSync(lockPath); winner = await acquireInstanceLock({ lockPath }); }
        return false;
      },
    });
    assert.deepEqual([winner.acquired, loser.acquired], [true, false]);
    assert.ok(fs.existsSync(lockPath), 'the winner keeps its socket');
    await releaseLock(winner);
  });

test('isAppUp treats a hung port as up, a refused one as down, and rethrows an untrusted owner', async () => {
  const fail = (e) => async () => { throw e; };
  assert.equal(await isAppUp(async () => []), true);
  assert.equal(await isAppUp(fail(timedOut)), true);
  assert.equal(await isAppUp(fail(Object.assign(new Error(), { code: 'CDP_CHECK_TIMEOUT' }))), true);
  assert.equal(await isAppUp(fail(refused)), false);
  await assert.rejects(isAppUp(fail(Object.assign(new Error(), { code: 'UNTRUSTED_CDP' }))), { code: 'UNTRUSTED_CDP' });
});

test('releaseLock lets another launcher acquire the lock', async (t) => {
  const lockPath = tempLock(t);
  const first = await acquireInstanceLock({ lockPath });
  await releaseLock(first);
  const second = await acquireInstanceLock({ lockPath });
  assert.equal(second.acquired, true);
  assert.ok(second.server);
  await releaseLock(second);
  await releaseLock({ server: null });
});

test('createSkillsBridge rate-limits page-triggered check actions', async () => {
  let clock = 1000000;
  let action = 'check';
  const handled = [];
  const updater = {
    async checkUpdate() { return updater.getSnapshot(); },
    async handleAction(a) { handled.push(a); return updater.getSnapshot(); },
    getSnapshot: () => ({ supported: true, status: 'up_to_date', message: '' }),
  };
  const bridge = createSkillsBridge({
    updater, ensureOwner: () => {}, now: () => clock, checkCooldownMs: 60000,
    evaluate: async () => true,
    evalValue: async () => action,
  });
  const list = [{ id: 'p1' }];
  const hasTarget = () => true;
  await bridge.step(list, { hasTarget, tick: 1 });
  await bridge.step(list, { hasTarget, tick: 2 });
  assert.deepEqual(handled, ['check'], 'second check inside the cooldown must be ignored');
  clock += 60001;
  await bridge.step(list, { hasTarget, tick: 3 });
  assert.deepEqual(handled, ['check', 'check']);
});

test('lock socket lives in a private per-user directory, not the shared tmp root',
  { skip: (process.platform === 'win32' || typeof process.getuid !== 'function') && 'needs POSIX uid' }, (t) => {
    const uid = process.getuid();
    const base = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-tool-lockdir-'));
    t.after(() => fs.rmSync(base, { recursive: true, force: true }));
    // 沒有 XDG_RUNTIME_DIR：建立 0700 私有目錄
    const dir = privateLockDir(uid, {}, fs, base);
    assert.equal(dir, path.join(base, `agent-tool-${uid}`));
    assert.equal(fs.statSync(dir).mode & 0o777, 0o700);
    // 有可信的 XDG_RUNTIME_DIR 就用它
    const xdg = path.join(base, 'xdg');
    fs.mkdirSync(xdg, { mode: 0o700 });
    assert.equal(privateLockDir(uid, { XDG_RUNTIME_DIR: xdg }, fs, base), xdg);
    // 權限過寬的 XDG_RUNTIME_DIR 不採用
    const loose = path.join(base, 'loose');
    fs.mkdirSync(loose); fs.chmodSync(loose, 0o755);
    assert.equal(privateLockDir(uid, { XDG_RUNTIME_DIR: loose }, fs, base), dir);
    // 預先放好的符號連結、他人擁有、權限過寬的目錄都拒絕
    const evil = path.join(base, `agent-tool-${uid + 1}`);
    fs.mkdirSync(path.join(base, 'target'));
    fs.symlinkSync(path.join(base, 'target'), evil);
    assert.equal(privateLockDir(uid + 1, {}, fs, base), null);
    assert.equal(privateLockDir(uid, {}, { ...fs, lstatSync: (p) => ({ ...fs.lstatSync(p), uid: uid + 1 }), mkdirSync: fs.mkdirSync }, base), null);
    fs.chmodSync(dir, 0o755);
    assert.equal(privateLockDir(uid, {}, fs, base), null);
    // 預設路徑不會直接落在 tmp 根目錄的共用位置（除非私有目錄不可用才退回）
    const p = defaultLockPath('antigravity', 9339);
    assert.match(path.basename(p), /^agent-tool-antigravity-hud-(?:\d+-)?9339\.sock$/);
  });

test('createHudLoader prepends kit files and reloads when hud or kit mtime changes', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hud-kit-'));
  try {
    const hud = path.join(dir, 'hud.js');
    const kit = path.join(dir, 'kit.js');
    const write = (file, text, sec) => { fs.writeFileSync(file, text); fs.utimesSync(file, sec, sec); };
    write(kit, '/*kit-v1*/', 1000);
    write(hud, '/*hud-v1*/', 1000);
    const loader = createHudLoader(hud, () => '/*prefix*/', { kitPaths: [kit] });
    assert.equal(loader.load(), true);
    assert.equal(loader.get(), '/*prefix*/\n/*kit-v1*/\n/*hud-v1*/');
    assert.equal(loader.load(), false);
    write(kit, '/*kit-v2*/', 2000);
    assert.equal(loader.load(), true);
    assert.equal(loader.get(), '/*prefix*/\n/*kit-v2*/\n/*hud-v1*/');
    write(hud, '/*hud-v2*/', 3000);
    assert.equal(loader.load(), true);
    assert.equal(loader.get(), '/*prefix*/\n/*kit-v2*/\n/*hud-v2*/');
    // 共用檔暫時讀不到時沿用上一版，不注入缺少相依的 hud.js。
    fs.rmSync(kit);
    assert.equal(loader.load(), false);
    assert.equal(loader.get(), '/*prefix*/\n/*kit-v2*/\n/*hud-v2*/');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
