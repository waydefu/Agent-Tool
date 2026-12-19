'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');
const { evaluateTarget, createTargetInjector } = require('../shared/cdp-session');
const { createHudLoader, createSkillsBridge, acquireInstanceLock } = require('../shared/hud-launcher');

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
