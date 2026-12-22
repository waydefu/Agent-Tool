// 注入 ChatGPT / Codex Desktop 視窗的快取命中、模型額度與上下文結構面板。
// 資料由 launch-codex-hud.js 呼叫 window.__codexCacheHud(data) 推入。
(() => {
  const GEN = String(Date.now());
  window.__codexHudGen = GEN;

  const css = `
#codex-cache-hud{position:fixed;top:10px;right:148px;z-index:45;font:calc(var(--text-xs,13px)*clamp(.75,var(--codex-window-zoom,1),1.6))/1.45 var(--font-sans-default,system-ui,"Microsoft JhengHei",sans-serif);font-variant-numeric:tabular-nums;color:#e6e6e6;-webkit-app-region:no-drag;display:flex;align-items:center;gap:.6em;user-select:none}
#codex-cache-hud.compact .quota{display:none}
#codex-cache-hud.compact2 .pill-ctx{display:none}
#codex-cache-hud.hide-hud{visibility:hidden}
#codex-cache-hud .quota{font-size:.92em;color:#b2b2bc;white-space:nowrap;cursor:default;display:flex;align-items:center;gap:.3em;padding:.22em .75em;border-radius:1em;background:#2a2a30;border:1px solid #3a3a42}
#codex-cache-hud .quota b{font-weight:600}
#codex-cache-hud .quota .qtag{font-size:.84em;color:#9a9aa6;margin-left:.15em;font-weight:600;letter-spacing:.2px}
#codex-cache-hud .quota svg{display:block;width:1.9em;height:1.9em}
#codex-cache-hud .quota .sep{margin:0 .3em;color:#55555c}
#codex-cache-hud .pill{cursor:pointer;padding:.22em .75em;border-radius:1em;background:#2a2a30;border:1px solid #3a3a42;white-space:nowrap;transition:background .15s;display:flex;align-items:center;gap:.38em;font-size:.96em}
#codex-cache-hud .pill:hover{background:#34343c}#codex-cache-hud .pill b{font-weight:600}
#codex-cache-hud .pill:focus-visible,#codex-cache-hud .skills-dot:focus-visible,#codex-cache-hud .tab:focus-visible,#codex-cache-hud [role="button"]:focus-visible,#codex-cache-hud .mini-ctx:focus-visible,#codex-cache-hud .fold-hd:focus-visible,#codex-cache-hud .picker:focus-visible,#codex-cache-hud .conv:focus-visible,#codex-cache-hud .badge:focus-visible,#codex-cache-hud .link:focus-visible,#codex-cache-hud .pin-btn:focus-visible{outline:2px solid #79b8ff;outline-offset:2px}
@media (prefers-reduced-motion:reduce){#codex-cache-hud *{transition:none!important}}
#codex-cache-hud .ctx-dot{width:.5em;height:.5em;border-radius:50%;display:inline-block;flex-shrink:0}
#codex-cache-hud .pill-sep{color:#6e6e78;margin:0 .1em}
#codex-cache-hud .skills-dot{cursor:pointer;border:1px solid #2e6bc6;background:#1c3252;color:#79b8ff;border-radius:999px;width:1.5em;height:1.5em;line-height:1;font-size:.9em;font-weight:700;padding:0;display:inline-flex;align-items:center;justify-content:center;flex-shrink:0}
#codex-cache-hud .skills-dot[hidden]{display:none}
#codex-cache-hud .skills-dot:hover{background:#25426b;color:#fff}
#codex-cache-hud .skills-banner{display:flex;align-items:center;justify-content:space-between;gap:.5em;margin:0 0 .65em;padding:.45em .65em;background:#1c2a40;border:1px solid #2e4e7a;border-radius:.45em;font-size:.86em;color:#c9dcf7}
#codex-cache-hud .skills-foot{display:flex;align-items:center;justify-content:space-between;gap:.5em;margin-top:.45em;padding-top:.45em;border-top:1px solid #2a2a32;font-size:.82em;color:#9a9aa6}
#codex-cache-hud .skills-banner .link,#codex-cache-hud .skills-foot .link{margin:0}
#codex-cache-hud .box{display:none;position:absolute;right:0;top:2.4em;width:clamp(380px,29em,calc(100vw - 16px));max-width:calc(100vw - 16px);max-height:80vh;overflow:auto;padding:0 1.05em .95em;background:#1e1e24;border:1px solid #3a3a42;border-radius:.75em;box-shadow:0 10px 28px #000a;font-size:calc(var(--text-sm,var(--font-ui-size,14px))*clamp(.75,var(--codex-window-zoom,1),1.6))}
#codex-cache-hud.open .box{display:block}
#codex-cache-hud .tabs{position:sticky;top:0;z-index:2;display:flex;gap:.4em;margin:0 -1.05em .7em;padding:.8em 1.05em .6em;background:#1e1e24;border-bottom:1px solid #2a2a32}
#codex-cache-hud .tab{flex:1;text-align:center;padding:.4em 0;border-radius:.45em;cursor:pointer;color:#a8a8b2;font-size:.92em;font-weight:500;background:#16161b;border:1px solid #2d2d35}
#codex-cache-hud .tab.active{background:#2c2c35;color:#fff;border-color:#42424f}
#codex-cache-hud .card-head{display:flex;align-items:center;justify-content:space-between;gap:.4em;margin:0 0 .4em}
#codex-cache-hud .card-head h4{margin:0;display:flex;align-items:center;gap:.35em}
#codex-cache-hud .mini-ctx{margin:.55em 0 .3em;cursor:pointer}
#codex-cache-hud .mini-ctx-lbl{display:flex;justify-content:space-between;font-size:.86em;color:#a8a8b2;margin-bottom:.2em}
#codex-cache-hud .spark-tip{font-size:.86em;color:#9a9aa6;min-height:1.3em;margin:.15em 0 .35em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#codex-cache-hud .conv-wrap{display:flex;align-items:center;gap:.2em}
#codex-cache-hud .conv-wrap .conv{flex:1;min-width:0}
#codex-cache-hud .pin-btn{flex-shrink:0;cursor:pointer;border:1px solid transparent;background:transparent;color:#8b8b96;font-size:.95em;line-height:1;padding:.2em .4em;border-radius:.3em}
#codex-cache-hud .pin-btn:hover{background:#2c2c33;color:#e6e6e6}
#codex-cache-hud .pin-btn.active{color:#79b8ff;border-color:#2e4369;background:#1c2536}
#codex-cache-hud h4{margin:.9em 0 .35em;font-size:.88em;color:#a8a8b2;font-weight:500}
#codex-cache-hud .bar{display:flex;height:.48em;border-radius:.25em;overflow:hidden;background:#2f2f37;margin:.4em 0 .6em}
#codex-cache-hud .bar span{display:block;height:100%}
#codex-cache-hud .row{display:grid;grid-template-columns:.75em 1fr auto 4.6em;gap:.55em;align-items:center;padding:.22em 0}
#codex-cache-hud .row i{width:.65em;height:.65em;border-radius:2px;display:inline-block}
#codex-cache-hud .row span.dotted{text-decoration:underline dotted #777;text-underline-offset:3px}
#codex-cache-hud .row em{font-style:normal;text-align:right;color:#d2d2d8}
#codex-cache-hud .subrow{display:grid;grid-template-columns:1em 1fr auto 4.6em;gap:.55em;align-items:center;padding:.15em 0 .15em .85em;font-size:.88em;color:#a8a8b2}
#codex-cache-hud .subrow .tree{color:#6a6a75;font-family:monospace}
#codex-cache-hud .subrow em{font-style:normal;text-align:right;color:#c2c2cb}
#codex-cache-hud .badge{display:inline-block;margin-left:.4em;padding:.05em .45em;border-radius:.6em;background:#2b2b34;border:1px solid #40404c;color:#b2bdd8;font-size:.82em;line-height:1.45;cursor:pointer;vertical-align:middle}
#codex-cache-hud .badge:hover{background:#373743;color:#fff}
#codex-cache-hud .conv{cursor:pointer;grid-template-columns:1fr auto 4.4em;border-radius:.35em;padding:.28em .42em}
#codex-cache-hud .conv:hover{background:#2c2c33}
#codex-cache-hud .conv span:first-child{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#codex-cache-hud .cur{background:#26262e;border:1px solid #34343e;border-radius:.55em;padding:.7em .85em}
#codex-cache-hud .spark{display:flex;align-items:flex-end;gap:1px;height:2.1em;background:#1b1b21;border-radius:.3em;padding:.2em;margin:.35em 0 .28em;overflow:hidden}
#codex-cache-hud .spark span{flex:1 1 0;min-width:0;border-radius:1px}
#codex-cache-hud .muted{color:#9a9aa6}
#codex-cache-hud .link{color:#79b8ff;cursor:pointer;font-size:.86em;margin:.2em 0 .28em;padding:.2em .55em;background:#1c2536;border:1px solid #2e4369;border-radius:.38em;display:inline-block}
#codex-cache-hud .link:hover{background:#25334a;text-decoration:none}
#codex-cache-hud .picker{width:100%;margin-bottom:.65em;padding:.35em .55em;background:#16161b;color:#e6e6e6;border:1px solid #3a3a42;border-radius:.42em;font:.92em/1.4 var(--font-sans-default,system-ui,"Microsoft JhengHei",sans-serif)}
#codex-cache-hud .ctx-head{display:flex;justify-content:space-between;align-items:baseline;font-size:1.12em;font-weight:600;margin-bottom:.35em}
#codex-cache-hud .ctx-head small{font-weight:400;color:#a8a8b2;font-size:.86em}
#codex-cache-hud .thresh{display:flex;justify-content:space-between;align-items:center;margin:.6em 0 .35em;font-size:.95em}
#codex-cache-hud .fold{border-top:1px solid #2d2d35;margin-top:.55em;padding-top:.35em}
#codex-cache-hud .fold-hd{display:flex;justify-content:space-between;align-items:center;padding:.35em .15em;cursor:pointer;color:#d2d2d8}
#codex-cache-hud .fold-hd:hover{color:#fff}
#codex-cache-hud .fold-bd{padding:.3em 0 .35em 1em;max-height:11em;overflow:auto;font-size:.86em;color:#a8a8b2}
#codex-cache-hud .fold-bd div{padding:.15em 0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#codex-cache-hud .foot{display:flex;justify-content:space-between;align-items:center;margin-top:.7em;font-size:.82em}
#codex-cache-hud .box::-webkit-scrollbar,#codex-cache-hud .fold-bd::-webkit-scrollbar{width:5px;height:5px}
#codex-cache-hud .box::-webkit-scrollbar-thumb,#codex-cache-hud .fold-bd::-webkit-scrollbar-thumb{background:#43434f;border-radius:3px}
#codex-cache-hud .box::-webkit-scrollbar-track,#codex-cache-hud .fold-bd::-webkit-scrollbar-track{background:transparent}
`;

  const LANG = window.__agentToolLang === 'en' ? 'en' : 'zh-TW';
  const t = (zh, en) => LANG === 'en' ? en : zh;
  const categories = { '訊息': 'Messages', '系統工具': 'Built-in tools', 'MCP 工具': 'MCP tools',
    '系統提示': 'System prompt', 'Skills': 'Skills', 'MCP 伺服器指示': 'MCP server instructions',
    '記憶檔案': 'Memory files', '自訂代理': 'Custom agents' };
  const cat = (name) => LANG === 'en' ? (categories[name] || name) : name;
  const listLabel = (name) => LANG === 'en' ? String(name).replaceAll('（延遲載入）', ' (deferred)').replaceAll('（主控代理）', ' (primary agent)') : name;
  const color = (h) => (h >= 70 ? '#2f81f7' : h >= 40 ? '#d29922' : '#f85149');
  const qcolor = (p) => (p >= 50 ? '#5a9a4a' : p >= 20 ? '#d29922' : '#f85149');
  const wan = (n) => {
    const v = Number(n || 0);
    if (LANG === 'en') return Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 }).format(v);
    if (v >= 100000000) return (v / 100000000).toFixed(2) + '億';
    return v >= 10000 ? (v / 10000).toFixed(1) + '萬' : v.toLocaleString();
  };
  const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  // 自動偵測目前開著的對話 ID（優先新版輸入框與側欄屬性，再退回網址、舊屬性與標題比對）
  const extractUuid = (s) => (String(s || '').match(/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/i)?.[1] || '').toLowerCase();
  function selectedId() {
    const comp = document.querySelector('[data-above-composer-conversation-id]');
    const compId = extractUuid(comp?.getAttribute?.('data-above-composer-conversation-id'));
    if (compId) return compId;
    const row = document.querySelector('[data-app-action-sidebar-thread-active="true"], [data-app-action-sidebar-thread-row][aria-current="page"], [data-app-action-sidebar-thread-selected="true"]');
    const rowId = extractUuid(row?.getAttribute?.('data-sidebar-archive-thread-id') || row?.getAttribute?.('data-app-action-sidebar-thread-id'));
    if (rowId) return rowId;
    const href = location.href + ' ' + location.pathname + ' ' + location.search;
    const m = extractUuid(href);
    if (m) return m;
    const el = document.querySelector('[data-thread-id][data-selected="true"], [data-thread-id][aria-current="page"], [aria-selected="true"][data-thread-id], a[aria-current="page"][href*="-"]');
    if (el) {
      const tid = extractUuid(el.getAttribute?.('data-thread-id') || el.getAttribute?.('href'));
      if (tid) return tid;
    }
    const winTitle = (document.title || '').split(' - ')[0].trim();
    if (winTitle && data?.recent) {
      const hit = data.recent.find((c) => c.title && (c.title === winTitle || winTitle.startsWith(c.title)));
      if (hit) return hit.id;
    }
    return '';
  }

  let root, data = null, shown = '', activeTab = 'cache', inspectId = '', pinnedId = '', showAllConvs = false;
  let skillsState = null, listenersBound = false;
  let expanded = new Set(), openFolds = new Set(), openKids = new Set(), openCurKids = false;
  let lastFullWidth = 0, layoutObserver = null, observedEl = null;
  const ctxColor = (p) => (p >= 90 ? '#f85149' : p >= 75 ? '#d29922' : '#4a4a55');
  const ctxTextColor = (p) => (p >= 90 ? '#f85149' : p >= 75 ? '#d29922' : '#d2d2d8');
  const DEFAULT_CONVS_LIMIT = 6;
  const pctInt = (v) => Math.round(Number(v) || 0);
  function syncSkillsDot() {
    if (!root || typeof root.querySelector !== 'function') return;
    const dot = root.querySelector('.skills-dot');
    if (!dot) return;
    const avail = !!(skillsState && skillsState.supported && skillsState.status === 'update_available');
    dot.hidden = !avail;
    if (avail) dot.title = `${t('技能有更新', 'Skills update available')}: ${skillsState.current} → ${skillsState.latest}`;
  }
  function triggerSkills(action) {
    if (!skillsState || !skillsState.supported) return;
    if (action === 'update' && skillsState.hasInstaller === false) return;
    window.__agentToolSkillsAction = action;
    skillsState = { ...skillsState, status: action === 'update' ? 'updating' : 'checking', message: '' };
    syncSkillsDot();
    if (data) render();
  }
  function renderSkillsBanner() {
    if (!skillsState || !skillsState.supported || skillsState.status !== 'update_available') return '';
    const act = skillsState.hasInstaller === false
      ? `<span class="muted">${t('找不到安裝器', 'Installer missing')}</span>`
      : `<button type="button" class="link" data-skills-update="1">${t('更新', 'Update')}</button>`;
    return `<div class="skills-banner"><span>${t('技能有更新', 'Skills update')} (${esc(skillsState.current)} → ${esc(skillsState.latest)})</span>${act}</div>`;
  }
  function renderSkillsFoot() {
    if (!skillsState || !skillsState.supported) return '';
    const s = skillsState;
    const txt = s.status === 'checking' ? t('檢查中…', 'Checking…')
      : s.status === 'updating' ? t('更新中…', 'Updating…')
      : s.status === 'update_available' ? (s.hasInstaller === false ? t('有新版本（缺安裝器）', 'Update (installer missing)') : `${t('有新版本', 'Update')}: ${esc(s.latest)}`)
      : s.status === 'up_to_date' ? t('已是最新', 'Up to date')
      : s.status === 'updated' ? (s.message ? t('外掛已更新（正本未改）', 'Plugin updated (pin unchanged)') : t('已更新', 'Updated'))
      : s.status === 'error' ? `${t('失敗', 'Failed')}${s.message ? ': ' + esc(s.message) : ''}`
      : t('尚未檢查', 'Not checked');
    const busy = s.status === 'checking' || s.status === 'updating';
    const btn = busy ? '' : (s.status === 'update_available' && s.hasInstaller !== false)
      ? `<button type="button" class="link" data-skills-update="1">${t('更新', 'Update')}</button>`
      : `<button type="button" class="link" data-skills-check="1">${t('檢查', 'Check')}</button>`;
    return `<div class="skills-foot"><span title="${esc(s.message || '')}">${t('技能', 'Skills')} ${esc(s.current || '')} · ${txt}</span>${btn}</div>`;
  }

  function visibleRect(el) {
    if (!el || typeof el.getBoundingClientRect !== 'function') return null;
    const r = el.getBoundingClientRect();
    return r && r.width > 0 && r.height > 0 ? r : null;
  }

  function findMenuBar() {
    if (observedEl && (observedEl.isConnected === undefined || observedEl.isConnected) && visibleRect(observedEl)) {
      return observedEl;
    }
    if (typeof document.querySelectorAll !== 'function') return null;
    for (const el of document.querySelectorAll('div')) {
      const r = visibleRect(el);
      if (!r || Math.abs(r.top) > 1 || Math.abs(r.left) > 1 || r.height < 36 || r.height > 90) continue;
      if (typeof getComputedStyle === 'function' && getComputedStyle(el).zIndex === '40') return el;
    }
    return null;
  }

  function place() {
    const winW = typeof window.innerWidth === 'number' ? window.innerWidth : null;
    if (!root || !root.style || winW === null) return;
    const rightPx = 148;
    const menuBar = findMenuBar();
    const mbRect = visibleRect(menuBar);
    if (mbRect) {
      const h = root.offsetHeight || 23;
      root.style.top = `${Math.max(4, Math.round(mbRect.top + (mbRect.height - h) / 2))}px`;
    } else {
      root.style.top = '';
    }

    // 窄視窗保護：空間放不下額度環＋快取藥丸時暫時隱藏額度環，避免撞上左側選單列。
    const hudRight = winW - rightPx;
    if (root.classList && typeof root.classList.contains === 'function') {
      let minLeft = 12;
      if (menuBar && menuBar.children) {
        for (const c of menuBar.children) {
          const cr = visibleRect(c);
          if (cr && cr.right < hudRight) minLeft = Math.max(minLeft, cr.right + 12);
        }
      }
      const avail = hudRight - minLeft;
      const cl = root.classList;
      // 三段降級：完整 → compact（隱藏額度環）→ compact2（藥丸只留快取%）→ 仍放不下則隱藏整個 HUD。
      // 先還原成完整狀態再量測，避免用降級後的寬度誤判。
      cl.remove('compact', 'compact2', 'hide-hud');
      const fullW = root.offsetWidth;
      if (fullW > 0) lastFullWidth = fullW;
      if (fullW > 0 && avail < fullW) {
        cl.add('compact');
        if (avail < root.offsetWidth) {
          cl.add('compact2');
          if (avail < root.offsetWidth) cl.add('hide-hud');
        }
      }
    }

    // 避免極窄視窗或放大時下拉面板超出左右邊界：先套用原邏輯，再用實際矩形夾回 8px 內。
    const box = root.querySelector?.('.box');
    if (box && box.style) {
      const maxW = box.offsetWidth > 0 ? Math.min(box.offsetWidth, winW - 16) : Math.min(420, winW - 16);
      const overflowLeft = maxW + 8 - hudRight;
      box.style.right = overflowLeft > 0 ? `${-Math.round(Math.min(overflowLeft, rightPx - 8))}px` : '';
      if (typeof box.getBoundingClientRect === 'function' && box.offsetWidth > 0) {
        const br = box.getBoundingClientRect();
        let shift = 0;
        if (br.left < 8) shift = 8 - br.left;
        else if (br.right > winW - 8) shift = (winW - 8) - br.right;
        if (shift) {
          const cur = parseFloat(box.style.right) || 0;
          box.style.right = `${Math.round((cur - shift) * 100) / 100}px`;
        }
      }
    }
  }

  function observeLayout() {
    if (typeof ResizeObserver !== 'function') return;
    if (window.__codexHudGen !== GEN) {
      if (layoutObserver) { layoutObserver.disconnect(); layoutObserver = null; observedEl = null; }
      return;
    }
    const target = findMenuBar();
    if (target === observedEl) return;
    if (layoutObserver) layoutObserver.disconnect();
    observedEl = target;
    if (!target) { layoutObserver = null; return; }
    layoutObserver = new ResizeObserver(() => {
      if (window.__codexHudGen !== GEN) { layoutObserver.disconnect(); layoutObserver = null; observedEl = null; return; }
      place();
    });
    layoutObserver.observe(target);
  }

  function mount() {
    if (window.__codexHudGen !== GEN) return null;
    if (root && document.body && document.body.contains(root)) return root;
    if (!document.body || !document.head) return null;
    document.querySelectorAll('#codex-cache-hud, #codex-cache-hud-style').forEach((el) => el.remove());
    const st = document.createElement('style');
    st.id = 'codex-cache-hud-style';
    st.textContent = css + `#codex-cache-hud:not([data-gen="${GEN}"]){display:none!important}`;
    document.head.appendChild(st);

    root = document.createElement('div');
    root.id = 'codex-cache-hud';
    root.dataset.gen = GEN;
    root.innerHTML = `<span class="quota"></span><div class="pill" role="button" tabindex="0">${t('快取', 'Cache')} <b>…</b></div><button type="button" class="skills-dot" aria-label="${t('技能有更新', 'Skills update available')}" hidden>↑</button><div class="box">${t('讀取中…', 'Loading…')}</div>`;
    root.onclick = (e) => {
      e.stopPropagation();
      if (e.target?.closest?.('.skills-dot')) {
        root.classList.add('open');
        activeTab = 'cache';
        render(true);
      }
    };
    const pillEl = root.querySelector('.pill');
    pillEl.onclick = () => { root.classList.toggle('open'); place(); };
    pillEl.onkeydown = (e) => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); root.classList.toggle('open'); place(); }
    };
    const boxEl = root.querySelector('.box');
    const handleBoxAction = (e) => {
      if (e.target.closest('[data-skills-check]')) { triggerSkills('check'); return; }
      if (e.target.closest('[data-skills-update]')) { triggerSkills('update'); return; }
      const unpinEl = e.target.closest('[data-unpin]');
      if (unpinEl) {
        pinnedId = '';
        inspectId = selectedId();
        render();
        return;
      }
      const pinEl = e.target.closest('[data-pin]');
      if (pinEl) {
        e.stopPropagation();
        const pid = pinEl.getAttribute('data-pin');
        if (pinnedId === pid) {
          pinnedId = '';
          inspectId = selectedId();
        } else {
          pinnedId = pid;
          inspectId = pid;
        }
        render();
        return;
      }
      const toggleAllEl = e.target.closest('[data-toggle-all-convs]');
      if (toggleAllEl) {
        showAllConvs = !showAllConvs;
        render();
        return;
      }
      const collapseEl = e.target.closest('[data-collapse-all]');
      if (collapseEl) {
        expanded.clear();
        openKids.clear();
        openFolds.clear();
        openCurKids = false;
        render();
        return;
      }
      const ctxEl = e.target.closest('[data-ctx-id]');
      if (ctxEl) {
        inspectId = ctxEl.getAttribute('data-ctx-id');
        activeTab = 'context';
        render(true);
        return;
      }
      const tabEl = e.target.closest('[data-tab]');
      if (tabEl) {
        activeTab = tabEl.getAttribute('data-tab');
        render(true);
        return;
      }
      const foldEl = e.target.closest('[data-fold]');
      if (foldEl) {
        const fk = foldEl.getAttribute('data-fold');
        openFolds.has(fk) ? openFolds.delete(fk) : openFolds.add(fk);
        render();
        return;
      }
      const curKidsEl = e.target.closest('[data-cur-kids]');
      if (curKidsEl) {
        openCurKids = !openCurKids;
        render();
        return;
      }
      const kidsEl = e.target.closest('[data-kids]');
      if (kidsEl) {
        e.stopPropagation();
        const kidId = kidsEl.getAttribute('data-kids');
        openKids.has(kidId) ? openKids.delete(kidId) : openKids.add(kidId);
        render();
        return;
      }
      const convEl = e.target.closest('[data-conv]');
      if (convEl) {
        const cid = convEl.getAttribute('data-conv');
        expanded.has(cid) ? expanded.delete(cid) : expanded.add(cid);
        render();
      }
    };
    boxEl.onclick = handleBoxAction;
    boxEl.onkeydown = (e) => {
      if ((e.key === 'Enter' || e.key === ' ') && e.target?.matches?.('[role="button"]')) {
        e.preventDefault();
        handleBoxAction(e);
      }
    };
    boxEl.onmouseover = (e) => {
      const bar = e.target?.closest?.('[data-tip]');
      if (!bar) return;
      const spark = bar.closest('.spark');
      const tip = spark?.nextElementSibling;
      if (tip && tip.classList?.contains?.('spark-tip')) tip.textContent = bar.getAttribute('data-tip');
    };
    boxEl.onmouseout = (e) => {
      const bar = e.target?.closest?.('[data-tip]');
      if (!bar) return;
      const spark = bar.closest('.spark');
      const tip = spark?.nextElementSibling;
      if (tip && tip.classList?.contains?.('spark-tip')) tip.textContent = tip.getAttribute('data-default') || '';
    };
    boxEl.onchange = (e) => {
      if (e.target.matches('[data-ctx-picker]')) {
        inspectId = e.target.value;
        render();
      } else if (e.target.matches('[data-main-picker]')) {
        pinnedId = e.target.value;
        inspectId = pinnedId || selectedId();
        render();
      }
    };
    if (!listenersBound) {
      listenersBound = true;
      if (typeof document.addEventListener === 'function') {
        const closeOut = (e) => {
          if (window.__codexHudGen !== GEN) return document.removeEventListener('click', closeOut);
          if (root && !root.contains(e.target)) root.classList.remove('open');
        };
        const closeEsc = (e) => {
          if (window.__codexHudGen !== GEN) return document.removeEventListener('keydown', closeEsc);
          if (e.key === 'Escape' && root) root.classList.remove('open');
          if ((e.ctrlKey || e.metaKey) && (e.key === '+' || e.key === '=' || e.key === '-' || e.key === '0')) {
            setTimeout(() => { if (window.__codexHudGen === GEN) place(); }, 80);
          }
        };
        const onVis = () => {
          if (window.__codexHudGen !== GEN) return document.removeEventListener('visibilitychange', onVis);
          if (!document.hidden) { observeLayout(); place(); renderQuota(); }
        };
        document.addEventListener('click', closeOut);
        document.addEventListener('keydown', closeEsc);
        document.addEventListener('visibilitychange', onVis);
      }
      if (typeof window.addEventListener === 'function') {
        const onResize = () => {
          if (window.__codexHudGen !== GEN) return window.removeEventListener('resize', onResize);
          place();
        };
        window.addEventListener('resize', onResize);
      }
    }
    document.body.appendChild(root);
    observeLayout();
    syncSkillsDot();
    place();
    return root;
  }

  const ring = (p, tip) => {
    const c = 2 * Math.PI * 10;
    return `<svg width="26" height="26" viewBox="0 0 26 26"><title>${esc(tip)}</title>` +
      `<circle cx="13" cy="13" r="10" fill="none" stroke="#3a3a42" stroke-width="2.3"/>` +
      `<circle cx="13" cy="13" r="10" fill="none" stroke="${qcolor(p)}" stroke-width="2.3" stroke-dasharray="${(c * p / 100).toFixed(1)} ${c.toFixed(1)}" transform="rotate(-90 13 13)"/>` +
      `<text x="13" y="16.2" text-anchor="middle" font-size="${p >= 100 ? 8 : 9.5}" font-weight="600" fill="#f0f0f5">${p}</text></svg>`;
  };

  let lastQuotaRefetch = 0;
  function fmtReset(sec, hoverText) {
    const ts = Number(sec);
    const hv = hoverText ? String(hoverText).trim() : '';
    if (Number.isFinite(ts) && ts > 0) {
      const d = new Date(ts * 1000);
      if (!Number.isNaN(d.getTime())) {
        const pad = (n) => String(n).padStart(2, '0');
        const stamp = `${pad(d.getMonth() + 1)}/${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
        const passed = ts * 1000 <= Date.now();
        if (passed) return `${stamp} ${t('已重置', 'already reset')}`;
        return `${stamp} ${t('重置', 'reset')}${hv ? `（${hv}）` : ''}`;
      }
    }
    return hv;
  }

  function readLiveQuota() {
    try {
      if (typeof document.querySelector !== 'function') return null;
      const btn = document.querySelector('button[aria-description*="5"], button[aria-description*="額度"], button[aria-description*="no usage" i], button[aria-label="使用額度"], button[aria-label="使用量"], button[aria-label*="Usage"], button[aria-label*="limit"]');
      if (!btn) return null;
      const fk = Object.keys(btn).find((k) => k.startsWith('__reactFiber$'));
      let usage = null, menuData = null, childRem = null, qc = null;
      if (fk && btn[fk]) {
        let cur = btn[fk];
        if (cur.child?.memoizedProps?.remaining) childRem = cur.child.memoizedProps.remaining;
        for (let i = 0; i < 45 && cur; i++, cur = cur.return) {
          let s = cur.memoizedState;
          for (let j = 0; j < 30 && s; j++, s = s.next) {
            const v = s.memoizedState;
            if (v && typeof v === 'object' && !Array.isArray(v)) {
              if (v.usage?.rate_limit) usage = v.usage;
              if (v.data?.menu?.rows) menuData = v.data;
              if (v.current?.queryClient) qc = v.current.queryClient;
            }
          }
          if (usage && qc) break;
        }
      }
      const nowSec = Date.now() / 1000;
      const rl = usage?.rate_limit;
      if (!document.hidden && qc && typeof qc.invalidateQueries === 'function') {
        const pRst = Number(rl?.primary_window?.reset_at || rl?.primary_window?.resets_at || 0);
        const sRst = Number(rl?.secondary_window?.reset_at || rl?.secondary_window?.resets_at || 0);
        const expired = (pRst > 0 && pRst <= nowSec) || (sRst > 0 && sRst <= nowSec);
        const minGap = expired ? 15000 : 60000;
        if (Date.now() - lastQuotaRefetch > minGap) {
          lastQuotaRefetch = Date.now();
          try { qc.invalidateQueries({ queryKey: ['rate-limit-status'] }); } catch {}
        }
      }
      const rows = menuData?.menu?.rows || [];
      const hover5h = rows[0]?.hover?.text || '';
      const hoverWk = rows[1]?.hover?.text || '';
      const buckets = [];
      if (rl) {
        const wins = [rl.primary_window, rl.secondary_window].filter(Boolean);
        const wkWin = wins.find((w) => w.limit_window_seconds && Math.abs(w.limit_window_seconds - 604800) <= 60) || rl.secondary_window;
        const fhWin = wins.find((w) => w.limit_window_seconds && Math.abs(w.limit_window_seconds - 18000) <= 60) || rl.primary_window;
        for (const [w, win, lbl, hv] of [
          [wkWin, 'week', '每週', hoverWk],
          [fhWin, '5h', '五小時', hover5h],
        ]) {
          if (!w || w.used_percent == null) continue;
          let used = Number(w.used_percent);
          if (!Number.isFinite(used) || used < 0 || used > 100) continue;
          const rstTs = Number(w.reset_at || w.resets_at || 0);
          if (rstTs > 0 && rstTs <= nowSec) used = 0;
          const rem = Math.max(0, Math.min(100, Math.round(100 - used)));
          const rst = fmtReset(rstTs, hv);
          buckets.push({ window: win, label: lbl, remaining: rem, used: Math.round(used * 10) / 10, reset: rst });
        }
      } else if (childRem && (childRem.fiveHour != null || childRem.weekly != null)) {
        if (childRem.weekly != null) {
          const rem = Math.max(0, Math.min(100, Math.round(Number(childRem.weekly))));
          buckets.push({ window: 'week', label: '每週', remaining: rem, used: 100 - rem, reset: hoverWk });
        }
        if (childRem.fiveHour != null) {
          const rem = Math.max(0, Math.min(100, Math.round(Number(childRem.fiveHour))));
          buckets.push({ window: '5h', label: '五小時', remaining: rem, used: 100 - rem, reset: hover5h });
        }
      } else {
        const desc = (typeof btn.getAttribute === 'function' && btn.getAttribute('aria-description')) || '';
        const mw = desc.match(/(?:每週|week)[^0-9]*([0-9]{1,3})\s*%/i);
        const m5 = desc.match(/5\s*(?:小時|h)[^0-9]*([0-9]{1,3})\s*%/i);
        if (mw) {
          const rem = Math.max(0, Math.min(100, Number(mw[1])));
          buckets.push({ window: 'week', label: '每週', remaining: rem, used: 100 - rem, reset: hoverWk });
        }
        if (m5) {
          const rem = Math.max(0, Math.min(100, Number(m5[1])));
          buckets.push({ window: '5h', label: '五小時', remaining: rem, used: 100 - rem, reset: hover5h });
        }
      }
      if (!buckets.length) return null;
      return [{ name: t('週額度 / 五小額度', 'Weekly / 5h'), plan: usage?.plan_type || 'plus', buckets }];
    } catch {
      return null;
    }
  }

  function renderQuota(skipPlace = false) {
    const r = mount();
    if (!r) return;
    const q = r.querySelector('.quota');
    const groups = readLiveQuota() || data?.quota || [];
    if (!groups.length) {
      q.textContent = t('週額度 / 五小額度', 'Weekly / 5h');
      if (!skipPlace) place();
      return;
    }
    q.innerHTML = groups.map((g) => {
      const isDefaultLabel = !g.name || g.name === 'Codex' || g.name === 'Codex / GPT' || g.name === '週額度 / 五小額度' || g.name === 'Weekly / 5h';
      const labelHtml = isDefaultLabel ? '' : `<span>${esc(g.name)}</span>`;
      const ordered = [...(g.buckets || [])].sort((a, b) => (a.window === 'week' ? -1 : 1) - (b.window === 'week' ? -1 : 1));
      return labelHtml + ordered.map((b) => {
        const p = b.remaining ?? 0;
        const tagText = b.window === 'week' ? t('每週', 'Weekly') : b.window === '5h' ? t('五小時', '5-hour') : t(b.label, b.label);
        const rstText = LANG === 'en'
          ? String(b.reset || '').replace(' 已重置', ' already reset').replace(' 重置', ' reset')
          : String(b.reset || '');
        return (tagText ? `<span class="qtag">${esc(tagText)}</span>` : '') + ring(p, `${b.window === '5h' ? t('五小額度（5 小時）', '5-hour') : b.window === 'week' ? t('週額度（每週）', 'Weekly') : t(b.label, b.label)} ${t('限額剩餘', 'remaining')} ${p}% (${t('已用', 'used')} ${b.used}%)${rstText ? ', ' + rstText : ''}`);
      }).join('');
    }).join('<span class="sep">｜</span>');
    if (!skipPlace) place();
  }

  const rate = (u, c) => (u + c ? Math.round(1000 * c / (u + c)) / 10 : 0);
  const name = (c) => esc(c.agent ? t('子代理 ', 'Subagent ') + c.agent + (c.title ? '・' + c.title : '') : c.title || c.id.slice(0, 8));
  const detail = (c, showCtxLink = false) => {
    const b = c.breakdown;
    const ctxText = b
      ? `${t('上下文', 'Context')} ${wan(b.used)} / ${wan(b.limit)} (${b.used_pct}%)`
      : `${t('上下文', 'Context')} ${wan(c.context)} token`;
    const recentCalls = c.calls.slice(-50);
    const defaultTip = t('滑過長條查看單次呼叫（顯示最近 ', 'Hover bar for call details (last ') + recentCalls.length + t(' 次）', ')');
    return `<div class="muted">${c.estimated ? t('［推估］', '[Estimated] ') : ''}${ctxText} · ${c.calls.length} ${t('次呼叫', 'calls')} · <span title="${t('快取讀取為 0 的呼叫次數', 'Calls with 0 cached input')}">0%×${c.zero}</span> · ${t('快取讀取', 'Cached input')} ${wan(c.cache)} · ${t('未命中', 'Uncached')} ${wan(c.uncached)}</div>` +
      `<div class="spark">` +
      recentCalls.map(([hit, m, u, cr, o]) => {
        const tip = `${m} · ${t('命中', 'Hit')} ${hit}% · ${t('快取', 'Cached')} ${wan(cr)} · ${t('未命中', 'Uncached')} ${wan(u)} · ${t('輸出', 'Output')} ${wan(o)}`;
        return `<span data-tip="${esc(tip)}" style="height:${Math.max(hit, 4)}%;background:${hit === 0 ? '#f85149' : color(hit)}"></span>`;
      }).join('') +
      `</div><div class="spark-tip" data-default="${esc(defaultTip)}">${esc(defaultTip)}</div>` +
      (showCtxLink && b ? `<div class="link" role="button" tabindex="0" data-ctx-id="${esc(c.id)}">▸ ${t('上下文結構明細', 'View context breakdown')}</div>` : '');
  };

  function renderContextBreakdown(c) {
    const b = c?.breakdown;
    if (!b) return `<div class="cur muted">${t('尚無此對話的上下文結構紀錄。', 'No context breakdown for this conversation.')}</div>`;
    const lim = b.limit || 475000;
    const pct = (v) => ((100 * (v || 0)) / lim).toFixed(1) + '%';
    const dottedSet = new Set(['MCP 工具', 'Skills', 'MCP 伺服器指示', '記憶檔案', '自訂代理']);
    const barSegs = b.cats.map((x) => `<span style="width:${((100 * x.tokens) / lim).toFixed(2)}%;background:${x.color}" title="${esc(cat(x.name))} ${wan(x.tokens)}"></span>`).join('') +
      `<span style="width:${((100 * b.buffer) / lim).toFixed(2)}%;background:#4a4a55" title="${t('自動壓縮緩衝區', 'Automatic compaction buffer')} ${wan(b.buffer)}"></span>`;

    let h = `<div class="ctx-head"><span>${t('已使用', 'Used')} ${b.used_pct}%</span><small>${wan(b.used)} / ${wan(lim)}</small></div>`;
    h += `<div class="bar" style="height:7px">${barSegs}</div>`;
    h += `<div class="thresh"><span>${t('自動壓縮門檻', 'Auto-compaction threshold')}</span><span>${wan(b.threshold || lim)}</span></div>`;
    h += `<div class="muted" style="margin-bottom:.6em;font-size:.86em">${t('數值越低，耗用的使用量限制越少。Codex 會更早摘要較舊的訊息。', 'A lower threshold can compact older messages sooner. ')}${b.source === 'rollout' ? t('（總輸入來自紀錄；分類依內容估算）', '(Input is measured; categories are estimated.)') : t('（歷史資料推估，並非實際 Token 用量）', '(Historical estimate; not measured usage.)')}</div>`;

    h += b.cats.map((x) => {
      const cls = dottedSet.has(x.name) ? ' class="dotted"' : '';
      return `<div class="row"><i style="background:${x.color}"></i><span${cls}>${esc(cat(x.name))}</span><span>${wan(x.tokens)}</span><em>${pct(x.tokens)}</em></div>`;
    }).join('');

    h += `<div class="row" style="margin-top:4px"><i style="background:#7a7a85"></i><span>${t('自上次更新以來', 'Since last update')}</span><span>${wan(b.since_last)}</span><em>${pct(b.since_last)}</em></div>`;
    h += `<div class="row"><i style="background:#55555f"></i><span>${t('自動壓縮緩衝區', 'Auto-compaction buffer')}</span><span>${wan(b.buffer)}</span><em>${pct(b.buffer)}</em></div>`;
    h += `<div class="row"><i style="background:#2b2b33"></i><span>${t('可用空間', 'Available')}</span><span>${wan(b.available)}</span><em>${pct(b.available)}</em></div>`;

    h += `<div class="row" style="margin-top:8px"><i style="background:#55555f"></i><span>${t('MCP 工具（延遲載入）', 'MCP tools (deferred)')}</span><span>${wan(b.deferred_mcp)}</span><em>—</em></div>`;
    h += `<div class="row"><i style="background:#55555f"></i><span>${t('系統工具（延遲載入）', 'Built-in tools (deferred)')}</span><span>${wan(b.deferred_sys)}</span><em>—</em></div>`;

    const folds = [
      ['MCP 工具', b.lists?.['MCP 工具'] || []],
      ['Skills', b.lists?.['Skills'] || []],
      ['記憶檔案', b.lists?.['記憶檔案'] || []],
      ['自訂代理', b.lists?.['自訂代理'] || []],
    ];
    h += `<div class="fold">` + folds.map(([k, arr]) => {
      const isOpen = openFolds.has(k);
      return `<div class="fold-hd" role="button" tabindex="0" data-fold="${esc(k)}"><span>${isOpen ? '▾' : '▸'} ${esc(cat(k))}</span><span class="muted">${arr.length}</span></div>` +
        (isOpen ? `<div class="fold-bd">${arr.length ? arr.map((item) => `<div>· ${esc(listLabel(item))}</div>`).join('') : `<div>${t('（無）', '(none)')}</div>`}</div>` : '');
    }).join('') + `</div>`;
    return h;
  }

  function render(resetScroll = false) {
    const r = mount();
    if (!r) return;
    renderQuota(true);
    const d = data, pill = r.querySelector('.pill'), box = r.querySelector('.box');
    const prevScroll = !resetScroll && typeof box.scrollTop === 'number' ? box.scrollTop : 0;
    const setBoxHtml = (html) => {
      box.innerHTML = html;
      if (typeof box.scrollTop === 'number') box.scrollTop = prevScroll;
    };
    if (!d || ((!d.models || !d.models.length) && (!d.recent || !d.recent.length))) {
      pill.innerHTML = `${t('快取', 'Cache')} <b>${t('無資料', 'No data')}</b>`;
      syncSkillsDot();
      setBoxHtml(renderSkillsBanner() + `<span class="muted">${t('目前沒有對話用量紀錄。', 'No conversation usage records available.')}</span>` + renderSkillsFoot());
      place();
      return;
    }
    const sel = selectedId();
    if (sel !== shown) {
      shown = sel;
      if (!pinnedId) inspectId = sel;
    }
    const pinned = pinnedId ? d.recent.find((c) => c.id === pinnedId) : null;
    if (pinnedId && !pinned) {
      pinnedId = '';
      inspectId = sel;
    }
    const isDetected = !pinned && d.recent.some((c) => c.id === sel);
    const cur = pinned || d.recent.find((c) => c.id === sel) || d.recent[0];
    const targetCtx = d.recent.find((c) => c.id === inspectId) || cur;
    const kids = (id) => d.recent.filter((c) => c.parent === id);
    const ks = cur ? kids(cur.id) : [];
    const all = cur ? [cur, ...ks] : [];
    const sum = (k) => all.reduce((n, c) => n + c[k], 0);
    const pillHit = cur ? rate(sum('uncached'), sum('cache')) : d.hit;
    const curCtxPct = cur?.breakdown?.used_pct ?? 0;
    const hasCtx = cur?.breakdown != null && cur.breakdown.used_pct != null;
    pill.innerHTML = `${hasCtx ? `<span class="ctx-dot" style="background:${ctxColor(curCtxPct)}" title="${t('上下文已用', 'Context used')} ${curCtxPct}%"></span>` : ''}` +
      `${t('快取', 'Cache')} <b style="color:${color(pillHit)}">${pctInt(pillHit)}%</b>` +
      (hasCtx ? `<span class="pill-ctx"> <span class="pill-sep">·</span> ${t('上下文', 'Context')} <b style="color:${ctxTextColor(curCtxPct)}">${pctInt(curCtxPct)}%</b></span>` : '');
    pill.title = cur
      ? `${pinned ? t('已鎖定對話', 'Pinned conversation') : isDetected ? t('目前對話', 'Current conversation') : t('最新對話', 'Latest conversation')} (${cur.title}) ${t('快取命中率', 'cache hit rate')} ${pillHit}%${hasCtx ? ` · ${t('上下文已用', 'context used')} ${curCtxPct}%` : ''}`
      : t('全部對話快取命中率', 'Cache hit rate for all conversations');
    syncSkillsDot();

    const order = d.recent.filter((c) => !c.parent || !d.recent.some((p) => p.id === c.parent)).flatMap((c) => [c, ...kids(c.id)]);
    const convOptions = (selectedVal, includeAuto) =>
      (includeAuto ? `<option value=""${!selectedVal ? ' selected' : ''}>${t('自動跟隨（目前／最新）', 'Auto-follow (current / latest)')}</option>` : '') +
      order.map((c) => {
        const prefix = c.parent ? '　└ ' : (c.id === sel ? '● ' : '');
        const pctStr = c.breakdown ? ` (${c.breakdown.used_pct}%・${wan(c.breakdown.used)})` : ` (${c.hit}%)`;
        return `<option value="${esc(c.id)}"${c.id === selectedVal ? ' selected' : ''}>${prefix}${name(c)}${pctStr}</option>`;
      }).join('');

    let h = `<div class="tabs">` +
      `<div class="tab ${activeTab === 'cache' ? 'active' : ''}" role="button" tabindex="0" data-tab="cache">${t('快取與各模型統計', 'Cache & models')}</div>` +
      `<div class="tab ${activeTab === 'context' ? 'active' : ''}" role="button" tabindex="0" data-tab="context">${t('上下文結構', 'Context breakdown')} (${targetCtx?.breakdown?.used_pct ?? 0}%)</div>` +
      `</div>`;

    if (activeTab === 'context') {
      h += renderSkillsBanner();
      h += `<select class="picker" data-ctx-picker>${convOptions(targetCtx?.id || '', false)}</select>`;
      h += renderContextBreakdown(targetCtx);
      const hasExpanded = expanded.size > 0 || openKids.size > 0 || openCurKids;
      h += `<div class="foot muted"><span>${t('更新', 'Updated')} ${esc(d.updated)} · ${t('每 30 秒自動更新', 'refreshes every 30 seconds')}</span>` +
        (hasExpanded ? `<span class="link" role="button" tabindex="0" style="margin:0" data-collapse-all="1">${t('收合全部', 'Collapse all')}</span>` : '') + `</div>` + renderSkillsFoot();
      setBoxHtml(h);
      place();
      return;
    }

    h += renderSkillsBanner();
    h += `<select class="picker" data-main-picker title="${t('切換主卡片與上方標籤顯示的對話', 'Choose conversation shown in pill and main card')}">${convOptions(pinnedId, true)}</select>`;
    const cardLabel = pinned
      ? t('已鎖定對話', 'Pinned conversation')
      : isDetected ? t('目前對話', 'Current conversation') : t('最新對話', 'Latest conversation');
    h += `<div class="card-head"><h4>${cardLabel}</h4>${pinned ? `<span class="link" role="button" tabindex="0" style="margin:0" data-unpin="1">${t('回到自動', 'Auto')}</span>` : ''}</div>`;
    const miniCtx = (c) => {
      const b = c?.breakdown;
      if (!b) return '';
      const pct = Math.max(0, Math.min(100, Number(b.used_pct) || 0));
      return `<div class="mini-ctx" role="button" tabindex="0" data-ctx-id="${esc(c.id)}" title="${t('點擊查看上下文結構明細', 'Click for context breakdown')}">` +
        `<div class="mini-ctx-lbl"><span>${t('上下文', 'Context')}</span><span>${wan(b.used)} / ${wan(b.limit)} (${pct}%)</span></div>` +
        `<div class="bar" style="height:5px;margin:0"><span style="width:${pct}%;background:${ctxColor(pct)}"></span></div></div>`;
    };
    const head = (c) => `<div class="row" style="grid-template-columns:1fr 4.6em"><b>${name(c)}</b><em style="color:${color(c.hit)}">${c.hit}%</em></div>${detail(c, true)}`;
    h += cur
      ? `<div class="cur">` +
        (ks.length ? `<div class="row" style="grid-template-columns:1fr 4.6em"><span>${t('合計（主對話＋', 'Total (main + ')}${ks.length} ${t('個子代理）', 'subagents)')}<span class="badge" role="button" tabindex="0" data-cur-kids="1">${openCurKids ? '▾ ' + t('收合子代理', 'Hide subagents') : '▸ ' + t('展開子代理', 'Show subagents')}</span></span><em style="color:${color(pillHit)}"><b>${pillHit}%</b></em></div>` : '') +
        head(cur) + miniCtx(cur) +
        (openCurKids ? ks.map(head).join('') : '') +
        `</div>`
      : `<div class="cur muted">${t('沒有偵測到對話。', 'No conversation detected.')}</div>`;

    const tot = d.cache + d.uncached + d.output || 1;
    const segs = [[t('快取讀取', 'Cached input'), d.cache, '#2f81f7'], [t('未命中輸入', 'Uncached input'), d.uncached, '#f0883e'], [t('輸出', 'Output'), d.output, '#2ea39b']];
    h += `<h4>${t('近 30 天最新最多 40 個對話：命中', 'Up to 40 latest conversations in 30 days · cache hit')} ${d.hit}% (${wan(tot)} token)</h4>`;
    h += '<div class="bar">' + segs.map(([, v, c]) => `<span style="width:${(100 * v / tot).toFixed(2)}%;background:${c}"></span>`).join('') + '</div>';
    h += segs.map(([k, v, c]) => `<div class="row"><i style="background:${c}"></i><span>${k}</span><span>${wan(v)}</span><em>${(100 * v / tot).toFixed(1)}%</em></div>`).join('');

    h += `<h4>${t('各模型', 'By model')}</h4>` + d.models.map((m) => {
      const subs = m.subs || [];
      const singleFullSub = subs.length === 1 && subs[0].calls === m.calls;
      const subBadge = singleFullSub ? ` <span class="badge" style="cursor:default" title="${t('全部呼叫皆來自此子代理', 'All calls from this subagent')}">${t('子代理', 'Sub')} ${esc(subs[0].agent)}</span>` : '';
      return `<div class="row"><i style="background:${color(m.hit)}"></i><span>${esc(m.name)}${subBadge}</span><span class="muted" title="${t('快取讀取為 0 的呼叫次數', 'Calls with 0 cached input')}">${m.calls} ${t('次', 'calls')} · 0%×${m.zero}</span><em>${m.hit}%</em></div>` +
        (singleFullSub ? '' : subs.map((x, idx, arr) => `<div class="subrow"><span class="tree">${idx === arr.length - 1 ? '└' : '├'}</span><span>${t('子代理', 'Subagent')} ${esc(x.agent)}</span><span class="muted">${x.calls} ${t('次', 'calls')} · 0%×${x.zero}</span><em>${x.hit}%</em></div>`).join(''));
    }).join('');

    const roots = d.recent.filter((c) => !c.parent || !d.recent.some((p) => p.id === c.parent));
    const shownRoots = showAllConvs ? roots : roots.slice(0, DEFAULT_CONVS_LIMIT);
    const convRow = (c, indent = false) => {
      const cKids = indent ? [] : kids(c.id);
      const kidsOpen = openKids.has(c.id);
      const isPinned = pinnedId === c.id;
      const badge = cKids.length ? `<span class="badge" role="button" tabindex="0" data-kids="${esc(c.id)}" title="${t('展開／收合子代理對話', 'Toggle subagent conversations')}">${kidsOpen ? '▾' : '+'}${cKids.length} ${t('子代理', 'sub')}</span>` : '';
      const pinBtn = `<button type="button" class="pin-btn${isPinned ? ' active' : ''}" data-pin="${esc(c.id)}" title="${isPinned ? t('取消鎖定，回到自動跟隨', 'Unpin and return to auto-follow') : t('鎖定此對話顯示在主卡片與標籤', 'Pin this conversation to pill and main card')}">${isPinned ? '●' : '◎'}</button>`;
      return `<div class="conv-wrap">` +
        `<div class="row conv" role="button" tabindex="0" data-conv="${esc(c.id)}"${indent ? ' style="padding-left:1.2em"' : ''}>` +
        `<span${indent ? ' class="muted"' : ''}>${indent ? '└ ' : ''}${c.id === cur?.id ? '▶ ' : ''}${name(c)}${badge}</span>` +
        `<span class="muted">${esc(c.time)}</span><em style="color:${color(c.hit)}">${c.hit}%</em></div>${pinBtn}</div>` +
        (expanded.has(c.id) ? detail(c, true) : '') +
        (kidsOpen ? cKids.map((k) => convRow(k, true)).join('') : '');
    };
    h += `<h4>${t('各對話', 'Conversations')} (${roots.length})</h4>` + shownRoots.map((c) => convRow(c, false)).join('');
    if (roots.length > DEFAULT_CONVS_LIMIT) {
      h += `<div style="margin-top:4px"><span class="link" role="button" tabindex="0" data-toggle-all-convs="1">${showAllConvs ? t('只顯示前 6 筆', 'Show first 6') : `${t('顯示全部', 'Show all')} (${roots.length})`}</span></div>`;
    }

    const hasExpanded = expanded.size > 0 || openKids.size > 0 || openCurKids;
    h += `<div class="foot muted"><span>${t('更新', 'Updated')} ${esc(d.updated)} · ${t('每 30 秒自動更新', 'refreshes every 30 seconds')}</span>` +
      (hasExpanded ? `<span class="link" role="button" tabindex="0" style="margin:0" data-collapse-all="1">${t('收合全部', 'Collapse all')}</span>` : '') + `</div>` + renderSkillsFoot();
    setBoxHtml(h);
    place();
  }

  window.__agentToolSkills = (s) => {
    skillsState = s && typeof s === 'object' ? s : null;
    syncSkillsDot();
    if (data) render();
    else place();
  };
  window.__codexCacheHud = (d) => {
    data = d;
    render();
  };
  let tick = 0;
  const timer = setInterval(() => {
    if (window.__codexHudGen !== GEN) {
      if (layoutObserver) { layoutObserver.disconnect(); layoutObserver = null; observedEl = null; }
      return clearInterval(timer);
    }
    if (document.hidden) return;
    observeLayout();
    place();
    tick = (tick + 1) % 15;
    if (data && selectedId() !== shown) render();
    else if (tick === 0) renderQuota();
  }, 1000);
})();
