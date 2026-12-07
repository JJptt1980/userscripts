// ==UserScript==
// @name         YouTube 全螢幕精簡版
// @namespace    jjptt.youtube-fullscreen
// @author       JJptt1980
// @version      1.7.4
// @description  不用全螢幕也能快轉（影片左右三分之一點兩下 ±10 秒、← → ±10 秒、[ ] 調倍速）；全螢幕時：右邊窄推薦欄、上方常駐控制列（播放/±10秒/上一部/下一部/倍速滑桿/進度條/字幕/隨機），平板點影片直接全螢幕、播放清單右側顯示清單且預設隨機；S 鍵切 3 倍速，藏掉商品與推薦卡；插播廣告自動靜音 16 倍速快轉、能略過就按略過
// @match        https://www.youtube.com/*
// @match        https://m.youtube.com/*
// @grant        GM_addStyle
// @run-at       document-idle
// @updateURL    https://raw.githubusercontent.com/JJptt1980/userscripts/main/youtube-fullscreen.user.js
// @downloadURL  https://raw.githubusercontent.com/JJptt1980/userscripts/main/youtube-fullscreen.user.js
// ==/UserScript==

(function () {
  'use strict';
  // 1.7.4：裝了「YouTube 精簡版」的裝置（小新平板）自動停用這支，避免兩支打架
  if (localStorage.getItem('ytlite-installed') === '1') return;

  // 1.7.0：桌面捷徑開的是手機版 m.youtube.com（每頁影片少、版面不同、篡改猴腳本也沒套到），
  //   直接換成跟 Firefox 點進去一樣的電腦版
  if (location.hostname === 'm.youtube.com') {
    const q = new URLSearchParams(location.search); q.set('app', 'desktop');
    location.replace('https://www.youtube.com' + location.pathname + '?' + q + location.hash);
    return;
  }

  // 觸控裝置（平板）：按鈕加大、縮圖下顯示標題等；電腦（滑鼠）完全不受影響
  const TOUCH = matchMedia('(pointer: coarse)').matches;
  const BAR_H = TOUCH ? 56 : 44;
  const SIDE_W = TOUCH ? 180 : 150;
  const CHAT_W = 340;   // 直播有聊天室時，右邊改放聊天室的寬度
  const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2, 2.25, 2.5, 2.75, 3];
  const RATE_KEY = 'ytfs-rate';

  GM_addStyle(`
    /* 播放器本身不動（全螢幕時它本來就撐滿畫面），只把 video 和字幕框
       放到「控制列下面、推薦欄左邊」。--ytfs-top / --ytfs-left 由 place() 依播放器位置算出 */
    html.ytfs-on #movie_player .html5-video-container {
      position: absolute !important; inset: 0 !important;
      width: 100% !important; height: 100% !important;
    }
    html.ytfs-on #movie_player video.html5-main-video,
    html.ytfs-on #movie_player .ytp-cued-thumbnail-overlay,
    html.ytfs-on #movie_player .ytp-caption-window-container {
      position: absolute !important;
      top: var(--ytfs-top, ${BAR_H}px) !important;
      left: var(--ytfs-left, 0px) !important;
      width: calc(100vw - var(--ytfs-side, ${SIDE_W}px)) !important;
      height: calc(100vh - ${BAR_H}px) !important;
    }
    html.ytfs-on #movie_player video.html5-main-video { object-fit: contain !important; }
    /* 注意：用 [class*=...] 時一定要限定在 #movie_player「裡面」，
       全螢幕時播放器自己會帶 ytp-fullscreen-metadata-top，不限定就會把整個播放器藏掉（黑畫面） */
    html.ytfs-on .ytp-chrome-bottom,
    html.ytfs-on .ytp-chrome-top,
    html.ytfs-on .ytp-gradient-bottom,
    html.ytfs-on .ytp-gradient-top,
    html.ytfs-on .ytp-paid-content-overlay,
    html.ytfs-on .ytp-suggested-action,
    html.ytfs-on .ytp-featured-product,
    html.ytfs-on .ytp-ce-element,
    html.ytfs-on .ytp-cards-teaser,
    html.ytfs-on .ytp-cards-button,
    html.ytfs-on .iv-branding,
    html.ytfs-on .ytp-ad-overlay-container,
    /* 廣告播放時左下角的「贊助・廣告主名片・前往廣告主網站」和舊式橫幅（略過鈕在右下，不動它） */
    html.ytfs-on #movie_player .ytp-ad-player-overlay-layout__ad-info-container,
    html.ytfs-on #movie_player .ytp-ad-player-overlay-layout__player-card-container,
    html.ytfs-on #movie_player .ytp-ad-player-overlay-layout__ad-disclosure-banner-container,
    html.ytfs-on #movie_player .ytp-ad-avatar-lockup-card,
    html.ytfs-on #movie_player .ytp-ad-visit-advertiser-button,
    html.ytfs-on #movie_player .ytp-visit-advertiser-link,
    html.ytfs-on #movie_player .ytp-ad-player-overlay-instream-info,
    html.ytfs-on #movie_player .ytp-ad-image-overlay,
    html.ytfs-on #movie_player .ytp-ad-text-overlay,
    html.ytfs-on .ytp-fullscreen-grid,
    html.ytfs-on .ytp-fullerscreen-edu-button,
    html.ytfs-on .ytp-title,
    html.ytfs-on #movie_player [class*="ytp-fullscreen-metadata"],
    html.ytfs-on #movie_player [class*="ytp-fullscreen-quick-actions"],
    html.ytfs-on #movie_player [class*="ytp-fullscreen-grid"],
    html.ytfs-on #movie_player [class*="shopping"],
    html.ytfs-on #movie_player [class*="product-overlay"] { display: none !important; }

    #ytfs-bar {
      position: fixed; top: 0; left: 0; z-index: 2147483000;
      width: calc(100vw - var(--ytfs-side, ${SIDE_W}px)); height: ${BAR_H}px;
      display: flex; align-items: center; gap: 8px; padding: 0 12px;
      box-sizing: border-box; background: #111; color: #eee;
      font: 14px/1 "JJ Sans", system-ui, sans-serif;
      contain: layout paint style;   /* 1.6.2：控制列更新時不牽動影片排版 */
    }
    #ytfs-bar button, #ytfs-bar select {
      background: #2a2a2a; color: #eee; border: 1px solid #444;
      border-radius: 6px; height: 30px; padding: 0 10px; cursor: pointer;
      font: inherit;
    }
    #ytfs-bar button:hover, #ytfs-bar select:hover { background: #3a3a3a; }
    #ytfs-bar button.on { background: #c00; border-color: #c00; }
    #ytfs-bar input[type=range] { flex: 1; min-width: 100px; accent-color: #f00; cursor: pointer; }
    #ytfs-time { min-width: 110px; text-align: center; font-variant-numeric: tabular-nums; }

    /* 直播聊天室模式：用 YouTube 全螢幕自己的聊天室面板，縮成 CHAT_W 寬，藏掉縮圖欄 */
    html.ytfs-chat #ytfs-side { display: none !important; }
    html.ytfs-chat ytd-watch-flexy[fullscreen] #panels-full-bleed-container {
      width: ${CHAT_W}px !important; min-width: ${CHAT_W}px !important;
      max-width: ${CHAT_W}px !important; flex: 0 0 ${CHAT_W}px !important;
    }
    html.ytfs-chat ytd-watch-flexy[fullscreen] #panels-full-bleed-container ytd-live-chat-frame {
      width: 100% !important; min-width: 0 !important; max-width: none !important;
    }

    #ytfs-side {
      position: fixed; top: 0; right: 0; z-index: 2147483000;
      width: ${SIDE_W}px; height: 100vh; overflow-y: auto;
      background: #111; box-sizing: border-box; padding: 6px;
      scrollbar-width: thin;
      contain: strict;   /* 1.6.2：推薦欄重畫時不牽動影片排版 */
    }
    #ytfs-side img {
      display: block; width: 100%; aspect-ratio: 16 / 9; object-fit: cover;
      border-radius: 6px; margin-bottom: 6px; cursor: pointer; background: #222;
    }
    #ytfs-side img:hover { outline: 2px solid #f00; }
    #ytfs-side img.cur { outline: 3px solid #f00; }
    /* 1.7.3：暫停時影片中間顯示大大的暫停符號 */
    #ytfs-paused {
      position: fixed; z-index: 2147482998; pointer-events: none;
      left: calc((100vw - var(--ytfs-side, ${SIDE_W}px)) / 2); top: calc(${BAR_H}px + (100vh - ${BAR_H}px) / 2);
      transform: translate(-50%, -50%); width: 120px; height: 120px; border-radius: 50%;
      background: rgba(0,0,0,.55); color: #fff; display: none; align-items: center; justify-content: center;
      font: 56px/1 system-ui, sans-serif;
    }
    html.ytfs-on #ytfs-paused.show { display: flex; }
  `);

  if (TOUCH) GM_addStyle(`
    /* 點兩下時不要跳出 Android 的「複製／搜尋」選取文字選單 */
    #ytfs-bar, #ytfs-side, #ytfs-tap, #ytfs-toast { -webkit-user-select: none; user-select: none; -webkit-touch-callout: none; }
    /* 5. 控制列加高、內容靠下，避開 Android 全螢幕時正上方的「•••」把手 */
    #ytfs-bar { align-items: flex-end; padding: 0 10px 6px; gap: 6px; }
    /* 1. 按鈕至少 44px 高、48px 寬 */
    #ytfs-bar button { height: 44px; min-width: 46px; padding: 0 8px; font-size: 16px; border-radius: 10px; white-space: nowrap; }
    #ytfs-bar > * { flex-shrink: 0; }
    #ytfs-bar input[type=range] { flex: 1 1 auto; flex-shrink: 1; min-width: 160px; }
    /* 6. 按下有回饋：變亮、微縮 */
    #ytfs-bar button { transition: transform .15s ease, background-color .15s ease; touch-action: manipulation; }
    #ytfs-bar button:hover { background: #2a2a2a; }
    #ytfs-bar button:active { background: #555; transform: scale(.95); }
    /* 11. 字幕開啟改白底黑字，不跟進度條的紅色撞色 */
    #ytfs-bar button.on { background: #f2f2f2; border-color: #f2f2f2; color: #111; }
    /* 8. 離開鍵跟縮圖欄拉開距離 */
    #ytfs-exit { margin-left: 10px; }
    /* 2. 進度條：整條 44px 高都能按，圓點 28px */
    #ytfs-bar input[type=range] {
      height: 44px; margin: 0; background: transparent; -webkit-appearance: none; appearance: none;
    }
    #ytfs-bar input[type=range]::-moz-range-track { height: 6px; background: #555; border-radius: 3px; }
    #ytfs-bar input[type=range]::-moz-range-progress { height: 6px; background: #f00; border-radius: 3px; }
    #ytfs-bar input[type=range]::-moz-range-thumb { width: 28px; height: 28px; border: 0; border-radius: 50%; background: #fff; }
    #ytfs-bar input[type=range]::-webkit-slider-runnable-track { height: 6px; background: #555; border-radius: 3px; }
    #ytfs-bar input[type=range]::-webkit-slider-thumb { -webkit-appearance: none; width: 28px; height: 28px; margin-top: -11px; border-radius: 50%; background: #fff; }
    /* 7. 時間字加大、更亮 */
    #ytfs-time { font-size: 16px; color: #fff; min-width: 0; align-self: center; white-space: nowrap; }
    /* 10. 倍速 −／＋ */
    #ytfs-rate { min-width: 52px; text-align: center; font-size: 16px; color: #fff; align-self: center; font-variant-numeric: tabular-nums; }
    /* 1.7.0：點中間倍速數字跳出滑桿 */
    #ytfs-rate { height: 44px; line-height: 44px; border-radius: 10px; background: #2a2a2a; border: 1px solid #444; padding: 0 10px; cursor: pointer; box-sizing: border-box; }
    #ytfs-rate:active { background: #555; }
    #ytfs-ratepop {
      position: fixed; z-index: 2147483002; top: ${BAR_H + 8}px; width: 420px; box-sizing: border-box;
      padding: 14px 18px 10px; border-radius: 14px; background: rgba(20,20,20,.95); color: #fff;
      font: 16px/1 "JJ Sans", system-ui, sans-serif; display: none;
    }
    #ytfs-ratepop.show { display: block; }
    #ytfs-ratepop .v { text-align: center; font-size: 20px; font-weight: 600; margin-bottom: 6px; font-variant-numeric: tabular-nums; }
    #ytfs-ratepop input { width: 100%; height: 44px; margin: 0; accent-color: #f00; }
    #ytfs-ratepop .ticks { display: flex; justify-content: space-between; font-size: 12px; color: #aaa; }
    #ytfs-side .ytfs-item.cur img { outline: 3px solid #f00; }
    #ytfs-side .ytfs-item.cur .ytfs-t { color: #fff; font-weight: 600; }
    #ytfs-bar input[type=range] { min-width: 120px; }
    /* 3、12. 縮圖下兩行標題、間距 8、圓角 8 */
    #ytfs-side { padding: 8px; }
    #ytfs-side .ytfs-item { margin-bottom: 12px; cursor: pointer; }
    #ytfs-side .ytfs-item img { margin-bottom: 4px; border-radius: 8px; }
    #ytfs-side img:hover { outline: none; }
    #ytfs-side .ytfs-item:active img { outline: 2px solid #f00; }
    #ytfs-side .ytfs-t {
      color: #ddd; font: 12px/1.35 "JJ Sans", system-ui, sans-serif;
      display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden;
    }
    /* 9. 點兩下快轉的提示 */
    #ytfs-toast {
      position: fixed; z-index: 2147483001; top: 50%; transform: translate(-50%, -50%);
      padding: 12px 20px; border-radius: 24px; background: rgba(0,0,0,.6); color: #fff;
      font: 600 20px/1 "JJ Sans", system-ui, sans-serif; pointer-events: none; opacity: 0; transition: opacity .2s ease;
    }
    #ytfs-toast.show { opacity: 1; }
    #ytfs-tap {
      position: fixed; z-index: 2147482999; top: ${BAR_H}px; left: 0; bottom: 0;
      width: calc(100vw - var(--ytfs-side, ${SIDE_W}px));
      background: transparent; touch-action: manipulation; -webkit-tap-highlight-color: transparent;
    }
  `);

  let bar = null, side = null, ui = {}, timer = null, dragging = false, pausedMark = null;

  const video = () => document.querySelector('#movie_player video.html5-main-video');
  const player = () => document.querySelector('#movie_player');
  const inAd = () => { const p = player(); return !!(p && p.classList.contains('ad-showing')); };

  function el(tag, props, text) {
    const n = document.createElement(tag);
    Object.assign(n, props || {});
    if (text != null) n.textContent = text;
    return n;
  }

  function fmt(s) {
    if (!isFinite(s)) return '0:00';
    s = Math.floor(s);
    const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
    const mm = h ? String(m).padStart(2, '0') : String(m);
    return (h ? h + ':' : '') + mm + ':' + String(sec).padStart(2, '0');
  }

  function savedRate() {
    const r = parseFloat(localStorage.getItem(RATE_KEY));
    return SPEEDS.includes(r) ? r : 1;
  }

  function applyRate() {
    const v = video();
    const r = savedRate();
    if (v && v.playbackRate !== r) v.playbackRate = r;
    if (ui.speed) ui.speed.value = String(r);
    if (ui.rate) ui.rate.textContent = r + 'x';
  }

  function stepRate(dir) {
    const i = SPEEDS.indexOf(savedRate());
    const j = Math.max(0, Math.min(SPEEDS.length - 1, i + dir));
    localStorage.setItem(RATE_KEY, String(SPEEDS[j]));
    applyRate();
  }

  // 1.7.0：直接叫 YouTube 播放器做事（字幕、上一部、下一部），不再點被藏起來的原生按鈕（平板上點了沒反應）
  function api() { const p = player(); return p && (p.wrappedJSObject || p); }
  function call(name, ...args) {
    try { const a = api(); if (a && typeof a[name] === 'function') { return { r: a[name](...args) }; } } catch (e) {}
    return null;
  }
  function setRate(r) {
    localStorage.setItem(RATE_KEY, String(r));
    const v = video(); if (v && !inAd()) v.playbackRate = r;
    applyRate();
  }
  function listId() {
    const l = new URLSearchParams(location.search).get('list');
    return l && !/^RD/.test(l) ? l : null;   // RD 開頭是 YouTube 自動合輯，不算播放清單
  }
  function goNext() {
    if (!call('nextVideo')) clickNative('.ytp-next-button');
  }
  function goPrev() {
    if (listId()) { if (!call('previousVideo')) clickNative('.ytp-prev-button'); }
    else history.back();
  }
  function ccIsOn() {
    const r = call('isSubtitlesOn');
    if (r) return !!r.r;
    const b = document.querySelector('#movie_player .ytp-subtitles-button');
    return !!(b && b.getAttribute('aria-pressed') === 'true');
  }
  function toggleCC() {
    const before = ccIsOn();
    if (!call('toggleSubtitles')) clickNative('.ytp-subtitles-button');
    // 有些影片 toggleSubtitles 沒動作，改用另一個方法補一次
    setTimeout(() => { if (ccIsOn() === before) call('toggleSubtitlesOn'); refreshBar(); }, 250);
  }

  function clickNative(sel) {
    const b = document.querySelector('#movie_player ' + sel);
    if (b) b.click();
    return b;
  }

  function buildBar() {
    bar = el('div', { id: 'ytfs-bar' });

    ui.play = el('button', { title: '播放 / 暫停' }, '▶');
    ui.play.onclick = () => { const v = video(); if (v) v.paused ? v.play() : v.pause(); };

    const back = el('button', { title: '倒退 10 秒' }, '−10');
    back.onclick = () => { const v = video(); if (v) v.currentTime = Math.max(0, v.currentTime - 10); };

    const fwd = el('button', { title: '快轉 10 秒' }, '+10');
    fwd.onclick = () => { const v = video(); if (v) v.currentTime = Math.min(v.duration || 0, v.currentTime + 10); };

    const prev = el('button', { title: '上一部' }, '⏮');
    prev.onclick = goPrev;
    const next = el('button', { title: '下一部' }, '⏭');
    next.onclick = goNext;

    ui.seek = el('input', { type: 'range', min: 0, max: 1000, value: 0, step: 1, title: '拖拉跳到想看的地方' });
    ui.seek.addEventListener('input', () => {
      dragging = true;
      const v = video();
      if (v && v.duration) ui.time.textContent = fmt(ui.seek.value / 1000 * v.duration) + ' / ' + fmt(v.duration);
    });
    ui.seek.addEventListener('change', () => {
      const v = video();
      if (v && v.duration) v.currentTime = ui.seek.value / 1000 * v.duration;
      dragging = false;
    });

    ui.time = el('span', { id: 'ytfs-time' }, '0:00 / 0:00');

    let speedParts;
    if (TOUCH) {
      // 1.7.1：平板控制列太擠（進度條只剩一小段、離開鈕被推薦欄蓋住），拿掉 −／＋，改點倍速數字用滑桿
      ui.rate = el('span', { id: 'ytfs-rate', title: '點一下用滑桿選倍速' }, '1x');
      ui.rate.onclick = e => { e.stopPropagation(); toggleRatePop(); };
      speedParts = [ui.rate];
    } else {
      ui.speed = el('select', { title: '播放倍數' });
      SPEEDS.forEach(s => ui.speed.appendChild(el('option', { value: String(s) }, s + 'x')));
      ui.speed.onchange = () => { localStorage.setItem(RATE_KEY, ui.speed.value); applyRate(); };
      speedParts = [ui.speed];
    }

    ui.cc = el('button', { title: '字幕開 / 關' }, '字幕');
    ui.cc.onclick = toggleCC;

    ui.shuf = el('button', { title: '播放清單隨機播放 開／關' }, '🔀');
    ui.shuf.onclick = () => { setShufflePref(!shufflePref()); syncShuffle(); refreshBar(); };

    const exit = el('button', { id: 'ytfs-exit', title: '離開全螢幕（也可以按 Esc）' }, TOUCH ? '✕' : '✕ 離開');
    exit.onclick = () => { if (document.fullscreenElement) document.exitFullscreen(); };

    bar.append(ui.play, back, fwd, prev, next, ui.seek, ui.time, ...speedParts, ui.shuf, ui.cc, exit);
  }

  function refreshBar() {
    const v = video();
    if (!v || !bar) return;
    // 1.6.2：每一項都先比對，沒變就不碰畫面（少一次重排就少一次頓）
    setText(ui.play, v.paused ? '▶' : '⏸');
    if (!dragging) {
      const pos = String(v.duration ? Math.round(v.currentTime / v.duration * 1000) : 0);
      if (ui.seek.value !== pos) ui.seek.value = pos;
      setText(ui.time, fmt(v.currentTime) + ' / ' + fmt(v.duration));
    }
    const ccOn = ccIsOn();
    if (ui.cc.classList.contains('on') !== ccOn) ui.cc.classList.toggle('on', ccOn);
    const inList = !!listId();
    if (ui.shuf.hidden === inList) ui.shuf.hidden = !inList;
    const sh = shufflePref();
    if (ui.shuf.classList.contains('on') !== sh) ui.shuf.classList.toggle('on', sh);
    if (!inAd() && v.playbackRate !== savedRate()) applyRate();
    if (pausedMark) {
      const showP = v.paused && !inAd();
      if (pausedMark.classList.contains('show') !== showP) pausedMark.classList.toggle('show', showP);
    }
    if (tapLayer) {
      const pe = inAd() ? 'none' : 'auto';
      if (tapLayer.style.pointerEvents !== pe) tapLayer.style.pointerEvents = pe;
    }
  }

  let ratePop = null, ratePopT = null;
  function toggleRatePop() {
    if (!ratePop) {
      ratePop = el('div', { id: 'ytfs-ratepop' });
      const val = el('div', { className: 'v' });
      const rng = el('input', { type: 'range', min: 0, max: SPEEDS.length - 1, step: 1 });
      const ticks = el('div', { className: 'ticks' });
      ['0.5x', '1x', '1.5x', '2x', '2.5x', '3x'].forEach(t => ticks.appendChild(el('span', {}, t)));
      ratePop.append(val, rng, ticks);
      const show = () => { val.textContent = SPEEDS[rng.value] + ' 倍速'; };
      rng.addEventListener('input', () => { show(); setRate(SPEEDS[rng.value]); keepPop(); });
      ratePop.addEventListener('click', e => e.stopPropagation());
      ratePop._sync = () => { rng.value = String(Math.max(0, SPEEDS.indexOf(savedRate()))); show(); };
      document.addEventListener('click', () => ratePop.classList.remove('show'));
    }
    const host = document.fullscreenElement || document.body;
    if (ratePop.parentNode !== host) host.appendChild(ratePop);
    if (ratePop.classList.contains('show')) { ratePop.classList.remove('show'); return; }
    ratePop._sync();
    const r = ui.rate.getBoundingClientRect();
    ratePop.style.left = Math.max(8, Math.min(innerWidth - 428, r.left + r.width / 2 - 210)) + 'px';
    ratePop.classList.add('show');
    keepPop();
  }
  function keepPop() {   // 3 秒沒動就自己收起來
    clearTimeout(ratePopT);
    ratePopT = setTimeout(() => ratePop && ratePop.classList.remove('show'), 3000);
  }

  function currentId() {
    return new URLSearchParams(location.search).get('v');
  }

  let sideMoved = false, sideStartY = 0;
  function buildSide() {
    side = el('div', { id: 'ytfs-side' });
    // 4. 手指移動超過 10px 當作捲動，不算點縮圖
    side.addEventListener('touchstart', e => { sideMoved = false; sideStartY = e.touches[0].clientY; }, { passive: true });
    side.addEventListener('touchmove', e => { if (Math.abs(e.touches[0].clientY - sideStartY) > 10) sideMoved = true; }, { passive: true });
  }

  function refreshSide() {
    if (!side) return;
    const cur = currentId();
    const seen = new Set();
    const items = [];
    // 1.7.0：在播放清單裡，右邊放「這個清單的影片」（跟 YouTube 一樣），目前這部用紅框標出來
    const plLinks = listId() ? document.querySelectorAll('ytd-playlist-panel-renderer#playlist ytd-playlist-panel-video-renderer a#wc-endpoint') : [];
    const inList = plLinks.length > 0;
    (inList ? plLinks : document.querySelectorAll('#secondary a[href*="/watch?v="], #related a[href*="/watch?v="]')).forEach(a => {
      const id = new URL(a.href, location.origin).searchParams.get('v');
      if (!id || (!inList && id === cur) || seen.has(id)) return;
      seen.add(id);
      const box = a.closest('ytd-playlist-panel-video-renderer, yt-lockup-view-model, ytd-compact-video-renderer') || a;
      const titleNode = box.querySelector('h3, #video-title, [title]');
      const title = (titleNode && (titleNode.getAttribute('title') || titleNode.textContent) || a.getAttribute('aria-label') || '').trim();
      items.push({ id, title, a });
    });
    const key = items.map(i => i.id).join(',') + '|' + cur;
    if (side.dataset.key === key) return;
    side.dataset.key = key;
    side.replaceChildren();
    items.forEach(it => {
      const img = el('img', {
        src: 'https://i.ytimg.com/vi/' + it.id + '/mqdefault.jpg',
        title: it.title, loading: 'lazy'
      });
      const go = () => {
        if (sideMoved) return;
        if (document.contains(it.a)) it.a.click();
        else location.href = '/watch?v=' + it.id + (listId() ? '&list=' + listId() : '');
      };
      const isCur = inList && it.id === cur;
      if (TOUCH) {
        img.title = '';
        const item = el('div', { className: 'ytfs-item' + (isCur ? ' cur' : '') });
        item.append(img, el('div', { className: 'ytfs-t' }, it.title));
        item.onclick = go;
        side.appendChild(item);
      } else {
        if (isCur) img.classList.add('cur');
        img.onclick = go;
        side.appendChild(img);
      }
    });
    const c = side.querySelector('.cur');
    if (c) side.scrollTop = Math.max(0, c.offsetTop - 80);
  }

  // ---- 1.7.0：播放清單預設隨機播放（可用控制列的 🔀 關掉），不要每次都從第一部開始 ----
  const SHUF_KEY = 'ytfs-shuffle';
  function shufflePref() { return localStorage.getItem(SHUF_KEY) !== '0'; }   // 沒設過＝隨機
  function setShufflePref(on) { localStorage.setItem(SHUF_KEY, on ? '1' : '0'); }
  function nativeShuffleBtn() {
    const panel = document.querySelector('ytd-playlist-panel-renderer#playlist');
    if (!panel) return null;
    return [...panel.querySelectorAll('button[aria-pressed]')].find(b => /shuffle|隨機|随机/i.test(b.getAttribute('aria-label') || ''));
  }
  // 讓 YouTube 自己的「隨機排序播放清單」跟我們的設定一致；回傳 true＝已經對上
  function syncShuffle() {
    const b = nativeShuffleBtn();
    if (!b) return false;
    const on = b.getAttribute('aria-pressed') === 'true';
    if (on !== shufflePref()) b.click();
    return true;
  }
  let shufTimers = [];
  function handlePlaylist() {
    shufTimers.forEach(clearTimeout); shufTimers = [];
    const l = listId();
    if (!l || location.pathname !== '/watch') return;
    let tries = 0;
    const step = () => {
      if (listId() !== l) return;
      if (!syncShuffle()) { if (++tries < 20) shufTimers.push(setTimeout(step, 500)); return; }
      // 剛打開這個清單（從第 1 部開始）而且要隨機：隨便跳到清單裡的一部
      const idx = parseInt(new URLSearchParams(location.search).get('index') || '1', 10);
      const done = sessionStorage.getItem('ytfs-shuf-start') === l;
      if (!shufflePref() || done || idx > 1) { sessionStorage.setItem('ytfs-shuf-start', l); return; }
      sessionStorage.setItem('ytfs-shuf-start', l);
      const links = [...document.querySelectorAll('ytd-playlist-panel-renderer#playlist ytd-playlist-panel-video-renderer a#wc-endpoint')]
        .filter(a => new URL(a.href, location.origin).searchParams.get('v') !== currentId());
      if (links.length) links[Math.floor(Math.random() * links.length)].click();
    };
    shufTimers.push(setTimeout(step, 300));
  }

  // ---- 1.7.0：平板點影片就直接全螢幕 ----
  //   瀏覽器規定全螢幕要在「使用者剛點過」的幾秒內才能開，所以點縮圖時記下時間，影片一出來就按全螢幕
  let wantFs = 0;
  function tryFs() {
    if (!wantFs || document.fullscreenElement || Date.now() - wantFs > 4500) { wantFs = 0; return; }
    const btn = document.querySelector('#movie_player .ytp-fullscreen-button');
    const v = video();
    if (location.pathname === '/watch' && btn && v && v.readyState >= 1) {
      wantFs = 0;
      if (!call('toggleFullscreen')) btn.click();
      return;
    }
    setTimeout(tryFs, 150);
  }
  if (TOUCH) document.addEventListener('click', e => {
    if (document.fullscreenElement || !e.isTrusted) return;
    const a = e.target.closest && e.target.closest('a[href*="/watch?v="]');
    if (!a || a.closest('#movie_player')) return;
    wantFs = Date.now();
    setTimeout(tryFs, 150);
  }, true);

  function nudgeLayout() {
    window.dispatchEvent(new Event('resize'));
  }

  function hasChat() {
    // YouTube 聊天室展開時會在 ytd-watch-flexy 加 live-chat-present-and-expanded
    if (document.querySelector('ytd-watch-flexy[fullscreen][live-chat-present-and-expanded]')) return true;
    const c = document.querySelector('ytd-watch-flexy[fullscreen] #panels-full-bleed-container ytd-live-chat-frame');
    return !!(c && !c.hasAttribute('collapsed') && !c.hidden && c.getClientRects().length > 0);
  }

  function place() {
    const root = document.documentElement;
    const chat = hasChat();
    if (root.classList.contains('ytfs-chat') !== chat) {
      root.classList.toggle('ytfs-chat', chat);
      root.style.setProperty('--ytfs-side', (chat ? CHAT_W : SIDE_W) + 'px');
      nudgeLayout();
    }
    const p = player();
    if (!p) return;
    const r = p.getBoundingClientRect();
    // 1.6.2：值沒變就不要寫。以前每 0.5 秒無條件寫一次，Firefox 會把 video 重新排版，
    // 平板上看起來就是每秒頓兩下
    setVar(p, '--ytfs-top', (BAR_H - r.top) + 'px');
    setVar(p, '--ytfs-left', (-r.left) + 'px');
  }

  function setVar(node, name, val) {
    if (node.style.getPropertyValue(name) !== val) node.style.setProperty(name, val);
  }
  function setText(node, text) {
    if (node.textContent !== text) node.textContent = text;
  }

  // 1.6.3：全螢幕播放時不再每 0.5 秒量播放器位置（會逼整個 YouTube 頁面重新排版，平板上就是一直頓）。
  //   位置只在進全螢幕、轉向／視窗大小改變、聊天室開關時重算；
  //   控制列每 1 秒更新一次，只改有變的字；推薦欄每部影片只抓幾次，抓到就停。
  let sideTimers = [], chatObs = null, onResize = null, onVid = null, vidNode = null;

  function scheduleSide() {
    sideTimers.forEach(clearTimeout);
    sideTimers = [0, 800, 2000, 4000, 8000].map(ms => setTimeout(() => {
      if (document.documentElement.classList.contains('ytfs-chat')) return;
      if (side && side.childElementCount >= 8 && !listId()) return;   // 這部影片的推薦已經抓到了，不用再掃
      refreshSide();
    }, ms));
  }

  function watchVideo() {
    const v = video();
    if (v === vidNode) return;
    if (vidNode && onVid) ['play', 'pause', 'ratechange', 'durationchange', 'seeked'].forEach(t => vidNode.removeEventListener(t, onVid));
    vidNode = v;
    onVid = () => refreshBar();
    if (v) ['play', 'pause', 'ratechange', 'durationchange', 'seeked'].forEach(t => v.addEventListener(t, onVid));
  }

  function enter() {
    const host = document.fullscreenElement;
    if (!host || location.pathname !== '/watch') return;
    if (!bar) buildBar();
    if (!side) buildSide();
    host.appendChild(bar);
    host.appendChild(side);
    if (TOUCH) { if (!tapLayer) buildTapLayer(); host.appendChild(tapLayer); }
    if (!pausedMark) pausedMark = el('div', { id: 'ytfs-paused' }, '⏸');
    host.appendChild(pausedMark);
    document.documentElement.classList.add('ytfs-on');
    applyRate();
    place();
    refreshBar();
    scheduleSide();
    watchVideo();
    clearInterval(timer);
    timer = setInterval(() => { watchVideo(); refreshBar(); }, 1000);
    if (!onResize) { onResize = () => place(); window.addEventListener('resize', onResize); }
    // 聊天室開關：盯 YouTube 自己的屬性變化，有變才重算，不用一直問
    if (chatObs) chatObs.disconnect();
    const flexy = document.querySelector('ytd-watch-flexy');
    if (flexy) {
      chatObs = new MutationObserver(() => place());
      chatObs.observe(flexy, { attributes: true, attributeFilter: ['live-chat-present-and-expanded', 'fullscreen'] });
      const chatFrame = flexy.querySelector('ytd-live-chat-frame');
      if (chatFrame) chatObs.observe(chatFrame, { attributes: true, attributeFilter: ['collapsed', 'hidden'] });
    }
    setTimeout(() => { nudgeLayout(); place(); }, 50);
    setTimeout(() => { nudgeLayout(); place(); }, 400);
  }

  function leave() {
    document.documentElement.classList.remove('ytfs-on', 'ytfs-chat');
    document.documentElement.style.removeProperty('--ytfs-side');
    const p = player();
    if (p) { p.style.removeProperty('--ytfs-top'); p.style.removeProperty('--ytfs-left'); }
    clearInterval(timer);
    timer = null;
    sideTimers.forEach(clearTimeout); sideTimers = [];
    if (chatObs) { chatObs.disconnect(); chatObs = null; }
    if (onResize) { window.removeEventListener('resize', onResize); onResize = null; }
    if (bar) bar.remove();
    if (side) side.remove();
    if (tapLayer) tapLayer.remove();
    if (pausedMark) pausedMark.remove();
    setTimeout(nudgeLayout, 50);
  }

  let toast = null, toastTimer = null, tapTimer = null, lastTap = 0;
  function showToast(text, x) {
    if (!toast) toast = el('div', { id: 'ytfs-toast' });
    const host = document.fullscreenElement;
    if (host && toast.parentNode !== host) host.appendChild(toast);
    toast.textContent = text;
    toast.style.left = x + 'px';
    toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove('show'), 600);
  }
  // 9. 觸控層：蓋在影片上，點一下播放/暫停，左右半邊點兩下 ±10 秒（YouTube 收不到這些點擊）
  let tapLayer = null;
  function buildTapLayer() {
    tapLayer = el('div', { id: 'ytfs-tap' });
    tapLayer.addEventListener('click', e => {
      e.preventDefault(); e.stopPropagation();
      const v = video();
      if (!v) return;
      const now = Date.now();
      const w = tapLayer.getBoundingClientRect().width;
      if (now - lastTap < 300) {
        clearTimeout(tapTimer); tapTimer = null; lastTap = 0;
        const left = e.clientX < w / 2;
        v.currentTime = left ? Math.max(0, v.currentTime - 10) : Math.min(v.duration || 0, v.currentTime + 10);
        showToast(left ? '−10 秒' : '+10 秒', left ? w / 4 : w * 3 / 4);
        refreshBar();
      } else {
        lastTap = now;
        tapTimer = setTimeout(() => { tapTimer = null; v.paused ? v.play() : v.pause(); refreshBar(); }, 300);
      }
    });
  }

  document.addEventListener('fullscreenchange', () => {
    if (document.fullscreenElement) enter(); else leave();
  });

  document.addEventListener('yt-navigate-finish', () => {
    if (side) { side.dataset.key = ''; side.replaceChildren(); }   // 換影片：清掉上一部的推薦，重新抓
    handlePlaylist();
    if (document.fullscreenElement) setTimeout(enter, 300);   // enter() 會重新排推薦欄要抓的時間
  });

  // 廣告快轉（全螢幕與一般畫面都會跑）：插播廣告時靜音、16 倍速快轉，出現「略過」就直接按；
  // 廣告結束後恢復原本的音量與倍速
  let adState = null;
  setInterval(() => {
    const v = video();
    if (!v) return;
    if (inAd()) {
      if (!adState) adState = { muted: v.muted };
      v.muted = true;
      if (v.playbackRate !== 16) v.playbackRate = 16;
      const skip = document.querySelector('#movie_player .ytp-skip-ad-button, #movie_player .ytp-ad-skip-button, #movie_player .ytp-ad-skip-button-modern');
      if (skip) skip.click();
    } else if (adState) {
      v.muted = adState.muted;
      adState = null;
      if (document.documentElement.classList.contains('ytfs-on')) applyRate();
      else if (v.playbackRate === 16) v.playbackRate = 1;
    }
  }, 300);

  document.addEventListener('loadeddata', e => {
    if (e.target === video() && !inAd() && document.documentElement.classList.contains('ytfs-on')) applyRate();
  }, true);

  // 10.（1.6.0）不用全螢幕也能快轉：
  //   影片左／右三分之一點兩下 ±10 秒（中間照舊：電腦點兩下是 YouTube 自己的全螢幕）
  //   電腦 ← → 改成 ±10 秒（YouTube 原本 5 秒）；[ 和 ] 減速／加速 0.25（0.5～3 倍）
  //   全螢幕時雙擊交給上面第 9 段的觸控層，不重複處理
  let hint = null, hintT = 0;
  function hintAt(text, x, y) {
    if (!hint) { hint = el('div', { id: 'ytfs-hint' }); hint.style.cssText = 'position:fixed;z-index:2147483001;transform:translate(-50%,-50%);padding:12px 20px;border-radius:24px;background:rgba(0,0,0,.6);color:#fff;font:600 20px/1 "JJ Sans",system-ui,sans-serif;pointer-events:none;transition:opacity .2s ease;opacity:0'; }
    const host = document.fullscreenElement || document.body;
    if (hint.parentNode !== host) host.appendChild(hint);
    hint.textContent = text; hint.style.left = x + 'px'; hint.style.top = y + 'px'; hint.style.opacity = '1';
    clearTimeout(hintT); hintT = setTimeout(() => { hint.style.opacity = '0'; }, 700);
  }
  const seekBy = (v, d) => { v.currentTime = Math.max(0, Math.min(v.duration || 0, v.currentTime + d)); };
  const typing = t => t && t.closest && t.closest('input,textarea,[contenteditable=""],[contenteditable="true"]');
  document.addEventListener('keydown', e => {
    if (e.ctrlKey || e.metaKey || e.altKey || typing(e.target)) return;
    const v = video(); if (!v || inAd()) return;
    const r = v.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      if (e.shiftKey) return;
      e.preventDefault(); e.stopImmediatePropagation();
      const left = e.key === 'ArrowLeft'; seekBy(v, left ? -10 : 10);
      hintAt(left ? '−10 秒' : '+10 秒', left ? r.left + r.width / 4 : r.left + r.width * 3 / 4, cy);
      if (document.fullscreenElement) refreshBar();
    } else if ((e.key === 's' || e.key === 'S') && !e.shiftKey) {
      // 1.7.0：S 鍵切換 3 倍速 ↔ 原本的速度
      e.preventDefault(); e.stopImmediatePropagation();
      if (v.playbackRate !== 3) { localStorage.setItem('ytfs-prev-rate', String(v.playbackRate)); setRate(3); v.playbackRate = 3; }
      else { const pr = parseFloat(localStorage.getItem('ytfs-prev-rate')) || 1; setRate(SPEEDS.includes(pr) ? pr : 1); v.playbackRate = SPEEDS.includes(pr) ? pr : 1; }
      hintAt(v.playbackRate + ' 倍速', cx, cy);
    } else if (e.key === '[' || e.key === ']') {
      e.preventDefault(); e.stopImmediatePropagation();
      stepRate(e.key === ']' ? 1 : -1);
      v.playbackRate = savedRate();
      hintAt(savedRate() + ' 倍速', cx, cy);
    }
  }, true);
  let lastClick = { t: 0, x: 0, y: 0 };
  document.addEventListener('click', e => {
    if (document.fullscreenElement) return;
    const v = video(); if (!v || inAd()) return;
    const r = v.getBoundingClientRect();
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) return;
    if (e.target.closest && e.target.closest('.ytp-chrome-bottom,.ytp-chrome-top,button,a')) return;   // 控制列上的按鈕照舊
    const now = Date.now(), near = Math.abs(e.clientX - lastClick.x) < 60 && Math.abs(e.clientY - lastClick.y) < 60;
    const third = (e.clientX - r.left) / r.width;
    if (now - lastClick.t < 350 && near && (third < 1 / 3 || third > 2 / 3)) {
      e.preventDefault(); e.stopImmediatePropagation();
      const left = third < 1 / 3; seekBy(v, left ? -10 : 10);
      // 第一下已經讓 YouTube 暫停／播放切換了一次，切回來
      // YouTube 單擊後約 0.2 秒才暫停（等著看是不是點兩下），所以分幾次檢查、切回原本的狀態
      const was = lastClick.wasPaused;
      [0, 300, 600].forEach(ms => setTimeout(() => { if (was !== undefined && v.paused !== was) (was ? v.pause() : v.play()); }, ms));
      hintAt(left ? '−10 秒' : '+10 秒', left ? r.left + r.width / 4 : r.left + r.width * 3 / 4, r.top + r.height / 2);
      lastClick = { t: 0, x: 0, y: 0 };
      return;
    }
    lastClick = { t: now, x: e.clientX, y: e.clientY, wasPaused: v.paused };
  }, true);
  // 電腦點兩下：左右三分之一是快轉，不要再觸發 YouTube 的全螢幕
  document.addEventListener('dblclick', e => {
    if (document.fullscreenElement) return;
    const v = video(); if (!v) return;
    const r = v.getBoundingClientRect(), third = (e.clientX - r.left) / r.width;
    if (e.clientY < r.top || e.clientY > r.bottom || (third >= 1 / 3 && third <= 2 / 3) || third < 0 || third > 1) return;
    e.preventDefault(); e.stopImmediatePropagation();
  }, true);

  handlePlaylist();   // 直接打開播放清單網址時（不是站內換頁）也要處理隨機

  // ---- 1.7.2：首頁右下角「播放清單」捷徑（只在首頁出現）----
  GM_addStyle(`
    #ytfs-pl-btn {
      position: fixed; right: 20px; bottom: 20px; z-index: 2147480000;
      display: none; align-items: center; gap: 6px;
      height: ${TOUCH ? 52 : 40}px; padding: 0 ${TOUCH ? 20 : 14}px; border-radius: 999px;
      background: #f2f2f2; color: #0f0f0f; text-decoration: none; border: 0;
      font: 600 ${TOUCH ? 17 : 14}px/1 "JJ Sans", system-ui, sans-serif;
      box-shadow: 0 4px 14px rgba(0,0,0,.35); -webkit-tap-highlight-color: transparent;
    }
    #ytfs-pl-btn:active { transform: scale(.96); }
    html[dark] #ytfs-pl-btn { background: #272727; color: #f1f1f1; }
    html.ytfs-home #ytfs-pl-btn { display: inline-flex; }
    html.ytfs-on #ytfs-pl-btn { display: none !important; }
  `);
  const plBtn = el('a', { id: 'ytfs-pl-btn', href: '/feed/playlists', title: '我的播放清單' }, '☰ 播放清單');
  document.body.appendChild(plBtn);
  const markHome = () => document.documentElement.classList.toggle('ytfs-home', location.pathname === '/');
  markHome();
  document.addEventListener('yt-navigate-finish', markHome);

  // ---- 1.7.2：平板關螢幕、切到別的 App、把 YouTube 滑掉時，影片自動暫停（不在背景繼續播）----
  //   電腦不套用（電腦切分頁時通常還想聽）
  if (TOUCH) document.addEventListener('visibilitychange', () => {
    if (!document.hidden) return;
    const v = video();
    if (v && !v.paused) v.pause();
  });
})();
