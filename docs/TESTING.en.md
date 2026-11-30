# Testing and verification

[繁體中文](TESTING.md) · **English**

Use Python 3.12 and Node.js 22+ in the repository root to run the automated tests:

```powershell
python -m unittest discover -s tests -p "test_*.py" -v
python -I agy-cache-watch/agy_cache.py --selftest
python -I codex-cache-watch/codex_cache.py --selftest
python -I hermes-cache-watch/hermes_cache.py --selftest
node --test
node -e "require('./antigravity-zh-tw/src/locale').loadLocale('zh-TW')"
```

GitHub Actions runs tests on Linux, Windows and macOS. On Windows, the PowerShell shutdown script is **parsed only**, not executed. On macOS, the owner lookup is checked with the real `lsof` against a port opened by the test process itself (`tests/mac-app.test.cjs`); no desktop app is started. These tests do not use any real user sessions. English and Traditional Chinese HUD rendering should both be tested with synthetic data.

## Manual Windows desktop acceptance (still required)

- Antigravity App 2.33: Traditional Chinese launch, native-English launch, both HUD languages, restart/reload, model quota, agent grouping, and shutdown.
- ChatGPT / Codex: both HUD languages, login-independent startup, proper cache/source labels, five-hour and weekly quota, reload, and restart confirmation.
- Hermes: HUD rendering, Codex quota (five-hour / weekly; past reset times labelled as already reset), `--days 0` meaning all history, reload and shutdown (untested on Windows).
- Run `SafeClose-Codex.ps1 -DryRun` to check that unrelated applications (Claude, Hermes, Antigravity, etc.) are not included.
- Confirm ports 9339/9340 bind only to loopback, are never forwarded, and that no raw private records are transmitted.
- Test Windows 10/11 and the actual app versions you intend to support.

## Manual macOS desktop acceptance (not done yet)

macOS support has **no real-machine acceptance so far**. On an actual Mac (Apple Silicon and Intel), verify:

- Double-clicking each `.command` (including the Gatekeeper prompt), the launcher surviving the Terminal window being closed, and exiting after the app quits.
- The real bundle names and main executables of `Antigravity.app`, `ChatGPT.app` (or an older `Codex.app`) and `Hermes.app` are found; the native ChatGPT Classic is skipped.
- zh-TW injection and all three HUDs after launch with `--remote-debugging-port`, recovery after reload, and HUD placement.
- Owner check: the genuine app passes; injection is refused when another program holds the debug port first.
- The dialog shown when the app is already running without the debug port; `--html` opening the report through `open`.

Passing CI is **not** equivalent to real desktop acceptance. Do not mark a build stable solely because automated tests pass.

## Measurement caveats

- `token_usage_record` yields measured per-call input, cached input and output when the corresponding rollout log exists.
- Codex context categories are estimates even with measured calls.
- SQLite-only historical Codex threads contain modeled call details; their metrics are excluded from global measured totals.
- Antigravity `gen_metadata` parsing targets an undocumented protobuf layout and requires revalidation on app updates.
- Codex currently scans **at most 40 recently updated threads** within the requested date range; older matching threads are omitted. Data retention can also omit usage. Don't use either dashboard for invoicing.
