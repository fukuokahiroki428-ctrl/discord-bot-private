# -*- coding: utf-8 -*-
"""맥 r45 '다 받은 곳에서 일찍 멈추기' 를 사용자 트위터 계정으로 — 같은 대상을 두 번(stopAfterKnown 20)."""
import glob
import json
import os
import subprocess
import sys
import time

S = os.path.dirname(os.path.abspath(__file__))
PY = sys.executable
TARGET = "Mirnyang"
PATH = "D:/PredormitionTest/downloads/tw_ks"


def ev(js):
    r = subprocess.run([PY, os.path.join(S, "win_eval.py"), js], capture_output=True,
                       env=dict(os.environ, PYTHONIOENCODING="utf-8"))
    return r.stdout.decode("utf-8").strip()


def run(n):
    ev("switchTab('twitter');clearLog('twitter')")
    ev("backend.startCollection(JSON.stringify({platform:'twitter',target:%s,path:%s,type:'tweets',mode:'all',since:'',until:'',"
       "narrowQuery:'',count:0,delay:0,mediaQuality:'orig',method:'api',downloadMedia:true,excel:true,exif:true,saveProgress:false,"
       "resumeMode:'both',threadComments:false,realCapture:false,realCaptureMode:'all',integrityCheck:false,captureCookie:'',"
       "stopAfterKnown:20,accounts:accounts.twitter}));'ok'" % (json.dumps(TARGET), json.dumps(PATH)))
    t0 = time.time()
    log = ""
    while time.time() - t0 < 1500:
        time.sleep(8)
        log = ev("(document.getElementById('twitter-log')||{}).innerText||''")
        if "Complete. (twitter)" in log:
            break
    lines = [l for l in log.split("\n") if l.strip() and "cookie" not in l.lower() and "쿠키" not in l]
    keep = [l for l in lines if any(k in l for k in ("멈춥", "이어져", "끝까지", "표시", "Phase", "최종", "완료", "오류", "실패", "저장:"))]
    print("== %d번째 판 (%.0f초)" % (n, time.time() - t0))
    for l in keep[-14:]:
        print("   " + l[:170])
    marks = glob.glob(os.path.join(PATH, "twitter", TARGET, ".hanishiki_walk*.json"))
    for m in marks:
        print("   표시:", os.path.basename(m), open(m, encoding="utf-8").read()[:160])
    if not marks:
        print("   표시: 없음")


run(1)
run(2)
