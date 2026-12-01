'use strict';
// Platform details shared by the Antigravity and ChatGPT/Codex launchers.
const os = require('os');
const path = require('path');
const PYTHON = process.platform === 'win32' ? 'python' : 'python3';

// Windows 的 %LOCALAPPDATA%；未設定時退回 <使用者目錄>\AppData\Local，避免 path.join(undefined) 在載入時拋錯。
function localAppData(env = process.env, home = os.homedir()) {
  return env.LOCALAPPDATA || path.win32.join(home, 'AppData', 'Local');
}

// Arguments after `--` go to the app itself (e.g. --user-data-dir on Linux).
// Electron refuses to start as root without --no-sandbox.
// 使用者不得覆寫除錯埠／位址（Chromium 取最後一個值，可能把埠暴露到 0.0.0.0），一律濾掉。
function appArgs(argv = process.argv, uid = process.getuid?.()) {
  const i = argv.indexOf('--');
  const user = (i === -1 ? [] : argv.slice(i + 1)).filter((a) => !/^--remote-debugging-/.test(String(a)));
  return [...(uid === 0 ? ['--no-sandbox'] : []), ...user];
}

module.exports = { PYTHON, appArgs, localAppData };
