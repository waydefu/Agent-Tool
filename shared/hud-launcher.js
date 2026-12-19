'use strict';
const net = require('net');
const os = require('os');
const path = require('path');
const fs = require('fs');

const YIELD_REQUEST = 'yield';

function createHudLoader(hudPath, buildPrefix = () => '') {
  let mtime = -1;
  let source = '';
  return {
    get() { return source; },
    load() {
      try {
        if (!fs.existsSync(hudPath)) {
          if (mtime === -1 && source === '') return false;
          mtime = -1;
          source = '';
          return true;
        }
        const mt = fs.statSync(hudPath).mtimeMs;
        if (mt === mtime) return false;
        const nextSource = `${buildPrefix()}\n${fs.readFileSync(hudPath, 'utf8')}`;
        mtime = mt;
        source = nextSource;
        return true;
      } catch {
        return false;
      }
    },
  };
}

function defaultLockPath(name, port) {
  if (process.platform === 'win32') return `\\\\.\\pipe\\agent-tool-${name}-hud-${port}`;
  const uid = typeof process.getuid === 'function' ? process.getuid() : 'u';
  return path.join(os.tmpdir(), `agent-tool-${name}-hud-${uid}-${port}.sock`);
}

// inode + ctime：只比 inode 不夠，檔案系統可能把剛刪掉的 inode 立刻給新檔。
function lockIdentity(sockPath) {
  try { const s = fs.statSync(sockPath); return `${s.ino}:${s.ctimeMs}`; } catch { return null; }
}

function probeLock(sockPath, timeoutMs = 1500) {
  return new Promise((resolve) => {
    const client = net.connect(sockPath);
    let settled = false;
    const finish = (alive) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try { client.destroy(); } catch {}
      resolve(alive);
    };
    const timer = setTimeout(() => finish(true), timeoutMs);
    client.once('connect', () => finish(true));
    client.once('error', (err) => {
      const code = err && err.code;
      finish(!(code === 'ECONNREFUSED' || code === 'ENOENT' || code === 'ENOTSOCK'));
    });
  });
}

function tryListenLock(sockPath, isWin = process.platform === 'win32', onYieldRequest = null) {
  return new Promise((resolve) => {
    const srv = net.createServer((s) => {
      s.on('error', () => {});
      s.setTimeout(2000, () => s.destroy());
      s.once('data', (d) => {
        s.end();
        if (String(d).startsWith(YIELD_REQUEST) && onYieldRequest) onYieldRequest();
      });
    });
    srv.unref();
    srv.once('error', (err) => resolve({ ok: false, err }));
    srv.listen(sockPath, () => {
      let ownId = null;
      if (!isWin) {
        ownId = lockIdentity(sockPath);
        const cleanup = () => {
          try {
            if (ownId !== null && lockIdentity(sockPath) !== ownId) return;
            fs.unlinkSync(sockPath);
          } catch {}
        };
        process.once('exit', cleanup);
        const onSignal = (sig) => { cleanup(); process.exit(sig === 'SIGINT' ? 130 : 143); };
        process.once('SIGINT', onSignal);
        process.once('SIGTERM', onSignal);
      }
      resolve({ ok: true, srv });
    });
  });
}

async function acquireInstanceLock({ name, port, lockPath, log = () => {}, isWin = process.platform === 'win32', probeTimeoutMs = 1500, onYieldRequest = null } = {}) {
  const sockPath = lockPath || defaultLockPath(name, port);
  const first = await tryListenLock(sockPath, isWin, onYieldRequest);
  if (first.ok) return { acquired: true, server: first.srv, lockPath: sockPath };
  if (first.err?.code !== 'EADDRINUSE') {
    log(`single-instance lock skipped: ${first.err?.code || first.err?.message || 'unknown'}`);
    return { acquired: true, server: null, lockPath: sockPath };
  }
  if (isWin) return { acquired: false, server: null, lockPath: sockPath };
  const staleId = lockIdentity(sockPath);
  if (await probeLock(sockPath, probeTimeoutMs)) return { acquired: false, server: null, lockPath: sockPath };
  // 探測期間可能已有別人接手並建立新 socket；只刪剛才確認失效的那一個。
  try { if (lockIdentity(sockPath) === staleId) fs.unlinkSync(sockPath); } catch {}
  const retry = await tryListenLock(sockPath, isWin, onYieldRequest);
  if (retry.ok) return { acquired: true, server: retry.srv, lockPath: sockPath };
  if (retry.err?.code === 'EADDRINUSE') return { acquired: false, server: null, lockPath: sockPath };
  log(`single-instance lock retry skipped: ${retry.err?.code || retry.err?.message || 'unknown'}`);
  return { acquired: true, server: null, lockPath: sockPath };
}

