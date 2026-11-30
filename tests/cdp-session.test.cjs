'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { evaluateTarget, injectTarget } = require('../shared/cdp-session');
const { createOwnerGuard } = require('../shared/cdp-owner');

function fakeWs(script) {
  return class FakeWs {
    constructor() { this.sent = []; this.closed = false; setImmediate(() => script(this)); }
    send(m) { this.sent.push(m); }
    close() { this.closed = true; }
  };
}
const target = { id: 't', webSocketDebuggerUrl: 'ws://127.0.0.1:1/devtools/page/1' };

test('evaluate times out and closes the socket when no reply arrives', async () => {
  let inst;
  const W = fakeWs((w) => { inst = w; w.onopen(); });
  assert.equal(await evaluateTarget(target, '1', { timeoutMs: 20, WebSocketImpl: W }), false);
  assert.equal(inst.closed, true);
});

test('evaluate resolves false when the socket closes without reply', async () => {
  const W = fakeWs((w) => w.onclose());
  assert.equal(await evaluateTarget(target, '1', { timeoutMs: 5000, WebSocketImpl: W }), false);
});

test('evaluate resolves true on reply', async () => {
  const W = fakeWs((w) => { w.onopen(); w.onmessage({}); });
  assert.equal(await evaluateTarget(target, '1', { WebSocketImpl: W }), true);
});

test('inject resolves false and clears done when the socket closes early', async () => {
  const done = new Set(['t']);
  const W = fakeWs((w) => { w.onopen(); w.onclose(); });
  const ok = await injectTarget(target, 'x', () => done.delete('t'), { settleMs: 20, WebSocketImpl: W });
  assert.equal(ok, false);
  assert.equal(done.has('t'), false);
});

test('inject resolves true when the socket stays open', async () => {
  let inst;
  const W = fakeWs((w) => { inst = w; w.onopen(); });
  assert.equal(await injectTarget(target, 'x', () => {}, { settleMs: 20, WebSocketImpl: W }), true);
  assert.equal(inst.sent.length, 2);
  assert.equal(inst.closed, false);
});

test('owner guard invalidate forces a fresh check', () => {
  let calls = 0, now = 0;
  const g = createOwnerGuard('hermes', 9346, undefined, () => now, 300000, 'linux', () => {
    calls++;
    return [['Hermes', '--remote-debugging-port=9346', '--remote-debugging-address=127.0.0.1']];
  });
  g(); g();
  assert.equal(calls, 1);
  g.invalidate();
  g();
  assert.equal(calls, 2);
});
