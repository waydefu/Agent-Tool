'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createSkillsUpdater, redactHome, INSTALL_SCRIPT, INSTALL_BUSY } = require('../shared/skills-update');

const SHA_A = '1c4e022d3c5a6afe808d0d3113bfee11010617b5';
const SHA_B = 'abcdef0123456789abcdef0123456789abcdef01';

function makeFs({ pin = SHA_A, hasInstaller = true, installed = '' } = {}) {
  let currentPin = pin;
  let currentInstalled = installed;
  return {
    setInstalled(v) { currentInstalled = v; },
    setPin(v) { currentPin = v; },
    existsSync(p) {
      if (p.endsWith('.pinned-commit')) return !!currentPin;
      if (p.endsWith('installed-commit')) return !!currentInstalled;
      if (p.endsWith('install-claude.sh')) return hasInstaller;
      return false;
    },
    readFileSync(p) { return p.endsWith('installed-commit') ? currentInstalled : currentPin; },
  };
}

test('createSkillsUpdater reports unsupported when .pinned-commit is absent', async () => {
  const updater = createSkillsUpdater({
    pinFile: '/fake/.pinned-commit',
    installer: '/fake/install-claude.sh',
    fs: makeFs({ pin: '' }),
    execFile: () => { throw new Error('must not run git'); },
  });
  assert.equal(updater.getSnapshot().supported, false);
  const res = await updater.checkUpdate({ force: true });
  assert.equal(res.status, 'unsupported');
});

test('createSkillsUpdater detects up_to_date, update_available, and honors cache interval', async () => {
  let t = 1000;
  let calls = 0;
  let remote = SHA_A;
  const updater = createSkillsUpdater({
    pinFile: '/fake/.pinned-commit',
    installer: '/fake/install-claude.sh',
    fs: makeFs({ pin: SHA_A }),
    now: () => t,
    checkIntervalMs: 60000,
    execFile: (cmd, args, opts, cb) => {
      calls++;
      assert.equal(cmd, 'git');
      assert.deepEqual(args, ['ls-remote', '--', 'https://github.com/waydefu/agent-skills.git', 'refs/heads/main']);
      cb(null, `${remote}\trefs/heads/main\n`, '');
    },
  });
  let snap = await updater.checkUpdate();
  assert.equal(snap.status, 'up_to_date');
  assert.equal(snap.current, SHA_A.slice(0, 7));
  assert.equal(calls, 1);

  // Within cache interval -> no extra git call
  remote = SHA_B;
  t += 10000;
  snap = await updater.checkUpdate();
  assert.equal(snap.status, 'up_to_date');
  assert.equal(calls, 1);

  // Forced check -> detects update
  snap = await updater.handleAction('check');
  assert.equal(snap.status, 'update_available');
  assert.equal(snap.latest, SHA_B.slice(0, 7));
  assert.equal(calls, 2);
});

test('createSkillsUpdater reports error honestly on network failure and runs installer on update', async () => {
  const fsMock = makeFs({ pin: SHA_A, hasInstaller: true });
  const invoked = [];
  let failRemote = true;
  const updater = createSkillsUpdater({
    pinFile: '/fake/.pinned-commit',
    installer: '/fake/install-claude.sh',
    fs: fsMock,
    execFile: (cmd, args, opts, cb) => {
      invoked.push([cmd, args]);
      if (cmd === 'git') {
        if (failRemote) return cb(new Error('offline'), '', 'fatal: unable to access');
        return cb(null, `${SHA_B}\trefs/heads/main\n`, '');
      }
      if (cmd === 'bash') { fsMock.setInstalled(args[4]); return cb(null, 'ok', ''); }
      return cb(new Error('unexpected command'));
    },
  });

  let snap = await updater.checkUpdate({ force: true });
  assert.equal(snap.status, 'error');
  assert.match(snap.message, /unable to access/);

  failRemote = false;
  snap = await updater.checkUpdate({ force: true });
  assert.equal(snap.status, 'update_available');

  snap = await updater.handleAction('update');
  assert.equal(snap.status, 'updated');
  assert.match(snap.message, /pin unchanged/);
  assert.deepEqual(invoked[invoked.length - 1], ['bash', ['-c', INSTALL_SCRIPT, 'agent-tool', '/fake/install-claude.sh', SHA_B, path.join('/fake', 'hud-update.log'), path.join('/fake', 'hud-update.lock')]]);
});

test('createSkillsUpdater fails cleanly when installer script is missing', async () => {
  const updater = createSkillsUpdater({
    pinFile: '/fake/.pinned-commit',
    installer: '/fake/install-claude.sh',
    fs: makeFs({ pin: SHA_A, hasInstaller: false }),
    execFile: (cmd, args, opts, cb) => cb(null, `${SHA_B}\trefs/heads/main\n`, ''),
  });
  const snap = await updater.runUpdate();
  assert.equal(snap.status, 'error');
  assert.match(snap.message, /Installer not found/);
});

