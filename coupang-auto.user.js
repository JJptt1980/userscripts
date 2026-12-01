// ==UserScript==
// @name         酷澎三折（自動更新版）
// @namespace    https://github.com/JJptt1980/coupang-30pct
// @version      1.1.1
// @description  每次打開酷澎都從 GitHub 抓最新版的「酷澎只留三折以下」來跑，不用再手動換檔（iPhone Safari 的 Userscripts App 不會自動更新腳本）
// @match        *://www.tw.coupang.com/search*
// @match        *://www.tw.coupang.com/categories/*
// @match        *://tw.coupang.com/search*
// @match        *://tw.coupang.com/categories/*
// @run-at       document-idle
// @grant        GM.xmlHttpRequest
// @grant        GM_xmlhttpRequest
// @grant        GM.openInTab
// @grant        GM_openInTab
// @grant        GM_notification
// @connect      raw.githubusercontent.com
// @updateURL    https://raw.githubusercontent.com/JJptt1980/userscripts/main/coupang-auto.user.js
// @downloadURL  https://raw.githubusercontent.com/JJptt1980/userscripts/main/coupang-auto.user.js
// @connect      ntfy.sh
// @connect      ntfy.envs.net
// @connect      ntfy.adminforge.de
// ==/UserScript==

(() => {
  // 載入器本身不送也不收同步（不碰 ntfy），同步全在主程式（1.37.0 起：待送清單＋主備兩台轉信站）。
  // 1.1.1 只是把主程式會連的兩台轉信站加進 @connect，讓篡改猴不用另外問權限
  if (window.__cp30loader) return;
  window.__cp30loader = 1;
  // 1.1.0：主程式統一放在 userscripts 合集；抓不到再退回舊位置（兩邊都會一起更新）
  const SRCS = ['https://raw.githubusercontent.com/JJptt1980/userscripts/main/coupang-30pct.user.js',
                'https://raw.githubusercontent.com/JJptt1980/coupang-30pct/main/coupang-30pct.user.js'];
  const CACHE = 'cp30code';   // 上次抓到的版本：連不上 GitHub 時先用它
  const gm = typeof GM !== 'undefined' ? GM : undefined;
  const gx = typeof GM_xmlhttpRequest !== 'undefined' ? GM_xmlhttpRequest : undefined;
  const go = typeof GM_openInTab !== 'undefined' ? GM_openInTab : undefined;
  const gn = typeof GM_notification !== 'undefined' ? GM_notification : undefined;
  const run = code => {
    try {
      new Function('GM', 'GM_xmlhttpRequest', 'GM_openInTab', 'GM_notification', code)(gm, gx, go, gn);
    } catch (e) {
      if (!(e instanceof EvalError) && !/unsafe-eval|Content Security/i.test(String(e))) { console.error('[酷澎自動更新版]', e); return; }
      // 這個環境不准用 new Function：改放進網頁自己跑（同步改走 fetch，ntfy.sh 允許）
      const s = document.createElement('script'); s.textContent = code; (document.head || document.documentElement).appendChild(s); s.remove();
    }
  };
  const fetchOne = (src, cb) => {
    const url = src + '?t=' + Math.floor(Date.now() / 300000);   // 5 分鐘內用同一個網址，之後一定抓新的
    const req = gm && gm.xmlHttpRequest ? gm.xmlHttpRequest.bind(gm) : gx;
    const ok = t => t && t.includes('==UserScript==') ? t : null;
    if (req) req({ method: 'GET', url, timeout: 8000, onload: r => cb(r.status === 200 ? ok(r.responseText) : null), onerror: () => cb(null), ontimeout: () => cb(null) });
    else fetch(url).then(r => r.ok ? r.text() : null).then(t => cb(ok(t)), () => cb(null));
  };
  const fetchCode = (cb, i = 0) => {
    if (i >= SRCS.length) return cb(null);
    fetchOne(SRCS[i], code => code ? cb(code) : fetchCode(cb, i + 1));
  };
  let cached = null;
  try { cached = localStorage.getItem(CACHE); } catch (e) {}
  fetchCode(code => {
    if (code) { try { localStorage.setItem(CACHE, code); } catch (e) {} run(code); }
    else if (cached) run(cached);
    else console.error('[酷澎自動更新版] 抓不到腳本，也沒有上次的版本');
  });
})();
