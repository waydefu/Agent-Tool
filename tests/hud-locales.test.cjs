'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

function makeRect(rect) {
  return {
    right: rect.left + rect.width,
    bottom: rect.top + rect.height,
    ...rect,
  };
}

function makeEl(rect, extra = {}) {
  return {
    isConnected: extra.isConnected ?? true,
    getBoundingClientRect: () => makeRect(rect),
    querySelectorAll: () => extra.buttons || [],
    parentElement: extra.parent || null,
    firstElementChild: extra.firstChild || null,
    children: extra.children || [],
  };
}

function createHudHarness(file, opts = {}) {
  const classes = new Set();
  const box = { innerHTML: '', scrollTop: 0, style: { right: '' }, onclick: null, onchange: null, onkeydown: null, onmouseover: null, onmouseout: null };
  const pill = { textContent: '', innerHTML: '', style: {}, title: '', onclick: null, onkeydown: null };
  const quota = { innerHTML: '', textContent: '', title: '' };
  const dot = { hidden: true, title: '' };
  const styleEl = { textContent: '', id: '' };
  const root = {
    dataset: {}, id: '', innerHTML: '',
    style: { top: '', right: '' },
    offsetHeight: opts.offsetHeight ?? 24,
    offsetWidth: opts.offsetWidth ?? 280,
    classList: {
      toggle(k, force) { if (force === undefined) classes.has(k) ? classes.delete(k) : classes.add(k); else if (force) classes.add(k); else classes.delete(k); },
      add(k) { classes.add(k); },
      remove(k) { classes.delete(k); },
      contains(k) { return classes.has(k); },
    },
    querySelector(selector) {
      if (selector === '.box') return box;
      if (selector === '.pill') return pill;
      if (selector === '.quota') return quota;
      if (selector === '.skills-dot') return dot;
      throw new Error('unexpected selector: ' + selector);
    },
    querySelectorAll: () => [],
  };
  let mockEls = opts.elements || {};
  let divs = opts.divs || [];
  const docListeners = {};
  const winListeners = {};
  let tickFn = null;
  const timers = [];
  const document = {
    readyState: opts.readyState || 'complete',
    hidden: opts.hidden ?? false,
    title: opts.title || '',
    body: { contains: () => true, appendChild() {} },
    head: { appendChild() {} },
    createElement: (tag) => tag === 'div' ? root : styleEl,
    getElementById: () => null,
    querySelector: (sel) => {
      if (typeof opts.querySelector === 'function') return opts.querySelector(sel);
      return mockEls[sel] || null;
    },
    querySelectorAll: (sel) => {
      if (typeof opts.querySelectorAll === 'function') return opts.querySelectorAll(sel);
      return sel === 'div' ? divs : [];
    },
    addEventListener: (ev, fn) => { docListeners[ev] = fn; },
    removeEventListener: (ev) => { delete docListeners[ev]; },
  };
  const window = {
    __agentToolLang: opts.lang || 'zh-TW',
    __APP_CONFIG__: { csrfToken: '' },
    innerWidth: opts.innerWidth ?? 1440,
    addEventListener: (ev, fn) => { winListeners[ev] = fn; },
    removeEventListener: (ev) => { delete winListeners[ev]; },
    ...(opts.windowExtra || {}),
  };
  const context = {
    document, window, URL, Date, Intl, Set, String, Number, Math, Object, Array, Promise,
    getComputedStyle: opts.getComputedStyle || (() => ({ zIndex: 'auto' })),
    location: opts.location || { href: 'http://127.0.0.1/', pathname: '/', search: '', hash: '' },
    setInterval: (fn) => { tickFn = fn; return 1; },
    clearInterval: () => {},
    setTimeout: (fn) => { timers.push(fn); return timers.length; },
    clearTimeout: () => {},
    addEventListener: () => {},
    fetch: opts.fetch || (async () => ({ ok: true, json: async () => ({ response: { groups: [{
      displayName: 'Gemini Models',
      buckets: [
        { window: '5h', remainingFraction: 0.75, resetTime: '2026-11-21T08:00:00+08:00' },
        { window: 'week', remainingFraction: null, resetTime: '2026-11-22T08:00:00+08:00' },
      ],
    }] } }) })),
  };
  vm.createContext(context);
  for (const f of ['shared/hud-kit.js', file]) vm.runInContext(fs.readFileSync(f, 'utf8'), context, { filename: f, timeout: 1000 });
  return {
    box, pill, quota, dot, styleEl, root, classes, document, window, docListeners, winListeners, timers,
    setElements(els) { mockEls = els; },
    setDivs(d) { divs = d; },
    push(data) {
      if (file.includes('codex')) window.__codexCacheHud(data);
      else if (file.includes('hermes')) window.__hermesCacheHud(data);
      else window.__agyCacheHud(data);
    },
    tick() { if (tickFn) tickFn(); },
    resize() { if (winListeners.resize) winListeners.resize(); },
    openTab(name) {
      box.onclick({ target: { closest: (sel) => sel === '[data-tab]' ? { getAttribute: () => name } : null } });
    },
    click(matchSel, val = '1') {
      box.onclick({ target: { closest: (sel) => sel === matchSel ? { getAttribute: () => val } : null }, stopPropagation() {} });
    },
  };
}

