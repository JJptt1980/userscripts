#!/usr/bin/env python3
"""酷澎爬蟲腳本上線前實測（12-22 使用者「還有沒有其他情況要模擬」：腳本改壞，手機和 Mac 會一起停）。
用沒畫面的瀏覽器開一頁「假的酷澎搜尋頁」（照實際網頁結構做的，不會連到酷澎或轉信站），跑腳本，看：
1. 沒有出錯  2. 工具列有出來  3. 認得出商品和價格、三折的有進清單  4. 有送心跳（帶版本、商品數、讀得出價格的數量）
5. 開自動翻頁會自己翻到第 2 頁  6. 啟動就當掉的壞版本，會自己抓到好的版本換上（--old 不測）
用法：python tests/coupang-30pct.test.py [腳本檔]。沒過 exit 1；測試環境本身壞掉 exit 2（不能當成腳本壞）。
"""
import json, re, sys, time
from pathlib import Path

SRC = Path(sys.argv[1] if len(sys.argv) > 1 else Path(__file__).resolve().parent.parent / "coupang-30pct.user.js")
OLD = "--old" in sys.argv   # 舊版（1.39.15 以前）心跳沒有 pk，找退回版本時不要求


def card(i, price, orig):
    return f'''<li class="ProductUnit_productUnit__x" data-id="{i}"><a href="/products/test-{i}?itemId={i}&x=1"><figure><img alt="n{i}" src="data:,"></figure>
<div class="ProductUnit_productName__x">測試水壺 {i}</div><div class="PriceArea_priceArea__x"><del>${orig}</del><span translate="no">${price}</span></div></a></li>'''


def page(n):
    items = [card(n * 100 + 1, 100, 1000), card(n * 100 + 2, 900, 1000), card(n * 100 + 3, 800, 1000)]
    return f'''<!doctype html><html><head><title>水壺 - 酷澎</title><meta charset="utf-8"></head><body><a href="/logout">登出</a>
<ul id="product-list">{"".join(items)}</ul><a href="/search?q=%E6%B0%B4%E5%A3%BA&page={n + 1}" aria-label="下一頁">{n + 1}</a></body></html>'''


def main():
    code = SRC.read_text(encoding="utf-8")
    ver = re.search(r"@version\s+(\S+)", code).group(1)
    probs, errs, posts, opened = [], [], [], []
    if f"const VER = '{ver}'" not in code:
        probs.append("檔頭版本和 VER 不一樣")
    try:
        from playwright.sync_api import sync_playwright
        pw = sync_playwright().start()
        # 用 Mac 上已經有的那份沒畫面瀏覽器（套件升級後版本號會對不上，不另外下載）
        exe = sorted((Path.home() / "Library/Caches/ms-playwright").glob("chromium_headless_shell-*/*/*headless*shell"))
        br = pw.chromium.launch(executable_path=str(exe[-1]) if exe else None)
        ctx = br.new_context(service_workers="block")
        pg = ctx.new_page()
    except Exception as e:
        print(f"測試用瀏覽器開不起來：{str(e)[:120]}"); return 2

    def route(r):
        q = r.request
        if "coupang.com" in q.url and q.resource_type == "document":
            opened.append(q.url)
            m = re.search(r"[?&]page=(\d+)", q.url)
            return r.fulfill(status=200, content_type="text/html; charset=utf-8", body=page(int(m.group(1)) if m else 1))
        if q.method == "POST":
            posts.append(q.post_data or "")
            return r.fulfill(status=200, content_type="application/json", headers={"access-control-allow-origin": "*"}, body='{"id":"x"}')
        if "raw.githubusercontent.com" in q.url and "coupang-30pct" in q.url:
            return r.fulfill(status=200, content_type="text/plain; charset=utf-8", headers={"access-control-allow-origin": "*"}, body=code)
        return r.abort()
    ctx.route("**/*", route)
    pg.on("pageerror", lambda e: errs.append(str(e)[:200]))
    pg.clock.install()
    url = "https://www.tw.coupang.com/search?q=%E6%B0%B4%E5%A3%BA&filterType=rocket"

    def inject():
        try:
            pg.evaluate("code => { new Function(code)(); }", code)
        except Exception as e:
            errs.append(str(e).splitlines()[0][:200])
    try:
        pg.goto(url)
        pg.evaluate("localStorage.setItem('cp30synckey', 'cp30-test-only-000')")
        inject()
        pg.clock.run_for(8000)
        if not pg.evaluate("[...document.querySelectorAll('body *')].some(e => /^(自動翻頁|停止)/.test(e.textContent.trim()))"):
            probs.append("工具列沒出來")
        n = pg.evaluate("document.querySelectorAll('[data-cp30]').length")
        if n != 3:
            probs.append(f"3 個商品只認出 {n} 個")
        got = pg.evaluate("Object.keys(localStorage).filter(k => (localStorage.getItem(k) || '').includes('測試水壺 101')).length")
        if not got:
            probs.append("一折的商品沒進清單")
        hb = [json.loads(p) for p in posts if '"t":"hb"' in p]
        if not hb:
            probs.append("沒送心跳")
        elif hb[0].get("v") != ver or hb[0].get("pc") != 3 or (not OLD and hb[0].get("pk") != 3):
            probs.append(f"心跳內容不對：{ {k: hb[0].get(k) for k in ('v', 'pc', 'pk')} }")
        # 自動翻頁
        pg.evaluate("sessionStorage.setItem('cp30auto', '1'); sessionStorage.setItem('cp30count', '1')")
        pg.goto(url)
        inject()
        for _ in range(60):
            if any("page=2" in u for u in opened):
                break
            try:
                pg.clock.run_for(5000)
            except Exception:
                pass   # 剛好在換頁
        else:
            probs.append("開了自動翻頁卻沒翻到第 2 頁")
    except Exception as e:
        probs.append("跑到一半停住：" + str(e).splitlines()[0][:160])
    crash = code.replace("const VER = '", "null.x; const VER = '", 1)
    if not OLD and not errs and not probs:
        try:
            pg2 = br.new_context(service_workers="block").new_page()
            pg2.context.route("**/*", route)
            pg2.clock.install()
            pg2.goto(url)
            pg2.evaluate("c => { localStorage.setItem('cp30code', c); window.__cp30loader = 1; try { new Function(c)(); } catch (e) {} }", crash)
            pg2.clock.run_for(5 * 60000 + 1000)
            for _ in range(20):
                try:
                    if pg2.evaluate("localStorage.getItem('cp30code')") == code and not pg2.evaluate("window.__cp30loader"):
                        break
                except Exception:
                    pass   # 正在重新整理
                time.sleep(0.2)
            else:
                probs.append("啟動就當掉的版本沒有自己換成好的版本")
        except Exception as e:
            probs.append("測自動換版時停住：" + str(e).splitlines()[0][:160])
    br.close(); pw.stop()
    probs += [f"出錯：{e}" for e in dict.fromkeys(errs)]
    print("；".join(probs) if probs else f"爬蟲腳本 {ver} 實測全過")
    return 1 if probs else 0


if __name__ == "__main__":
    sys.exit(main())
