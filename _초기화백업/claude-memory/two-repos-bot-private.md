---
name: two-repos-bot-private
description: 워크스페이스에 git 저장소가 둘 있고 공개 여부가 다르다 — 섞으면 안 된다.
metadata:
  node_type: memory
  type: project
  originSessionId: f3867eff-b0a2-4540-b254-13d491b4e4b8
  modified: 2026-09-24T10:53:02.713Z
---

`D:\새 폴더 (2)` 안에 서로 무관한 git 저장소가 **둘** 있다.

| 경로 | 원격 | 공개 |
|---|---|---|
| `D:\새 폴더 (2)` (워크스페이스 루트) | `fukuokahiroki428-ctrl/discord-bot-private` | **private** |
| `D:\새 폴더 (2)\Predormition-src` | `fukuokahiroki428-ctrl/seishin-bunretsushou-ni-uttetsuke-no-hi` | **public** |

봇 저장소는 2026-09-24 에 만들었다 (첫 커밋 `430f406`, 127개 파일). 그 전 몇
달치 작업은 이력이 없다.

**Why:** 봇 쪽에는 토큰(`discord-bot/.env`), AI 키(`ai-providers.json`),
그리고 서버 사람들의 기록(`data/bot.db` — 레벨·지갑·경고·익명 대조 기록)이
같은 폴더에 있다. public 저장소인 Predormition 쪽에 섞이면 되돌리기가 아주
번거롭다. 루트 `.gitignore` 가 `Predormition/`·`Predormition-src/` 를 통째로
빼서 두 저장소를 갈라놓고 있다.

**How to apply:** 루트에서 git 작업할 때 어느 저장소인지 먼저 확인한다
(`git remote -v`). 새 설정·기록 파일을 만들면 커밋 전에 `.gitignore` 에
걸리는지 본다 — 루트 `.gitignore` 에 뺀 이유까지 적어뒀다. `gh` CLI 는 깔려
있지 않아서 저장소 생성·공개여부 확인은 사용자가 직접 해야 한다.
신원은 저장소별 `user.name`/`user.email` 로 박아둔다 (전역 설정이 없다).

관련: [[discord-bot-project]], [[predormition-install-junction]],
[[predormition-mac-parity]]
