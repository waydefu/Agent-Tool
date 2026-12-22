# 變更紀錄

遵循主要版本／次要版本／修補版本的語意化版本精神；尚未驗證完整功能之前不宣稱穩定。

## Unreleased

- HUD 介面：底部「每 30 秒自動更新」改為「有新資料時自動更新」（#42 起資料沒變動就不重算，舊文字會讓人以為面板卡住）；「0%×3」改寫為「零命中 3 次」；各模型與子代理的命中率文字依既有門檻上色，與對話列一致；額度區開頭標示「剩餘」，Antigravity 同組有兩個額度環時標上「五小時／每週」；面板還能往下捲時底部顯示淡出提示（`shared/hud-kit.js` 新增 `scrollHint`）；膠囊上的上下文小圓點只在窄視窗、上下文數字被隱藏時才顯示；空間不夠時先藏額度區的文字標籤、保留額度環，再進一步才整個藏起額度區。
- 背景效能：三個啟動器改為先比對資料庫（含 WAL）的修改時間與大小，沒變就沿用上次統計結果、不重跑 Python，最久 2 分鐘仍強制重算一次；Codex 解析跳過用不到的工具輸出行，並移除每行重新序列化的無用計算；找不到額度資料時的全歷史掃描改為只解析含 rate_limits 的行、依修改時間由新到舊並提早停止。以模擬資料（40 個對話、238MB）比對，JSON 輸出與修改前逐位元組相同，單次耗時約 1.06 秒 → 0.51 秒，備援掃描情境約 1.83 秒 → 0.59 秒。Codex 是否每回合都會更新狀態資料庫尚未在實機確認，最壞情況是面板延遲最多 2 分鐘更新。
- 三個 HUD 重複的版面與無障礙程式（面板夾在視窗內、膠囊逐段降級、Enter／空白鍵觸發、焦點外框與減少動態效果 CSS）抽成 `shared/hud-kit.js`，由啟動器接在 hud.js 前一起注入；以 Playwright 比對 56 組寬度／縮放的版面數值與產生的 CSS，前後完全相同。
- CI 語法檢查補上 `shared/hud-launcher.js`、`shared/skills-update.js`。
- 繁中字典用語統一為台灣慣用：賬號→帳號、反饋→回饋（問題反饋→問題回報）、禁用→停用、自定義→自訂、程序異常終止→程式異常終止、反饋型別→回饋類型、重啟→重新啟動、站點地圖→網站地圖，並修正「執行復雜」→「執行複雜」。
- HUD 版面自適應（三個 HUD）：窄視窗依序降級（隱藏額度環 → 只留快取 % → 整個隱藏），不再蓋住標題列按鈕；彈出面板以實際位置夾在視窗內（左右各留 8px）；額度區改為與膠囊相同的深色底，淺色主題下也看得清楚；面板內固定 px 欄寬改 em，縮放時不再擠到邊框；補上 `:focus-visible` 焦點外框與 `prefers-reduced-motion`。Antigravity HUD 改為 em 單位並跟隨 `--vscode-font-size`，分頁在矮視窗固定置頂，面板可用鍵盤操作；Hermes 改為實際量測左側分頁位置並換算頁面縮放。以上以 Playwright 模擬標題列驗證，尚未在實際 App 上驗收。
- 功能修正：Skills 更新鎖不再把殭屍行程當成執行中（容器／Codespaces 會卡 10 分鐘）；頁面觸發的 `check` 加 60 秒冷卻；推進頁面的訊息把家目錄遮蔽為 `~`；Antigravity 啟動器偵測 App 主行程，避免交接時重複啟動；單一實例鎖改放 `$XDG_RUNTIME_DIR` 或權限 0700 的個人目錄（Windows named pipe 不變）；Antigravity 額度查詢失敗時保留上次結果並標示過期，從未成功則顯示「額度無法取得」並退避重試，不再永遠停在「讀取中」。
- 文件：於 `SECURITY.md`／`SECURITY.en.md` 揭露 HUD 會注入 App 內任何 localhost／127.0.0.1 頁面、本機開發頁可讀取 HUD 資料的殘餘風險（維持現狀，不修改程式）。
- 修正 `antigravity-zh-tw/launch-zh-tw.js` 於 Windows 未設定 `LOCALAPPDATA` 時載入即崩潰，以及 `hermes-cache-watch/launch-hermes-hud.js` 同情況下組出相對路徑 `Programs\Hermes\Hermes.exe`：兩者改用 `shared/app-launch.js` 新增的 `localAppData()`，未設定時退回使用者目錄下的 `AppData\Local`。Windows 尚未實機驗證。
- macOS：ChatGPT／Codex 已在沒有除錯埠的狀態下執行時，啟動器改為詢問是否重新啟動；同意後只對經核心回報路徑確認過的主行程送出 `SIGTERM`（等同 ⌘Q），最多等 20 秒，絕不強制終止，逾時則放棄並提示。尚未在實際的 Mac 上驗證。
- 新增 macOS 支援（實驗性；ChatGPT／Codex 面板與 `.command` 啟動已在一台 Mac 上實跑成功，Antigravity 與 Hermes **尚未真機驗收**，明細見 `docs/TESTING.md`）：三個啟動器在 macOS 自動尋找 `/Applications` 或 `~/Applications` 下的 `Antigravity.app`、`ChatGPT.app`（Codex 已於 2026 年 7 月併入 ChatGPT 桌面版；也接受舊的 `Codex.app`）、`Hermes.app`（可用 `AGENT_TOOL_*_EXE` 指向 `.app` 或主執行檔；非 Electron 的 ChatGPT Classic 會略過，Electron 判斷不依賴框架名稱，因新版框架已改名為 `Codex Framework.framework`）；新增 `shared/mac-app.js`，以 `/usr/sbin/lsof` 驗證除錯埠只綁本機回環位址且擁有者為預期 App 的主執行檔；App 已在沒有除錯埠的狀態下執行時以 `osascript` 對話框提示（macOS 不提供 SafeClose）；新增四個 Finder 可按兩下的 `.command` 啟動檔與 `.gitattributes`（固定 LF）；CDP 注入目標接受 `*.app` bundle 內的 `file:` 頁面；`agy_cache.py`／`codex_cache.py` 的 `--html` 在 macOS 以 `open` 開啟報表，`codex_cache.py --html` 在 Linux 不再因 `os.startfile` 不存在而崩潰；CI 新增 `validate-macos`。
- 啟動器穩定性與安全強化：`shared/cdp-session.js` 統一 CDP `evaluate`／注入，加入 10 秒逾時並於連線關閉時結算，避免輪詢卡死與「已注入」標記錯置；啟動時擁有者檢查逾時不再誤判為沒有除錯埠（Codex 不再因此建議 SafeClose 重啟）；連線失敗或目標清單為空時立即使擁有者檢查快取失效；`--` 之後的 `--remote-debugging-*` 參數一律濾除；Hermes Linux 預設路徑依 CPU 架構選擇，快取統計失敗時仍顯示額度；Codex 安裝資料夾改以版本號比較，`LOCALAPPDATA` 未設定時不再崩潰。
- 支援 `CODEX_HOME`（`codex_cache.py` 與 SafeClose 閒置檢查）；agy WAL 模式最新對話排序、SQLite 連線關閉與非 Windows `--html` 修正；Hermes `--days 0` 文字與 JSON 一致，已過期重置時間標示「已重置」；VBS 啟動器找不到預設 Node 時改用 PATH；Release 流程補齊 Hermes selftest 與 CDP 擁有者 PowerShell 檢查；文件補上 Hermes。以上 Windows 部分尚未實機驗證。
- 修正翻譯引擎：擷取文字中的 `$&`、`` $` ``、`$'`、`$$` 不再被 `String.replace` 展開；regex 動態規則（如 `Connected to (.+)`）不再改寫 `<p>`／`<li>` 或對話／Markdown 容器內的文字（精確字典命中不受影響）。`SafeClose-Codex.ps1` 僅對已通過路徑白名單的根行程呼叫 `CloseMainWindow()`，並在 `Stop-Process -Force` 前以建立時間與執行檔路徑重新驗證 PID（Windows 尚未實機驗證）。
- Hermes HUD 額度改為使用 Codex `app-server` 的 `account/rateLimits/read` 查詢，約每 60 秒啟動一次短暫查詢；需已安裝且登入 Codex。Linux 優先使用 `/usr/lib/chatgpt/resources/codex`，其他情況使用 PATH 中的 `codex`（Windows 為 `codex.exe`）。查詢程序明確停用名為 `hybrid2` 的 MCP 伺服器；查詢失敗保留上次結果並標示過期，退避後重試，不推測重置後額度。Windows 尚未實機驗證。

