// 注入 Antigravity 視窗的快取命中、模型額度與上下文結構面板。資料由 launch-zh-tw.js 呼叫 window.__agyCacheHud(data) 推入。
// 標籤顯示「目前開著的對話」的命中率（或最新對話），點開可切換「快取與各模型統計」與「上下文結構」，並支援切換查看任一歷史對話的上下文明細。
(() => {
  const GEN = String(Date.now()); window.__agyHudGen = GEN;
  const kit = window.__agentHudKit; // shared/hud-kit.js，注入時接在本檔之前
  const { visibleRect } = kit;
  const css = `
#agy-cache-hud{position:fixed;top:11px;right:172px;z-index:40;font:var(--vscode-font-size,12px)/1.45 system-ui,"Microsoft JhengHei",sans-serif;font-variant-numeric:tabular-nums;color:#e6e6e6;-webkit-app-region:no-drag;display:flex;align-items:center;gap:.65em;user-select:none}
#agy-cache-hud.compact .quota{display:none}
#agy-cache-hud.compact2 .ctxpart{display:none}
#agy-cache-hud.hud-off{visibility:hidden}
#agy-cache-hud .quota{font-size:.92em;color:#b4b4bc;white-space:nowrap;cursor:default;display:flex;align-items:center;gap:.25em;padding:.18em .75em;border-radius:1em;background:#2a2a30;border:1px solid #3a3a42}
#agy-cache-hud .quota.stale{opacity:.55}
#agy-cache-hud .quota:empty{display:none}
#agy-cache-hud .quota b{font-weight:600}#agy-cache-hud .quota svg{display:block;width:1.75em;height:1.75em}#agy-cache-hud .quota .qtag{font-size:.84em;color:#9a9aa6;font-weight:600}
#agy-cache-hud .quota .sep{margin:0 .35em;color:#6e6e78}
#agy-cache-hud .pill{cursor:pointer;padding:.17em .75em;border-radius:1em;background:#2a2a30;border:1px solid #3a3a42;white-space:nowrap;display:flex;align-items:center;gap:.4em}
#agy-cache-hud .pill:hover{background:#34343c}#agy-cache-hud .pill b{font-weight:600}
#agy-cache-hud .ctx-dot{width:.5em;height:.5em;border-radius:50%;display:none;flex-shrink:0}
#agy-cache-hud.compact2 .ctx-dot{display:inline-block}
/* 空間不夠時先藏額度區的文字標籤（剩餘／每週／五小時），保留額度環；還不夠才整個藏起額度區。 */
#agy-cache-hud.notag .quota .qtag{display:none}
#agy-cache-hud .pill-sep{color:#6e6e78;margin:0 .1em}
${kit.scrollHintCss('#agy-cache-hud .box', '#232328')}
${kit.focusCss('#agy-cache-hud', ['[role="button"]', 'button', '.picker'])}
#agy-cache-hud .skills-dot{cursor:pointer;border:1px solid #2e6bc6;background:#1c3252;color:#79b8ff;border-radius:999px;width:1.5em;height:1.5em;line-height:1;font-size:.92em;font-weight:700;padding:0;display:inline-flex;align-items:center;justify-content:center;flex-shrink:0}
#agy-cache-hud .skills-dot[hidden]{display:none}
#agy-cache-hud .skills-dot:hover{background:#25426b;color:#fff}
#agy-cache-hud .skills-banner{display:flex;align-items:center;justify-content:space-between;gap:.5em;margin:0 0 .67em;padding:.42em .67em;background:#1c2a40;border:1px solid #2e4e7a;border-radius:.5em;font-size:.96em;color:#c9dcf7}
#agy-cache-hud .skills-foot{display:flex;align-items:center;justify-content:space-between;gap:.5em;margin-top:.5em;padding-top:.5em;border-top:1px solid #32323a;font-size:.92em;color:#8b8b94}
#agy-cache-hud .skills-banner .link,#agy-cache-hud .skills-foot .link{margin:0}
#agy-cache-hud .box{display:none;position:absolute;right:0;top:2.17em;box-sizing:border-box;width:clamp(360px,34em,calc(100vw - 16px));max-width:calc(100vw - 16px);max-height:80vh;overflow:auto;padding:0 1.17em 1em;background:#232328;border:1px solid #3a3a42;border-radius:.83em;box-shadow:0 .67em 2em #000a}
#agy-cache-hud.open .box{display:block}
#agy-cache-hud .tabs{position:sticky;top:0;z-index:2;display:flex;gap:.5em;margin:0 -1.17em .83em;padding:1em 1.17em .67em;background:#232328;border-bottom:1px solid #32323a}
#agy-cache-hud .tab{flex:1;text-align:center;padding:.33em 0;border-radius:.5em;cursor:pointer;color:#9a9aa3;font-size:1em;font-weight:500;background:#19191d;border:1px solid #32323a}
#agy-cache-hud .tab.active{background:#2e2e37;color:#fff}
#agy-cache-hud h4{margin:1em 0 .33em;font-size:1em;color:#9a9aa3;font-weight:500}
#agy-cache-hud .bar{display:flex;height:.5em;border-radius:.25em;overflow:hidden;background:#333;margin:.5em 0 .67em}
#agy-cache-hud .bar span{display:block;height:100%}
#agy-cache-hud .row{display:grid;grid-template-columns:.83em 1fr auto 4.33em;gap:.5em;align-items:center;padding:.21em 0}
#agy-cache-hud .row i{width:.75em;height:.75em;border-radius:.17em}#agy-cache-hud .row em{font-style:normal;text-align:right;color:#c9c9cf}
#agy-cache-hud .row span.dotted{text-decoration:underline dotted #777;text-underline-offset:3px}
#agy-cache-hud .subrow{display:grid;grid-template-columns:1.17em 1fr auto 4.33em;gap:.5em;align-items:center;padding:.13em 0 .13em 1em;font-size:.96em;color:#9a9aa3}
#agy-cache-hud .subrow .tree{color:#5e5e68;font-family:monospace}
#agy-cache-hud .subrow em{font-style:normal;text-align:right;color:#b4b4bc}
#agy-cache-hud .badge{display:inline-block;margin-left:.42em;padding:0 .42em;border-radius:.67em;background:#2f2f38;border:1px solid #42424d;color:#a8b3cf;font-size:.88em;line-height:1.5;cursor:pointer;vertical-align:middle}
#agy-cache-hud .badge:hover{background:#3a3a46;color:#fff}
#agy-cache-hud .conv{cursor:pointer;grid-template-columns:1fr auto 4.33em;border-radius:.33em;padding:.25em .33em}
#agy-cache-hud .conv:hover{background:#2c2c33}#agy-cache-hud .conv span:first-child{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#agy-cache-hud .cur{background:#2a2a31;border:1px solid #34343c;border-radius:.67em;padding:.67em .83em}
#agy-cache-hud .spark{display:flex;align-items:flex-end;gap:1px;height:2.17em;background:#2b2b31;border-radius:.25em;padding:.17em;margin:.33em 0 .5em;overflow:hidden}
#agy-cache-hud .spark span{flex:1 1 0;min-width:0;border-radius:1px}
#agy-cache-hud .muted{color:#8b8b94}
#agy-cache-hud .link{color:#79b8ff;cursor:pointer;font-size:.96em;margin:.17em 0 .33em;padding:.17em .6em;background:#1f293a;border:1px solid #2e4369;border-radius:.42em;display:inline-block}
#agy-cache-hud .link:hover{background:#26354d;text-decoration:none}
#agy-cache-hud .picker{width:100%;margin-bottom:.67em;padding:.33em .5em;background:#19191d;color:#e6e6e6;border:1px solid #3a3a42;border-radius:.5em;font:1em/1.4 system-ui,"Microsoft JhengHei",sans-serif}
#agy-cache-hud .ctx-head{display:flex;justify-content:space-between;align-items:baseline;font-size:1.08em;font-weight:600;margin-bottom:.33em}
#agy-cache-hud .ctx-head small{font-weight:400;color:#9a9aa3;font-size:.92em}
#agy-cache-hud .fold{border-top:1px solid #32323a;margin-top:.5em;padding-top:.33em}
#agy-cache-hud .fold-hd{display:flex;justify-content:space-between;align-items:center;padding:.33em .17em;cursor:pointer;color:#c9c9cf}
#agy-cache-hud .fold-hd:hover{color:#fff}
#agy-cache-hud .fold-bd{padding:.25em 0 .33em 1.17em;max-height:11.7em;overflow:auto;font-size:.92em;color:#9a9aa3}
#agy-cache-hud .fold-bd div{padding:.13em 0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#agy-cache-hud .foot{display:flex;justify-content:space-between;align-items:center;margin-top:.67em}
#agy-cache-hud .box::-webkit-scrollbar,#agy-cache-hud .fold-bd::-webkit-scrollbar{width:5px;height:5px}
#agy-cache-hud .box::-webkit-scrollbar-thumb,#agy-cache-hud .fold-bd::-webkit-scrollbar-thumb{background:#43434f;border-radius:3px}
#agy-cache-hud .box::-webkit-scrollbar-track,#agy-cache-hud .fold-bd::-webkit-scrollbar-track{background:transparent}
${kit.reducedMotionCss('#agy-cache-hud')}`;
  const LANG = window.__agentToolLang === 'en' ? 'en' : 'zh-TW';
  const t = (zh, en) => LANG === 'en' ? en : zh;
  const categories = { '訊息': 'Chat messages', '系統工具': 'Built-in tools', 'MCP 工具': 'MCP tools',
    '系統提示': 'System prompt', 'Skills': 'Skills', '外掛目錄 (Plugins)': 'Plugin catalog',
    '使用者規則 (Rules)': 'User rules', '子代理定義 (Subagents)': 'Subagent definitions' };
  const cat = (name) => LANG === 'en' ? (categories[name] || name) : name;
  const color = (h) => (h >= 70 ? '#2f81f7' : h >= 40 ? '#d29922' : '#f85149');
  const ctxColor = (p) => (p >= 90 ? '#f85149' : p >= 75 ? '#d29922' : '#4a4a55');
  const ctxTextColor = (p) => (p >= 90 ? '#f85149' : p >= 75 ? '#d29922' : '#d2d2d8');
  const pctInt = (v) => Math.round(Number(v) || 0);
  const wan = (n) => {
    const v = Number(n || 0);
    if (LANG === 'en') return Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 }).format(v);
    if (v >= 100000000) return (v / 100000000).toFixed(2) + '億';
    return v >= 10000 ? (v / 10000).toFixed(1) + '萬' : v.toLocaleString();
  };
  const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  // 目前對話：對話主畫面的 data-cascade-id → 網址 /c/<id> → 側欄選取列 → 視窗標題開頭的對話名稱比對。
  const selectedId = () => {
    const id = document.querySelector('[data-testid="conversation-view"][data-cascade-id]')?.getAttribute('data-cascade-id')
      || (location.pathname.match(/\/c\/([0-9a-f-]{36})/) || [])[1]
      || document.querySelector('[data-testid="conversation-row-sidebar"][data-selected="true"]')?.getAttribute('data-cascade-id')
      || document.querySelector('main [data-cascade-id], [data-cascade-id]:not([data-testid="conversation-row-sidebar"])')?.getAttribute('data-cascade-id') || '';
    if (id) return id;
    const winTitle = (document.title || '').split(' - ')[0].trim();
    if (winTitle && data?.recent) {
      const m = data.recent.find((c) => c.title && (c.title === winTitle || winTitle.startsWith(c.title)));
      if (m) return m.id;
    }
    return '';
  };
  let root, data = null, shown = '', activeTab = 'cache', inspectId = '', expanded = new Set(), openFolds = new Set(), openKids = new Set(), openCurKids = false;
  let skillsState = null, listenersBound = false;
  let trackRaf = 0, trackUntil = 0, layoutObserver = null, observedTargets = [];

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

  // 優先對齊主窗格標題列右側工具列（more actions / toggle overview panel），右側欄展開時會自動跟著左移。
  // 找不到工具列（歡迎頁／無對話）時退回右上角可見控制鈕中最左側者。
  function findAnchor() {
    const tb = document.querySelector('[data-testid="pane-titlebar-toolbar"]');
    const tbRect = visibleRect(tb);
    let anchor = null, bar = null;
    if (tbRect) {
      const btns = typeof tb.querySelectorAll === 'function'
        ? [...tb.querySelectorAll('button, [role="button"]')].map(visibleRect).filter(Boolean).sort((a, b) => a.left - b.left)
        : [];
      const firstBtn = btns[0];
      anchor = firstBtn
        ? { left: firstBtn.left, top: tbRect.top, height: tbRect.height }
        : { left: tbRect.left, top: tbRect.top, height: tbRect.height };
      bar = tb.parentElement || null;
    }
    const ctrls = [
      document.querySelector('[data-testid="toggle-maximize-pane"]'),
      document.querySelector('[data-testid="toggle-aux-sidebar"]'),
      document.querySelector('[data-testid="custom-window-controls"]'),
    ].map(visibleRect).filter((r) => r && r.top < 60 && r.bottom > 0);
    if (!anchor) {
      const auxNewTab = visibleRect(document.querySelector('[data-testid="side-panel-new-tab-button"]'));
      const candidates = auxNewTab && auxNewTab.top < 60 && auxNewTab.bottom > 0 ? [...ctrls, auxNewTab] : ctrls;
      const leftMost = candidates.sort((a, b) => a.left - b.left)[0];
      if (!leftMost) return null;
      return { left: leftMost.left, top: leftMost.top, height: leftMost.height, bar: null };
    }
    // 防護：即使標題列 padding 改變，也不讓 HUD 右緣撞上同高度的右上角浮動控制鈕。
    const aMid = anchor.top + anchor.height / 2;
    for (const c of ctrls) {
      if (aMid >= c.top && aMid <= c.bottom) anchor.left = Math.min(anchor.left, c.left);
    }
    return { ...anchor, bar };
  }

  function place() {
    const winW = typeof window.innerWidth === 'number' ? window.innerWidth : null;
    if (!root || !root.style || winW === null) return;
    const a = findAnchor();
    const box = root.querySelector?.('.box');
    if (!a) {
      root.style.top = '';
      root.style.right = '';
      if (box && box.style) box.style.right = '';
      if (root.classList && typeof root.classList.remove === 'function') for (const k of ['notag', 'compact', 'compact2', 'hud-off']) root.classList.remove(k);
      return;
    }
    const right = Math.max(8, Math.round(winW - a.left + 8));
    root.style.right = `${right}px`;
    const h = root.offsetHeight || 24;
    root.style.top = `${Math.max(4, Math.round(a.top + (a.height - h) / 2))}px`;

    // 空間保護（三段）：先隱藏額度環（compact），再隱藏藥丸的上下文部分（compact2），仍放不下就整個隱藏（hud-off）。
    // 各段寬度直接量測（同步 layout、不觸發繪製），不再依賴快取的完整寬度。
    if (root.classList && typeof root.classList.contains === 'function') {
      const barRect = a.bar ? visibleRect(a.bar) : null;
      const cl = root.classList;
      if (barRect) {
        const crumbRect = visibleRect(a.bar.firstElementChild);
        const minLeft = Math.min(crumbRect ? crumbRect.right + 12 : barRect.left + 12, barRect.left + 140);
        const avail = a.left - 8 - minLeft;
        if (kit.degrade(root, ['notag', 'compact', 'compact2'], () => root.offsetWidth <= avail) < 0) { cl.add('hud-off'); cl.remove('open'); }
        else cl.remove('hud-off');
      } else {
        for (const k of ['notag', 'compact', 'compact2', 'hud-off']) cl.remove(k);
      }
    }
    // 下拉面板：以實際矩形夾在視窗內（左緣 ≥ 8px、右緣 ≤ 視窗寬 - 8px）。
    if (box && box.style) {
      box.style.right = '';
      if (typeof box.getBoundingClientRect === 'function') {
        const br = box.getBoundingClientRect();
        if (br && br.width > 0) {
          let dx = kit.edgeShift(br, winW);
          if (br.left + dx < 8) dx = 8 - br.left; // 面板比視窗寬時以左緣為準
          if (dx) box.style.right = `${-Math.round(dx)}px`;
        }
      } else {
        const hudRight = winW - right;
        const maxW = Math.min(378, winW - 16);
        const overflowLeft = maxW + 8 - hudRight;
        box.style.right = overflowLeft > 0 ? `${-Math.round(Math.min(overflowLeft, right - 8))}px` : '';
      }
    }
  }

  function trackPlace(ms = 1200) {
    place();
    if (typeof requestAnimationFrame !== 'function') return;
    trackUntil = Math.max(trackUntil, Date.now() + ms);
    if (trackRaf) return;
    const step = () => {
      if (window.__agyHudGen !== GEN) { trackRaf = 0; return; }
      place();
      if (Date.now() < trackUntil) trackRaf = requestAnimationFrame(step);
      else trackRaf = 0;
    };
    trackRaf = requestAnimationFrame(step);
  }

  function observeLayout() {
    if (typeof ResizeObserver !== 'function') return;
    if (window.__agyHudGen !== GEN) {
      if (layoutObserver) { layoutObserver.disconnect(); layoutObserver = null; observedTargets = []; }
      return;
    }
    const tb = document.querySelector('[data-testid="pane-titlebar-toolbar"]');
    const targets = [tb, tb?.parentElement, document.querySelector('[data-testid="aux-pane-split"]')].filter(Boolean);
    const same = targets.length === observedTargets.length && targets.every((el, idx) => el === observedTargets[idx]);
    if (same) return;
    if (layoutObserver) layoutObserver.disconnect();
    observedTargets = targets;
    if (!targets.length) { layoutObserver = null; return; }
    layoutObserver = new ResizeObserver(() => {
      if (window.__agyHudGen !== GEN) { layoutObserver.disconnect(); layoutObserver = null; observedTargets = []; return; }
      place();
    });
    for (const el of targets) layoutObserver.observe(el);
  }

  function mount() {
    if (window.__agyHudGen !== GEN) return null;
    if (root && document.body.contains(root)) return root;
    if (!document.body || !document.head) return null;
    document.querySelectorAll('#agy-cache-hud, #agy-cache-hud-style').forEach((el) => el.remove());
    const st = document.createElement('style'); st.id = 'agy-cache-hud-style';
    st.textContent = css + `#agy-cache-hud:not([data-gen="${GEN}"]){display:none!important}`; document.head.appendChild(st);
    root = document.createElement('div'); root.id = 'agy-cache-hud'; root.dataset.gen = GEN;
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
    kit.bindKeyActivate(pillEl, () => { root.classList.toggle('open'); place(); });
    const boxEl = root.querySelector('.box');
    const handleBoxAction = (e) => {
      if (e.target.closest('[data-skills-check]')) { triggerSkills('check'); return; }
      if (e.target.closest('[data-skills-update]')) { triggerSkills('update'); return; }
      const collapseEl = e.target.closest('[data-collapse-all]');
      if (collapseEl) { expanded.clear(); openKids.clear(); openFolds.clear(); openCurKids = false; render(); return; }
      const ctxEl = e.target.closest('[data-ctx-id]');
      if (ctxEl) { inspectId = ctxEl.getAttribute('data-ctx-id'); activeTab = 'context'; render(true); return; }
      const tabEl = e.target.closest('[data-tab]');
      if (tabEl) { activeTab = tabEl.getAttribute('data-tab'); render(true); return; }
      const foldEl = e.target.closest('[data-fold]');
      if (foldEl) { const fk = foldEl.getAttribute('data-fold'); openFolds.has(fk) ? openFolds.delete(fk) : openFolds.add(fk); render(); return; }
      const curKidsEl = e.target.closest('[data-cur-kids]');
      if (curKidsEl) { openCurKids = !openCurKids; render(); return; }
      const kidsEl = e.target.closest('[data-kids]');
      if (kidsEl) { e.stopPropagation(); const kidId = kidsEl.getAttribute('data-kids'); openKids.has(kidId) ? openKids.delete(kidId) : openKids.add(kidId); render(); return; }
      const el = e.target.closest('[data-conv]'); if (!el) return;
      const id = el.getAttribute('data-conv'); expanded.has(id) ? expanded.delete(id) : expanded.add(id); render();
    };
    boxEl.onclick = handleBoxAction;
    // 鍵盤：Enter／空白鍵對 role="button" 元素等同點擊；重繪後把焦點還給同一個元素。
    kit.bindKeyActivate(boxEl, (e) => {
      const attr = ['data-tab', 'data-conv', 'data-kids', 'data-fold', 'data-cur-kids', 'data-ctx-id', 'data-collapse-all']
        .find((a) => e.target.hasAttribute?.(a));
      const val = attr ? e.target.getAttribute(attr) : null;
      handleBoxAction(e);
      if (attr && typeof boxEl.querySelector === 'function') {
        const again = [...(boxEl.querySelectorAll?.(`[${attr}]`) || [])].find((n) => n.getAttribute(attr) === val);
        if (again && typeof again.focus === 'function') again.focus();
      }
    }, '[role="button"]');
    boxEl.onchange = (e) => {
      if (e.target.matches('[data-ctx-picker]')) { inspectId = e.target.value; render(); }
    };
    if (!listenersBound) {
      listenersBound = true;
      if (typeof document.addEventListener === 'function') {
        const closeOut = (e) => {
          if (window.__agyHudGen !== GEN) return document.removeEventListener('click', closeOut);
          if (root && !root.contains(e.target)) root.classList.remove('open');
        };
        const closeEsc = (e) => {
          if (window.__agyHudGen !== GEN) return document.removeEventListener('keydown', closeEsc);
          if (e.key === 'Escape' && root) root.classList.remove('open');
        };
        const onToggleClick = (e) => {
          if (window.__agyHudGen !== GEN) return document.removeEventListener('click', onToggleClick, true);
          if (e.target?.closest?.('[data-testid="toggle-aux-sidebar"], [data-testid="sidebar-toggle"], [data-testid="toggle-maximize-pane"]')) {
            trackPlace(1200);
          }
        };
        const onTransition = (e) => {
          if (window.__agyHudGen !== GEN) {
            document.removeEventListener('transitionrun', onTransition);
            document.removeEventListener('transitionend', onTransition);
            return;
          }
          if (e.target?.matches?.('[data-testid="pane-titlebar-toolbar"], [data-testid="pane-titlebar-toolbar"] *')) {
            if (e.type === 'transitionrun') trackPlace(1200);
            else place();
          }
        };
        const onVis = () => {
          if (window.__agyHudGen !== GEN) return document.removeEventListener('visibilitychange', onVis);
          if (!document.hidden) { observeLayout(); place(); quota(); }
        };
        document.addEventListener('click', closeOut);
        document.addEventListener('keydown', closeEsc);
        document.addEventListener('click', onToggleClick, true);
        document.addEventListener('transitionrun', onTransition);
        document.addEventListener('transitionend', onTransition);
        document.addEventListener('visibilitychange', onVis);
      }
      if (typeof window.addEventListener === 'function') {
        const onResize = () => {
          if (window.__agyHudGen !== GEN) return window.removeEventListener('resize', onResize);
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

  const rate = (u, c) => (u + c ? Math.round(1000 * c / (u + c)) / 10 : 0);
  const name = (c) => esc(c.agent ? t('子代理 ', 'Subagent ') + c.agent + (c.title ? '・' + c.title : '') : c.title || c.id.slice(0, 8));
  const detail = (c, showCtxLink = false) => {
    const b = c.breakdown;
    const ctxText = b
      ? `${t('上下文', 'Context')} ${wan(b.used)} / ${wan(b.limit)} (${b.used_pct}%)`
      : `${t('上下文', 'Context')} ${wan(c.context)} token`;
    return `<div class="muted">${ctxText} · ${c.calls.length} ${t('次呼叫', 'calls')} · <span title="${t('快取讀取為 0 的呼叫次數', 'Calls with 0 cached input')}">${t('零命中 ', '')}${c.zero}${t(' 次', ' zero-hit')}</span> · ${t('快取讀取', 'Cached input')} ${wan(c.cache)} · ${t('未命中', 'Uncached')} ${wan(c.uncached)}</div><div class="spark">` +
      c.calls.slice(-80).map(([hit, m, u, cr, o]) => `<span title="${esc(m)} · ${t('命中', 'Hit')} ${hit}% · ${t('快取', 'Cache')} ${wan(cr)} · ${t('未命中', 'Uncached')} ${wan(u)} · ${t('輸出', 'Output')} ${wan(o)}" style="height:${Math.max(hit, 4)}%;background:${hit === 0 ? '#f85149' : color(hit)}"></span>`).join('') + '</div>' +
      (showCtxLink && b ? `<div class="link" role="button" tabindex="0" data-ctx-id="${esc(c.id)}">▸ ${t('上下文結構明細', 'View context breakdown')}</div>` : '');
  };

  function renderContextBreakdown(c) {
    const b = c?.breakdown;
    if (!b) return `<div class="cur muted">${t('此對話尚無上下文結構紀錄。', 'No context breakdown is available for this conversation.')}</div>`;
    const lim = b.limit || 512000;
    const pct = (v) => ((100 * (v || 0)) / lim).toFixed(1) + '%';
    const barSegs = b.cats.map((x) => `<span style="width:${((100 * x.tokens) / lim).toFixed(2)}%;background:${x.color}" title="${esc(cat(x.name))} ${wan(x.tokens)}"></span>`).join('');

    let h = `<div class="ctx-head"><span>${t('已使用', 'Used')} ${b.used_pct}%</span><small>${wan(b.used)} / ${wan(lim)}</small></div>`;
    h += `<div class="bar" style="height:7px">${barSegs}</div>`;
    h += `<div class="muted" style="margin-bottom:.67em;font-size:.96em">${t('資料解碼自 Antigravity 本機 gen_metadata (Field 1.9.10)，內部格式未公開，更新後可能變更。', 'Decoded from Antigravity local gen_metadata (Field 1.9.10); internal format is undocumented and may change.')}</div>`;

    h += b.cats.map((x) => {
      const hasList = b.lists && b.lists[x.name];
      const cls = hasList ? ' class="dotted"' : '';
      return `<div class="row"><i style="background:${x.color}"></i><span${cls}>${esc(cat(x.name))}</span><span>${wan(x.tokens)}</span><em>${pct(x.tokens)}</em></div>`;
    }).join('');

    h += `<div class="row" style="margin-top:4px"><i style="background:#7a7a85"></i><span>${t('自上次更新以來', 'Since last update')}</span><span>${wan(b.since_last)}</span><em>${pct(b.since_last)}</em></div>`;
    h += `<div class="row"><i style="background:#2b2b33"></i><span>${t('可用空間', 'Available')}</span><span>${wan(b.available)}</span><em>${pct(b.available)}</em></div>`;

    const folds = Object.entries(b.lists || {});
    if (folds.length) {
      h += `<div class="fold">` + folds.map(([k, arr]) => {
        const isOpen = openFolds.has(k);
        return `<div class="fold-hd" role="button" tabindex="0" data-fold="${esc(k)}"><span>${isOpen ? '▾' : '▸'} ${esc(cat(k))}</span><span class="muted">${arr.length}</span></div>` +
          (isOpen ? `<div class="fold-bd">${arr.map((item) => `<div>・${esc(item)}</div>`).join('')}</div>` : '');
      }).join('') + `</div>`;
    }
    return h;
  }

  function render(resetScroll = false) {
    const r = mount(); if (!r) return; const d = data, pill = r.querySelector('.pill'), box = r.querySelector('.box');
    const prevScroll = !resetScroll && typeof box.scrollTop === 'number' ? box.scrollTop : 0;
    const setBoxHtml = (html) => {
      box.innerHTML = html;
      if (typeof box.scrollTop === 'number') box.scrollTop = prevScroll;
      kit.scrollHint(box)();
    };
    if (!d || !d.models || !d.models.length) {
      pill.innerHTML = `${t('快取', 'Cache')} <b>${t('無資料', 'No data')}</b>`;
      syncSkillsDot();
      setBoxHtml(renderSkillsBanner() + `<span class="muted">${t('最近 7 天沒有用量紀錄。', 'No usage records for the last 7 days.')}</span>` + renderSkillsFoot());
      place();
      return;
    }
    const sel = selectedId();
    if (sel !== shown) { shown = sel; inspectId = sel; }
    const detected = d.recent.find((c) => c.id === sel);
    const cur = detected || d.recent[0];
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
      (hasCtx ? `<span class="ctxpart"> <span class="pill-sep">·</span> ${t('上下文', 'Context')} <b style="color:${ctxTextColor(curCtxPct)}">${pctInt(curCtxPct)}%</b></span>` : '');
    pill.title = cur
      ? `${detected ? t('目前對話', 'Current conversation') : t('最新對話', 'Latest conversation')}${ks.length ? ` + ${ks.length} ${t('個子代理', 'subagents')}` : ''} ${t('快取命中率', 'cache hit rate')} ${pillHit}%${hasCtx ? ` · ${t('上下文已用', 'context used')} ${curCtxPct}%` : ''}`
      : t('最近 7 天全部對話的快取命中率', 'Cache hit rate for all conversations in the last 7 days');
    syncSkillsDot();

    const order = d.recent.filter((c) => !c.parent || !d.recent.some((p) => p.id === c.parent)).flatMap((c) => [c, ...kids(c.id)]);

    let h = `<div class="tabs">` +
      `<div role="button" tabindex="0" class="tab ${activeTab === 'cache' ? 'active' : ''}" data-tab="cache">${t('快取與各模型統計', 'Cache & models')}</div>` +
      `<div role="button" tabindex="0" class="tab ${activeTab === 'context' ? 'active' : ''}" data-tab="context">${t('上下文結構', 'Context breakdown')} (${targetCtx?.breakdown?.used_pct ?? 0}%)</div>` +
      `</div>`;

    if (activeTab === 'context') {
      h += renderSkillsBanner();
      h += `<select class="picker" data-ctx-picker>` + order.map((c) => {
        const prefix = c.parent ? '　└ ' : (c.id === cur?.id ? '▶ ' : '');
        const pctStr = c.breakdown ? ` (${c.breakdown.used_pct}%・${wan(c.breakdown.used)})` : '';
        return `<option value="${esc(c.id)}"${c.id === targetCtx?.id ? ' selected' : ''}>${prefix}${name(c)}${pctStr}</option>`;
      }).join('') + `</select>`;
      h += renderContextBreakdown(targetCtx);
      const hasExpanded = expanded.size > 0 || openKids.size > 0 || openCurKids;
      h += `<div class="foot muted"><span>${t('更新', 'Updated')} ${esc(d.updated)} · ${t('有新資料時自動更新', 'updates when new data arrives')}</span>` +
        (hasExpanded ? `<span class="link" role="button" tabindex="0" style="margin:0" data-collapse-all="1">${t('收合全部', 'Collapse all')}</span>` : '') + `</div>` + renderSkillsFoot();
      setBoxHtml(h);
      place();
      return;
    }

    h += renderSkillsBanner();
    h += `<h4 style="margin-top:0">${detected ? t('目前對話', 'Current conversation') : t('最新對話（自動跟隨最後活躍對話）', 'Latest conversation (auto-follow)')}</h4>`;
    const head = (c) => `<div class="row" style="grid-template-columns:1fr 4.33em"><b>${name(c)}</b><em style="color:${color(c.hit)}">${c.hit}%</em></div>${detail(c, true)}`;
    h += cur ? `<div class="cur">` +
      (ks.length ? `<div class="row" style="grid-template-columns:1fr 4.33em"><span>${t('合計（主對話＋', 'Total (main + ')}${ks.length} ${t('個子代理）', 'subagents)')}<span class="badge" role="button" tabindex="0" data-cur-kids="1">${openCurKids ? '▾ ' + t('收合子代理', 'Hide subagents') : '▸ ' + t('展開子代理', 'Show subagents')}</span></span><em style="color:${color(pillHit)}"><b>${pillHit}%</b></em></div>` : '') +
      head(cur) + (openCurKids ? ks.map(head).join('') : '') +
      (cur.parent ? `<div class="muted">${t('這是子代理，上層對話：', 'Subagent · parent conversation: ')}${name(d.recent.find((c) => c.id === cur.parent) || { id: cur.parent, title: '' })}</div>` : '') +
      '</div>'
      : `<div class="cur muted">${t('沒有偵測到對話紀錄。', 'No conversation records detected.')}</div>`;

    const tot = d.cache + d.uncached + d.output || 1;
    const segs = [[t('快取讀取', 'Cached input'), d.cache, '#2f81f7'], [t('未命中輸入', 'Uncached input'), d.uncached, '#f0883e'], [t('輸出', 'Output'), d.output, '#2ea39b']];
    h += `<h4>${t('最近 7 天全部：命中', 'Last 7 days · cache hit')} ${d.hit}% (${wan(tot)} token)</h4>`;
    h += '<div class="bar">' + segs.map(([, v, c]) => `<span style="width:${(100 * v / tot).toFixed(2)}%;background:${c}"></span>`).join('') + '</div>';
    h += segs.map(([k, v, c]) => `<div class="row"><i style="background:${c}"></i><span>${k}</span><span>${wan(v)}</span><em>${(100 * v / tot).toFixed(1)}%</em></div>`).join('');
    h += `<h4>${t('各模型', 'By model')}</h4>` + d.models.map((m) => {
      const subs = m.subs || [];
      const singleFullSub = subs.length === 1 && subs[0].calls === m.calls;
      const subBadge = singleFullSub ? ` <span class="badge" style="cursor:default" title="${t('全部呼叫皆來自此子代理', 'All calls from this subagent')}">${t('子代理', 'Sub')} ${esc(subs[0].agent)}</span>` : '';
      return `<div class="row"><i style="background:${color(m.hit)}"></i><span>${esc(m.name)}${subBadge}</span><span class="muted" title="${t('快取讀取為 0 的呼叫次數', 'Calls with 0 cached input')}">${m.calls} ${t('次', 'calls')} · ${t('零命中 ', '')}${m.zero}${t(' 次', ' zero-hit')}</span><em style="color:${color(m.hit)}">${m.hit}%</em></div>` +
        (singleFullSub ? '' : subs.map((x, idx, arr) => `<div class="subrow"><span class="tree">${idx === arr.length - 1 ? '└' : '├'}</span><span>${t('子代理', 'Subagent')} ${esc(x.agent)}</span><span class="muted">${x.calls} ${t('次', 'calls')} · ${t('零命中 ', '')}${x.zero}${t(' 次', ' zero-hit')}</span><em style="color:${color(x.hit)}">${x.hit}%</em></div>`).join(''));
    }).join('');
    const roots = d.recent.filter((c) => !c.parent || !d.recent.some((p) => p.id === c.parent));
    h += `<h4>${t('各對話（點一下展開明細，徽章展開子代理）', 'Conversations (click to expand; badge toggles subagents)')}</h4>` + roots.map((c) => {
      const cKids = kids(c.id);
      const kidsOpen = openKids.has(c.id);
      const badge = cKids.length ? `<span class="badge" role="button" tabindex="0" data-kids="${esc(c.id)}" title="${t('展開／收合子代理對話', 'Toggle subagent conversations')}">${kidsOpen ? '▾' : '+'}${cKids.length} ${t('子代理', 'sub')}</span>` : '';
      return `<div class="row conv" role="button" tabindex="0" data-conv="${esc(c.id)}"><span>${c.id === cur?.id ? '▶ ' : ''}${name(c)}${badge}</span><span class="muted">${esc(c.time)}</span><em style="color:${color(c.hit)}">${c.hit}%</em></div>` +
        (expanded.has(c.id) ? detail(c, true) : '') +
        (kidsOpen ? cKids.map((k) => `<div class="row conv" role="button" tabindex="0" data-conv="${esc(k.id)}" style="padding-left:1.33em"><span class="muted">└ ${k.id === cur?.id ? '▶ ' : ''}${name(k)}</span><span class="muted">${esc(k.time)}</span><em style="color:${color(k.hit)}">${k.hit}%</em></div>` + (expanded.has(k.id) ? detail(k, true) : '')).join('') : '');
    }).join('');
    const hasExpanded = expanded.size > 0 || openKids.size > 0 || openCurKids;
    h += `<div class="foot muted"><span>${t('更新', 'Updated')} ${esc(d.updated)} · ${t('有新資料時自動更新', 'updates when new data arrives')}</span>` +
      (hasExpanded ? `<span class="link" role="button" tabindex="0" style="margin:0" data-collapse-all="1">${t('收合全部', 'Collapse all')}</span>` : '') + `</div>` + renderSkillsFoot();
    setBoxHtml(h);
    place();
  }

  // 模型額度：呼叫 App 自己的本機 RPC（設定 → 模型與用量 用的同一個），CSRF token 取自 App 自己存的 __APP_CONFIG__，只在記憶體使用。
  const GROUP = { 'Gemini Models': 'Gemini', 'Claude and GPT models': 'Claude/GPT' };
  const qcolor = (p) => (p >= 50 ? '#5a9a4a' : p >= 20 ? '#d29922' : '#f85149');
  const ring = (p, tip) => { const c = 2 * Math.PI * 8; return `<svg width="21" height="21" viewBox="0 0 21 21"><title>${esc(tip)}</title>` +
    `<circle cx="10.5" cy="10.5" r="8" fill="none" stroke="#3a3a42" stroke-width="2"/>` +
    `<circle cx="10.5" cy="10.5" r="8" fill="none" stroke="${qcolor(p)}" stroke-width="2" stroke-dasharray="${(c * p / 100).toFixed(1)} ${c.toFixed(1)}" transform="rotate(-90 10.5 10.5)"/>` +
    `<text x="10.5" y="13.2" text-anchor="middle" font-size="${p >= 100 ? 6.5 : 8}" fill="#e6e6e6">${p}</text></svg>`; };
  const when = (timestamp) => { const d = new Date(timestamp); return isNaN(d) ? '' : `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')} ${t('重置', 'reset')}`; };
  let quotaRetry = null;
  let quotaOk = false;
  let quotaFails = 0;
  async function quota() {
    if (window.__agyHudGen !== GEN) return;
    const r = mount(); if (!r) return; const q = r.querySelector('.quota');
    try {
      const res = await fetch('/exa.language_server_pb.LanguageServerService/RetrieveUserQuotaSummary', { method: 'POST', body: '{}',
        headers: { 'content-type': 'application/json', 'connect-protocol-version': '1', 'x-codeium-csrf-token': window.__APP_CONFIG__?.csrfToken || '' } });
      if (window.__agyHudGen !== GEN) return;
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const groups = (await res.json()).response?.groups || [];
      if (window.__agyHudGen !== GEN) return;
      q.innerHTML = (groups.length ? `<span class="qtag">${t('剩餘', 'Left')}</span>` : '') + groups.map((g) => {
        const displayName = String(g.displayName || 'Models');
        const name = GROUP[displayName] || displayName.replace(/^Gemini 4 /, '');
        const fullName = displayName;
        const buckets = (g.buckets || []).filter((b) => b.remainingFraction != null && Number.isFinite(Number(b.remainingFraction)));
        return `<span title="${esc(fullName)}">${esc(name)}</span>` + buckets.map((b) => {
          const p = Math.max(0, Math.min(100, Math.round(Number(b.remainingFraction) * 100)));
          // 同一組有兩個額度環時標上時段，否則分不出哪個是五小時、哪個是每週。
          const tag = buckets.length > 1 ? `<span class="qtag">${b.window === '5h' ? t('五小時', '5h') : t('每週', 'Weekly')}</span>` : '';
          return tag + ring(p, `${fullName} ${b.window === '5h' ? t('五小時', '5-hour') : t('每週', 'weekly')} ${t('限額剩餘', 'quota remaining')} ${p}% · ${when(b.resetTime)}`);
        }).join('');
      }).join('<span class="sep">｜</span>');
      q.title = '';
      q.classList.remove('stale');
      quotaOk = true; quotaFails = 0;
      if (quotaRetry != null) { clearTimeout(quotaRetry); quotaRetry = null; }
      place();
    } catch (e) {
      if (window.__agyHudGen !== GEN) return;
      quotaFails += 1;
      const reason = String(e && e.message || e);
      if (quotaOk) {
        // 已成功顯示過：保留上次的額度環，只標示為過期，不再用「讀取中」蓋掉。
        q.classList.add('stale');
        q.title = t('額度暫時無法更新，顯示的是上次結果：', 'Quota could not be refreshed; showing the last result: ') + reason;
      } else {
        // 從未成功：連續失敗數次後改顯示「無法取得」，避免永遠停在「讀取中」。
        q.textContent = quotaFails >= 3 ? t('額度無法取得', 'Quota unavailable') : t('額度讀取中…', 'Loading quota…');
        q.title = reason;
      }
      place();
      if (window.__agyHudGen === GEN && quotaRetry == null) {
        // 退避重試：3 秒起跳，每次加倍，最長 60 秒。
        const delay = Math.min(60000, 3000 * 2 ** Math.min(quotaFails - 1, 5));
        quotaRetry = setTimeout(() => { quotaRetry = null; if (window.__agyHudGen === GEN) quota(); }, delay);
      }
    }
  }
  if (document.readyState === 'loading') addEventListener('DOMContentLoaded', quota, { once: true }); else quota();
  const qtimer = setInterval(() => { if (window.__agyHudGen !== GEN) return clearInterval(qtimer); if (!document.hidden) quota(); }, 20000);

  window.__agentToolSkills = (s) => {
    skillsState = s && typeof s === 'object' ? s : null;
    syncSkillsDot();
    if (data) render();
    else place();
  };
  window.__agyCacheHud = (d) => { data = d; render(); quota(); };
  const timer = setInterval(() => {
    if (window.__agyHudGen !== GEN) {
      if (layoutObserver) { layoutObserver.disconnect(); layoutObserver = null; observedTargets = []; }
      return clearInterval(timer);
    }
    if (document.hidden) return;
    observeLayout();
    place();
    if (data && selectedId() !== shown) render();
  }, 1000);
})();
