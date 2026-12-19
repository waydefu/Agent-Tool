'use strict';
const { execFile } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const DEFAULT_PIN_FILE = path.join(os.homedir(), '.local', 'share', 'agent-skills', '.pinned-commit');
const DEFAULT_INSTALLER = path.join(os.homedir(), '.local', 'state', 'agent-skills', 'install-claude.sh');
const DEFAULT_REPO_URL = process.env.AGENT_TOOL_SKILLS_URL || 'https://github.com/waydefu/agent-skills.git';
const DEFAULT_CHECK_INTERVAL_MS = 60 * 60 * 1000;
const SHA_RE = /^[0-9a-f]{40}$/i;

function readPinnedSha(pinFile, fsImpl = fs) {
  try {
    if (!fsImpl.existsSync(pinFile)) return '';
    const raw = String(fsImpl.readFileSync(pinFile, 'utf8')).trim();
    return SHA_RE.test(raw) ? raw.toLowerCase() : '';
  } catch {
    return '';
  }
}

// 更新按鈕執行的安裝腳本更新的是 Claude Code 外掛，並把結果寫在同目錄的 installed-commit；
// 以它為準，沒有這個紀錄才退回共用副本的 .pinned-commit。
function readCurrentSha(installedFile, pinFile, fsImpl = fs) {
  return readPinnedSha(installedFile, fsImpl) || readPinnedSha(pinFile, fsImpl);
}

function shortSha(sha) {
  return SHA_RE.test(String(sha || '')) ? String(sha).slice(0, 7).toLowerCase() : '';
}