- 新增 `hermes-cache-watch`：以本機回環除錯埠（`127.0.0.1:9346`）啟動 Hermes Desktop 並注入右上角 HUD，顯示 GPT／Codex 每週與五小時額度圓環及 Hermes（`~/.hermes/state.db`）對話快取命中率與各模型統計；`shared/cdp-owner.js` 與 `shared/Verify-CdpOwner.ps1` 同步支援 `hermes`。
- 新增 Linux 桌面版（實驗性）：兩個啟動器依平台選擇 App 路徑（`AGENT_TOOL_ANTIGRAVITY_EXE`／`AGENT_TOOL_CHATGPT_EXE`）、`python3`、root 時的 `--no-sandbox` 與 `--` 之後的 App 參數；`shared/cdp-owner.js` 新增 Linux 主行程參數比對（可讀取 Chromium 改寫過的行程標題）。Linux 不提供 SafeClose。
- 修正 Codex／ChatGPT 桌面版額度顯示不準確的問題：
  - `codex-cache-watch/hud.js` 優先從 ChatGPT 視窗的即時 React Fiber／使用額度按鈕讀取伺服器最新推送的 5 小時與每週剩餘額度（並每 15 秒自動同步），排除 `avatar-overlay` 浮動視窗。
  - `codex-cache-watch/codex_cache.py` 改用事件本身的 ISO 時間戳（或 `resets_at`）而非檔案 `mtime` 挑選最新額度紀錄，並將已過重置時間（`resets_at <= now`）的舊視窗標為 `100%（已重置）`。