function sampleData(overrides = {}) {
  return {
    hit: 40, cache: 40, uncached: 60, output: 10, updated: '12:00:00',
    quota: [{
      name: '週額度 / 五小額度', plan: 'plus',
      buckets: [{ label: '五小時', window: '5h', remaining: 80, used: 20, reset: 'tomorrow' }],
    }],
    models: [{ name: 'model-a', calls: 1, hit: 40, zero: 0, subs: [] }],
    recent: [{
      id: 'thread-a', title: 'User 系統工具 title', parent: '', agent: '', time: '11-20',
      context: 100, hit: 40, uncached: 60, cache: 40, zero: 0,
      calls: [[40, 'model-a', 60, 40, 10]], estimated: false,
      breakdown: {
        used: 100, limit: 200, used_pct: 50, threshold: 200, since_last: 20, available: 80,
        buffer: 20, deferred_mcp: 4, deferred_sys: 2, source: 'rollout', exact: false,
        cats: [{ name: '系統工具', tokens: 40, color: '#eeeeee' }, { name: '訊息', tokens: 60, color: '#cccccc' }],
        lists: { '系統工具': ['run_command (40 tok)'], 'MCP 工具': [], Skills: [], '記憶檔案': [], '自訂代理': [] },
      },
    }],
    ...overrides,
  };
}

for (const [file, product] of [
  ['agy-cache-watch/hud.js', 'Antigravity'],
  ['codex-cache-watch/hud.js', 'Codex'],
]) {
  test(product + ' HUD English interface', () => {
    const h = createHudHarness(file, { lang: 'en', readyState: 'loading' });
    h.push(sampleData());
    if (product === 'Codex') {
      assert.match(h.quota.innerHTML, /<span class="qtag">5-hour<\/span>/);
      assert.doesNotMatch(h.quota.innerHTML, /Weekly \/ 5h/);
    }
    assert.match(h.pill.innerHTML, /Cache <b[^>]*>40%<\/b>.*Context <b[^>]*>50%<\/b>/);
    assert.match(h.box.innerHTML, /Cache &amp; models|Cache & models/);
    assert.match(h.box.innerHTML, /By model/);
    assert.match(h.box.innerHTML, /Cached input/);
    assert.match(h.box.innerHTML, /User 系統工具 title/, 'conversation titles must not be translated');
    assert.match(h.box.innerHTML, /updates when new data arrives/);
    assert.doesNotMatch(h.box.innerHTML, /every 30 seconds/);
    assert.match(h.box.innerHTML, /\d+ zero-hit/);
    assert.doesNotMatch(h.box.innerHTML, /0%×/);
    if (product === 'Codex') assert.match(h.quota.innerHTML, /^<span class="qtag">Left<\/span>/);
    h.openTab('context');
    assert.match(h.box.innerHTML, /Context breakdown|Used/);
    assert.match(h.box.innerHTML, /Built-in tools/);
    assert.match(h.box.innerHTML, /Since last update/);
    assert.doesNotMatch(h.box.innerHTML, />系統工具</);
  });

  test(product + ' HUD Traditional Chinese remains the default', () => {
    const h = createHudHarness(file, { lang: 'zh-TW', readyState: 'loading' });
    h.push(sampleData());
    assert.match(h.pill.innerHTML, /快取 <b[^>]*>40%<\/b>.*上下文 <b[^>]*>50%<\/b>/);
    assert.match(h.box.innerHTML, /快取與各模型統計/);
    assert.match(h.box.innerHTML, /有新資料時自動更新/);
    assert.match(h.box.innerHTML, /零命中 \d+ 次/);
    assert.match(h.box.innerHTML, /<em style="color:#[0-9a-f]{6}">\d+(\.\d+)?%<\/em>/, 'model rows color the hit rate');
    h.openTab('context');
    assert.match(h.box.innerHTML, /系統工具/);
  });
}

