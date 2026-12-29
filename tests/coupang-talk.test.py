#!/usr/bin/env python3
"""雙向溝通實測（12-28）：假 iPhone 網頁＋三台假轉信站（真的開、真的關）＋正式的 iphone_ask.py。不連外網。沒過 exit 1。
用法：~/Projects/酷澎爬蟲/.venv/bin/python tests/coupang-talk.test.py [腳本檔]"""
import contextlib, importlib.util, io, json, os, re, subprocess, sys, threading, time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlparse
from playwright.sync_api import sync_playwright
SRC = Path(sys.argv[1] if len(sys.argv) > 1 else Path(__file__).resolve().parent.parent / "coupang-30pct.user.js").read_text()
UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1"
SYNC, KEY, DEV = "cp30-testtesttest", "a1" * 32, "phone-59wnpb"
os.environ.update(IPHONE_ASK_IPHONE_ASK_LALO=KEY, IPHONE_ASK_COUPANG_SYNC_TOPIC=SYNC)
spec = importlib.util.spec_from_file_location("ask", Path.home() / "Projects/酷澎爬蟲/tools/iphone_ask.py")
A = importlib.util.module_from_spec(spec); spec.loader.exec_module(A)
A.LOG = "/dev/null"


class Relay:
    """小型轉信站：POST 存、json 問、json／sse 掛著等；down=True 時整台不理人，掛著的也切斷。"""
    def __init__(self):
        self.msgs, self.down, self.gets, R = [], False, 0, self

        class H(BaseHTTPRequestHandler):
            def log_message(self, *a): pass

            def head(self, code, ct="text/plain"):
                self.send_response(code); self.send_header("access-control-allow-origin", "*"); self.send_header("content-type", ct); self.end_headers()

            def do_OPTIONS(self): self.head(200)

            def do_POST(self):
                b = self.rfile.read(int(self.headers.get("content-length") or 0)).decode()
                if R.down: return self.head(503)
                R.put(self.path.strip("/"), b); self.head(200)

            def do_GET(self):
                if R.down: return self.head(503)
                u = urlparse(self.path); q = parse_qs(u.query)
                if u.path.startswith("/cp30/"):
                    self.head(200); return self.wfile.write(json.dumps({"sync": SYNC, "dev": DEV, "key": KEY}).encode())
                R.gets += 1
                topic, kind = u.path.strip("/").split("/"); since = q.get("since", [""])[0]
                ids = [m["id"] for m in R.msgs]
                i = ids.index(since) + 1 if since in ids else 0
                self.head(200, "text/event-stream" if kind == "sse" else "application/x-ndjson")
                try:
                    if kind == "sse": self.wfile.write(b'event: open\ndata: {"event":"open"}\n\n'); self.wfile.flush()
                    while True:
                        for m in R.msgs[i:]:
                            if m["topic"] == topic: self.wfile.write(((b"data: " if kind == "sse" else b"") + json.dumps(m).encode() + (b"\n\n" if kind == "sse" else b"\n"))); self.wfile.flush()
                        i = len(R.msgs)
                        if "poll" in q or R.down: return
                        time.sleep(0.1)
                except OSError: pass
        self.s = ThreadingHTTPServer(("127.0.0.1", 0), H); self.s.daemon_threads = True
        self.url = f"http://127.0.0.1:{self.s.server_port}"
        threading.Thread(target=self.s.serve_forever, daemon=True).start()

    def put(self, topic, body): self.msgs.append({"id": f"m{len(self.msgs)}x{id(self) % 9999}", "time": int(time.time()), "event": "message", "topic": topic, "message": body})


N, P1, P2 = Relay(), Relay(), Relay()
RS = {"nas": N, "a": P1, "b": P2}
A.HOSTS = {k: r.url for k, r in RS.items()}
local = lambda s: s.replace("NAS.replace(':2586', ':3002')", "NAS").replace("http://192.168.1.200:2586", N.url).replace("https://ntfy.adminforge.de", P1.url).replace("https://ntfy.hostux.net", P2.url)
CODE = local(SRC)
github = {"code": CODE}


def ask(p, *args):
    """在背景跑正式的小指令，同時讓假手機的網頁繼續動。"""
    out, res = io.StringIO(), {}

    def go():
        res["rc"] = A.main()
    sys.argv = ["iphone-ask", *args]
    with contextlib.redirect_stdout(out):
        t = threading.Thread(target=go); t.start()
        while t.is_alive(): p.wait_for_timeout(200)
    o = out.getvalue()
    sent = re.search(r"編號 (\S+)", o); back = re.search(r"[✅❌] 編號 (\S+)", o)
    return res.get("rc"), o, bool(sent and back and sent.group(1) == back.group(1))


GOODS = "".join(f"<li class='ProductUnit_productUnit__x' data-id='{i}'><a href='/products/test-{i}?itemId={i}'><div class='ProductUnit_productName__x'>測試 {i}</div><div class='PriceArea_priceArea__x'><del>$1000</del><span>$900</span></div></a></li>" for i in range(3))


