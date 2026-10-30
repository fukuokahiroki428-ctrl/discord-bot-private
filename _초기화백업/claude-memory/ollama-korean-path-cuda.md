---
name: ollama-korean-path-cuda
description: "Ollama는 경로에 한글이 있으면 CPU로만 돌고, 이 PC는 VRAM 4GB라 2.4B급이 한계다"
metadata: 
  node_type: memory
  type: reference
  originSessionId: f3867eff-b0a2-4540-b254-13d491b4e4b8
  modified: 2026-08-08T03:37:04.728Z
---

**한글 경로 함정** — Ollama(Windows)는 실행 파일 경로에 비ASCII 문자가 있으면 `lib\ollama\cuda_v13` 의 CUDA DLL을 조용히 로드하지 못하고 CPU로 폴백한다. 로그에 `inference compute ... library=cpu`, `total_vram="0 B"` 로 나타난다. 그래서 `D:\ollama` (영문)에 설치했다.

**이 PC의 한계 (GTX 1650, VRAM 4GB, 실사용 여유 2.5GB)** — 2026-08-04 실측:
- `exaone3.5:2.4b` → 100% GPU, 35 tok/s ← 유일한 실용 선택지
- `exaone3.5:7.8b` → 58% CPU, 5.8 tok/s (너무 느림)
- `qwen3:4b` → 55% GPU, 8.7 tok/s, 응답에 2분 (더 나쁨. 제거함)

**가장 중요한 발견: 품질은 모델보다 시스템 프롬프트가 좌우한다.** "5문장 이내로 짧게" 같은 길이 제한을 넣었더니 같은 모델 답변이 149자로 얕아졌고, 그 지시만 빼니 815자로 깊어졌다. 로컬 소형 모델에 길이 제한을 걸지 말 것.

**How to apply:** 느리다는 신고가 오면 `ollama ps` 의 PROCESSOR 열(100% CPU인지)을 먼저 본다. 답이 부실하다는 신고가 오면 모델을 바꾸기 전에 시스템 프롬프트의 길이 제한부터 의심한다. 앱 유효성은 인증 없이 `GET /api/v9/applications/<id>/rpc` 로 확인 가능. 관련 프로젝트는 [[discord-bot-project]].