for (const [file, product] of [
  ['agy-cache-watch/hud.js', 'Antigravity'],
  ['codex-cache-watch/hud.js', 'Codex'],
  ['hermes-cache-watch/hud.js', 'Hermes'],
]) {
  test(product + ' HUD keeps skills UI accessible on empty data and respects hasInstaller: false', () => {
    const h = createHudHarness(file, { lang: 'zh-TW' });
    h.window.__agentToolSkills({ supported: true, status: 'update_available', current: '1c4e022', latest: 'abcdef0', message: '', hasInstaller: false });
    h.push({ hit: 0, cache: 0, uncached: 0, output: 0, updated: '12:00:00', quota: [], models: [], recent: [] });
    assert.equal(h.dot.hidden, false);
    assert.match(h.box.innerHTML, /skills-banner/);
    assert.match(h.box.innerHTML, /找不到安裝器/);
    assert.doesNotMatch(h.box.innerHTML, /data-skills-update="1"/);
    h.click('[data-skills-update]');
    assert.equal(h.window.__agentToolSkillsAction, undefined);
  });
}

test('English VBS launchers select the explicit language flag', () => {
  assert.match(fs.readFileSync('antigravity-zh-tw/launch-en.vbs', 'utf8'), /--lang=en/);
  assert.match(fs.readFileSync('codex-cache-watch/launch-codex-hud-en.vbs', 'utf8'), /--lang=en/);
});

test('Antigravity English quota tooltip, full labels, integer %, scrollTop, hidden guard, and GEN guard', async () => {
  let failOnce = true;
  const h = createHudHarness('agy-cache-watch/hud.js', {
    lang: 'en',
    fetch: async () => {
      if (failOnce) { failOnce = false; throw new Error('temp'); }
      return { ok: true, json: async () => ({ response: { groups: [
        { displayName: 'Gemini Models', buckets: [{ window: '5h', remainingFraction: 0.75, resetTime: '2026-11-21T08:00:00+08:00' }, { window: 'week', remainingFraction: null, resetTime: '2026-11-22T08:00:00+08:00' }] },
        { displayName: 'Claude and GPT models', buckets: [{ window: '5h', remainingFraction: 0.8, resetTime: '2026-12-19T16:00:00+08:00' }] },
      ] } }) };
    },
  });
  await new Promise((r) => setImmediate(r));
  assert.equal(h.timers.length, 1, 'schedules quotaRetry after failure');
  h.timers[0]();
  await new Promise((r) => setImmediate(r));
  assert.match(h.quota.innerHTML, /quota remaining 75%/);
  assert.match(h.quota.innerHTML, /<span title="Gemini Models">Gemini<\/span>/);
  assert.match(h.quota.innerHTML, /<span title="Claude and GPT models">Claude\/GPT<\/span>/);
  assert.equal((h.quota.innerHTML.match(/<svg/g) || []).length, 2, 'absent remainingFraction must not appear');
  assert.match(h.quota.innerHTML, /^<span class="qtag">Left<\/span>/);
  assert.doesNotMatch(h.quota.innerHTML, /class="qtag">(5h|Weekly)</, 'a single ring per group needs no window tag');

  h.push(sampleData({ hit: 92.4, recent: [{ ...sampleData().recent[0], hit: 92.4, cache: 924, uncached: 76, breakdown: { ...sampleData().recent[0].breakdown, used_pct: 61.3 } }] }));
  assert.match(h.pill.innerHTML, /Cache <b[^>]*>92%<\/b>.*Context <b[^>]*>61%<\/b>/);
  h.box.scrollTop = 99;
  h.click('[data-conv]', 'thread-a');
  assert.equal(h.box.scrollTop, 99, 'scrollTop preserved across re-render');

  // Hot-reload GEN guard: stale generation must not re-mount
  h.window.__agyHudGen = 'newer-gen';
  const prevHtml = h.box.innerHTML;
  h.push(sampleData());
  assert.equal(h.box.innerHTML, prevHtml);
});

