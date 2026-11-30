'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');

test('release tag is never injected into a generated PowerShell script', () => {
  const content = fs.readFileSync('.github/workflows/release.yml', 'utf8');
  assert.doesNotMatch(content, /\$\{\{\s*github\.ref_name\s*\}\}/);
  assert.match(content, /\$env:GITHUB_REF_NAME/);
  assert.match(content, /merge-base --is-ancestor HEAD origin\/main/);
  const source = content.match(/-cnotmatch '([^']+)'/);
  assert.ok(source, 'release tag must have an explicit allowlist');
  const allow = new RegExp(source[1]);
  for (const value of ['v1.0.0', 'v0.2.3', 'v1.2.3-rc.1']) {
    assert.match(value, allow);
  }
  for (const value of ['v1.2.3";echo hijacked', 'v1.2.3$(whoami)', 'v1.2.3;rm -rf', 'v01.2.3', 'test']) {
    assert.doesNotMatch(value, allow);
  }
});

test('SafeClose only closes trusted Codex roots and re-verifies PIDs before killing', () => {
  const script = fs.readFileSync('codex-cache-watch/SafeClose-Codex.ps1', 'utf8');
  const closeLine = script.split(/\r?\n/).find((line) => line.includes('Get-Process -Name ChatGPT'));
  assert.ok(closeLine, 'ChatGPT window lookup must exist');
  assert.match(closeLine, /\$rootIds\.Contains\(/, 'CloseMainWindow targets must be limited to trusted root ids');
  assert.match(script, /CreationDate/, 'snapshot must record the process creation time');
  assert.match(script, /\.StartTime/, 'kill path must compare current StartTime');
  assert.match(script, /\$proc\.Path/, 'kill path must compare the executable path');
  const killIndex = script.indexOf('Stop-Process -Force');
  const verifyIndex = script.lastIndexOf('Test-SameProcess', killIndex);
  assert.ok(killIndex > 0 && verifyIndex > 0 && verifyIndex < killIndex,
    'Stop-Process must be preceded by Test-SameProcess re-verification');
  assert.match(script, /if \(\$DryRun\)/);
});
