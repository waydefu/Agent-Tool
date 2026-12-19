'use strict';
const net = require('net');
const os = require('os');
const path = require('path');
const fs = require('fs');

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

function tryListenLock(sockPath, isWin = process.platform === 'win32') {
  return new Promise((resolve) => {
    const srv = net.createServer((s) => { try { s.end(); } catch {} });
    srv.unref();
    srv.once('error', (err) => resolve({ ok: false, err }));
    srv.listen(sockPath, () => {
      let ownIno = null;
      if (!isWin) {
        try { ownIno = fs.statSync(sockPath).ino; } catch {}
        const cleanup = () => {
          try {
            if (ownIno !== null && fs.statSync(sockPath).ino !== ownIno) return;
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

async function acquireInstanceLock({ name, port, lockPath, log = () => {}, isWin = process.platform === 'win32', probeTimeoutMs = 1500 } = {}) {
  const sockPath = lockPath || defaultLockPath(name, port);
  const first = await tryListenLock(sockPath, isWin);
  if (first.ok) return { acquired: true, server: first.srv, lockPath: sockPath };
  if (first.err?.code !== 'EADDRINUSE') {
    log(`single-instance lock skipped: ${first.err?.code || first.err?.message || 'unknown'}`);
    return { acquired: true, server: null, lockPath: sockPath };
  }
  if (isWin) return { acquired: false, server: null, lockPath: sockPath };
  if (await probeLock(sockPath, probeTimeoutMs)) return { acquired: false, server: null, lockPath: sockPath };
  try { fs.unlinkSync(sockPath); } catch {}
  const retry = await tryListenLock(sockPath, isWin);
  if (retry.ok) return { acquired: true, server: retry.srv, lockPath: sockPath };
  if (retry.err?.code === 'EADDRINUSE') return { acquired: false, server: null, lockPath: sockPath };
  log(`single-instance lock retry skipped: ${retry.err?.code || retry.err?.message || 'unknown'}`);
  return { acquired: true, server: null, lockPath: sockPath };
}

function createSkillsBridge({ updater, evaluate, evalValue, ensureOwner, log = () => {}, checkEveryTicks = 1800 } = {}) {
  let version = 1;
  let pushedVersion = 0;
  updater.checkUpdate().catch(() => {});

  return {
    markDirty() { version += 1; },
    onChange() { version += 1; },
    async step(list, { hasTarget, tick, enabled = true } = {}) {
      if (!enabled) return;
      if (tick > 0 && tick % checkEveryTicks === 0) updater.checkUpdate().catch(() => {});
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
  createSkillsBridge,
};
