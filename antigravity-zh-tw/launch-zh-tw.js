// 以繁體中文介面啟動 Antigravity（不修改 App 本身的檔案）。
// 原理：用本機除錯埠（只綁 127.0.0.1）啟動 Antigravity，再把 antigravity-zh 的
// DOM 翻譯引擎與 zh-TW 字典注入每個視窗。App 關閉後本程式自動結束。
// 用法：node launch-zh-tw.js
const { spawn, execFileSync } = require('child_process');
const net = require('net');
const path = require('path');
const fs = require('fs');
const { createOwnerGuard, procArgvs } = require('../shared/cdp-owner');
const { PYTHON, appArgs, localAppData } = require('../shared/app-launch');
const { evaluateTarget, createTargetInjector } = require('../shared/cdp-session');
const { resolveMacExe, macAppRunning, macDialog } = require('../shared/mac-app');
const { loadLocale, buildPreloadFragment } = require('./src/locale');
const { createSkillsUpdater } = require('../shared/skills-update');
const { createHudLoader, acquireLauncherLock, createAppMonitor, isAppUp, releaseLock, createSkillsBridge, createCacheRunner, listSources } = require('../shared/hud-launcher');

const CANDIDATE_PORTS = [9339, 9341, 9342, 9343, 9344, 9345];
const OWNER_TTL_MS = 300000;
let PORT = CANDIDATE_PORTS[0];
let ensureOwner = createOwnerGuard('antigravity', PORT, undefined, undefined, OWNER_TTL_MS);
const LANG = process.argv.includes('--lang=en') || process.env.AGENT_TOOL_LANG === 'en' ? 'en' : 'zh-TW';
const EXE = process.platform === 'win32'
  ? path.join(localAppData(), 'Programs', 'antigravity', 'Antigravity.exe')
  : process.platform === 'darwin' ? resolveMacExe('antigravity')
    : process.env.AGENT_TOOL_ANTIGRAVITY_EXE || 'antigravity';
const LOG = path.join(__dirname, 'launch-zh-tw.log');
const log = (m) => { try { fs.appendFileSync(LOG, `[${new Date().toISOString()}] ${m}\n`); } catch {} };

// 包成 IIFE，支援重複注入熱更新字典與規則（透過 engine 內的 window.__agObserver?.disconnect() 避免疊兩個 MutationObserver）。
const payloadZh = LANG === 'en' ? '' : `(() => {\n${buildPreloadFragment(loadLocale('zh-TW'))}\n})();`;

// 快取命中小面板（agy-cache-watch）。檔案不存在就只做繁中。
// 與本資料夾同層的 agy-cache-watch（本機在 ~/.gemini 下，repo 裡也是同層）。
const CACHE_DIR = path.join(__dirname, '..', 'agy-cache-watch');
const HUD = path.join(CACHE_DIR, 'hud.js');
const zhPayload = () => `window.__agentToolLang = ${JSON.stringify(LANG)};\n${payloadZh}`;
const hudLoader = createHudLoader(HUD, zhPayload, { kitPaths: [path.join(__dirname, '..', 'shared', 'hud-kit.js')] });
hudLoader.load();

const evaluate = evaluateTarget;
const evalValue = (target, expression) => evaluateTarget(target, expression, { returnByValue: true });

function cacheData() {
  return new Promise((resolve) => {
    require('child_process').execFile(PYTHON, ['-I', path.join(CACHE_DIR, 'agy_cache.py'), '--json'],
      { timeout: 20000, maxBuffer: 8 * 1024 * 1024, windowsHide: true }, (err, out) => resolve(err ? null : out.trim()));
  });
}

