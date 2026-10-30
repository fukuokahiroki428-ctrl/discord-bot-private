# -*- coding: utf-8 -*-
"""앱 화면에서 JS 한 줄 — python win_eval.py "<식>" [--port 9334] [--wait 초]  (Promise 면 기다린다)"""
import json
import sys
import time
import urllib.request

import websockets.sync.client as wsc

expr = sys.argv[1]
port = int(sys.argv[sys.argv.index("--port") + 1]) if "--port" in sys.argv else 9334
wait = float(sys.argv[sys.argv.index("--wait") + 1]) if "--wait" in sys.argv else 0
t = [x for x in json.load(urllib.request.urlopen("http://127.0.0.1:%d/json/list" % port))
     if x.get("type") == "page" and "window=" not in x.get("url", "")][0]
ws = wsc.connect(t["webSocketDebuggerUrl"], max_size=64 * 1024 * 1024)
ws.send(json.dumps({"id": 1, "method": "Runtime.evaluate",
                    "params": {"expression": expr, "returnByValue": True, "awaitPromise": True}}))
while True:
    m = json.loads(ws.recv())
    if m.get("id") == 1:
        r = m.get("result", {})
        if "exceptionDetails" in r:
            print("EXC:", r["exceptionDetails"].get("exception", {}).get("description", "")[:300])
        else:
            v = r.get("result", {}).get("value")
            print(v if isinstance(v, str) else json.dumps(v, ensure_ascii=False))
        break
if wait:
    time.sleep(wait)
