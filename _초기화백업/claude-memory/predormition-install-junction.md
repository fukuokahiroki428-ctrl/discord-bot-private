---
name: predormition-install-junction
description: Predormition 앱 설치 위치와 한글 경로를 피하는 정션 실행 구조
metadata: 
  node_type: memory
  type: project
  originSessionId: 6e7c685a-e1fa-4805-a0d5-8ba417b3ae00
  modified: 2026-09-18T00:14:01.945Z
---

Predormition은 이 작업 공간의 디스코드 봇과는 별개인 Qt 기반 다운로더/스크래퍼 앱이다. 저장소는 `fukuokahiroki428-ctrl/seishin-bunretsushou-ni-uttetsuke-no-hi` (공개, 소스 체크아웃은 이 PC에 없고 설치본만 있음).

2026-08-07 기준 v3.9.4를 `D:\새 폴더 (2)\Predormition` 에 설치했다. 한글 경로라 exiftool이 깨진다고 미리 알렸으나 사용자가 그 위치를 선택했다.

**한글 경로 함정** — 번들 exiftool이 `Could not find D:\??\...\perl5*.dll` 로 죽는다. [[ollama-korean-path-cuda]] 와 같은 원인이다. 우회로 `D:\Predormition` 정션(junction)을 만들어 두었고, 그 경로로 실행하면 앱의 appDir이 영문으로 잡혀 exiftool이 정상 작동한다(13.59 확인). `D:\새 폴더 (2)\Predormition 켜기.bat` 가 정션 경로로 실행한다. 실체 폴더의 exe를 직접 더블클릭하면 다시 깨진다.

**로컬 빌드 전에 앱을 닫아야 한다** — 이 PC 에서는 앱이 `build_local\Predormition.exe`
로 무인 폴링(내각회, 30분 간격)을 돌고 있는 일이 잦다. 그러면 링커가 `LNK1104:
'Predormition.exe' 파일을 열 수 없습니다` 로 죽는다(컴파일은 되고 링크만 실패).
급하면 `ninja -C build_local CMakeFiles/Miyo.dir/src/<파일>.cpp.obj` 로 목적 파일만
만들어 컴파일 검증은 할 수 있다.

**앱을 곱게 닫는 법** — .NET 의 `Process.CloseMainWindow()` 는 안 먹힌다. 창이
최소화돼 있으면 `MainWindowHandle` 이 낡은 핸들을 가리키고, 복원할 때마다 핸들이
바뀐다. 되는 방법: `$p.Refresh()` 로 핸들을 다시 읽고 → `ShowWindow(h, 9)`(복원)
→ `PostMessageW(h, 0x0010 /*WM_CLOSE*/, 0, 0)`. 수집이 돌고 있으면 "종료하시겠습니까?"
확인창이 뜨므로, 폴링 사이의 빈 구간에 닫는 것이 좋다(로그의 `stopDaemon: 정리 완료`
직후가 그 구간이다). 정상 종료되면 다음 실행 때 로그에 `창 크기 복원` 이 찍힌다 —
그게 강제 종료가 아니었다는 증거다. 다시 띄울 때는 반드시 정션 경로
(`D:\Predormition-src\windows\build_local\Predormition.exe`)로 — 그래야 exiftool 이 산다.

**쓸 수 있는 파이썬은 하나뿐이다** — PATH 의 `python`/`python3` 는 마이크로소프트
스토어 껍데기라 아무것도 안 하고 끝난다(종료코드 49). 실제 인터프리터는 앱이 번들한
`D:\새 폴더 (2)\Predormition\python_env\python.exe` 다. 한글·일본어를 찍으려면
`PYTHONIOENCODING=utf-8` 을 같이 줘야 한다 — 기본이 cp1252 라 UnicodeEncodeError 로 죽는다.

