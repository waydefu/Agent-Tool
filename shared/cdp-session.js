'use strict';
// CDP WebSocket 小工具：evaluate / inject 都有逾時，且 socket 關閉或出錯時一定會結算，避免輪詢迴圈卡死。
const EVAL_TIMEOUT_MS = 10000;
const INJECT_SETTLE_MS = 800;

function evaluateTarget(target, expression, { timeoutMs = EVAL_TIMEOUT_MS, WebSocketImpl = globalThis.WebSocket } = {}) {
  return new Promise((resolve) => {
    let settled = false;
    let ws;
    let timer = null;
    const finish = (ok) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try { ws && ws.close(); } catch {}
      resolve(ok);
    };
    try { ws = new WebSocketImpl(target.webSocketDebuggerUrl); } catch { return resolve(false); }
    timer = setTimeout(() => finish(false), timeoutMs);
    ws.onopen = () => {
      try { ws.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression } })); } catch { finish(false); }
    };
    ws.onmessage = () => finish(true);
    ws.onerror = () => finish(false);
    ws.onclose = () => finish(false);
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

module.exports = { evaluateTarget, injectTarget, EVAL_TIMEOUT_MS, INJECT_SETTLE_MS };
