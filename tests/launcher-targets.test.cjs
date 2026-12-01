'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

function sourceFunction(source, name) {
  const start = source.indexOf('function ' + name + '(');
  assert.notEqual(start, -1, name + ' not found');
  const tail = source.slice(start);
  const end = tail.indexOf('\n}');
  assert.notEqual(end, -1, name + ' has no closing brace');
  return tail.slice(0, end + 2);
}

function loadChecks(file, port, functionNames) {
  const source = fs.readFileSync(file, 'utf8');
  const code = functionNames.map((n) => sourceFunction(source, n)).join('\n');
  const env = { URL, PORT: port };
  vm.createContext(env);
  vm.runInContext(code, env);
  return env;
}

const ag = loadChecks('antigravity-zh-tw/launch-zh-tw.js', 9339, ['isLocalDebugSocket', 'isAntigravityPage']);
const cd = loadChecks('codex-cache-watch/launch-codex-hud.js', 9340, ['isMainPage']);
const hm = loadChecks('hermes-cache-watch/launch-hermes-hud.js', 9346, ['isMainPage']);

function tab(url, port, ws = '127.0.0.1', title = 'App') {
  return { type: 'page', url, title, webSocketDebuggerUrl: 'ws://' + ws + ':' + port + '/devtools/page/1' };
}

test('Antigravity accepts local app and local debug WebSocket', () => {
  assert.equal(ag.isAntigravityPage(tab('app://antigravity/index.html', 9339)), true);
  assert.equal(ag.isAntigravityPage(tab('http://localhost:3123/', 9339)), true);
  assert.equal(ag.isAntigravityPage(tab('https://127.0.0.1:65389/c/65652377', 9339)), true);
  assert.equal(ag.isAntigravityPage(tab('https://evil.invalid/', 9339, '127.0.0.1', 'Antigravity')), false);
  assert.equal(ag.isAntigravityPage(tab('http://localhost.evil.invalid/', 9339)), false);
  assert.equal(ag.isAntigravityPage(tab('app://antigravity/', 9339, 'evil.invalid')), false);
});

test('Codex denies spoofed host, title, avatar-overlay and remote debug endpoint', () => {
  assert.equal(cd.isMainPage(tab('https://chatgpt.com/', 9340)), true);
  assert.equal(cd.isMainPage(tab('app://-/index.html', 9340)), true);
  assert.equal(cd.isMainPage(tab('app://-/index.html?initialRoute=%2Favatar-overlay', 9340)), false);
  assert.equal(cd.isMainPage(tab('https://chatgpt.com.attacker.invalid/', 9340, '127.0.0.1', 'ChatGPT')), false);
  assert.equal(cd.isMainPage(tab('https://evil.invalid/', 9340, '127.0.0.1', 'ChatGPT')), false);
  assert.equal(cd.isMainPage(tab('https://chatgpt.com/', 9340, 'evil.invalid')), false);
  assert.equal(cd.isMainPage(tab('http://localhost:5000/', 9340)), true);
});


test('unrelated files, webviews, and malformed CDP WebSocket paths are rejected', () => {
  assert.equal(ag.isAntigravityPage(tab('file:///C:/Users/test/Downloads/unrelated.html', 9339)), false);
  assert.equal(ag.isAntigravityPage(tab('vscode-webview://untrusted/content', 9339)), false);
  assert.equal(ag.isAntigravityPage(tab('app://unrelated/index.html', 9339)), false);
  assert.equal(ag.isAntigravityPage(tab('file:///C:/Users/test/AppData/Local/Programs/antigravity/index.html', 9339)), true);
  assert.equal(cd.isMainPage(tab('file:///C:/Users/test/Downloads/unrelated.html', 9340)), false);
  assert.equal(cd.isMainPage(tab('vscode-file://other/workspace', 9340)), false);
  assert.equal(cd.isMainPage(tab('app://unrelated/index.html', 9340)), false);
  assert.equal(cd.isMainPage(tab('file:///C:/Program%20Files/WindowsApps/OpenAI.Codex_2.0.0_x64__id/app/index.html', 9340)), true);
  assert.equal(ag.isAntigravityPage({...tab('app://antigravity/', 9339), webSocketDebuggerUrl: 'ws://127.0.0.1:9339/untrusted'}), false);
  assert.equal(cd.isMainPage({...tab('https://chatgpt.com/', 9340), webSocketDebuggerUrl: 'ws://127.0.0.1:9340/other'}), false);
  assert.equal(hm.isMainPage(tab('file:///usr/local/lib/hermes-agent/apps/desktop/release/linux-arm64-unpacked/resources/app.asar.unpacked/dist/index.html', 9346)), true);
  assert.equal(hm.isMainPage(tab('http://127.0.0.1:43111/', 9346)), true);
  assert.equal(hm.isMainPage(tab('hermes://main/', 9346)), true);
  assert.equal(hm.isMainPage(tab('https://evil.invalid/', 9346)), false);
  assert.equal(hm.isMainPage(tab('file:///tmp/unrelated/index.html', 9346)), false);
  assert.equal(hm.isMainPage({...tab('hermes://main/', 9346), webSocketDebuggerUrl: 'ws://evil.invalid:9346/devtools/page/1'}), false);
});

test('macOS app bundle file URLs are accepted; look-alike paths are not', () => {
  assert.equal(ag.isAntigravityPage(tab('file:///Applications/Antigravity.app/Contents/Resources/app.asar/index.html', 9339)), true);
  assert.equal(ag.isAntigravityPage(tab('file:///Users/test/Downloads/NotAntigravity.app/index.html', 9339)), false);
  assert.equal(cd.isMainPage(tab('file:///Applications/Codex.app/Contents/Resources/app.asar/index.html', 9340)), true);
  assert.equal(cd.isMainPage(tab('file:///Applications/Codex.application/index.html', 9340)), false);
  assert.equal(hm.isMainPage(tab('file:///Applications/Hermes.app/Contents/Resources/app.asar/dist/index.html', 9346)), true);
  assert.equal(hm.isMainPage(tab('file:///Applications/Hermes.app.evil/index.html', 9346)), false);
});

test('Codex package folders sort by numeric version, not by string', () => {
  const env = loadChecks('codex-cache-watch/launch-codex-hud.js', 9340, ['compareVersionDirs']);
  const dirs = ['OpenAI.Codex_26.9.0.0_x64__a', 'OpenAI.Codex_26.10.0.0_x64__a', 'OpenAI.Codex_26.2.5.0_x64__a'];
  assert.equal(dirs.slice().sort(env.compareVersionDirs).reverse()[0], 'OpenAI.Codex_26.10.0.0_x64__a');
});
