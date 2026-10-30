# -*- coding: utf-8 -*-
"""윈도우판 화면 오류 점검 — 맥 akashi/check_console.py 의 핵심만(격리 사본 확인은 앱 이름 · 포트로 대신).

새로 고침 → 모든 .tab-content 를 switchTab 으로 차례로 → 설정 묶음(setSettingsGroup)도 → 그동안 난 JS 예외 ·
console.error · Log 오류를 곳마다 모은다. 오류 글은 이름=값 · 긴 영숫자를 길이만 남기고 찍는다(비밀 섞임 방지).
쓰는 법: python win_check_console.py [--port 9334] [--seconds 0.8]
"""
import json
import re
import sys
import time
import urllib.request

import websockets.sync.client as wsc

PORT = 9334
SEC = 0.8
for i, a in enumerate(sys.argv):
    if a == "--port":
        PORT = int(sys.argv[i + 1])
    if a == "--seconds":
        SEC = float(sys.argv[i + 1])

targets = json.load(urllib.request.urlopen("http://127.0.0.1:%d/json/list" % PORT))
pages = [t for t in targets if t.get("type") == "page" and "window=" not in t.get("url", "")]
if not pages:
    print("화면 없음"); sys.exit(2)
ws = wsc.connect(pages[0]["webSocketDebuggerUrl"], max_size=64 * 1024 * 1024)
_id = [0]
events = []


def send(method, params=None):
    _id[0] += 1
    ws.send(json.dumps({"id": _id[0], "method": method, "params": params or {}}))
    want = _id[0]
    while True:
        m = json.loads(ws.recv())
        if m.get("id") == want:
            return m.get("result", {})
        events.append(m)


def ev(expr):
    r = send("Runtime.evaluate", {"expression": expr, "returnByValue": True})
    if "exceptionDetails" in r:
        return {"__exc__": r["exceptionDetails"].get("exception", {}).get("description", "")[:300]}
    return r.get("result", {}).get("value")


def drain(sec):
    end = time.time() + sec
    while time.time() < end:
        try:
            m = json.loads(ws.recv(timeout=max(0.05, end - time.time())))
            events.append(m)
        except TimeoutError:
            break
        except Exception:
            break


def scrub(s):
    s = re.sub(r"([A-Za-z_]+)=([^&\s;\"']{6,})", lambda m: "%s=<%d자>" % (m.group(1), len(m.group(2))), s)
    s = re.sub(r"[A-Za-z0-9_\-]{32,}", lambda m: "<%d자>" % len(m.group(0)), s)
    return s


def take(place):
    out = []
    while events:
        m = events.pop(0)
        meth = m.get("method", "")
        p = m.get("params", {})
        if meth == "Runtime.exceptionThrown":
            d = p.get("exceptionDetails", {})
            desc = d.get("exception", {}).get("description") or d.get("text", "")
            out.append("예외: %s (%s:%s)" % (desc.split("\n")[0][:200], d.get("url", "").split("/")[-1], d.get("lineNumber")))
        elif meth == "Runtime.consoleAPICalled" and p.get("type") in ("error", "assert"):
            args = " ".join(str(a.get("value", a.get("description", ""))) for a in p.get("args", []))
            out.append("console.error: %s" % args[:200])
        elif meth == "Log.entryAdded" and p.get("entry", {}).get("level") == "error":
            e = p["entry"]
            url = e.get("url", "")
            if url.startswith("http") and "127.0.0.1" not in url:
                continue   # 바깥 자원(프로필 그림 등)은 화면 코드 탓이 아니다
            out.append("Log: %s" % e.get("text", "")[:200])
    return [(place, scrub(x)) for x in out]


send("Runtime.enable")
send("Log.enable")
drain(0.5)
events.clear()
problems = []
running = ev("Object.keys(window.platformRunning||{}).filter(function(k){return platformRunning[k]})")
send("Page.enable")
send("Page.reload", {"ignoreCache": True})
drain(8.0)
problems += take("새로 고침")
tabs = ev("Array.from(document.querySelectorAll('.tab-content')).map(function(e){return e.id.replace(/^tab-/,'')})") or []
print("탭 %d개: %s" % (len(tabs), " ".join(tabs)))
bad_tabs = []
for t in tabs:
    r = ev("(function(){try{switchTab(%s);}catch(e){return 'EXC:'+e.message}"
           "var el=document.getElementById('tab-'+%s);"
           "return el? (el.classList.contains('active')?'on':'off')+':'+el.offsetWidth+'x'+el.offsetHeight : 'none';})()"
           % (json.dumps(t), json.dumps(t)))
    drain(SEC)
    problems += take("탭 " + t)
    if not isinstance(r, str) or not r.startswith("on:") or r.endswith(":0x0") or r.startswith("on:0x"):
        bad_tabs.append((t, r))
groups = ev("Array.from(document.querySelectorAll('[onclick*=\"setSettingsGroup\"]')).map(function(b){var m=(b.getAttribute('onclick')||'').match(/setSettingsGroup\\(['\"]([^'\"]+)/);return m?m[1]:null}).filter(Boolean)") or []
if groups:
    ev("switchTab('settings')")
    drain(0.5)
    for g in dict.fromkeys(groups):
        ev("setSettingsGroup(%s)" % json.dumps(g))
        drain(max(SEC, 1.0))
        problems += take("설정 " + g)
ev("switchTab('twitter')")
drain(0.5)
problems += take("되돌리기")
print("설정 묶음 %d개" % len(dict.fromkeys(groups)))
if bad_tabs:
    print("\n안 켜지거나 안 보이는 탭:")
    for t, r in bad_tabs:
        print("  %s → %s" % (t, r))
print("\n문제 %d건" % len(problems))
seen = {}
for place, msg in problems:
    seen.setdefault(msg, []).append(place)
for i, (msg, places) in enumerate(seen.items(), 1):
    print("#%d [%s] %s" % (i, ", ".join(dict.fromkeys(places)), msg))
sys.exit(1 if problems or bad_tabs else 0)
