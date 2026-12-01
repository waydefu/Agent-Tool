'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { appArgs, localAppData } = require('../shared/app-launch');

test('app arguments: only what follows --, plus --no-sandbox for root', () => {
  assert.deepEqual(appArgs(['node', 'l.js'], 1000), []);
  assert.deepEqual(appArgs(['node', 'l.js', '--lang=en'], 1000), []);
  assert.deepEqual(appArgs(['node', 'l.js', '--', '--user-data-dir=/x'], 1000), ['--user-data-dir=/x']);
  assert.deepEqual(appArgs(['node', 'l.js', '--', '--user-data-dir=/x'], 0), ['--no-sandbox', '--user-data-dir=/x']);
});

test('app arguments: user cannot override the remote debugging flags', () => {
  const argv = ['node', 'l.js', '--', '--remote-debugging-address=0.0.0.0', '--remote-debugging-port=1', '--remote-debugging-pipe', '--user-data-dir=/x'];
  assert.deepEqual(appArgs(argv, 1000), ['--user-data-dir=/x']);
});

test('localAppData: uses LOCALAPPDATA, falls back to the home AppData\\Local when unset', () => {
  assert.equal(localAppData({ LOCALAPPDATA: 'D:\\Local' }, 'C:\\Users\\u'), 'D:\\Local');
  assert.equal(localAppData({}, 'C:\\Users\\u'), 'C:\\Users\\u\\AppData\\Local');
  assert.equal(localAppData({ LOCALAPPDATA: '' }, 'C:\\Users\\u'), 'C:\\Users\\u\\AppData\\Local');
});
