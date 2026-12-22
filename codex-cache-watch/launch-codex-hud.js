// 以本機除錯埠（只綁 127.0.0.1:9340）啟動 ChatGPT / Codex 桌面版，並注入快取命中、模型額度與上下文結構面板（hud.js）。
// 不修改 App 本身的檔案。App 關閉後本程式自動結束。
// 用法：node launch-codex-hud.js
const { spawn, execFileSync } = require('child_process');
const path = require('path');
const fs = require('fs');
const { createOwnerGuard, procArgvs } = require('../shared/cdp-owner');
const { PYTHON, appArgs } = require('../shared/app-launch');
const { evaluateTarget, createTargetInjector } = require('../shared/cdp-session');
const { resolveMacExe, macAppRunning, macQuitApp, macDialog, macConfirm } = require('../shared/mac-app');
const { createSkillsUpdater } = require('../shared/skills-update');
const { createHudLoader, acquireLauncherLock, createAppMonitor, isAppUp, releaseLock, createSkillsBridge, createCacheRunner, listSources } = require('../shared/hud-launcher');

const PORT = 9340;
const OWNER_TTL_MS = 300000;
const ensureOwner = createOwnerGuard('codex', PORT, undefined, undefined, OWNER_TTL_MS);
const LANG = process.argv.includes('--lang=en') || process.env.AGENT_TOOL_LANG === 'en' ? 'en' : 'zh-TW';
process.env.AGENT_TOOL_LANG = LANG; // Pass language to the PowerShell restart helper.
const IS_WIN = process.platform === 'win32';
const IS_MAC = process.platform === 'darwin';
const ALIAS = IS_WIN && process.env.LOCALAPPDATA ? path.join(process.env.LOCALAPPDATA, 'Microsoft', 'WindowsApps', 'chatgpt-desktop.exe') : '';
const LOG = path.join(__dirname, 'launch-codex-hud.log');
const log = (m) => { try { fs.appendFileSync(LOG, `[${new Date().toISOString()}] ${m}\n`); } catch {} };

const HUD = path.join(__dirname, 'hud.js');
const PY = path.join(__dirname, 'codex_cache.py');
const hudLoader = createHudLoader(HUD, () => `window.__agentToolLang = ${JSON.stringify(LANG)};`, { kitPaths: [path.join(__dirname, '..', 'shared', 'hud-kit.js')] });
hudLoader.load();

// 依資料夾名稱中的版本號（如 OpenAI.Codex_26.1.10_x64__xxx）做數值比較，而非字串排序。
function compareVersionDirs(a, b) {
  const ver = (d) => (/_(\d+(?:\.\d+)*)_/.exec(d) || [, ''])[1].split('.').filter(Boolean).map(Number);
  const x = ver(a), y = ver(b);
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const d = (x[i] || 0) - (y[i] || 0);
    if (d) return d;
  }
  return a < b ? -1 : a > b ? 1 : 0;
}

function resolveExe() {
  if (IS_MAC) return resolveMacExe('codex');
  if (!IS_WIN) return process.env.AGENT_TOOL_CHATGPT_EXE || '/usr/bin/chatgpt';
  // Windows Store AppExecutionAlias (chatgpt-desktop.exe) 是特殊的 reparse point：
  // fs.existsSync 會回傳 false，必須用 fs.lstatSync 檢查，且不能直接 spawn WindowsApps 內的 ChatGPT.exe（會被 Windows 拒絕存取 EACCES）。
  if (ALIAS) { try { fs.lstatSync(ALIAS); return ALIAS; } catch {} }
  try {
    const base = 'C:\\Program Files\\WindowsApps';
    const dirs = fs.readdirSync(base).filter((d) => d.startsWith('OpenAI.Codex_') && d.includes('_x64__')).sort(compareVersionDirs).reverse();
    if (dirs.length) return path.join(base, dirs[0], 'app', 'ChatGPT.exe');
  } catch {}
  return ALIAS;
}

function isChatGptRunning() {
  if (IS_MAC) return macAppRunning(resolveExe());
  if (!IS_WIN) {
    return procArgvs().some((a) => path.basename(a[0] || '') === 'ChatGPT' && !a.some((x) => x.startsWith('--type=')));
  }
  try {
    const out = execFileSync('tasklist', ['/FI', 'IMAGENAME eq ChatGPT.exe', '/NH'], { encoding: 'utf8', windowsHide: true });
    return /ChatGPT\.exe/i.test(out);
  } catch {
    return false;
  }
}

