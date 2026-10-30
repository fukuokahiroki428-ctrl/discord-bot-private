# -*- coding: utf-8 -*-
"""delta/out 의 충돌 다섯 곳을 풀어 저장소에 쓴다."""
import io
import os
import re

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = r"D:\새 폴더 (2)\Predormition-src\windows"
PAT = re.compile(r"<<<<<<< windows\n(.*?)\|\|\|\|\|\|\| mac@a17b4aa\n.*?=======\n(.*?)>>>>>>> mac@ueno\n", re.S)


def rd(n):
    t = io.open(os.path.join(HERE, n), encoding="utf-8").read().replace("\r\n", "\n")
    return t if t.endswith("\n") else t + "\n"


def solve(rel, fns):
    src = io.open(os.path.join(HERE, "out", *rel.split("/")), encoding="utf-8").read()
    blocks = list(PAT.finditer(src))
    assert len(blocks) == len(fns), (rel, len(blocks))
    out, last = [], 0
    for m, fn in zip(blocks, fns):
        out.append(src[last:m.start()])
        out.append(fn(m.group(1), m.group(2)))
        last = m.end()
    out.append(src[last:])
    s = "".join(out)
    assert "<<<<<<<" not in s and ">>>>>>>" not in s
    dst = os.path.join(REPO, *rel.split("/"))
    crlf = b"\r\n" in io.open(dst, "rb").read()
    io.open(dst, "w", encoding="utf-8", newline="\r\n" if crlf else "\n").write(s)
    print("ok", rel)


# organize.py — 맥의 missing 칸 + 윈도우 긴 경로 접두어
solve("resources/tools/organize.py", [
    lambda w, m: m.replace("dest = os.path.expanduser((rule.get('dest') or '').strip())",
                           "dest = _ext(os.path.expanduser((rule.get('dest') or '').strip()))")])
# Common.cpp — maskSecret(윈도우에만 이 자리) + 맥 volumeTopOf 에 윈도우 드라이브 · UNC / freeSpace 는 윈도우 접두어 + 맥 mountCheck
solve("src/core/Common.cpp", [lambda w, m: rd("res_common_1.txt"), lambda w, m: rd("res_common_2.txt")])
# HanishikiBackend.cpp — 윈도우 안내 글(SFTP 꼴까지) + 맥의 return false(이제 bool)
solve("src/core/HanishikiBackend.cpp", [lambda w, m: w.replace("        return;\n", "        return false;\n")])
# HanishikiBackend.h — 맥 새 선언 + 윈도우 원격 백업 선언(맥은 다른 자리, 윈도우는 여기 한 벌)
solve("src/core/HanishikiBackend.h", [lambda w, m: m + w.split("\n", 1)[1]])
