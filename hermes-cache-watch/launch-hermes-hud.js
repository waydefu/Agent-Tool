// 以本機除錯埠（只綁 127.0.0.1:9346）啟動 Hermes Desktop，並注入 GPT 額度圓環與 Hermes 快取面板（hud.js）。
// 不修改 App 本身的檔案。App 關閉後本程式自動結束。
// 用法：node launch-hermes-hud.js
const { spawn, execFileSync } = require('child_process');
const path = require('path');
const fs = require('fs');
const { createOwnerGuard, procArgvs } = require('../shared/cdp-owner');
const { PYTHON, appArgs, localAppData } = require('../shared/app-launch');
const { evaluateTarget, createTargetInjector } = require('../shared/cdp-session');
const { resolveMacExe, macAppRunning, macDialog } = require('../shared/mac-app');
const { queryQuota, createQuotaPoller } = require('./live-quota');
const { createSkillsUpdater } = require('../shared/skills-update');
const { createHudLoader, acquireLauncherLock, createAppMonitor, isAppUp, releaseLock, createSkillsBridge, createCacheRunner, listSources } = require('../shared/hud-launcher');

const PORT = 9346;
const OWNER_TTL_MS = 300000;
const ensureOwner = createOwnerGuard('hermes', PORT, undefined, undefined, OWNER_TTL_MS);
const LANG = process.argv.includes('--lang=en') || process.env.AGENT_TOOL_LANG === 'en' ? 'en' : 'zh-TW';
const IS_WIN = process.platform === 'win32';
const IS_MAC = process.platform === 'darwin';
const LOG = path.join(__dirname, 'launch-hermes-hud.log');
const log = (m) => { try { fs.appendFileSync(LOG, `[${new Date().toISOString()}] ${m}\n`); } catch {} };

const HUD = path.join(__dirname, 'hud.js');
const PY = path.join(__dirname, 'hermes_cache.py');
const hudLoader = createHudLoader(HUD, () => `window.__agentToolLang = ${JSON.stringify(LANG)};`, { kitPaths: [path.join(__dirname, '..', 'shared', 'hud-kit.js')] });
hudLoader.load();

function resolveExe() {
  if (IS_MAC) return resolveMacExe('hermes');
  if (!IS_WIN) {
    if (process.env.AGENT_TOOL_HERMES_EXE) return process.env.AGENT_TOOL_HERMES_EXE;
    const rel = '/usr/local/lib/hermes-agent/apps/desktop/release';
    const first = process.arch === 'arm64' ? 'linux-arm64-unpacked' : 'linux-unpacked';
    const second = first === 'linux-unpacked' ? 'linux-arm64-unpacked' : 'linux-unpacked';
    for (const d of [first, second]) { const p = `${rel}/${d}/Hermes`; if (fs.existsSync(p)) return p; }
    return `${rel}/${first}/Hermes`;
  }
  return process.env.AGENT_TOOL_HERMES_EXE || path.join(localAppData(), 'Programs', 'Hermes', 'Hermes.exe');
}

function isHermesRunning() {
  if (IS_MAC) return macAppRunning(resolveExe());
  if (!IS_WIN) {
    return procArgvs().some((a) => path.basename(a[0] || '') === 'Hermes' && !a.some((x) => x.startsWith('--type=')));
  }
  try {
    const out = execFileSync('tasklist', ['/FI', 'IMAGENAME eq Hermes.exe', '/NH'], { encoding: 'utf8', windowsHide: true });
    return /Hermes\.exe/i.test(out);
  } catch {
    return false;
  }
}

function warnAlreadyRunning() {
  const msg = LANG === 'en'
    ? `Hermes is already running without debugging port ${PORT}, so the usage HUD cannot attach. Close Hermes, then start it again from this launcher.`
    : `Hermes 已經在執行，但沒有開啟除錯埠 ${PORT}，額度與快取面板無法掛上。請先關閉 Hermes，再從這個捷徑重新開啟。`;
  if (IS_MAC) {
    macDialog('Hermes HUD', msg);
  } else if (!IS_WIN) {
    try { execFileSync('zenity', ['--info', '--no-wrap', '--title=Hermes HUD', `--text=${msg}`]); } catch {}
  } else {
    log(msg);
  }
}