**이 기계에서 한글은 .bat 에 못 넣는다** — 로케일은 ko-KR 인데 콘솔 코드페이지가 437,
시스템 ANSI 가 1252 다. 둘 다 한글을 못 담아서, 한글이 든 .bat 은 cmd 가 **파싱부터**
깨진다(`'-' is not recognized`). `chcp 65001` 을 첫 줄에 넣어도 소용없다.
되는 구성: **순수 ASCII .bat → PowerShell .ps1** 로 넘기고, 알릴 말은 콘솔이 아니라
`[System.Windows.MessageBox]` 창으로 띄운다. .ps1 은 반드시 **BOM 을 붙여** 저장한다 —
PowerShell 5.1 은 BOM 없는 파일을 1252 로 읽어 한글이 깨진다.

**앱 설정을 격리할 방법이 없다(2026-09-19 기준)** — 설정은 `%APPDATA%\Predormition` 인데:
`APPDATA` 를 바꿔 띄워도 Qt 가 무시한다(실측: 지정한 폴더가 빈 채로 남고 원래 자리에 쓴다).
앱 이름은 `main.cpp` 에 `setApplicationName("Predormition")` 으로 **박혀 있어** CMake 의
`-DAPP_NAME` 은 exe 파일명만 바꾼다. 이름을 바꿔 빌드하면 더 나쁘다 — 앱의 데이터 이사
로직이 `%APPDATA%\Miyo\Predormition` 같은 옛 폴더를 **`QDir::rename` 으로 통째로 옮긴다.**
그래서 시험판은 설정을 공유할 수밖에 없다. 대신 (1) 원래 앱이 떠 있으면 실행을 막고
(2) 켤 때마다 `miyo_config.json` 을 복사해 두는 식으로 다뤘다. 시험판은
`D:\PredormitionTest` 에 있다(영문 경로 — exiftool 때문).

**앱 창이 셋이다** — 본창 `Predormition`, 그리고 터미널 창 `Predormition — NICONICO`·
`— NAIKAKUKAI` 처럼 기능마다 하나씩. 제목이 전부 "Predormition" 으로 시작해서 제목만
보고 고르면 터미널 창을 본창으로 착각한다. `MainWindowTitle` 도 터미널 창을 가리킬 때가
있다. 빌드 때문에 닫는 것뿐이라면 받는 중인 것이 없는지(yt-dlp·ffmpeg 프로세스 0개)
확인하고 `Stop-Process` 가 제일 빠르다 — 설정은 바뀔 때마다 저장되므로 잃는 것이 없다.

**로그 읽을 때** — 2026-09-18 이전 로그에는 **날짜가 없고 시각만** 있다(`HH:mm:ss.zzz`).
어제 줄과 오늘 줄이 똑같아 보인다. 그 날짜 이후 빌드는 `yyyy-MM-dd HH:mm:ss.zzz` 다.
옛 로그를 볼 때는 `Predormition starting` 줄 이후만 잘라서 봐야 한다.

