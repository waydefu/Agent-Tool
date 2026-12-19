'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');
const { evaluateTarget, createTargetInjector } = require('../shared/cdp-session');
const { createSkillsBridge, acquireInstanceLock } = require('../shared/hud-launcher');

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
