# -*- coding: utf-8 -*-
"""유튜브 감사 고침 확인(새 앱 · 시험용 사본): 동영상 포맷 고르기 · 오디오 mp3 · 영상별 페이지 캡처."""
import json
import os
import subprocess
import sys
import time

S = os.path.dirname(os.path.abspath(__file__))
PY = sys.executable
URL = "https://www.youtube.com/watch?v=jNQXAC9IVRw"
BASE = r"D:\PredormitionTest\downloads"
FFPROBE = r"D:\Predormition-src\windows\build_hanishiki\ffprobe.exe"


def ev(js):
    r = subprocess.run([PY, os.path.join(S, "win_eval.py"), js], capture_output=True,
                       env=dict(os.environ, PYTHONIOENCODING="utf-8"))
    return r.stdout.decode("utf-8").strip()


def run(kind, path):
    os.makedirs(path, exist_ok=True)
    ev("switchTab('youtube')")
    ev("(function(){var s=function(i,v){var e=document.getElementById(i);if(e){e.value=v;e.dispatchEvent(new Event('change',{bubbles:true}))}};"
       "s('youtube-url',%s);s('youtube-path',%s);s('youtube-type',%s);s('youtube-quality','360p');"
       "s('youtube-save-layout','channel');var c=document.getElementById('youtube-comments');if(c)c.checked=false;})()"
       % (json.dumps(URL), json.dumps(path.replace("\\", "/")), json.dumps(kind)))
    ev("startYoutube(); 'ok'")
    t0 = time.time()
    while time.time() - t0 < 300:
        time.sleep(4)
        files = [os.path.join(r, f) for r, _, fs in os.walk(path) for f in fs]
        if any(f.endswith((".mp4", ".mp3", ".m4a", ".webm")) and "_complete" in f for f in files):
            time.sleep(6)
            break
    print("== %s (%.0f초)" % (kind, time.time() - t0))
    for r, _, fs in os.walk(path):
        for f in fs:
            p = os.path.join(r, f)
            line = "   " + os.path.relpath(p, path)
            if f.endswith((".mp4", ".mp3", ".m4a", ".webm")) and "_complete" not in p:
                pr = subprocess.run([FFPROBE, "-v", "error", "-show_entries", "stream=codec_type,codec_name,height",
                                     "-of", "csv=p=0", p], capture_output=True).stdout.decode().strip().replace("\n", " | ")
                line += "   [" + pr + "]"
            print(line)


run("video", os.path.join(BASE, "yt_fmt_video"))
run("audio", os.path.join(BASE, "yt_fmt_audio"))