**앱 자체 버그** — SelfRepair 자가진단이 `exitStatus()`(정상종료/크래시)만 보고 종료 코드를 안 봐서, 코드 1로 죽은 도구도 `[OK]` 로 보고하고 에러문을 '버전'으로 찍는다. 리포트 위치는 앱마다 다르다 — 설치본(구 v3.9.4)은 `%APPDATA%\Miyo\Predormition\`, 소스에서 직접 빌드한 것(`APP_ID=com.predormition.app`)은 `%APPDATA%\Predormition\` 이다. 둘 다 이 PC에 있어서 헷갈리기 쉽다. 로컬 빌드를 확인할 때는 `%APPDATA%\Predormition\selfrepair\last_report.txt` 와 `%APPDATA%\Predormition\predormition_log.txt` 를 봐야 한다. (구버전의 `chernobyl_log.txt` 는 없어졌다.)

**저장소의 `WINDOWS_HANDOFF.md` 를 먼저 읽을 것.** 맥에서 v3.9.0~v3.9.3 을 작업하고 Windows 수정을 CI 컴파일까지만 검증한 상태라, 이 PC에서 해야 할 런타임 검증 15항목이 그 문서에 정리돼 있다. 최우선은 병렬 수집 use-after-free 크래시 재현(계정·실제 수집 필요, 미착수).

소스는 `D:\새 폴더 (2)\Predormition-src` 에 있다(전체 이력 받아둠 — 처음엔 shallow 였다). 2026-08-09 에 수정 4건을 전부 **`main` 에 머지 완료**했다(`65d6407`). 작업 브랜치는 병합 확인 후 원격·로컬 모두 삭제했다. 패치 사본은 `downloads\predormition-patches\` 에 남아 있다.

**릴리스 흐름 (2026-08-10 기준)** — v3.9.6 이 발행돼 공개 최신인데, 여기엔 "Bluesky 아래 13개 탭이 안 보이는" UI 버그와 "사용자 이름이 한글·일본어면 EXIF 가 전혀 안 써지는" 버그가 그대로 있다. 둘 다 고쳐서 v3.9.7 태그를 `3d98442` 로 밀어뒀고 초안 빌드까지 성공했다. **발행만 남았다.**

**exiftool 인코딩 규칙 (중요)** — Windows 에서 exiftool 에 넘길 때: 실행 파일 경로는 8.3 단축 경로(`GetShortPathNameW`), 인자는 UTF-8 argfile(`-@`), **대상 파일 경로는 반드시 원본 긴 경로**. 대상에 8.3 을 쓰면 `-overwrite_original` 이 그 이름으로 되돌려 써서 사용자 파일이 개명된다(실측). 8.3 은 시스템 볼륨(C:)에서만 기본 생성되고 D: 에서는 꺼져 있다.

포터블 zip 릴리스 첨부는 v3.9.6 에서 실제로 동작이 확인됐다(371MB).

**이 PC에 깔린 v3.9.4 에는 수정이 없다** — 동작 확인은 새 설치본이 나와야 가능하다. 다만 UI 버그 하나는 설치본의 `html\index.html` 을 직접 고쳐서 지금 쓸 수 있게 해뒀다(닫히지 않은 div, 아래 참조).

**앱 UI 디버깅 방법** — `QTWEBENGINE_REMOTE_DEBUGGING=9333` 환경변수를 주고 실행하면 CDP가 열린다. `http://127.0.0.1:9333/json/list` 로 타깃을 얻고 PowerShell의 `System.Net.WebSockets.ClientWebSocket` 으로 `Runtime.evaluate` 를 보내면 DOM을 직접 조사할 수 있다. 창 캡처는 `PrintWindow(hwnd, hdc, 2)` 로 포그라운드가 아니어도 된다. 이 방법으로 "Bluesky 아래 13개 탭이 안 보임" 버그의 원인(닫히지 않은 `<div>` 로 인한 탭 중첩)을 특정했다(f84d4e5).

**draft 릴리스는 익명 API로 안 보인다** — 쓰기 권한 로그인 사용자에게만 보인다. 생성 여부는 태그 빌드의 `Publish GitHub Release (draft)` 단계 결과로 확인해야 한다.

**푸시 인증** — GCM의 GUI 로그인 창이 "The string binding is invalid"(RPC 1700)로 깨진다. 기기 코드 방식으로 우회한다: `git -c credential.guiPrompt=false -c credential.gitHubAuthModes=device push ...` 를 **사용자의 실제 터미널에서** 실행해야 한다. 비대화형 세션에서는 GCM이 프롬프트를 콘솔에 직접 쓰기 때문에 코드가 안 보이고 그냥 멈춘다.

**CI는 브랜치 푸시로 안 돈다** — `build.yml` 트리거는 `main`/`master` 푸시, `v*` 태그, `workflow_dispatch` 뿐이다. `pull_request` 트리거가 없어서 PR을 열어도 빌드되지 않는다. 브랜치를 빌드하려면 Actions 탭에서 수동 실행(Run workflow)하고 브랜치를 골라야 하는데, 드롭다운 기본값이 `main` 이라 그냥 누르면 엉뚱한 걸 빌드한다.

