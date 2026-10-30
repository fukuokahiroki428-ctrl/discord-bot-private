# -*- coding: utf-8 -*-
"""맥이 지난 맞춤(a17b4aa) 뒤에 한 일만 윈도우 지금 파일에 3-way 로 얹는다.

base = a17b4aa:mac/chernobyl/<F>, theirs = origin/ueno:mac/chernobyl/<F>, ours = windows/<F>.
--apply 를 주면 충돌 없는 파일은 저장소에 바로 쓰고, 충돌 있는 파일은 delta/out/<F> 에 표시째 남긴다.
"""
import io
import os
import subprocess
import sys

REPO = r"D:\새 폴더 (2)\Predormition-src"
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "delta")
BASE, THEIRS = "aa52d60", "origin/ueno"
FILES = ['resources/html/index.html', 'resources/tools/bluesky_daemon.py', 'src/core/Common.cpp', 'src/core/Common.h', 'src/core/Config.cpp', 'src/core/Config.h', 'src/core/HanishikiBackend.cpp', 'src/core/HanishikiBackend.h', 'src/platforms/BlueskyCollector.cpp', 'src/platforms/TwitterCollector.cpp', 'src/platforms/TwitterCollector.h', 'src/utils/ExcelWriter.cpp', 'src/utils/ExcelWriter.h']


def blob(ref, path):
    r = subprocess.run(["git", "-C", REPO, "show", "%s:mac/chernobyl/%s" % (ref, path)], capture_output=True)
    return r.stdout.decode("utf-8").replace("\r\n", "\n")


def main():
    apply = "--apply" in sys.argv
    tmp = os.path.join(OUT, "tmp")
    os.makedirs(tmp, exist_ok=True)
    for f in FILES:
        wp = os.path.join(REPO, "windows", *f.split("/"))
        raw = io.open(wp, "rb").read().decode("utf-8")
        crlf = "\r\n" in raw
        ours = raw.replace("\r\n", "\n")
        base, theirs = blob(BASE, f), blob(THEIRS, f)
        fo, fb, ft = (os.path.join(tmp, n) for n in ("o", "b", "t"))
        for p, s in ((fo, ours), (fb, base), (ft, theirs)):
            io.open(p, "w", encoding="utf-8", newline="\n").write(s)
        r = subprocess.run(["git", "merge-file", "-p", "--zdiff3", "-L", "windows", "-L", "mac@base", "-L", "mac@ueno",
                            fo, fb, ft], capture_output=True)
        merged = r.stdout.decode("utf-8")
        n = merged.count("<<<<<<< windows")
        changed = merged != ours
        if apply and n == 0 and changed:
            io.open(wp, "w", encoding="utf-8", newline="\r\n" if crlf else "\n").write(merged)
        elif n:
            dst = os.path.join(OUT, "out", *f.split("/"))
            os.makedirs(os.path.dirname(dst), exist_ok=True)
            io.open(dst, "w", encoding="utf-8", newline="\n").write(merged)
        print("%-40s 충돌 %d%s" % (f, n, "" if changed else " (바뀜 없음)"))


if __name__ == "__main__":
    main()
