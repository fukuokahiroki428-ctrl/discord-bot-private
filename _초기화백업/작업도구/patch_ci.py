# -*- coding: utf-8 -*-
"""CI 의 exe · 산출물 이름을 맥과 같은 이름(Hanishiki)으로."""
import io

P = r"D:\새 폴더 (2)\Predormition-src\.github\workflows\build.yml"
raw = io.open(P, encoding="utf-8", newline="").read()
nl = "\r\n" if "\r\n" in raw else "\n"
s = raw.replace("\r\n", "\n")
pairs = [
    ("name: Windows Build (Predormition)", "name: Windows Build (ハンイシキ)"),
    ("            -DAPP_NAME=Predormition `\n            -DAPP_ID=com.predormition.app",
     "            -DAPP_NAME=Hanishiki `\n            -DAPP_ID=com.hanishiki.app"),
    ("# exe 찾기 (Predormition.exe / 구 이름 fallback)", "# exe 찾기 (Hanishiki.exe / 구 이름 fallback)"),
    ('Where-Object { $_.Name -match "Predormition|Chernobyl|Miyo" }', 'Where-Object { $_.Name -match "Hanishiki|Predormition|Chernobyl|Miyo" }'),
    ('Copy-Item $exe.FullName "$dist/Predormition.exe" -Force', 'Copy-Item $exe.FullName "$dist/Hanishiki.exe" -Force'),
    ('--no-system-d3d-compiler "$dist/Predormition.exe"', '--no-system-d3d-compiler "$dist/Hanishiki.exe"'),
    ('"Predormition.exe"   = "본체 실행 파일"', '"Hanishiki.exe"      = "본체 실행 파일"'),
    ("AppData\\Local\\Programs\\Predormition\\ (약 60자)", "AppData\\Local\\Programs\\Hanishiki\\ (약 57자)"),
    ("name: Predormition-Windows-${{ github.sha }}", "name: Hanishiki-Windows-${{ github.sha }}"),
    ("dist 전체를 Predormition_Setup.exe 하나로", "dist 전체를 Hanishiki_Setup.exe 하나로"),
    ("name: Predormition-Setup-${{ github.sha }}\n          path: windows/installer_out/Predormition_Setup.exe",
     "name: Hanishiki-Setup-${{ github.sha }}\n          path: windows/installer_out/Hanishiki_Setup.exe"),
    ('$out = "installer_out/Predormition_Portable.zip"', '$out = "installer_out/Hanishiki_Portable.zip"'),
    ("            windows/installer_out/Predormition_Setup.exe\n            windows/installer_out/Predormition_Portable.zip",
     "            windows/installer_out/Hanishiki_Setup.exe\n            windows/installer_out/Hanishiki_Portable.zip"),
]
for a, b in pairs:
    assert s.count(a) == 1, (s.count(a), a[:60])
    s = s.replace(a, b)
io.open(P, "w", encoding="utf-8", newline="").write(s.replace("\n", nl))
print("ok; 남은 Predormition:", [l.strip()[:80] for l in s.split("\n") if "Predormition" in l])