def phone(b, frame, goods=False):
    c = b.new_context(viewport={"width": 390, "height": 844}, screen={"width": 390, "height": 844}, device_scale_factor=3, user_agent=UA, is_mobile=True, has_touch=True)

    c.opened = []

    def route(r):
        u = r.request.url
        if goods and "tw.coupang.com" in u and r.request.resource_type == "document":
            c.opened.append(u); pg = int((re.search(r"page=(\d+)", u) or [0, 1])[1])
            return r.fulfill(content_type="text/html; charset=utf-8", body=f"<!doctype html><meta charset=utf-8><title>酷澎</title><a href='/logout'>登出</a><ul id='product-list'>{GOODS}</ul><a href='/search?q=x&page={pg + 1}' aria-label='下一頁'>{pg + 1}</a>")
        if u.startswith("http://127.0.0.1"): return r.continue_()
        if "raw.githubusercontent.com" in u: return r.fulfill(status=200, body=github["code"], headers={"access-control-allow-origin": "*"})
        if "tw.coupang.com" in u: return r.fulfill(content_type="text/html", body="<!doctype html><meta charset=utf-8><title>酷澎</title><a href='/logout'>登出</a><ul id=product-list></ul>")
        return r.abort()
    c.route("**/*", route)
    p = c.new_page()
    p.goto("https://www.tw.coupang.com/search?q=x")
    p.evaluate("([d,s,c])=>{localStorage.cp30dev=JSON.stringify(d);localStorage.cp30synckey=s;if(c)localStorage.cp30code=c}", [DEV, SYNC, CODE if frame else ""])
    gm = "window.GM_xmlhttpRequest=o=>{fetch(o.url,{method:o.method,body:o.data}).then(async r=>o.onload&&o.onload({status:r.status,responseText:await r.text()})).catch(()=>o.onerror&&o.onerror())};"
    p.add_init_script("if(window.top===window)addEventListener('DOMContentLoaded',()=>{" + gm + "window.__cp30loader=1;new Function('GM','GM_xmlhttpRequest','GM_openInTab','GM_notification',localStorage.cp30code||" + json.dumps(CODE) + ")(undefined,GM_xmlhttpRequest);});")
    p.goto("https://www.tw.coupang.com/search?q=x")
    p.wait_for_timeout(9000)
    return c, p


