---
name: bash-heredoc-backslash
description: 이 환경의 Bash 헤어독은 백슬래시를 먹는다 — 패치 스크립트는 Write 도구로 만들 것
metadata: 
  node_type: memory
  type: feedback
  originSessionId: f8ffc228-19d9-4b79-92c2-30d7753a5e49
  modified: 2026-09-09T13:40:50.369Z
---

이 환경의 Bash 도구로 heredoc(`cat > file << 'EOF'`)을 쓰면, **따옴표로 막은
헤어독인데도 백슬래시가 한 겹 벗겨진다.** `\\n` 이 진짜 줄바꿈이 되고, 줄 끝의
`\\` 가 줄 이음으로 먹혀서 두 줄이 한 줄로 붙는다.

**Why:** 2026-09-09 에 이것 때문에 GitHub Actions 워크플로를 깨뜨렸다. jq 필터
안의 `join("\\n")` 이 실제 줄바꿈으로 바뀌어 YAML 이 통째로 파싱 불가가 됐다.
눈으로는 안 보였고 YAML 파서를 돌려서야 나왔다. 같은 함정을 그 전에도 겪었는데
기억에 안 남아서 또 밟았다.

**How to apply:** 백슬래시·정규식·jq 필터·C++ 이스케이프가 든 내용을 파일로
만들 때는 **heredoc 을 쓰지 말고 Write 도구로 쓴다.** 파이썬 패치 스크립트도
마찬가지다. heredoc 은 백슬래시가 없는 짧은 내용에만 쓴다.

그리고 워크플로·YAML·셸 스크립트를 고쳤으면 **붙이기 전에 파서를 돌린다.**
`yaml.safe_load` 로 YAML, `bash -n` 으로 셸, PowerShell 은 AST 로
(`[System.Management.Automation.Language.Parser]::ParseInput`) — PowerShell 은
짝 없는 `else` 를 문법 오류로 안 잡고 '`else` 라는 이름의 명령' 으로 읽어서
실행할 때에야 죽는다. [[predormition-install-junction]]
