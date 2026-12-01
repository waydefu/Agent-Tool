# 驗收方式

## 不需要真實帳號資料的測試

使用 Python 3.12、Node.js 22+：

```powershell
python -m unittest discover -s tests -p "test_*.py" -v
python -I agy-cache-watch/agy_cache.py --selftest
python -I codex-cache-watch/codex_cache.py --selftest
python -I hermes-cache-watch/hermes_cache.py --selftest
node --test tests/launcher-targets.test.cjs
node -e "require('./antigravity-zh-tw/src/locale').loadLocale('zh-TW')"
```

GitHub Actions 的 `CI` 工作流程在 Linux、Windows 與 macOS Runner 執行檢查；Windows Runner 會額外**解析** PowerShell 腳本，**不執行**關閉應用程式。macOS Runner 會用真正的 `lsof` 對測試行程自己開的監聽埠驗證擁有者查詢（`tests/mac-app.test.cjs`），但**不啟動**任何桌面 App。

## 尚需 Windows 實際桌面環境驗證

- Antigravity 2.33：正常啟動、繁中注入、重載後恢復、額度 RPC、子代理分層、關閉 App 後啟動器退出。
- ChatGPT／Codex：啟動與舊視窗重啟流程、HUD 顯示、五小時與每週額度、真實與推估資料標籤、重載、背景行程關閉。
- Hermes：HUD 顯示、Codex 額度（五小時／每週，已過期者標示「已重置」）、`--days 0` 全部歷史、重載與關閉（Windows 尚未實測）。
- 安全負面測試：除錯埠不可由非本機存取；不注入陌生網頁；`SafeClose-Codex.ps1 -DryRun` 不列出其他 AI 工具及無關行程。
- Windows 10/11、不同 Node 22+ / Python 3.x 和不同桌面版本的相容性紀錄。

## 尚需 macOS 實際桌面環境驗證

**已在一台 Mac 上實跑確認（ChatGPT.app 26.1120，`com.openai.codex`；單一機器、單一版本）：**

- ChatGPT／Codex 面板：以 `--remote-debugging-port=9340` 啟動後注入成功，快取命中率與額度圓環有資料。
- 擁有者檢查：真正的 ChatGPT.app 通過 `lsof` 檢查（另由 CI 的 macOS Runner 以測試行程驗證 `lsof` 輸出解析）。
- `launch-codex-hud.command` 按兩下啟動（先依 README 解除 Gatekeeper 隔離），終端機關閉後面板仍在。
- 掛到已經開著除錯埠的 ChatGPT：App 由其他工具以 `--remote-debugging-pipe` 加上 `--remote-debugging-port=9340` 啟動後，啟動器只掛上面板、不重開 App。
- 該版 App 內有 `Resources/app.asar` 與 `Info.plist` 的 `ElectronAsarIntegrity`（自動偵測依據；Electron 框架已改名為 `Codex Framework.framework`）。

**仍未在真機驗證，需在實際的 Mac（Apple Silicon 與 Intel）上確認：**

- Antigravity 與 Hermes 的全部流程：`Antigravity.app`、`Hermes.app` 的 bundle 名稱與主執行檔、繁中注入與 HUD、重載後恢復。
- 不設 `AGENT_TOOL_CHATGPT_EXE`、由啟動器自己從零啟動 ChatGPT（自動偵測的程式路徑只有合成測試與上述檔案標記佐證）；原生 ChatGPT Classic 被略過。
- ChatGPT 已在沒有除錯埠的狀態下執行時的「重新啟動／取消」確認框：按取消不影響 App；按重新啟動後 App 正常結束並帶除錯埠重開；App 不肯結束時不強制關閉並顯示提示。Hermes 的提示對話框。App 關閉後啟動器退出。
- 負面測試：由其他程式先佔用除錯埠時拒絕注入。
- 其餘三個 `.command`、英文面板、`--html` 以 `open` 開啟報表、HUD 在不同視窗寬度下的位置。

CI 通過只代表程式契約與基礎語法通過，不代表實機驗收通過。

## 資料精度

- `token_usage_record`：模型每次呼叫的輸入、快取讀取與輸出可作為量測值。
- Codex 上下文各分類：即使有 rollout，也包含按字元長度估算；不能宣稱各分類皆為精確 Token。
- 只有 SQLite 而缺少 rollout 的歷史對話：每次呼叫與命中率是推算示意，不列入全域和模型量測統計。
- Antigravity 的解析依賴未公開 protobuf 欄位；不同版本需重新比對。
