# -*- coding: utf-8 -*-
"""설치기 이름을 맥과 같게 — ハンイシキ / Hanishiki.exe. AppId 는 그대로(기존 설치 위에 올라가 판올림으로 잡히게)."""
import io

P = r"D:\새 폴더 (2)\Predormition-src\windows\predormition.iss"
raw = io.open(P, encoding="utf-8-sig", newline="").read()
bom = io.open(P, "rb").read(3) == b"\xef\xbb\xbf"
nl = "\r\n" if "\r\n" in raw else "\n"
s = raw.replace("\r\n", "\n")


def once(old, new):
    global s
    assert s.count(old) == 1, (s.count(old), old[:60])
    s = s.replace(old, new)


once("""; Predormition Windows 단일 설치 파일 (Inno Setup 6)
; GitHub Actions 의 Deploy 단계가 만든 dist\\win\\ 전체를 하나의 Predormition_Setup.exe 로 패키징.""",
     """; ハンイシキ(옛 이름 Predormition) Windows 단일 설치 파일 (Inno Setup 6)
; GitHub Actions 의 Deploy 단계가 만든 dist\\win\\ 전체를 하나의 Hanishiki_Setup.exe 로 패키징.
; ★ 이름은 맥과 같다(사용자 결정 2026-10-09). AppId 는 옛 Predormition 그대로 둔다 — 그래야 이미 깐 사람의 설치
;   위에 판올림으로 올라가고(같은 폴더 · 제거 항목 하나), 옛 exe · 바로가기는 [InstallDelete] 가 치운다.""")
once('#define MyAppName    "Predormition"', '#define MyAppName    "ハンイシキ"')
once('#define MyAppExeName "Predormition.exe"', '#define MyAppExeName "Hanishiki.exe"')
once("AppPublisher=Predormition", "AppPublisher=ishikawa-Illusion")
once("DefaultDirName={localappdata}\\Programs\\Predormition", "DefaultDirName={localappdata}\\Programs\\Hanishiki")
once("OutputBaseFilename=Predormition_Setup", "OutputBaseFilename=Hanishiki_Setup")
once("""[Icons]
Name: "{autoprograms}\\Predormition"; Filename: "{app}\\{#MyAppExeName}"
Name: "{autodesktop}\\Predormition"; Filename: "{app}\\{#MyAppExeName}"; Tasks: desktopicon

[Run]
Filename: "{app}\\{#MyAppExeName}"; Description: "{cm:LaunchProgram,Predormition}"; Flags: nowait postinstall skipifsilent
""", """[Icons]
Name: "{autoprograms}\\{#MyAppName}"; Filename: "{app}\\{#MyAppExeName}"
Name: "{autodesktop}\\{#MyAppName}"; Filename: "{app}\\{#MyAppExeName}"; Tasks: desktopicon

[InstallDelete]
; 옛 이름의 exe · 바로가기 — 남으면 사용자가 옛 exe 를 눌러 데이터가 없는 빈 앱을 띄운다
;   (새 앱이 처음 켤 때 %APPDATA%\\Predormition 을 Hanishiki 로 옮겨 가므로).
Type: files; Name: "{app}\\Predormition.exe"
Type: files; Name: "{autoprograms}\\Predormition.lnk"
Type: files; Name: "{autodesktop}\\Predormition.lnk"

[Run]
Filename: "{app}\\{#MyAppExeName}"; Description: "{cm:LaunchProgram,{#MyAppName}}"; Flags: nowait postinstall skipifsilent
""")

out = s.replace("\n", nl)
io.open(P, "w", encoding="utf-8-sig" if bom else "utf-8", newline="").write(out)
print("ok bom=%s" % bom)
