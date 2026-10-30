---
name: pc-reset-2026-10
description: "2026-10-30 PC 초기화를 앞두고 자료를 어디에 옮겼는지, 초기화 뒤 무엇을 되돌리고 이어야 하는지."
metadata:
  node_type: memory
  type: project
  originSessionId: f8ffc228-19d9-4b79-92c2-30d7753a5e49
  modified: 2026-10-30T14:54:56.095Z
---

2026-10-30 사용자가 "컴퓨터 초기화 해야하니 모든 자료를 깃헙으로" 라고 해서 옮겼다.

- 코드: Predormition 은 `main`, 봇은 `main`. 비공개 저장소 가지 `backup-before-reset-20261030` 의 `_초기화백업/` 에 복구 안내 · 이 기억 · 작업 도구.
- 깃헙에 일부러 안 올린 것: 토큰 · 쿠키 · 서버 사람들 기록(루트 `.gitignore` 가 비공개라도 금지라고 적어 뒀다), 2.4TB 받은 자료(한 파일 100MB, 저장소 수 GB 한계).
- C: 에만 있던 것은 `D:\초기화백업_20261030` 로 복사했다. 되돌리기는 그 안의 `2_초기화 후에 실행.bat`(없는 파일만 채움, 덮어쓰지 않음).

**Why:** D: 는 Windows 초기화에서 '모든 드라이브' 를 고르지 않는 한 남는다. D: 까지 지우면 이 백업도 함께 사라진다.

**How to apply:** 초기화 뒤 세션이 시작되면 `D:\초기화백업_20261030\복구안내.md` 의 "Claude 에게 이어서 시킬 일" 부터 본다. 맥 r46 전보(`WINDOWS_HANDOFF.md` 맨 끝, 커밋 `96aad16`)를 옮기는 일이 밀려 있다. 크롤 탭은 사용자가 두 방식 결과물을 비교한 뒤 정하기로 했으니 건드리지 않는다.

관련: [[predormition-win-parity-2026-10]], [[two-repos-bot-private]], [[d-drive-only-install]]
