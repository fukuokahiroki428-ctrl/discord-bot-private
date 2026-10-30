# 조립 뒤 손보기 — 공통 결정 (모든 주인이 같은 쪽으로)

저장소 `D:\새 폴더 (2)\Predormition-src` (정션 `D:\Predormition-src`), 가지 `win-parity`.
방금 커밋 `83281d3` 이 3-way 조립본이다. 지금 작업 트리의 `windows/` 파일을 직접 고친다.
맥 원본은 `git show origin/ueno:mac/chernobyl/<경로>`, 조립 전 윈도우는 `git show 93237dd:windows/<경로>`.
규칙 원문: `<scratch>\merge\RULES.md` (꼭 읽을 필요는 없다 — 아래가 요약이다).

## 목표

윈도우를 맥(ueno)과 **같은 앱**으로. 크롤 탭(PEN · PenBackend · PenChromeCrawler)만 윈도우 것이되 맥의 버그 고침은 받는다.
윈도우 플랫폼에 필요한 것(260자 긴 경로 · Q_OS_WIN · curl.exe · DPAPI · TerminalWindow · 테두리 없는 창 · .bat 의 % 이스케이프)은 지킨다.
**받은 파일은 맥과 바이트까지 같아야 한다**(파일 이름 · 메타데이터 · 화질) — 사용자가 처음부터 못 박은 기준.

## 같은 일이 두 벌이면 — 맥 판 하나만

조립 결과에는 윈도우가 먼저 만들고 맥이 받아 가 고친 기능이 **두 벌** 남은 곳이 많다(빌드 오류 C2084 · C2535 대부분).
원칙: **맥 판을 남기고 윈도우 판을 지운다.** 단 윈도우 판에만 있는 윈도우 전용 세부가 있으면 맥 판 안에 `#ifdef Q_OS_WIN` 으로 다시 얹는다.
선언(헤더)과 정의(cpp)가 같은 쪽으로 맞아야 한다 — 맡은 파일 밖과 짝이 맞아야 하면 아래 결정대로 하면 짝이 맞는다.

## 갈래별 결정

1. **프록시 — 맥 층을 통째로.** 맥이 윈도우의 '이름 붙은 프로필' 모델을 받아 다시 짰다(971dcd9 · P1–P11).
   남길 것(맥): `Common::setProxyConfig/proxyEnabled/proxyUrl/setThreadProxy(6인자)/clearThreadProxy/proxyLocalRelayUrl/proxyExitTag/stopProxyRelay`,
   `Config::takeProxyMigrationNote/migrateLegacyProxy`, `HanishikiBackend::getProxyProfiles/setProxyProfiles/proxyUrl(const)/proxyForAccount/testProxyProfile/setAccountProxy/applyAccountProxyToCurrentThread`,
   `proxyProblem`(모든 판 입구의 죽은 프록시 확인), `HttpClient::applyGlobalProxy`(스레드 프록시를 따름), `Common::bundledProcessEnv` 의 ALL_PROXY 주입, 캡처 Chrome 출구 `setProxyServer`+중계기(`socks_relay.py`, 윈도우에서도 python_env 로 돈다).
   지울 것(윈도우 옛 층): `resolveProxyUrlFor`, `m_proxyPerTrack(+Mutex)`, 수집기별 `setProxy(resolveProxyUrlFor(...))`, 윈도우 `getProxyProfiles/setProxyProfiles/testProxy(const QString&)/static proxyUrl/proxyForAccount` 정의 · 선언, `proxyUsable/proxyReachable` 과 그 호출.
   ★ 윈도우 갈래: `proxyProblem` · `testProxyProfile` 의 curl 은 `#ifdef Q_OS_WIN` 이면 `"curl"`(System32 curl.exe) · `-o NUL`, 아니면 `/usr/bin/curl` · `/dev/null`. 자격증명은 지금처럼 ALL_PROXY 환경 변수로만.