test('Codex HUD reads live Fiber quota including exhausted 0% 使用量 / 無可用額度 button', () => {
  const future5h = Math.floor(Date.now() / 1000) + 3600;
  const futureWk = Math.floor(Date.now() / 1000) + 500000;
  const makeFiberBtn = (label, desc, pUsed, sUsed) => ({
    getAttribute: (k) => k === 'aria-label' ? label : k === 'aria-description' ? desc : null,
    __reactFiber$mock: {
      return: {
        memoizedState: {
          memoizedState: {
            usage: {
              plan_type: 'plus',
              rate_limit: {
                primary_window: { used_percent: pUsed, limit_window_seconds: 18000, reset_at: future5h },
                secondary_window: { used_percent: sUsed, limit_window_seconds: 604800, reset_at: futureWk },
              },
            },
            data: { menu: { rows: [{ hover: { text: '1 小時 7 分鐘後重設' } }, { hover: { text: '6 天 20 小時後重設' } }] } },
          },
          next: null,
        },
      },
    },
  });

  const h1 = createHudHarness('codex-cache-watch/hud.js', {
    querySelector: (sel) => sel.includes('aria-description') ? makeFiberBtn('使用額度', '5 小時用量：剩餘 9%', 91, 14) : null,
  });
  h1.push({ hit: 50, cache: 50, uncached: 50, output: 10, updated: '12:00:00', quota: [], models: [], recent: [] });
  assert.match(h1.quota.innerHTML, /<span class="qtag">每週<\/span>.*<span class="qtag">五小時<\/span>/);
  assert.doesNotMatch(h1.quota.innerHTML, /週額度 \/ 五小額度/);
  assert.match(h1.quota.innerHTML, /週額度（每週） 限額剩餘 86% \(已用 14%\).*五小額度（5 小時） 限額剩餘 9% \(已用 91%\)/);

  const h2 = createHudHarness('codex-cache-watch/hud.js', {
    querySelector: (sel) => sel.includes('使用量') ? makeFiberBtn('使用量', '無可用額度', 100, 42) : null,
  });
  h2.push({
    hit: 50, cache: 50, uncached: 50, output: 10, updated: '12:00:00',
    quota: [{ name: 'Codex', buckets: [{ label: '每週', window: 'week', remaining: 63, used: 37, reset: 'stale' }, { label: '五小時', window: '5h', remaining: 29, used: 71, reset: 'stale' }] }],
    models: [], recent: [],
  });
  assert.match(h2.quota.innerHTML, /週額度（每週） 限額剩餘 58% \(已用 42%\).*五小額度（5 小時） 限額剩餘 0% \(已用 100%\)/);
});

