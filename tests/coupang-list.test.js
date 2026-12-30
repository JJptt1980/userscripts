// 12-22：清單網頁上線前先實際「畫」一次。12-21 改壞一行（+ 被蓋進註解），語法檢查照過，清單一有東西畫面就停住。
// 用假的瀏覽器環境跑 coupang-list/index.html 的程式，餵各種商品（酷澎、LINE 社群、PTT 限免、沒圖、沒價格、有建議價），
// 每一樣都要畫成卡片、不能出現「顯示不完整」；再故意弄壞一樣，確認其他照常、上面會寫出錯。
// 執行：node tests/coupang-list.test.js（git pre-commit 會自動跑）
const fs = require('fs'), path = require('path'), vm = require('vm');
// PAGE=檔案：測別的版本（例如 GitHub 上線中的那份）；GUARD=1：只測「每一樣都畫得出來」（上線巡邏用，舊版沒有 card() 也能測）
const html = fs.readFileSync(process.env.PAGE || path.join(__dirname, '..', 'coupang-list', 'index.html'), 'utf8');
const code = [...html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)].map(m => m[1]).join('\n');

const now = Date.now() / 1000;
const ITEMS = [
  { k: 'https://www.tw.coupang.com/vp/products/123', name: '酷澎商品', p: 300, o: 1000, img: 'https://x/a.jpg', kw: '耳機', who: 'mac', t: now - 60, score: 4 },
  { k: '456', name: '只有編號的商品', p: 99, o: 500, kw: 'SSD', who: 'phone-59wnpb', t: now - 3600 },
  { k: 'https://coupa.ng/abc', name: 'LINE 社群分享', kw: 'LINE 群', who: 'LINE 群', t: now - 90000, tip: '$168', note: '7元/罐', pimg: 'https://x/p.jpg', pe: now + 3600 },
  { k: 'https://www.ptt.cc/bbs/Steam/M.1.A.1.html', name: '[限免] 遊戲 (Epic)', kw: 'Steam 限免', who: 'PTT Steam', t: now - 200, p: null, o: null },
  { k: 'https://s.shopee.tw/x', name: '蝦皮 <b>怪字</b> "引號"', kw: '', who: '', t: now - 10, ln: 1 },
];

function run(src, items, extra) {
  const els = {};
  const el = id => els[id] || (els[id] = { id, innerHTML: '', textContent: '', className: '', hidden: false, value: '', style: {}, dataset: {},
    addEventListener() {}, querySelectorAll: () => [], closest: () => null, focus() {}, open: false });
  const store = { cpl_t: JSON.stringify('testtopic12345'), cpl_snap: JSON.stringify({ ts: Math.round(now), items }) };
  const ctx = {
    console, Date, Math, JSON, String, Number, Object, Array, RegExp, Promise, Set, Map, encodeURIComponent, parseInt, isNaN,
    location: { hash: '', href: 'https://jjptt1980.github.io/userscripts/coupang-list/', search: '' },
    localStorage: { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: k => { delete store[k]; } },
    document: { getElementById: el, querySelectorAll: () => [], querySelector: () => null, addEventListener() {}, hidden: false, createElement: () => el('x' + Math.random()) },
    history: { state: null, pushState() {}, back() {} }, navigator: { userAgent: 'test' }, fetch: () => Promise.reject(new Error('離線測試')),
    setTimeout: () => 0, clearTimeout() {}, setInterval: () => 0, clearInterval() {}, addEventListener() {}, matchMedia: () => ({ matches: false }),
    scrollY: 0, innerHeight: 800,
  };
  ctx.window = ctx;
  Object.assign(ctx, extra || {});
  vm.createContext(ctx);
  vm.runInContext(src, ctx, { filename: 'coupang-list/index.html' });
  return { ctx, list: () => el('list').innerHTML, info: () => el('itxt').textContent, get: () => ({ list: el('list').innerHTML, info: el('itxt').textContent }) };
}

let fail = 0;
const check = (ok, msg) => { console.log((ok ? '✅ ' : '❌ ') + msg); if (!ok) fail++; };

