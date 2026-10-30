# 충돌 풀기 규칙 — 윈도우를 맥(ueno)과 같은 앱으로

## 무엇을 하는가

Predormition(윈도우, Qt6/MSVC)을 맥판 ハンイシキ(`origin/ueno` 의 `mac/chernobyl/`)와 **같은 앱**으로 맞춘다.
사용자 결정(2026-10-09): "이번에는 맥 버전과 같게 할 것이다. 단 하나만 다르고 그것은 크롤링 기능이도다."

저장소: `D:\새 폴더 (2)\Predormition-src` (영문 정션 `D:\Predormition-src` 도 같은 곳). 지금 가지 `win-parity`.
두 트리는 `f7a1500`(2026-09-05)에서 갈라졌다. 맥은 그 뒤 78커밋, 윈도우는 47커밋.
윈도우 클래스는 방금 `MiyoBackend` → `HanishikiBackend` 로 이름만 바꿨다(맥과 같은 이름 — 커밋 93237dd).

3-way 로 '맥이 한 일' 만 윈도우 위에 얹었다:

| 이름표 | 무엇 |
|---|---|
| `windows` (ours) | 윈도우 지금 파일 `windows/<경로>` |
| `mac@fork` (base) | `git show f7a1500:mac/chernobyl/<경로>` |
| `mac@ueno` (theirs) | `git show origin/ueno:mac/chernobyl/<경로>` |

zdiff3 양식이라 충돌 앞뒤의 같은 줄은 이미 밖으로 빠져 있다. 합친 결과(충돌 표시 포함)는
`<scratch>/merge/out/<경로>`, 충돌 조각 하나하나는 `<scratch>/merge/hunks/<경로 __ 로>__NNN.md`.
`<scratch>` = `C:\Users\Admin\AppData\Local\Temp\claude\D--------2-\f8ffc228-19d9-4b79-92c2-30d7753a5e49\scratchpad`

★ 주의: 두 트리는 갈라질 때부터 꽤 달랐다(본체 3243줄 · Common.cpp 955줄 차이). 그래서 '윈도우 0줄' 인 충돌은
대개 윈도우가 그 코드를 **다른 자리에** 두고 있는 것이다. 맥 쪽을 고르기 전에 합친 파일 전체에서 같은 함수·같은 기능이
이미 있는지 반드시 grep 하라. 같은 정의가 둘이면 C++ 은 컴파일이 깨지고 파이썬은 **뒤의 것이 조용히 이긴다**.

## 판단 순서

1. **기본은 맥(mac@ueno)의 동작.** 목표가 '맥과 같은 앱' 이다. 맥이 새로 넣은 기능 · 고친 것은 받는다.
2. **윈도우 플랫폼에 필요한 것은 지킨다** — 아래 '윈도우에만 있는 것' 목록. 맥 코드를 받으면서 이것이 사라지면 안 된다.
   충돌 안에서 윈도우 쪽에 이런 것이 있으면, 맥 쪽을 받되 그 윈도우 조각을 다시 넣은 `custom` 으로 푼다.
3. **맥이 윈도우 고침을 받아 간 자리**(2026-10-03 절 §1 표: TerminalWindow · isDoneStatus · updateStats 끝 상태 · 니코동 폼 저장 ·
   멤버 collector 메인 스레드 생성/adoptHttpToCurrentThread · 자가진단 · 유튜브 속도 · 로그 날짜/스레드 · 内閣会 니코동 ·
   죽은 프록시로 몰래 넘어가지 않기 · 재시작 뒤 이어 돌기 · 프록시 실패 원인 · STOP 표식 경합 · 디스크 안 보여도 설정 안 지움 ·
   内閣会 디스크 알림 · 이름 붙은 프록시 프로필) — 둘이 같은 일을 하는 다른 글이다. **하나만 남긴다.**
   맥 판이 윈도우 판의 상위호환(맥이 받으며 더 고친 것 — 2026-10-03 절 §2 P1–P11)이면 맥 판, 윈도우 전용 세부
   (경로 · Q_OS_WIN · .bat · curl.exe · DPAPI 등)가 빠지면 그것만 다시 얹는다.
