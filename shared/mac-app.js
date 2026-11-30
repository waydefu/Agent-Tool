'use strict';
// macOS：App bundle 路徑解析、執行中判斷、提示對話框，以及以 lsof 為依據的 CDP 監聽埠擁有者檢查。
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

// `env` 可指向 .app bundle 或 bundle 內的主執行檔；未設定時只找 /Applications 與 ~/Applications。
// 2026-07 起 Codex 桌面版併入 ChatGPT 桌面版：bundle 多為 ChatGPT.app（舊安裝可能仍叫 Codex.app），主執行檔為 ChatGPT。
// 舊的原生版（ChatGPT Classic）不是 Electron、沒有除錯埠，resolveMacExe 以 isElectronBundle 略過它。
const MAC_APPS = {
  antigravity: { bundles: ['Antigravity.app'], env: 'AGENT_TOOL_ANTIGRAVITY_EXE' },
  codex: { bundles: ['ChatGPT.app', 'Codex.app'], env: 'AGENT_TOOL_CHATGPT_EXE' },
  hermes: { bundles: ['Hermes.app'], env: 'AGENT_TOOL_HERMES_EXE' },
};
const EXEC_OPTS = { encoding: 'utf8', timeout: 10000, maxBuffer: 4 * 1024 * 1024 };

const appRoots = (home) => ['/Applications', path.join(home, 'Applications')];
const realpath = (p) => { try { return fs.realpathSync(p); } catch { return path.posix.resolve(p); } };

// 新版 ChatGPT.app 把 Electron Framework 改名為「Codex Framework.framework」（實機 26.1120 確認），
// 所以不能只看框架名稱：改看 Resources/app.asar 或 Info.plist 的 ElectronAsarIntegrity（binary plist 也含此 ASCII 鍵名）。
function isElectronBundle(bundle) {
  const c = path.join(bundle, 'Contents');
  if (fs.existsSync(path.join(c, 'Frameworks', 'Electron Framework.framework')) || fs.existsSync(path.join(c, 'Resources', 'app.asar'))) return true;
  try { return fs.readFileSync(path.join(c, 'Info.plist'), 'latin1').includes('ElectronAsarIntegrity'); } catch { return false; }
}

// 主執行檔名稱取自 Info.plist 的 CFBundleExecutable；binary plist 時退回 Contents/MacOS 內唯一的檔案。
function bundleExecutable(bundle) {
  const dir = path.join(bundle, 'Contents', 'MacOS');
  try {
    const plist = fs.readFileSync(path.join(bundle, 'Contents', 'Info.plist'), 'utf8');
    const m = /<key>CFBundleExecutable<\/key>\s*<string>([^<\/]+)<\/string>/.exec(plist);
    if (m && fs.existsSync(path.join(dir, m[1]))) return path.join(dir, m[1]);
  } catch {}
  try {
    const files = fs.readdirSync(dir);
    if (files.length === 1) return path.join(dir, files[0]);
  } catch {}
  return null;
}

function resolveMacExe(app, { env = process.env, home = os.homedir() } = {}) {
  const override = env[MAC_APPS[app].env];
  if (override) return /\.app\/?$/.test(override) ? bundleExecutable(override) : override;
  for (const root of appRoots(home)) {
    for (const name of MAC_APPS[app].bundles) {
      const bundle = path.join(root, name);
      if (!isElectronBundle(bundle)) continue;
      const exe = bundleExecutable(bundle);
      if (exe) return exe;
    }
  }
  return null;
}

// 只信任 /Applications 或 ~/Applications 下預期 bundle 的主執行檔（Contents/MacOS 的直接子檔，不含 Helper），
// 以及使用者以環境變數明確指定的路徑。比對的是 macOS 路徑，一律用 path.posix（測試也會在 Windows Runner 上跑）。
function macExeTrusted(app, exe, { env = process.env, home = os.homedir() } = {}) {
  if (typeof exe !== 'string' || !exe.startsWith('/')) return false;
  const inBundle = (bundle) => {
    const prefix = path.posix.join(bundle, 'Contents', 'MacOS') + '/';
    return exe.startsWith(prefix) && exe.length > prefix.length && !exe.slice(prefix.length).includes('/');
  };
  const override = env[MAC_APPS[app].env];
  if (override) {
    const real = realpath(override);
    if (/\.app\/?$/.test(override) ? inBundle(real.replace(/\/$/, '')) : real === exe) return true;
  }
  return ['/Applications', path.posix.join(home, 'Applications')].some((root) => MAC_APPS[app].bundles.some((name) => inBundle(path.posix.join(root, name))));
}

// 監聽 socket 的擁有者 PID。任何一個監聽位址不是 loopback、或擁有者不只一個，就拒絕。
// lsof 找不到（含其他使用者的行程）時以非零結束，由呼叫端視為驗證失敗。
function macListenerPid(port, execute = execFileSync) {
  const out = String(execute('/usr/sbin/lsof', ['-nP', `-iTCP:${port}`, '-sTCP:LISTEN', '-Fpn'], EXEC_OPTS));
  const pids = new Set();
  let pid = '';
  for (const line of out.split('\n')) {
    if (line[0] === 'p') pid = line.slice(1);
    if (line[0] !== 'n') continue;
    const m = /^n(.+):(\d+)(?: \(LISTEN\))?$/.exec(line);
    if (!m || m[2] !== String(port) || !['127.0.0.1', '[::1]'].includes(m[1])) throw new Error('CDP listener is not loopback-only');
    pids.add(pid);
  }
  if (pids.size !== 1 || !/^[1-9]\d*$/.test([...pids][0])) throw new Error('CDP listener does not have a single owner');
  return Number([...pids][0]);
}

// 核心回報的執行檔路徑（lsof 的第一筆 txt 對映），不採用可被行程自行改寫的 argv[0]。
function macExePath(pid, execute = execFileSync) {
  const out = String(execute('/usr/sbin/lsof', ['-a', '-p', String(pid), '-d', 'txt', '-Fn'], EXEC_OPTS));
  const line = out.split('\n').find((l) => l[0] === 'n');
  if (!line) throw new Error('Cannot identify CDP listener executable');
  return line.slice(1);
}

function macOwnerOk(app, port, execute = execFileSync, options) {
  return macExeTrusted(app, macExePath(macListenerPid(port, execute), execute), options);
}

// 只用來判斷「App 是否已在沒有除錯埠的狀態下執行」，不是安全檢查。
function macAppRunning(exe, execute = execFileSync) {
  if (!exe) return false;
  try {
    return String(execute('/bin/ps', ['-axo', 'comm='], EXEC_OPTS)).split('\n').some((l) => l.trim() === exe);
  } catch { return false; }
}

// 訊息以 argv 傳入，不拼進 AppleScript 原始碼。
function macDialog(title, message, execute = execFileSync) {
  try {
    execute('/usr/bin/osascript', ['-e', 'on run argv',
      '-e', 'display dialog (item 2 of argv) with title (item 1 of argv) buttons {"OK"} default button 1 with icon note',
      '-e', 'end run', title, message], { stdio: 'ignore', timeout: 300000 });
  } catch {}
}

module.exports = { MAC_APPS, isElectronBundle, bundleExecutable, resolveMacExe, macExeTrusted, macListenerPid, macExePath, macOwnerOk, macAppRunning, macDialog };