- 修正 Windows `.vbs` 啟動器在 CP950 下的編碼相容性與 Windows Store `AppExecutionAlias`（`chatgpt-desktop.exe`）零位元組重解析點偵測，並允許 `https://127.0.0.1`／`https://localhost` 本機回環頁面通過 CDP 注入檢查。
- 新增完整英文文件與 Issue 範本，以及雙語 HUD、英文 Windows 捷徑、CLI／HTML 英文版（`--lang en`）。
- 修正 Codex 天數篩選、未知額度與預設模型／方案、隱私日誌、SQLite URI、Antigravity protobuf 截斷與額度重試。
- 修正預設語言與字典合併流程，新增雙語及負面回歸測試。
- 公開說明 Codex 40 筆對話掃描上限與 Windows 真機驗收未完成。


- 建立繁體中文社群協作範本、貢獻指南、安全政策與 CI。
- 強化 CDP 注入頁面與 WebSocket 端點比對，避免僅依視窗標題辨認。
- 限縮 Codex 安全關閉腳本可認定為根行程的條件。
- 區分實際用量紀錄與 SQLite 歷史推估；後者不混入全域快取命中統計。
- 建立 Windows 來源 ZIP 的候選版（Prerelease）發布工作流程，保留實機驗收門檻。

此處為待合併的變更，並不代表已發布正式版本。