**검증 요령** — 이 저장소는 `master` 브랜치를 안 쓰는데 트리거 목록에는 들어 있다. 검증할 브랜치를 `master` 로 푸시하면 클릭 없이 CI가 자동으로 돈다. 릴리스 발행 단계는 `v*` 태그에서만 실행되므로 배포에 영향이 없다. 끝나면 `master` 브랜치를 지우면 된다. 2026-08-09 에 이 방법으로 수정 4건을 합쳐 빌드 통과를 확인했다(run #67, Configure+Build·Deploy·Inno Setup 전부 success).

핸드오프 15항목 중 계정 없이 되는 것은 확인 완료 — 7번(락 정리)·10번(2차 실행 창 활성화) 통과, 12번(exiftool)은 영문 경로에서만 통과, 13번은 회전만 통과. 나머지 9항목은 계정·NAS·물리 장치가 있어야 한다.

이 PC의 시스템 ANSI 코드페이지(ACP)가 **1252**(서구권)다. 그래서 경로·파일명의 한글/일본어가 `?` 로 뭉개진다 — exiftool 고장의 근본 원인이고, `addExifMetadata` 가 `-charset FileName=` 을 안 넘기는 점은 미확인 의심 항목으로 남아 있다.

**푸시 자격증명 문제** — 이 PC에 캐시된 GitHub 계정은 `SeNa467` 인데 `fukuokahiroki428-ctrl` 저장소에 쓰기 권한이 없어 403이 난다. 푸시하려면 저장소 소유 계정으로 인증하거나 포크를 거쳐야 한다.

이 PC엔 Qt도 컴파일러도 `gh` CLI도 없다. 빌드 검증은 저장소 CI(`build.yml`)에서만 가능하다.

앱은 사용자 데이터를 C드라이브(`%APPDATA%\Miyo\Predormition`)에 쓴다 — [[d-drive-only-install]] 원칙과 어긋나지만 앱 자체 동작이다.

**이 PC에는 Chrome 이 없고 Edge 도 표준 자리에 없다 (2026-08-16 확인)** — 실제 Edge 는
`C:\Program Files (x86)\Microsoft\EdgeCore\<버전>\msedge.exe` 에 있다(버전별 폴더 배치).
앱의 `findChromeExecutable()` 이 보던 후보 7개가 전부 빗나가서 **'진짜 페이지 캡쳐' 가
이 기계에서 한 번도 동작한 적이 없다**(트위터는 그 토글이 기본 켜짐). 이 EdgeCore
msedge.exe 자체는 CDP 브라우저로 멀쩡하다 — `--headless=new --remote-debugging-port=…`
로 띄워 `/json/version` 이 `Edg/152.0.4191.19` 로 답하는 것을 확인했다. `fbb360e` 로
후보에 추가했으나 **이 PC의 설치본은 아직 옛 빌드라 캡쳐 검증은 새 빌드가 나와야 한다.**

**cmd 가 현재 폴더의 배치 파일을 안 찾는다** — 이 PC는 `NoDefaultCurrentDirectoryInExePath=1`
이라 `cd /d <dir> && build.bat` 이 "not recognized" 로 실패한다. `.\build.bat` 처럼
명시 경로를 써야 한다. 또 cmd 는 OEM 코드페이지라 `D:\새 폴더 (2)` 를 `? ?? (2)` 로
뭉갠다 — 8.3 단축 이름도 D: 에서는 꺼져 있어서 소용없다. 그래서 소스용 영문 정션
`D:\Predormition-src` → `D:\새 폴더 (2)\Predormition-src` 를 만들어 뒀다.

**PowerShell 5.1 은 BOM 없는 .ps1 을 ANSI(1252)로 읽는다** — 한글이 든 스크립트 파일을
Write 로 만들면 파싱이 통째로 깨진다. UTF-8 **with BOM** 으로 저장해야 한다. 한 줄짜리
`-Command` 로 넘길 때는 문제 없다.

**CDP 를 PowerShell 로 몰 때** — `SendAsync` 의 messageType 은 반드시
`WebSocketMessageType.Text`(0)다. Binary(1)로 보내면 CDP 가 연결을 끊고, 경계 없는
수신 루프는 그대로 무한 대기에 빠진다. 수신 루프에는 반드시 마감 시각을 둘 것.
