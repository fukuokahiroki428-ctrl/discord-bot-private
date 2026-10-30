# -*- coding: utf-8 -*-
"""매니페스트 이름을 맥과 같게 — 쓰는 것은 __ARCHIVE_MANIFEST__, 알아보는 것은 옛 이름까지."""
import io
import re

P = r"D:\새 폴더 (2)\Predormition-src\windows\src\core\HanishikiBackend.cpp"
raw = io.open(P, encoding="utf-8", newline="").read()
nl = "\r\n" if "\r\n" in raw else "\n"
s = raw.replace("\r\n", "\n")


def once(old, new, count=1):
    global s
    n = s.count(old)
    assert n == count, (n, old[:70])
    s = s.replace(old, new)


HELPER = '''
// ★ 산출물 폴더에 남기는 매니페스트 이름 — 맥(ueno)과 같다.
//   예전엔 "__CHERNOBYL_MANIFEST__", 윈도우는 한동안 "__PREDORMITION_MANIFEST__" 였다. 앱 이름이 바뀔 때마다
//   사용자의 백업 폴더마다 옛 이름이 박힌 파일이 쌓였다 — 그래서 브랜드를 빼고 역할로만 짓는다.
//   쓰는 것은 새 이름, 알아보는 것은 옛 이름까지(이미 쌓인 것들 때문에).
static const char *kManifestBase = "__ARCHIVE_MANIFEST__";
static bool isManifestName(const QString &fn)
{
    return fn.startsWith(QLatin1String("__ARCHIVE_MANIFEST"))
        || fn.startsWith(QLatin1String("__CHERNOBYL_MANIFEST"))
        || fn.startsWith(QLatin1String("__PREDORMITION_MANIFEST"));   // 윈도우 옛 판이 쓴 것
}
'''
# 첫 함수 정의 앞(파일 머리의 #include 덩어리 뒤)에 넣는다
m = re.search(r"\n(?:static |QString |bool |int |void |namespace )", s)
lines = s.split("\n")
last_inc = max(i for i, l in enumerate(lines[:400]) if l.startswith("#include") or l.startswith("#endif"))
lines.insert(last_inc + 1, HELPER)
s = "\n".join(lines)

once('(fn.startsWith("__PREDORMITION_MANIFEST") || fn.startsWith("__CHERNOBYL_MANIFEST"))', "isManifestName(fn)", 2)
once('(fname.startsWith("__PREDORMITION_MANIFEST") || fname.startsWith("__CHERNOBYL_MANIFEST"))', "isManifestName(fname)")
once('QString jsonPath = dir + "/__PREDORMITION_MANIFEST__.json";', 'QString jsonPath = dir + "/" + kManifestBase + ".json";')
once('QString txtPath = dir + "/__PREDORMITION_MANIFEST__.txt";', 'QString txtPath = dir + "/" + kManifestBase + ".txt";')
once('out << "💡 상세 정보: __PREDORMITION_MANIFEST__.json 에 모든 통계 + Top 50 파일 list\\n";',
     'out << QString("💡 상세 정보: %1.json 에 모든 통계 + Top 50 파일 list\\n").arg(kManifestBase);')
once("//   JSON (__PREDORMITION_MANIFEST__.json) + TXT (__PREDORMITION_MANIFEST__.txt) 둘 다 생성.",
     "//   JSON (__ARCHIVE_MANIFEST__.json) + TXT (__ARCHIVE_MANIFEST__.txt) 둘 다 생성.")
once('<< "--exclude" << "__PREDORMITION_MANIFEST__*"', '<< "--exclude" << "__ARCHIVE_MANIFEST__*" << "--exclude" << "__PREDORMITION_MANIFEST__*"', 2)
io.open(P, "w", encoding="utf-8", newline="").write(s.replace("\n", nl))
print("ok; helper inserted after line", last_inc + 1)
