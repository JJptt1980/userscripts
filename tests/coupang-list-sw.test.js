// 清單網頁存在手機裡（coupang-list/sw.js）：網路卡住也要馬上有畫面、背景換新版、壞掉的回應不能蓋掉好的。
// 執行：node tests/coupang-list-sw.test.js
const fs = require('fs'), path = require('path'), vm = require('vm');
const src = fs.readFileSync(path.join(__dirname, '..', 'coupang-list', 'sw.js'), 'utf8');
const base = 'https://jjptt1980.github.io/userscripts/coupang-list/';
let net, store = {}, on = {}, fail = 0;
const res = (b, ok = true) => ({ b, ok, clone() { return res(b, ok); }, text: async () => b });
const cache = { match: async k => store[k], put: async (k, r) => { store[k] = r; } };
const self = { location: new URL(base + 'sw.js'), addEventListener: (n, f) => { on[n] = f; }, skipWaiting() {}, clients: { claim: async () => {}, get: async () => cl, matchAll: async () => [cl] } };
vm.runInNewContext(src, { self, URL, Promise, fetch: (...a) => net(...a), caches: { open: async () => cache, keys: async () => [], delete: async () => {} } });
const cl = { url: base + '#t=x', n: 0, navigate: async () => { cl.n++; } };
const tick = () => new Promise(r => setTimeout(r, 20));
async function ask(url) {
  let p = null; const w = [];
  on.fetch({ request: { url, method: 'GET' }, respondWith: x => { p = x; }, waitUntil: x => w.push(x) });
  return p && Promise.race([p.then(r => r.b, () => '錯'), new Promise(r => setTimeout(r, 200, '卡住'))]);
}
const eq = (n, a, b) => { const ok = a === b; if (!ok) fail++; console.log(ok ? '✅' : '❌', n, ok ? '' : `得到 ${a}`); };
(async () => {
  net = async () => res('第一版'); eq('第一次開：從網路拿', await ask(base), '第一版'); await tick();
  net = () => new Promise(() => {}); eq('網路卡住：馬上用手機裡的', await ask(base), '第一版');
  net = async () => res('第二版'); eq('有新版：這次先用舊的', await ask(base), '第一版'); await tick(); eq('抓到新版：當場換上一次', cl.n, 1);
  await ask(base); await tick(); eq('已經是新版：不會一直重開', cl.n, 1);
  net = async () => { throw new Error('斷線'); }; eq('下一次就是新版，斷線也開得了', await ask(base + 'index.html'), '第二版');
  net = async () => res('壞掉', false); await ask(base); await tick(); eq('伺服器出錯不會蓋掉好的', await ask(base), '第二版');
  eq('別的頁面不管', await ask(base + 'shortcut.html'), null);
  eq('商品資料不經過這裡', await ask('https://ntfy.hostux.net/x-list/json'), null);
  console.log(fail ? '沒通過' : '全部通過'); process.exit(fail ? 1 : 0);
})();
