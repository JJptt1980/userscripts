// 12-30 使用者「還是太慢」。真因：清單 App 每次點開都重新跟 GitHub 要網頁和 843KB 字型，網頁到之前畫面全空（實測 0.7～9 秒以上）。
// 改成：網頁和字型存在手機裡，點開先用手機裡的，新版在背景抓，抓到不一樣的當場換上。商品資料不經過這裡，照舊即時。
const C = 'cpl-2', PAGE = 'index.html', FONT = 'jj-sans-400.woff2';
async function refresh(file) {   // 抓到好的才換掉手機裡那份；抓不到就留著舊的
  const r = await fetch(file, { cache: 'no-cache' });
  if (r.ok) await (await caches.open(C)).put(file, r.clone());
  return r;
}
const swap = c => c && c.navigate('./?n=' + Date.now()).catch(() => {});   // 換上新版（頻道記在手機裡，不用帶）
self.addEventListener('install', e => { self.skipWaiting(); e.waitUntil(Promise.all([refresh(PAGE), refresh(FONT)])); });
self.addEventListener('activate', e => e.waitUntil((async () => {
  let up = false;
  for (const k of await caches.keys()) if (k.startsWith('cpl-') && k !== C) { up = true; await caches.delete(k); }
  await self.clients.claim();
  if (up) for (const c of await self.clients.matchAll({ type: 'window' })) if (/\/coupang-list\/(index\.html)?$/.test(new URL(c.url).pathname)) await swap(c);
})()));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== self.location.origin) return;
  const page = /\/coupang-list\/(index\.html)?$/.test(u.pathname), font = u.pathname.endsWith('/coupang-list/' + FONT);
  if (!page && !font) return;
  const file = page ? PAGE : FONT;
  const old = caches.open(C).then(c => c.match(file));
  if (page) {
    const before = old.then(r => r && r.clone().text());
    const fresh = before.then(() => refresh(PAGE));
    e.waitUntil((async () => {
      const a = await before, r = await fresh;
      if (a && r.ok && a !== await (await (await caches.open(C)).match(PAGE)).text()) await swap(await self.clients.get(e.resultingClientId));
    })().catch(() => {}));
    e.respondWith(old.then(r => r || fresh));
  } else e.respondWith(old.then(r => r || refresh(FONT)));   // 字型不會變，有就用
});
