// ==UserScript==
// @name         missav 點左右快轉
// @author       JJptt1980
// @version      1.0.1
// @description  全螢幕時點右半邊快轉 10 秒、點左半邊倒轉 10 秒
// @match        *://missav.com/*
// @match        *://*.missav.com/*
// @match        *://missav.ws/*
// @match        *://*.missav.ws/*
// @match        *://missav.ai/*
// @match        *://*.missav.ai/*
// @run-at       document-idle
// @grant        none
// @updateURL    https://raw.githubusercontent.com/JJptt1980/userscripts/main/missav-tap-seek.user.js
// @downloadURL  https://raw.githubusercontent.com/JJptt1980/userscripts/main/missav-tap-seek.user.js
// ==/UserScript==
(function () {
  'use strict';
  const STEP = 10;
  let tip;
  function showTip(text, right) {
    if (!tip) {
      tip = document.createElement('div');
      tip.style.cssText = 'position:fixed;top:50%;transform:translateY(-50%);z-index:2147483647;' +
        'background:rgba(0,0,0,.55);color:#fff;font:bold 20px sans-serif;padding:10px 16px;border-radius:24px;pointer-events:none;transition:opacity .3s';
    }
    const host = document.fullscreenElement || document.webkitFullscreenElement || document.body;
    if (tip.parentNode !== host) host.appendChild(tip);
    tip.textContent = text;
    tip.style.left = right ? '' : '8%';
    tip.style.right = right ? '8%' : '';
    tip.style.opacity = '1';
    clearTimeout(tip._t);
    tip._t = setTimeout(() => (tip.style.opacity = '0'), 600);
  }
  function onTap(e) {
    const fs = document.fullscreenElement || document.webkitFullscreenElement;
    if (!fs) return;
    const v = fs.tagName === 'VIDEO' ? fs : fs.querySelector('video');
    if (!v) return;
    const t = e.changedTouches ? e.changedTouches[0] : e;
    const w = window.innerWidth;
    const x = t.clientX;
    if (x > w * 0.35 && x < w * 0.65) return; // 中間保留給播放器原本的點擊（暫停、叫出控制列）
    if (t.clientY > window.innerHeight * 0.85) return; // 下方進度列不攔
    e.preventDefault();
    e.stopPropagation();
    const right = x >= w * 0.65;
    v.currentTime = Math.max(0, Math.min(v.duration || 1e9, v.currentTime + (right ? STEP : -STEP)));
    showTip(right ? '+10 秒 ▶▶' : '◀◀ −10 秒', right);
  }
  document.addEventListener('touchend', onTap, { capture: true, passive: false });
  document.addEventListener('click', (e) => { if (!('ontouchend' in window)) onTap(e); }, true);
})();