function createSkillsUpdater(opts = {}) {
  const pinFile = opts.pinFile || DEFAULT_PIN_FILE;
  const installer = opts.installer || DEFAULT_INSTALLER;
  const installedFile = opts.installedFile || path.join(path.dirname(installer), 'installed-commit');
  const updateLog = path.join(path.dirname(installer), 'hud-update.log');
  const repoUrl = opts.repoUrl || DEFAULT_REPO_URL;
  const checkIntervalMs = Number.isFinite(opts.checkIntervalMs) ? opts.checkIntervalMs : DEFAULT_CHECK_INTERVAL_MS;
  const execFileImpl = opts.execFile || execFile;
  const fsImpl = opts.fs || fs;
  const now = opts.now || Date.now;
  const onChange = typeof opts.onChange === 'function' ? opts.onChange : null;

  let current = readCurrentSha(installedFile, pinFile, fsImpl);
  let state = {
    supported: !!current,
    status: current ? 'idle' : 'unsupported', // idle | checking | up_to_date | update_available | updating | updated | error | unsupported
    current: shortSha(current),
    latest: '',
    latestSha: '',
    checkedAt: 0,
    message: '',
    hasInstaller: fsImpl.existsSync(installer),
  };
  let busy = false;

  function emit(patch) {
    state = { ...state, ...patch };
    if (onChange) {
      try { onChange(getSnapshot()); } catch {}
    }
  }

  function getSnapshot() {
    return {
      supported: state.supported,
      status: state.status,
      current: state.current,
      latest: state.latest,
      checkedAt: state.checkedAt,
      message: state.message,
      hasInstaller: state.hasInstaller,
    };
  }

  function runExec(file, args, timeout, extraEnv = null) {
    return new Promise((resolve, reject) => {
      const execOpts = { timeout, maxBuffer: 2 * 1024 * 1024, windowsHide: true };
      if (extraEnv) execOpts.env = { ...process.env, ...extraEnv };
      execFileImpl(file, args, execOpts, (err, stdout, stderr) => {
        if (err) {
          if (err.killed && err.signal === 'SIGTERM' && timeout) return reject(new Error('Timed out'));
          const detail = String(stderr || stdout || err.message || 'failed').trim().split(/\r?\n/).slice(-1)[0].slice(0, 120);
          return reject(new Error(detail || 'failed'));
        }
        resolve(String(stdout || '').trim());
      });
    });
  }

  async function checkUpdate({ force = false } = {}) {
    current = readCurrentSha(installedFile, pinFile, fsImpl);
    const hasInstaller = fsImpl.existsSync(installer);
    if (!current) {
      if (state.status !== 'unsupported' || state.supported || state.hasInstaller !== hasInstaller || state.checkedAt !== 0) {
        emit({ supported: false, status: 'unsupported', current: '', latest: '', latestSha: '', checkedAt: 0, hasInstaller, message: '' });
      }
      return getSnapshot();
    }
    if (busy) {
      if (force && onChange) { try { onChange(getSnapshot()); } catch {} }
      return getSnapshot();
    }
    const ts = now();
    if (!force && state.checkedAt > 0 && ts - state.checkedAt < checkIntervalMs && state.status !== 'idle' && state.status !== 'unsupported') {
      return getSnapshot();
    }
    busy = true;
    emit({ supported: true, status: 'checking', current: shortSha(current), hasInstaller, message: '' });
    try {
      const out = await runExec('git', ['ls-remote', '--', repoUrl, 'refs/heads/main'], 12000, { GIT_TERMINAL_PROMPT: '0' });
      const latestSha = String(out.split(/\s+/)[0] || '').trim().toLowerCase();
      if (!SHA_RE.test(latestSha)) throw new Error('Invalid remote commit response');
      const hasUpdate = latestSha !== current;
      emit({
        status: hasUpdate ? 'update_available' : 'up_to_date',
        current: shortSha(current),
        latest: shortSha(latestSha),
        latestSha,
        checkedAt: now(),
        message: '',
      });
    } catch (e) {
      emit({
        status: 'error',
        current: shortSha(current),
        checkedAt: now(),
        message: String(e && e.message || e),
      });
    } finally {
      busy = false;
    }
    return getSnapshot();
  }

  async function runUpdate() {
    if (busy) {
      if (onChange) { try { onChange(getSnapshot()); } catch {} }
      return getSnapshot();
    }
    current = readCurrentSha(installedFile, pinFile, fsImpl);
    const hasInstaller = fsImpl.existsSync(installer);
    if (!current) {
      if (state.status !== 'unsupported' || state.supported || state.hasInstaller !== hasInstaller || state.checkedAt !== 0) {
        emit({ supported: false, status: 'unsupported', current: '', latest: '', latestSha: '', checkedAt: 0, hasInstaller, message: '' });
      }
      return getSnapshot();
    }
    if (!hasInstaller) {
      emit({ status: 'error', hasInstaller: false, message: 'Installer not found' });
      return getSnapshot();
    }
    const targetSha = SHA_RE.test(state.latestSha) ? state.latestSha : '';
    if (!targetSha) {
      const checked = await checkUpdate({ force: true });
      if (checked.status !== 'update_available') return checked;
    }
    const sha = state.latestSha;
    if (!SHA_RE.test(sha)) {
      emit({ status: 'error', message: 'Missing target commit SHA' });
      return getSnapshot();
    }
    if (current === sha) {
      emit({ status: 'up_to_date', current: shortSha(current), latest: shortSha(sha), checkedAt: now(), message: '' });
      return getSnapshot();
    }
    busy = true;
    emit({ status: 'updating', message: '' });
    try {
      // 輸出寫到檔案而不是接在本程式的管道上：安裝途中啟動器結束時，腳本才不會因管道斷掉而中止。
      try {
        await runExec('bash', ['-c', 'exec bash "$1" --ref "$2" >"$3" 2>&1', 'agent-tool', installer, sha, updateLog], 180000);
      } catch (e) {
        if (e.message === 'Timed out') throw e;
        let last = '';
        try { last = String(fsImpl.readFileSync(updateLog, 'utf8')).trim().split(/\r?\n/).slice(-1)[0].slice(0, 120); } catch {}
        throw last ? new Error(last) : e;
      }
      current = readCurrentSha(installedFile, pinFile, fsImpl) || current;
      if (current !== sha) throw new Error('Installer finished but the installed commit did not change');
      const pinSynced = readPinnedSha(pinFile, fsImpl) === sha;
      emit({
        status: 'updated',
        current: shortSha(current),
        latest: shortSha(sha),
        latestSha: sha,
        checkedAt: now(),
        message: pinSynced ? '' : 'Claude Code plugin updated; shared snapshot pin unchanged',
      });
    } catch (e) {
      emit({
        status: 'error',
        message: String(e && e.message || e),
      });
    } finally {
      busy = false;
    }
    return getSnapshot();
  }

  async function handleAction(action) {
    if (action === 'check') return checkUpdate({ force: true });
    if (action === 'update') return runUpdate();
    return getSnapshot();
  }

  return { checkUpdate, runUpdate, handleAction, getSnapshot };
}

module.exports = { createSkillsUpdater, readPinnedSha, DEFAULT_PIN_FILE, DEFAULT_INSTALLER };
