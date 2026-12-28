#!/usr/bin/env python3
"""同步碼不見時，自己跟家裡要回來（12-28 iPhone kim）。假手機、假 NAS，不連網路。沒過 exit 1。
用法：python tests/coupang-heal.test.py [腳本檔]"""
import json, sys
from pathlib import Path
from playwright.sync_api import sync_playwright
SRC = Path(sys.argv[1] if len(sys.argv) > 1 else Path(__file__).resolve().parent.parent / "coupang-30pct.user.js").read_text()
UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1"
SYNC = "cp30-testtesttest"


def run(b, size, reply, had=None):
    c = b.new_context(viewport={"width": size[0], "height": size[1]}, screen={"width": size[0], "height": size[1]}, device_scale_factor=3, user_agent=UA, is_mobile=True, has_touch=True)
    asked, beats = [], []

    def route(r):
        u = r.request.url
        if "/cp30/" in u:
            asked.append(u)
            return r.fulfill(status=200 if reply else 404, body=reply or "no", headers={"access-control-allow-origin": "*"})
        if "tw.coupang.com" in u:
            return r.fulfill(content_type="text/html", body="<!doctype html><meta charset=utf-8><title>酷澎</title><a href='/logout'>登出</a><ul id=product-list></ul>")
        if r.request.method == "POST":
            beats.append((u, r.request.post_data or ""))
        return r.fulfill(status=200, body="", headers={"access-control-allow-origin": "*"})
    c.route("**/*", route)
    p = c.new_page()
    p.goto("https://www.tw.coupang.com/search?q=x")
    if had:
        p.evaluate("v => localStorage.setItem('cp30synckey', v)", had)
    gm = "window.GM_xmlhttpRequest=o=>{fetch(o.url,{method:o.method,body:o.data}).then(async r=>o.onload&&o.onload({status:r.status,responseText:await r.text()})).catch(()=>o.onerror&&o.onerror())};"
    p.add_init_script("addEventListener('DOMContentLoaded',()=>{" + gm + SRC + "\n});")
    p.goto("https://www.tw.coupang.com/search?q=x")
    p.wait_for_timeout(15000)
    out = p.evaluate("[localStorage.getItem('cp30synckey'), JSON.parse(localStorage.getItem('cp30dev')||'null')]")
    hb = [json.loads(d) for u, d in beats if u.endswith("/" + SYNC) and '"hb"' in d]
    c.close()
    return out, asked, hb


ok = json.dumps({"sync": SYNC, "dev": "phone-wqdk61"})
exe = sorted((Path.home() / "Library/Caches/ms-playwright").glob("chromium_headless_shell-*/*/*headless*shell"))
with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path=str(exe[-1]) if exe else None, args=["--disable-web-security", "--allow-running-insecure-content"])
    R = {
        "kim 要得回來、用原本代號送心跳": (lambda r: r[0] == [SYNC, "phone-wqdk61"] and any(h["d"] == "phone-wqdk61" for h in r[2]))(run(b, (428, 926), ok)),
        "別的手機不會去要": (lambda r: not r[1] and not r[0][0])(run(b, (393, 852), ok)),
        "本來就有同步碼的不動": (lambda r: not r[1] and r[0][0] == "cp30-original1")(run(b, (428, 926), ok, "cp30-original1")),
        "家裡給壞資料時不亂存": (lambda r: bool(r[1]) and not r[0][0])(run(b, (428, 926), '{"sync":"x","dev":"y"}')),
    }
    b.close()
for k, v in R.items():
    print("✅" if v else "❌", k)
sys.exit(0 if all(R.values()) else 1)