// 只有 Antigravity 對話資料庫有變動時才重跑 agy_cache.py。
const AGY_DIRS = ['antigravity', 'antigravity-cli'].map((d) => path.join(require('os').homedir(), '.gemini', d, 'conversations'));
const cacheRunner = createCacheRunner({
  run: cacheData,
  sources: () => AGY_DIRS.flatMap((d) => listSources(d, (n) => /\.db(-wal)?$/.test(n))),
});

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function targets(port = PORT, guard = ensureOwner) {
  const res = await fetch(`http://127.0.0.1:${port}/json/list`, { signal: AbortSignal.timeout(3000) });
  if (!res.ok) { const e = new Error('Unrecognized CDP HTTP endpoint'); e.code = 'UNTRUSTED_CDP'; throw e; }
  guard();
  const list = await res.json();
  if (!Array.isArray(list)) { const e = new Error('Invalid CDP target list'); e.code = 'UNTRUSTED_CDP'; throw e; }
  return list;
}

function isPortFree(port) {
  return new Promise((resolve) => {
    const srv = net.createServer();
    srv.unref();
    srv.once('error', () => resolve(false));
    srv.listen(port, '127.0.0.1', () => srv.close(() => resolve(true)));
  });
}

async function pickPort() {
  for (const p of CANDIDATE_PORTS) {
    const g = createOwnerGuard('antigravity', p, undefined, undefined, OWNER_TTL_MS);
    try {
      await targets(p, g);
      PORT = p;
      ensureOwner = g;
      return { up: true };
    } catch (e) {
      // 擁有者檢查逾時：埠有回應，交給主迴圈重試，不要當成沒有除錯埠而重複啟動 App。
      if (e.code === 'CDP_CHECK_TIMEOUT') { PORT = p; ensureOwner = g; return { up: true }; }
    }
  }
  for (const p of CANDIDATE_PORTS) {
    if (await isPortFree(p)) {
      PORT = p;
      ensureOwner = createOwnerGuard('antigravity', p, undefined, undefined, OWNER_TTL_MS);
      return { up: false };
    }
  }
  return { up: false };
}

function isLocalDebugSocket(wsUrl) {
  try {
    const u = new URL(wsUrl);
    return u.protocol === 'ws:' && (u.hostname === '127.0.0.1' || u.hostname === 'localhost') &&
      u.port === String(PORT) && !u.username && !u.password && /^\/devtools\/page\/[A-Za-z0-9-]+$/.test(u.pathname);
  } catch { return false; }
}

function isAntigravityPage(t) {
  if (t.type !== 'page' || !isLocalDebugSocket(t.webSocketDebuggerUrl)) return false;
  try {
    const u = new URL(t.url || '');
    if (u.protocol === 'antigravity:' || u.protocol === 'agy:') return true;
    if (u.protocol === 'app:') return !u.hostname || u.hostname === 'antigravity';
    if (u.protocol === 'file:') return /\/antigravity(?:\.app)?\//i.test(u.pathname);
    return (u.protocol === 'http:' || u.protocol === 'https:') &&
      (u.hostname === 'localhost' || u.hostname === '127.0.0.1');
  } catch { return false; }
}

// App 主行程是否還在（Antigravity 2.42 起執行檔改名 antigravity-app）；偵測不到一律回傳 false，維持原本行為。
function isAntigravityRunning() {
  try {
    if (process.platform === 'darwin') return !!EXE && macAppRunning(EXE);
    if (process.platform === 'win32') {
      const out = execFileSync('tasklist', ['/FI', 'IMAGENAME eq Antigravity.exe', '/NH'], { encoding: 'utf8', windowsHide: true });
      return /Antigravity\.exe/i.test(out);
    }
    return procArgvs().some((a) => /^antigravity(-app)?$/.test(path.basename(a[0] || '')) && !a.some((x) => x.startsWith('--type=')));
  } catch { return false; }
}

const injector = createTargetInjector({ log });