test('createSkillsUpdater recovers when .pinned-commit reappears, skips reinstalling current SHA, and reports timeout', async () => {
  const fsMock = makeFs({ pin: '' });
  let mode = 'normal';
  let t = 5000;
  let bashCalls = 0;
  let changeEvents = 0;
  const updater = createSkillsUpdater({
    pinFile: '/fake/.pinned-commit',
    installer: '/fake/install-claude.sh',
    fs: fsMock,
    now: () => t,
    checkIntervalMs: 60000,
    onChange: () => { changeEvents++; },
    execFile: (cmd, args, opts, cb) => {
      if (cmd === 'git') {
        assert.equal(opts.env?.GIT_TERMINAL_PROMPT, '0');
        if (mode === 'timeout') {
          const err = new Error('killed');
          err.killed = true;
          err.signal = 'SIGTERM';
          return cb(err, 'partial stdout', '');
        }
        return cb(null, `${SHA_B}\trefs/heads/main\n`, '');
      }
      if (cmd === 'bash') { bashCalls++; return cb(null, 'ok', ''); }
      return cb(new Error('unexpected'));
    },
  });

  assert.equal((await updater.checkUpdate()).status, 'unsupported');
  const eventsBefore = changeEvents;
  assert.equal((await updater.checkUpdate()).status, 'unsupported');
  assert.equal(changeEvents, eventsBefore, 'repeated unsupported check must not emit noise');

  // Reappears within checkIntervalMs -> must check immediately, not stay unsupported
  fsMock.setPin(SHA_A);
  assert.equal((await updater.checkUpdate()).status, 'update_available');

  // External sync moved pin to latest SHA -> runUpdate must not re-run installer
  fsMock.setPin(SHA_B);
  const res = await updater.runUpdate();
  assert.equal(res.status, 'up_to_date');
  assert.equal(bashCalls, 0);

  // Timeout surfaces clear error instead of partial stdout
  fsMock.setPin(SHA_A);
  mode = 'timeout';
  const errSnap = await updater.checkUpdate({ force: true });
  assert.equal(errSnap.status, 'error');
  assert.equal(errSnap.message, 'Timed out');
});

test('createSkillsUpdater settles to up_to_date after an update that leaves .pinned-commit unchanged', async () => {
  const fsMock = makeFs({ pin: SHA_A, installed: SHA_A });
  let installs = 0;
  const updater = createSkillsUpdater({
    pinFile: '/fake/.pinned-commit',
    installer: '/fake/install-claude.sh',
    fs: fsMock,
    execFile: (cmd, args, opts, cb) => {
      if (cmd === 'git') return cb(null, `${SHA_B}\trefs/heads/main\n`, '');
      installs++;
      fsMock.setInstalled(args[4]);
      return cb(null, 'ok', '');
    },
  });
  assert.equal((await updater.checkUpdate({ force: true })).status, 'update_available');
  assert.equal((await updater.handleAction('update')).status, 'updated');
  const after = await updater.checkUpdate({ force: true });
  assert.equal(after.status, 'up_to_date');
  assert.equal(after.current, SHA_B.slice(0, 7));
  assert.equal((await updater.handleAction('update')).status, 'up_to_date');
  assert.equal(installs, 1);
});

test('createSkillsUpdater reports an error when the installer exits 0 without recording the commit', async () => {
  const updater = createSkillsUpdater({
    pinFile: '/fake/.pinned-commit',
    installer: '/fake/install-claude.sh',
    fs: makeFs({ pin: SHA_A, installed: SHA_A }),
    execFile: (cmd, args, opts, cb) => cb(null, cmd === 'git' ? `${SHA_B}\trefs/heads/main\n` : 'ok', ''),
  });
  await updater.checkUpdate({ force: true });
  const snap = await updater.handleAction('update');
  assert.equal(snap.status, 'error');
  assert.match(snap.message, /did not change/);
});

test('installer survives the launcher exiting mid-update and failures surface its last line',
  { skip: process.platform === 'win32' && 'needs a POSIX bash' }, async (t) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-tool-installer-'));
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
    const pinFile = path.join(dir, '.pinned-commit');
    const installer = path.join(dir, 'install-claude.sh');
    const installed = path.join(dir, 'installed-commit');
    const remote = `(f, a, o, cb) => f === 'git' ? cb(null, '${SHA_B}\\trefs/heads/main\\n', '') : require('child_process').execFile(f, a, o, cb)`;
    fs.writeFileSync(pinFile, SHA_A);
    fs.writeFileSync(installer, `echo start; touch "${dir}/started"; sleep 0.5; echo one; echo two; printf '%s\\n' "$2" > "${installed}"\n`);
    const code = `const u = require(${JSON.stringify(path.join(__dirname, '..', 'shared', 'skills-update.js'))})
      .createSkillsUpdater({ pinFile: ${JSON.stringify(pinFile)}, installer: ${JSON.stringify(installer)}, execFile: ${remote} });
      u.runUpdate();
      setInterval(() => { if (require('fs').existsSync(${JSON.stringify(path.join(dir, 'started'))})) process.exit(0); }, 10);`;
    await new Promise((r) => spawn(process.execPath, ['-e', code], { stdio: 'inherit' }).once('exit', r));
    assert.equal(fs.existsSync(installed), false, 'launcher must exit before the installer finishes');
    for (let i = 0; i < 100 && !fs.existsSync(installed); i++) await new Promise((r) => setTimeout(r, 50));
    assert.equal(fs.readFileSync(installed, 'utf8').trim(), SHA_B);

    fs.writeFileSync(installed, SHA_A);
    fs.writeFileSync(installer, 'echo first; echo "npm test failed" >&2; exit 1\n');
    const updater = createSkillsUpdater({ pinFile, installer, execFile: eval(remote) });
    const snap = await updater.runUpdate();
    assert.deepEqual([snap.status, snap.message], ['error', 'npm test failed']);
  });