test('Antigravity HUD aligns left of pane-titlebar-toolbar and guards narrow windows', () => {
  const bar = makeEl({ left: 257, top: 4, width: 863, height: 42 }, { firstChild: makeEl({ left: 257, top: 11, width: 307, height: 28 }) });
  const h = createHudHarness('agy-cache-watch/hud.js', {
    innerWidth: 1460, offsetHeight: 24, offsetWidth: 300,
    elements: {
      '[data-testid="pane-titlebar-toolbar"]': makeEl({ left: 1053, top: 11, width: 68, height: 28 }, { parent: bar, buttons: [makeEl({ left: 1053, top: 11, width: 28, height: 28 })] }),
      '[data-testid="toggle-maximize-pane"]': makeEl({ left: 1297, top: 11, width: 28, height: 28 }),
      '[data-testid="toggle-aux-sidebar"]': makeEl({ left: 1329, top: 11, width: 28, height: 28 }),
      '[data-testid="custom-window-controls"]': makeEl({ left: 1365, top: 0, width: 96, height: 46 }),
    },
  });
  assert.match(h.styleEl.textContent, /#agy-cache-hud\{[^}]*right:172px;[^}]*z-index:40;/);
  assert.equal(h.root.style.right, '415px');
  assert.equal(h.root.style.top, '13px');
  assert.equal(h.classes.has('compact'), false);

  h.setElements({
    '[data-testid="pane-titlebar-toolbar"]': makeEl({ left: 1310, top: 11, width: 68, height: 28 }, { parent: bar, buttons: [makeEl({ left: 1310, top: 11, width: 28, height: 28 })] }),
    '[data-testid="toggle-maximize-pane"]': makeEl({ left: 1297, top: 11, width: 28, height: 28 }),
  });
  h.tick();
  assert.equal(h.root.style.right, String(1460 - 1297 + 8) + 'px');

  h.setElements({
    '[data-testid="toggle-maximize-pane"]': makeEl({ left: 1297, top: 11, width: 28, height: 28 }),
    '[data-testid="side-panel-new-tab-button"]': makeEl({ left: 1253, top: 13, width: 24, height: 24 }),
  });
  h.tick();
  assert.equal(h.root.style.right, String(1460 - 1253 + 8) + 'px');

  const narrowBar = makeEl({ left: 257, top: 4, width: 380, height: 42 }, { firstChild: makeEl({ left: 257, top: 11, width: 140, height: 28 }) });
  h.setElements({ '[data-testid="pane-titlebar-toolbar"]': makeEl({ left: 560, top: 11, width: 68, height: 28 }, { parent: narrowBar, buttons: [makeEl({ left: 560, top: 11, width: 28, height: 28 })] }) });
  h.tick();
  assert.equal(h.classes.has('compact'), true);

  h.window.innerWidth = 420;
  h.setElements({ '[data-testid="pane-titlebar-toolbar"]': makeEl({ left: 320, top: 11, width: 68, height: 28 }, { parent: makeEl({ left: 0, top: 4, width: 390, height: 42 }), buttons: [makeEl({ left: 320, top: 11, width: 28, height: 28 })] }) });
  h.tick();
  assert.equal(h.box.style.right, '-74px');

  h.setElements({});
  h.tick();
  assert.equal(h.root.style.top, '');
  assert.equal(h.root.style.right, '');
  assert.equal(h.box.style.right, '');
});

test('Codex HUD guards z-index/narrow/hidden, detects active thread, pins/evicts cleanly, caps list, and hovers sparkline', () => {
  let invalidateCount = 0;
  const threadB = '01a28c73-c613-7ad0-9000-000000000002';
  const menuBar = makeEl({ left: 0, top: 0, width: 1920, height: 43 }, { children: [makeEl({ left: 122, top: 6, width: 279, height: 31 })] });
  const liveBtn = {
    getAttribute: () => null,
    __reactFiber$mock: { return: { memoizedState: { memoizedState: { usage: { rate_limit: { primary_window: { used_percent: 10, limit_window_seconds: 18000, reset_at: Math.floor(Date.now() / 1000) + 3600 } } }, current: { queryClient: { invalidateQueries: () => { invalidateCount++; } } } }, next: null } } },
  };
  const h = createHudHarness('codex-cache-watch/hud.js', {
    innerWidth: 1920, offsetHeight: 23, offsetWidth: 228, hidden: true,
    divs: [menuBar],
    getComputedStyle: (el) => ({ zIndex: el === menuBar ? '40' : 'auto' }),
    querySelector: (sel) => sel === '[data-above-composer-conversation-id]' ? { getAttribute: () => threadB } : sel.includes('aria-description') ? liveBtn : null,
  });
  const recent = Array.from({ length: 10 }, (_, idx) => ({
    id: `01a28c73-c613-7ad0-9000-${String(idx + 1).padStart(12, '0')}`,
    title: `Conv ${idx + 1}`, parent: '', agent: '', time: '12-19', context: 100,
    hit: idx === 1 ? 88 : 50, uncached: idx === 1 ? 12 : 50, cache: idx === 1 ? 88 : 50, zero: 0,
    calls: [[80, 'gpt-6.2', 20, 80, 10]], estimated: false,
    breakdown: { used: idx === 1 ? 80 : 10, limit: 100, used_pct: idx === 1 ? 80 : 10, threshold: 90, since_last: 5, available: 20, buffer: 10, deferred_mcp: 0, deferred_sys: 0, source: 'rollout', exact: false, cats: [{ name: '訊息', tokens: 50, color: '#cccccc' }], lists: { 'MCP 工具': [], Skills: [], '記憶檔案': [], '自訂代理': [] } },
  }));
  h.push({ hit: 60, cache: 600, uncached: 400, output: 100, updated: '13:59:00', quota: [], models: [{ name: 'gpt-6.2', calls: 10, hit: 60, zero: 0, subs: [] }], recent });

  assert.match(h.styleEl.textContent, /#codex-cache-hud\{[^}]*z-index:45;/);
  assert.match(h.styleEl.textContent, /var\(--codex-window-zoom,1\)/);
  assert.doesNotMatch(h.styleEl.textContent, /\.quota>span:first-child\{position:absolute;/);
  assert.equal(h.root.style.top, '10px');
  assert.equal(invalidateCount, 0, 'must not invalidate quota query while hidden');
  assert.match(h.box.innerHTML, /<h4>目前對話<\/h4>/);
  assert.match(h.pill.innerHTML, /上下文 <b style="color:#d29922">80%<\/b>/);
  assert.equal((h.box.innerHTML.match(/data-conv="/g) || []).length, 6);

  h.box.scrollTop = 123;
  h.click('[data-toggle-all-convs]');
  assert.equal((h.box.innerHTML.match(/data-conv="/g) || []).length, 10);
  assert.equal(h.box.scrollTop, 123);

  h.box.onchange({ target: { matches: (s) => s === '[data-main-picker]', value: recent[4].id } });
  assert.match(h.box.innerHTML, /<h4>已鎖定對話<\/h4>/);
  h.openTab('context');
  assert.match(h.box.innerHTML, /value="01a28c73-c613-7ad0-9000-000000000005" selected/);
  assert.doesNotMatch(h.box.innerHTML, /90 ▾/);
  assert.equal(h.box.scrollTop, 0);

  // Evicted pinnedId clears inspectId back to auto-detected threadB
  h.push({ hit: 60, cache: 600, uncached: 400, output: 100, updated: '14:00:00', quota: [], models: [{ name: 'gpt-6.2', calls: 10, hit: 60, zero: 0, subs: [] }], recent: recent.slice(0, 2) });
  assert.match(h.box.innerHTML, /value="01a28c73-c613-7ad0-9000-000000000002" selected/);

  h.document.hidden = false;
  h.docListeners.visibilitychange();
  assert.equal(invalidateCount, 1);

  h.window.innerWidth = 700; h.resize();
  assert.equal(h.classes.has('compact'), true);
  h.window.innerWidth = 420; h.resize();
  assert.equal(h.box.style.right, '-140px');

  const tipEl = { textContent: '', classList: { contains: (c) => c === 'spark-tip' }, getAttribute: (k) => k === 'data-default' ? 'default tip' : null };
  const barEl = { closest: (s) => s === '.spark' ? { nextElementSibling: tipEl } : null, getAttribute: (k) => k === 'data-tip' ? 'gpt-6.2 · 80%' : null };
  h.box.onmouseover({ target: { closest: (s) => s === '[data-tip]' ? barEl : null } });
  assert.equal(tipEl.textContent, 'gpt-6.2 · 80%');
  h.box.onmouseout({ target: { closest: (s) => s === '[data-tip]' ? barEl : null } });
  assert.equal(tipEl.textContent, 'default tip');
});

test('Hermes HUD renders localization, fallback anchor, font vars, pinning, compact guard, stale/unavailable quota, and GEN guard', () => {
  for (const lang of ['zh-TW', 'en']) {
    const h = createHudHarness('hermes-cache-watch/hud.js', {
      lang, innerWidth: 1280, offsetHeight: 26, offsetWidth: 240,
      elements: { '[data-slot="portal-chat-bar-tools"]': makeEl({ left: 1032, top: 7, width: 96, height: 48 }, { parent: makeEl({ left: 481, top: 7, width: 792, height: 48 }) }) },
    });
    const recent = Array.from({ length: 10 }, (_, i) => ({
      id: i === 0 ? 's-main' : `s-${i + 1}`,
      title: i === 0 ? 'Main <script>' : `Chat ${i + 1}`,
      parent: '', agent: '', time: '11-28 12:00',
      calls: 4, hit: i === 3 ? 41.2 : 80, uncached: i === 3 ? 588 : 200, cache: i === 3 ? 412 : 800, output: 50,
    }));
    h.push({
      hit: 75, cache: 900, uncached: 300, output: 75, updated: '12:00:00',
      quota: [{ name: '週額度 / 五小額度', buckets: [{ window: 'week', label: '每週', remaining: 90, used: 10, reset: '12/05 01:54 重置' }, { window: '5h', label: '五小時', remaining: 100, used: 0, reset: '11/28 06:54 已重置' }] }],
      models: [{ name: 'gpt-5.4', calls: 6, hit: 75, uncached: 300, cache: 900, output: 75, subs: [] }],
      recent,
    });
    assert.equal(h.root.style.right, String(1280 - 1032 + 8) + 'px');
    assert.match(h.pill.innerHTML, /80%/);
    assert.doesNotMatch(h.box.innerHTML, /<script>/);
    assert.match(h.quota.innerHTML, lang === 'zh-TW' ? /<span>GPT 剩餘<\/span>/ : /<span>GPT left<\/span>/);
    assert.match(h.quota.innerHTML, lang === 'zh-TW' ? /<span class="qtag">每週<\/span>.*<span class="qtag">五小時<\/span>/ : /<span class="qtag">Weekly<\/span>.*<span class="qtag">5-hour<\/span>/);
    assert.match(h.box.innerHTML, lang === 'zh-TW' ? /近 30 天 Hermes 對話/ : /Hermes 30-day cache hit/);
    assert.equal((h.box.innerHTML.match(/data-conv="/g) || []).length, 6);

    h.box.scrollTop = 77;
    h.click('[data-toggle-all-convs]');
    assert.equal((h.box.innerHTML.match(/data-conv="/g) || []).length, 10);
    assert.equal(h.box.scrollTop, 77);

    // Pinning switches displayed conversation and rounds integer %
    h.box.onchange({ target: { matches: (s) => s === '[data-main-picker]', value: 's-4' } });
    assert.match(h.pill.innerHTML, /41%/);
    assert.match(h.box.innerHTML, lang === 'zh-TW' ? /<h4>已鎖定對話<\/h4>/ : /<h4>Pinned conversation<\/h4>/);
    h.click('[data-unpin]');

    // Stale and unavailable quota
    h.push({ hit: 0, cache: 0, uncached: 0, output: 0, updated: '12:00:00', quotaStatus: 'stale', quotaUpdated: '11:59:00', quota: [{ name: '週額度 / 五小額度', buckets: [{ window: 'week', remaining: 90, used: 10, reset: '' }] }], models: [], recent: [] });
    assert.match(h.quota.innerHTML, lang === 'en' ? /stale/i : /過期/);
    h.push({ quotaStatus: 'unavailable', quota: [], models: [], recent: [] });
    assert.match(h.quota.textContent, lang === 'en' ? /unavailable/i : /不可用/);

    // Narrow bar triggers compact; disappearing anchor clears compact and offsets
    h.setElements({ '[data-slot="portal-chat-bar-tools"]': makeEl({ left: 320, top: 7, width: 96, height: 48 }, { parent: makeEl({ left: 100, top: 7, width: 320, height: 48 }) }) });
    h.tick();
    assert.equal(h.classes.has('compact'), true);
    h.setElements({});
    h.tick();
    assert.equal(h.classes.has('compact'), false);
    assert.equal(h.root.style.top, '');
    assert.equal(h.root.style.right, '');

    // Hot-reload GEN guard
    h.window.__hermesHudGen = 'newer';
    const snapshot = h.box.innerHTML;
    h.push({ hit: 99, cache: 99, uncached: 1, output: 0, updated: '12:01:00', quota: [], models: [], recent });
    assert.equal(h.box.innerHTML, snapshot);
  }
});

test('Antigravity quota labels both windows when a group has two rings', async () => {
  const h = createHudHarness('agy-cache-watch/hud.js', {
    lang: 'zh-TW',
    fetch: async () => ({ ok: true, json: async () => ({ response: { groups: [
      { displayName: 'Gemini Models', buckets: [{ window: '5h', remainingFraction: 0.75, resetTime: '2026-11-21T08:00:00+08:00' }, { window: 'week', remainingFraction: 0.4, resetTime: '2026-11-22T08:00:00+08:00' }] },
    ] } }) }),
  });
  await new Promise((r) => setImmediate(r));
  assert.match(h.quota.innerHTML, /^<span class="qtag">剩餘<\/span>/);
  assert.match(h.quota.innerHTML, /<span class="qtag">五小時<\/span><svg.*<span class="qtag">每週<\/span><svg/);
});