(async () => {
  let { up } = await pickPort();
  const app = createAppMonitor({ isRunning: isAntigravityRunning });
  const lockOpts = {
    name: 'antigravity',
    port: PORT,
    log,
    isUp: () => isAppUp(targets).catch(() => { log('refused untrusted CDP listener'); process.exit(1); }),
    onYieldRequest: () => { if (app.shouldYield()) { log('app is closed; yielding to a new launcher'); process.exit(0); } },
  };
  const lock = await acquireLauncherLock(lockOpts);
  if (!lock.acquired) {
    log('another launcher instance is already running; exiting');
    process.exit(0);
  }
  up = lock.up;
  if (!up) {
    if (!EXE) {
      log('Antigravity.app not found in /Applications or ~/Applications; set AGENT_TOOL_ANTIGRAVITY_EXE');
      await releaseLock(lock);
      macDialog('Antigravity', LANG === 'en'
        ? 'Antigravity.app was not found in /Applications or ~/Applications. Move it there, or set AGENT_TOOL_ANTIGRAVITY_EXE.'
        : '在 /Applications 或 ~/Applications 找不到 Antigravity.app。請把 App 移到那裡，或設定 AGENT_TOOL_ANTIGRAVITY_EXE。');
      process.exit(1);
    }
    log(`starting Antigravity with debug port ${PORT}`);
    try {
      const child = spawn(EXE, [`--remote-debugging-port=${PORT}`, '--remote-debugging-address=127.0.0.1', ...appArgs()], { detached: true, stdio: 'ignore' });
      child.on('error', (e) => { log('Antigravity launch failed: ' + String(e.code || 'unknown')); process.exit(1); });
      app.watch(child);
      child.unref();
    } catch (e) {
      log('Antigravity launch failed: ' + String(e.code || 'unknown'));
      process.exit(1);
    }
  }
  if (up) app.onAttach();
  let tick = 0;
  let skillsBridge = null;
  const skillsUpdater = createSkillsUpdater({ onChange: () => { if (skillsBridge) skillsBridge.onChange(); } });
  skillsBridge = createSkillsBridge({ updater: skillsUpdater, evaluate, evalValue, ensureOwner, log });
  for (;;) {
    try {
      const list = await targets();
      if (!list.length) ensureOwner.invalidate();
      app.onUp();
      const hudChanged = hudLoader.load();
      const hud = hudLoader.get();
      const injectPayload = hud || zhPayload();
      let newlyInjected = false;
      for (const t of list) {
        if (injector.has(t.id) || !isAntigravityPage(t)) continue;
        ensureOwner();
        if (await injector.inject(t, injectPayload)) { newlyInjected = true; skillsBridge.markDirty(); log('injected approved app target'); }
      }
      if (hudChanged) {
        ensureOwner();
        for (const t of list) {
          if (injector.has(t.id) && isAntigravityPage(t) && injector.reload(t, injectPayload)) {
            skillsBridge.markDirty();
            log(hud ? 'reloaded updated hud.js into app target' : 'reloaded zh-TW payload without hud.js');
          }
        }
      }
      await skillsBridge.step(list, {
        hasTarget: (t) => injector.has(t.id) && isAntigravityPage(t),
        tick,
        enabled: !!hud,
      });
      // 每 30 秒（第一次立即）更新快取命中面板。
      const shouldPushCache = hud && (newlyInjected || hudChanged || tick % 15 === 0);
      tick++;
      if (shouldPushCache) {
        const json = await cacheRunner.get();
        if (json) {
          ensureOwner();
          for (const t of list) if (injector.has(t.id) && isAntigravityPage(t)) await evaluate(t, `window.__agyCacheHud && window.__agyCacheHud(${json})`);
        }
      }
    } catch (e) {
      if (e.code === 'UNTRUSTED_CDP') { log('refused untrusted CDP listener'); process.exit(1); }
      if (e.code === 'CDP_CHECK_TIMEOUT') { log('CDP owner check timed out; retrying'); await sleep(2000); continue; }
      ensureOwner.invalidate();
      // 還沒啟動完成時最多等 3 分鐘；啟動過後連續 20 秒連不上就視為 App 已關閉。
      if (app.onMiss(e)) { log('exit'); process.exit(0); }
    }
    await sleep(2000);
  }
})();
