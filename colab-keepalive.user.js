// ==UserScript==
// @name         Colab 不掉線
// @namespace    jjptt
// @version      0.1
// @description  Colab 斷線時自動按「重新連線／連線」，連上後重跑全部儲存格（心跳那格會跟著重跑）
// @match        https://colab.research.google.com/*
// @grant        none
// ==/UserScript==
(function () {
  'use strict';
  let lastRun = 0;
  const words = ['重新連線', '重新連線執行階段', 'Reconnect', '連線', 'Connect'];
  setInterval(() => {
    const btns = [...document.querySelectorAll('button, md-text-button, mwc-button, colab-connect-button')];
    const hit = btns.find(b => words.includes((b.innerText || b.textContent || '').trim()));
    if (hit) {
      hit.click();
      console.log('[Colab 不掉線] 已按', hit.innerText);
      if (Date.now() - lastRun > 10 * 60 * 1000) {
        lastRun = Date.now();
        // 等 30 秒連上後，Ctrl+F9 全部執行
        setTimeout(() => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'F9', code: 'F9', ctrlKey: true, bubbles: true })), 30000);
      }
    }
  }, 60000);
})();
