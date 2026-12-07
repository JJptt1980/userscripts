// ==UserScript==
// @name         YouTube 精簡版
// @namespace    jjptt.youtube-lite
// @author       JJptt1980
// @version      1.2.5
// @match        https://www.youtube.com/*
// @match        https://m.youtube.com/*
// @grant        none
// @run-at       document-idle
// @updateURL    https://raw.githubusercontent.com/JJptt1980/userscripts/main/youtube-lite.user.js
// @downloadURL  https://raw.githubusercontent.com/JJptt1980/userscripts/main/youtube-lite.user.js
// ==/UserScript==

(function () {
  'use strict';

  // 手機網域改用電腦版，沿用舊版轉址方式。
  if (location.hostname === 'm.youtube.com') {
    const q = new URLSearchParams(location.search); q.set('app', 'desktop');
    location.replace('https://www.youtube.com' + location.pathname + '?' + q + location.hash);
    return;
  }

  localStorage.setItem('ytlite-installed', '1');   // 讓舊版全螢幕腳本看到就自動停用
  const RATE_KEY = 'ytfs-rate';
  const touch = matchMedia('(pointer: coarse)').matches;
  const player = () => document.querySelector('#movie_player');
  const video = () => document.querySelector('#movie_player video.html5-main-video');

  // 只加入暫停符號與播放清單按鈕兩個輕量介面。
  const style = document.createElement('style');
  style.textContent = `#ytlite-paused{display:none;position:fixed;z-index:2147483000;left:50%;top:50%;transform:translate(-50%,-50%);width:96px;height:96px;border-radius:50%;background:#0009;color:white;align-items:center;justify-content:center;font:48px system-ui;pointer-events:none}html.ytlite-full #ytlite-paused.show{display:flex}#ytlite-list{display:none;position:fixed;right:16px;bottom:16px;z-index:2147483001;padding:12px 16px;border-radius:24px;background:#222;color:white;text-decoration:none;font:16px system-ui}#ytlite-list.show{display:block}
    /* 首頁：一排 5 部、藏分類籤列與 Shorts 區，一頁多看幾部 */
    ytd-browse[page-subtype=home] ytd-rich-grid-renderer,ytd-browse[page-subtype=home] ytd-rich-item-renderer{--ytd-rich-grid-items-per-row:5!important;--ytd-rich-grid-posts-per-row:5!important}
    ytd-browse[page-subtype=home] ytd-rich-item-renderer{width:auto!important;max-width:none!important;min-width:0!important;margin:0!important}
    ytd-browse[page-subtype=home] ytd-feed-filter-chip-bar-renderer,ytd-browse[page-subtype=home] #frosted-glass,ytd-browse[page-subtype=home] ytd-rich-section-renderer{display:none!important}
    ytd-browse[page-subtype=home] ytd-rich-grid-row,ytd-browse[page-subtype=home] ytd-rich-grid-row #contents{display:contents!important}
    ytd-browse[page-subtype=home] ytd-rich-grid-renderer>#contents{display:grid!important;grid-template-columns:repeat(5,minmax(0,1fr))!important;gap:16px 12px!important;padding:0 12px!important;box-sizing:border-box!important;width:100%!important;max-width:100%!important;margin:0!important}`;
  document.head.appendChild(style);
  // 捷徑上方網址列的底色跟著 theme-color 走：改成黑色
  function blackBar() { document.querySelectorAll('meta[name=theme-color]').forEach(m => m.remove());
    const m = document.createElement('meta'); m.name = 'theme-color'; m.content = '#000000'; document.head.appendChild(m); }
  blackBar(); document.addEventListener('yt-navigate-finish', blackBar);
  const pausedMark = document.createElement('div'); pausedMark.id = 'ytlite-paused'; pausedMark.textContent = '⏸';
  document.body.appendChild(pausedMark);
  const playlist = document.createElement('a'); playlist.id = 'ytlite-list'; playlist.href = '/feed/playlists'; playlist.textContent = '☰ 播放清單';
  document.body.appendChild(playlist);

  // 只在首頁顯示播放清單捷徑，支援 YouTube 單頁導覽。
  function updatePage() { playlist.classList.toggle('show', location.pathname === '/');
    setTimeout(() => { const c = document.querySelector('ytd-browse[page-subtype=home] ytd-rich-grid-renderer>#contents'), it = document.querySelector('ytd-browse[page-subtype=home] ytd-rich-item-renderer'), r = it && it.getBoundingClientRect(), cr = c && c.getBoundingClientRect(), m = document.querySelector('meta[name=theme-color]');
      playlist.textContent = 'v125 ' + (c ? getComputedStyle(c).display + ' ' + Math.round(cr.left) + '-' + Math.round(cr.right) : 'noC') + ' it' + (r ? Math.round(r.left) + '/' + Math.round(r.width) : '-') + ' W' + innerWidth + ' ' + (m ? m.content : 'noM') + ' n' + document.querySelectorAll('meta[name=theme-color]').length; }, 5000); }
  updatePage();
  document.addEventListener('yt-navigate-finish', updatePage);

  // 播放器進入／離開廣告時才調整，並在廣告結束還原狀態。
  let adState = null;
  function updateAd() {
    const p = player(), v = video();
    if (!p || !v) return;
    const ad = p.classList.contains('ad-showing');
    if (ad && !adState) adState = { volume: v.volume, muted: v.muted, rate: v.playbackRate };
    if (ad) {
      v.muted = true; v.playbackRate = 16;
      const skip = p.querySelector('.ytp-ad-skip-button, .ytp-ad-skip-button-modern');
      if (skip && !skip.disabled) skip.click();
    } else if (adState) {
      v.volume = adState.volume; v.muted = adState.muted; v.playbackRate = adState.rate; adState = null;
    }
  }
  const adObserver = new MutationObserver(updateAd);
  function watchPlayer() {
    const p = player();
    if (p && p !== watchedPlayer) {
      watchedPlayer = p;
      adObserver.disconnect();
      adObserver.observe(p, { attributes: true, attributeFilter: ['class'] });
    }
    applyRate();
  }
  let watchedPlayer = null;

  // 記住使用者倍速，影片載入資料時套用。
  function applyRate() {
    const v = video(); if (!v) return;
    const rate = parseFloat(localStorage.getItem(RATE_KEY));
    if (Number.isFinite(rate) && rate > 0 && v.playbackRate !== rate) v.playbackRate = rate;
  }
  function bindVideo() {
    watchPlayer();
    const v = video(); if (!v || v.dataset.ytliteBound) return;
    v.dataset.ytliteBound = '1';
    v.addEventListener('loadeddata', applyRate);
    v.addEventListener('play', () => pausedMark.classList.remove('show'));
    v.addEventListener('pause', () => pausedMark.classList.add('show'));
  }
  bindVideo();
  document.addEventListener('yt-navigate-finish', bindVideo);
  document.addEventListener('fullscreenchange', () => {
    document.documentElement.classList.toggle('ytlite-full', !!document.fullscreenElement);
    if (!document.fullscreenElement) pausedMark.classList.remove('show');
    else if (video() && video().paused) pausedMark.classList.add('show');
  });

  // 廣告可能在導覽後才建立播放器；只找播放器本身，不觀察 document 子樹。
  document.addEventListener('yt-navigate-finish', watchPlayer);

  // 觸控裝置點影片連結後，沿用舊版 tryFs 的短暫重試方式進入全螢幕。
  let wantFs = 0;
  function tryFs() {
    if (!wantFs || document.fullscreenElement || Date.now() - wantFs > 4500) { wantFs = 0; return; }
    const btn = document.querySelector('#movie_player .ytp-fullscreen-button'), v = video();
    if (location.pathname === '/watch' && btn && v && v.readyState >= 1) {
      wantFs = 0; btn.click(); return;
    }
    setTimeout(tryFs, 150);
  }
  if (touch) document.addEventListener('click', e => {
    if (document.fullscreenElement || !e.isTrusted) return;
    const a = e.target.closest && e.target.closest('a[href*="/watch?v="]');
    if (!a || a.closest('#movie_player')) return;
    wantFs = Date.now(); setTimeout(tryFs, 150);
  }, true);

  // 全螢幕播放器單一 click 監聽：雙擊左右快轉，單擊中央播放／暫停。
  let tapTimer = 0, tapX = 0;
  document.addEventListener('click', e => {
    const p = player(), v = video();
    if (!document.fullscreenElement || !p || !v || !p.contains(e.target) || e.target.closest('button, .ytp-chrome-bottom')) return;
    e.stopPropagation(); e.preventDefault();   // 不讓 YouTube 自己再切一次播放／暫停
    const rect = p.getBoundingClientRect(), x = e.clientX - rect.left;
    if (e.detail > 1) {
      clearTimeout(tapTimer); tapTimer = 0;
      if (tapX < rect.width / 3) v.currentTime -= 10;
      else if (tapX > rect.width * 2 / 3) v.currentTime += 10;
      return;
    }
    tapX = x;
    tapTimer = setTimeout(() => {
      if (x >= rect.width / 3 && x <= rect.width * 2 / 3) v.paused ? v.play() : v.pause();
      tapTimer = 0;
    }, 280);
  }, true);

  // 全螢幕時擋掉 YouTube 的雙擊（原本會退出全螢幕）
  document.addEventListener('dblclick', e => {
    const p = player();
    if (document.fullscreenElement && p && p.contains(e.target)) { e.stopPropagation(); e.preventDefault(); }
  }, true);

  // 使用者在 YouTube 選單改倍速時記下來（廣告中的 16 倍不記）
  document.addEventListener('ratechange', e => {
    if (e.target === video() && !adState && !(player() && player().classList.contains('ad-showing'))) localStorage.setItem(RATE_KEY, String(e.target.playbackRate));
  }, true);

  // 全螢幕往下滑：跳出全螢幕並回 YouTube 首頁
  let sy = null, sx = 0;
  document.addEventListener('touchstart', e => { sy = document.fullscreenElement ? e.touches[0].clientY : null; sx = e.touches[0].clientX; }, { passive: true });
  document.addEventListener('touchend', e => {
    if (sy === null) return;
    const t = e.changedTouches[0], dy = t.clientY - sy; sy = null;
    if (dy > 150 && Math.abs(t.clientX - sx) < dy / 2) {
      document.exitFullscreen().finally(() => { location.href = '/'; });
    }
  }, { passive: true });

  // 切到背景時暫停，避免平板繼續消耗效能。
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && video()) video().pause();
  });
})();
