// ==UserScript==
// @name         RT 小工具
// @namespace    rt-tweaks
// @version      1.3
// @author       JJptt1980
// @license      MIT
// @description  自動處理特定確認視窗
// @match        *://*.ruten.com.tw/*
// @run-at       document-start
// @grant        none
// @updateURL    https://raw.githubusercontent.com/JJptt1980/userscripts/main/ruten-tweaks.user.js
// @downloadURL  https://raw.githubusercontent.com/JJptt1980/userscripts/main/ruten-tweaks.user.js
// ==/UserScript==

(function () {
  'use strict';

  const log = (...a) => console.log('[RT]', ...a);

  // 網站以 cookie adultchk=ok 判斷是否已確認過年齡，
  // 沒有的話列表頁會把限制級商品的圖片換成鎖頭圖。
  // 在網站腳本讀取之前先寫入，整個 ruten.com.tw 網域共用，效期一年。
  if (!/(?:^|;\s*)adultchk=ok(?:;|$)/.test(document.cookie)) {
    document.cookie = 'adultchk=ok; domain=.ruten.com.tw; path=/; max-age=31536000; SameSite=Lax';
    log('已設定 adultchk cookie');
  }

  // 「同意 / 已成年」按鈕的文字
  const YES = /(已|年)\s*滿\s*(18|十八)|(18|十八)\s*歲\s*(以上|\(含\)以上)|我已成年|已成年|^\s*(是|確定|同意|進入|繼續)\s*$/;
  // 絕對不能點的按鈕（未成年 / 離開）
  const NO = /未滿|不滿|未成年|離開|取消|返回|否/;
  // 判斷頁面上真的有年齡確認內容，避免在一般頁面誤點「確定」之類的按鈕
  const CONTEXT = /(已|未|年)\s*滿\s*(18|十八)|限制級|18\s*禁/;

  const CANDIDATES = 'button, a, input[type="button"], input[type="submit"], [role="button"], .btn, [class*="btn"], [class*="button"]';
  const clicked = new WeakSet();

  const textOf = (el) => (el.textContent || el.value || '').trim();

  const isVisible = (el) => {
    const r = el.getBoundingClientRect();
    if (r.width === 0 && r.height === 0) return false;
    const s = getComputedStyle(el);
    return s.visibility !== 'hidden' && s.display !== 'none';
  };

  // 往上找最近一個含有年齡確認文字的容器
  const inAgeDialog = (el) => {
    for (let n = el.parentElement, i = 0; n && n !== document.body && i < 8; n = n.parentElement, i++) {
      const t = n.textContent || '';
      if (t.length > 3000) break; // 已經到整頁層級，不算
      if (CONTEXT.test(t)) return true;
    }
    return false;
  };

  const tryConfirm = () => {
    if (!document.body) return;
    for (const el of document.querySelectorAll(CANDIDATES)) {
      if (clicked.has(el)) continue;
      const t = textOf(el);
      if (!t || t.length > 30 || NO.test(t) || !YES.test(t)) continue;
      // 文字本身就寫明 18 歲的直接點；只有「是 / 確定」的要在年齡確認框裡才點
      const explicit = /18|十八|成年/.test(t);
      if (!explicit && !inAgeDialog(el)) continue;
      if (!isVisible(el)) continue;
      clicked.add(el);
      log('自動點擊:', t);
      el.click();
    }
  };

  let scheduled = false;
  let lastScheduledRun = 0;
  const schedule = () => {
    if (scheduled) return;
    scheduled = true;
    const delay = Math.max(0, 300 - (Date.now() - lastScheduledRun));
    setTimeout(() => requestAnimationFrame(() => {
      scheduled = false;
      lastScheduledRun = Date.now();
      tryConfirm();
    }), delay);
  };

  const EXPLICIT_YES = /18|十八|成年/;
  new MutationObserver((mutations) => {
    for (const mutation of mutations) {
      for (const node of mutation.addedNodes) {
        if (node.nodeType !== 1) continue;
        const text = node.textContent || '';
        if (CONTEXT.test(text) || (YES.test(text) && EXPLICIT_YES.test(text))) {
          schedule();
          return;
        }
      }
    }
  }).observe(document.documentElement, { childList: true, subtree: true });
  document.addEventListener('DOMContentLoaded', tryConfirm);
  window.addEventListener('load', tryConfirm);
})();