4. **크롤링은 윈도우 것.** 크롤 탭(経済産業省)의 동작 — `PenBackend` · `PenChromeCrawler` · 크롤 탭이 부르는 길 — 은 윈도우 것을
   유지한다. 단 맥이 적어 보낸 **버그 고침은 받는다**: 2026-10-05 절 S1–S8 · §4 크롤러 · 2026-10-05 (3) 절 PEN P1–P4(맥 0aa09aa).
   `RealChromeCrawler` 는 수집 중 '진짜 페이지 캡처' 에도 쓰이므로 크롤 전용이 아니다 — 맥 고침을 받는다.
   ★ S4 경고: 윈도우는 **프록시 인증에 이미 CDP Fetch 를 쓴다**(`handleAuthRequests`). 맥의 CSP 우회용 Fetch 처리를 그대로 넣으면
   캡처 동안 프록시 인증이 꺼진다(407). 두 쓰임을 한 핸들러에서 가르고, 켜고 끌 때 인증 설정을 유지해야 한다.
5. **macOS 전용 API 는 윈도우에서 돌면 안 된다.** objc_msgSend · Security.framework · CoreFoundation · `clonefile` · `/usr/bin/…` ·
   `~/Library` · `pkill`/`pgrep` · `osascript` · `open -a` 같은 것. 맥 코드가 이미 `#ifdef Q_OS_MACOS` 로 막혀 있으면 그대로 받는다.
   안 막혀 있으면 `#ifdef Q_OS_MACOS … #elif defined(Q_OS_WIN) … #endif` 로 윈도우 갈래를 만들거나, 윈도우 쪽 기존 코드를 쓴다.
   (빌드는 MSVC — 맥 전용 헤더 하나만 들어와도 컴파일이 깨진다.)
6. 자격증명(쿠키 값 · 비밀번호 · 토큰)을 기록 · 명령줄 · 화면에 내보내는 코드를 새로 만들지 마라. 이름 · 길이만.

## 윈도우에만 있는 것 — 지켜라 (2026-10-02 절 §5 + 그 뒤)

