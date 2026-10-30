# -*- coding: utf-8 -*-
"""merge/out 의 충돌 조각을 하나씩 떼어 merge/hunks/<id>.md 로 — 에이전트가 하나씩 풀게.

조각마다: 윈도우 경로 · 몇 번째 · 둘러싼 함수 · 앞뒤 문맥 · 세 쪽(windows / mac@fork / mac@ueno).
index.html 은 통째로 받으므로 뺀다. hunks/index.json 에 목록(크기·함수)을 남긴다.
"""
import io
import json
import os
import re

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "merge", "out")
HUNKS = os.path.join(HERE, "merge", "hunks")
CTX = 30
FUNC = re.compile(r"^(?:[A-Za-z_][\w:<>,\*&\s]*?\s)?[\*&]?(?:[A-Za-z_]\w*::)+~?[A-Za-z_]\w*\s*\(|^(?:static\s+)?[A-Za-z_][\w:<>,\*&\s]*\s[\*&]?[A-Za-z_]\w*\s*\([^;]*$|^def\s+\w+|^class\s+\w+|^async\s+def\s+\w+|^\s{4}def\s+\w+")


def enclosing(lines, i):
    for j in range(i, -1, -1):
        ln = lines[j]
        if ln.startswith(("<<<<<<<", "|||||||", "=======", ">>>>>>>")):
            continue
        if FUNC.match(ln) and not ln.lstrip().startswith(("//", "#", "*", "return", "if", "else", "for", "while")):
            return "%d: %s" % (j + 1, ln.strip()[:160])
    return "(파일 머리)"


def main():
    os.makedirs(HUNKS, exist_ok=True)
    index = []
    for root, _, files in os.walk(OUT):
        for fn in files:
            p = os.path.join(root, fn)
            rel = os.path.relpath(p, OUT).replace("\\", "/")
            if rel == "resources/html/index.html":
                continue
            text = io.open(p, encoding="utf-8", newline="").read().replace("\r\n", "\n")
            lines = text.split("\n")
            n = 0
            i = 0
            while i < len(lines):
                if lines[i].startswith("<<<<<<< windows"):
                    start = i
                    j = i
                    while not lines[j].startswith(">>>>>>> mac@ueno"):
                        j += 1
                    end = j
                    n += 1
                    hid = "%s#%03d" % (rel, n)
                    block = lines[start:end + 1]
                    # 세 쪽 크기
                    a = block.index(next(x for x in block if x.startswith("|||||||")))
                    b = block.index("=======")
                    sizes = (a - 1, b - a - 1, len(block) - b - 2)
                    before = lines[max(0, start - CTX):start]
                    after = lines[end + 1:end + 1 + CTX]
                    fname = hid.replace("/", "__").replace("#", "__") + ".md"
                    body = [
                        "# 충돌 조각 %s" % hid,
                        "",
                        "- 윈도우 파일: `windows/%s` (합친 결과에서 %d–%d 줄)" % (rel, start + 1, end + 1),
                        "- 둘러싼 함수: `%s`" % enclosing(lines, start),
                        "- 크기: windows %d줄 · mac@fork %d줄 · mac@ueno %d줄" % sizes,
                        "",
                        "## 앞 문맥 (%d줄)" % len(before),
                        "```",
                    ] + before + ["```", "", "## 충돌 (diff3: windows / mac@fork / mac@ueno)", "```"] + block + [
                        "```", "", "## 뒤 문맥 (%d줄)" % len(after), "```"] + after + ["```", ""]
                    io.open(os.path.join(HUNKS, fname), "w", encoding="utf-8", newline="\n").write("\n".join(body))
                    index.append({"id": hid, "file": rel, "n": n, "hunk_file": fname, "line": start + 1,
                                  "func": enclosing(lines, start), "win": sizes[0], "base": sizes[1], "mac": sizes[2]})
                    i = end + 1
                else:
                    i += 1
    index.sort(key=lambda h: (h["file"], h["n"]))
    io.open(os.path.join(HUNKS, "index.json"), "w", encoding="utf-8").write(json.dumps(index, ensure_ascii=False, indent=1))
    tot = sum(h["win"] + h["base"] + h["mac"] for h in index)
    print("조각 %d개, 줄 합 %d" % (len(index), tot))
    big = sorted(index, key=lambda h: -(h["win"] + h["mac"]))[:25]
    for h in big:
        print("%-45s win=%4d base=%4d mac=%4d  %s" % (h["id"], h["win"], h["base"], h["mac"], h["func"][:90]))


if __name__ == "__main__":
    main()