const evaluate = evaluateTarget;
const evalValue = (target, expression) => evaluateTarget(target, expression, { returnByValue: true });

function cacheData() {
  return new Promise((resolve) => {
    require('child_process').execFile(PYTHON, ['-I', PY, '--json', '--no-codex-quota'],
      { timeout: 20000, maxBuffer: 8 * 1024 * 1024, windowsHide: true }, (err, out) => resolve(err ? null : out.trim()));
  });
}

// 只有 Hermes 資料庫有變動時才重跑 hermes_cache.py。
const HERMES_DB = path.join(require('os').homedir(), '.hermes', 'state.db');
const cacheRunner = createCacheRunner({
  run: cacheData,
  sources: () => [HERMES_DB, `${HERMES_DB}-wal`],
});

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function targets() {
  const res = await fetch(`http://127.0.0.1:${PORT}/json/list`, { signal: AbortSignal.timeout(3000) });
  if (!res.ok) { const e = new Error('Unrecognized CDP HTTP endpoint'); e.code = 'UNTRUSTED_CDP'; throw e; }
  ensureOwner();
  const list = await res.json();
  if (!Array.isArray(list)) { const e = new Error('Invalid CDP target list'); e.code = 'UNTRUSTED_CDP'; throw e; }
  return list;
}

const injector = createTargetInjector({ log });

function isMainPage(t) {
  if (t.type !== 'page' || !t.webSocketDebuggerUrl) return false;
  try {
    const ws = new URL(t.webSocketDebuggerUrl);
    if (ws.protocol !== 'ws:' || !['127.0.0.1', 'localhost'].includes(ws.hostname) || ws.port !== String(PORT) ||
        ws.username || ws.password || !/^\/devtools\/page\/[A-Za-z0-9-]+$/.test(ws.pathname)) return false;
    const u = new URL(t.url || '');
    if (u.protocol === 'hermes:') return true;
    if (u.protocol === 'file:') return /\/(?:hermes-agent\/apps\/desktop|Hermes(?:\.app)?)\//i.test(u.pathname) && /\/index\.html$/i.test(u.pathname);
    return (u.protocol === 'http:' || u.protocol === 'https:') && ['localhost', '127.0.0.1'].includes(u.hostname);
  } catch { return false; }
}

