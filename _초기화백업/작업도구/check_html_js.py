# -*- coding: utf-8 -*-
"""index.html 안의 <script> 블록을 하나씩 떼어 node --check 로 문법만 본다.

쓰는 법: python check_html_js.py <index.html>
- 블록마다 시작 줄과 결과를 찍는다. 하나라도 틀리면 종료 코드 1.
- 화면의 한 줄이 틀리면 그 <script> 블록 전체가 죽는다(탭이 통째로 먹통) — 그래서 블록 단위로 본다.
- 함께: id 중복, backend.X / penBackend.X 호출 이름 목록(--calls).
"""
import io
import os
import re
import subprocess
import sys
import tempfile

NODE = r"D:\새 폴더 (2)\tools\nodejs\node.exe"


def main():
    path = sys.argv[1]
    html = io.open(path, encoding="utf-8").read()
    bad = 0
    for m in re.finditer(r"<script(\s[^>]*)?>(.*?)</script>", html, re.S | re.I):
        attrs = m.group(1) or ""
        if "src=" in attrs or "application/json" in attrs or "text/template" in attrs:
            continue
        body = m.group(2)
        line = html.count("\n", 0, m.start(2)) + 1
        with tempfile.NamedTemporaryFile("w", suffix=".js", delete=False, encoding="utf-8") as f:
            # 줄 번호를 html 과 맞추려고 앞을 빈 줄로 채운다
            f.write("\n" * (line - 1) + body)
            tmp = f.name
        r = subprocess.run([NODE, "--check", tmp], capture_output=True)
        os.unlink(tmp)
        if r.returncode:
            bad += 1
            err = r.stderr.decode("utf-8", "replace").replace(tmp, "index.html")
            print("[문법 오류] <script> %d행부터:\n%s" % (line, "\n".join(err.splitlines()[:8])))
    ids = re.findall(r'\sid="([^"]+)"', html)
    dup = sorted({i for i in ids if ids.count(i) > 1})
    print("script 블록 문법 오류 %d개 · id 중복 %d개%s" % (bad, len(dup), (": " + ", ".join(dup[:40])) if dup else ""))
    if "--calls" in sys.argv:
        for obj in ("backend", "penBackend"):
            calls = sorted(set(re.findall(r"\b%s\.([A-Za-z_]\w*)\s*\(" % obj, html)))
            print("%s 호출 %d개: %s" % (obj, len(calls), " ".join(calls)))
    sys.exit(1 if bad else 0)


if __name__ == "__main__":
    main()