test('only one installer runs at a time across launchers, and stale locks do not block',
  { skip: process.platform === 'win32' && 'needs a POSIX bash' }, async (t) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-tool-install-lock-'));
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
    const installer = path.join(dir, 'install-claude.sh');
    const lock = path.join(dir, 'hud-update.lock');
    const runs = path.join(dir, 'runs');
    const count = () => fs.existsSync(runs) ? fs.readFileSync(runs, 'utf8').trim().split('\n').length : 0;
    fs.writeFileSync(installer, `echo run >> "${runs}"; sleep 0.6\n`);
    const run = () => new Promise((resolve) => {
      const c = spawn('bash', ['-c', INSTALL_SCRIPT, 'agent-tool', installer, SHA_B, path.join(dir, 'hud-update.log'), lock], { stdio: ['ignore', 'ignore', 'pipe'] });
      let err = '';
      c.stderr.on('data', (d) => { err += d; });
      c.once('close', (code) => resolve([code, err.trim()]));
    });

    const results = await Promise.all([run(), run(), run()]);
    assert.equal(count(), 1);
    assert.deepEqual(results.map((r) => r[0]).sort(), [0, 75, 75]);
    assert.equal(results.find((r) => r[0] === 75)[1], INSTALL_BUSY);

    // The finished installer's PID is dead: the next run takes over.
    assert.equal((await run())[0], 0);
    assert.equal(count(), 2);

    // A live PID blocks while the lock is fresh, not once it is older than any install.
    fs.writeFileSync(lock, `${process.pid}\n`);
    assert.equal((await run())[0], 75);
    const old = new Date(Date.now() - 11 * 60 * 1000);
    fs.utimesSync(lock, old, old);
    assert.equal((await run())[0], 0);
    assert.equal(count(), 3);
  });

test('redactHome hides the home directory in messages pushed to the page', () => {
  assert.equal(redactHome('fail at /home/bob/.cache/x and /home/bobby/y', '/home/bob', false), 'fail at ~/.cache/x and /home/bobby/y');
  assert.equal(redactHome('err C:\\Users\\Bob\\a c:/users/bob/b', 'C:\\Users\\Bob', true), 'err ~\\a ~/b');
  assert.equal(redactHome('no path here', '/home/bob', false), 'no path here');

  const home = os.homedir();
  const updater = createSkillsUpdater({
    pinFile: '/fake/.pinned-commit',
    installer: '/fake/install-claude.sh',
    fs: makeFs({ pin: SHA_A, installed: SHA_A }),
    execFile: (cmd, args, opts, cb) => cb(new Error(`fatal: cannot write ${path.join(home, 'secret', 'dir')}`), '', ''),
  });
  return updater.checkUpdate({ force: true }).then((snap) => {
    assert.ok(!snap.message.includes(home) || home.length < 2, snap.message);
    assert.match(snap.message, /~/);
  });
});

test('stale lock held by a zombie PID does not block the next installer',
  { skip: process.platform === 'win32' && 'needs a POSIX bash' }, async (t) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-tool-zombie-lock-'));
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
    const installer = path.join(dir, 'install-claude.sh');
    const lock = path.join(dir, 'hud-update.lock');
    fs.writeFileSync(installer, 'true\n');
    // 子行程在 sh 裡結束但 sh 不回收它：sh 還在時它是殭屍
    const holder = spawn('sh', ['-c', 'sh -c "exit 0" & echo $!; sleep 5'], { stdio: ['ignore', 'pipe', 'ignore'] });
    t.after(() => holder.kill());
    const pid = await new Promise((r) => holder.stdout.once('data', (d) => r(String(d).trim())));
    await new Promise((r) => setTimeout(r, 200));
    fs.writeFileSync(lock, `${pid}\n`);
    const code = await new Promise((resolve) => {
      spawn('bash', ['-c', INSTALL_SCRIPT, 'agent-tool', installer, SHA_B, path.join(dir, 'log'), lock], { stdio: 'ignore' }).once('close', resolve);
    });
    assert.equal(code, 0);
  });
