// 三個 HUD（Antigravity／Codex／Hermes）共用的版面與無障礙小工具。
// 由 shared/hud-launcher.js 的 createHudLoader（kitPaths 選項）接在 hud.js 之前一起注入頁面。
// 重複注入時一律以最新定義覆蓋；各 HUD 在啟動時取用當下的版本。
(() => {
  // 取得元素的可見矩形；寬或高為 0 時視為不可見。
  function visibleRect(el) {
    if (!el || typeof el.getBoundingClientRect !== 'function') return null;
    const r = el.getBoundingClientRect();
    return r && r.width > 0 && r.height > 0 ? r : null;
  }

  // 要讓面板留在視窗左右邊界內（預設各留 8px）所需的水平位移（視窗座標，正值往右）；左緣優先。
  function edgeShift(rect, winW, margin = 8) {
    if (rect.left < margin) return margin - rect.left;
    if (rect.right > winW - margin) return (winW - margin) - rect.right;
    return 0;
  }

  // 逐段降級：先移除 levels 內所有 class，再依序加上，直到 fits() 成立。
  // 回傳實際加上的段數；全部加完仍放不下時回傳 -1（class 保留全部加上的狀態）。
  function degrade(el, levels, fits) {
    const cl = el.classList;
    for (const k of levels) cl.remove(k);
    for (let i = 0; i < levels.length; i++) {
      if (fits()) return i;
      cl.add(levels[i]);
    }
    return fits() ? levels.length : -1;
  }

  // 讓元素以 Enter／空白鍵觸發 handler；給了 selector 時只處理符合的事件目標。
  function bindKeyActivate(el, handler, selector) {
    el.onkeydown = (e) => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      if (selector && !e.target?.matches?.(selector)) return;
      e.preventDefault();
      handler(e);
    };
  }

  // 鍵盤焦點外框；scope 是 HUD 根節點選擇器，targets 是其中可聚焦元素的選擇器。
  const focusCss = (scope, targets) =>
    `${targets.map((s) => `${scope} ${s}:focus-visible`).join(',')}{outline:2px solid #79b8ff;outline-offset:2px}`;

  // 使用者要求減少動態效果時，關閉 HUD 內的所有轉場。
  const reducedMotionCss = (scope) => `@media (prefers-reduced-motion:reduce){${scope} *{transition:none!important}}`;

  window.__agentHudKit = { version: 1, visibleRect, edgeShift, degrade, bindKeyActivate, focusCss, reducedMotionCss };
})();