const a = run(code, ITEMS).get();
const cards = (a.list.match(/<div class="c">/g) || []).length;
check(cards === ITEMS.length, `每一樣都畫成卡片（${cards}/${ITEMS.length}）`);
check(!a.list.includes('顯示不完整') && !a.info.includes('⚠️'), '沒有任何一樣出錯');
if (process.env.GUARD) { console.log(fail ? `\n${fail} 項沒過` : '\n全部通過'); process.exit(fail ? 1 : 0); }
check(a.list.includes('PTT Steam 板限免'), 'PTT 限免寫「PTT Steam 板限免」');
check(a.list.includes('LINE 社群・') && a.list.includes('圖上價 <b>$168</b>') && a.list.includes('7元/罐'), 'LINE 社群連結和圖片價有顯示');
check(a.list.includes('3.0 折') && a.list.includes('看原圖'), '酷澎折數、原圖按鈕有顯示');
check(!a.list.includes('<b>怪字</b>'), '商品名稱裡的 HTML 有被擋掉');

const two = (tip, p2) => run(code, [{ k: 'https://coupa.ng/z', name: '兩個價格', kw: 'LINE 群', who: 'LINE 群', t: now, tip, p2 }]).get().list;
check(two('券後價 $1,297', 1480).includes('圖上價 <b>$1,297</b> 便宜 $183') && two('$90', 80).includes('連結價 <b>$80</b> 便宜 $10') && two('$90', 90).includes('兩邊同價 <b>$90</b>') && two('', 90).includes('連結價 <b>$90</b>'), '圖片價和連結價都寫、標出便宜的');
const ruleHtml = (rule) => { const els = run(code, ITEMS, { CPL: { list: () => JSON.stringify({ t: 'list', items: ITEMS, rule }), gone() {} } }); return els.ctx.document.getElementById('rrows').innerHTML; };
check(/4 分以上自動傳，每小時最多 5 則；滿了只傳 5 分以上/.test(ruleHtml({ line_min: 4, line_max_h: 5, line_over: 5, line_hour: 2 })) && /不限則數/.test(ruleHtml({ line_min: 3, line_max_h: 0, line_over: 5, line_hour: 0 })), '傳 LINE 規則照 Mac 回報的顯示');

check(run(code, [{ k: 'https://coupa.ng/n', name: '沒商品圖', kw: 'LINE 群', who: 'LINE 群', t: now, th: 'data:image/jpeg;base64,AA' }]).get().list.includes('src="data:image/jpeg;base64,AA"'), '讀不到商品圖時用版主的圖');
const told = [], cl = run(code, ITEMS, { CPL: { list: () => JSON.stringify({ t: 'list', items: ITEMS }), gone() {}, shown: n => told.push(n) } });
vm.runInContext('clearAll(snap.items)', cl.ctx);
check(told[0] === 0, '按全部清掉：當下就告訴 App 剩 0 樣（小工具馬上變 0）');

const broken = code.replace('function card(x) {', "function card(x) { if (x.boom) throw new Error('boom');");
const b = run(broken, [...ITEMS, { k: 'https://x/boom', name: '壞掉的一樣', boom: 1, t: now }]).get();
check((b.list.match(/<div class="c">/g) || []).length === ITEMS.length + 1, '弄壞一樣：其他照常顯示');
check(b.list.includes('壞掉的一樣') && b.list.includes('顯示不完整'), '弄壞一樣：那一樣換成簡單一行、還能略過');
check(b.info.includes('⚠️'), '弄壞一樣：上面寫出錯了');

