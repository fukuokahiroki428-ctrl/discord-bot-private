# -*- coding: utf-8 -*-
"""맥(ueno)이 갈라진 뒤(f7a1500) 바꾼 것을 윈도우 지금 파일에 3-way 로 얹어 본다 — 시험만.

base   = f7a1500 의 mac/chernobyl/<F>        (맥이 갈라질 때)
theirs = origin/ueno 의 mac/chernobyl/<F>    (맥 지금)
ours   = windows/<F> 작업 트리                 (윈도우 지금)

base→theirs 가 '맥이 한 일' 이고, 그것만 윈도우 위에 얹는다. 윈도우와 맥이 처음부터 달랐던
자리(Q_OS_WIN 등)는 base→ours 쪽 차이라 그대로 남고, 둘이 같은 자리를 고친 곳만 충돌로 나온다.
결과는 scratchpad/merge/out/<windows 경로> 에, 요약은 merge/summary.tsv 에. 저장소는 건드리지 않는다.
"""
import io
import os
import subprocess
import sys

REPO = r"D:\새 폴더 (2)\Predormition-src"
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "merge")
BASE, THEIRS = "f7a1500", "origin/ueno"
CLASS_FROM, CLASS_TO = "HanishikiBackend", "HanishikiBackend"


def git(*a, ok_fail=False):
    r = subprocess.run(["git", "-C", REPO] + list(a), capture_output=True)
    if r.returncode and not ok_fail:
        raise RuntimeError(r.stderr.decode("utf-8", "replace"))
    return r.stdout if not r.returncode else None


def blob(ref, path):
    b = git("show", "%s:%s" % (ref, path), ok_fail=True)
    return None if b is None else b.decode("utf-8", "replace").replace("\r\n", "\n")


def classify(rel):
    if "singlefile_extension/" in rel:
        return "singlefile"
    if rel.startswith(("akashi/", "docs/")) or rel.endswith((".sh", ".plist.in", ".icns")):
        return "mac-tooling"
    if rel.startswith("tools/"):
        return "mac-tooling"
    if rel.startswith(("src/", "resources/html/", "resources/tools/")) or rel == "CMakeLists.txt":
        return "merge"
    return "other"


def main():
    names = git("diff", "--name-status", "--no-renames", BASE, THEIRS, "--", "mac/chernobyl").decode("utf-8")
    rows = []
    for line in names.splitlines():
        st, path = line.split("\t", 1)
        rel = path[len("mac/chernobyl/"):]
        cat = classify(rel)
        wrel = rel.replace(CLASS_FROM, CLASS_TO)
        wpath = os.path.join(REPO, "windows", *wrel.split("/"))
        if cat != "merge":
            rows.append((cat, st, rel, wrel, "", "", ""))
            continue
        base = blob(BASE, path)
        theirs = blob(THEIRS, path)
        exists = os.path.exists(wpath)
        if st == "D":
            rows.append(("mac-deleted", st, rel, wrel, "win-has" if exists else "win-none", "", ""))
            continue
        if not exists:
            rows.append(("new-on-mac" if base is None else "win-missing", st, rel, wrel, "", "", ""))
            continue
        raw = io.open(wpath, "rb").read()
        crlf = b"\r\n" in raw
        ours = raw.decode("utf-8", "replace").replace("\r\n", "\n")
        if base is None and rel.startswith("src/core/TerminalWindow."):
            # 맥은 윈도우 TerminalWindow 를 가져다 고쳤다(9dadd2c) — 그때의 윈도우 판을 공통 조상으로
            base = blob("971b91b", "windows/" + rel)
        if base is None:
            base = ""
        base = base.replace(CLASS_FROM, CLASS_TO)
        theirs = theirs.replace(CLASS_FROM, CLASS_TO)
        tmp = os.path.join(OUT, "tmp")
        os.makedirs(tmp, exist_ok=True)
        fo, fb, ft = (os.path.join(tmp, n) for n in ("ours", "base", "theirs"))
        for f, s in ((fo, ours), (fb, base), (ft, theirs)):
            io.open(f, "w", encoding="utf-8", newline="\n").write(s)
        r = subprocess.run(["git", "merge-file", "-p", "--zdiff3", "-L", "windows", "-L", "mac@fork", "-L", "mac@ueno",
                            fo, fb, ft], capture_output=True)
        merged = r.stdout.decode("utf-8", "replace")
        nconf = merged.count("\n<<<<<<< windows") + (1 if merged.startswith("<<<<<<< windows") else 0)
        # 충돌 안 줄 수
        cl, inside = 0, False
        for ln in merged.split("\n"):
            if ln.startswith("<<<<<<< windows"):
                inside = True
            elif ln.startswith(">>>>>>> mac@ueno"):
                inside = False
            elif inside:
                cl += 1
        dst = os.path.join(OUT, "out", *wrel.split("/"))
        os.makedirs(os.path.dirname(dst), exist_ok=True)
        io.open(dst, "w", encoding="utf-8", newline="\r\n" if crlf else "\n").write(merged)
        mac_delta = sum(1 for l in subprocess.run(["git", "diff", "--no-index", "--numstat", fb, ft],
                                                   capture_output=True).stdout.decode().splitlines())
        ins = subprocess.run(["git", "diff", "--no-index", "--numstat", fb, ft], capture_output=True).stdout.decode().split()
        delta = ("+%s/-%s" % (ins[0], ins[1])) if len(ins) >= 2 else "0"
        rows.append(("merge", st, rel, wrel, delta, str(nconf), str(cl)))
    with io.open(os.path.join(OUT, "summary.tsv"), "w", encoding="utf-8") as f:
        for r in rows:
            f.write("\t".join(r) + "\n")
    cats = {}
    for r in rows:
        cats.setdefault(r[0], []).append(r)
    for c, rs in sorted(cats.items()):
        print("== %s (%d)" % (c, len(rs)))
        if c == "singlefile":
            continue
        for r in sorted(rs, key=lambda r: -int(r[5] or 0)):
            print("   %-2s %-55s %-12s conf=%-4s lines=%s" % (r[1], r[3], r[4], r[5], r[6]))


if __name__ == "__main__":
    main()
