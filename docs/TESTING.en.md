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

**Confirmed on one Mac (ChatGPT.app 26.1120, `com.openai.codex`; a single machine and version):**

- ChatGPT / Codex HUD: injection succeeded after launch with `--remote-debugging-port=9340`; cache hit rate and quota rings showed data.
- Owner check: the genuine ChatGPT.app passed the `lsof` check (the macOS CI runner additionally validates `lsof` output parsing against the test process).
- Double-clicking `launch-codex-hud.command` (after clearing the Gatekeeper quarantine as described in the README); the HUD stayed after Terminal was closed.
- Attaching to an already debuggable ChatGPT: with the app started by another tool using `--remote-debugging-pipe` plus `--remote-debugging-port=9340`, the launcher attached the HUD without restarting the app.
- That app version contains `Resources/app.asar` and `ElectronAsarIntegrity` in `Info.plist` (the basis for auto-detection; the Electron framework is renamed `Codex Framework.framework`).

**Still unverified; check on an actual Mac (Apple Silicon and Intel):**

- Everything for Antigravity and Hermes: the bundle names and main executables of `Antigravity.app` and `Hermes.app`, zh-TW injection and HUDs, recovery after reload.
- The launcher starting ChatGPT from scratch without `AGENT_TOOL_CHATGPT_EXE` (the auto-detection code path is backed only by synthetic tests and the file markers above); the native ChatGPT Classic being skipped.
- The Restart / Cancel confirmation when ChatGPT is already running without the debug port: Cancel leaves the app untouched; Restart quits it normally and relaunches with the debug port; an app that refuses to quit is not force-closed and a notice is shown. The Hermes notice dialog. The launcher exiting after the app quits.
- Negative test: injection refused when another program holds the debug port first.
- The other three `.command` files, the English HUD, `--html` opening the report through `open`, and HUD placement at different window widths.

Passing CI is **not** equivalent to real desktop acceptance. Do not mark a build stable solely because automated tests pass.

## Measurement caveats

- `token_usage_record` yields measured per-call input, cached input and output when the corresponding rollout log exists.
- Codex context categories are estimates even with measured calls.
- SQLite-only historical Codex threads contain modeled call details; their metrics are excluded from global measured totals.
- Antigravity `gen_metadata` parsing targets an undocumented protobuf layout and requires revalidation on app updates.
- Codex currently scans **at most 40 recently updated threads** within the requested date range; older matching threads are omitted. Data retention can also omit usage. Don't use either dashboard for invoicing.
