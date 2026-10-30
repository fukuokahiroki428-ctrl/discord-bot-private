# -*- coding: utf-8 -*-
"""풀이(merge/decisions.json)를 merge/out 의 충돌 블록에 정확히 끼워 merge/resolved 로 쓴다.

decisions.json: {"<hunk_id>": {"mode": ..., "custom_path": "<절대 경로 또는 ''>"}, ...}
충돌 블록은 파일 안 순서(#001, #002 …)로 센다 — split_hunks.py 와 같은 규칙.
--check 만 주면 쓰지 않고 빠진 조각 · 깨진 풀이만 보고한다.
"""
import io
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "merge", "out")
RES = os.path.join(HERE, "merge", "resolved")


def sides(block):
    a = next(i for i, x in enumerate(block) if x.startswith("|||||||"))
    b = block.index("=======")
    return block[1:a], block[b + 1:-1]


def main():
    check = "--check" in sys.argv
    dec = json.load(io.open(os.path.join(HERE, "merge", "decisions.json"), encoding="utf-8"))
    used, problems = set(), []
    for root, _, files in os.walk(OUT):
        for fn in files:
            p = os.path.join(root, fn)
            rel = os.path.relpath(p, OUT).replace("\\", "/")
            raw = io.open(p, encoding="utf-8", newline="").read()
            crlf = "\r\n" in raw
            lines = raw.replace("\r\n", "\n").split("\n")
            if not any(l.startswith("<<<<<<< windows") for l in lines):
                if not check and rel != "resources/html/index.html":
                    dst = os.path.join(RES, *rel.split("/"))
                    os.makedirs(os.path.dirname(dst), exist_ok=True)
                    io.open(dst, "w", encoding="utf-8", newline="\r\n" if crlf else "\n").write("\n".join(lines))
                continue
            if rel == "resources/html/index.html":
                continue
            out, i, n = [], 0, 0
            while i < len(lines):
                if lines[i].startswith("<<<<<<< windows"):
                    j = i
                    while not lines[j].startswith(">>>>>>> mac@ueno"):
                        j += 1
                    n += 1
                    hid = "%s#%03d" % (rel, n)
                    w, m = sides(lines[i:j + 1])
                    d = dec.get(hid)
                    if not d:
                        problems.append("풀이 없음: " + hid)
                        out.extend(lines[i:j + 1])
                    else:
                        used.add(hid)
                        mode = d["mode"]
                        if mode == "windows":
                            out.extend(w)
                        elif mode == "mac":
                            out.extend(m)
                        elif mode == "windows_then_mac":
                            out.extend(w + m)
                        elif mode == "mac_then_windows":
                            out.extend(m + w)
                        elif mode == "custom":
                            cp = d.get("custom_path") or ""
                            if not cp or not os.path.exists(cp):
                                problems.append("custom 파일 없음: %s (%s)" % (hid, cp))
                                out.extend(lines[i:j + 1])
                            else:
                                t = io.open(cp, encoding="utf-8").read().replace("\r\n", "\n")
                                if t.endswith("\n"):
                                    t = t[:-1]
                                if any(x.startswith(("<<<<<<<", "|||||||", ">>>>>>>")) for x in t.split("\n")):
                                    problems.append("custom 에 충돌 표시가 남음: " + hid)
                                if t != "":
                                    out.extend(t.split("\n"))
                        else:
                            problems.append("모르는 mode %s: %s" % (mode, hid))
                            out.extend(lines[i:j + 1])
                    i = j + 1
                else:
                    out.append(lines[i])
                    i += 1
            if not check:
                dst = os.path.join(RES, *rel.split("/"))
                os.makedirs(os.path.dirname(dst), exist_ok=True)
                io.open(dst, "w", encoding="utf-8", newline="\r\n" if crlf else "\n").write("\n".join(out))
    extra = sorted(set(dec) - used)
    for e in extra:
        problems.append("쓰이지 않은 풀이: " + e)
    print("조각 %d개 적용, 문제 %d건" % (len(used), len(problems)))
    for pr in problems:
        print("  " + pr)


if __name__ == "__main__":
    main()
