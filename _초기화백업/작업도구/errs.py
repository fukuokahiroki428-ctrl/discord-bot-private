# -*- coding: utf-8 -*-
"""빌드 로그에서 MSVC 오류만 뽑아 파일 · 줄 · 번호 · 글로 — 같은 것은 하나로."""
import io
import re
import sys

log = sys.argv[1] if len(sys.argv) > 1 else "build1.log"
pat = re.compile(r"([A-Za-z]:[^()]+?)\((\d+)\):\s*(?:fatal )?error (C\d+|LNK\d+):\s*(.*)")
seen, out = set(), []
for line in io.open(log, encoding="utf-8", errors="replace"):
    m = pat.search(line)
    if not m:
        if " error LNK" in line:
            out.append(("link", 0, "LNK", line.strip()[:200]))
        continue
    f = m.group(1).replace("\\", "/").split("/windows/")[-1]
    key = (f, int(m.group(2)), m.group(3), m.group(4)[:120])
    if key in seen:
        continue
    seen.add(key)
    out.append(key)
by = {}
for f, ln, code, msg in out:
    by.setdefault(f, []).append((ln, code, msg))
for f in sorted(by):
    print("== %s (%d)" % (f, len(by[f])))
    for ln, code, msg in sorted(by[f])[: int(sys.argv[2]) if len(sys.argv) > 2 else 40]:
        print("  %6d %s %s" % (ln, code, msg[:150]))