function requestYield(sockPath) {
  return new Promise((resolve) => {
    const client = net.connect(sockPath);
    const done = () => { clearTimeout(timer); client.destroy(); resolve(); };
    const timer = setTimeout(done, 1500);
    client.once('connect', () => client.write(YIELD_REQUEST));
    client.once('error', done);
    client.once('close', done);
    client.resume();
  });
}

// 取得單例鎖。鎖被占用時：App 還活著就讓位給現有啟動器；App 已關閉則請舊啟動器讓出鎖，
// 等它結束後接手，否則使用者關掉 App 馬上重開會毫無反應。
// maxWaitMs 必須大於啟動器等待 App 首次啟動的上限（約 3 分鐘）。
async function acquireLauncherLock({ isUp, waitMs = 500, maxWaitMs = 240000, log = () => {}, ...lockOpts } = {}) {
  const deadline = Date.now() + maxWaitMs;
  let waited = false;
  for (;;) {
    const lock = await acquireInstanceLock({ ...lockOpts, log });
    if (lock.acquired) return { ...lock, up: await isUp() };
    if (await isUp()) return { ...lock, up: true };
    if (Date.now() >= deadline) {
      log('timed out waiting for the previous launcher to exit');
      return { ...lock, up: false };
    }
    if (!waited) { waited = true; log('app is closed but another launcher holds the lock; asking it to yield'); }
    await requestYield(lock.lockPath);
    await new Promise((r) => setTimeout(r, waitMs));
  }
}

function createSkillsBridge({ updater, evaluate, evalValue, ensureOwner, log = () => {}, checkEveryTicks = 1800, repushEveryTicks = 15, updateCooldownMs = 60000, now = Date.now } = {}) {
  let lastUpdateAt = -Infinity;
  let version = 1;
  let pushedVersion = 0;
  updater.checkUpdate().catch(() => {});

  return {
    markDirty() { version += 1; },
    onChange() { version += 1; },
    async step(list, { hasTarget, tick, enabled = true } = {}) {
      if (!enabled) return;
      if (tick > 0 && tick % checkEveryTicks === 0) updater.checkUpdate().catch(() => {});
      // 頁面重新載入後 HUD 會忘記狀態，而版號沒變；跟用量資料一樣定期重推。
      if (tick % repushEveryTicks === 0) version += 1;
      const targets = list.filter(hasTarget);
      if (version !== pushedVersion) {
        const pushVer = version;
        const snap = JSON.stringify(updater.getSnapshot());
        if (targets.length) ensureOwner();
        let allOk = true;
        for (const t of targets) {
          const ok = await evaluate(t, `window.__agentToolSkills && window.__agentToolSkills(${snap})`);
          if (!ok) allOk = false;
        }
        if (targets.length && allOk && pushVer > pushedVersion) pushedVersion = pushVer;
      }
      if (!targets.length || !updater.getSnapshot().supported) return;
      ensureOwner();
      for (const t of targets) {
        const act = await evalValue(t, '(()=>{const a=window.__agentToolSkillsAction;window.__agentToolSkillsAction=null;return a||"";})()');
        if (act === 'check' || act === 'update') {
          // 頁面全域變數不可信：只有確實有更新、且不在冷卻時間內，才執行安裝。
          if (act === 'update') {
            if (updater.getSnapshot().status !== 'update_available' || now() - lastUpdateAt < updateCooldownMs) {
              log('skills update request ignored: no update available or cooling down');
              version += 1;
              continue;
            }
            lastUpdateAt = now();
          }
          log(`skills action requested: ${act}`);
          updater.handleAction(act).catch(() => {});
        }
      }
    },
  };
}

module.exports = {
  createHudLoader,
  defaultLockPath,
  probeLock,
  acquireInstanceLock,
  acquireLauncherLock,
  createSkillsBridge,
};
