---
name: d-drive-only-install
description: 모든 개발 도구와 프로젝트를 C드라이브가 아닌 D:\새 폴더 (2)에 설치해야 함
metadata: 
  node_type: memory
  type: project
  originSessionId: f3867eff-b0a2-4540-b254-13d491b4e4b8
  modified: 2026-08-04T06:38:16.636Z
---

사용자는 프로그램 본체·런타임·캐시까지 전부 `D:\새 폴더 (2)` 하위에 설치하기를 원한다. C드라이브 여유 공간이 122GB로 D드라이브(1.4TB)보다 훨씬 적기 때문.

**Why:** 2026-08-04 세션 시작 시 "전부 D드라이브에 설치"를 명시적으로 선택했다.

**How to apply:** MSI/EXE 설치 관리자 대신 포터블 zip을 `D:\새 폴더 (2)\tools\<이름>` 에 풀고, 캐시/전역 패키지 경로 환경변수(NPM_CONFIG_PREFIX, NPM_CONFIG_CACHE 등)도 D드라이브로 지정한 뒤 사용자 PATH에 등록한다. 이미 설치된 것은 [[discord-bot-project]] 참고.