function bringExistingToFrontAndWarn() {
  if (IS_MAC) {
    // macOS：先問過使用者才重啟；同意後由主流程以 macQuitApp 請 App 自行結束（等同 ⌘Q，不強制終止）。
    return LANG === 'en'
      ? macConfirm('ChatGPT / Codex HUD', 'ChatGPT / Codex is already running without debugging port 9340, so the usage HUD cannot attach.\n\nRestart ChatGPT now? Codex tasks that are still running will be interrupted.', 'Restart', 'Cancel')
      : macConfirm('ChatGPT / Codex HUD', 'ChatGPT / Codex 已經在執行，但沒有開啟除錯埠 9340，面板無法掛上。\n\n要現在重新啟動 ChatGPT 嗎？還在執行中的 Codex 任務會被中斷。', '重新啟動', '取消');
  }
  if (!IS_WIN) {
    // Linux 沒有 SafeClose：不替使用者關閉 ChatGPT，只提示先自行關閉再重開。
    const msg = LANG === 'en'
      ? 'ChatGPT / Codex is already running without debugging port 9340, so the usage HUD cannot attach. Close ChatGPT, then start it again from this launcher.'
      : 'ChatGPT / Codex 已經在執行，但沒有開啟除錯埠 9340，面板無法掛上。請先關閉 ChatGPT，再從這個捷徑重新開啟。';
    try { execFileSync('zenity', ['--info', '--no-wrap', '--title=ChatGPT / Codex HUD', `--text=${msg}`]); } catch {}
    return false;
  }
  // 若舊的 ChatGPT 已經在沒有除錯埠（9340）的狀態下執行，先把視窗喚醒到最前面，並彈出提示詢問是否自動安全重啟以掛載面板。
  const ps = LANG === 'en' ? `
Add-Type -AssemblyName System.Windows.Forms
$ans = [System.Windows.Forms.MessageBox]::Show(
  "ChatGPT / Codex is already running without debugging port 9340. The usage HUD cannot attach to that window." + [Environment]::NewLine + [Environment]::NewLine +
  "Yes: check for active work, then safely restart ChatGPT with the HUD enabled." + [Environment]::NewLine +
  "No: keep the current session and bring its window to the foreground.",
  "ChatGPT / Codex Usage HUD",
  [System.Windows.Forms.MessageBoxButtons]::YesNo,
  [System.Windows.Forms.MessageBoxIcon]::Information
)
if ($ans -eq [System.Windows.Forms.DialogResult]::Yes) {
  Write-Output "RESTART"
} else {
  Start-Process explorer.exe "shell:AppsFolder\\OpenAI.Codex_2p2nqsd0c76g0!App"
  Write-Output "ACTIVATE"
}
` : `
Add-Type -AssemblyName System.Windows.Forms
$ans = [System.Windows.Forms.MessageBox]::Show(
  "偵測到 ChatGPT / Codex 已經在背景執行（舊視窗未開啟除錯埠 9340，無法直接掛載右上角快取與額度面板）。" + [Environment]::NewLine + [Environment]::NewLine +
  "・按「是 (Yes)」：自動執行安全檢查並重啟 ChatGPT（掛載額度圓環與快取面板）" + [Environment]::NewLine +
  "・按「否 (No)」：只喚醒目前已經開著的 ChatGPT 視窗",
  "ChatGPT / Codex 快取與額度面板啟動器",
  [System.Windows.Forms.MessageBoxButtons]::YesNo,
  [System.Windows.Forms.MessageBoxIcon]::Information
)
if ($ans -eq [System.Windows.Forms.DialogResult]::Yes) {
  Write-Output "RESTART"
} else {
  Start-Process explorer.exe "shell:AppsFolder\\OpenAI.Codex_2p2nqsd0c76g0!App"
  Write-Output "ACTIVATE"
}
`;
  try {
    const res = execFileSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', ps], { encoding: 'utf8', windowsHide: true }).trim();
    return res === 'RESTART';
  } catch {
    return false;
  }
}

const evaluate = evaluateTarget;
const evalValue = (target, expression) => evaluateTarget(target, expression, { returnByValue: true });

function cacheData() {
  return new Promise((resolve) => {
    require('child_process').execFile(PYTHON, ['-I', PY, '--json'],
      { timeout: 20000, maxBuffer: 8 * 1024 * 1024, windowsHide: true }, (err, out) => resolve(err ? null : out.trim()));
  });
}

// 只有 Codex 狀態資料庫有變動時才重跑 codex_cache.py（對話進行中 Codex 會更新 threads 表）。
const CODEX_DIR = process.env.CODEX_HOME || path.join(require('os').homedir(), '.codex');
const cacheRunner = createCacheRunner({
  run: cacheData,
  sources: () => ['state_5.sqlite', 'state_5.sqlite-wal', 'thread_history_1.sqlite', 'thread_history_1.sqlite-wal'].map((n) => path.join(CODEX_DIR, n)),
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
    if (u.pathname.includes('avatar-overlay') || u.search.includes('avatar-overlay')) return false;
    if (u.protocol === 'app:') return !u.hostname || ['chatgpt', 'codex', '-'].includes(u.hostname);
    if (u.protocol === 'file:') return /\/(?:OpenAI\.Codex_[^/]+|OpenAI\/Codex|ChatGPT|(?:Codex|ChatGPT)\.app)\//i.test(u.pathname);
    if ((u.protocol === 'http:' || u.protocol === 'https:') && ['localhost', '127.0.0.1'].includes(u.hostname)) return true;
    return u.protocol === 'https:' && (u.hostname === 'chatgpt.com' || u.hostname.endsWith('.chatgpt.com'));
  } catch { return false; }
}