(async () => {
  let up = false;
  const app = createAppMonitor({ isRunning: isHermesRunning });
  let initialList = [];
  // 擁有者檢查逾時不代表沒有除錯埠：重試幾次，仍逾時就視為已啟動，交給主迴圈繼續重試，不提示重啟。
  for (let attempt = 0; attempt < 3 && !up; attempt++) {
    try { initialList = await targets(); up = true; } catch (e) {
      if (e.code === 'UNTRUSTED_CDP') { log('refused untrusted CDP listener'); process.exit(1); }
      if (e.code !== 'CDP_CHECK_TIMEOUT') break;
      log('CDP owner check timed out at startup; retrying');
      if (attempt === 2) up = true; else await sleep(2000);
    }
  }
  if (up) {
    const main = initialList.find((t) => isMainPage(t) && t.id);
    if (main) {
      try {
        ensureOwner();
        await fetch(`http://127.0.0.1:${PORT}/json/activate/${encodeURIComponent(main.id)}`, { signal: AbortSignal.timeout(2500) });
      } catch {}
    }
  }
  const lockOpts = {
    name: 'hermes',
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
    if (isHermesRunning()) {
      log(`Hermes is already running without debug port ${PORT}`);
      await releaseLock(lock); // 提示框會卡住整個程式，先放開鎖。
      warnAlreadyRunning();
      process.exit(0);
    }
    const exe = resolveExe();
    if (IS_MAC && !exe) {
      log('Hermes.app not found in /Applications or ~/Applications; set AGENT_TOOL_HERMES_EXE');
      await releaseLock(lock);
      macDialog('Hermes HUD', LANG === 'en'
        ? 'Hermes.app was not found in /Applications or ~/Applications. Move it there, or set AGENT_TOOL_HERMES_EXE.'
        : '在 /Applications 或 ~/Applications 找不到 Hermes.app。請把 App 移到那裡，或設定 AGENT_TOOL_HERMES_EXE。');
      process.exit(1);
    }
    log(`starting Hermes with local debug port ${PORT}`);
    try {
      const child = spawn(exe, [`--remote-debugging-port=${PORT}`, '--remote-debugging-address=127.0.0.1', ...appArgs()], { detached: true, stdio: 'ignore', windowsHide: false });
      child.on('error', (err) => log(`spawn error: ${err.message}`));
      app.watch(child);
      child.unref();
    } catch (err) {
      log(`spawn throw: ${err.message}`);
      process.exit(1);
    }
  }

  if (up) app.onAttach();
  let tick = 0;
  let lastCache = null, lastQuota = null;
  let skillsBridge = null;
  const skillsUpdater = createSkillsUpdater({ onChange: () => { if (skillsBridge) skillsBridge.onChange(); } });
  skillsBridge = createSkillsBridge({ updater: skillsUpdater, evaluate, evalValue, ensureOwner, log });
  // App 內附的 codex CLI：Linux .deb 與 macOS ChatGPT.app／Codex.app；找不到就用 PATH。
  const bundledCodex = ['/usr/lib/chatgpt/resources/codex', '/Applications/ChatGPT.app/Contents/Resources/codex', '/Applications/Codex.app/Contents/Resources/codex'].find((p) => !IS_WIN && fs.existsSync(p));
  const codex = bundledCodex || (IS_WIN ? 'codex.exe' : 'codex');
  const quotaPoller = createQuotaPoller(() => queryQuota(codex));
  for (;;) {
    try {
      const list = await targets();
      if (!list.length) ensureOwner.invalidate();
      app.onUp();
      const hudChanged = hudLoader.load();
      const hud = hudLoader.get();
      let newlyInjected = false;
      if (hud) {
        for (const t of list) {
          if (!isMainPage(t) || injector.has(t.id)) continue;
          ensureOwner();
          if (await injector.inject(t, hud)) {
            newlyInjected = true;
            skillsBridge.markDirty();
            log('injected approved Hermes target');
          }
        }
      }
      if (hud && hudChanged) {
        ensureOwner();
        for (const t of list) {
          if (injector.has(t.id) && isMainPage(t) && injector.reload(t, hud)) {
            skillsBridge.markDirty();
            log('reloaded updated hud.js into Hermes target');
          }
        }
      }
      await skillsBridge.step(list, {
        hasTarget: (t) => injector.has(t.id) && isMainPage(t),
        tick,
        enabled: !!hud,
      });
      const quota = await quotaPoller.refresh();
      const quotaChanged = quota !== lastQuota;
      if (quotaChanged && quota.quotaStatus !== 'fresh') log('Codex quota unavailable; check Codex installation and sign-in; retry scheduled');
      lastQuota = quota;
      let cacheUpdated = false;
      const shouldRefreshCache = hud && (newlyInjected || hudChanged || tick % 15 === 0);
      tick++;
      if (shouldRefreshCache) {
        const json = await cacheRunner.get();
        if (json) {
          try { lastCache = JSON.parse(json); cacheUpdated = true; } catch { log('invalid Hermes cache data'); }
        } else log('Hermes cache data unavailable');
      }
      if (quotaChanged || newlyInjected || hudChanged || cacheUpdated) {
        ensureOwner();
        // 快取資料不可用時仍推送額度；HUD 對空的 models / recent 會顯示「無資料」。
        const json = JSON.stringify({ ...(lastCache || { models: [], recent: [] }), ...quota });
        for (const t of list) {
          if (injector.has(t.id) && isMainPage(t)) {
            await evaluate(t, `window.__hermesCacheHud && window.__hermesCacheHud(${json})`);
          }
        }
      }
    } catch (e) {
      if (e.code === 'UNTRUSTED_CDP') { log('refused untrusted CDP listener'); process.exit(1); }
      if (e.code === 'CDP_CHECK_TIMEOUT') { log('CDP owner check timed out; retrying'); await sleep(2000); continue; }
      ensureOwner.invalidate();
      if (app.onMiss(e)) {
        log('exit');
        process.exit(0);
      }
    }
    await sleep(2000);
  }
})();