// 12-22 Mac 版 App：清單跟本機拿（舊快取 5 樣、本機只剩 1 樣 → 畫面要是 1 樣），略過要交給本機刪
(async () => {
  const asked = [];
  const cplmac = { postMessage: async m => { asked.push(m); return m.op === 'list' ? JSON.stringify({ items: [ITEMS[0]] }) : '{"ok":true}'; } };
  const c = run(code, ITEMS, { webkit: { messageHandlers: { cplmac } } });
  for (let i = 0; i < 20; i++) await new Promise(r => setImmediate(r));
  const n = (c.list().match(/<div class="c">/g) || []).length;
  check(n === 1 && asked.some(m => m.op === 'list'), `Mac 版：畫面跟本機清單一樣（${n} 樣）`);
  // 12-30「點進去一直轉」：三台裡一台永遠不回，先回來的那台要馬上畫；而且先只抓最近的，不整包重抓
  const urls = [], ts = Math.round(now) + 5;
  const msg = (o) => JSON.stringify({ event: 'message', time: ts, message: JSON.stringify(o) });
  const body = [msg({ t: 'snap', ts, i: 1, c: 2, x: [ITEMS[1]] }), msg({ t: 'snap', ts, i: 0, c: 2, x: [ITEMS[0]] })].join('\n');
  const slow = { AbortController, fetch: u => { urls.push(u); return u.includes('hostux') ? new Promise(() => {}) : u.includes('-list') ? Promise.resolve({ ok: true, text: async () => body }) : Promise.reject(new Error('x')); } };
  const d = run(code, ITEMS, slow);
  for (let i = 0; i < 40; i++) await new Promise(r => setImmediate(r));
  const dn = (d.list().match(/<div class="c">/g) || []).length;
  check(dn === 2, `一台不回話：不用等它，新清單照樣出來（${dn}/2 樣）`);
  check(urls.filter(u => u.includes('-list')).every(u => /since=10m/.test(u)), '先只抓最近 10 分鐘，不整包重抓');
  // 開著時：Mac 貼出新清單，馬上進來；較舊的不能蓋掉新的
  const es = []; class ES { constructor(u) { this.u = u; es.push(this); } close() {} }
  const f = run(code, ITEMS, { ...slow, EventSource: ES });
  for (let i = 0; i < 40; i++) await new Promise(r => setImmediate(r));
  es[0].onmessage({ data: msg({ t: 'snap', ts: ts + 9, i: 0, c: 1, x: [ITEMS[2]] }) });
  const f1 = (f.list().match(/<div class="c">/g) || []).length;
  es[1].onmessage({ data: msg({ t: 'snap', ts: ts + 1, i: 0, c: 1, x: ITEMS }) });
  const f2 = (f.list().match(/<div class="c">/g) || []).length;
  check(f1 === 1 && f2 === 1, '開著時新清單馬上進來，晚到的舊清單不會蓋回去');
  // 12-30「我 mac 清掉了，手機還在」：App 直接連著 Mac 時，清單以 Mac 為準，晚到的轉信站清單不能把清掉的放回來
  let now2 = [ITEMS[0], ITEMS[1]]; const del = [], es2 = []; class ES2 { constructor() { es2.push(this); } close() {} }
  const cpl = { list: () => now2 && JSON.stringify({ t: 'list', ts: Date.now(), items: now2 }) || '', gone: k => del.push(k), version: () => '1', update() {} };
  const h = run(code, ITEMS, { ...slow, EventSource: ES2, CPL: cpl, setInterval: () => 0 });
  const cnt = x => (x.list().match(/<div class="c">/g) || []).length;
  check(cnt(h) === 2, `App 直連：一打開就是 Mac 的清單（${cnt(h)}/2 樣）`);
  now2 = []; h.ctx.cplDirect();
  check(cnt(h) === 0, 'App 直連：Mac 清掉，畫面馬上清空');
  es2[0].onmessage({ data: msg({ t: 'snap', ts: ts + 99, i: 0, c: 1, x: ITEMS }) });
  check(cnt(h) === 0, 'App 直連：晚到的轉信站舊清單不會放回來');
  // 壓縮過、拆兩則、順序顛倒也要解得開；排隊的字一起到
  const z = require('zlib').gzipSync(JSON.stringify({ x: ITEMS, q: '甲\n乙' })).toString('base64'), half = z.length >> 1;
  const zs = [msg({ t: 'snapz', ts, i: 1, c: 2, z: z.slice(half) }), msg({ t: 'snapz', ts, i: 0, c: 2, z: z.slice(0, half) })].join('\n');
  const web = { atob, Blob, Response, DecompressionStream, Uint8Array };
  const y = run(code, [], { ...slow, ...web, fetch: u => u.includes('-list') ? Promise.resolve({ ok: true, text: async () => zs }) : Promise.reject(new Error('x')) });
  await new Promise(r => setTimeout(r, 300));
  check(cnt(y) === ITEMS.length && /2 字/.test(y.ctx.document.getElementById('qsum').textContent), `壓縮的清單解得開（${cnt(y)}/${ITEMS.length} 樣），排隊的字也到`);
  now2 = null; es2[0].onmessage({ data: msg({ t: 'snap', ts: ts + 999, i: 0, c: 1, x: [ITEMS[2]] }) });
  check(cnt(h) === 1, 'Mac 連不上：自動改用轉信站');
  console.log(fail ? `\n${fail} 項沒過` : '\n全部通過');
  process.exit(fail ? 1 : 0);
})();
