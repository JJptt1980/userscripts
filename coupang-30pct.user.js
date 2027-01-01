// ==UserScript==
// @name         酷澎只留三折以下
// @namespace    https://github.com/JJptt1980
// @version      1.40.6
// @description  酷澎搜尋頁、分類頁只顯示打到指定折數以下的商品（預設三折，紅框），可自動翻頁、收集清單、一鍵全部開啟、自動勾火箭速配、排隊搜尋多個商品；右下角工具列操作
// @match        *://www.tw.coupang.com/*
// @match        *://tw.coupang.com/*
// @run-at       document-idle
// @noframes
// @updateURL    https://raw.githubusercontent.com/JJptt1980/userscripts/main/coupang-30pct.user.js
// @downloadURL  https://raw.githubusercontent.com/JJptt1980/userscripts/main/coupang-30pct.user.js
// @grant        GM_openInTab
// @grant        GM_notification
// @grant        GM_xmlhttpRequest
// @grant        GM.xmlHttpRequest
// @grant        GM.openInTab
// @connect      ntfy.sh
// @connect      ntfy.envs.net
// @connect      ntfy.adminforge.de
// @connect      ntfy.hostux.net
// @connect      192.168.1.200
// ==/UserScript==

(() => {
  // 1.38.4：iPhone 跳到商品頁停住（約每小時一次）：①網頁自己要跳到非搜尋頁時（不是手指點的）直接擋下並回報跳去哪；
  //         ②心跳和回報帶上「載入器版本」（舊載入器 1.1.x 只在搜尋／分類頁啟動，商品頁上沒有腳本可以拉回）。
  // 1.38.3：酷澎頁裡嵌的小框框（廣告、追蹤）也會跑一份腳本，「我來搜」一次送 2～3 則、各自挑字：只在最外層跑。
  //         所有字今天都搜過後，兩台算出同一個「最久沒搜」的字：改成從最久沒搜的前 3 個裡依裝置代號挑；休息完一律重挑一次。
  // 1.38.8：休息時畫面寫的「後搜『XXX』」每秒照最新同步重挑，寫的就是等一下真的要搜的字（1.38.7 拿掉字，使用者要直接寫）。
  if (window.top !== window.self && !window.__cp30framed) return;
  const TVER = '1.40.6';   // 要跟下面的 VER 一樣（測試會查）
  // ================= 雙向溝通（12-28 使用者：「你都要有个双向沟通的机制」「要有两个备援」）=================
  // 家裡問：{t:'ask', d, p:'{t,d,n:編號,c:指令,ts,exp,r:只走哪幾條}', s:簽章}；手機答：{t:'ans', d, p:'{…同一個編號 n…}', s}。
  // 只收六種指令：status 現在回報、reload 重新載入、config 重拿設定、update 檢查更新、hold 停住（帶 until）、go 接著翻。不收程式碼；簽章（HMAC-SHA256）不對就不理。
  // 三條路同時收、同時答，用編號去重複：家裡 NAS、adminforge、hostux（12-28 實測 envs.net 頻道數滿了不收、ntfy.sh 擋我們；12-29 mzte 讀 12 次有 8 次回 500，換掉）。
  // 金鑰只放家裡 NAS（cp30/lalo.json、kim.json），手機在家時自己拿，不在這份程式裡。公開站只看得到狀態、版本、編號，不含搜尋字。
  // 框架模式由最外層收（翻頁不會斷、框裡卡死也答得出來）；一支手機只有一個分頁在答（cp30talkLead）。
  // 家裡的指令：~/.claude/tools/iphone-ask
  const TALK = (() => {
    const NAS = 'http://192.168.1.200:2586', PUB = ['https://ntfy.adminforge.de', 'https://ntfy.hostux.net'], ALL = [NAS, ...PUB];
    const CMDS = ['status', 'reload', 'config', 'update', 'hold', 'go'];
    const get = (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } };
    const set = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
    const note = m => { const l = get('cp30log', []); l.push([Date.now(), '家裡：' + m]); set('cp30log', l.slice(-200)); };
    const scr = Math.min(screen.width, screen.height) + 'x' + Math.max(screen.width, screen.height) + 'x' + Math.round(devicePixelRatio || 1);
    const WHO = /iPhone/.test(navigator.userAgent) ? { '390x844x3': 'lalo', '428x926x3': 'kim' }[scr] || '' : '';
    // 跨到 http 的家裡 NAS 一定要走擴充功能的連線；公開站用一般連線
    const gm = (method, url, data) => new Promise(ok => {
      const o = { method, url, data, timeout: 8000, onload: r => ok(!r.status || (r.status >= 200 && r.status < 300) ? (r.responseText || '') : null), onerror: () => ok(null), ontimeout: () => ok(null) };
      setTimeout(() => ok(null), 12000);
      try {
        if (typeof GM_xmlhttpRequest === 'function') GM_xmlhttpRequest(o);
        else if (typeof GM !== 'undefined' && GM && typeof GM.xmlHttpRequest === 'function') { const p = GM.xmlHttpRequest(o); if (p && p.catch) p.catch(() => ok(null)); }
        else ok(null);
      } catch (e) { ok(null); }
    });
    const enc = s => new TextEncoder().encode(s);
    const mac = async (key, s) => {
      const k = await crypto.subtle.importKey('raw', enc(key), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
      return [...new Uint8Array(await crypto.subtle.sign('HMAC', k, enc(s)))].map(b => b.toString(16).padStart(2, '0')).join('');
    };
    const cmp = (a, b) => { const x = String(a).split('.').map(Number), y = String(b).split('.').map(Number); for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) - (y[i] || 0); return 0; };
    const goodCfg = j => !!j && /^[0-9a-f]{64}$/.test(j.key || '') && /^[A-Za-z0-9_-]{8,64}$/.test(j.sync || '') && /^phone-[a-z0-9]{6}$/.test(j.dev || '');

    const start = () => {
      if (!WHO || !(window.crypto && crypto.subtle)) return;
      if (window.__cp30talkStop) window.__cp30talkStop();   // 同一頁換上新版時，舊的先收掉
      const ID = Math.random().toString(36).slice(2), boot = Date.now();
      let dead = false, lead = false, cfg = get('cp30talk', null), topic = '', topicKey = '', es = {}, nasBusy = 0, nasNext = 0, cfgNext = 0, last = Date.now(), leaving = false;
      if (!goodCfg(cfg)) cfg = null;
      const st = () => ({ seen: [], box: [], pend: [], since: {}, ...get('cp30talkSt', {}) });
      const upd = fn => { const s = st(); fn(s); set('cp30talkSt', s); };
      const pullCfg = async () => {
        const t = await gm('GET', NAS.replace(':2586', ':3002') + '/cp30/' + WHO + '.json?r=' + Date.now());
        try { const j = JSON.parse(t); return goodCfg(j) ? { key: j.key, sync: j.sync, dev: j.dev } : null; } catch (e) { return null; }
      };
      const url = h => h + '/' + (h === NAS ? cfg.sync : topic);

      // ---------- 答：先存起來，三條都送，沒送到的一直補（12 小時內）----------
      const flush = now => {
        const s = st(); let ch = false;
        s.box = s.box.filter(b => now - b.t < 12 * 3600000);
        s.box.forEach(b => b.hs.forEach(h => {
          const tr = b.tr[h] || { n: 0, t: 0 };
          if (b.ok[h] || now - tr.t < Math.min(300000, 10000 * 2 ** (tr.n - 1))) return;
          b.tr[h] = { n: tr.n + 1, t: now }; ch = true;
          const done = ok => ok && upd(z => { const y = z.box.find(q => q.k === b.k); if (!y) return; y.ok[h] = 1; if (y.hs.every(q => y.ok[q])) z.box = z.box.filter(q => q !== y); });
          if (h === NAS) gm('POST', b.u[h], b.body).then(r => done(r !== null));
          else fetch(b.u[h], { method: 'POST', body: b.body, keepalive: true }).then(r => done(r.ok)).catch(() => {});
        }));
        if (ch) set('cp30talkSt', s);
      };
      const answer = async (a, ph, x) => {
        const s = get('cp30st', {}), now = Date.now();
        const p = JSON.stringify({ t: 'ans', d: cfg.dev, n: a.n, c: a.c, ph, ts: now, v: s.v || TVER, tv: TVER, st: s.st || '還沒跑起來', age: s.t ? Math.round((now - s.t) / 1000) : -1,
          okAt: get('cp30okAt', 0), nx: s.nx || 0, pl: s.pl || 0, er: get('cp30err', null), vis: document.visibilityState, via: a.via, ...x });
        const hs = Array.isArray(a.r) && a.r.length ? ALL.filter((h, i) => a.r.includes(i)) : ALL;
        const u = {}; hs.forEach(h => { u[h] = url(h); });
        const body = JSON.stringify({ t: 'ans', d: cfg.dev, id: cfg.dev + '-ans-' + a.n + '-' + ph, p, s: await mac(cfg.key, p) });
        upd(z => { z.box.push({ k: a.n + ph, t: now, hs, u, body, ok: {}, tr: {} }); z.box = z.box.slice(-40); });
        flush(now);
      };
      // ---------- 重新載入：從最外層整頁重來，停在現在搜的那頁；載入後帶同一個編號說做好了 ----------
      const reload = (a, what) => {
        leaving = true;
        upd(z => { z.pend.push({ n: a.n, c: a.c, r: a.r, via: a.via, what, t: Date.now() }); });
        setTimeout(() => {
          try { const u = window.top !== window.self || document.getElementById('cp30frame') ? localStorage.getItem('cp30frameUrl') : ''; if (u) window.top.history.replaceState(null, '', u); } catch (e) {}
          (window.__cp30framed ? window.top : window).location.reload();
        }, 2500);   // 先讓「收到了」送出去
      };
      const act = async a => {
        note('收到指令 ' + a.c + '（' + a.n + '）');
        if (a.c === 'status') return answer(a, 'done', { ok: 1 });
        if (a.c === 'reload') { await answer(a, 'got', { ok: 1 }); return reload(a, '重新載入好了'); }
        if (a.c === 'hold' || a.c === 'go') {   // 1.40.2（12-29）：停住／接著翻。比家裡下指令的時間，較舊的不能蓋過較新的
          if (a.ts <= get('cp30holdAt', 0)) return answer(a, 'done', { ok: 0, msg: '已經有較新的停住或接著翻，這則不做' });
          const until = a.c === 'go' ? 0 : +a.until;
          if (a.c === 'hold' && !(until > Date.now() && until <= a.ts + 6 * 3600000)) return answer(a, 'done', { ok: 0, msg: '停住的時間不對' });
          set('cp30holdAt', a.ts); set('cp30hold', until);
          upd(z => { z.pend.push({ n: a.n, c: a.c, r: a.r, via: a.via, until, at: a.ts, t: Date.now() }); });   // 等搜尋程式說真的停了、動了才回答
          return finish(Date.now());
        }
        if (a.c === 'config') {
          const j = await pullCfg();
          if (!j) return answer(a, 'done', { ok: 0, msg: '拿不到設定（不在家裡網路，或 NAS 沒回應）' });
          const same = j.key === cfg.key && j.sync === cfg.sync && j.dev === cfg.dev && localStorage.getItem('cp30synckey') === j.sync && get('cp30dev', '') === j.dev;
          if (same) return answer(a, 'done', { ok: 1, msg: '設定跟家裡一樣' });
          await answer(a, 'got', { ok: 1 });
          cfg = j; set('cp30talk', j); localStorage.setItem('cp30synckey', j.sync); set('cp30dev', j.dev);
          return reload(a, '換上新設定了');
        }
        if (a.c === 'update') {
          let code = '';
          try { const r = await fetch('https://raw.githubusercontent.com/JJptt1980/userscripts/main/coupang-30pct.user.js?r=' + Date.now(), { cache: 'no-store' }); if (r.ok) code = await r.text(); } catch (e) {}
          const v = (code.match(/@version\s+(\S+)/) || [])[1];
          if (!v || !code.includes('==UserScript==')) return answer(a, 'done', { ok: 0, msg: '抓不到新版（GitHub 沒回應）' });
          if (cmp(v, get('cp30st', {}).v || TVER) <= 0 && cmp(v, TVER) <= 0) return answer(a, 'done', { ok: 1, msg: '已經是最新版' });
          try { localStorage.setItem('cp30code', code); localStorage.setItem('cp30newcode', code); } catch (e) { return answer(a, 'done', { ok: 0, msg: '新版存不進手機' }); }
          await answer(a, 'got', { ok: 1, msg: '換上 ' + v });
          return reload(a, '更新好了');
        }
      };
      const take = async (h, line) => {   // 一則轉信站訊息；三條路都會來同一則，編號處理過就不再做
        try {
          const m = JSON.parse(line); if (m.event !== 'message') return;
          upd(z => { z.since[h] = m.id; });
          const e = JSON.parse(m.message); if (!e || e.t !== 'ask' || e.d !== cfg.dev || typeof e.p !== 'string') return;
          if (await mac(cfg.key, e.p) !== e.s) return;
          const a = JSON.parse(e.p), now = Date.now();
          if (a.t !== 'ask' || a.d !== cfg.dev || !CMDS.includes(a.c) || !/^[A-Za-z0-9-]{4,24}$/.test(a.n || '') || !(a.exp > now) || a.ts > now + 600000) return;
          let fresh = false; upd(z => { if (!z.seen.includes(a.n)) { fresh = true; z.seen = [...z.seen, a.n].slice(-200); } });
          if (fresh) { a.via = ALL.indexOf(h); await act(a); }
        } catch (e) {}
      };

      // ---------- 收：NAS 每 10 秒問一次（它有次數上限），公開站掛著等，一有就到 ----------
      const nas = async now => {
        if (nasBusy && now - nasBusy < 15000 || now < nasNext) return;
        nasBusy = now; nasNext = now + 10000;
        const t = await gm('GET', url(NAS) + '/json?poll=1&since=' + encodeURIComponent(st().since[NAS] || '10m'));
        nasBusy = 0;
        if (dead || !t) return;
        const ls = t.split('\n').filter(Boolean), asks = ls.filter(l => l.includes('\\"ask\\"'));
        for (const l of asks) await take(NAS, l);
        try { const m = JSON.parse(ls[ls.length - 1]); if (m.event === 'message') upd(z => { z.since[NAS] = m.id; }); } catch (e) {}
      };
      const shut = h => { try { es[h] && es[h].s.close(); } catch (e) {} };
      const hang = (h, now) => {
        const c = es[h] || { fail: 0, next: 0, beat: 0 };
        if (c.s && c.s.readyState !== 2 && now - c.beat < 100000) return;   // 站方每 45 秒會來一聲
        if (now < c.next) return;
        shut(h);
        const s = new EventSource(url(h) + '/sse?since=' + encodeURIComponent(st().since[h] || '10m'));
        const n = es[h] = { s, fail: c.fail + 1, beat: now, next: now + Math.min(300000, 5000 * 2 ** c.fail) };
        const up = () => { n.beat = Date.now(); n.fail = 0; };
        s.addEventListener('open', up); s.addEventListener('keepalive', up);
        s.onmessage = e => { up(); take(h, e.data); };
        s.onerror = () => { if (es[h] === n) { try { s.close(); } catch (e) {} } };
      };
      const wake = () => {   // 回到前景：連線多半已經斷了，馬上重連、補收、補答
        if (dead || document.visibilityState !== 'visible') return;
        PUB.forEach(h => { shut(h); delete es[h]; }); nasNext = 0; nasBusy = 0;
        upd(z => { z.box.forEach(b => { b.tr = {}; }); }); tick();
      };
      const finish = now => {   // 重新載入以後：框裡的程式跑起來了才說好了；40 秒還沒起來也照實說
        const holds = st().pend.filter(a => a.at).map(a => {   // 停住／接著翻：看搜尋程式報的現況，不是收到就算
          const z = get('cp30st', {});
          if (get('cp30holdAt', 0) !== a.at) return [a, { ok: 0, msg: '還沒做完就有較新的停住或接著翻' }];
          if (z.t >= a.t && z.hd === a.until) return [a, { ok: 1, msg: a.c === 'hold' ? '停住了，到 ' + new Date(a.until).toTimeString().slice(0, 8) : '放開了' }];
          return now - a.t > 40000 ? [a, { ok: 0, msg: '指令記下了，但搜尋程式 40 秒沒回應' }] : null;
        }).filter(Boolean);
        if (holds.length) upd(z => { z.pend = z.pend.filter(p => !holds.some(([a]) => a.n === p.n)); });
        holds.forEach(([a, x]) => answer(a, 'done', x));
        const s = st(); s.pend = s.pend.filter(a => !a.at); if (leaving || !s.pend.length) return;
        const up = (get('cp30st', {}).t || 0) > boot + 1000;
        if (!up && now - boot < 40000) return;
        const p = s.pend; upd(z => { z.pend = z.pend.filter(a => a.at); });
        p.forEach(a => answer(a, 'done', up ? { ok: 1, msg: a.what } : { ok: 0, msg: '重新載入了，但搜尋程式 40 秒還沒跑起來' }));
      };
      const tick = async () => {
        if (dead) return;
        const now = Date.now(), l = get('cp30talkLead', null);
        if (l && l.id !== ID && now - l.t < 12000) { if (lead) { lead = false; PUB.forEach(shut); es = {}; } return; }
        lead = true; set('cp30talkLead', { id: ID, t: now });
        if (now - last > 20000) { last = now; return wake(); }   // 剛從休眠醒來
        last = now;
        if (!cfg || now > cfgNext) {
          if (now > cfgNext) { cfgNext = now + (cfg ? 6 * 3600000 : 60000); const j = await pullCfg(); if (j) { cfg = j; set('cp30talk', j); cfgNext = now + 6 * 3600000; } }
          if (!cfg) return;
        }
        if (topicKey !== cfg.key) { topic = 'jt' + (await mac(cfg.key, 'topic')).slice(0, 30); topicKey = cfg.key; PUB.forEach(shut); es = {}; }
        if (dead) return;
        nas(now); PUB.forEach(h => { try { hang(h, now); } catch (e) {} }); finish(now); flush(now);
      };
      const free = () => { if (lead && (get('cp30talkLead', {}) || {}).id === ID) set('cp30talkLead', null); };
      const iv = setInterval(tick, 2500);
      setTimeout(tick, window.__cp30framed ? 4000 : 300);   // 最外層先來，框裡的只在外層是舊版時才接手
      document.addEventListener('visibilitychange', wake); addEventListener('pageshow', wake); addEventListener('online', wake); addEventListener('pagehide', free);
      window.__cp30talkStop = () => { dead = true; clearInterval(iv); PUB.forEach(shut); free(); document.removeEventListener('visibilitychange', wake); removeEventListener('pageshow', wake); removeEventListener('online', wake); };
    };
    return { start, set, get };
  })();
  try { TALK.start(); } catch (e) {}
  // 1.39.0 外框看門（12-06 使用者：腳本死掉就沒人知道，「停太久就重新整理」）：
  //   換字、翻頁都是整頁跳轉，跳過去那頁卡住時腳本跟著死（12-06 老婆 14:58、Lalo 15:58 各卡 2.5～3.5 小時）。
  //   改成最外層頁面永遠不跳：把酷澎放進全螢幕的框裡跑，外層把主程式送進框裡；框裡 90 秒沒心跳就把框重開。
  //   框裡的腳本一直沒跑起來（90 秒）→ 今天改回一般模式，不會比以前差。先只開給 FRAME_DEVS 裡的手機。
  const FRAME_DEVS = ['phone-59wnpb', 'phone-wqdk61'];   // 1.39.3：使用者說老婆那台也直接開
  if (window.top === window.self) {
    const fday = new Date().toLocaleDateString('sv');
    let foff = null; try { foff = JSON.parse(localStorage.getItem('cp30frameOff') || 'null'); } catch (e) {}
    const fdev = localStorage.getItem('cp30dev') || '';
    const fwant = ((/iPhone|iPad/.test(navigator.userAgent) && FRAME_DEVS.includes(fdev.replace(/"/g, ''))) || localStorage.getItem('cp30frameTest') === '1')
      && !(foff && foff.day === fday) && (/(?:^|\/)search(?:\/|$)/.test(location.pathname) || location.pathname.startsWith('/categories/'));
    const FCODE = fwant ? (localStorage.getItem('cp30code') || localStorage.getItem('cp30newcode') || '') : '';
    if (fwant && FCODE.includes('==UserScript==')) {
      const FL = m => { try { const l = JSON.parse(localStorage.getItem('cp30log') || '[]'); l.push([Date.now(), '外框：' + m]); if (l.length > 200) l.splice(0, l.length - 200); localStorage.setItem('cp30log', JSON.stringify(l)); } catch (e) {} };
      const FD = (ev, x) => { try { fetch('https://ntfy.envs.net/cp30diag-20eab1aa4e0b6f99', { method: 'POST', keepalive: true, body: JSON.stringify(Object.assign({ d: fdev.replace(/"/g, ''), v: '1.39.3', ev }, x || {})) }).catch(() => {}); } catch (e) {} };
      const FARGS = [typeof GM !== 'undefined' ? GM : undefined, typeof GM_xmlhttpRequest !== 'undefined' ? GM_xmlhttpRequest : undefined,
                     typeof GM_openInTab !== 'undefined' ? GM_openInTab : undefined, typeof GM_notification !== 'undefined' ? GM_notification : undefined];
      const st = document.createElement('style');
      st.textContent = 'html,body{overflow:hidden!important;height:100%!important}body>*:not(#cp30frame){display:none!important}';
      document.documentElement.appendChild(st);
      const f = document.createElement('iframe');
      f.id = 'cp30frame'; f.allow = 'screen-wake-lock';
      f.style.cssText = 'position:fixed;top:0;left:0;width:100vw;height:100vh;height:100dvh;border:0;margin:0;padding:0;z-index:2147483647;background:#fff;display:block!important';
      f.src = location.href;
      document.body.appendChild(f);
      const inject = () => {
        try {
          const w = f.contentWindow, d = f.contentDocument;
          if (!w || !d || w.__cp30framed || d.readyState === 'loading' || !d.body || !/coupang\.com$/.test(w.location.hostname)) return;
          w.__cp30framed = 1; w.__cp30loader = 1;
          w.Function('GM', 'GM_xmlhttpRequest', 'GM_openInTab', 'GM_notification', FCODE).apply(w, FARGS);
        } catch (e) { FL('送程式進框失敗 ' + String(e && e.message || e).slice(0, 60)); }
      };
      f.addEventListener('load', inject);
      setInterval(inject, 1000);
      // 外層自己保持螢幕亮著（框裡可能拿不到權限）
      let lock = null;
      const keep = async () => { if (document.visibilityState !== 'visible' || lock || !navigator.wakeLock) return; try { lock = await navigator.wakeLock.request('screen'); lock.addEventListener('release', () => { lock = null; }); } catch (e) {} };
      setInterval(keep, 5000); keep();
      const t0 = Date.now(); let ever = false, lastReset = 0, resets = 0;
      FL('啟動，酷澎放進框裡跑');
      setInterval(() => {
        const now = Date.now(), b = +localStorage.getItem('cp30beat') || 0;
        if (b > t0) ever = true;
        if (!ever && now - t0 > 90000) {
          localStorage.setItem('cp30frameOff', JSON.stringify({ day: fday, why: 'no_beat' }));
          FL('框裡的腳本 90 秒沒跑起來，今天改回一般模式'); FD('frame_fail');
          setTimeout(() => location.reload(), 1500); return;
        }
        if (ever && now - b > 90000 && now - lastReset > 90000 && document.visibilityState === 'visible') {
          lastReset = now; resets++;
          const u = localStorage.getItem('cp30frameUrl') || location.href.split('#')[0];
          FL('框裡 ' + Math.round((now - b) / 1000) + ' 秒沒動靜，重開框（第 ' + resets + ' 次）'); FD('frame_reset', { sec: Math.round((now - b) / 1000), n: resets });
          try { f.contentWindow.stop(); } catch (e) {}
          f.src = u;
        }
      }, 5000);
      return;
    }
  }
  if (window.__cp30framed) setInterval(() => {
    try {
      localStorage.setItem('cp30beat', String(Date.now()));
      if (/(?:^|\/)search(?:\/|$)/.test(location.pathname) || location.pathname.startsWith('/categories/')) localStorage.setItem('cp30frameUrl', location.href.split('#')[0]);
    } catch (e) {}
  }, 5000);
  // 1.38.2：兩台搶同一個字——換字前先收一次頻道再決定；開搜後才發現別台先搶了就讓出、換下一個字。
  //         同步訊息不再重送：送出中的 2.5 分鐘內不重送、收頻道時看到自己的訊息就算送到；換字的「我來搜」只送一次。
  // 1.37.9：搜尋分頁在背景超過 2 分鐘沒更新時，商品頁也會拉回（原本停住不說原因）；回報上限改每小時 15 次。
  // 1.37.8：iPhone 自動搜時停在別頁超過 1 分鐘就拉回搜尋頁（手指點進去看的也一樣）。
  // 1.37.7：追蹤自動搜尋中的 SPA 導頁；商品卡片點擊也需二次確認。
  // 1.37.4 商品頁救援：只在近期快照仍顯示自動搜尋、且離開前沒有手指開商品時回到搜尋頁。
  const isSearchPage = /(?:^|\/)search(?:\/|$)/.test(location.pathname) || location.pathname.startsWith('/categories/');
  if (!isSearchPage) {
    const read = k => { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } };
    let snap = read('cp30snap');
    const leave = read('cp30leaveProduct'), now = Date.now();
    // 1.38.1（12-05 使用者：iPhone 又停在商品頁）：抄本 cp30snap 在「不忙」的空檔會被清掉，到商品頁就什麼都不做也不回報。
    // 另外記一個 cp30alive（搜尋頁自動搜時每 5 秒更新、按停止才清），iPhone 上抄本不能用時改用它拉回。
    const alive = read('cp30alive');
    const IOS0 = /iPhone|iPad/.test(navigator.userAgent);
    const snapOk = snap && snap.href && now - snap.t <= 30 * 60000;
    let via = snapOk ? 'snap' : '';
    if (!snapOk && IOS0 && alive && alive.href && now - alive.t <= 30 * 60000) { snap = { t: now, href: alive.href, d: { cp30chain: '1' } }; via = 'alive'; }
    let diag = null; try { diag = JSON.parse(sessionStorage.getItem('cp30productDiag') || 'null'); } catch (e) {}
    const d = snap && snap.d || {};
    const searched = snap && snap.href ? (new URL(snap.href, location.origin).searchParams.get('q') || '') : '';
    const redirectPath = location.pathname;
    let tabRunning = false; try { tabRunning = !!(sessionStorage.getItem('cp30auto') || sessionStorage.getItem('cp30next') || sessionStorage.getItem('cp30chain')); } catch (e) {}
    // 1.37.9：iPhone 把搜尋分頁丟到背景後，抄本最多停 30 分鐘沒更新；原本只認 2 分鐘內，超過就什麼都不做、停在商品頁也不說原因
    const running = snap && snap.href && now - snap.t <= 30 * 60000 && (d.cp30auto || d.cp30next || d.cp30chain || tabRunning);
    try {
      if (snap && snap.href && !running) {
        const logs = read('cp30log') || []; logs.push([now, '在 ' + redirectPath + '，上次自動搜是 ' + Math.round((now - snap.t) / 60000) + ' 分鐘前，不拉回']); if (logs.length > 200) logs.splice(0, logs.length - 200); localStorage.setItem('cp30log', JSON.stringify(logs));
        const hk = new Date().toLocaleDateString('sv') + ' ' + new Date().getHours(), q = JSON.parse(localStorage.getItem('cp30diagQ') || '{}');
        if (q.d !== hk) { q.d = hk; q.n = 0; }
        if ((q.n || 0) < 15) {
          q.n = (q.n || 0) + 1; localStorage.setItem('cp30diagQ', JSON.stringify(q));
          fetch('https://ntfy.envs.net/cp30diag-20eab1aa4e0b6f99', { method: 'POST', keepalive: true, body: JSON.stringify({ d: (read('cp30dev') || ''), v: '1.39.3', ev: 'product_no_return', min: Math.round((now - snap.t) / 60000), path: redirectPath, d0: Object.keys(d).filter(k => d[k]).join(',') }) }).catch(() => {});
        }
      }
    } catch (e) {}
    // 1.38.1：每次到非搜尋頁都回報一次判斷結果（不佔一般上限，自己每小時最多 20 次），下次停住就知道為什麼
    try {
      const hk = new Date().toLocaleDateString('sv') + ' ' + new Date().getHours(), q = JSON.parse(localStorage.getItem('cp30diagP') || '{}');
      if (q.d !== hk) { q.d = hk; q.n = 0; }
      if ((q.n || 0) < 20) {
        q.n = (q.n || 0) + 1; localStorage.setItem('cp30diagP', JSON.stringify(q));
        const body = JSON.stringify({ d: (read('cp30dev') || ''), v: '1.39.3', ev: 'product_page', path: redirectPath, via, running: !!running,
          snapAge: read('cp30snap') ? Math.round((now - read('cp30snap').t) / 1000) : null, aliveAge: alive ? Math.round((now - alive.t) / 1000) : null,
          tabRunning, leaveAge: leave ? Math.round((now - leave.t) / 1000) : null, ref: document.referrer.slice(0, 80) });
        const u = 'https://ntfy.envs.net/cp30diag-20eab1aa4e0b6f99';
        if (typeof GM !== 'undefined' && GM && GM.xmlHttpRequest) GM.xmlHttpRequest({ method: 'POST', url: u, data: body });
        else fetch(u, { method: 'POST', keepalive: true, body }).catch(() => {});
      }
    } catch (e) {}
    // 1.37.8（使用者 12-04）：iPhone 自動搜時，不管是自己點進來、還是按掉了 3 秒提示，停在別頁超過 1 分鐘就拉回搜尋頁
    const IOS = /iPhone|iPad/.test(navigator.userAgent);
    const back1min = () => {
      if (!IOS || !running || !snap.href) return;
      setTimeout(() => {
        try { const logs = read('cp30log') || []; logs.push([Date.now(), '停在 ' + redirectPath + ' 超過 1 分鐘，拉回搜尋頁']); if (logs.length > 200) logs.splice(0, logs.length - 200); localStorage.setItem('cp30log', JSON.stringify(logs)); } catch (e) {}
        location.replace(snap.href);
      }, 60000);
    };
    if (running && snap.href && leave && leave.href && now - leave.t >= 0 && now - leave.t < 3000) back1min();
    if (running && snap.href && !(leave && leave.href && now - leave.t >= 0 && now - leave.t < 3000)) {
      let repeatRedirect = false;
      try {
        const logs = read('cp30log') || []; logs.push([now, '自動搜時被導到 ' + redirectPath + '，搜尋「' + searched + '」，3 秒後回去接著搜']); if (logs.length > 200) logs.splice(0, logs.length - 200); localStorage.setItem('cp30log', JSON.stringify(logs));
        const redirects = read('cp30redirects') || {};
        const recent = (redirects[searched] || []).filter(t => now - t < 10 * 60 * 1000); recent.push(now); redirects[searched] = recent;
        Object.keys(redirects).forEach(k => { redirects[k] = redirects[k].filter(t => now - t < 10 * 60 * 1000); if (!redirects[k].length) delete redirects[k]; });
        repeatRedirect = recent.length >= 2; localStorage.setItem('cp30redirects', JSON.stringify(redirects));
      } catch (e) {}
      const box = document.createElement('div');
      box.textContent = '自動搜時跳到其他頁面，3 秒後回去接著搜';
      box.style.cssText = 'position:fixed;z-index:2147483647;left:50%;bottom:24px;transform:translateX(-50%);max-width:90vw;padding:11px 15px;border-radius:12px;background:rgba(28,28,30,.9);color:white;font:14px/1.4 sans-serif;text-align:center';
      (document.body || document.documentElement).appendChild(box);
      let cancelled = false;
      const cancel = () => { if (cancelled) return; cancelled = true; clearTimeout(timer); box.remove(); back1min(); };
      ['pointerdown', 'touchstart'].forEach(t => addEventListener(t, cancel, { once: true, capture: true, passive: true }));
      const timer = setTimeout(() => {
        if (cancelled) return;
        try {
          const q = JSON.parse(localStorage.getItem('cp30diagQ') || '{}'), day = new Date().toLocaleDateString('sv') + ' ' + new Date().getHours();
          if (q.d !== day) { q.d = day; q.n = 0; }
          q.n = q.n || 0;
          if ((q.productReturn || 0) < 3 && q.n < 15) {
            q.n++; q.productReturn = (q.productReturn || 0) + 1; localStorage.setItem('cp30diagQ', JSON.stringify(q));
            fetch('https://ntfy.envs.net/cp30diag-20eab1aa4e0b6f99', { method: 'POST', keepalive: true, body: JSON.stringify({ d: (read('cp30dev') || ''), v: '1.39.3', ev: 'auto_redirect_return', x: diag, ref: document.referrer, url: snap.href, path: redirectPath, search: searched }) }).catch(() => {});
          }
          localStorage.removeItem('cp30leaveProduct');
          if (repeatRedirect && searched) {
            const done = read('cp30done') || {}; const day = new Date().toLocaleDateString('sv');
            Object.keys(done).forEach(k => { if (done[k] !== day) delete done[k]; }); done[searched] = day; localStorage.setItem('cp30done', JSON.stringify(done));
            localStorage.setItem('cp30redirectSkip', JSON.stringify({ kw: searched, t: now }));
            const logs = read('cp30log') || []; logs.push([now, '搜尋「' + searched + '」10 分鐘內被導走 2 次，記為今天搜過並跳過']); if (logs.length > 200) logs.splice(0, logs.length - 200); localStorage.setItem('cp30log', JSON.stringify(logs));
          }
        } catch (e) {}
        location.replace(snap.href);
      }, 3000);
    }
    return;
  }
  // 1.34.4 最早的診斷：腳本一開始跑就先回報一聲，之後中途壞掉也會把錯誤送出去（不含搜尋字、同步頻道）
  // 1.36.1：ntfy 免費版每個網路位址每天只能送 250 則（同步、我來搜、找到的都要用），診斷每天最多 15 則
  // 1.37.9：回報上限從一天 15 次改成每小時 15 次（一天 15 次到半夜就用完，Mac 看不到手機後來怎樣）
  const diagQuota = () => { try { const d = new Date().toLocaleDateString('sv') + ' ' + new Date().getHours(), q = JSON.parse(localStorage.getItem('cp30diagQ') || '{}'); if (q.d !== d) { q.d = d; q.n = 0; } if (q.n >= 15) return false; q.n++; localStorage.setItem('cp30diagQ', JSON.stringify(q)); return true; } catch (e) { return false; } };
  const EARLY = (ev, x) => { if (!diagQuota()) return; try { fetch('https://ntfy.envs.net/cp30diag-20eab1aa4e0b6f99', { method: 'POST', body: JSON.stringify({ ev, x: String(x || '').slice(0, 300), v: '1.39.3', loader: !!window.__cp30loader, url: location.pathname, ua: (navigator.userAgent.match(/(iPhone|iPad|Android|Macintosh)[^;)]*/) || [''])[0].slice(0, 30), dev: (localStorage.getItem('cp30dev') || '').replace(/"/g, '') }) }).catch(() => {}); } catch (e) {} };
  // （1.36.0：不再每次載入都送「開始」，只在出錯時送；家裡所有裝置共用一個網路位址，ntfy 免費額度每分鐘約 12 次，翻頁太頻繁會被擋）
  addEventListener('error', e => EARLY('error', (e.message || '') + ' @' + (e.lineno || '')));
  addEventListener('unhandledrejection', e => EARLY('reject', e.reason && (e.reason.stack || e.reason)));
  try {
  // ================= 設定與儲存 =================
  // 設定：工具列「設定」修改，存在 localStorage cp30cfg
  const DEF = { zhe: 3, zheMax: 5, sec: 8, secMax: 15, max: 30, rocket: true };   // 幾折以下、每頁停最少／最多幾秒（亂數）、一次最多翻幾頁、自動勾火箭速配
  const cfg = (() => { try { return { ...DEF, ...JSON.parse(localStorage.getItem('cp30cfg') || '{}') }; } catch (e) { return { ...DEF }; } })();
  // 1.17.0 放慢：以前存的設定比新預設快，就調成新預設一次（之後自己改的照用）
  try {
    if (!localStorage.getItem('cp30slow')) {
      localStorage.setItem('cp30slow', '1');
      if (localStorage.getItem('cp30cfg')) {
        cfg.sec = Math.max(cfg.sec, DEF.sec); cfg.secMax = Math.max(cfg.secMax, DEF.secMax); cfg.max = Math.min(cfg.max, DEF.max);
        localStorage.setItem('cp30cfg', JSON.stringify(cfg));
      }
    }
  } catch (e) {}
  const lo = Math.max(3, cfg.sec), hi = Math.max(lo, cfg.secMax);
  const delay = () => Math.round((lo + Math.random() * (hi - lo)) * 1000);   // 每頁停留時間在最少～最多之間亂數
  const MAX_PAGES = cfg.max;

  const ss = { get: k => { try { return sessionStorage.getItem(k); } catch (e) { return null; } },
               set: (k, v) => { try { v == null ? sessionStorage.removeItem(k) : sessionStorage.setItem(k, v); } catch (e) {} } };
  const ls = { get: (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
               set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} } };
  const lsStr = { get: k => { try { return localStorage.getItem(k) || ''; } catch (e) { return ''; } },
                  set: (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} } };
  // 1.32.0：iPhone Safari 會把背景分頁整個回收，連分頁暫存（sessionStorage）一起不見，自動翻頁就停在那裡。
  // 做法：翻頁中、換字休息中、還有排隊時，每 10 秒把分頁暫存抄一份到 localStorage（cp30snap）。
  // 重新打開時分頁暫存是空的、抄本是 20 分鐘內的、而且抄本那個分頁已經 25 秒沒動靜（不是另一個還活著的分頁），就搬回來、回到原本那頁接著搜。
  const SNAP_KEYS = ['cp30auto', 'cp30count', 'cp30sorts', 'cp30block', 'cp30next', 'cp30queue', 'cp30run', 'cp30chain'];
  const TAB = ss.get('cp30tab') || (() => { const t = Math.random().toString(36).slice(2, 8); ss.set('cp30tab', t); return t; })();
  const snapBusy = () => !!(ss.get('cp30auto') || ss.get('cp30next') || ss.get('cp30queue') && ss.get('cp30queue') !== '[]');
  const snapSave = () => {
    if (!snapBusy()) { if (ls.get('cp30snap', null)?.tab === TAB) ls.set('cp30snap', null); return; }
    const d = {}; SNAP_KEYS.forEach(k => { const v = ss.get(k); if (v != null) d[k] = v; });
    ls.set('cp30snap', { tab: TAB, t: Date.now(), href: location.href.split('#')[0], d });
  };
  let snapRestored = false;
  try {
    const sn = ls.get('cp30snap', null), now = Date.now();
    if (sn && !snapBusy() && now - sn.t < 12 * 3600000 && (sn.tab === TAB || now - sn.t > 25000)) {
      Object.entries(sn.d || {}).forEach(([k, v]) => ss.set(k, v));
      ls.set('cp30snap', { ...sn, tab: TAB, t: now });
      snapRestored = true;
      if (sn.href && sn.href !== location.href.split('#')[0]) { ss.set('cp30rs', '1'); location.replace(sn.href); return; }
    }
  } catch (e) {}
  // 翻頁紀錄：每頁、停止、休眠都記一筆（最多 200 筆），設定裡可以打開看，用來查「為什麼停了」
  const log = m => { const l = ls.get('cp30log', []); l.push([Date.now(), m]); if (l.length > 200) l.splice(0, l.length - 200); ls.set('cp30log', l);
    // 1.40.0：最後一次出錯的種類和時間，家裡問的時候一起回答（只記種類，不含搜尋字，因為會經過公開站）
    const w = [[/^翻頁出錯/, '翻頁出錯'], [/翻頁卡住/, '翻頁卡住，已重新整理'], [/沒有商品/, '沒有商品，可能被擋'], [/跳到其他頁面|被導走/, '被帶到別的頁'], [/被擋/, '被酷澎擋住，先休息']].find(x => x[0].test(m)); if (w) ls.set('cp30err', { m: w[1], t: Date.now() }); };
  const queue = () => { try { return JSON.parse(sessionStorage.getItem('cp30queue') || '[]'); } catch (e) { return []; } };
  const setQueue = l => ss.set('cp30queue', l.length ? JSON.stringify(l) : null);
  // 1.39.5：12-11 LINE 群連結（沒有價格）也從同步頻道送來，畫清單時 x.p.toLocaleString 出錯 → 清單打不開。沒價格的不收、已收的濾掉
  const loadList = () => ls.get('cp30list', []).filter(x => x && x.p > 0 && x.o > 0);
  const saveList = l => ls.set('cp30list', l);
  // 清掉過的商品記在 cp30gone（商品編號 → 當時價格）：之後再搜到、價格沒更低就不再列進清單
  const loadGone = () => ls.get('cp30gone', {});
  const saveGone = g => ls.set('cp30gone', g);
  const key = u => (decodeURIComponent(u).match(/-(\d+)(\?|$)/) || [])[1] || u;   // 商品編號，廣告和一般連結算同一樣
  const forget = items => { const g = loadGone(); items.forEach(x => g[key(x.url)] = x.p); saveGone(g); };

  // ================= 三邊同步（手機、Edge、Mac 定期掃）=================
  // 經免費轉信站 ntfy.sh 的私人頻道互傳：找到（add）、刪掉（gone）、清空（clear）、排隊清單（kw）。
  // 頻道名字發布時才從 Mac 鑰匙圈填進來（git 裡只有佔位字）；沒填就不同步。ntfy 只保留 12 小時的訊息。
  // 1.34.0：GitHub 上公開的那份沒有頻道名字（佔位字），改從這台自己的儲存空間讀：
  //   設定連結（網址尾巴 #cp30sync=頻道名）打開一次就記住；Mac 發布的那份有填頻道的，也順便記一份
  const SYNC_EMB = '__CP30_SYNC__';
  let SYNC = /^__/.test(SYNC_EMB) ? '' : SYNC_EMB;
  try {
    const h = location.hash.match(/cp30sync=([A-Za-z0-9_-]{8,64})/);
    const hd = location.hash.match(/cp30dev=((?:phone|pc)-[a-z0-9]{6})/);   // 1.39.10：無痕分頁接回原本的裝置代號（12-18 老婆那台開無痕變成新代號，清單、燈號都認不得）
    if (hd) localStorage.setItem('cp30dev', JSON.stringify(hd[1]));
    if (h) { localStorage.setItem('cp30synckey', h[1]); history.replaceState(null, '', location.href.replace(/#.*$/, '')); setTimeout(() => { try { toast('同步設定好了：這台會跟其他手機、Mac 一起分工'); } catch (e) {} }, 2500); }
    if (SYNC) localStorage.setItem('cp30synckey', SYNC); else SYNC = localStorage.getItem('cp30synckey') || '';
  } catch (e) {}
  const syncOn = !!SYNC;
  // 連線：篡改猴用 GM_xmlhttpRequest；iPhone Safari 的 Userscripts App 用 GM.xmlHttpRequest；都沒有就用 fetch（ntfy.sh 允許跨網域）
  const net = o => {
    if (typeof GM_xmlhttpRequest === 'function') return GM_xmlhttpRequest(o);
    if (typeof GM !== 'undefined' && GM && typeof GM.xmlHttpRequest === 'function') return GM.xmlHttpRequest(o);
    fetch(o.url, { method: o.method, body: o.data }).then(r => r.text()).then(t => o.onload && o.onload({ responseText: t })).catch(() => o.onerror && o.onerror());
  };
  const VER = '1.40.6';
  // 1.38.4：載入器（或直接安裝的這份）版本：經載入器跑時 GM.info 是載入器自己的
  const LV = (() => { try { return (typeof GM !== 'undefined' && GM && GM.info && GM.info.script && GM.info.script.version) || (typeof GM_info !== 'undefined' && GM_info.script && GM_info.script.version) || ''; } catch (e) { return ''; } })();
  let stopArmT = 0, stopArmBtn = null;   // 1.36.3 停止要按兩次（工具列刷新時保留「再按一次停止」）
  // 1.34.11：手機裡已經存著更新的版本（上面「檢查新版」存的），就改跑那份、這份不跑（GitHub 快取會讓自動更新版拿到舊版）
  if (window.__cp30loader && !window.__cp30handoff) {
    try {
      const nc = localStorage.getItem('cp30newcode'), nv = nc && (nc.match(/@version\s+(\S+)/) || [])[1];
      const newer = (a, b) => { const x = a.split('.').map(Number), y = b.split('.').map(Number); for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); return false; };
      if (nv && newer(nv, VER)) {
        window.__cp30handoff = 1;
        new Function('GM', 'GM_xmlhttpRequest', 'GM_openInTab', 'GM_notification', nc)(
          typeof GM !== 'undefined' ? GM : undefined, typeof GM_xmlhttpRequest !== 'undefined' ? GM_xmlhttpRequest : undefined,
          typeof GM_openInTab !== 'undefined' ? GM_openInTab : undefined, typeof GM_notification !== 'undefined' ? GM_notification : undefined);
        return;
      }
    } catch (e) {}
  }   // 同步訊息帶版本號，從頻道就看得出每台跑哪一版
  // 1.38.5：iPhone 上新舊載入器同時裝著（v1.3.1 和舊的 1.0.0 名字不同，兩個都會跑），同一頁只准跑一份；
  //         記下這頁有哪些載入器版本，心跳的 lv 會是「1.3.1,1.0.0」這樣，看得出新的有沒有裝上。
  { const de = document.documentElement, lvs = (de.dataset.cp30lvs || '').split(',').filter(Boolean);
    if (!lvs.includes(LV || '-')) lvs.push(LV || '-');
    de.dataset.cp30lvs = lvs.join(',');
    if (de.dataset.cp30run) return;
    de.dataset.cp30run = 1; }
  const DEV = ls.get('cp30dev', '') || (() => { const d = (matchMedia('(pointer: coarse)').matches ? 'phone-' : 'pc-') + Math.random().toString(36).slice(2, 8); ls.set('cp30dev', d); return d; })();
  // 1.34.9：家裡兩台 iPhone 型號不同，直接用名字（12 Pro＝Lalo、12 Pro Max＝老婆那台）
  // 1.34.8：自動認出是哪一型手機（網頁讀不到手機名稱，改用螢幕大小＋像素密度對照型號），工具列和回報都顯示
  const MODEL = (() => {
    const w = Math.min(screen.width, screen.height), h = Math.max(screen.width, screen.height), r = Math.round(devicePixelRatio || 1);
    const ua = navigator.userAgent;
    if (/iPhone/.test(ua)) {
      const t = { '375x667x2': 'iPhone SE/8', '414x736x3': 'iPhone 8 Plus', '375x812x3': 'iPhone mini/11 Pro/X', '414x896x2': 'iPhone 11/XR',
        '414x896x3': 'iPhone 11 Pro Max', '390x844x3': 'Lalo（12 Pro）', '428x926x3': 'iPhone kim（12 Pro Max）', '393x852x3': 'iPhone 14 Pro/15/16',
        '430x932x3': 'iPhone 15 Pro Max/16 Plus', '402x874x3': 'iPhone 16 Pro/17', '440x956x3': 'iPhone 16 Pro Max/17 Pro Max', '420x912x3': 'iPhone Air' }[w + 'x' + h + 'x' + r];
      return t || ('iPhone ' + w + '×' + h);
    }
    if (/iPad/.test(ua)) return 'iPad';
    if (/Android/.test(ua)) return (ua.match(/Android[^;]*;\s*([^;)]+?)\s*(Build|\))/) || [, 'Android'])[1].slice(0, 20);
    return 'Mac/電腦';
  })();
  // 1.37.0 同步一定送到：每則先存進待送清單（cp30outbox，有自己的編號），同時送主用＋備用兩台轉信站，
  // 哪台失敗就每 2 分鐘補送那台，直到送到為止（最多 12 小時）。收的時候兩台都收、用編號去重複。
  // ntfy.sh 每個網路每天只能送 250 則，改用額度大很多的兩台（每天 17,280 則）；ntfy.sh 只在過渡期收舊裝置的訊息。
  // 1.38.0（12-05）：家裡 NAS 自己的 ntfy 排第一（沒有額度限制；iPhone 都在家）。酷澎是 https，Safari 不准網頁直接連 http，
  // 所以 NAS 一律走 GM 連線（net）；在外面連不到 NAS 時，另外兩台公開站照送照收，用編號去重複。
  // 1.40.2（12-29）：envs.net 時好時壞（回過「頻道數滿了」），換成 hostux
  const HOSTS = ['http://192.168.1.200:2586', 'https://ntfy.hostux.net', 'https://ntfy.adminforge.de'];
  const viaGM = h => h.startsWith('http://');
  // 1.39.17（12-28 iPhone kim 換了分頁，同步碼和裝置代號都不見：一直在搜，結果卻送不回家，看板說它停了 13 小時）：
  // 家裡這兩支手機發現沒有同步碼時，自己跟家裡 NAS 要回來（只有在家裡網路拿得到），不用人去點設定連結
  const homeHeal = () => {
    if (syncOn || localStorage.getItem('cp30synckey')) return;
    const who = /^Lalo/.test(MODEL) ? 'lalo' : /^iPhone kim/.test(MODEL) ? 'kim' : '';
    if (!who) return;
    net({ method: 'GET', url: 'http://192.168.1.200:3002/cp30/' + who + '.json?r=' + Date.now(), timeout: 15000, onload: r => {
      try {
        const j = JSON.parse(r.responseText);
        if (!/^[A-Za-z0-9_-]{8,64}$/.test(j.sync || '') || !/^phone-[a-z0-9]{6}$/.test(j.dev || '')) return;
        localStorage.setItem('cp30synckey', j.sync); localStorage.setItem('cp30dev', JSON.stringify(j.dev));
        log('同步碼不見了，已跟家裡要回來');
        if (!ss.get('cp30auto')) location.reload();   // 翻到一半不打斷，下一頁載入就接上
      } catch (e) {}
    }, onerror: () => {} });
  };
  setTimeout(homeHeal, 6000); setInterval(homeHeal, 10 * 60000);
  const LEGACY = 'https://ntfy.sh';
  const post = (url, body, done) => {   // done(true/false)
    let fin = false; const end = ok => { if (!fin) { fin = true; done(ok); } };
    if (viaGM(url)) {
      try { net({ method: 'POST', url, data: body, timeout: 8000, onload: r => end(!r.status || (r.status >= 200 && r.status < 300)), onerror: () => end(false), ontimeout: () => end(false) }); } catch (e) { end(false); }
      return;
    }
    try {
      fetch(url, { method: 'POST', body, keepalive: body.length < 60000 }).then(r => end(r.ok)).catch(() => {
        try { net({ method: 'POST', url, data: body, onload: r => end(!r.status || (r.status >= 200 && r.status < 300)), onerror: () => end(false), ontimeout: () => end(false) }); } catch (e) { end(false); }
      });
    } catch (e) { end(false); }
  };
  let flushing = false;
  const outbox = () => ls.get('cp30outbox', []);
  const syncFlush = () => {
    if (!syncOn || flushing) return;
    const box = outbox().filter(x => Date.now() - x.t < 12 * 3600000);
    if (!box.length) { ls.set('cp30outbox', []); return; }
    flushing = true; let pending = 0;
    const box0 = outbox(), now0 = Date.now();
    box.forEach(x => HOSTS.forEach(h => {
      if (x.ok && x.ok[h]) return;
      if (x.tr && now0 - (x.tr[h] || 0) < 150000) return;   // 1.38.3：送出中（換頁時回應常收不到），2.5 分鐘內不重送
      const it0 = box0.find(y => y.ev.id === x.ev.id); if (it0) it0.tr = { ...(it0.tr || {}), [h]: now0 };
      pending++;
      post(h + '/' + SYNC, JSON.stringify(x.ev), ok => {
        const cur = outbox(), it = cur.find(y => y.ev.id === x.ev.id);
        if (it && ok) { it.ok = { ...(it.ok || {}), [h]: 1 }; }
        ls.set('cp30outbox', cur.filter(y => !(HOSTS.every(hh => y.ok && y.ok[hh])) && Date.now() - y.t < 12 * 3600000));
        if (--pending <= 0) { flushing = false; try { update(); } catch (e) {} }
      });
    }));
    if (pending) ls.set('cp30outbox', box0.concat(outbox().filter(y => !box0.some(z => z.ev.id === y.ev.id))));
    if (!pending) flushing = false;
  };
  // 1.38.3：收頻道時看到自己送的那則，就記成「那台已送到」（不用等回應）
  const syncAck = (id, h) => {
    const cur = outbox(), it = cur.find(y => y.ev.id === id); if (!it || (it.ok && it.ok[h])) return;
    it.ok = { ...(it.ok || {}), [h]: 1 };
    ls.set('cp30outbox', cur.filter(y => !(HOSTS.every(hh => y.ok && y.ok[hh]))));
  };
  const syncSend = ev => {
    if (!syncOn) return;
    const e = { ...ev, d: DEV, v: VER, id: DEV + '-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6) };
    const box = outbox(); box.push({ ev: e, t: Date.now(), ok: {} }); ls.set('cp30outbox', box.slice(-300));
    syncFlush();
  };
  // 一則訊息限 4KB：太多就分幾則送
  const syncChunks = (t, list, extra) => {
    let cur = [];
    const out = () => { if (cur.length) syncSend({ t, ...(extra || {}), x: cur }); cur = []; };
    list.forEach(v => { cur.push(v); if (JSON.stringify(cur).length > 3000) { const last = cur.pop(); out(); cur = [last]; } });
    out();
  };
  const slim = x => ({ name: (x.name || '').slice(0, 60), o: x.o, p: x.p, cb: x.cb || 0, img: x.img, kw: x.kw, url: x.url, rocket: x.rocket, rating: x.rating, reviews: x.reviews, soldout: x.soldout, lowstock: x.lowstock });
  const syncApply = ev => {
    if (!ev || ev.d === DEV || !Array.isArray(ev.x) && ev.t !== 'kw' && ev.t !== 'done' && ev.t !== 'zhe') return;
    const l = loadList(), g = loadGone();
    if (ev.t === 'add') {
      const at = new Set(l.map(y => key(y.url))); let add = 0;
      ev.x.forEach(x => {
        if (!(x && x.p > 0 && x.o > 0 && x.url)) return;   // 1.39.5：LINE 群分享的連結沒有價格，只給清單 App，不進手機清單
        const k = key(x.url);
        if (ev.force) delete g[k];
        else if (k in g && x.p >= g[k]) return;
        if (at.has(k)) { const y = l.find(z => key(z.url) === k); if (x.p < y.p) { Object.assign(y, x, { prev: y.p }); add++; } return; }
        l.push({ ...x, t: Date.now(), from: ev.d }); at.add(k); add++;
      });
      saveGone(g);
      if (add) { saveList(l); flash(add, 0); log('同步：' + ev.d + ' 找到 ' + add + ' 樣'); }
    } else if (ev.t === 'gone' || ev.t === 'clear') {
      ev.x.forEach(([k, p]) => { g[k] = p; });
      saveGone(g);
      const left = ev.t === 'clear' ? [] : l.filter(y => !ev.x.some(([k]) => k === key(y.url)));
      if (ev.t === 'clear') forget(l);
      saveList(left);
      if (!left.length) ring(false);
      log('同步：' + ev.d + (ev.t === 'clear' ? ' 清空清單' : ' 刪掉 ' + ev.x.length + ' 樣'));
    } else if (ev.t === 'done' && typeof ev.kw === 'string') {
      if (ev._t) kwSeen(ev.kw, ev._t);
      // 1.38.3 讓出：這台正在搜的字，別台比這台早搶（或同時搶、代號較小），這台就換下一個字
      const cl = ls.get('cp30claim', null);
      if (ev.day === today() && ev.kw === Q && cl && cl.kw === Q && ss.get('cp30auto') && Date.now() - cl.t < 15 * 60000 && ev._t &&
          (ev._t < cl.t - 2000 || (Math.abs(ev._t - cl.t) <= 2000 && String(ev.d) < DEV))) {
        ls.set('cp30claim', null); log('同步：' + ev.d + ' 先搶了「' + Q + '」，這台換下一個字'); diag('yield');
        setTimeout(() => stopAuto('別台先搜了「' + Q + '」', true), 0);
        return;
      }
      // 多台分工：別台今天開始搜這個字了，這台就跳過（記進今天搜過）
      if (ev.day === today() && !doneToday(ev.kw)) { markDone(ev.kw); log('同步：' + ev.d + ' 在搜「' + ev.kw + '」，這台跳過'); }
    } else if (ev.t === 'zhe' && +ev.min > 0 && +ev.max >= +ev.min) {   // 別台改了折數範圍：這台也一起改
      const c = { ...cfg, zhe: +ev.min, zheMax: +ev.max }; ls.set('cp30cfg', c); ls.set('cp30relax', null); log('同步：' + ev.d + ' 把折數改成 ' + ev.min + '～' + ev.max + ' 折');
    } else if (ev.t === 'kw' && typeof ev.kw === 'string') {
      // 1.40.3（12-29 使用者「每台設備字都不一樣」）：比手上舊的不收，晚到的轉信站才不會把新清單蓋回去
      if (ev._t && ev._t < ls.get('cp30kwAt', 0)) return;
      ls.set('cp30kwAt', ev._t || Date.now());
      if (ev.kw === lsStr.get('cp30kw')) return;   // 家裡每小時對一次，沒變就不動
      lsStr.set('cp30kw', ev.kw); ls.set('cp30kwsync', ev.kw); log('同步：' + ev.d + ' 改了排隊清單');
    }
    if (panelKind() === 'list') { closePanel(); showList(); }   // 清單開著就重畫
    update();
  };
  // 排隊清單有改才送（打開排隊面板時也會存一次，沒變就不送）
  const setKw = v => { if (v === lsStr.get('cp30kw')) return; lsStr.set('cp30kw', v); ls.set('cp30kwsync', v); ls.set('cp30kwAt', Date.now()); syncSend({ t: 'kw', kw: v.length < 3500 ? v : v.slice(0, 3500) }); };
  const seenIds = () => ls.get('cp30seenIds', []);
  const syncPoll = () => {
    if (!syncOn) return;
    syncFlush();   // 順便補送還沒送到的
    [...HOSTS, LEGACY].forEach(h => {
      const sk = h === LEGACY ? 'cp30since' : 'cp30since:' + h;
      const since = ls.get(sk, '') || '12h';
      try {
        const get = u => viaGM(u) ? new Promise(ok => { try { net({ method: 'GET', url: u, timeout: 8000, onload: r => ok(r.status && r.status >= 300 ? '' : (r.responseText || '')), onerror: () => ok(''), ontimeout: () => ok('') }); } catch (e) { ok(''); } })
                                  : fetch(u).then(r => r.ok ? r.text() : '');
        get(h + '/' + SYNC + '/json?poll=1&since=' + encodeURIComponent(since)).then(text => {
          const seen = new Set(seenIds()); let changed = false;
          text.split('\n').filter(Boolean).forEach(line => {
            try {
              const m = JSON.parse(line); if (m.event !== 'message') return;
              ls.set(sk, m.id);
              const ev = JSON.parse(m.message), k = ev.id || (h + ':' + m.id);
              if (ev && ev.d === DEV && ev.id && h !== LEGACY) syncAck(ev.id, h);
              if (seen.has(k)) return;
              seen.add(k); changed = true;
              syncApply({ ...ev, _t: m.time * 1000 });
            } catch (e) {}
          });
          if (changed) ls.set('cp30seenIds', [...seen].slice(-800));
        }).catch(() => {});
      } catch (e) {}
    });
  };
  // 排隊清單一行一個商品，可在後面寫自己的折數，例如「衛生紙 5折」；沒寫就用設定的折數
  const parseKw = s => { const m = s.match(/^(.*?)\s*(\d+(?:\.\d+)?)\s*折$/); return m && m[1].trim() && +m[2] > 0 && +m[2] < 10 ? { name: m[1].trim(), zhe: +m[2] } : { name: s, zhe: 0 }; };
  const kwLines = () => [...new Set(lsStr.get('cp30kw').split('\n').map(x => x.trim()).filter(Boolean))];
  const kwList = () => [...new Set(kwLines().map(x => parseKw(x).name))];
  // 同一個字一天只跑一次：搜完的字記在 cp30done（字 → 日期），排隊時今天搜過的自動跳過（自己點的那個照搜）
  const today = () => new Date().toLocaleDateString('sv');
  const doneToday = kw => ls.get('cp30done', {})[kw] === today();
  const markDone = kw => { const d = ls.get('cp30done', {}), t = today(); Object.keys(d).forEach(k => d[k] !== t && delete d[k]); d[kw] = t; ls.set('cp30done', d); kwSeen(kw, Date.now()); };
  // 1.33.0「自動接著搜」：記每個字最後一次被搜（這台或別台）的時間，用來挑「最久沒搜」的
  const kwSeen = (kw, t) => { const m = ls.get('cp30kwt', {}); if (!(m[kw] >= t)) { m[kw] = t; ls.set('cp30kwt', m); } };
  // 挑下一個字：①清單順序裡今天還沒有任何一台搜過的 →②都搜過了就挑最久沒搜的（剛搜完的那個盡量不連搜）
  const pickNext = skip => {
    const kws = kwList(); if (!kws.length) return '';
    const fl = kws.filter(k => !doneToday(k) && k !== skip);
    if (fl.length) {   // 1.34.1：依裝置代號從前 3 個裡挑一個，多台同時按也不會挑到同一個
      const h = [...DEV].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);
      return fl[h % Math.min(3, fl.length)];
    }
    const m = ls.get('cp30kwt', {}), pool = (kws.length > 1 ? kws.filter(k => k !== skip) : kws).slice().sort((a, b) => (m[a] || 0) - (m[b] || 0));
    const h = [...DEV].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);
    return pool[h % Math.min(3, pool.length)];   // 1.38.3：最久沒搜的前 3 個裡依裝置代號挑，兩台不會算出同一個
  };
  const Q = new URL(location.href).searchParams.get('q') || '';   // 這頁搜的字
  // 一次性修正（2026-11-25）：Claude 在 X200 Pro 測試時誤刪了清單裡的 1 樣（使用者確認不是自己刪的），
  // 那時「不再列入」剛好 57 樣、最後一筆就是它：拿掉這筆，下次搜到就會回到清單。只在手機、只做一次
  if (matchMedia('(pointer: coarse)').matches && !ls.get('cp30fix1', 0)) {
    const g = ls.get('cp30gone', {}), ks = Object.keys(g);
    if (ks.length === 57) { delete g[ks[ks.length - 1]]; ls.set('cp30gone', g); }
    ls.set('cp30fix1', 1);
  }
  // 推薦清單（2026-11-25 使用者要的：特價時價差大、好轉手的品項，依分類排）：更新到這版後第一次打開時加到排隊清單最後面，
  // 已經有的不重複加；只加一次（cp30preset 記版本），之後使用者自己刪的不會再跑回來
  const PRESET = ['DDR5 記憶體', '筆電記憶體', 'NVMe SSD', 'SATA SSD', '外接 SSD', 'NAS 硬碟', '外接硬碟', 'microSD', 'microSD Express', 'SD 卡 V90', 'CFexpress', '讀卡機', '隨身碟', 'iPhone', 'Samsung 手機', 'Galaxy Z Fold', 'Galaxy Z Flip', 'Galaxy Tab', 'AirPods', 'Apple Watch', 'iPad', 'MacBook Air', 'Switch 2', 'PS5', 'Switch 遊戲', '降噪耳機', 'Sony WH-1000XM', 'Dyson', 'DJI', 'GoPro', '掃地機器人', '電動牙刷', '刮鬍刀', 'Garmin', '電競滑鼠', '機械鍵盤', '螢幕', '樂高', '樂高 Technic', '樂高 Star Wars', '鋼彈 MG', '寶可夢卡', '拍立得底片', '墨水匣', '碳粉匣', '咖啡機', '氣炸鍋', '調理機', '按摩槍', '真皮', '皮革', '真皮包', '皮夾', '皮鞋', '電競椅', '鈦', '鈦金屬', '合金', '超合金', '合金車', '鋁框行李箱', '變形', '變形金剛', '摺疊手機', '2合1筆電', '嬰兒推車', '汽座', '碳纖維', '陶瓷', '藍寶石', '喀什米爾', '美麗諾羊毛', '羽絨', '鵝絨被', 'GORE-TEX', '925 純銀', 'K金', 'Pandora', '實木', '316 不鏽鋼', '保溫瓶', 'Fissler', 'WMF', 'Zwilling', '聯名', '限定'];
  if (ls.get('cp30preset', 0) < 1) {
    const have = new Set(kwList());
    lsStr.set('cp30kw', [...kwLines(), ...PRESET.filter(k => !have.has(k))].join('\n'));
    ls.set('cp30preset', 1);
  }
  // 自己在酷澎搜過的字，自動加到排隊清單最後面（已經有的不重複加）
  // 1.39.7：先等收完別台的清單再加。以前一開頁就拿手上的舊清單整份送出，把別台剛改的（例如「K金 1折」）蓋掉（12-17 14:52、15:09）
  const addQ = () => { if (syncOn && !ls.get('cp30kwAt', 0)) return;   // 1.40.4：還沒收過家裡的清單，手上是內建的，不能整份送
    if (Q && !kwList().includes(Q)) setKw([...kwLines(), Q].join('\n')); };
  if (Date.now() - ls.get('cp30pollAt', 0) < 5 * 60000) addQ(); else setTimeout(addQ, 12000);
  // 1.36.0 折數循環（使用者要求）：設定「最低～最高幾折」，每天從最低開始；清單每個字都搜完一輪，就換下一個折數（+1），超過最高回到最低，一直循環。
  // cp30relax = { day, lv: 這一輪用幾折, t: 這一輪從什麼時候開始 }；字後面自己寫的折數（例如「衛生紙 5折」）不受影響
  const zMin = () => cfg.zhe, zMax = () => Math.max(cfg.zhe, cfg.zheMax || cfg.zhe);
  const relaxNow = () => { const r = ls.get('cp30relax', null); return r && r.day === today() && r.lv >= zMin() && r.lv <= zMax() ? r : { day: today(), lv: zMin(), t: new Date().setHours(0, 0, 0, 0) }; };
  const RELAX = relaxNow().lv;
  const ZHE = (kwLines().map(parseKw).find(x => x.name === Q && x.zhe) || {}).zhe || RELAX;
  const maybeRelax = () => {
    const r = relaxNow(); if (zMax() <= zMin()) return;
    const kws = kwList(); if (!kws.length) return;
    const m = ls.get('cp30kwt', {});
    if (!kws.every(k => (m[k] || 0) >= r.t)) return;              // 這一輪還沒把每個字都搜過
    const lv = r.lv + 1 > zMax() ? zMin() : r.lv + 1;
    ls.set('cp30relax', { day: today(), lv, t: Date.now() });
    log('這一輪 ' + r.lv + ' 折搜完了，下一輪用 ' + lv + ' 折'); toast('這一輪 ' + r.lv + ' 折搜完了，下一輪用 ' + lv + ' 折');
  };
  const T = ZHE / 10;
  // 1.37.1：字後面自己寫了折數的（例如盯價的「TP-Link Deco X55 7折」），門檻放比較寬，酷澎結果又會混進不相干的商品（電風扇、耳機…），
  // 所以這種字只收「商品名稱裡有這個字的型號或品牌」的。通用字（WiFi、6、兩入、路由器、系列）不算
  const KWZ = (kwLines().map(parseKw).find(x => x.name === Q && x.zhe) || {}).zhe || 0;
  const RELTOK = KWZ ? Q.toLowerCase().split(/\s+/).filter(t => t && !['wifi', 'wifi6', '6', '7', '兩入', '雙入', '路由器', '系列', '組'].includes(t) && (t.length >= 3 || /[\u4e00-\u9fff]{2,}/.test(t))) : [];
  // 1.39.7（12-17 使用者）：珠寶首飾類一律 1 折以下才算，看品名、不管用哪個字搜到；規則跟 Mac 的 kwscan.is_jewelry 一樣
  const isJewelry = n => /耳環|耳釘|耳扣|耳夾|耳骨|養耳棒|項鍊|項鏈|手鍊|手鏈|腳鍊|手鐲|戒指|對戒|尾戒|鑽戒|胸針|珠寶|首飾|莫桑|純銀|K金/.test(n) || (/手環/.test(n) && !/智慧|智能|運動|負重|健身|心率|防蚊|小米|錶帶|兒童/.test(n));
  const maxZhe = n => isJewelry(n || '') ? Math.min(T, 0.1) : T;
  // 特別關注開始（12-31 使用者：400 元以下品牌鞋、500 元以下美津濃手套、扣掉酷澎幣後 5000 元以下手機；01-01 加特價 1000 元以下、接耳機線的電腦喇叭）。跟 Mac 的 special.py 是同一套，要一起改
  const special = (name, price, cashback, orig) => {
    const n = name || '', p = +price || 0; let cb = +cashback || 0;
    if (p <= 0) return '';
    if (cb >= p) cb = 0;
    if (p <= 500 && n.includes('手套') && /mizuno|美津濃/i.test(n) && !/手套(?:袋|油|架|包|收納)|保養|固定帶|防燙|適用/.test(n)) return '美津濃手套';
    if (p <= 400 && /nike|耐吉|adidas|愛迪達|puma|new ?balance|紐巴倫|skechers|asics|亞瑟士|mizuno|美津濃|converse|\bvans\b|reebok|\bfila\b|under armour|crocs|卡駱馳|kappa|k-swiss|diadora|\blotto\b|kangaroos|timberland|clarks|columbia|merrell|salomon|\bhoka\b|saucony|\bbrooks\b|jordan|birkenstock|勃肯|\bteva\b|\becco\b|dr\.? ?martens|馬汀大夫|\bugg\b|onitsuka|鬼塚虎|le coq|umbro|champion|la new|\bgeox\b|palladium|yonex|victor|勝利|spalding|ellesse|hush puppies|moonstar|月星|the north face|speedo|havaianas|哈瓦仕|k2|pony|airwalk|provence|arena/i.test(n) && n.replace(/鞋(?:墊|帶|櫃|架|套|油|盒|刷|拔|撐|包|袋|跟貼|粉|扣|釘組|底貼|舌|楦)/g, '').includes('鞋') && !n.includes('襪') && !/寵物|狗|犬|貓|洗鞋|擦鞋|除臭|噴霧|清潔|配件|吊飾|娃娃|模型|適用|收納/.test(n)) return '品牌鞋';
    if (p >= 1500 && p - cb <= 5000 && /iphone|galaxy|samsung|三星|pixel|vivo|oppo|小米|xiaomi|redmi|紅米|\bpoco|realme|iqoo|xperia|motorola|moto ?[ge]\d|nokia|\basus\b|zenfone|sharp|aquos|\btcl\b|infinix|tecno|honor|榮耀|huawei|nothing phone/i.test(n) && /手機|\d+\s*GB|\d+\s*G\s*\/\s*\d+|\d+\s*TB/i.test(n) && !/殼|保護[殼套貼膜蓋]|皮套|手機套|手機袋|貼|膜|傳輸線|充電線|充電器|充電座|充電頭|充電盤|行動電源|支架|手機架|手機夾|車架|耳機|藍牙喇叭|手錶|錶|手環|平板|筆電|筆記型|\bi?pad\b|\btab\b|\bwatch\b|\bbuds|\bband\b|airpods|macbook|記憶卡|隨身碟|\bssd\b|microsd|sd卡|讀卡|適用|專用|鏡頭[貼蓋]|硬碟|\bddr|遊戲片|手把|switch|模型|電視|電腦螢幕|曲面螢幕|顯示器|掛繩|吊飾|觸控筆|投影|攝影機|路由器|吸塵|空拍/i.test(n)) return '手機';
    if (p <= 1000 && p <= (+orig || 0) * 0.7 && /喇叭|音箱|音響|聲霸|soundbar|speaker/i.test(n) && /電腦|桌上型|桌面|多媒體|3\.5|\baux\b|有線|音源線|2\.[01]|usb|z150|z213|z313/i.test(n) && !/5\.1|7\.1|車用|汽車|機車|喇叭線|支架|腳架|單體|大聲公|擴音|麥克風|教學|門鈴|玩具|吸頂|崁入|保護|收納|貼|適用|防水|攜帶|隨身|戶外|收音機|鬧鐘|投影|螢幕|顯示器|耳機(?!孔)|筆電|主機|轉接|卡拉/i.test(n)) {
      const w = [...n.matchAll(/(\d+(?:\.\d+)?)\s*(?:w\b|瓦)/gi)].map(m => +m[1]);
      if (!w.length || Math.max(...w) >= 5) return '喇叭';
    }
    return '';
  };
  // 特別關注結束
  const relevant = name => !RELTOK.length || RELTOK.some(t => (name || '').toLowerCase().replace(/\s+/g, '').includes(t.replace(/\s+/g, '')));

  // 單位價格：從商品名稱抓「100 抽 x 24 包」「1000ml」「2kg」這類字，算每 100 抽／100ml／100g（或每入）多少錢；抓不到就不顯示
  const unitOf = (name, p) => {
    const s = ' ' + name + ' ';
    const mx = s.match(/[x×X*＊]\s*(\d+)/) || s.match(/(\d+)\s*(?:包|入|捲|瓶|罐|盒|袋|組|顆|片|條|支|串|件)/);
    const mult = mx ? +mx[1] : 1;
    const money = v => '$' + (v < 10 ? v.toFixed(2) : v < 100 ? v.toFixed(1) : Math.round(v));
    let m;
    if ((m = s.match(/(\d+)\s*抽/))) return '每 100 抽 ' + money(p / (m[1] * mult) * 100);
    if ((m = s.match(/(\d+(?:\.\d+)?)\s*(ml|毫升|cc)(?![a-z])/i))) return '每 100ml ' + money(p / (m[1] * mult) * 100);
    if ((m = s.match(/(\d+(?:\.\d+)?)\s*(l|公升)(?![a-z])/i))) return '每 100ml ' + money(p / (m[1] * 1000 * mult) * 100);
    if ((m = s.match(/(\d+(?:\.\d+)?)\s*(kg|公斤)(?![a-z])/i))) return '每 100g ' + money(p / (m[1] * 1000 * mult) * 100);
    if ((m = s.match(/(\d+(?:\.\d+)?)\s*(g|克|公克)(?![a-z])/i))) return '每 100g ' + money(p / (m[1] * mult) * 100);
    if (mult > 1) return '每入 ' + money(p / mult);
    return '';
  };

  // 從「排隊搜尋」開出來的搜尋頁，網址尾巴帶 #cp30auto：一打開就自動翻頁
  // 1.34.6：換字時把「到了就開始翻」記在分頁暫存（cp30go）。iPhone 的自動更新版要先下載主程式、晚一點才跑，
  // 那時酷澎已經把網址尾巴的 #cp30auto 拿掉了，只靠網址會接不上（2026-12-01 診斷回報抓到：換字後停住）
  const goFlag = ss.get('cp30go'); ss.set('cp30go', null);
  const autoStart = location.hash === '#cp30auto' || (!!goFlag && goFlag === Q);
  const startFx = autoStart;   // 排隊開始／換下一個字：載入後轉齒輪
  if (autoStart) {
    ss.set('cp30auto', '1'); ss.set('cp30count', '1'); ss.set('cp30sorts', null); log('開始：「' + Q + '」');
    history.replaceState(null, '', location.pathname + location.search);
  }

  let n = 0, off = false, restUntil = 0, nextAt = 0, nextKw = '', nextT = 0;
  // 1.39.8（12-18 使用者）：Mac 借這台當鏡頭拍照時，Safari 在前景翻頁 iPhone 就不給相機畫面（拍出全黑）。
  // 1.40.2（12-29）：以前只看 envs.net 一家，它壞就停不住。改由上面的 TALK 三條路收（有簽章、有編號、照時間先後），這裡每秒看一次結果。
  // 指令在 Mac：iphone-ask Lalo hold --sec 90、iphone-ask Lalo go（phone_hold.sh 也是叫它）
  let holdUntil = +ls.get('cp30hold', 0) || 0, holdSt = () => {};
  const held = () => Date.now() < holdUntil;
  setInterval(() => {
    const u = +ls.get('cp30hold', 0) || 0; if (u === holdUntil) return;
    const was = held(); holdUntil = u;
    if (held() !== was) log(held() ? 'Mac 借鏡頭：先停住不翻，到 ' + new Date(u).toTimeString().slice(0, 8) : 'Mac 還鏡頭了，接著翻');
    holdSt();
  }, 1000);
  const REST = 5 * 60 * 1000;   // 沒有商品（可能被擋）時休息 5 分鐘再重試
  const found = [];
  const num = t => +String(t).replace(/\D/g, '');

  // ================= 外觀 =================
  // 手機（觸控螢幕）用「要求桌面版網站」時網頁被縮小顯示，所有 px 照縮小比例放大回來（最多 2.5 倍）；
  // 手機版網頁本來就沒縮小，維持原大小
  const coarse = matchMedia('(pointer: coarse)').matches;
  // 照網頁實際寬度縮放，讓工具列在手機上看起來都是一樣大（以 412 寬的手機為準）：
  // 「要求桌面版網站」時網頁 980 寬 → 放大約 2.4 倍；Firefox 開了 140% 縮放時網頁只有 294 寬 → 縮成 0.7 倍，才不會超出畫面
  const S = coarse ? Math.max(0.6, Math.min(2.5, innerWidth / 412)) : 1;
  // 手機畫面數字記進翻頁紀錄（查工具列為什麼超出畫面用；這個分頁只記第一次）
  if (coarse && !ss.get('cp30scr')) { ss.set('cp30scr', '1'); const vv = window.visualViewport; log('畫面：innerWidth ' + innerWidth + '、screen ' + screen.width + '、dpr ' + devicePixelRatio + '、可見寬 ' + (vv ? Math.round(vv.width) : '-') + '、縮放 ' + (vv ? vv.scale.toFixed(2) : '-') + '、S ' + S.toFixed(2) + '、文件寬 ' + document.documentElement.clientWidth); }
  // 手機的面板（清單、排隊、設定）字和按鈕再放大 15%：畫面在建面板時 FS 設成 PF
  let FS = 1; const PF = coarse ? 1.15 : 1;
  const z = css => { const k = S * FS; return k === 1 ? css : css.replace(/(\d+(?:\.\d+)?)px/g, (m, v) => Math.round(v * k) + 'px'); };
  const big = fn => (...a) => { const o = FS; FS = PF; try { return fn(...a); } finally { FS = o; } };
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;   // 系統設了「減少動態效果」就不做動畫
  const C = { red: '#d70015', blue: '#007aff', orange: '#ff9500', gray: '#8e8e93', ink: '#1c1c1e', line: '#e5e5ea' };
  const FONT = '-apple-system,BlinkMacSystemFont,"PingFang TC","Noto Sans TC",sans-serif';
  const el = (tag, css, text) => { const e = document.createElement(tag); if (css) e.style.cssText = z(css); if (text != null) e.textContent = text; return e; };
  const pop = e => {   // 出現動畫：淡入＋往上滑 8px
    if (still) return;
    e.animate([{ opacity: 0, transform: 'translateY(' + Math.round(8 * S) + 'px) scale(.98)' }, { opacity: 1, transform: 'none' }],
              { duration: 220, easing: 'cubic-bezier(.2,.9,.3,1.2)' });
  };
  // 動畫：狀態綠點一明一暗、小圓鈕外圈轉、找到時四周紅框閃
  const anim = document.createElement('style');
  anim.textContent = '@keyframes cp30pulse{50%{opacity:.25}}@keyframes cp30rot{to{transform:rotate(360deg)}}@keyframes cp30blink{50%{opacity:.25}}';
  document.head.appendChild(anim);
  const press = e => {   // 按下去微縮
    if (still) return;
    e.addEventListener('pointerdown', () => e.style.transform = 'scale(.95)');
    ['pointerup', 'pointerleave', 'pointercancel'].forEach(t => e.addEventListener(t, () => e.style.transform = ''));
  };

  // ---- 右下角工具列：以「有沒有找到」「有沒有在跑」為主 ----
  // 上面一條狀態列（綠點＝在跑、橘點＝休息或暫停、灰點＝沒在找＋上次停的原因；底下倒數條到翻下一頁）
  // 按鈕：「找到 N」最顯眼、自動翻頁；再來開關、排隊、設定（手機排兩排，每顆至少 44pt）
  const dock = el('div', 'position:fixed;right:12px;bottom:16px;z-index:99999;display:flex;flex-direction:column;align-items:flex-end;gap:6px;font:600 14px/1.2 ' + FONT + ';font-variant-numeric:tabular-nums;-webkit-user-select:none;user-select:none');
  const status = el('div', 'box-sizing:border-box;display:flex;flex-direction:column;gap:5px;' + (coarse ? 'width:340px' : 'max-width:86vw') + ';padding:7px 12px;border-radius:12px;background:rgba(28,28,30,.8);-webkit-backdrop-filter:blur(12px);backdrop-filter:blur(12px);color:#fff;font-weight:500;font-size:13px');
  const stLine = el('div', 'display:flex;align-items:center;gap:8px;min-width:0');
  const stDot = el('span', 'flex:none;width:9px;height:9px;border-radius:5px');
  const stText = el('span', 'overflow:hidden;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical');   // 長的停止原因最多兩行，不切掉
  stLine.append(stDot, stText);
  const stBar = el('div', 'height:3px;border-radius:2px;background:rgba(255,255,255,.2);overflow:hidden');
  const stFill = el('div', 'height:100%;width:0;background:#34c759');
  stBar.appendChild(stFill); status.append(stLine, stBar);
  const bar = el('div', 'display:flex;' + (coarse ? 'flex-direction:column;width:340px' : 'align-items:center') + ';gap:8px;padding:8px;border-radius:20px;background:rgba(28,28,30,.72);-webkit-backdrop-filter:blur(16px) saturate(1.6);backdrop-filter:blur(16px) saturate(1.6);box-shadow:0 6px 24px rgba(0,0,0,.25)');
  const row0 = coarse ? el('div', 'display:flex') : bar, row1 = coarse ? el('div', 'display:flex;gap:8px') : bar, row2 = coarse ? el('div', 'display:flex;gap:8px') : bar;
  if (coarse) bar.append(row0, row1, row2);
  const btn = (row, tip, css) => {
    const e = el('div', 'box-sizing:border-box;display:flex;align-items:center;justify-content:center;gap:8px;min-height:' + (coarse ? 44 : 36) + 'px;padding:0 12px;border-radius:12px;color:#fff;background:rgba(255,255,255,.14);cursor:pointer;white-space:nowrap;transition:background .2s,color .2s,transform .15s;' + (coarse ? 'flex:1 1 0;' : '') + (css || ''));
    if (!coarse) e.title = tip;   // 電腦：滑鼠停在按鈕上顯示說明
    press(e); row.appendChild(e); return e;
  };
  // 1.33.0 最醒目的按鈕：自動接著搜（手機上整排、比較高，單手好按）
  const chainBtn = btn(row0, '自動挑下一個字搜：先搜今天還沒有任何一台搜過的，都搜過就搜最久沒搜的；一個搜完自動接下一個，按一下停', 'font-weight:700;' + (coarse ? 'min-height:56px;font-size:17px;' : ''));
  const listBtn = btn(row1, '找到的商品，可以一次全部開啟', 'min-width:96px;font-weight:700'), autoBtn = btn(row1, '一直翻下一頁，找到的放進清單', 'min-width:96px'),
        toggleBtn = btn(row2, '開＝只看幾折以下，關＝顯示全部'), queueBtn = btn(row2, '一次搜好幾個商品'), setBtn = btn(row2, '折數、翻頁速度、火箭速配', 'padding:0 14px');
  setBtn.textContent = '設定';
  dock.append(status, bar);
  document.body.appendChild(dock);
  // 手機：往下滑看商品時工具列縮成右下角小圓鈕（在跑時外圈綠色轉圈、紅點是找到幾樣），往上滑或點它就展開
  const mini = el('div', 'position:fixed;right:12px;bottom:16px;z-index:99999;width:58px;height:58px;display:none;cursor:pointer;-webkit-user-select:none;user-select:none');
  const miniSpin = el('div', 'position:absolute;inset:0;box-sizing:border-box;border-radius:29px;border:3px solid rgba(255,255,255,.3)');
  const miniCore = el('div', 'position:absolute;inset:4px;border-radius:25px;background:rgba(28,28,30,.86);box-shadow:0 4px 16px rgba(0,0,0,.3);color:#fff;display:flex;align-items:center;justify-content:center;font:700 13px ' + FONT);
  const miniBadge = el('div', 'position:absolute;top:-5px;right:-5px;min-width:24px;height:24px;padding:0 6px;box-sizing:border-box;border-radius:12px;background:' + C.red + ';color:#fff;font:700 13px/24px ' + FONT + ';text-align:center;display:none');
  const miniVer = el('div', 'position:absolute;left:-6px;right:-6px;top:60px;text-align:center;font:600 10px ' + FONT + ';color:rgba(60,60,67,.75);text-shadow:0 0 3px #fff', 'v' + VER);   // 1.33.1：縮起來時也看得到版本
  mini.append(miniSpin, miniCore, miniBadge, miniVer);
  document.body.appendChild(mini);
  let collapsed = false;
  const setCollapsed = v => { collapsed = v; dock.style.display = v ? 'none' : 'flex'; mini.style.display = v ? 'block' : 'none'; if (v) mini.style.background = ''; update(); };
  mini.onclick = () => setCollapsed(false);
  // 手機視窗很矮（分割畫面）：工具列一開始就縮成小圓鈕，不擋網頁；進入分割畫面時也會縮
  const short = () => coarse && innerHeight < innerWidth * 1.3;
  if (short()) setTimeout(() => setCollapsed(true), 0);
  addEventListener('resize', () => { if (short() && !collapsed && !panelKind()) setCollapsed(true); });
  if (coarse) {
    // 手指滑動時捲動事件是一小段一小段來的（每段幾 px），所以從轉向的地方開始累加，同方向超過 40 才縮／展開
    let lastY = scrollY, anchor = scrollY, touchAt = 0;
    addEventListener('touchmove', () => { touchAt = Date.now(); }, { capture: true, passive: true });
    addEventListener('scroll', () => {
      const y = scrollY, dir = Math.sign(y - lastY), was = Math.sign(lastY - anchor); lastY = y;
      if (dir && was && dir !== was) anchor = y;   // 換方向就從這裡重新算
      if (Date.now() - touchAt > 800 || panelKind()) { anchor = y; return; }   // 只認手指滑；自動翻頁自己捲的不算；面板開著不縮
      if (y - anchor > 40 && !collapsed) { setCollapsed(true); anchor = y; }
      else if (anchor - y > 40 && collapsed) { setCollapsed(false); anchor = y; }
    }, { passive: true });
  }

  // ---- 提示框：工具列上方，3～4 秒自己收起；可帶一個按鈕（例如「復原」）----
  let toastEl = null, toastT = 0;
  const toast = (text, action, fn) => {
    if (toastEl) toastEl.remove();
    clearTimeout(toastT);
    toastEl = el('div', 'position:fixed;right:12px;z-index:100000;display:flex;align-items:center;gap:14px;max-width:86vw;padding:10px 14px;border-radius:12px;background:rgba(28,28,30,.86);-webkit-backdrop-filter:blur(12px);backdrop-filter:blur(12px);color:#fff;font:500 13px/1.4 ' + FONT + ';box-shadow:0 6px 20px rgba(0,0,0,.25)');
    // 面板開著就放在面板上方（面板高度有預留這個空間），不蓋住清單裡的按鈕
    const above = document.getElementById('cp30panel') || (collapsed ? mini : dock);
    const tb = innerHeight - above.getBoundingClientRect().top + 8;
    if (tb > innerHeight - 60 * S) toastEl.style.top = '8px'; else toastEl.style.bottom = tb + 'px';   // 上面放不下（面板從頂端開）就放最上面
    toastEl.appendChild(el('span', '', text));
    if (action) {
      const a = el('span', 'color:#64d2ff;font-weight:600;cursor:pointer;white-space:nowrap', action);
      a.onclick = () => { toastEl.remove(); toastEl = null; fn(); };
      toastEl.appendChild(a);
    }
    document.body.appendChild(toastEl); pop(toastEl);
    const me = toastEl;
    toastT = setTimeout(() => { if (toastEl === me) { me.remove(); toastEl = null; } }, action ? 4000 : 3000);
  };

  // 要按兩次才會做的按鈕（清空、全部恢復）：第一次變紅字「確定…？」，3 秒內再按才做
  const confirm2 = (a, ask, fn) => {
    const orig = a.textContent, origColor = a.style.color; let armed = 0;
    a.onclick = e => {
      e.preventDefault(); e.stopPropagation();
      if (armed) { clearTimeout(armed); armed = 0; a.textContent = orig; a.style.color = origColor; fn(); return; }
      a.textContent = ask; a.style.color = C.red;
      armed = setTimeout(() => { armed = 0; a.textContent = orig; a.style.color = origColor; }, 3000);
    };
  };

  const panelKind = () => document.getElementById('cp30panel')?.dataset.kind;

  let pageStart = 0, pageDue = 0;   // 這一頁開始等、預計翻下一頁的時間（倒數條用）
  const fmt = ms => { const s = Math.max(0, Math.ceil(ms / 1000)); return s >= 60 ? Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0') : s + ' 秒'; };
  const hhmm = t => new Date(t).toTimeString().slice(0, 5);
  const update = () => {
    // 開關：開著＝只看幾折以下（綠色開關），關著＝顯示全部
    const tg = off ? 'off' : 'on' + n;
    if (toggleBtn.dataset.v !== tg) {
      toggleBtn.dataset.v = tg;
      toggleBtn.innerHTML = '';
      const track = el('span', 'position:relative;flex:none;display:inline-block;width:26px;height:16px;border-radius:8px;background:' + (off ? 'rgba(255,255,255,.35)' : '#34c759'));
      track.appendChild(el('span', 'position:absolute;top:2px;' + (off ? 'left:2px' : 'left:12px') + ';width:12px;height:12px;border-radius:6px;background:#fff'));
      toggleBtn.append(track, el('span', '', off ? '顯示全部' : '只看 ' + ZHE + ' 折↓' + (coarse ? '' : ' · 本頁 ' + n)));
    }
    // 自動翻頁：翻頁中藍、清單開著暫停時橘、沒在翻是藍框（主要按鈕）
    const on = !!ss.get('cp30auto'), pk = panelKind(), paused = on && pk === 'list';
    const a = nextAt ? '取消排隊' : paused ? '暫停中' : on ? '停止 · ' + ss.get('cp30count') + ' 頁' : '自動翻頁';
    const armed = b => stopArmBtn === b && Date.now() < stopArmT;
    if (armed(autoBtn)) { if (autoBtn.textContent !== '再按一次停止') autoBtn.textContent = '再按一次停止'; } else if (autoBtn.textContent !== a) autoBtn.textContent = a;
    autoBtn.style.background = nextAt ? C.orange : paused ? C.orange : on ? C.blue : 'rgba(10,132,255,.22)';
    autoBtn.style.boxShadow = nextAt || on ? '' : z('inset 0 0 0 1.5px #0a84ff');
    // 自動接著搜：綠底＝在跑（再按停），綠框＝沒在跑；旁邊是今天搜過幾個字
    const allK = kwList(), doneN = allK.filter(doneToday).length, chainOn = !!ss.get('cp30chain');
    const ct = (chainOn ? '■ 停止接著搜' : '▶ 自動接著搜') + (allK.length ? ' · 今天 ' + doneN + '／' + allK.length : '');
    if (stopArmBtn === chainBtn && Date.now() < stopArmT) { if (chainBtn.textContent !== '再按一次停止') chainBtn.textContent = '再按一次停止'; } else if (chainBtn.textContent !== ct) chainBtn.textContent = ct;
    chainBtn.style.background = chainOn ? '#34c759' : 'rgba(52,199,89,.22)';
    chainBtn.style.boxShadow = chainOn ? '' : 'inset 0 0 0 1.5px #34c759';
    // 清單：最重要的按鈕。有找到＝紅底「找到 N」，沒有＝灰字「還沒找到」；清單開著＝白底
    const cnt = loadList().length;
    const l = cnt ? '找到 ' + cnt : '還沒找到';
    if (listBtn.textContent !== l) listBtn.textContent = l;
    listBtn.style.background = pk === 'list' ? '#fff' : cnt ? C.red : 'rgba(255,255,255,.14)';
    listBtn.style.color = pk === 'list' ? (cnt ? C.red : C.ink) : cnt ? '#fff' : 'rgba(255,255,255,.6)';
    if (!cnt && ringEl) ring(false);   // 清單刪光了，紅框也收起來
    // 排隊按鈕：排隊中顯示排到第幾個
    const kws = kwList(), q = new URL(location.href).searchParams.get('q'), qi = kws.indexOf(q);
    const inQ = on && !!ss.get('cp30run') && q && qi >= 0 && queue().length + qi + 1 === kws.length, ni = nextAt ? kws.indexOf(nextKw) : -1;
    const qt = inQ ? '排隊 ' + (qi + 1) + '/' + kws.length : ni >= 0 ? '排隊 ' + (ni + 1) + '/' + kws.length : coarse ? '排隊' : '排隊搜尋';
    if (queueBtn.textContent !== qt) queueBtn.textContent = qt;
    // 哪個面板開著，對應的按鈕就變白底（再按一次關掉）
    [[queueBtn, 'multi'], [setBtn, 'set']].forEach(([b, k]) => {
      b.style.background = pk === k ? '#fff' : 'rgba(255,255,255,.14)'; b.style.color = pk === k ? C.ink : '#fff';
    });
    // 狀態列：一直看得到現在在做什麼
    let txt, dot, fill = -1, run = false;
    const kwPart = inQ ? '排隊 ' + (qi + 1) + '/' + kws.length + '「' + q + '」· ' : q && on ? '「' + q + '」· ' : '';
    if (nextAt) { dot = C.orange; txt = '休息 ' + fmt(nextAt - Date.now()) + '後搜「' + nextKw + '」'; run = true; }
    else if (on && restUntil) { dot = C.orange; txt = '沒有商品，可能被擋：' + fmt(restUntil - Date.now()) + '後重試（第 ' + ss.get('cp30block') + ' 次）'; run = true; }
    else if (paused) { dot = C.orange; txt = kwPart + '暫停中，關掉清單就繼續翻'; }
    else if (on) {
      dot = '#34c759'; run = true;
      const c = ss.get('cp30count') || 1;
      if (pageDue) { txt = kwPart + '翻頁中 · 第 ' + c + ' 頁 · ' + fmt(pageDue - Date.now()) + '後下一頁'; fill = Math.min(1, Math.max(0, (Date.now() - pageStart) / (pageDue - pageStart))); }
      else txt = kwPart + '翻頁中 · 第 ' + c + ' 頁 · 準備中';
    } else { dot = C.gray; const st = ls.get('cp30stop', null); txt = '沒在找' + (st ? ' · ' + hhmm(st.t) + ' 停了：' + st.m : ''); }
    if (zMax() > zMin()) txt = '這輪 ' + RELAX + ' 折 · ' + txt;
    const ob = syncOn ? outbox().length : 0; if (ob) txt = '同步：' + ob + ' 則待送 · ' + txt;
    txt = 'v' + VER + ' · ' + MODEL + '（' + DEV.replace(/^(phone|pc)-/, '') + '）· ' + txt;   // 1.34.6／1.34.7：版本和裝置代號直接寫在工具列最外面（使用者要求，不用點設定）
    if (stText.textContent !== txt) { stText.textContent = txt; status.title = txt; }
    stDot.style.background = dot;
    stDot.style.animation = run && !still ? 'cp30pulse 1.2s ease-in-out infinite' : '';
    stBar.style.display = fill >= 0 ? '' : 'none';
    if (fill >= 0) stFill.style.width = (fill * 100).toFixed(1) + '%';
    // 小圓鈕（手機縮起來時）
    if (collapsed) {
      miniSpin.style.borderTopColor = run ? '#34c759' : '';
      miniSpin.style.animation = run && !still ? 'cp30rot 1s linear infinite' : '';
      // 文字有變才寫：每次都寫會觸發商品過濾的 MutationObserver → 又呼叫 update，變成無限循環
      const mc = paused ? '暫停' : on ? (ss.get('cp30count') || 1) + ' 頁' : nextAt ? '休息' : '停';
      if (miniCore.textContent !== mc) miniCore.textContent = mc;
      if (miniBadge.textContent !== String(cnt)) miniBadge.textContent = cnt;
      miniBadge.style.display = cnt ? '' : 'none';
    } else {
      // 頁面底部留白：工具列不會蓋住最後一排商品
      const pb = Math.round(innerHeight - dock.getBoundingClientRect().top + 16) + 'px';
      if (document.body.style.paddingBottom !== pb) document.body.style.paddingBottom = pb;
    }
  };
  setInterval(() => { if (ss.get('cp30auto') || nextAt) update(); }, 500);   // 倒數和倒數條

  toggleBtn.onclick = () => { off = !off; document.querySelectorAll('[data-cp30hide]').forEach(e => e.style.display = off ? '' : 'none'); update(); };

  // ================= 過濾 =================
  const f = () => {
    const before = found.length;
    document.querySelectorAll('a[href*="/products/"]').forEach(a => {
      if (a.dataset.cp30) return;
      const ar = a.querySelector('[class*="PriceArea"]');
      if (!ar) return;
      const ps = [...ar.querySelectorAll('span[translate="no"]')].map(s => num(s.textContent)).filter(x => x > 0);
      const d = ar.querySelector('del');
      const o = d ? num(d.textContent) : 0, p = ps[ps.length - 1];
      if (d && !p) return;
      a.dataset.cp30 = 1;
      const box = a.closest('li') || a;
      const nm = a.querySelector('[class*="productName"]')?.textContent || a.textContent;
      // 特別關注只看金額：單位價（有斜線的）不能當售價，酷澎幣回饋要扣
      const boxT = box.innerText || '', cbm = boxT.match(/\$\s?([\d,]+)\s*酷澎幣回饋/), cb = cbm ? num(cbm[1]) : 0;
      const sale = [...ar.querySelectorAll('span[translate="no"]')].filter(s => !s.closest('del') && !/\//.test(s.textContent)).map(s => num(s.textContent)).filter(x => x > 0).pop() || 0;
      const sp = sale && sale === p && !box.querySelector('[class*="ProductUnit_soldout"]') ? special(nm, p, cb, o) : '';
      if (sp || (o && p && p / o <= maxZhe(nm) && relevant(nm))) {
        box.style.outline = '3px solid ' + C.red; n++;
        // 紅框商品左上角大字折數，滑頁時一眼看到
        if (getComputedStyle(box).position === 'static') box.style.position = 'relative';
        box.appendChild(el('div', 'position:absolute;top:6px;left:6px;z-index:3;padding:2px 8px;border-radius:8px;background:' + C.red + ';color:#fff;font:800 18px/1.3 ' + FONT + ';pointer-events:none;box-shadow:0 2px 6px rgba(0,0,0,.25)', sp ? '特別關注' : (p / o * 10).toFixed(1) + ' 折'));
        const name = a.querySelector('[class*="productName"]')?.textContent.trim() || '';
        // 12-11 破圖：圖還沒載入時 src 是 data: 佔位圖，改挑第一個真的網址（含 data-src、srcset）
        // 12-16 1.39.6：卡片第一張 img 常是「現金回饋」小徽章（/badges/），Mac 會濾掉變沒圖 → 每張 img 都看，跳過徽章，商品圖（thumbnail）優先
        const cand = [...a.querySelectorAll('img')].flatMap(im => [im.currentSrc, im.getAttribute('src'), im.dataset.src, im.dataset.imgSrc, im.dataset.original, (im.getAttribute('srcset') || im.dataset.srcset || '').split(/[\s,]+/)[0]]).filter(u => u && !/^data:/.test(u) && !/\/badges?\//i.test(u));
        let img = cand.find(u => /thumbnail/i.test(u)) || cand[0] || '';
        if (img) img = new URL(img, location.origin).href;
        // 一次性修正（2026-11-25）：Claude 測試時誤刪的「欣蜜兒」衛生紙，搜到時從「不再列入」拿掉，讓它回到清單（只在手機、只做一次）
        if (coarse && !ls.get('cp30fix2', 0) && /欣蜜兒/.test(name)) {
          const g = loadGone(), k = key(new URL(a.getAttribute('href'), location.origin).href.split('&')[0]);
          if (k in g) { delete g[k]; saveGone(g); ls.set('cp30fix2', 1); log('救回誤刪的：' + name.slice(0, 20)); }
        }
        // 1.37.2：多帶火箭、評分、評價數、缺貨／剩不多，讓 Telegram 通知和轉賣分數用（讀法比照 Mac 爬蟲）
        const card = a.closest('li') || a, txt = card.innerText || '';
        const rb = card.querySelector('[class*="ProductRating_productRating"]'), al = rb && rb.querySelector('[aria-label]');
        const rating = al && /^\d(\.\d)?$/.test(al.getAttribute('aria-label')) ? +al.getAttribute('aria-label') : null;
        const rv = rb && (rb.innerText || '').match(/\(([\d,]+)\)/);
        found.push({ name, o: o || p, p, cb, img, kw: Q, url: new URL(a.getAttribute('href'), location.origin).href.split('&')[0],
          rocket: card.querySelector('img[alt*="rocket" i], [class*="rocket" i]') ? 1 : 0, rating, reviews: rv ? +rv[1].replace(/,/g, '') : null,
          soldout: card.querySelector('[class*="ProductUnit_soldout"]') ? 1 : 0, lowstock: /即將售完/.test(txt) ? 1 : 0 });
      } else { box.dataset.cp30hide = 1; if (!off) box.style.display = 'none'; }
    });
    if (found.length > before) addFound();
    update();
  };

  // 每樣商品看過的最低價記在 cp30low（商品編號 → {p 價格, t 最後看到時間}）
  const addFound = () => {
    const l = loadList(), at = new Map(l.map((x, i) => [key(x.url), i])), g = loadGone(), low = ls.get('cp30low', {});
    const now = Date.now();
    let add = 0, drop = 0;
    found.forEach(x => {
      const k = key(x.url), was = low[k] ? low[k].p : 0;
      low[k] = { p: was && was <= x.p ? was : x.p, t: now };
      if (at.has(k)) {   // 已在清單：變便宜才更新價格、算「降價」
        const y = l[at.get(k)];
        if (x.p < y.p) { Object.assign(y, x, { prev: y.p, t: now }); drop++; }
        return;
      }
      if (k in g && x.p >= g[k]) return;   // 清掉過而且沒更便宜
      const prev = Math.min(k in g ? g[k] : Infinity, was || Infinity);
      const y = { ...x, t: now };
      if (prev < Infinity && prev > x.p) y.prev = prev;
      l.push(y); at.set(k, l.length - 1); add++;
    });
    const ks = Object.keys(low);
    if (ks.length > 30000) ks.sort((a, b) => low[a].t - low[b].t).slice(0, ks.length - 25000).forEach(k => delete low[k]);   // 太多就丟掉最久沒看到的
    ls.set('cp30low', low);
    if (add || drop) { saveList(l); flash(add, drop); syncChunks('add', l.filter(y => y.t === now && !y.from).map(slim)); }
  };
  // ---- 開始自動翻頁：滿版齒輪由靜止加速轉動＋大字說明在搜什麼（改自 metapulse 的 fx.js 齒輪特效，不出聲），約 2.5 秒，點一下可提早關 ----
  const gearPath = (cx, cy, teeth, rIn, rOut) => {
    const pts = [], step = Math.PI * 2 / teeth;
    for (let i = 0; i < teeth; i++) {
      const a = i * step, p = (r, ang) => (cx + r * Math.cos(ang)).toFixed(1) + ',' + (cy + r * Math.sin(ang)).toFixed(1);
      pts.push(p(rIn, a), p(rOut, a + step * 0.15), p(rOut, a + step * 0.45), p(rIn, a + step * 0.6));
    }
    return 'M' + pts.join('L') + 'Z';
  };
  const gearG = (cls, cx, cy, n, ri, ro) => {
    const rimIn = ri * 0.72, hub = ri * 0.3, parts = [], pt = (r, a) => (cx + r * Math.cos(a)).toFixed(1) + ' ' + (cy + r * Math.sin(a)).toFixed(1);
    parts.push('<path d="' + gearPath(cx, cy, n, ri, ro) + '" fill="url(#cp30gg)" stroke="#4a3006" stroke-width="2.5" stroke-linejoin="round"/>');
    parts.push('<circle cx="' + cx + '" cy="' + cy + '" r="' + (ri - 3) + '" fill="none" stroke="#fff6c8" stroke-opacity=".55" stroke-width="2"/>');
    for (let k = 0; k < 5; k++) {   // 輪輻之間的鏤空
      const a1 = k / 5 * Math.PI * 2 + 0.22, a2 = (k + 1) / 5 * Math.PI * 2 - 0.22;
      parts.push('<path d="M' + pt(hub + 6, a1) + ' L' + pt(rimIn, a1) + ' A' + rimIn + ' ' + rimIn + ' 0 0 1 ' + pt(rimIn, a2) + ' L' + pt(hub + 6, a2) + ' A' + (hub + 6) + ' ' + (hub + 6) + ' 0 0 0 ' + pt(hub + 6, a1) + 'Z" fill="#2b1a04" fill-opacity=".78" stroke="#4a3006" stroke-width="1.5"/>');
    }
    parts.push('<circle cx="' + cx + '" cy="' + cy + '" r="' + hub + '" fill="url(#cp30gg)" stroke="#4a3006" stroke-width="2"/>');
    for (let k = 0; k < 6; k++) { const a = k / 6 * Math.PI * 2; parts.push('<circle cx="' + (cx + hub * 0.62 * Math.cos(a)).toFixed(1) + '" cy="' + (cy + hub * 0.62 * Math.sin(a)).toFixed(1) + '" r="' + Math.max(2, hub * 0.12).toFixed(1) + '" fill="#6b4710" stroke="#fff3b0" stroke-width=".8"/>'); }
    parts.push('<circle cx="' + cx + '" cy="' + cy + '" r="' + (hub * 0.3).toFixed(1) + '" fill="#2b1a04"/>');
    return '<g class="' + cls + '">' + parts.join('') + '</g>';
  };
  const gears = () => {
    if (!document.getElementById('cp30gearcss')) {
      const st = document.createElement('style'); st.id = 'cp30gearcss';
      st.textContent = '#cp30gear{position:fixed;inset:0;z-index:100001;display:flex;flex-direction:column;gap:' + Math.round(20 * S) + 'px;align-items:center;justify-content:center;background:radial-gradient(circle,rgba(40,28,8,.55),rgba(0,0,0,.72));animation:cp30fade 2.55s ease forwards}'
        + '#cp30gear svg{width:min(88vw,' + Math.round(380 * S) + 'px);height:auto;filter:drop-shadow(0 6px 10px rgba(0,0,0,.5))}'
        + '#cp30gear .g1{transform-origin:118px 122px;animation:cp30spin 2.55s cubic-bezier(.6,0,.4,1) forwards}'
        + '#cp30gear .g2{transform-origin:276px 170px;animation:cp30spinr 2.55s cubic-bezier(.6,0,.4,1) forwards}'
        + '#cp30gear .g3{transform-origin:178px 270px;animation:cp30spinr 2.55s cubic-bezier(.6,0,.4,1) forwards}'
        + '@keyframes cp30fade{0%,75%{opacity:1}100%{opacity:0}}@keyframes cp30spin{to{transform:rotate(540deg)}}@keyframes cp30spinr{to{transform:rotate(-810deg)}}';
      document.head.appendChild(st);
    }
    document.getElementById('cp30gear')?.remove();
    const g = document.createElement('div'); g.id = 'cp30gear';
    g.innerHTML = '<svg viewBox="0 0 380 380" aria-hidden="true"><defs><linearGradient id="cp30gg" x1="0" y1="0" x2="1" y2="1">'
      + '<stop offset="0" stop-color="#fff4b8"/><stop offset=".35" stop-color="#e7bd45"/><stop offset=".7" stop-color="#b07a1c"/><stop offset="1" stop-color="#6e4610"/></linearGradient></defs>'
      + gearG('g1', 118, 122, 14, 84, 104) + gearG('g2', 276, 170, 10, 54, 70) + gearG('g3', 178, 270, 11, 60, 78) + '</svg>';
    // 齒輪下面大字：開始自動翻頁＋搜什麼、幾折、排隊第幾個
    const kws = kwList(), qi = kws.indexOf(Q), inQueue = !!ss.get('cp30run') && Q && qi >= 0 && queue().length + qi + 1 === kws.length;
    const t = el('div', 'text-align:center;color:#fff;font:800 30px/1.35 ' + FONT + ';text-shadow:0 2px 8px rgba(0,0,0,.6)', '開始自動翻頁');
    const sub = [Q && '「' + Q + '」', ZHE + ' 折以下', inQueue && '排隊 ' + (qi + 1) + '/' + kws.length].filter(Boolean).join(' · ');
    if (sub) t.appendChild(el('div', 'font-weight:600;font-size:20px;color:#ffe9a8', sub));
    g.appendChild(t);
    const end = () => g.remove();
    g.onclick = end;
    document.body.appendChild(g);
    setTimeout(end, 2550);
  };

  // 四周紅框：找到後一直閃（重新載入、翻頁後也還在），點紅框或「找到 N」才停並打開清單；清單刪光也會收起
  let ringEl = null;
  const ring = v => {
    if (!v) { ringEl?.remove(); ringEl = null; ls.set('cp30ring', 0); return; }
    ls.set('cp30ring', 1);
    if (ringEl) return;
    ringEl = el('div', 'position:fixed;inset:0;z-index:99997;pointer-events:none');
    const hit = ev => { ev.preventDefault(); ev.stopPropagation(); ring(false); if (panelKind() !== 'list') showList(); };
    const blink = still ? '' : 'animation:cp30blink 1.2s ease-in-out infinite;';
    ['top:0;left:0;right:0;height:16px', 'bottom:0;left:0;right:0;height:16px', 'top:0;bottom:0;left:0;width:16px', 'top:0;bottom:0;right:0;width:16px'].forEach(p => {
      const e = el('div', 'position:absolute;pointer-events:auto;cursor:pointer;background:' + C.red + ';' + blink + p); e.onclick = hit; ringEl.appendChild(e);
    });
    document.body.appendChild(ringEl);
  };
  // 清單有新東西：全螢幕紅色閃 3 下＋中間大字＋手機震動，之後換成四周紅框一直閃
  const flash = (add, drop) => {
    document.getElementById('cp30flash')?.remove();
    const f = el('div', 'position:fixed;inset:0;z-index:100000;pointer-events:none;display:flex;align-items:center;justify-content:center;background:rgba(215,0,21,.45)');
    f.id = 'cp30flash';
    f.appendChild(el('div', 'text-align:center;padding:20px 32px;border-radius:24px;background:' + C.red + ';color:#fff;font:800 40px/1.2 ' + FONT + ';box-shadow:0 10px 40px rgba(0,0,0,.35)', [add && '找到 ' + add + ' 樣', drop && '降價 ' + drop + ' 樣'].filter(Boolean).join('・') + '！'));
    f.firstChild.appendChild(el('div', 'font-size:18px;font-weight:600;margin-top:6px', '點紅框或「找到」看清單'));
    document.body.appendChild(f);
    try { navigator.vibrate && navigator.vibrate([200, 100, 200, 100, 200]); } catch (e) {}
    if (!coarse) {   // 電腦：叮一聲＋系統通知（點通知就打開清單）
      try {
        const ac = new AudioContext(), o = ac.createOscillator(), g = ac.createGain();
        o.frequency.value = 880; g.gain.setValueAtTime(.25, ac.currentTime); g.gain.exponentialRampToValueAtTime(.001, ac.currentTime + .6);
        o.connect(g).connect(ac.destination); o.start(); o.stop(ac.currentTime + .6);
      } catch (e) {}
      try {
        if (typeof GM_notification === 'function') GM_notification({ title: '酷澎：' + f.firstChild.firstChild.textContent, text: '點這裡看清單', silent: false, timeout: 8000,
          onclick: () => { window.focus(); if (panelKind() !== 'list') showList(); } });
      } catch (e) {}
    }
    const a = f.animate([{ opacity: 0 }, { opacity: 1 }, { opacity: .15 }, { opacity: 1 }, { opacity: .15 }, { opacity: 1 }, { opacity: 0 }],
                        { duration: 1800, easing: 'linear' });
    a.onfinish = () => f.remove();
    ring(true);
  };

  // ================= 自動翻頁 =================
  // 找「下一頁」：先認文字／標籤，再認網址是 page=目前頁+1 的連結；排除側欄「最近瀏覽」和「查看下一個商品」
  const nextLink = () => {
    const cur = +(new URL(location.href).searchParams.get('page') || 1);
    if (cur >= 10) return null;   // 酷澎每種排序最多 10 頁，第 11 頁會出錯誤頁
    const ok = e => e.offsetParent && !e.closest('#wa-recent-view') && !/nextBtn/.test(e.className) &&
      !e.disabled && e.getAttribute('aria-disabled') !== 'true' && !/disabled/i.test(e.className);
    const els = [...document.querySelectorAll('a, button')].filter(ok);
    return els.find(e => /^(下一步|下一頁|›|»|>)$/.test(e.textContent.trim()) ||
                         /下一頁|下一步|next page/i.test((e.getAttribute('aria-label') || '') + (e.getAttribute('title') || ''))) ||
           els.find(e => e.tagName === 'A' && new RegExp('[?&]page=' + (cur + 1) + '(&|$)').test(e.getAttribute('href') || ''));
  };
  // 排隊：還沒搜的商品存在這個分頁的 sessionStorage（cp30queue），一個翻完才換下一個
  const searchUrl = kw => {
    const u = new URL('/search', location.origin);
    u.searchParams.set('q', kw);
    if (cfg.rocket) u.searchParams.set('filterType', 'rocket');
    return u.href + '#cp30auto';
  };
  // 1.39.12（12-20 Lalo 一直被擋）：被擋（403）就休 10、30、60、120 分鐘，記在本機，重新整理、換字都不歸零；
  //         搜完一個字才降一級，還沒降到 0 之前換字休息拉長 4 倍。以前成功開一頁就歸零、照原速度再搜，馬上又被擋。
  const cool = () => ls.get('cp30cool', null) || { n: 0, until: 0 };
  const coolHit = () => { const n = Math.min(cool().n + 1, 4), until = Date.now() + [10, 30, 60, 120][n - 1] * 60000; ls.set('cp30cool', { n, until }); return until; };
  const coolOk = () => { const n = cool().n; if (n) ls.set('cp30cool', { n: n - 1, until: 0 }); };
  // 1.39.14（12-20 Lalo）：酷澎也會回「狀態 200、2388 字」的空白小頁（正常 75 萬字），以前當成網路不通、每分鐘試一次試了 320 次 → 一樣算被擋
  const isBlocked = (status, len) => status === 403 || status === 429 || (status === 200 && len < 20000);
  // 1.39.15（12-22 使用者「我需要提升穩定度」）：沒登入的那台（Lalo）12 小時被擋 75%、有登入的 iPhone kim 只有 4% → 沒登入時換字休息再拉長 3 倍
  const restMs = () => Math.round((60 + Math.random() * 120) * 1000) * (cool().n ? 4 : 1) * (loginState() === 0 ? 3 : 1);
  let goingKw = '', goingT = 0;
  const goKeyword = kw => {
    if (goingKw === kw && Date.now() - goingT < 10000) return;   // 1.38.3：同一個字 10 秒內只走一次（以前「我來搜」會送兩則）
    goingKw = kw; goingT = Date.now();
    // 1.38.6：換字要整頁跳轉；那一刻網路剛好不通，就會停在 Safari「無法打開網頁」、腳本不會再跑（兩台 12-06 03:5x 換字時一起停住）。
    //         先確認連得到酷澎（8 秒），連不到就每 30 秒再試，網路回來才跳。
    if (!kw.__ok) {
      const tries = (goKeyword.netTry = (goKeyword.netTry || 0) + 1);
      const ac = typeof AbortController !== 'undefined' ? new AbortController() : null;
      let done = false;
      const fin = ok => {
        if (done) return; done = true;
        if (ok) { goKeyword.netTry = 0; goingKw = ''; const k = new String(kw); k.__ok = 1; goKeyword(k); return; }
        if (tries === 1) log('酷澎搜尋頁沒正常回應（' + why + '），先留在這頁，每分鐘再試「' + kw + '」');
        if (tries === 1 || tries % 10 === 0) try { diagX('pre_fail', { why, tries }); } catch (e) {}
        toast('酷澎搜尋頁沒回應（' + why + '），留在這頁每分鐘再試');
        goingKw = '';
        if (blocked) {
          const until = coolHit(); log('被擋，' + Math.round((until - Date.now()) / 60000) + ' 分鐘後再試「' + kw + '」（第 ' + tries + ' 次）');
          restGo(String(kw), until); update(); return;
        }
        setTimeout(() => goKeyword(kw), tries < 10 ? 60000 : 10 * 60000);   // 1.39.14 連 10 次都連不上就改 10 分鐘一次
      };
      // 1.38.11：12-06 兩台換字時跳過去的搜尋頁卡了 2.5～3.5 小時（舊頁一關腳本就死了，18:30 兩台同一秒才開起來）。
      //          改成先在背景抓一次真正要去的搜尋頁（20 秒），回 200 而且有商品清單才跳；不然留在原頁每分鐘再試，並回報酷澎回了什麼
      let why = '20 秒沒回應', blocked = false;
      setTimeout(() => { try { ac && ac.abort(); } catch (e) {} fin(false); }, 20000);
      fetch(searchUrl(String(kw)).split('#')[0], { cache: 'no-store', credentials: 'include', signal: ac ? ac.signal : undefined })
        .then(r => r.text().then(t => {
          const ok = r.status === 200 && (/\/vp\/products\/|productList|search-product|ProductUnit/.test(t) || t.length > 100000);   // Mac 實測：正常搜尋頁 75 萬字、有 productList／ProductUnit
          if (!ok) blocked = isBlocked(r.status, t.length);
          if (!ok) why = '狀態 ' + r.status + '、' + t.length + ' 字、標題「' + ((t.match(/<title[^>]*>([^<]{0,40})/i) || [])[1] || '').trim() + '」';
          fin(ok);
        }), e => { why = '連線失敗 ' + String(e && e.name || e).slice(0, 30); fin(false); });
      return;
    }
    kw = String(kw); goingKw = kw;
    ls.set('cp30claim', { kw, t: Date.now() });
    lsStr.set('cp30kwlast', kw);   // 記下搜到哪個，中斷後可從這裡接著搜
    if (kwList().includes(kw)) syncSend({ t: 'done', kw, day: today() });   // 告訴別台：這個字今天我來搜
    ss.set('cp30panel', null);
    ss.set('cp30go', kw);
    const url = searchUrl(kw);
    if (url.split('#')[0] === location.href.split('#')[0]) { location.hash = 'cp30auto'; location.reload(); }
    else location.href = url;
    // 1.38.9：跳頁成功的話這一頁就不在了、下面不會跑。12-06 10:26 Lalo 跳「可樂」時酷澎一直沒回應，畫面停在舊頁 45 分鐘：
    //         40 秒後還在舊頁就停掉這次載入、重新跳一次（最多 5 次，之後每次都先確認網路）。
    const tries = (goKeyword.navTry = (goKeyword.navTry || 0) + 1);
    setTimeout(() => {
      if (document.visibilityState !== 'visible' || ss.get('cp30go') !== kw || tries > 5) return;
      try { window.stop(); } catch (e) {}
      log('換到「' + kw + '」40 秒沒反應，重跳一次（第 ' + tries + ' 次）');
      try { diag('nav_stuck'); } catch (e) {}
      goingKw = ''; goKeyword(kw);
    }, 40000);
  };
  // natural：這個商品正常翻完（不是按停止、不是被擋），才接著搜下一個
  const stopAuto = (m, natural) => {
    pageDue = 0; ls.set('cp30stop', { t: Date.now(), m }); log('停止：' + m);
    try { setTimeout(() => diag('stop'), 0); } catch (e) {}
    ss.set('cp30auto', null); ss.set('cp30count', null); ss.set('cp30sorts', null); ss.set('cp30block', null); restUntil = 0;
    if (natural && Q && kwList().includes(Q)) markDone(Q);
    if (natural && !/被擋/.test(m)) coolOk();
    if (!natural) { ss.set('cp30chain', null); ls.set('cp30alive', null); }   // 按停止、被擋：接著搜也一起停
    const rest = queue();
    // 1.34.5：不管是怎麼開始搜的，一個字正常翻完就自動接下一個字（使用者：跑一跑就停了），按停止才停
    if (natural && !rest.length && kwList().length) {
      ss.set('cp30chain', '1');
      maybeRelax();
      const kw = pickNext(Q);
      if (kw) { toast(m + '，休息一下再自動搜「' + kw + '」'); restGo(kw, Date.now() + restMs()); return; }
    }
    if (natural) while (rest.length && doneToday(rest[0])) rest.shift();
    if (natural && rest.length) {   // 換下一個字前休息 1～3 分鐘（亂數），請求不要太密
      const kw = rest.shift(); setQueue(rest);
      toast(m + '，休息一下再搜「' + kw + '」');
      restGo(kw, Date.now() + restMs());
      return;
    }
    restDone(rest, natural, m);
  };
  // 換字前休息：記在分頁暫存（cp30next），iPhone 把分頁重新載入後也會接著等、接著搜（1.31.0）
  const restGo = (kw, at) => {
      clearTimeout(nextT); at = Math.max(at, cool().until || 0);   // 1.39.12 被擋的休息時間還沒到，誰來排都一樣等
      nextKw = kw; nextAt = at; ss.set('cp30next', JSON.stringify({ kw, at }));
      let polled = 0;
      const go = () => {
        if (!nextAt) { ss.set('cp30next', null); return; }
        if (Date.now() < nextAt || panelKind() === 'list' || held()) {   // 1.39.8 借鏡頭中也先不跳
          if (ss.get('cp30chain')) { const p = pickNext(Q); if (p && p !== nextKw) { nextKw = kw = p; ss.set('cp30next', JSON.stringify({ kw, at: nextAt })); } }
          update(); nextT = setTimeout(go, 1000); return;
        }
        // 1.38.3：休息完先收一次頻道、等 4 秒，看別台剛剛有沒有搶這個字，再決定搜哪個
        if (syncOn && !polled) { polled = Date.now(); try { syncPoll(); } catch (e) {} nextT = setTimeout(go, 4000); return; }
        nextAt = 0; ss.set('cp30next', null);
        let k = kw;
        if (ss.get('cp30chain')) {   // 休息時別台搜了這個字、還有今天沒人搜的：換那個
          const p = pickNext(Q); if (p) k = p;   // 1.38.3：剛收過頻道，一律照最新狀況重挑（別台剛搶的字會排到後面）
        } else if (doneToday(k)) {   // 休息時別台已經搶先搜了：換下一個沒人搜的字
          const r = queue(); while (r.length && doneToday(r[0])) r.shift();
          if (!r.length) { setQueue([]); toast('排隊的字今天都搜過了'); update(); return; }
          k = r.shift(); setQueue(r);
        }
        goKeyword(k);
      };
      go();
  };
  const restDone = (rest, natural, m) => {
    setQueue(rest);
    const run = +ss.get('cp30run'); ss.set('cp30run', null);   // 這輪排隊搜尋開始的時間
    if (rest.length) { toast(m + '，排隊的 ' + rest.length + ' 個商品已取消'); setQueue([]); }
    else if (natural && run) {   // 整輪排隊正常跑完：打開清單＋總結
      const got = loadList().filter(x => x.t >= run).length;
      if (panelKind() !== 'list') showList();
      toast('排隊搜完了，這輪找到 ' + got + ' 樣' + (got ? '（有藍點的就是）' : ''));
    }
    else toast(m);
    update();
  };

  // 排序：酷澎評分排名、價格最低、價格最高、最熱銷、最新上架。記下已翻過的，找下一種沒翻過的排序按鈕
  const SORTS = ['scoreDesc', 'salePriceAsc', 'salePriceDesc', 'saleCountDesc', 'latestAsc'];
  const curSorter = () => document.querySelector('input[name="sorter"]:checked')?.value ||
    new URL(location.href).searchParams.get('sorter') || 'scoreDesc';
  // 換下一種還沒翻過的排序：直接改網址（sorter=…，回到第 1 頁）。
  // 以前是點排序按鈕，但手機版網頁的排序按鈕藏在「篩選器」裡，點了沒反應，
  // 腳本卻以為換好了，十幾秒內就把 5 種排序都算成翻完而停下來（2026-11-25 在 X200 Pro 實測抓到）
  const nextSorter = () => {
    let done; try { done = JSON.parse(ss.get('cp30sorts') || '[]'); } catch (e) { done = []; }
    if (!done.includes(curSorter())) done.push(curSorter());
    const v = SORTS.find(x => !done.includes(x));
    if (!v) return null;
    done.push(v); ss.set('cp30sorts', JSON.stringify(done)); log('換排序：' + v);
    const u = new URL(location.href); u.searchParams.set('sorter', v); u.searchParams.delete('page');
    return { click: () => { location.href = u.href; } };
  };

  // 1.36.3 防誤觸：在跑的時候按停止，要 3 秒內再按一次才真的停（2026-12-01 夜裡 23:10 沒人按卻記到「你按了停止」，應是床上誤觸）
  const confirmStop = btn => {
    if (stopArmBtn === btn && Date.now() < stopArmT) { stopArmBtn = null; return true; }
    stopArmBtn = btn; stopArmT = Date.now() + 3000;
    const old = btn.textContent; btn.textContent = '再按一次停止'; log('按了一下停止（等確認）');
    setTimeout(() => { if (stopArmBtn === btn) { stopArmBtn = null; btn.textContent = old; update(); } }, 3000);
    return false;
  };
  chainBtn.onclick = () => {
    if (ss.get('cp30chain') && (ss.get('cp30auto') || nextAt) && !confirmStop(chainBtn)) return;
    if (ss.get('cp30chain')) {   // 停止
      ss.set('cp30chain', null);
      if (nextAt) { clearTimeout(nextT); nextAt = 0; ss.set('cp30next', null); setQueue([]); ss.set('cp30run', null); toast('已停止自動接著搜'); update(); return; }
      if (ss.get('cp30auto')) { stopAuto('你按了停止'); return; }
      update(); return;
    }
    if (!pickNext()) { toast('先在「排隊」輸入要搜的商品'); showMulti(); return; }
    if (!syncOn) toast('這台還沒設定同步，會跟別台搜到同樣的字：請點一次設定連結');
    ss.set('cp30chain', '1'); setQueue([]); ss.set('cp30run', String(Date.now()));
    if (ss.get('cp30auto')) { toast('這個搜完會自動接著搜下一個'); update(); return; }   // 正在翻：翻完再接
    // 1.34.1：先收一次頻道、隨機等 1～3 秒再挑，別台剛按下去的「我來搜」才收得到
    syncPoll(); toast('挑字中…'); update();
    setTimeout(() => {
      if (!ss.get('cp30chain')) return;
      const kw = pickNext(); if (!kw) return;
      log('自動接著搜：從「' + kw + '」開始'); goKeyword(kw);
    }, 1000 + Math.random() * 2000);
  };
  autoBtn.onclick = () => {
    if ((nextAt || ss.get('cp30auto')) && !confirmStop(autoBtn)) return;
    if (nextAt) { clearTimeout(nextT); nextAt = 0; ss.set('cp30next', null); ss.set('cp30chain', null); ls.set('cp30alive', null); setQueue([]); ss.set('cp30run', null); toast('已取消排隊'); update(); return; }
    if (ss.get('cp30auto')) { stopAuto('你按了停止'); return; }
    ss.set('cp30auto', '1'); ss.set('cp30count', '1'); ss.set('cp30sorts', null); log('開始：「' + Q + '」'); update(); gears(); runAuto();
  };

  const runAuto = () => {
    if (held()) { update(); setTimeout(runAuto, 2000); return; }   // 1.39.8 借鏡頭中：停在這頁不翻
    const d = delay(); pageStart = Date.now(); pageDue = pageStart + d;
    setTimeout(() => {
      window.scrollTo(0, document.body.scrollHeight);   // 觸發延遲載入的商品
      setTimeout(() => { try {
        if (!ss.get('cp30auto')) return;               // 中途按了停止
        if (held()) { runAuto(); return; }               // 1.39.8 等的時候 Mac 借鏡頭：這頁先不翻
        addFound(); update();
        if (panelKind() === 'list') { runAuto(); return; }   // 清單開著就先不翻，讓人慢慢看；關掉後下一輪接著翻
        const products = document.querySelectorAll('a[href*="/products/"]').length;
        if (products === 0 && /Access Denied/i.test(document.title + ' ' + ((document.body && document.body.innerText) || '').slice(0, 300))) {   // 1.39.12 確定是被擋的頁：不再每 5 分鐘重新整理
          const until = coolHit(); pageDue = 0;
          log('酷澎擋住這頁，休息 ' + Math.round((until - Date.now()) / 60000) + ' 分鐘再搜');
          try { diagX('blocked', { n: cool().n }); } catch (e) {}
          ['cp30auto', 'cp30count', 'cp30sorts', 'cp30block'].forEach(k => ss.set(k, null));
          ss.set('cp30chain', '1'); restGo(Q, until); update(); return;
        }
        if (products === 0) {   // 可能被擋：休息 5 分鐘後重新整理再試，試 2 次還是沒有就跳過這個商品
          const tries = +ss.get('cp30block') || 0;
          if (tries >= 2) { stopAuto('一直沒有商品，可能被擋，跳過', true); return; }
          ss.set('cp30block', String(tries + 1)); log('這頁沒有商品，休息 5 分鐘再試（第 ' + (tries + 1) + ' 次）'); pageDue = 0;
          restUntil = Date.now() + REST;
          const tick = setInterval(() => {
            if (!ss.get('cp30auto')) { clearInterval(tick); restUntil = 0; update(); return; }   // 休息中按了停止
            update();
            if (Date.now() >= restUntil && !held()) { clearInterval(tick); location.reload(); }   // 1.40.2 停住時不重新整理
          }, 1000);
          update(); return;
        }
        ss.set('cp30block', null);
        const count = +ss.get('cp30count') || 1;
        const next = nextLink(), sorters = document.querySelectorAll('input[name="sorter"]').length;
        log('第 ' + count + ' 頁：商品 ' + products + ' 個、本頁符合 ' + n + ' 個、下一頁' + (next ? '有' : '沒有') + '、排序按鈕 ' + sorters + ' 個');
        if (count >= MAX_PAGES) { stopAuto('翻到上限 ' + count + ' 頁', true); return; }
        if (next) {
          ss.set('cp30count', String(count + 1));
          lastAutoClick('next.click', next); next.click();    // 整頁重新載入時腳本會重跑；如果頁面只是原地換內容，下面這行接著翻
          runAuto();
          return;
        }
        // 酷澎每種排序最多只給 10 頁（硬開第 11 頁會出錯誤頁）：翻完就換下一種排序，從第 1 頁再翻
        const s = nextSorter();
        if (!s) { stopAuto('5 種排序都翻完了（共 ' + count + ' 頁）', true); return; }
        ss.set('cp30count', String(count + 1));
        lastAutoClick('s.click', s); s.click();
        runAuto();
      } catch (e) { log('翻頁出錯：' + (e && e.message) + '，5 秒後重新整理接著翻'); pageDue = 0; setTimeout(() => location.reload(), 5000); } }, 2000);
    }, d - 2000);
  };

  // ================= 彈出面板（同時只開一個，開在工具列上方）=================
  const PANEL_CSS = 'position:fixed;right:12px;z-index:99999;width:420px;max-width:calc(100vw - 24px);box-sizing:border-box;overflow-y:auto;overscroll-behavior:contain;-webkit-overflow-scrolling:touch;touch-action:pan-y;background:#fff;color:' + C.ink + ';border-radius:16px;font:14px/1.45 ' + FONT + ';font-variant-numeric:tabular-nums;box-shadow:0 12px 40px rgba(0,0,0,.28)';
  // 面板開著時，後面蓋一層微暗的底：一眼看出面板在最上層，點暗處就關（這一下不會點到後面的商品）
  const scrim = el('div', 'position:fixed;inset:0;z-index:99998;background:rgba(0,0,0,.18)');
  scrim.onclick = () => closePanel();
  const closePanel = () => {
    const old = document.getElementById('cp30panel');
    if (old) old.remove();
    scrim.remove();
    ss.set('cp30panel', null); update();
  };
  const openPanel = id => {
    const old = panelKind();
    closePanel();
    if (old === id) return null;
    ss.set('cp30panel', id);   // 重新載入後自動再打開同一個面板
    const pn = el('div', PANEL_CSS); pn.id = 'cp30panel'; pn.dataset.kind = id;
    const anchor = collapsed ? mini : dock;
    const bottom = innerHeight - anchor.getBoundingClientRect().top + 8, room = innerHeight - bottom - 12 - 60 * S;   // 上方留位置給提示框
    if (room >= 300 * S) { pn.style.bottom = bottom + 'px'; pn.style.maxHeight = room + 'px'; }
    // 視窗太矮（例如手機分割畫面）：工具列上方放不下，改從視窗頂端往下開、蓋過工具列（2026-11-25 實機分割畫面測到面板跑到畫面外）
    else { pn.style.top = '8px'; pn.style.maxHeight = (innerHeight - 16) + 'px'; }
    return pn;
  };
  const showPanel = pn => { document.body.append(scrim, pn); pop(pn); update(); };
  // 點面板和工具列以外的地方就關閉面板
  document.addEventListener('pointerdown', e => {
    const pn = document.getElementById('cp30panel');
    if (pn && e.target !== scrim && !pn.contains(e.target) && !dock.contains(e.target) && !(toastEl && toastEl.contains(e.target))) closePanel();
  }, true);
  const head = (title, ...acts) => {
    const h = el('div', 'position:sticky;top:0;z-index:1;display:flex;justify-content:space-between;align-items:center;gap:12px;padding:4px 12px 4px 16px;background:rgba(255,255,255,.92);-webkit-backdrop-filter:blur(12px);backdrop-filter:blur(12px);border-bottom:1px solid ' + C.line);
    const t = el('span', 'font-weight:700;font-size:16px', title);
    const box = el('span', 'display:flex;gap:4px;font-weight:600');
    acts.forEach(a => box.appendChild(a));
    h.append(t, box);
    return [h, t];
  };
  const link = (t, color) => { const a = el('a', 'display:inline-flex;align-items:center;min-height:44px;padding:0 8px;color:' + (color || C.blue) + ';text-decoration:none;white-space:nowrap;cursor:pointer', t); a.href = '#'; return a; };
  const closeLink = () => { const a = link('關閉', C.gray); a.onclick = e => { e.preventDefault(); closePanel(); }; return a; };

  // ---- 設定 ----
  const showSet = big(() => {
    const pn = openPanel('set'); if (!pn) return;
    pn.appendChild(head('設定', closeLink())[0]);
    const body = el('div', 'padding:4px 16px 16px');
    const inputs = {};
    const row = label => { const r = el('label', 'display:flex;justify-content:space-between;align-items:center;gap:12px;padding:12px 0;border-bottom:1px solid ' + C.line); r.appendChild(el('span', '', label)); body.appendChild(r); return r; };
    const numIn = (k, min, max, step) => {
      const i = el('input', 'width:64px;padding:6px 8px;border:1px solid #d1d1d6;border-radius:8px;font:16px ' + FONT + ';text-align:right;font-variant-numeric:tabular-nums');
      i.type = 'number'; i.min = min; i.max = max; i.step = step; i.value = cfg[k]; i.inputMode = 'decimal';
      inputs[k] = [i, min, max]; return i;
    };
    const right = (...xs) => { const s = el('span', 'display:flex;align-items:center;gap:6px;color:' + C.gray); xs.forEach(x => s.append(x)); return s; };
    row('折數（最低～最高，每輪換下一個）').appendChild(right(numIn('zhe', 0.5, 9.9, 0.5), '～', numIn('zheMax', 0.5, 9.9, 0.5), '折'));
    row('每頁停幾秒').appendChild(right(numIn('sec', 3, 120, 0.1), '～', numIn('secMax', 3, 300, 0.1), '秒'));
    row('一次最多翻').appendChild(right(numIn('max', 1, 200, 1), '頁'));
    const rr = row('自動勾「火箭速配」'); rr.style.cursor = 'pointer';
    const rocketBox = el('input', 'width:22px;height:22px;accent-color:' + C.blue); rocketBox.type = 'checkbox'; rocketBox.checked = !!cfg.rocket;
    rr.appendChild(rocketBox);
    const gr = el('div', 'display:flex;justify-content:space-between;align-items:center;gap:12px;padding:12px 0;border-bottom:1px solid ' + C.line);
    const gt = el('span', '', '清掉、不再列入的商品：' + Object.keys(loadGone()).length + ' 樣');
    const gb = link('全部恢復');
    confirm2(gb, '確定恢復？', () => { saveGone({}); gt.textContent = '清掉、不再列入的商品：0 樣'; toast('已全部恢復，之後再搜到會列進清單'); });
    gr.append(gt, gb); body.appendChild(gr);
    // 翻頁紀錄：查「為什麼停了」用，最新的在上面
    const lr = el('div', 'display:flex;justify-content:space-between;align-items:center;gap:12px;padding:4px 0;border-bottom:1px solid ' + C.line);
    const lb = link('打開');
    lr.append(el('span', '', '翻頁紀錄（查為什麼停了）'), lb); body.appendChild(lr);
    const lbox = el('div', 'display:none;max-height:240px;overflow-y:auto;margin-top:8px;padding:8px 10px;border-radius:10px;background:#f2f2f7;font:12px/1.5 ui-monospace,Menlo,monospace;color:#3a3a3c;white-space:pre-wrap');
    lb.onclick = e => {
      e.preventDefault();
      const open = lbox.style.display === 'none';
      lbox.style.display = open ? '' : 'none'; lb.textContent = open ? '收起' : '打開';
      if (open) lbox.textContent = ls.get('cp30log', []).slice().reverse().map(([t, m]) => new Date(t).toTimeString().slice(0, 8) + '  ' + m).join('\n') || '還沒有紀錄';
    };
    body.appendChild(lbox);
    body.appendChild(el('div', 'color:#6c6c70;font-size:13px;padding-top:8px', '折數可用小數（例如 2.5）；最低和最高一樣就只用那個折數；每頁停的秒數在兩個數字之間隨機，最少 3 秒。'));
    const foot = el('div', 'display:flex;justify-content:space-between;gap:10px;margin-top:14px');
    const mk = (t, bg, fg) => { const b = el('button', 'flex:' + (bg === C.blue ? 2 : 1) + ';background:' + bg + ';color:' + fg + ';border:0;border-radius:10px;padding:11px 14px;font:600 15px ' + FONT + ';cursor:pointer', t); press(b); foot.appendChild(b); return b; };
    const reset = mk('恢復預設', '#f2f2f7', C.ink), save = mk('儲存並重新整理', C.blue, '#fff');
    reset.onclick = () => { Object.entries(inputs).forEach(([k, [i]]) => { i.value = DEF[k]; i.style.borderColor = ''; }); rocketBox.checked = DEF.rocket; };
    save.onclick = () => {
      const c = { rocket: rocketBox.checked };
      for (const [k, [i, min, max]] of Object.entries(inputs)) {
        const v = +i.value;
        if (!(v >= min && v <= max)) { i.style.borderColor = C.red; i.focus(); toast('這格要在 ' + min + '～' + max + ' 之間'); return; }
        c[k] = v;
      }
      if (c.zheMax < c.zhe) { const i = inputs.zheMax[0]; i.style.borderColor = C.red; i.focus(); toast('最高折數不能比最低小'); return; }
      if (c.secMax < c.sec) { const i = inputs.secMax[0]; i.style.borderColor = C.red; i.focus(); toast('最多秒數不能比最少小'); return; }   // 最多不能比最少小
      ls.set('cp30cfg', c);
      if (c.zhe !== cfg.zhe || c.zheMax !== cfg.zheMax) { syncSend({ t: 'zhe', min: c.zhe, max: c.zheMax }); ls.set('cp30relax', null); }   // 折數範圍改了：告訴別台和 Mac，這台從最低重新開始
      ss.set('cp30panel', null);
      location.reload();
    };
    body.appendChild(foot);
    const verLine = el('div', 'margin-top:12px;text-align:center;font-size:12px;color:' + C.gray, '版本 ' + VER + ' · 裝置 ' + DEV + ' · 同步' + (syncOn ? '已設定' : '沒設定'));   // 1.33.1：一眼看出是不是新版
    body.appendChild(verLine);
    // 1.34.2：同步碼可以在這裡自己輸入（公開版不含同步頻道；也可以點一次設定連結）
    const syncLink = link(syncOn ? '更換同步碼' : '輸入同步碼');
    syncLink.style.cssText += ';display:block;text-align:center;margin-top:6px;font-size:13px';
    syncLink.onclick = e => {
      e.preventDefault();
      const v = (prompt('貼上同步碼（跟其他手機、Mac 一樣的那串，cp30- 開頭）', '') || '').trim().replace(/^.*cp30sync=/, '');
      if (!v) return;
      if (!/^[A-Za-z0-9_-]{8,64}$/.test(v)) { toast('同步碼格式不對'); return; }
      try { localStorage.setItem('cp30synckey', v); } catch (e2) {}
      ss.set('cp30panel', null); location.reload();
    };
    body.appendChild(syncLink);
    pn.appendChild(body);
    showPanel(pn);
  });

  // ---- 排隊搜尋：輸入幾個商品，在這個分頁一個一個搜、一個翻完才換下一個；點哪個就從哪個開始 ----
  const showMulti = big(() => {
    const pn = openPanel('multi'); if (!pn) return;
    const edit = link('編輯');
    pn.appendChild(head('排隊搜尋', edit, closeLink())[0]);
    const body = el('div', 'padding:12px 16px 16px');
    const ta = el('textarea', 'width:100%;height:96px;box-sizing:border-box;padding:8px 10px;border:1px solid #d1d1d6;border-radius:10px;font:15px/1.5 ' + FONT + ';resize:vertical');
    ta.placeholder = '一行一個商品，後面可寫折數，例如：\n洗髮精\n衛生紙 5折';
    ta.value = lsStr.get('cp30kw');
    // 文字框預設收起（下面的列表已經列出同樣的字），按「編輯」才打開；還沒有字就直接打開
    const showTa = v => { ta.style.display = v ? '' : 'none'; edit.textContent = v ? '完成' : '編輯'; };
    showTa(!ta.value.trim());
    edit.onclick = e => { e.preventDefault(); const v = ta.style.display === 'none'; showTa(v); if (v) ta.focus(); };
    const sub = el('div', 'display:flex;justify-content:space-between;align-items:center;margin:4px 0 0;font-weight:600');
    sub.appendChild(el('span', '', '點一個，從它開始往下搜'));
    const qm = el('span', 'width:44px;height:44px;margin-right:-11px;display:flex;align-items:center;justify-content:center;cursor:pointer');   // 按的範圍 44，看起來還是小圓
    qm.appendChild(el('span', 'width:22px;height:22px;border-radius:11px;background:#f2f2f7;color:' + C.gray + ';display:flex;align-items:center;justify-content:center;font-size:13px', '?'));
    sub.appendChild(qm);
    const help = el('div', 'display:none;color:#6c6c70;font-size:13px;margin-bottom:8px',
      '今天搜完的字，排隊時會自動跳過（直接點它還是會搜）。後面寫「5折」就用 5 折篩這個商品，沒寫就用設定的 ' + cfg.zhe + ' 折。只用這一個分頁，一個商品翻完（5 種排序都翻完或到頁數上限）才換下一個，比較不會被擋。中途斷掉，點「上次停在這裡」那個就能接著搜。按「停止」會取消後面排隊的。' + (cfg.rocket ? '搜尋會帶「只看火箭速配」。' : ''));
    qm.onclick = () => { help.style.display = help.style.display ? '' : 'none'; };
    const box = el('div');
    body.append(ta, sub, help, box);
    const last = lsStr.get('cp30kwlast');
    const running = !!ss.get('cp30auto') && new URL(location.href).searchParams.get('q') === last;
    const linesOf = () => [...new Set(ta.value.split('\n').map(x => x.trim()).filter(Boolean))];
    const itemsOf = () => { const seen = new Set(); return linesOf().map(parseKw).filter(x => !seen.has(x.name) && seen.add(x.name)); };
    const start = idx => {
      const its = itemsOf(); if (!its.length) { ta.style.borderColor = C.red; ta.focus(); return; }
      setKw(linesOf().join('\n'));
      setQueue(its.slice(idx + 1).map(x => x.name).filter(k => !doneToday(k)));
      ss.set('cp30run', String(Date.now()));
      goKeyword(its[idx].name);
    };
    const draw = big(() => {
      box.innerHTML = '';
      const its = itemsOf();
      setKw(linesOf().join('\n'));
      if (!its.length) { showTa(true); box.appendChild(el('div', 'color:' + C.gray + ';padding:8px 0', '先在上面輸入商品')); return; }
      const li = its.findIndex(x => x.name === last);
      its.forEach(({ name: kw, zhe }, i) => {
        // 狀態：上次那個之前的＝搜過，上次那個＝搜尋中（或上次停在這裡），之後的＝還沒搜
        const st = i === li && running ? '搜尋中' : doneToday(kw) ? '✓ 今天搜過' : li < 0 ? '' : i < li ? '✓ 搜過' : i === li ? '上次停在這裡' : '';
        const cur = i === li;
        const r = el('div', 'display:flex;align-items:center;gap:10px;padding:10px 12px;margin:6px 0;border-radius:12px;cursor:pointer;background:' + (cur ? '#e8f1ff' : '#f2f2f7') + ';border:1.5px solid ' + (cur ? C.blue : 'transparent'));
        r.append(el('span', 'color:' + C.gray + ';min-width:18px', String(i + 1)),
                 el('span', 'flex:1;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap', kw),
                 el('span', 'font-size:12px;font-weight:600;color:' + (zhe ? C.blue : C.gray), (zhe || cfg.zhe) + ' 折'),   // 自訂折數藍字，照設定的灰字
                 el('span', 'font-size:12px;color:' + (cur ? C.blue : C.gray), st),
                 el('span', 'color:' + C.blue + ';font-size:13px', '▶'));
        press(r);
        r.onclick = () => start(i);
        box.appendChild(r);
      });
    });
    ta.oninput = draw; draw();
    pn.appendChild(body);
    showPanel(pn);
  });

  // ---- 清單：開著的時候自動翻頁會暫停，重新載入後也會自動再打開 ----
  const showList = big(() => {
    const pn = openPanel('list'); if (!pn) return;
    const seenAt = ls.get('cp30seenAt', 0);   // 上次打開清單的時間：之後才找到的前面加藍點
    ls.set('cp30seenAt', Date.now());
    const render = big(() => {
      pn.innerHTML = '';
      const pref = { by: 'zhe', group: false, ...ls.get('cp30sort', {}) };
      const SORTBY = { zhe: ['折數低', (a, b) => a.p / a.o - b.p / b.o], new: ['最新', (a, b) => (b.t || 0) - (a.t || 0)], price: ['價格低', (a, b) => a.p - b.p] };
      const l = loadList().sort(SORTBY[pref.by][1]);
      const all = link('全部開啟');
      const [h, ht] = head('清單 ' + l.length + ' 樣', all, closeLink());
      if (l.length) {
        const ago = Date.now() - Math.max(...l.map(x => x.t || 0)), mi = Math.floor(ago / 60000);
        ht.appendChild(el('div', 'font-weight:500;font-size:12px;color:' + C.gray, '最新一樣：' + (mi < 1 ? '剛剛' : mi < 60 ? mi + ' 分鐘前' : mi < 1440 ? Math.floor(mi / 60) + ' 小時前' : new Date(Date.now() - ago).toLocaleDateString()) + '找到'));
      }
      pn.appendChild(h);
      // 一鍵開啟全部：用篡改猴的 GM_openInTab（不會被瀏覽器擋彈出視窗），在背景分頁開
      all.onclick = e => {
        e.preventDefault();
        if (!l.length) return;
        l.forEach((x, i) => setTimeout(() => {
          if (typeof GM_openInTab === 'function') GM_openInTab(x.url, { active: false, insert: true });
          else if (typeof GM !== 'undefined' && GM && typeof GM.openInTab === 'function') GM.openInTab(x.url, true);
          else window.open(x.url, '_blank');
        }, i * 300));
        toast('開啟 ' + l.length + ' 個分頁');
      };
      // 清空：要按兩次；清掉的商品會記住，之後再搜到同樣價格（或更貴）就不再列進來
      if (!l.length) { const e0 = el('div', 'padding:28px 16px;color:' + C.gray + ';text-align:center;cursor:pointer', '還沒有找到商品（點一下關閉）'); e0.onclick = () => closePanel(); pn.appendChild(e0); return; }
      // 清空放在清單最底下，離「全部開啟」遠一點，不會按錯
      const clr = el('a', 'display:flex;align-items:center;justify-content:center;min-height:48px;color:' + C.red + ';font-weight:600;text-decoration:none;cursor:pointer', '清空清單'); clr.href = '#';
      confirm2(clr, '確定清空？', () => { forget(l); saveList([]); syncChunks('clear', l.map(x => [key(x.url), x.p])); closePanel(); toast('已清空，繼續找；之後同價不再列入'); });   // 清空後直接關清單，自動翻頁接著跑（2026-11-26 使用者要求）
      // 排序與分組：一排小按鈕，選了會記住
      const chips = el('div', 'display:flex;flex-wrap:wrap;gap:8px;padding:10px 16px;border-bottom:1px solid ' + C.line);
      const chip = (t, on, fn) => { const c = el('span', 'padding:5px 12px;border-radius:14px;font-size:13px;font-weight:600;cursor:pointer;background:' + (on ? C.ink : '#f2f2f7') + ';color:' + (on ? '#fff' : C.ink), t); press(c); c.onclick = () => { fn(); ls.set('cp30sort', pref); render(); }; chips.appendChild(c); };
      Object.entries(SORTBY).forEach(([k, [t]]) => chip(t, pref.by === k, () => pref.by = k));
      // 分組是開關不是排序：放右邊、長得像開關
      const gsw = el('span', 'margin-left:auto;display:flex;align-items:center;gap:8px;font-size:13px;font-weight:600;cursor:pointer');
      const tr = el('span', 'position:relative;display:inline-block;width:40px;height:24px;border-radius:12px;transition:background .2s;background:' + (pref.group ? '#34c759' : '#e5e5ea'));
      tr.appendChild(el('span', 'position:absolute;top:2px;left:' + (pref.group ? 18 : 2) + 'px;width:20px;height:20px;border-radius:10px;background:#fff;box-shadow:0 1px 3px rgba(0,0,0,.25)'));
      gsw.append('分組', tr);
      gsw.onclick = () => { pref.group = !pref.group; ls.set('cp30sort', pref); render(); };
      chips.style.alignItems = 'center'; chips.appendChild(gsw);
      pn.appendChild(chips);
      const rowOf = x => {
        const row = el('div', 'display:flex;align-items:center;gap:12px;padding:10px 12px 10px 16px;border-bottom:1px solid ' + C.line);
        const r = el('a', 'flex:1;min-width:0;display:flex;align-items:center;gap:12px;color:' + C.ink + ';text-decoration:none');
        r.href = x.url; r.target = '_blank';
        const pic = el('div', 'flex:none;width:52px;height:52px;border-radius:10px;background:#f2f2f7 center/contain no-repeat');
        if (x.img) pic.style.backgroundImage = 'url("' + x.img.replace(/"/g, '%22') + '")';
        const txt = el('div', 'flex:1;min-width:0');
        const top = el('div', 'display:flex;align-items:baseline;gap:8px');
        if (x.t && x.t > seenAt) { const d = el('span', 'flex:none;align-self:center;width:8px;height:8px;border-radius:4px;background:' + C.blue); d.title = '新找到的'; top.appendChild(d); }
        top.append(el('span', 'color:' + C.red + ';font-weight:700', (x.p / x.o * 10).toFixed(1) + ' 折'),
                   el('span', 'font-weight:700', '$' + x.p.toLocaleString()),
                   el('s', 'color:' + C.gray + ';font-size:12px', '$' + x.o.toLocaleString()));
        const nm = el('div', 'color:#3a3a3c;font-size:13px;overflow:hidden;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical', x.name);
        txt.append(top, nm);
        const u = unitOf(x.name, x.p);
        if (x.prev > x.p || u) {
          const sub = el('div', 'display:flex;gap:10px;font-size:12px;margin-top:2px');
          if (x.prev > x.p) sub.appendChild(el('span', 'color:#248a3d;font-weight:600', '比上次便宜 $' + (x.prev - x.p).toLocaleString()));
          if (u) sub.appendChild(el('span', 'color:' + C.gray, u));
          txt.appendChild(sub);
        }
        r.append(pic, txt);
        // 單樣刪除：一樣會記住不再列入；底下提示框可以「復原」
        const del = el('div', 'flex:none;width:44px;height:44px;border-radius:22px;display:flex;align-items:center;justify-content:center;color:' + C.gray + ';font-size:15px;cursor:pointer', '✕');
        press(del);
        del.title = '不要這樣';
        del.onclick = () => {
          const k = key(x.url);
          forget([x]); saveList(loadList().filter(y => key(y.url) !== k)); syncSend({ t: 'gone', x: [[k, x.p]] });
          render(); update();
          toast('已移除「' + (x.name.slice(0, 14) || '商品') + '」', '復原', () => {
            const g = loadGone(); delete g[k]; saveGone(g);
            const cur = loadList(); if (!cur.some(y => key(y.url) === k)) { cur.push(x); saveList(cur); }
            syncSend({ t: 'add', force: 1, x: [slim(x)] });
            if (panelKind() === 'list') render();
            update();
          });
        };
        row.append(r, del); return row;
      };
      if (!pref.group) { l.forEach(x => pn.appendChild(rowOf(x))); pn.appendChild(clr); return; }
      const order = kwList(), groups = new Map();
      l.forEach(x => { const g = x.kw || '其他'; if (!groups.has(g)) groups.set(g, []); groups.get(g).push(x); });
      [...groups.keys()].sort((a, b) => (order.indexOf(a) + 1 || 1e9) - (order.indexOf(b) + 1 || 1e9) || (a === '其他') - (b === '其他')).forEach(g => {
        pn.appendChild(el('div', 'padding:12px 16px 6px;font-weight:700;font-size:13px;color:' + C.gray + ';background:#fafafa;border-bottom:1px solid ' + C.line, g + '（' + groups.get(g).length + '）'));
        groups.get(g).forEach(x => pn.appendChild(rowOf(x)));
      });
      pn.appendChild(clr);
    });
    render();
    showPanel(pn);
  });
  listBtn.onclick = () => { if (ringEl) ring(false); showList(); }; queueBtn.onclick = showMulti; setBtn.onclick = showSet;

  f();
  new MutationObserver(f).observe(document.body, { childList: true, subtree: true });
  // 在酷澎搜尋框直接搜新的字時，網頁不會整頁重新載入，而是把畫面內容整個換掉（工具列也一起被清掉），
  // 腳本還以為是舊的字。所以：①工具列、小圓鈕、紅框被清掉就放回去 ②搜尋的字變了就重新整理一次，用新的字重來
  // （2026-11-25 使用者在 X200 Pro 搜「真皮」後工具列不見）
  setInterval(() => {
    if (!dock.isConnected) document.body.appendChild(dock);
    if (!mini.isConnected) document.body.appendChild(mini);
    if (ringEl && !ringEl.isConnected) document.body.appendChild(ringEl);
    const q = new URL(location.href).searchParams.get('q') || '';
    if (location.pathname.startsWith('/search') && q && q !== Q) { log('搜尋字變了：「' + Q + '」→「' + q + '」，重新整理'); location.reload(); }
  }, 1000);
  // 三邊同步：一開就收一次，之後每分鐘收一次
  if (syncOn) {
    // 1.40.4：一打開不再自己送整份排隊清單。12-28 iPhone 換分頁、資料不見後，把內建的 86 個字送出去，蓋掉使用者加的 42 個。
    // 以家裡那份為準（每小時發一次）；真的在這台改了字，setKw 會送
    // 1.36.0：每翻一頁都會重新載入，不能每次都收；離上次收超過 60 秒才收，之後每 2 分鐘收一次（ntfy 免費額度）
    const pollIfDue = () => { const last = ls.get('cp30pollAt', 0); if (Date.now() - last >= 60000) { ls.set('cp30pollAt', Date.now()); syncPoll(); } };
    setTimeout(pollIfDue, 1500); setInterval(pollIfDue, 120000);
    setTimeout(syncFlush, 3000); setInterval(syncFlush, 120000);   // 1.37.0：每 2 分鐘補送沒送到的
  }
  // 重新載入前開著哪個面板，就再打開（清單開著時自動翻頁也會繼續暫停）
  const reopen = { list: showList, multi: showMulti, set: showSet }[ss.get('cp30panel')];
  ss.set('cp30panel', null);
  if (reopen) reopen();
  if (ls.get('cp30ring', 0) && loadList().length) ring(true);
  update();
  // 手機休眠或切到別的 App 時 Firefox 會凍結網頁、翻頁卡住；回來時說一聲卡了多久（之後會自己接著翻）
  let beat = Date.now();
  setInterval(() => {
    const now = Date.now(), gap = now - beat; beat = now;
    if (gap > 30000 && (ss.get('cp30auto') || nextAt)) {
      const t = gap >= 60000 ? Math.round(gap / 60000) + ' 分鐘' : Math.round(gap / 1000) + ' 秒';
      toast('剛剛手機休眠或切到別的 App，翻頁卡了 ' + t + '，已繼續'); log('休眠／背景 ' + t);
    }
  }, 1000);
  if (startFx) gears();
  // 自動勾選「火箭速配」：篩選器常比腳本晚出現，每 0.5 秒找一次、最多找 15 秒；
  // 網址已有 filterType=rocket 或已勾選就不點，點了頁面會換成篩選後的結果
  // 1.36.4：以前找不到篩選按鈕時，會拿「第一個火箭圖示」外層的連結來點，但每個商品卡片上也有火箭圖示 → 點到商品、跳到商品頁就停了
  // （使用者：偶爾會跳到商品頁）。現在只找不在商品卡片裡的火箭圖示，而且不點連結
  const inProduct = el => !!(el.closest('a[href*="/vp/products/"], a[href*="/products/"], [class*="ProductUnit"], [class*="search-product"], #productList li, ul[id*="product"] li') || el.querySelector?.('a[href*="/vp/products/"], a[href*="/products/"]'));
  const rocketBtn = () => document.querySelector('[data-component-name="deliveryFilterOption-rocket"]') ||
    [...document.querySelectorAll('img[alt="rocket"]')].map(i => i.closest('label, button, li')).find(el => el && !inProduct(el)) || null;
  const rocketDone = () => !cfg.rocket || /[?&]filterType=[^&]*rocket/.test(location.search) ||
    rocketBtn()?.classList.contains('selected');
  const startAuto = () => { if (ss.get('cp30auto')) runAuto(); };
  const redirectSkip = ls.get('cp30redirectSkip', null);
  if (redirectSkip && redirectSkip.kw === Q && Date.now() - redirectSkip.t < 60000) {
    ls.set('cp30redirectSkip', null);
    markDone(Q);
    ss.set('cp30auto', null); ss.set('cp30next', null);
    if (ss.get('cp30chain')) { const next = pickNext(Q); if (next) { log('被導走兩次，跳過「' + Q + '」，接著搜「' + next + '」'); goKeyword(next); } }
    else if (ss.get('cp30run')) { const rest = queue(); while (rest.length && doneToday(rest[0])) rest.shift(); setQueue(rest.slice(1)); if (rest[0]) { log('被導走兩次，跳過「' + Q + '」，接著搜「' + rest[0] + '」'); goKeyword(rest[0]); } }
  }
  let lastClickEvent = null;
  const lastAutoClick = (where, node) => { try { ss.set('cp30lastAuto', JSON.stringify({ where, html: String(node?.outerHTML || '').slice(0, 120), t: Date.now() })); } catch (e) {} };
  document.addEventListener('click', e => {
    const target = e.target, a = target && target.closest && target.closest('a[href*="/vp/products/"], a[href*="/products/"]');
    lastClickEvent = { isTrusted: !!e.isTrusted, tag: target?.tagName || '', inProductLink: !!a, t: Date.now() };
    if (e.isTrusted && a && !a.closest('#cp30panel')) { try { localStorage.setItem('cp30leaveProduct', JSON.stringify({ t: Date.now(), href: a.href })); } catch (err) {} }
  }, true);
  // 1.37.7：SPA 不重新載入也要救回自動搜尋，攔截 history 導頁並以輪詢補漏。
  const autoSearching = () => !!(ss.get('cp30auto') || nextAt || ss.get('cp30chain'));
  let searchHref = location.href.split('#')[0], spaHandled = false, back1minT = 0;
  // 1.37.8：iPhone 停在別頁超過 1 分鐘就拉回搜尋頁（使用者：看商品不會超過 1 分鐘）
  const IOS_SPA = /iPhone|iPad/.test(navigator.userAgent);
  const back1minSpa = () => {
    if (!IOS_SPA) return;
    clearTimeout(back1minT);
    back1minT = setTimeout(() => {
      if (isSearchPagePath(location.pathname) || !autoSearching()) return;
      log('停在 ' + location.pathname + ' 超過 1 分鐘，拉回搜尋頁');
      location.replace(searchHref);
    }, 60000);
  };
  const checkSpaLeave = () => {
    if (isSearchPagePath(location.pathname)) {
      searchHref = location.href.split('#')[0]; spaHandled = false; clearTimeout(back1minT);
      // 1.38.1：自動搜時每 5 秒記一次「這台正在自動搜、搜尋頁網址」（商品頁救援用，抄本被清掉時的備案）
      if (autoSearching() && Date.now() - (ls.get('cp30alive', null)?.t || 0) > 5000) ls.set('cp30alive', { t: Date.now(), href: searchHref });
      return;
    }
    if (spaHandled) return;
    if (!autoSearching()) return;
    spaHandled = true;
    // 使用者自己用手指點了商品（5 秒內）才跳走的：是故意要看，不拉回去，只記一筆
    if (lastClickEvent && lastClickEvent.isTrusted && Date.now() - lastClickEvent.t < 5000) {
      log('手指點了商品才跳到 ' + location.pathname + (IOS_SPA ? '，1 分鐘後拉回搜尋頁' : '，不拉回搜尋頁'));
      back1minSpa();
      return;
    }
    const path = location.pathname, searched = Q || new URL(searchHref, location.origin).searchParams.get('q') || '';
    log('自動搜時網址被換到 ' + path + '（沒有重新載入）');
    try {
      const redirects = ls.get('cp30redirects', {}), now = Date.now();
      const recent = (redirects[searched] || []).filter(t => now - t < 10 * 60 * 1000); recent.push(now); redirects[searched] = recent;
      Object.keys(redirects).forEach(k => { redirects[k] = redirects[k].filter(t => now - t < 10 * 60 * 1000); if (!redirects[k].length) delete redirects[k]; });
      ls.set('cp30redirects', redirects);
      if (recent.length >= 2 && searched) {
        const done = ls.get('cp30done', {}), todayKey = today();
        Object.keys(done).forEach(k => { if (done[k] !== todayKey) delete done[k]; }); done[searched] = todayKey; ls.set('cp30done', done);
        ls.set('cp30redirectSkip', { kw: searched, t: now });
        log('搜尋「' + searched + '」10 分鐘內被導走 2 次，記為今天搜過並跳過');
      }
    } catch (e) {}
    if (diagQuota()) {
      try { fetch('https://ntfy.envs.net/cp30diag-20eab1aa4e0b6f99', { method: 'POST', keepalive: true, body: JSON.stringify({ d: ls.get('cp30dev', ''), v: VER, ev: 'spa_leave', path, lastClickEvent, auto: ss.get('cp30lastAuto'), search: searched }) }).catch(() => {}); } catch (e) {}
    }
    const box = document.createElement('div');
    box.textContent = '自動搜時跳到其他頁面，3 秒後回去接著搜';
    box.style.cssText = 'position:fixed;z-index:2147483647;left:50%;bottom:24px;transform:translateX(-50%);max-width:90vw;padding:11px 15px;border-radius:12px;background:rgba(28,28,30,.9);color:white;font:14px/1.4 sans-serif;text-align:center';
    (document.body || document.documentElement).appendChild(box);
    let cancelled = false, timer;
    const cancel = () => { if (cancelled) return; cancelled = true; clearTimeout(timer); box.remove(); back1minSpa(); };
    ['pointerdown', 'touchstart'].forEach(t => addEventListener(t, cancel, { once: true, capture: true, passive: true }));
    timer = setTimeout(() => { if (!cancelled) location.replace(searchHref); }, 3000);
  };
  const isSearchPagePath = path => /(?:^|\/)search(?:\/|$)/.test(path) || path.startsWith('/categories/');
  ['pushState', 'replaceState'].forEach(method => {
    const original = history[method];
    history[method] = function(...args) { const result = original.apply(this, args); checkSpaLeave(); return result; };
  });
  addEventListener('popstate', checkSpaLeave);
  // 1.38.4：自動搜時，網頁自己（不是手指點的）要跳到商品頁或別的網站，直接擋下（Navigation API，Safari 新版有），
  // 並回報要跳去哪、怎麼跳的；舊載入器在商品頁不會跑，跳過去就停住，所以要在搜尋頁這邊擋
  try {
    if (window.navigation && navigation.addEventListener) navigation.addEventListener('navigate', e => {
      try {
        if (!(ss.get('cp30auto') || nextAt || ss.get('cp30chain')) || e.hashChange || e.downloadRequest) return;
        const u = new URL(e.destination.url);
        const searchy = u.origin === location.origin && (/(?:^|\/)search(?:\/|$)/.test(u.pathname) || u.pathname.startsWith('/categories/'));
        if (searchy || e.userInitiated || !e.cancelable || e.navigationType === 'reload' || e.navigationType === 'traverse') return;
        e.preventDefault();
        const where = (u.origin === location.origin ? '' : u.host) + u.pathname.slice(0, 60);
        log('擋下網頁自己跳到 ' + where);
        const hk = new Date().toLocaleDateString('sv') + ' ' + new Date().getHours(), q = ls.get('cp30diagN', {});
        if (q.d !== hk) { q.d = hk; q.n = 0; }
        if ((q.n || 0) < 10) {
          q.n = (q.n || 0) + 1; ls.set('cp30diagN', q);
          net({ method: 'POST', url: 'https://ntfy.envs.net/' + DIAG, data: JSON.stringify({ d: DEV, m: MODEL, v: VER, lv: (document.documentElement.dataset.cp30lvs || LV), ev: 'nav_block', to: where, type: e.navigationType, kw: Q, page: +(ss.get('cp30count') || 0), vis: document.visibilityState }) });
        }
      } catch (er) {}
    });
  } catch (e) {}
  setInterval(checkSpaLeave, 1000);

  // 1.31.0：換字前休息中被重新載入（iPhone 常在背景重整分頁）→ 接著等、接著搜
  try {
    const nx = JSON.parse(ss.get('cp30next') || 'null');
    if (nx && nx.kw && !ss.get('cp30auto')) { log('重新載入後接著休息，之後搜「' + nx.kw + '」'); restGo(nx.kw, Math.max(nx.at, Date.now() + 5000)); }
  } catch (e) { ss.set('cp30next', null); }
  // 1.34.11：自動更新版抓 GitHub 會被快取 5 分鐘、拿到舊版。打開後用不重複的網址再查一次，有新版就存進載入器的快取（cp30code）、重新整理換上
  // 1.37.6：每小時查一次（原本同分頁只查一次，iPhone 分頁開一整晚就永遠拿不到新版）
  const checkUpd = () => {
    if (!window.__cp30loader || Date.now() - (+ss.get('cp30upd') || 0) < 55 * 60000) return;
    ss.set('cp30upd', String(Date.now()));
    const cmp = (a, b) => { const x = a.split('.').map(Number), y = b.split('.').map(Number); for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) - (y[i] || 0); return 0; };
    try {
      fetch('https://raw.githubusercontent.com/JJptt1980/userscripts/main/coupang-30pct.user.js?r=' + Date.now() + Math.random(), { cache: 'no-store' })
        .then(r => r.ok ? r.text() : '').then(code => {
          const v = (code.match(/@version\s+(\S+)/) || [])[1];
          if (!v || cmp(v, VER) <= 0 || !code.includes('==UserScript==')) return;
          try { localStorage.setItem('cp30code', code); localStorage.setItem('cp30newcode', code); } catch (e) {}
          log('有新版 ' + v + '，重新整理換上');
          if (!ss.get('cp30auto') || !pageDue) location.reload();   // 翻到一半就等這頁翻完（下次載入就是新版）
        }).catch(() => {});
    } catch (e) {}
  };
  checkUpd(); setInterval(checkUpd, 5 * 60000);
  // 1.36.4：自動搜的時候，網頁上的商品連結點一下先擋住（夜裡誤觸會跳到商品頁、搜尋就停了），3 秒內再點一次才打開；
  // 腳本自己的（非手指）點擊一律擋。清單裡的「找到的」商品不受影響（那是工具列自己的連結）
  let prodArm = { card: null, t: 0 };
  // 1.38.4：iPhone 自動搜時，任何會離開搜尋頁的連結（商品、廣告、開新分頁）一律不開：
  // 一開就換到別的分頁或別頁，搜尋分頁被丟到背景停住；舊載入器在商品頁也不會跑，沒辦法自己回來。要看商品先按停止，或用「酷澎清單」App
  const IOS_UA = /iPhone|iPad/.test(navigator.userAgent);
  document.addEventListener('click', e => {
    if (!IOS_UA || !(ss.get('cp30auto') || nextAt || ss.get('cp30chain'))) return;
    const t0 = e.target?.nodeType === 1 ? e.target : e.target?.parentElement;
    const a = t0?.closest?.('a[href]');
    if (!a || a.closest('#cp30panel') || /^(javascript:|#)/i.test(a.getAttribute('href') || '')) return;
    let u; try { u = new URL(a.href, location.href); } catch (er) { return; }
    const searchy = u.origin === location.origin && (/(?:^|\/)search(?:\/|$)/.test(u.pathname) || u.pathname.startsWith('/categories/'));
    if (searchy && (a.target || '_self') === '_self') return;
    e.preventDefault(); e.stopImmediatePropagation();
    if (!e.isTrusted) { log('擋下一個不是手指點的連結 ' + u.pathname.slice(0, 40)); return; }
    log('自動搜中擋下點擊 ' + u.pathname.slice(0, 40)); toast('自動搜尋中不開商品：要看請先按停止，或用「酷澎清單」App');
    const hk = new Date().toLocaleDateString('sv') + ' ' + new Date().getHours(), q = ls.get('cp30diagN', {});
    if (q.d !== hk) { q.d = hk; q.n = 0; }
    if ((q.n || 0) < 10) { q.n = (q.n || 0) + 1; ls.set('cp30diagN', q); net({ method: 'POST', url: 'https://ntfy.envs.net/' + DIAG, data: JSON.stringify({ d: DEV, m: MODEL, v: VER, lv: (document.documentElement.dataset.cp30lvs || LV), ev: 'tap_block', to: u.pathname.slice(0, 60), blank: a.target === '_blank', kw: Q }) }); }
  }, true);
  document.addEventListener('click', e => {
    const target = e.target?.nodeType === 1 ? e.target : e.target?.parentElement;
    const a = target?.closest?.('a[href*="/vp/products/"], a[href*="/products/"]');
    if ((!a && !(target && inProduct(target))) || target?.closest('#cp30panel') || !(ss.get('cp30auto') || nextAt || ss.get('cp30chain'))) return;
    const card = a || target.closest('[class*="ProductUnit"], [class*="search-product"], #productList li, ul[id*="product"] li') || target;
    if (!e.isTrusted) { e.preventDefault(); e.stopPropagation(); log('擋下一個不是手指點的商品卡片'); return; }
    if (prodArm.card === card && Date.now() - prodArm.t < 3000) return;   // 同卡片第二下：照常打開
    e.preventDefault(); e.stopPropagation();
    prodArm = { card, t: Date.now() };
    log('擋下一次商品卡片點擊（自動搜中）'); toast('翻頁中，再點一次才打開這個商品');
  }, true);
  // 1.37.2 心跳：每 5 分鐘送一筆 {t:'hb'} 給統一發送者（notifier），某台 15 分鐘沒動靜它會發 Telegram 說是哪台停了。
  // 送到雙主機、不進待送清單（晚到的心跳沒意義）。同一台多個分頁只有一個在送（看 localStorage 的時間）
  const hbState = () => restUntil > Date.now() || (nextAt && cool().until > Date.now()) ? '被擋，休息中' : ss.get('cp30auto') ? '翻頁中' : nextAt ? '換字休息' : ss.get('cp30chain') ? '接著搜（等待）' : '停止';
  // 1.39.13（12-20 查 Lalo 被擋）：心跳附上這頁有沒有登入（1 登入、0 沒登入、-1 看不出來）、商品數、有沒有下一頁；只看按鈕，不讀帳號
  const loginState = () => {
    try {
      const has = (re, sel) => !!document.querySelector(sel) || [...document.querySelectorAll('a, button')].some(e => re.test(e.textContent.trim()));
      return has(/^登出$/, 'a[href*="logout"]') ? 1 : has(/^(登入|登入\/註冊)$/, 'a[href*="login"]') ? 0 : -1;
    } catch (e) { return -1; }
  };
  const beatHb = () => {
    if (!syncOn) return;
    const last = ls.get('cp30hbAt', 0); if (Date.now() - last < 4.5 * 60000) return;
    ls.set('cp30hbAt', Date.now());
    const body = JSON.stringify({ t: 'hb', d: DEV, m: MODEL, v: VER, lv: (document.documentElement.dataset.cp30lvs || LV), state: hbState(), fr: window.__cp30framed ? 1 : 0, kw: Q || nextKw || '', li: loginState(), pc: document.querySelectorAll('a[href*="/products/"]').length, pk: document.querySelectorAll('a[data-cp30]').length, nx: nextLink() ? 1 : 0, kn: kwLines().length, id: DEV + '-hb-' + Date.now().toString(36) });
    HOSTS.forEach(h => post(h + '/' + SYNC, body, () => {}));
  };
  setTimeout(beatHb, 5000); setInterval(beatHb, 60000);
  // 1.40.0：現況抄本給「雙向溝通」回答用（最外層讀這份）；最後成功＝最後一次有頁面讀得出商品價格
  let okPage = false; const pageAt = Date.now();
  const stSave = () => {
    const nx = restUntil > Date.now() ? restUntil : nextAt ? Math.max(nextAt, cool().until || 0) : 0;   // nx 休息到幾點；pl 這頁幾點打開的（看得出有沒有真的動）
    ls.set('cp30st', { t: Date.now(), v: VER, st: held() ? '停住中（原本：' + hbState() + '）' : hbState(), hd: holdUntil, nx, pl: pageAt });
    if (!okPage && document.querySelector('a[data-cp30]')) { okPage = true; ls.set('cp30okAt', Date.now()); }
  };
  holdSt = stSave; setTimeout(stSave, 1000); setInterval(stSave, 4000);
  // 1.37.5 停止太久自動接著搜；被擋休息不計，手動停止兩小時內尊重使用者選擇。
  let stoppedSince = 0;
  setInterval(() => {
    const now = Date.now();
    if (!DEV.startsWith('phone-') || hbState() !== '停止' || restUntil > now) { stoppedSince = 0; ls.set('cp30idleSince', null); return; }   // 只在手機：電腦上使用者自己逛酷澎不搶
    if (!stoppedSince) stoppedSince = +(ls.get('cp30idleSince', 0)) || now;
    ls.set('cp30idleSince', stoppedSince);
    if (now - stoppedSince < 15 * 60000 || !kwList().length || ss.get('cp30auto') || nextAt || restUntil > now) return;
    const stop = ls.get('cp30stop', null);
    if (stop && stop.m === '你按了停止' && now - (+stop.t || now) < 2 * 60 * 60000) return;
    const kw = pickNext(Q);
    if (!kw) return;
    stoppedSince = 0; ls.set('cp30idleSince', null); ss.set('cp30chain', '1');
    log('停止太久，自動接著搜「' + kw + '」'); diag('autoresume');
    restGo(kw, now + Math.round((30 + Math.random() * 60) * 1000));
  }, 60000);
  // 1.34.10：「自動接著搜」本來開著（沒按停止）、重新整理後卻什麼都沒在跑 → 5 秒後自己接著搜（使用者：兩台都停著）
  if (ss.get('cp30chain') && !ss.get('cp30auto') && !nextAt && !autoStart) {
    const k = pickNext(Q);
    if (k) { log('重新整理後自動接著搜「' + k + '」'); restGo(k, Date.now() + 5000); }
  } else if (/cp30go/.test(location.hash) && DEV.startsWith('phone-') && !ss.get('cp30auto') && !nextAt && !autoStart) {
    // 1.39.3（12-08 使用者：老婆那支停在出錯頁，回上一頁就好）：iPhone 捷徑定時打開「搜尋網址#cp30go」，
    //   新開的頁一載入就接著搜，不用等「停止 15 分鐘」；你自己按停止的 2 小時內照樣不動。
    const stop = ls.get('cp30stop', null);
    if (!(stop && stop.m === '你按了停止' && Date.now() - (+stop.t || 0) < 2 * 60 * 60000)) {
      const k = pickNext(Q);
      if (k) { ss.set('cp30chain', '1'); log('捷徑打開，自動接著搜「' + k + '」'); setTimeout(() => diag('shortcut_go'), 0); restGo(k, Date.now() + 5000); }
    }
  }
  // 1.31.0 看門狗：翻頁中超過預定時間 90 秒還沒動（程式出錯斷掉、被凍結後沒接上），就重新整理這頁，從原本進度接著翻。
  // 剛從休眠回來的那一下不算（計時器正要接著跑）；清單開著、被擋休息中也不算。
  let wdWake = Date.now(), wdBeat = Date.now();
  setInterval(() => {
    const now = Date.now();
    if (now - wdBeat > 30000) wdWake = now;   // 剛醒來
    wdBeat = now;
    if (!ss.get('cp30auto') || !pageDue || restUntil > now || held() || panelKind() === 'list' || document.visibilityState !== 'visible') return;
    if (now - wdWake < 60000) return;
    if (now > pageDue + 90000) { log('看門狗：翻頁卡住 ' + Math.round((now - pageDue) / 1000) + ' 秒，重新整理接著翻'); pageDue = 0; location.reload(); }
  }, 5000);
  // 1.32.0：狀態抄本（見開頭 cp30snap）每 10 秒存一次；離開頁面、切到背景時也馬上存
  snapSave(); setInterval(snapSave, 10000);
  addEventListener('pagehide', snapSave);
  const saveProductDiag = () => {
    if (!(ss.get('cp30auto') || nextAt || ss.get('cp30chain'))) return;
    try { ss.set('cp30productDiag', JSON.stringify({ state: hbState(), click: lastClickEvent, auto: JSON.parse(ss.get('cp30lastAuto') || 'null'), ref: document.referrer, t: Date.now() })); } catch (e) {}
  };
  addEventListener('pagehide', saveProductDiag);
  addEventListener('beforeunload', saveProductDiag);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') snapSave(); });
  if (snapRestored || ss.get('cp30rs')) { ss.set('cp30rs', null); log('分頁被系統回收過，從抄本接著搜'); toast('剛剛分頁被手機回收，已接著搜（要停請按停止）'); }
  // 1.32.0：Safari 從「上一頁快取」還原整頁時計時器可能不會接上，重新整理一次讓翻頁接著跑
  addEventListener('pageshow', e => { if (e.persisted && (ss.get('cp30auto') || nextAt)) { log('從上一頁快取還原，重新整理接著翻'); location.reload(); } });
  // 1.31.0 手機：翻頁或休息中，清單開著超過 1 分鐘沒碰就自己關，繼續翻（避免誤觸紅框打開清單後一直暫停）
  if (coarse) {
    let touched = Date.now();
    ['pointerdown', 'touchstart', 'scroll', 'keydown'].forEach(t => document.addEventListener(t, () => { touched = Date.now(); }, { passive: true, capture: true }));
    setInterval(() => {
      if (panelKind() === 'list' && (ss.get('cp30auto') || nextAt) && Date.now() - touched > 60000) { closePanel(); toast('清單 1 分鐘沒動，已收起並繼續翻'); }
    }, 5000);
  }
  // 1.34.3 診斷：每分鐘回報一次這台的狀態到診斷頻道（不含搜尋字、清單、同步頻道），讓 Mac 不用看手機畫面就知道哪裡停了
  const DIAG = 'cp30diag-20eab1aa4e0b6f99';
  const diagX = (ev, extra) => { diag.extra = extra; try { diag(ev); } finally { diag.extra = null; } };
  const diag = ev => {
    if (!diagQuota()) return;
    try {
      const st = ls.get('cp30stop', null);
      const body = { d: DEV, m: MODEL, v: VER, lv: (document.documentElement.dataset.cp30lvs || LV), ev, sync: syncOn, loader: !!window.__cp30loader, fr: window.__cp30framed ? 1 : 0, vis: document.visibilityState,
        auto: !!ss.get('cp30auto'), chain: !!ss.get('cp30chain'), next: nextAt ? Math.round((nextAt - Date.now()) / 1000) : 0,
        page: +(ss.get('cp30count') || 0), stop: st ? [Math.round((Date.now() - st.t) / 60000), String(st.m).replace(/「[^」]*」/g, '「…」')] : null,
        log: ls.get('cp30log', []).slice(-6).map(([t, m]) => [Math.round((Date.now() - t) / 1000), String(m).replace(/「[^」]*」/g, '「…」').slice(0, 60)]),
        ua: (navigator.userAgent.match(/(iPhone|iPad|Android|Macintosh)[^;)]*/) || [''])[0].slice(0, 30) };
      if (diag.extra) Object.assign(body, diag.extra);
      net({ method: 'POST', url: 'https://ntfy.envs.net/' + DIAG, data: JSON.stringify(body) });
    } catch (e) {}
  };
  // 1.36.0：平常 15 分鐘報一次平安（不是每頁、每分鐘），停下來和出錯時另外馬上報
  // 1.36.2 每日紀錄摘要：一天送一次（1 則），把最近的翻頁紀錄裡「停止、休眠／背景、出錯、開始、重新載入」整理起來，查整晚為什麼停
  try {
    const dayKey = 'cp30sumDay', d0 = today();
    if (ls.get(dayKey, '') !== d0) {
      setTimeout(() => {
        try {
          const keep = /停止|休眠|背景|出錯|錯誤|開始|重新|接著|卡住|被擋|看門狗|回收|快取|畫面|暫停|亮著|擋下/;
          const rows = ls.get('cp30log', []).filter(([, m]) => keep.test(m)).slice(-60)
            .map(([t, m]) => new Date(t).toTimeString().slice(0, 5) + ' ' + String(m).replace(/「[^」]*」/g, '「…」').slice(0, 40));
          if (!diagQuota()) return;
          net({ method: 'POST', url: 'https://ntfy.envs.net/' + DIAG, data: JSON.stringify({ d: DEV, m: MODEL, v: VER, ev: 'summary', rows }).slice(0, 3900) });
          ls.set(dayKey, d0);
        } catch (e) {}
      }, 8000);
    }
  } catch (e) {}
  // 1.38.10 停擺回報：12-06 老婆 14:58、Lalo 15:56 換字後都整整停 2～3 小時、什麼回報都沒有，18:30 才一起恢復。
  //          頁面一回來就翻自己的紀錄，找出「兩筆紀錄隔超過 10 分鐘」的空檔，把空檔前後的紀錄（含時間）送到診斷頻道，每個空檔只送一次
  try {
    setTimeout(() => {
      try {
        const L = ls.get('cp30log', []), sent = ls.get('cp30gapSent', 0), now = Date.now();
        for (let i = 1; i < L.length; i++) {
          const a = L[i - 1][0], b = L[i][0];
          if (b - a < 10 * 60000 || b <= sent || now - b > 24 * 3600000) continue;
          const fmt = ([t, m]) => new Date(t).toTimeString().slice(0, 8) + ' ' + String(m).replace(/「[^」]*」/g, '「…」').slice(0, 50);
          const rows = L.slice(Math.max(0, i - 8), i + 4).map(fmt);
          if (!diagQuota()) return;
          net({ method: 'POST', url: 'https://ntfy.envs.net/' + DIAG, data: JSON.stringify({ d: DEV, m: MODEL, v: VER, ev: 'gap', min: Math.round((b - a) / 60000), from: fmt(L[i - 1]).slice(0, 8), rows }).slice(0, 3900) });
          ls.set('cp30gapSent', b);
        }
      } catch (e) {}
    }, 12000);
  } catch (e) {}
  // 1.36.1：不再定時報平安（每天 250 則的額度要留給同步），只在停下來、出錯時報
  if (rocketDone()) startAuto();
  else {
    let tries = 0;
    const t = setInterval(() => {
      tries++;
      const lb = rocketBtn();
      if (rocketDone() || (lb && (lastAutoClick('lb.click', lb), lb.click(), true))) {
        clearInterval(t);
        setTimeout(startAuto, lb ? 3000 : 0);   // 勾了就等篩選結果出來再開始翻
      } else if (tries >= 6 && location.pathname.startsWith('/search')) {
        // 新版搜尋頁的篩選器寫法不同、找不到按鈕：3 秒後改在網址加 filterType=rocket 重開一次
        // 同一個搜尋字只試一次，避免酷澎不認這個參數時一直重新載入
        clearInterval(t);
        const k = 'cp30rk|' + new URL(location.href).searchParams.get('q');
        if (ss.get(k)) { startAuto(); return; }
        ss.set(k, '1');
        const u = new URL(location.href); u.searchParams.set('filterType', 'rocket'); u.searchParams.delete('page');
        location.replace(u.href);
      } else if (tries >= 30) { clearInterval(t); startAuto(); }   // 分類頁 15 秒都找不到篩選器就照常翻
    }, 500);
  }
  // ================= 返回防誤觸（手機） =================
  // 使用者要「邊緣往內滑怎麼滑都不會跳出 Firefox，要離開就從底部上滑」。
  // 從捷徑或別的 App 開的分頁沒有上一頁時，返回會讓 Firefox 直接關掉分頁、跳回桌面，正在翻的頁面就不見了。
  // 做法：碰過畫面後多墊一筆上一頁。滑返回落到墊底那筆時就停在原地、跳提示，永遠不會跳出去。
  // （不帶回上一頁：酷澎自己會多推一筆看不到的上一頁，帶回去會掉進那筆，下一次滑就跳出去了。
  //   商品是在新分頁開的，商品頁滑返回 Firefox 會關掉那個分頁、回到搜尋頁，不受影響。）
  // Firefox 使用者按返回時會跳過沒碰過的那幾筆，所以等使用者碰過畫面才墊。
  // 網頁的 state 先轉成文字再複製（腳本和網頁不同沙盒，直接混用物件會出錯）。
  if (coarse) {
    const mark = st => (st && typeof st === 'object' && st.cp30g) || 0;   // 1＝墊底那筆、2＝上面那筆
    const copy = st => { try { return JSON.stringify(st ?? null); } catch (e) { return 'null'; } };
    const push = orig => history.pushState({ cp30g: 2, orig }, '', location.href);
    let armed = !!mark(history.state);
    const arm = () => {
      if (armed) return;
      armed = true;
      const orig = copy(history.state);
      history.replaceState({ cp30g: 1, orig }, '', location.href);
      push(orig);
    };
    addEventListener('touchend', () => { if (!armed) setTimeout(arm, 300); }, { capture: true, passive: true });
    addEventListener('popstate', e => {
      if (mark(e.state) !== 1) return;
      e.stopImmediatePropagation();
      push(history.state.orig);
      toast('已是第一頁，要離開請從底部上滑');
    }, true);
  }

  // ================= 自動翻頁時螢幕保持亮著（手機） =================
  // 螢幕一關 Firefox 就把網頁凍結、翻頁會停，所以翻頁中要求螢幕不自動關；停了就放開。自己按電源鍵還是會停。
  // 1.31.0：手機不能保持螢幕亮著（iPhone Safari 常這樣）就提醒一次：螢幕自動鎖定後網頁會被暫停
  let wlWarned = false;
  // 1.36.3：記下「畫面被關掉／切到背景、回來」，查整晚為什麼停（Lalo 00:46 之後整個網頁沒再跑）
  document.addEventListener('visibilitychange', () => { if (ss.get('cp30auto') || nextAt || ss.get('cp30chain')) log(document.visibilityState === 'hidden' ? '畫面關掉或切到背景' : '畫面回來了'); });
  addEventListener('pagehide', e => { if (ss.get('cp30auto') || nextAt || ss.get('cp30chain')) log('網頁被暫停' + (e.persisted ? '（保留）' : '（關掉）')); });
  let wlLogged = false;
  const wlWarn = () => {
    if (!wlLogged) { wlLogged = true; log('螢幕保持亮著失敗'); }
    if (wlWarned || !coarse) return; wlWarned = true;
    toast('這台不能讓螢幕保持亮著，鎖螢幕翻頁就會停；請到「設定 → 螢幕顯示與亮度 → 自動鎖定」改成「永不」，並接上充電');
  };
  if (!navigator.wakeLock) setInterval(() => { if (ss.get('cp30auto') || nextAt) wlWarn(); }, 3000);
  if (navigator.wakeLock) {
    let lock = null, asking = false;
    const want = () => !!ss.get('cp30auto') || nextAt > Date.now() || restUntil > Date.now();   // 翻頁中、換字前休息中都算
    const sync = async () => {
      if (want() && document.visibilityState === 'visible') {
        if (lock || asking) return;
        asking = true;
        try { lock = await navigator.wakeLock.request('screen'); lock.addEventListener('release', () => { lock = null; }); } catch (e) { wlWarn(); }
        asking = false;
      } else if (lock && !want()) { const l = lock; lock = null; try { await l.release(); } catch (e) {} }
    };
    document.addEventListener('visibilitychange', sync);
    setInterval(sync, 2000); sync();
  }
  } catch (e) {
    EARLY('crash', e && (e.stack || e));
    try { localStorage.setItem('cp30err', JSON.stringify({ m: '搜尋程式一啟動就當掉', t: Date.now() })); } catch (er) {}
    // 1.39.16（12-22 演練「腳本改壞」）：一啟動就當掉時，平常的「檢查新版」也跟著死，GitHub 上退回好的版本手機也不會換。
    //   這裡每 5 分鐘自己抓一次，跟現在這份不一樣就存起來、重新整理換上。
    try {
      if (window.__cp30loader) {
        const mine = localStorage.getItem('cp30code');
        setInterval(() => fetch('https://raw.githubusercontent.com/JJptt1980/userscripts/main/coupang-30pct.user.js?r=' + Date.now(), { cache: 'no-store' })
          .then(r => r.ok ? r.text() : '').then(c => {
            if (!c.includes('==UserScript==') || c === mine) return;
            localStorage.setItem('cp30code', c); localStorage.setItem('cp30newcode', c);
            (window.__cp30framed ? window.top : window).location.reload();
          }).catch(() => {}), 5 * 60000);
      }
    } catch (er) {}
    throw e;
  }
})();