2. **자가진단 · 수리 도우미** — 맥 판(맥이 윈도우 자가진단 화면을 받아 감). `openDiagnosticsFolder` · `runSelfDiagnosis` · `loadLastSelfDiagnosis` · `openSelfDiagnosisFolder` · `pushSelfDiagnosisReport` 는 하나씩. SelfRepair.h 의 `stateMutex/lastReportRef/notifierRef/setNotifier/notify/reportPath/lastReport/maintenanceRunning` 도 하나씩. 윈도우 전용(ansiSafePath · 스토어 스텁 python 건너뛰기 · 종료 코드 확인 · 30분 주기 점검 runPeriodicUpdateAsync · setBusyCheck)은 지킨다.
3. **재시작 뒤 이어 돌기** — 맥 `autoResumeWatchers()` 하나. 생성자의 윈도우 singleShot 두 블록 삭제. 감시 대상이 비었을 때의 경고는 지운다(윈도우는 naikakukaiResume 기본값 true — 처음 쓰는 사람에게 조용히). start/stop 의 Resume 저장은 맥 줄(바뀔 때만) 하나.
4. **内閣会 디스크 알림** — 맥 블록(`m_naikakukaiDiskGoneLogged`) 하나, 윈도우 `m_tempFallbackWarned` 와 그 블록 삭제. 경로 표시는 `QDir::toNativeSeparators`.
5. **터미널 창** — 맥 `QHash<QString, QPointer<TerminalWindow>> m_terminalWindows` 와 그 함수들. 윈도우 `QMap<QString, TerminalWindow*>` 삭제. 지킬 윈도우 것: `openTerminalLog(platform, savePath = QString(), bool showWindow = true)` 세 인자, 内閣会 미러(`m_naikakukaiMirroring` — 감시가 돌린 수집 로그를 内閣会 창에도), 윈도우 글꼴 후보(`Cascadia Mono, D2Coding, Malgun Gothic, MS Gothic, Consolas`). 윈도우 `launchChildConsole/m_childConsoleProcs` 가 아직 쓰이면 남기고, 안 쓰이면 함께 지운다.
6. **유튜브 · 니코동** — 저장 방식 `saveLayout`(channel|flat) 템플릿 하나로(.bat 의 `%`→`%%` 는 템플릿을 고른 뒤에). `--trim-filenames` 는 **지운다**(맥은 안 쓴다 — 쓰면 윈도우 이름만 경로 길이에 따라 짧아져 맥과 갈라진다). 260자는 `Common::longPathTemplate` 의 `\\?\` 접두어로 막는다(폴더 몫에만 — be0c12c). R4 오디오 장부 `.yt_archive_audio.txt`. 겹친 맥 프록시 블록(`YtProxyScope` 두 번)은 하나.
7. **캡처 Chrome 정리** — 맥처럼 '이 앱 데이터 폴더의 전체 `--user-data-dir` 경로' 로만 고른다. `Common::captureChromePids/killCaptureChromes/orphanedCaptureChromePids/killOrphanedCaptureChromes` 의 윈도우 갈래를 채운다: PowerShell `Get-CimInstance Win32_Process` (chrome.exe · msedge.exe · brave.exe) 의 CommandLine 에서 `--user-data-dir=` 값을 꺼내 비교(대소문자 무시, `/`·`\` 같게, 따옴표 감싼 꼴도), 다음 글자가 `"`·빈칸·끝(prefix=true 면 `_` 도)일 때만, 자기 PID 제외, `-like` 대신 문자열 비교(경로의 `[ ]` 때문), 경로는 환경 변수로 넘겨 따옴표 깨짐 방지, 끝내기는 `taskkill /PID n /T /F`. 그다음 본체 두 자리(생성자 · killZombieChromes)를 맥과 같은 호출로.
8. **이름** — 표시 이름은 `APP_NAME_DISPLAY`(ハンイシキ), ASCII 는 `APP_NAME_ASCII`(Hanishiki) 매크로로(CMake 에 이미 정의). 코드에 "Predormition" 을 새로 박지 마라. 로컬 AI 는 ハニワ/haniwa(맥 985b762) — 옛 이름 오픈클로/openclaude 를 맥 줄 그대로 바꾼다(`HANIWA_REPORT` 둘 다 함께).
9. **저장 공간 판정 버그(양쪽 공통, 고친다)** — `Common::freeSpace(path)` 는 아직 없는 폴더면 QStorageInfo 가 무효라 0을 돌려주고, `pickSavePath` 가 '1번 디스크 공간 부족' 으로 오판해 보조 경로로 보낸다(2026-09-24 윈도우 실측: 새 폴더 D:/igtest → F:/임시). 가장 가까운 '있는' 조상 폴더로 재게 고친다(A3 몫).
10. 자격증명(쿠키 · 비밀번호 · 토큰)을 기록 · 명령줄에 새로 내보내지 마라.

## 하지 말 것

- 빌드하지 마라(여러 주인이 같은 빌드 폴더를 쓰면 엉킨다 — 빌드는 오케스트레이터가 한다). 맡은 파일 밖은 고치지 마라 — 짝이 필요하면 `needs_from_others` 로 적어라.
- git 의 checkout/switch/stash/reset/commit 금지. 앱 실행 금지.
- 파이썬은 `D:\새 폴더 (2)\Predormition\python_env\python.exe`(PYTHONIOENCODING=utf-8). 백슬래시가 많은 글을 셸 heredoc 으로 쓰지 마라(망가진다) — Edit/Write 도구로.