(async () => {
  let up = false;
  const app = createAppMonitor({ isRunning: isChatGptRunning });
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
    // 已經以 9340 除錯埠在執行：透過 CDP /json/activate 喚醒現有主視窗，避免經由 AppsFolder 重開第二個視窗
    const main = initialList.find((t) => isMainPage(t) && t.id);
    if (main) {
      try {
        ensureOwner();
        await fetch(`http://127.0.0.1:${PORT}/json/activate/${encodeURIComponent(main.id)}`, { signal: AbortSignal.timeout(2500) });
      } catch {}
    }
  }
  // 單例鎖：已有另一隻 launcher 在背景監聽時直接退出，避免重複輪詢與互相覆寫舊版 hud.js。
  const lockOpts = {
    name: 'codex',
    port: PORT,
    log,
    isUp: () => isAppUp(targets).catch(() => { log('refused untrusted CDP listener'); process.exit(1); }),
    onYieldRequest: () => { if (app.shouldYield()) { log('app is closed; yielding to a new launcher'); process.exit(0); } },
  };
  let lock = await acquireLauncherLock(lockOpts);
  if (!lock.acquired) {
    log('another launcher instance is already running; exiting');
    process.exit(0);
  }
  up = lock.up;
  if (!up) {
    if (isChatGptRunning()) {
      log('ChatGPT is already running without debug port 9340');
      // 提示框會卡住整個程式；先放開鎖，使用者自行關掉 App 再重開時才不會被擋住。
      await releaseLock(lock);
      const shouldRestart = bringExistingToFrontAndWarn();
      if (!shouldRestart) {
        log('user chose to activate existing window');
        process.exit(0);
      }
      lock = await acquireLauncherLock(lockOpts);
      if (!lock.acquired) {
        log('another launcher instance took over; exiting');
        process.exit(0);
      }
      const safeClose = path.join(__dirname, 'SafeClose-Codex.ps1');
      if (IS_MAC) {
        log('user chose restart; asking ChatGPT to quit');
        await macQuitApp(resolveExe());
      } else if (fs.existsSync(safeClose)) {
        try {
          execFileSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', safeClose], { windowsHide: false });
        } catch (e) {
          log('SafeClose failed: ' + e.message);
        }
      }
      if (isChatGptRunning()) {
        log('ChatGPT still running (busy), aborting restart');
        await releaseLock(lock);
        if (IS_MAC) macDialog('ChatGPT / Codex HUD', LANG === 'en'
          ? 'ChatGPT did not quit (it may be asking you to confirm). Nothing was force-closed. Quit it yourself (⌘Q), then start the launcher again.'
          : 'ChatGPT 沒有結束（可能正在等你確認）。沒有強制關閉任何東西。請自行結束（⌘Q）後再啟動一次。');
        process.exit(0);
      }
    }
    const exe = resolveExe();
    if (IS_MAC && !exe) {
      log('ChatGPT.app / Codex.app (Electron) not found in /Applications or ~/Applications; set AGENT_TOOL_CHATGPT_EXE');
      await releaseLock(lock);
      macDialog('ChatGPT / Codex HUD', LANG === 'en'
        ? 'The ChatGPT desktop app with Codex (ChatGPT.app, or an older Codex.app) was not found in /Applications or ~/Applications. ChatGPT Classic is not supported. Move the app there, or set AGENT_TOOL_CHATGPT_EXE.'
        : '在 /Applications 或 ~/Applications 找不到內建 Codex 的 ChatGPT 桌面版（ChatGPT.app，或較舊的 Codex.app）；不支援 ChatGPT Classic。請把 App 移到那裡，或設定 AGENT_TOOL_CHATGPT_EXE。');
      process.exit(1);
    }
    log(`starting ChatGPT/Codex with local debug port ${PORT}`);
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
      let newlyInjected = false;
      if (hud) {
        for (const t of list) {
          if (!isMainPage(t) || injector.has(t.id)) continue;
          ensureOwner();
          if (await injector.inject(t, hud)) {
            newlyInjected = true;
            skillsBridge.markDirty();
            log('injected approved app target');
          }
        }
      }
      if (hud && hudChanged) {
        ensureOwner();
        for (const t of list) {
          if (injector.has(t.id) && isMainPage(t) && injector.reload(t, hud)) {
            skillsBridge.markDirty();
            log('reloaded updated hud.js into app target');
          }
        }
      }
      await skillsBridge.step(list, {
        hasTarget: (t) => injector.has(t.id) && isMainPage(t),
        tick,
        enabled: !!hud,
      });
      const shouldPushCache = hud && (newlyInjected || hudChanged || tick % 15 === 0);
      tick++;
      if (shouldPushCache) {
        const json = await cacheRunner.get();
        if (json) {
          ensureOwner();
          for (const t of list) {
            if (injector.has(t.id) && isMainPage(t)) {
              await evaluate(t, `window.__codexCacheHud && window.__codexCacheHud(${json})`);
            }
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