| 무엇 | 어디 / 표지 |
|---|---|
| `ansiSafePath(path, who)` — 8.3 경로 실패 경고를 exiftool 일 때만 | Common · SelfRepair.h |
| 260자 긴 경로 — `longPathArg` · `setFileTimes` 접두어 · yt-dlp · curl · 파이썬 · 매니페스트 · download-archive · zipfile · `mklink /H` | 공용 곳곳 (`\\?\`) |
| yt-dlp `-o` 템플릿의 긴 경로 접두어는 폴더에만 — `longPathTemplate` | 유튜브 다운로드 |
| 유튜브·니코동 중지가 서로를 죽이지 않게 — 죽일 표지를 자기 임시 폴더 이름으로 | 중지 경로 |
| 유튜브·니코동 출력을 앱 터미널 창으로(`TerminalWindow`, cmd 창 없이, `--encoding utf-8`) · 모니터 창의 중지 단추 | |
| 内閣会 니코동 `.bat` 의 `%` 이스케이프(`escUrl` — 주소에만, `-o` 템플릿은 따로 `%%`), 창 없이 로그 열기 | |
| `naikakukaiResume` 기본값 true | Config |
| 로그 줄에 날짜 · 낸 스레드 이름 | main.cpp 로그 핸들러 |
| 테두리 없는 창 · 그 단추 · `startSystemMove` · `__winMaxChanged` | MainWindow · 화면 |
| `proxyReachable` / `proxyUsable` — curl.exe 종료 코드(5/7/28/97)로 죽은 프록시 판별, ALL_PROXY 환경 변수 | 본체 |
| 윈도우 전용 경로·도구: `python_env\python.exe`, `curl.exe`, `taskkill`, `netstat`, `GetShortPathNameW`, DPAPI, `%APPDATA%` | 곳곳 |
| 인스타 수집: 윈도우 판은 맥 523d72e 를 통째로 받은 것(커밋 d2267a4) — 다른 점은 `Common::activeToolScriptPath("ig_docids.py")` 한 줄 | 본체 runInstagramCollection |
| `HttpClient`: Cookie 헤더를 직접 주면 CookieLoad/SaveControl=Manual(Qt 6.7.3 실측 버그), `HttpResponse::http2` | HttpClient |
| `Common::browserClientHints` — 플랫폼 값이 `"Windows"`(맥은 `"macOS"`) | Common |

## 출력

조각마다 하나:

- `mode`:
  - `windows` — 윈도우 쪽 그대로
  - `mac` — 맥(ueno) 쪽 그대로
  - `windows_then_mac` / `mac_then_windows` — 둘 다, 그 순서로 이어 붙임(서로 다른 것을 둘 다 살릴 때만)
  - `custom` — 직접 쓴 글. 섞어야 할 때만.
    **글은 JSON 에 넣지 말고 날 그대로 파일로 써라**(Write 도구): 프롬프트가 알려 주는 폴더에
    `<조각 파일 이름에서 .md 를 뺀 것>.txt` — 충돌 블록 전체(`<<<<<<<` 부터 `>>>>>>>` 까지)를 대신할 정확한 글,
    충돌 표시 없이, 들여쓰기 그대로. 출력의 `custom_file` 에는 그 파일 이름만.
    custom 은 손으로 옮겨 쓰다 줄을 빠뜨리기 쉽다 — 맥 쪽을 거의 그대로 쓰고 몇 줄만 바꾸는 경우라도 빠짐없이 옮겨라.
    (C++ 정규식 · 이스케이프 · 따옴표가 많다 — 파일로 쓰면 이스케이프를 신경 쓸 필요가 없다.)
  - 조각 하나가 '이 충돌은 지우고 다른 자리에서 처리' 여야 하면 `custom` 으로 빈 파일을 쓰고 followups 에 적는다.
- `rationale` — 한두 문장(한국어). 어느 커밋 · 어느 인계 항목 때문인지.
- `risk` — low / medium / high.

그리고 파일 단위로 `followups` — **충돌 밖에서** 손봐야 할 것: 이미 깨끗이 합쳐진 자리에 생긴 중복 정의, 맥 전용 API 가
가드 없이 들어온 자리, 새로 필요한 파일(예: 윈도우용 HotfixSig), 윈도우 조각을 다시 얹어야 할 자리. 각 항목은
**파일 · 합친 결과의 줄 번호 · 무엇을 · 어떻게** 를 바로 손댈 수 있게 적는다.

## 쓸 수 있는 것 · 하면 안 되는 것

- 읽기: 조각 파일, 합친 파일(`merge/out`), 저장소의 윈도우 파일, `git show` · `git log` · `git log -S'<글>'` · `git blame`
  (커밋 메시지가 한국어로 '왜' 를 적어 둔다 — 애매하면 꼭 찾아봐라), `WINDOWS_HANDOFF.md`(1095행부터가 이번 일의 인계,
  2026-10-02 · 10-03 · 10-05 · 10-05(3) · 10-06 · 10-06(2) · 10-08 · 10-09 절).
- 하면 안 되는 것: 저장소 파일 고치기, `git checkout/switch/stash/reset/commit/merge`, 앱 실행, 네트워크.
  `merge/out` 의 파일도 고치지 마라(조립은 따로 한다). 결과는 출력으로만 낸다.
- 파이썬이 필요하면 `D:\새 폴더 (2)\Predormition\python_env\python.exe`(PATH 의 python 은 스토어 껍데기라 안 돈다),
  한글 출력은 `PYTHONIOENCODING=utf-8`.
