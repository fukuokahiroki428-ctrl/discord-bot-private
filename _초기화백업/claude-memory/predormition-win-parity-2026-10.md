---
name: predormition-win-parity-2026-10
description: "2026-10-09 사용자 결정 — 윈도우를 맥(ueno)과 같은 앱으로 맞춘다(크롤링만 윈도우 것), 이름 ハンイシキ, 꾸러미 공유"
metadata:
  node_type: memory
  type: project
  originSessionId: f8ffc228-19d9-4b79-92c2-30d7753a5e49
  modified: 2026-10-25T09:22:10.666Z
---

2026-10-09 사용자가 맥의 전보(WINDOWS_HANDOFF.md 10-02 ~ 10-09 절)를 보고 정한 것:

- **범위: 전부.** 윈도우를 맥 `origin/ueno` 와 같은 앱으로 맞춘다. 크롤링 탭(経済産業省 · SiteCrawler ·
  RealChromeCrawler 의 크롤 기능 · PenChromeCrawler · PenBackend)만 윈도우 것을 유지하되, 맥이 적은 그 안의 버그 고침은 받는다.
- **이름도 맥과 같게** — 표시 이름 ハンイシキ, ASCII 이름 Hanishiki(데이터 폴더·exe). 판 번호는 따로 묻지 않았다.
  윈도우 설치기·업데이트가 숫자를 비교하므로 숫자는 계속 올리는 쪽(4.1.1 → 4.2.x)이 안전하다고 보고 진행.
- **고침 꾸러미는 맥과 한 갈래(hotfix-mac) 공유** — 맥이 서명, 윈도우는 같은 공개 열쇠를 박고 CNG 로 검증.
- **떠 있는 수집기 셋(InstagramCollector · DiscordCollector · YouTubeDownloader) 삭제.**

**Why:** 사용자 말 "이번에는 맥 버전과 같게 할 것이다. 단 하나만 다르고 그것은 크롤링 기능이도다."
맥을 먼저 완성(r42)한 뒤 윈도우 차례로 정해 두었다.

**진행(2026-10-17):** 다 맞춰 main 에 올림(2e762fd, VERSION 4.2.0, 가지 win-parity 를 ff). 이 PC 의 무인 앱을
새 판으로 갈아탔다 — exe `D:\Predormition-src\windows\build_hanishiki\Hanishiki.exe`(build_local 의 옛 Predormition.exe 는 그대로 둠),
데이터 `%APPDATA%\Hanishiki`(옛 Predormition 을 rename 으로 이어받음), 설정 `hanishiki_config.json`, 기록 파일 이름은
여전히 `predormition_log.txt`. 갈아타기 전 설정 백업 `D:\PredormitionTest\config-backup\before-hanishiki-20261017-045538`.
되돌리기 스크립트 `D:\PredormitionTest\되돌리기_Predormition으로.ps1`(Hanishiki→Predormition rename + miyo_config 복사, BOM 있음),
갈아타기 스크립트 `D:\PredormitionTest\갈아타기_Hanishiki로.ps1`.
새 빌드는 build_hanishiki 에 따로(옛 앱이 build_local 의 html·도구를 읽으므로 섞지 않으려고), MSVC /bigobj 필요.
**이제 무인 앱이 build_hanishiki 에서 돈다** — 개발 빌드는 build_dev(-DAPP_NAME=HanishikiDev, exe HanishikiDev.exe,
데이터 %APPDATA%\HanishikiDev). ★ HanishikiDev 를 빈 채로 띄우면 이어받기 규칙이 진짜 %APPDATA%\Hanishiki 를 rename 해 가져간다 —
띄우기 전에 반드시 사본으로 채울 것(D:\PredormitionTest\appdata_hanishiki_test_20261017 에서 복사). 두 앱은 ABIWA.lock 을 같이 써
동시에 못 뜬다(시험 동안 무인 앱을 잠깐 끔). 시험 뒤 무인 앱을 끈 채 build_hanishiki 를 다시 빌드(링크 · 배포)하고 켠다.
2026-10-25 사용자 승인으로 HKCU\...\Run 에 'Hanishiki' = "D:\Predormition-src\windows\build_hanishiki\Hanishiki.exe" 등록(재부팅 뒤 자동 시작).
맥 전보 받는 법: 지난 맞춤 이후 ueno 변경만 3-way(scratchpad merge_delta.py — BASE 를 지난번 ueno 끝으로) — r43·r44·r45 를 이렇게 받음.
시험용 데이터 사본은 `D:\PredormitionTest\appdata_hanishiki_test_20261017`(사용자 쿠키 사본 포함 — 지워도 됨).

**How to apply:** 맥 코드는 반드시 `origin/ueno` 에서(`main` 의 mac/chernobyl 은 죽은 사본). ueno 를 main 에 merge/cherry-pick
하지 말 것. 맥 파일을 통째로 덮으면 윈도우 전용 고침(긴 경로 · ansiSafePath · escUrl · TerminalWindow · 테두리 없는 창 등,
handoff 10-02 §5)이 사라진다. 이름을 바꾸면 첫 실행 때 %APPDATA%\Predormition 이 Hanishiki 로 rename 되므로 옛 빌드와 새 빌드를
번갈아 띄우면 안 된다. [[predormition-mac-parity]] [[predormition-install-junction]]
