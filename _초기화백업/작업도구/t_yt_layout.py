# -*- coding: utf-8 -*-
"""유튜브 저장 방식 시험(새 앱 · 시험용 데이터 사본) — 맥 akashi/tests/youtube_layout.py 의 판정과 같게.

짧은 공개 영상 하나를 폴더 없이(flat) 받고, 다른 폴더에 채널별(channel)로 한 번 더 받는다.
판정: 위치 · 이름(flat 은 '[ID]' 포함, 맥 서식 그대로) · _complete 미러 자리 · info.json.
"""
import json
import os
import subprocess
import sys
import time

S = os.path.dirname(os.path.abspath(__file__))
PY = sys.executable
URL = "https://www.youtube.com/watch?v=jNQXAC9IVRw"   # Me at the zoo — 19초, 공개
BASE = r"D:\PredormitionTest\downloads"


def ev(js):
    r = subprocess.run([PY, os.path.join(S, "win_eval.py"), js], capture_output=True,
                       env=dict(os.environ, PYTHONIOENCODING="utf-8"))
    return r.stdout.decode("utf-8").strip()


def run(layout, path):
    os.makedirs(path, exist_ok=True)
    ev("switchTab('youtube')")
    ev("(function(){var s=function(i,v){var e=document.getElementById(i);if(e){e.value=v;e.dispatchEvent(new Event('change',{bubbles:true}))}};"
       "s('youtube-url',%s);s('youtube-path',%s);s('youtube-type','video');s('youtube-quality','360p');"
       "s('youtube-save-layout',%s);var c=document.getElementById('youtube-comments');if(c)c.checked=false;"
       "var r=document.getElementById('youtube-real-capture');if(r)r.checked=false;})()"
       % (json.dumps(URL), json.dumps(path.replace("\\", "/")), json.dumps(layout)))
    print("시작(%s):" % layout, ev("startYoutube(); 'ok'"))
    t0 = time.time()
    time.sleep(5)
    while time.time() - t0 < 240:
        if ev("!!(window.platformRunning||{}).youtube") == "false":
            break
        time.sleep(3)
    print("  끝: %.0f초" % (time.time() - t0))
    for root, ds, fs in os.walk(path):
        for f in fs:
            print("   ", os.path.relpath(os.path.join(root, f), path))


run("flat", os.path.join(BASE, "yt_flat"))
run("channel", os.path.join(BASE, "yt_channel"))
