# -*- coding: utf-8 -*-
"""followups.md 와 빌드 오류를 '파일 주인' 별로 나눠 merge/fix/<주인>.md 로."""
import io
import os
import re
import subprocess

S = os.path.dirname(os.path.abspath(__file__))
OWNERS = {
    "A1": ["src/core/HanishikiBackend.cpp"],
    "A2": ["src/core/HanishikiBackend.h", "src/core/Config.h", "src/core/Config.cpp"],
    "A3": ["src/core/Common.cpp", "src/core/Common.h", "src/utils/HttpClient.cpp", "src/utils/HttpClient.h",
           "src/utils/FileHelper.cpp", "src/utils/FileHelper.h", "src/utils/JsonShape.h", "src/utils/ExcelWriter.cpp"],
    "A4": ["src/core/MainWindow.cpp", "src/core/MainWindow.h", "src/main.cpp", "src/core/TerminalWindow.cpp",
           "src/core/TerminalWindow.h", "CMakeLists.txt", "scripts/win_install_ai.ps1"],
    "A5": ["src/platforms/RealChromeCrawler.cpp", "src/platforms/RealChromeCrawler.h",
           "src/platforms/PenChromeCrawler.cpp", "src/platforms/PenChromeCrawler.h", "src/platforms/SiteCrawler.cpp",
           "src/platforms/SiteCrawler.h", "src/core/PenBackend.cpp"],
    "A6": ["src/utils/SelfRepair.h", "src/platforms/TwitterCollector.cpp", "src/platforms/TwitterCollector.h",
           "resources/tools/twitter_daemon.py", "resources/tools/bluesky_daemon.py", "resources/tools/socks_relay.py",
           "src/platforms/BlueskyCollector.cpp", "src/platforms/BlueskyCollector.h", "src/utils/ContentSecurityScanner.cpp"],
}


def owner_of(path):
    p = path.replace("windows/", "").strip()
    for k, fs in OWNERS.items():
        if p in fs:
            return k
    return None


def main():
    os.makedirs(os.path.join(S, "merge", "fix"), exist_ok=True)
    txt = io.open(os.path.join(S, "merge", "followups.md"), encoding="utf-8").read()
    items = re.split(r"(?=^### \[)", txt, flags=re.M)
    buckets = {k: [] for k in OWNERS}
    other = []
    for it in items:
        m = re.match(r"^### \[(G\d+)\] (.+?) \(", it)
        if not m:
            continue
        files = re.split(r"\s*[·/,]\s*(?=windows/|src/|CMake|resources/|scripts/)|\s+·\s+", m.group(2))
        hit = set()
        for f in files:
            o = owner_of(f)
            if o:
                hit.add(o)
        if not hit:
            other.append(it)
        for o in hit:
            buckets[o].append(it)
    errs = subprocess.run(["python", os.path.join(S, "errs.py"), os.path.join(S, "build1.log"), "400"],
                          capture_output=True, executable=r"D:\새 폴더 (2)\Predormition\python_env\python.exe",
                          env=dict(os.environ, PYTHONIOENCODING="utf-8")).stdout.decode("utf-8")
    blocks = re.split(r"(?=^== )", errs, flags=re.M)
    for k, fs in OWNERS.items():
        eb = [b for b in blocks if any(b.startswith("== " + f) or ("/" + f + " (") in b.split("\n")[0] for f in fs)]
        with io.open(os.path.join(S, "merge", "fix", k + ".md"), "w", encoding="utf-8") as fo:
            fo.write("# %s — 맡은 파일: %s\n\n## 첫 빌드 오류(build_hanishiki, 맡은 파일 것만)\n\n```\n%s```\n\n## 충돌 밖 손볼 것(풀이 에이전트가 적은 것, 겹치는 항목 있음)\n\n%s"
                     % (k, ", ".join(fs), "".join(eb) or "(없음)\n", "".join(buckets[k]) or "(없음)\n"))
        print(k, "followups", len(buckets[k]), "err-blocks", len(eb))
    with io.open(os.path.join(S, "merge", "fix", "OTHER.md"), "w", encoding="utf-8") as fo:
        fo.write("".join(other))
    print("주인 없음", len(other))


if __name__ == "__main__":
    main()
