// 注入 Hermes Desktop 視窗的 GPT/Codex 額度圓環與 Hermes 快取命中率面板。
// 資料由 launch-hermes-hud.js 呼叫 window.__hermesCacheHud(data) 推入。
(() => {
  const GEN = String(Date.now());
  window.__hermesHudGen = GEN;

  // place() puts the HUD in the titlebar left of the settings button; this CSS top is only the
  // fallback, below the titlebar-button tooltips (they open ~5px under the titlebar, ~24px tall).
  // z-index 40: under Hermes' overlays (settings backdrop z-50, menus z-50, tooltips 200), so they
  // draw over the HUD instead of being covered by it; still above in-page z-10/z-20 layers.
  const css = `
#hermes-cache-hud{position:fixed;top:calc(var(--titlebar-height,34px) + 34px);right:12px;z-index:40;font:var(--conversation-caption-font-size,12px)/1.45 var(--portal-font-body,system-ui,"Microsoft JhengHei",sans-serif);font-variant-numeric:tabular-nums;color:#e6e6e6;-webkit-app-region:no-drag;display:flex;align-items:center;gap:.55em;user-select:none;padding:.15em .6em;border-radius:1em;background:rgba(30,30,36,.88);border:1px solid #2d2d35}
#hermes-cache-hud.compact .quota{display:none}
#hermes-cache-hud .quota{font-size:.94em;color:#b2b2bc;white-space:nowrap;cursor:default;display:flex;align-items:center;gap:.3em}
#hermes-cache-hud .quota b{font-weight:600}
#hermes-cache-hud .quota .qtag{font-size:.84em;color:#9a9aa6;margin-left:.15em;font-weight:600;letter-spacing:.2px}
#hermes-cache-hud .quota svg{display:block;width:1.9em;height:1.9em}
#hermes-cache-hud .quota .sep{margin:0 .3em;color:#55555c}
#hermes-cache-hud .pill{cursor:pointer;padding:.18em .72em;border-radius:1em;background:#2a2a30;border:1px solid #3a3a42;white-space:nowrap;transition:background .15s;display:flex;align-items:center;gap:.35em;font-size:.96em}
#hermes-cache-hud .pill:hover{background:#34343c}
#hermes-cache-hud .pill b{font-weight:600}
#hermes-cache-hud .pill:focus-visible,#hermes-cache-hud .skills-dot:focus-visible,#hermes-cache-hud .tab:focus-visible,#hermes-cache-hud [role="button"]:focus-visible,#hermes-cache-hud .picker:focus-visible,#hermes-cache-hud .conv:focus-visible,#hermes-cache-hud .badge:focus-visible,#hermes-cache-hud .link:focus-visible,#hermes-cache-hud .pin-btn:focus-visible{outline:2px solid #79b8ff;outline-offset:2px}
@media (prefers-reduced-motion:reduce){#hermes-cache-hud *{transition:none!important}}
#hermes-cache-hud .skills-dot{cursor:pointer;border:1px solid #2e6bc6;background:#1c3252;color:#79b8ff;border-radius:999px;width:1.5em;height:1.5em;line-height:1;font-size:.9em;font-weight:700;padding:0;display:inline-flex;align-items:center;justify-content:center;flex-shrink:0}
#hermes-cache-hud .skills-dot[hidden]{display:none}
#hermes-cache-hud .skills-dot:hover{background:#25426b;color:#fff}
#hermes-cache-hud .skills-banner{display:flex;align-items:center;justify-content:space-between;gap:.5em;margin:0 0 .65em;padding:.45em .65em;background:#1c2a40;border:1px solid #2e4e7a;border-radius:.45em;font-size:.86em;color:#c9dcf7}
#hermes-cache-hud .skills-foot{display:flex;align-items:center;justify-content:space-between;gap:.5em;margin-top:.45em;padding-top:.45em;border-top:1px solid #2a2a32;font-size:.82em;color:#9a9aa6}
#hermes-cache-hud .skills-banner .link,#hermes-cache-hud .skills-foot .link{margin:0}
#hermes-cache-hud .box{display:none;position:absolute;right:0;top:2.4em;width:clamp(368px,29em,calc(100vw - 16px));max-width:calc(100vw - 16px);max-height:80vh;overflow:auto;padding:.85em 1.05em .95em;background:#1e1e24;border:1px solid #3a3a42;border-radius:.75em;box-shadow:0 10px 28px #000a;font-size:var(--conversation-text-base-size,13px)}
#hermes-cache-hud.open .box{display:block}
#hermes-cache-hud .card-head{display:flex;align-items:center;justify-content:space-between;gap:.4em;margin:0 0 .35em}
#hermes-cache-hud .card-head h4{margin:0}
#hermes-cache-hud .picker{width:100%;margin-bottom:.65em;padding:.35em .55em;background:#16161b;color:#e6e6e6;border:1px solid #3a3a42;border-radius:.42em;font:.92em/1.4 var(--portal-font-body,system-ui,"Microsoft JhengHei",sans-serif)}
#hermes-cache-hud .conv-wrap{display:flex;align-items:center;gap:.2em}
#hermes-cache-hud .conv-wrap .conv{flex:1;min-width:0}
#hermes-cache-hud .pin-btn{flex-shrink:0;cursor:pointer;border:1px solid transparent;background:transparent;color:#8b8b96;font-size:.95em;line-height:1;padding:.2em .4em;border-radius:.3em}
#hermes-cache-hud .pin-btn:hover{background:#2c2c33;color:#e6e6e6}
#hermes-cache-hud .pin-btn.active{color:#79b8ff;border-color:#2e4369;background:#1c2536}
#hermes-cache-hud h4{margin:.9em 0 .35em;font-size:.9em;color:#a8a8b2;font-weight:500}
#hermes-cache-hud .bar{display:flex;height:.48em;border-radius:.25em;overflow:hidden;background:#2f2f37;margin:.4em 0 .6em}
#hermes-cache-hud .bar span{display:block;height:100%}
#hermes-cache-hud .row{display:grid;grid-template-columns:.75em 1fr auto 4.6em;gap:.55em;align-items:center;padding:.22em 0}
#hermes-cache-hud .row i{width:.65em;height:.65em;border-radius:2px;display:inline-block}
#hermes-cache-hud .row em{font-style:normal;text-align:right;color:#d2d2d8}
#hermes-cache-hud .badge{display:inline-block;margin-left:.4em;padding:.05em .45em;border-radius:.6em;background:#2b2b34;border:1px solid #40404c;color:#b2bdd8;font-size:.82em;line-height:1.45;cursor:pointer;vertical-align:middle}
#hermes-cache-hud .badge:hover{background:#373743;color:#fff}
#hermes-cache-hud .conv{cursor:pointer;grid-template-columns:1fr auto 4.4em;border-radius:.35em;padding:.28em .42em}
#hermes-cache-hud .conv:hover{background:#2c2c33}
#hermes-cache-hud .conv span:first-child{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#hermes-cache-hud .cur{background:#26262e;border:1px solid #34343e;border-radius:.55em;padding:.7em .85em}
#hermes-cache-hud .muted{color:#9a9aa6}
#hermes-cache-hud .link{color:#79b8ff;cursor:pointer;font-size:.86em;padding:.2em .55em;background:#1c2536;border:1px solid #2e4369;border-radius:.38em;display:inline-block}
#hermes-cache-hud .link:hover{background:#25334a}
#hermes-cache-hud .foot{display:flex;justify-content:space-between;align-items:center;margin-top:.7em;font-size:.82em}
#hermes-cache-hud .box::-webkit-scrollbar{width:5px;height:5px}
#hermes-cache-hud .box::-webkit-scrollbar-thumb{background:#43434f;border-radius:3px}
#hermes-cache-hud .box::-webkit-scrollbar-track{background:transparent}
`;

  const LANG = window.__agentToolLang === 'en' ? 'en' : 'zh-TW';
  const t = (zh, en) => (LANG === 'en' ? en : zh);
  const color = (h) => (h >= 70 ? '#2f81f7' : h >= 40 ? '#d29922' : '#f85149');
  const qcolor = (p) => (p >= 50 ? '#5a9a4a' : p >= 20 ? '#d29922' : '#f85149');
  const DEFAULT_CONVS_LIMIT = 6;
  const pctInt = (v) => Math.round(Number(v) || 0);
  const rate = (u, c) => (u + c ? Math.round(1000 * c / (u + c)) / 10 : 0);
  const wan = (n) => {
    const v = Number(n || 0);
    if (LANG === 'en') return Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 }).format(v);
    if (v >= 100000000) return (v / 100000000).toFixed(2) + '億';
    return v >= 10000 ? (v / 10000).toFixed(1) + '萬' : v.toLocaleString();
  };
  const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  const ring = (p, tip) => {
    const c = 2 * Math.PI * 10;
    return `<svg width="26" height="26" viewBox="0 0 26 26"><title>${esc(tip)}</title>` +
      `<circle cx="13" cy="13" r="10" fill="none" stroke="#3a3a42" stroke-width="2.3"/>` +
      `<circle cx="13" cy="13" r="10" fill="none" stroke="${qcolor(p)}" stroke-width="2.3" stroke-dasharray="${(c * p / 100).toFixed(1)} ${c.toFixed(1)}" transform="rotate(-90 13 13)"/>` +
      `<text x="13" y="16.2" text-anchor="middle" font-size="${p >= 100 ? 8 : 9.5}" font-weight="600" fill="#f0f0f5">${p}</text></svg>`;
  };

  function selectedId() {
    const href = location.href + ' ' + location.pathname + ' ' + location.search + ' ' + (location.hash || '');
    const m = href.match(/(?:sessions?|threads?|c)\/([A-Za-z0-9_-]{6,64})/i) || href.match(/sessionId=([A-Za-z0-9_-]{6,64})/i);
    if (m) return m[1];
    const winTitle = (document.title || '').split(' - ')[0].trim();
    if (winTitle && data?.recent) {
      const hit = data.recent.find((c) => c.title && (c.title === winTitle || winTitle.startsWith(c.title)));
      if (hit) return hit.id;
    }
    return '';
  }

  let root, data = null, shown = '', pinnedId = '', showAllConvs = false, expanded = new Set(), openKids = new Set(), openCurKids = false;
  let skillsState = null, listenersBound = false;
  let layoutObserver = null, observedEl = null;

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

  function findTitlebarAnchor() {
    for (const sel of ['[data-titlebar-cluster="right"]', '[data-slot="portal-chat-bar-tools"]']) {
      const el = document.querySelector(sel);
      const r = visibleRect(el);
      if (r) return { el, rect: r };
    }
    return null;
  }

  function observeLayout() {
    if (typeof ResizeObserver !== 'function') return;
    if (window.__hermesHudGen !== GEN) {
      if (layoutObserver) { layoutObserver.disconnect(); layoutObserver = null; observedEl = null; }
      return;
    }
    const anchor = findTitlebarAnchor();
    const target = anchor?.el?.parentElement || anchor?.el || null;
    if (target === observedEl) return;
    if (layoutObserver) layoutObserver.disconnect();
    observedEl = target;
    if (!target) { layoutObserver = null; return; }
    layoutObserver = new ResizeObserver(() => {
      if (window.__hermesHudGen !== GEN) { layoutObserver.disconnect(); layoutObserver = null; observedEl = null; return; }
      place();
    });
    layoutObserver.observe(target);
  }

  function mount() {
    if (window.__hermesHudGen !== GEN) return null;
    if (root && document.body && document.body.contains(root)) return root;
    if (!document.body || !document.head) return null;
    document.querySelectorAll('#hermes-cache-hud, #hermes-cache-hud-style').forEach((el) => el.remove());
    const st = document.createElement('style');
    st.id = 'hermes-cache-hud-style';
    st.textContent = css + `#hermes-cache-hud:not([data-gen="${GEN}"]){display:none!important}`;
    document.head.appendChild(st);

    root = document.createElement('div');
    root.id = 'hermes-cache-hud';
    root.dataset.gen = GEN;
    root.innerHTML = `<span class="quota"></span><div class="pill" role="button" tabindex="0">${t('快取', 'Cache')} <b>…</b></div><button type="button" class="skills-dot" aria-label="${t('技能有更新', 'Skills update available')}" hidden>↑</button><div class="box">${t('讀取中…', 'Loading…')}</div>`;
    root.onclick = (e) => {
      e.stopPropagation();
      if (e.target?.closest?.('.skills-dot')) {
        root.classList.add('open');
        render(true);
      }
    };
    const pillEl = root.querySelector('.pill');
    const toggleOpen = () => { root.classList.toggle('open'); place(); };
    pillEl.onclick = toggleOpen;
    pillEl.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggleOpen(); } };
    const boxEl = root.querySelector('.box');
    const handleBoxAction = (e) => {
      if (e.target.closest('[data-skills-check]')) { triggerSkills('check'); return; }
      if (e.target.closest('[data-skills-update]')) { triggerSkills('update'); return; }
      if (e.target.closest('[data-unpin]')) {
        pinnedId = '';
        render();
        return;
      }
      const pinEl = e.target.closest('[data-pin]');
      if (pinEl) {
        e.stopPropagation();
        const pid = pinEl.getAttribute('data-pin');
        pinnedId = pinnedId === pid ? '' : pid;
        render();
        return;
      }
      if (e.target.closest('[data-toggle-all-convs]')) {
        showAllConvs = !showAllConvs;
        render();
        return;
      }
      if (e.target.closest('[data-collapse-all]')) {
        expanded.clear();
        openKids.clear();
        openCurKids = false;
        render();
        return;
      }
      if (e.target.closest('[data-cur-kids]')) {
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
    boxEl.onchange = (e) => {
      if (e.target?.matches?.('[data-main-picker]')) {
        pinnedId = e.target.value;
        render();
      }
    };
    if (!listenersBound) {
      listenersBound = true;
      if (typeof document.addEventListener === 'function') {
        const closeOut = (e) => {
          if (window.__hermesHudGen !== GEN) return document.removeEventListener('click', closeOut);
          if (root && !root.contains(e.target)) root.classList.remove('open');
        };
        const closeEsc = (e) => {
          if (window.__hermesHudGen !== GEN) return document.removeEventListener('keydown', closeEsc);
          if (e.key === 'Escape' && root) root.classList.remove('open');
        };
        const onVis = () => {
          if (window.__hermesHudGen !== GEN) return document.removeEventListener('visibilitychange', onVis);
          if (!document.hidden) { observeLayout(); place(); renderQuota(); }
        };
        document.addEventListener('click', closeOut);
        document.addEventListener('keydown', closeEsc);
        document.addEventListener('visibilitychange', onVis);
      }
      if (typeof window.addEventListener === 'function') {
        const onResize = () => {
          if (window.__hermesHudGen !== GEN) return window.removeEventListener('resize', onResize);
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

  function renderQuota(skipPlace = false) {
    const r = mount();
    if (!r) return;
    const q = r.querySelector('.quota');
    const groups = data?.quota || [];
    if (!groups.length) {
      q.textContent = data?.quotaStatus === 'unavailable' ? t('GPT 額度不可用', 'GPT quota unavailable') : t('GPT 週 / 五小額度', 'GPT Weekly / 5h');
      if (!skipPlace) place();
      return;
    }
    q.innerHTML = groups.map((g) => {
      const label = (!g.name || g.name === '週額度 / 五小額度' || g.name === 'Weekly / 5h')
        ? t('GPT 額度', 'GPT Quota')
        : g.name;
      const ordered = [...(g.buckets || [])].sort((a, b) => (a.window === 'week' ? -1 : 1) - (b.window === 'week' ? -1 : 1));
      return `<span>${esc(label)}</span>` + ordered.map((b) => {
        const p = b.remaining ?? 0;
        const tagText = b.window === 'week' ? t('每週', 'Weekly') : b.window === '5h' ? t('五小時', '5-hour') : t(b.label, b.label);
        const rstText = LANG === 'en'
          ? String(b.reset || '').replace(' 已重置', ' already reset').replace(' 重置', ' reset')
          : String(b.reset || '');
        const winLabel = b.window === '5h' ? t('五小額度（5 小時）', '5-hour') : b.window === 'week' ? t('週額度（每週）', 'Weekly') : t(b.label, b.label);
        return (tagText ? `<span class="qtag">${esc(tagText)}</span>` : '') + ring(p, `${winLabel} ${t('限額剩餘', 'remaining')} ${p}% (${t('已用', 'used')} ${b.used}%)${rstText ? ', ' + rstText : ''}`);
      }).join('');
    }).join('<span class="sep">｜</span>') + (data?.quotaStatus === 'stale' ? `<span title="${esc(t('上次成功更新：', 'Last successful update: ') + (data.quotaUpdated || ''))}">${t('過期', 'Stale')}</span>` : '');
    if (!skipPlace) place();
  }

  const convName = (c) => esc(c.parent ? t('子代理 ', 'Subagent ') + (c.title || c.id.slice(0, 8)) : c.title || c.id.slice(0, 8));
  const detail = (c) => `<div class="muted">${c.calls} ${t('次呼叫', 'calls')} · ${t('快取讀取', 'Cached input')} ${wan(c.cache)} · ${t('未命中', 'Uncached')} ${wan(c.uncached)} · ${t('輸出', 'Output')} ${wan(c.output)}</div>`;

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
      setBoxHtml(renderSkillsBanner() + `<span class="muted">${t('目前沒有 Hermes 對話用量紀錄。', 'No Hermes conversation usage records available.')}</span>` + renderSkillsFoot());
      place();
      return;
    }
    const sel = selectedId();
    if (sel !== shown) shown = sel;
    const pinned = pinnedId ? d.recent.find((c) => c.id === pinnedId) : null;
    if (pinnedId && !pinned) pinnedId = '';
    const isDetected = !pinned && d.recent.some((c) => c.id === sel);
    const cur = pinned || d.recent.find((c) => c.id === sel) || d.recent[0];
    const kids = (id) => d.recent.filter((c) => c.parent === id);
    const ks = cur ? kids(cur.id) : [];
    const all = cur ? [cur, ...ks] : [];
    const sum = (k) => all.reduce((n, c) => n + (c[k] || 0), 0);
    const pillHit = cur ? rate(sum('uncached'), sum('cache')) : d.hit;
    pill.innerHTML = `${t('快取', 'Cache')} <b style="color:${color(pillHit)}">${pctInt(pillHit)}%</b>`;
    pill.title = cur
      ? `${pinned ? t('已鎖定對話', 'Pinned conversation') : isDetected ? t('目前對話', 'Current conversation') : t('最新對話', 'Latest conversation')} (${cur.title}) ${t('快取命中率', 'cache hit rate')} ${pillHit}%`
      : t('Hermes 快取命中率', 'Hermes cache hit rate');
    syncSkillsDot();

    const order = d.recent.filter((c) => !c.parent || !d.recent.some((p) => p.id === c.parent)).flatMap((c) => [c, ...kids(c.id)]);
    const convOptions = `<option value=""${!pinnedId ? ' selected' : ''}>${t('自動跟隨（目前／最新）', 'Auto-follow (current / latest)')}</option>` +
      order.map((c) => {
        const prefix = c.parent ? '　└ ' : (c.id === sel ? '● ' : '');
        return `<option value="${esc(c.id)}"${c.id === pinnedId ? ' selected' : ''}>${prefix}${convName(c)} (${c.hit}%)</option>`;
      }).join('');
    let h = renderSkillsBanner() + `<select class="picker" data-main-picker title="${t('切換主卡片與上方標籤顯示的對話', 'Choose conversation shown in pill and main card')}">${convOptions}</select>`;
    const cardLabel = pinned ? t('已鎖定對話', 'Pinned conversation') : isDetected ? t('目前對話', 'Current conversation') : t('最新對話', 'Latest conversation');
    h += `<div class="card-head"><h4>${cardLabel}</h4>${pinned ? `<span class="link" role="button" tabindex="0" data-unpin="1">${t('回到自動', 'Auto')}</span>` : ''}</div>`;
    const head = (c) => `<div class="row" style="grid-template-columns:1fr 4.4em"><b>${convName(c)}</b><em style="color:${color(c.hit)}">${c.hit}%</em></div>${detail(c)}`;
    h += cur
      ? `<div class="cur">` +
        (ks.length ? `<div class="row" style="grid-template-columns:1fr 4.4em"><span>${t('合計（主對話＋', 'Total (main + ')}${ks.length} ${t('個子代理）', 'subagents)')}<span class="badge" role="button" tabindex="0" data-cur-kids="1">${openCurKids ? '▾ ' + t('收合子代理', 'Hide subagents') : '▸ ' + t('展開子代理', 'Show subagents')}</span></span><em style="color:${color(pillHit)}"><b>${pillHit}%</b></em></div>` : '') +
        head(cur) +
        (openCurKids ? ks.map(head).join('') : '') +
        `</div>`
      : `<div class="cur muted">${t('沒有偵測到對話。', 'No conversation detected.')}</div>`;

    const tot = d.cache + d.uncached + d.output || 1;
    const segs = [[t('快取讀取', 'Cached input'), d.cache, '#2f81f7'], [t('未命中輸入', 'Uncached input'), d.uncached, '#f0883e'], [t('輸出', 'Output'), d.output, '#2ea39b']];
    h += `<h4>${t('近 30 天 Hermes 對話：命中', 'Hermes 30-day cache hit')} ${d.hit}% (${wan(tot)} token)</h4>`;
    h += '<div class="bar">' + segs.map(([, v, c]) => `<span style="width:${(100 * v / tot).toFixed(2)}%;background:${c}"></span>`).join('') + '</div>';
    h += segs.map(([k, v, c]) => `<div class="row"><i style="background:${c}"></i><span>${k}</span><span>${wan(v)}</span><em>${(100 * v / tot).toFixed(1)}%</em></div>`).join('');

    h += `<h4>${t('各模型', 'By model')}</h4>` + d.models.map((m) =>
      `<div class="row"><i style="background:${color(m.hit)}"></i><span>${esc(m.name)}</span><span class="muted">${m.calls} ${t('次', 'calls')}</span><em>${m.hit}%</em></div>`
    ).join('');

    const roots = d.recent.filter((c) => !c.parent || !d.recent.some((p) => p.id === c.parent));
    const shownRoots = showAllConvs ? roots : roots.slice(0, DEFAULT_CONVS_LIMIT);
    const convRow = (c, indent = false) => {
      const cKids = indent ? [] : kids(c.id);
      const kidsOpen = openKids.has(c.id);
      const isPinned = pinnedId === c.id;
      const badge = cKids.length ? `<span class="badge" role="button" tabindex="0" data-kids="${esc(c.id)}">${kidsOpen ? '▾' : '+'}${cKids.length} ${t('子代理', 'sub')}</span>` : '';
      const pinBtn = `<button type="button" class="pin-btn${isPinned ? ' active' : ''}" data-pin="${esc(c.id)}" title="${isPinned ? t('取消鎖定，回到自動跟隨', 'Unpin and return to auto-follow') : t('鎖定此對話顯示在主卡片與標籤', 'Pin this conversation to pill and main card')}">${isPinned ? '●' : '◎'}</button>`;
      return `<div class="conv-wrap">` +
        `<div class="row conv" role="button" tabindex="0" data-conv="${esc(c.id)}"${indent ? ' style="padding-left:1em"' : ''}>` +
        `<span${indent ? ' class="muted"' : ''}>${indent ? '└ ' : ''}${c.id === cur?.id ? '▶ ' : ''}${convName(c)}${badge}</span>` +
        `<span class="muted">${esc(c.time)}</span><em style="color:${color(c.hit)}">${c.hit}%</em></div>${pinBtn}</div>` +
        (expanded.has(c.id) ? detail(c) : '') +
        (kidsOpen ? cKids.map((k) => convRow(k, true)).join('') : '');
    };
    h += `<h4>${t('最近對話', 'Recent conversations')} (${roots.length})</h4>` + shownRoots.map((c) => convRow(c, false)).join('');
    if (roots.length > DEFAULT_CONVS_LIMIT) {
      h += `<div style="margin-top:.3em"><span class="link" role="button" tabindex="0" data-toggle-all-convs="1">${showAllConvs ? t('只顯示前 6 筆', 'Show first 6') : `${t('顯示全部', 'Show all')} (${roots.length})`}</span></div>`;
    }

    const hasExpanded = expanded.size > 0 || openKids.size > 0 || openCurKids;
    h += `<div class="foot muted"><span>${t('更新', 'Updated')} ${esc(d.updated)} · ${t('每 30 秒自動更新', 'refreshes every 30 seconds')}</span>` +
      (hasExpanded ? `<span class="link" role="button" tabindex="0" data-collapse-all="1">${t('收合全部', 'Collapse all')}</span>` : '') + `</div>` + renderSkillsFoot();
    setBoxHtml(h);
    place();
  }

  window.__agentToolSkills = (s) => {
    skillsState = s && typeof s === 'object' ? s : null;
    syncSkillsDot();
    if (data) render();
    else place();
  };
  window.__hermesCacheHud = (d) => {
    data = d;
    render();
  };

  // Sit in the titlebar just left of Hermes' right tool cluster ([data-titlebar-cluster="right"]
  // or newer [data-slot="portal-chat-bar-tools"]), so tooltips below the titlebar stay unobstructed.
  function place() {
    const winW = typeof window.innerWidth === 'number' ? window.innerWidth : null;
    if (!root || !root.style || winW === null) return;
    const anchor = findTitlebarAnchor();
    const box = root.querySelector?.('.box');
    if (!anchor) {
      root.style.top = root.style.right = '';
      if (box && box.style) box.style.right = '';
      if (root.classList && typeof root.classList.remove === 'function') root.classList.remove('compact');
      root.style.visibility = '';
      return;
    }
    const b = anchor.rect;
    // 頁面縮放（CSS zoom）時，style 的 px 會被放大，需換算回視窗座標。
    const rr0 = typeof root.getBoundingClientRect === 'function' ? root.getBoundingClientRect() : null;
    const z = rr0 && rr0.width > 0 && root.offsetWidth > 0 ? rr0.width / root.offsetWidth : 1;
    const right = Math.max(8 / z, Math.round((winW - b.left + 8) / z));
    root.style.right = `${right}px`;
    root.style.top = `${Math.max(4 / z, Math.round((b.top + (b.height - (root.offsetHeight || 26) * z) / 2) / z))}px`;

    // 窄標題列守衛：實際量測左側元件（分頁／按鈕）的右緣，避免與 HUD 重疊。
    // 三段降級：完整 → 隱藏額度圓環（compact）→ 整個 HUD 隱藏（visibility:hidden），絕不重疊。
    if (root.classList && typeof root.classList.add === 'function') {
      const bar = anchor.el.parentElement;
      const barRect = visibleRect(bar);
      if (barRect) {
        let leftEdge = barRect.left;
        const kids = bar.querySelectorAll ? bar.querySelectorAll('*') : [];
        for (const el of kids) {
          if (el === anchor.el || anchor.el.contains(el) || el.contains(anchor.el) || root.contains(el) || el.contains(root)) continue;
          if (el.children && el.children.length && el.tagName !== 'BUTTON') continue;
          const r = visibleRect(el);
          if (r && r.right <= b.left) leftEdge = Math.max(leftEdge, r.right);
        }
        const hudRightEdge = b.left - 8;
        const avail = hudRightEdge - (leftEdge + 12);
        root.classList.remove('compact');
        const fullW = root.offsetWidth * z;
        root.classList.add('compact');
        const compactW = root.offsetWidth * z;
        if (fullW > 0 && avail >= fullW) root.classList.remove('compact');
        root.style.visibility = compactW > 0 && avail < compactW ? 'hidden' : '';
      } else {
        root.classList.remove('compact');
        root.style.visibility = '';
      }
    }
    if (box && box.style) {
      box.style.right = '';
      // 以實際 getBoundingClientRect 夾回視窗內（左右各留 8px）。
      const br = root.classList && root.classList.contains('open') && typeof box.getBoundingClientRect === 'function' ? box.getBoundingClientRect() : null;
      if (br && br.width > 0) {
        const cur = parseFloat(box.style.right) || 0;
        if (br.left < 8) box.style.right = `${Math.round(cur - (8 - br.left) / z)}px`;
        else if (br.right > winW - 8) box.style.right = `${Math.round(cur + (br.right - (winW - 8)) / z)}px`;
      }
    }
  }

  let tick = 0;
  const timer = setInterval(() => {
    if (window.__hermesHudGen !== GEN) {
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