vers = set(re.findall(r"(?:@version\s+|VER = ')(\d+\.\d+\.\d+)", SRC))
R = {"三處版本號一致": len(vers) == 1}
exe = sorted((Path.home() / "Library/Caches/ms-playwright").glob("chromium_headless_shell-*/*/*headless*shell"))
with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path=str(exe[-1]) if exe else None, args=["--disable-web-security", "--allow-running-insecure-content"])
    c, p = phone(b, True)
    rc, o, same = ask(p, "Lalo", "--wait", "14")
    R["問現在怎樣，帶同一個編號回答"] = rc == 0 and same; print(o)
    if rc == 0:
        R["三條路都送回來"] = all(x in o.split("送回來的路")[1] for x in ("NAS", "備援1", "備援2"))
        for keep in RS:
            for k, r in RS.items(): r.down = k != keep
            p.wait_for_timeout(500)
            rc, o, same = ask(p, "Lalo", "--wait", "25")
            R[f"真的關掉另外兩台，只剩 {keep}：問得到、答得回來"] = rc == 0 and same
            if rc: print(o)
        for r in RS.values(): r.down = False
        rc, o, same = ask(p, "Lalo", "reload", "--wait", "60")
        R["重新載入：先說收到，載入後同編號說做好了"] = rc == 0 and same and "收到了" in o and "重新載入好了" in o
        rc, o, same = ask(p, "Lalo", "config", "--wait", "30"); R["重拿設定"] = rc == 0 and same and "設定跟家裡一樣" in o
        rc, o, same = ask(p, "Lalo", "update", "--wait", "30"); R["檢查更新：已是最新"] = rc == 0 and same and "已經是最新版" in o
        github["code"] = CODE.replace("1.40.3", "1.99.0") if "1.40.3" in CODE else re.sub(r"(@version\s+|VER = ')[\d.]+", r"\g<1>1.99.0", CODE)
        rc, o, same = ask(p, "Lalo", "update", "--wait", "60"); R["檢查更新：有新版會換上"] = rc == 0 and same and "版本：1.99.0" in o; print(o)
        # 停住／接著翻：只剩一條路也停得住；真的不翻頁；放開才翻；較舊的「接著翻」蓋不過較新的「停住」
        github["code"] = CODE
        c2, p2 = phone(b, True, goods=True); opened = c2.opened
        fr = lambda js: next(f for f in p2.frames if f != p2.main_frame).evaluate(js)
        n = len(opened); rc, o, same = ask(p2, "Lalo", "hold", "--sec", "120", "--wait", "20")
        R["停住：手機說停了"] = rc == 0 and same and "停住了" in o and "停住中" in o; print(o)
        fr("sessionStorage.setItem('cp30auto','1');sessionStorage.setItem('cp30count','1');location.reload()"); p2.wait_for_timeout(4000)
        n = len(opened); p2.wait_for_timeout(28000)
        R["停住時 28 秒沒翻頁"] = len(opened) == n
        old_go = A.make_ask(KEY, DEV, "go", now=time.time() - 60)[1]; P2.put(A.topics(KEY, SYNC)["b"], old_go); p2.wait_for_timeout(6000)
        R["較舊的接著翻，蓋不過較新的停住"] = p2.evaluate("JSON.parse(localStorage.cp30hold)>Date.now()") and any("已經有較新的" in m["message"] for m in P1.msgs)
        for k, r in RS.items(): r.down = k != "b"
        rc, o, same = ask(p2, "Lalo", "go", "--wait", "25"); R["只剩備援 2：接著翻也送得到"] = rc == 0 and same and "放開了" in o
        for _ in range(60):
            if len(opened) > n: break
            p2.wait_for_timeout(500)
        R["放開後真的翻頁"] = len(opened) > n
        rc, o, same = ask(p2, "Lalo", "hold", "--sec", "3", "--wait", "25"); R["只剩備援 2：停住也送得到"] = rc == 0 and same
        p2.wait_for_timeout(5000); R["時間到自己放開"] = p2.evaluate("JSON.parse(localStorage.cp30st).st").find("停住") < 0
        for r in RS.values(): r.down = False
        c2.close()
        github["code"] = CODE.replace("1.40.3", "1.99.0")
        # 不是家裡送的、過期的、第五種指令、重複的
        tp = A.topics(KEY, SYNC)["a"]; # 12-29：認編號，不數總數（前面關過轉信站，真的回答會晚幾十秒才補送到，數總數會誤判）
        cnt = lambda ns: sum(1 for r in RS.values() for m in r.msgs if '"ans"' in m["message"] and json.loads(json.loads(m["message"])["p"])["n"] in ns)
        p.wait_for_timeout(3000)
        bad = [A.make_ask("b2" * 32, DEV, "reload"), A.make_ask(KEY, DEV, "status", ttl=-5), A.make_ask(KEY, DEV, "eval")]
        for _, body in bad: P1.put(tp, body)
        good = next(m["message"] for m in P1.msgs if '"ask"' in m["message"]); gn = [json.loads(json.loads(good)["p"])["n"]]; g1 = cnt(gn); P1.put(tp, good); P2.put(tp, good); N.put(SYNC, good)
        p.wait_for_timeout(14000)
        R["假的、過期的、沒有的指令、重複的，都不理"] = cnt([n for n, _ in bad]) == 0 and g1 > 0 and cnt(gn) == g1
        # 網頁被暫停：關掉分頁再打開，補收補答
        p.close(); n, body = A.make_ask(KEY, DEV, "status", ttl=3600); P2.put(tp, body)
        p = c.new_page()
        p.add_init_script("if(window.top===window)addEventListener('DOMContentLoaded',()=>{window.GM_xmlhttpRequest=o=>{fetch(o.url,{method:o.method,body:o.data}).then(async r=>o.onload&&o.onload({status:r.status,responseText:await r.text()})).catch(()=>o.onerror&&o.onerror())};window.__cp30loader=1;new Function('GM','GM_xmlhttpRequest','GM_openInTab','GM_notification',localStorage.cp30code)(undefined,GM_xmlhttpRequest);});")
        p.goto("https://www.tw.coupang.com/search?q=x"); p.wait_for_timeout(15000)
        R["網頁不在時問的，回來後補答"] = any(n in m["message"] and '"ans"' in m["message"] for m in P1.msgs)
        pub = "".join(m["message"] for m in P1.msgs + P2.msgs)
        R["公開站上沒有同步碼、金鑰"] = SYNC not in pub and KEY not in pub
        g0, t0 = N.gets, time.time(); p.wait_for_timeout(20000)
        R["NAS 問的次數不超過每 8 秒一次"] = (N.gets - g0) <= 4; print("20 秒內 NAS 被問", N.gets - g0, "次")
        c.close(); github["code"] = CODE
        c, p = phone(b, False)
        rc, o, same = ask(p, "Lalo", "--wait", "20"); R["不是外框模式也會答"] = rc == 0 and same
        c.close()
        # 剛上線那一刻：最外層還是 1.39.17，框裡已經換新版 → 框裡的接手回答；叫它重新載入後最外層也是新版
        old = local(subprocess.run(["git", "show", "4bec199:coupang-30pct.user.js"], cwd=Path(__file__).parent, capture_output=True, text=True).stdout)
        c, p = phone(b, True)
        p.evaluate("([o,n])=>{localStorage.cp30code=o;localStorage.cp30newcode=n;localStorage.removeItem('cp30talk')}", [old, CODE])
        p.goto("https://www.tw.coupang.com/search?q=x"); p.wait_for_timeout(9000)
        mixed = p.evaluate("[!!window.__cp30talkStop, !!document.getElementById('cp30frame')]")
        rc, o, same = ask(p, "Lalo", "--wait", "25"); R["外層舊版、框裡新版也會答"] = mixed == [False, True] and rc == 0 and same
        c.close()
    b.close()
for k, v in R.items(): print("✅" if v else "❌", k)
sys.exit(0 if all(R.values()) else 1)
