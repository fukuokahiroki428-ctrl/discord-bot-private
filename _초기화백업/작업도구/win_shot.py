# -*- coding: utf-8 -*-
"""화면 찍기 — python win_shot.py <탭> <파일.png> [--port 9334]"""
import base64
import json
import sys
import time
import urllib.request

import websockets.sync.client as wsc

tab, out = sys.argv[1], sys.argv[2]
port = int(sys.argv[sys.argv.index("--port") + 1]) if "--port" in sys.argv else 9334
t = [x for x in json.load(urllib.request.urlopen("http://127.0.0.1:%d/json/list" % port))
     if x.get("type") == "page" and "window=" not in x.get("url", "")][0]
ws = wsc.connect(t["webSocketDebuggerUrl"], max_size=64 * 1024 * 1024)
i = [0]


def call(m, p=None):
    i[0] += 1
    ws.send(json.dumps({"id": i[0], "method": m, "params": p or {}}))
    while True:
        r = json.loads(ws.recv())
        if r.get("id") == i[0]:
            return r.get("result", {})


call("Runtime.evaluate", {"expression": "switchTab(%s)" % json.dumps(tab)})
time.sleep(1.0)
img = call("Page.captureScreenshot", {"format": "png"})["data"]
open(out, "wb").write(base64.b64decode(img))
print("ok", out)
