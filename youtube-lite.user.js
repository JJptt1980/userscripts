// ==UserScript==
// @name         YouTube 精簡版
// @namespace    jjptt.youtube-lite
// @author       JJptt1980
// @version      1.5.1
// @description  給效能很差的舊平板看 YouTube：首頁一排 5 部、點影片直接（假）全螢幕、左右點兩下 ±10 秒、中間點一下暫停、廣告靜音快轉、記住倍速、切走自動暫停；控制列和推薦欄只在需要時才抓，盡量不拖慢平板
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
  const FAKE = !/Firefox/.test(navigator.userAgent);
  const isFull = () => !!document.fullscreenElement || document.documentElement.classList.contains('ytlite-fake');
  function setFake(on) { const h = document.documentElement; if (h.classList.contains('ytlite-fake') === on) return;
    h.classList.toggle('ytlite-fake', on); h.classList.toggle('ytlite-full', on);
    const v = video(); if (on && v && v.paused) pausedMark.classList.add('show'); if (!on) pausedMark.classList.remove('show');
    if (on) enterFullscreenUI(); else leaveFullscreenUI();
    setTimeout(() => dispatchEvent(new Event('resize')), 50); }
  const RATE_KEY = 'ytfs-rate';
  const touch = matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0;
  const player = () => document.querySelector('#movie_player');
  const video = () => document.querySelector('#movie_player video.html5-main-video');

  // 只加入暫停符號與播放清單按鈕兩個輕量介面。
  const style = document.createElement('style');
  style.textContent = `#ytlite-paused{display:none;position:fixed;z-index:2147483000;left:50%;top:50%;transform:translate(-50%,-50%);width:96px;height:96px;border-radius:50%;background:#0009;color:white;align-items:center;justify-content:center;font:48px system-ui;pointer-events:none}html.ytlite-full #ytlite-paused.show{display:flex}#ytlite-list{display:flex;flex-direction:column;align-items:center;padding:16px 0 14px;color:var(--yt-spec-text-primary,#fff);text-decoration:none;font:10px Roboto,system-ui}#ytlite-list b{font:24px/1 system-ui;margin-bottom:6px;font-weight:400}
    html.ytlite-fake,html.ytlite-fake body{overflow:hidden!important}html.ytlite-fake #masthead-container,html.ytlite-fake #secondary,html.ytlite-fake #below,html.ytlite-fake ytd-watch-metadata,html.ytlite-fake #related,html.ytlite-fake ytd-mini-guide-renderer,html.ytlite-fake tp-yt-app-drawer{display:none!important}html.ytlite-fake ytd-watch-flexy,html.ytlite-fake ytd-watch-flexy *{contain:none!important;transform:none!important}
    html.ytlite-fake #movie_player{position:fixed!important;left:0!important;top:0!important;width:calc(100vw - 180px)!important;height:100vh!important;z-index:2147482000!important;background:#000}
    html.ytlite-fake #movie_player video{left:0!important;top:0!important;width:calc(100vw - 180px)!important;height:100vh!important;object-fit:contain}
    #ytlite-controls{position:fixed;z-index:2147483002;left:0;top:0;width:calc(100vw - 180px);height:56px;display:none;align-items:center;justify-content:center;gap:8px;background:#000b;color:white;font:24px system-ui}#ytlite-controls.show{display:flex}#ytlite-controls button{height:56px;min-width:56px;padding:0 10px;border:0;background:transparent;color:white;font:24px system-ui}#ytlite-time{font:14px system-ui;white-space:nowrap}#ytlite-recommend{position:fixed;z-index:2147483001;right:0;top:0;width:180px;height:100vh;overflow:auto;display:none;background:#111;color:white}#ytlite-recommend.show{display:block}#ytlite-recommend a{display:block;padding:6px;color:white;text-decoration:none;font:13px/1.3 system-ui}#ytlite-recommend img{width:168px;height:95px;object-fit:cover}#ytlite-recommend span{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
    /* 首頁：一排 5 部、藏分類籤列與 Shorts 區，一頁多看幾部 */
    ytd-browse[page-subtype=home] ytd-rich-grid-renderer,ytd-browse[page-subtype=home] ytd-rich-item-renderer{--ytd-rich-grid-items-per-row:5!important;--ytd-rich-grid-posts-per-row:5!important}
    ytd-browse[page-subtype=home] ytd-rich-item-renderer{width:auto!important;max-width:none!important;min-width:0!important;margin:0!important}
    ytd-browse[page-subtype=home] ytd-feed-filter-chip-bar-renderer,html.ytlite-home #frosted-glass,ytd-browse[page-subtype=home] ytd-rich-section-renderer{display:none!important}
    ytd-browse[page-subtype=home] ytd-rich-grid-row,ytd-browse[page-subtype=home] ytd-rich-grid-row #contents{display:contents!important}
    ytd-browse[page-subtype=home] ytd-rich-grid-renderer>#contents{display:grid!important;grid-template-columns:repeat(5,minmax(0,1fr))!important;gap:16px 12px!important;padding:0 12px!important;box-sizing:border-box!important;width:100%!important;max-width:100%!important;margin:0!important}`;
  document.head.appendChild(style);
  const pausedMark = document.createElement('div'); pausedMark.id = 'ytlite-paused'; pausedMark.textContent = '⏸';
  document.body.appendChild(pausedMark);
  // 全螢幕控制列與推薦欄。
  const controls = document.createElement('div'); controls.id = 'ytlite-controls';
  function addControl(label, action) { const b = document.createElement('button'); b.textContent = label; b.addEventListener('click', e => { e.stopPropagation(); action(); }); controls.appendChild(b); return b; }
  addControl('⏮', () => { const p = player(), api = p && (p.wrappedJSObject || p); if (new URLSearchParams(location.search).has('list') && api && api.previousVideo) api.previousVideo(); else history.back(); });
  addControl('−10', () => { const v = video(); if (v) v.currentTime -= 10; });
  const playButton = addControl('▶', () => { const v = video(); if (v) v.paused ? v.play() : v.pause(); });
  addControl('+10', () => { const v = video(); if (v) v.currentTime += 10; });
  addControl('⏭', () => { const p = player(), api = p && (p.wrappedJSObject || p); if (api && api.nextVideo) api.nextVideo(); });
  const rateButton = addControl('1×', () => { const rates = [1, 1.25, 1.5, 2, 3], current = parseFloat(localStorage.getItem(RATE_KEY)) || 1, next = rates[(rates.indexOf(current) + 1) % rates.length]; localStorage.setItem(RATE_KEY, String(next)); applyRate(); updateRateButton(); });
  const timeLabel = document.createElement('span'); timeLabel.id = 'ytlite-time'; controls.appendChild(timeLabel); document.body.appendChild(controls);
  const recommendations = document.createElement('div'); recommendations.id = 'ytlite-recommend'; document.body.appendChild(recommendations);
  let hideControlsTimer = 0, recommendationTimers = [], recommendationsFetched = false;
  function updateRateButton() { rateButton.textContent = (parseFloat(localStorage.getItem(RATE_KEY)) || 1) + '×'; }
  function updateTime() { const v = video(); if (!v) return; const fmt = n => { n = Math.floor(n || 0); return Math.floor(n / 60) + ':' + String(n % 60).padStart(2, '0'); }; timeLabel.textContent = fmt(v.currentTime) + ' / ' + fmt(v.duration); playButton.textContent = v.paused ? '▶' : '⏸'; }
  function hideControls() { clearTimeout(hideControlsTimer); controls.classList.remove('show'); const v = video(); if (v) ['timeupdate', 'play', 'pause'].forEach(name => v.removeEventListener(name, updateTime)); }
  function showControls() { clearTimeout(hideControlsTimer); controls.classList.add('show'); updateRateButton(); updateTime(); const v = video(); if (v) ['timeupdate', 'play', 'pause'].forEach(name => v.addEventListener(name, updateTime)); hideControlsTimer = setTimeout(hideControls, 3000); }
  function clearRecommendations() { recommendationTimers.forEach(clearTimeout); recommendationTimers = []; recommendationsFetched = false; recommendations.classList.remove('show'); recommendations.replaceChildren(); }
  function fetchRecommendations() { if (!isFull() || recommendationsFetched) return; recommendationsFetched = true;
    const seen = new Set([new URLSearchParams(location.search).get('v')]);
    const links = [...document.querySelectorAll('#secondary a[href*="/watch?v="], #related a[href*="/watch?v="]')];
    if (!links.length) { recommendationsFetched = false; return; }
    for (const a of links) { if (recommendations.childElementCount >= 8) break; const id = new URL(a.href, location.href).searchParams.get('v'); if (!id || seen.has(id)) continue;
      const box = a.closest('ytd-compact-video-renderer, yt-lockup-view-model, ytd-playlist-panel-video-renderer') || a; const title = (box.querySelector('#video-title, h3, yt-lockup-metadata-view-model')?.textContent || a.getAttribute('aria-label') || a.title || '').trim(); if (!title) continue; seen.add(id);
      const card = document.createElement('a'); card.href = '/watch?v=' + id; card.addEventListener('click', e => { e.preventDefault(); e.stopPropagation(); location.href = card.href; });
      const picture = document.createElement('img'); picture.src = 'https://i.ytimg.com/vi/' + id + '/mqdefault.jpg'; const caption = document.createElement('span'); caption.textContent = title; card.append(picture, caption); recommendations.appendChild(card); }
    if (recommendations.childElementCount) recommendations.classList.add('show'); else recommendationsFetched = false;
  }
  function enterFullscreenUI() { if (!isFull()) return; clearRecommendations(); fetchRecommendations(); recommendationTimers = [1000, 3000].map(delay => setTimeout(() => { if (!recommendations.classList.contains('show')) fetchRecommendations(); }, delay)); }
  function leaveFullscreenUI() { hideControls(); clearRecommendations(); }
  const playlist = document.createElement('a'); playlist.id = 'ytlite-list'; playlist.href = '/feed/playlists'; const pIcon = document.createElement('b'); pIcon.textContent = '☰'; playlist.append(pIcon, '播放清單');   // YouTube 擋 innerHTML，只能這樣組
  // 放在左邊窄選單「個人中心」下面（選單晚點才畫出來，抓幾次）
  function placeList() { const all = document.querySelectorAll('ytd-mini-guide-entry-renderer'), last = all[all.length - 1];
    if (last && last.nextElementSibling !== playlist) last.after(playlist); }
  [0, 1500, 4000, 8000].forEach(t => setTimeout(placeList, t));

  // 只在首頁顯示播放清單捷徑，支援 YouTube 單頁導覽。
  function updatePage() { if (location.pathname !== '/watch') setFake(false); placeList();
    document.documentElement.classList.toggle('ytlite-home', location.pathname === '/'); }
  updatePage();
  document.addEventListener('yt-navigate-finish', () => { updatePage(); clearRecommendations(); });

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
    if (document.fullscreenElement) enterFullscreenUI(); else if (!document.documentElement.classList.contains('ytlite-fake')) leaveFullscreenUI();
  });

  // 廣告可能在導覽後才建立播放器；只找播放器本身，不觀察 document 子樹。
  document.addEventListener('yt-navigate-finish', watchPlayer);

  // 觸控裝置點影片連結後，沿用舊版 tryFs 的短暫重試方式進入全螢幕。
  let wantFs = 0;
  function tryFs() {
    if (!wantFs || isFull() || Date.now() - wantFs > 4500) { wantFs = 0; return; }
    const btn = document.querySelector('#movie_player .ytp-fullscreen-button'), v = video();
    if (location.pathname === '/watch' && btn && v && v.readyState >= 1) {
      wantFs = 0; if (FAKE) setFake(true); else btn.click(); return;
    }
    setTimeout(tryFs, 150);
  }
  if (touch) document.addEventListener('click', e => {
    if (isFull() || !e.isTrusted) return;
    const a = e.target.closest && e.target.closest('a[href*="/watch?v="]');
    if (!a || a.closest('#movie_player')) return;
    wantFs = Date.now(); setTimeout(tryFs, 150);
  }, true);

  // Via 等 WebView 只在手指點下那一刻准全螢幕：影片頁沒全螢幕時，點影片畫面就直接全螢幕
  if (touch) document.addEventListener('click', e => {
    const p = player();
    if (isFull() || location.pathname !== '/watch' || !p || !p.contains(e.target) || e.target.closest('.ytp-chrome-bottom, button')) return;
    const btn = p.querySelector('.ytp-fullscreen-button'); if (!btn) return;
    e.stopPropagation(); e.preventDefault(); if (FAKE) setFake(true); else btn.click();
  }, true);

  // 全螢幕播放器單一 click 監聽：雙擊左右快轉，單擊中央顯示控制列。
  let tapTimer = 0, tapX = 0;
  document.addEventListener('click', e => {
    const p = player(), v = video();
    if (!isFull() || !p || !v || !p.contains(e.target) || e.target.closest('button, .ytp-chrome-bottom')) return;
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
      if (x >= rect.width / 3 && x <= rect.width * 2 / 3) showControls();
      tapTimer = 0;
    }, 280);
  }, true);

  // 全螢幕時擋掉 YouTube 的雙擊（原本會退出全螢幕）
  document.addEventListener('dblclick', e => {
    const p = player();
    if (isFull() && p && p.contains(e.target)) { e.stopPropagation(); e.preventDefault(); }
  }, true);

  // 使用者在 YouTube 選單改倍速時記下來（廣告中的 16 倍不記）
  document.addEventListener('ratechange', e => {
    if (e.target === video() && !adState && !(player() && player().classList.contains('ad-showing'))) localStorage.setItem(RATE_KEY, String(e.target.playbackRate));
  }, true);

  // 全螢幕往下滑：跳出全螢幕並回 YouTube 首頁
  let sy = null, sx = 0;
  document.addEventListener('touchstart', e => { sy = isFull() ? e.touches[0].clientY : null; sx = e.touches[0].clientX; }, { passive: true });
  document.addEventListener('touchend', e => {
    if (sy === null) return;
    const t = e.changedTouches[0], dy = t.clientY - sy; sy = null;
    if (dy > 150 && Math.abs(t.clientX - sx) < dy / 2) {
      if (FAKE) { setFake(false); location.href = '/'; } else document.exitFullscreen().finally(() => { location.href = '/'; });
    }
  }, { passive: true });

  // 切到背景時暫停，避免平板繼續消耗效能。
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && video()) video().pause();
  });
})();
