#!/bin/bash
# macOS: double-click in Finder to start (same job as the Windows .vbs shortcut).
# Starts launch-codex-hud.js detached in the background; this Terminal window can be closed afterwards.
cd "$(dirname "$0")" || exit 1
export PATH="$PATH:/opt/homebrew/bin:/usr/local/bin"
if ! command -v node >/dev/null 2>&1; then
  echo "Node.js 22+ not found / 找不到 Node.js 22 以上: https://nodejs.org/"
  exit 1
fi
node -e 'require("child_process").spawn(process.execPath, process.argv.slice(1), { detached: true, stdio: "ignore" }).unref()' launch-codex-hud.js --lang=en
echo "Started. You can close this window. / 已啟動，可以關閉這個視窗。"
