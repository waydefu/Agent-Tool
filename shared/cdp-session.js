'use strict';
// CDP WebSocket 小工具：evaluate / inject 都有逾時，且 socket 關閉或出錯時一定會結算，避免輪詢迴圈卡死。
const EVAL_TIMEOUT_MS = 10000;
const INJECT_SETTLE_MS = 800;

function evaluateTarget(target, expression, { returnByValue = false, timeoutMs = EVAL_TIMEOUT_MS, WebSocketImpl = globalThis.WebSocket } = {}) {
  const failVal = returnByValue ? null : false;
  return new Promise((resolve) => {
    let settled = false;
    let ws;
    let timer = null;
    const finish = (val) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try { ws && ws.close(); } catch {}
      resolve(val);
    };
    try { ws = new WebSocketImpl(target.webSocketDebuggerUrl); } catch { return resolve(failVal); }
    timer = setTimeout(() => finish(failVal), timeoutMs);
    ws.onopen = () => {
      try {
        const params = returnByValue ? { expression, returnByValue: true } : { expression };
        ws.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params }));
      } catch { finish(failVal); }
    };
    ws.onmessage = (e) => {
      if (!returnByValue) return finish(true);
      try {
        const msg = JSON.parse(e.data);
        if (msg.id === 1) finish(msg.result?.result?.value ?? null);
      } catch { finish(null); }
    };
    ws.onerror = () => finish(failVal);
    ws.onclose = () => finish(failVal);
  });
}

// 連線保持開著：addScriptToEvaluateOnNewDocument 只在連線存在時有效。
// 只有在 settle 時間後 socket 仍為開啟狀態才回傳 true；onClosed 於 socket 關閉時呼叫（用來移除 done 標記）。
function injectTarget(target, source, onClosed, { settleMs = INJECT_SETTLE_MS, timeoutMs = EVAL_TIMEOUT_MS, WebSocketImpl = globalThis.WebSocket } = {}) {
  return new Promise((resolve) => {
    let settled = false;
    let closed = false;
    let ws;
    let timer = null;
    const finish = (ok) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (!ok) { try { ws && ws.close(); } catch {} }
      resolve(ok);
    };
    try { ws = new WebSocketImpl(target.webSocketDebuggerUrl); } catch { return resolve(false); }
    timer = setTimeout(() => finish(false), timeoutMs);
    let id = 0;
    const send = (method, params) => ws.send(JSON.stringify({ id: ++id, method, params }));
    ws.onopen = () => {
      try {
        send('Page.addScriptToEvaluateOnNewDocument', { source });
        send('Runtime.evaluate', { expression: source });
      } catch { return finish(false); }
      clearTimeout(timer);
      timer = setTimeout(() => finish(!closed), settleMs);
    };
    ws.onclose = () => { closed = true; try { onClosed && onClosed(); } finally { finish(false); } };
    ws.onerror = () => finish(false);
  });
}

// 追蹤每個 target 的長連線與 addScriptToEvaluateOnNewDocument identifier，讓 hud.js 熱更新時連 reload 都會吃到新版。
function createTargetInjector({ log = () => {}, settleMs = INJECT_SETTLE_MS, timeoutMs = EVAL_TIMEOUT_MS, WebSocketImpl = globalThis.WebSocket } = {}) {
  const handles = new Map();

  function has(id) { return handles.has(id); }
  function sendOn(handle, method, params) {
    const id = ++handle.nextId;
    handle.ws.send(JSON.stringify({ id, method, params }));
    return id;
  }

  function inject(target, source) {
    return new Promise((resolve) => {
      let settled = false;
      let closed = false;
      let ws;
      let timer = null;
      const finish = (ok) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (!ok) { try { ws && ws.close(); } catch {} }
        resolve(ok);
      };
      try { ws = new WebSocketImpl(target.webSocketDebuggerUrl); } catch { return resolve(false); }
      const handle = { ws, scriptIdentifier: null, nextId: 0, addMsgId: null, pendingAddIds: new Set() };
      timer = setTimeout(() => finish(false), timeoutMs);
      ws.onopen = () => {
        if (closed) return finish(false);
        try {
          handle.addMsgId = sendOn(handle, 'Page.addScriptToEvaluateOnNewDocument', { source });
          handle.pendingAddIds.add(handle.addMsgId);
          sendOn(handle, 'Runtime.evaluate', { expression: source });
        } catch { return finish(false); }
        clearTimeout(timer);
        timer = setTimeout(() => {
          if (closed) return finish(false);
          handles.set(target.id, handle);
          finish(true);
        }, settleMs);
      };
      ws.onmessage = (e) => {
        try {
          const msg = JSON.parse(e.data);
          if (msg.id && handle.pendingAddIds.has(msg.id)) {
            handle.pendingAddIds.delete(msg.id);
            const id = msg.result?.identifier;
            if (id) {
              if (msg.id === handle.addMsgId) {
                handle.scriptIdentifier = id;
              } else {
                // Superseded by a newer reload() before this reply arrived: remove the stale script immediately.
                try { sendOn(handle, 'Page.removeScriptToEvaluateOnNewDocument', { identifier: id }); } catch {}
              }
            }
          }
        } catch {}
      };
      ws.onclose = () => {
        closed = true;
        if (handles.get(target.id) === handle) handles.delete(target.id);
        finish(false);
      };
      ws.onerror = () => {
        closed = true;
        if (handles.get(target.id) === handle) handles.delete(target.id);
        try { ws.close(); } catch {}
        finish(false);
      };
    });
  }

  function reload(target, source) {
    const handle = handles.get(target.id);
    if (!handle || !handle.ws) return false;
    if (typeof handle.ws.readyState === 'number' && handle.ws.readyState !== 1) {
      handles.delete(target.id);
      try { handle.ws.close(); } catch {}
      return false;
    }
    try {
      if (handle.scriptIdentifier) {
        sendOn(handle, 'Page.removeScriptToEvaluateOnNewDocument', { identifier: handle.scriptIdentifier });
        handle.scriptIdentifier = null;
      }
      handle.addMsgId = sendOn(handle, 'Page.addScriptToEvaluateOnNewDocument', { source });
      handle.pendingAddIds.add(handle.addMsgId);
      sendOn(handle, 'Runtime.evaluate', { expression: source });
      return true;
    } catch (e) {
      log(`hud reload failed: ${e?.message || 'unknown'}`);
      handles.delete(target.id);
      try { handle.ws.close(); } catch {}
      return false;
    }
  }

  return { has, inject, reload };
}

module.exports = { evaluateTarget, injectTarget, createTargetInjector, EVAL_TIMEOUT_MS, INJECT_SETTLE_MS };
