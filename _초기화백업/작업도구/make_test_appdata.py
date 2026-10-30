# -*- coding: utf-8 -*-
"""시험용 %APPDATA%\\Hanishiki 를 사용자 자료의 '사본' 으로 만든다 — 진짜 Predormition 폴더는 건드리지 않는다.

새 앱은 자기 폴더가 비어 있을 때만 형제 폴더를 이어받는다(rename). 미리 채워 두면 이어받지 않는다.
사본에서는 内閣会 · 메일 자동 재개를 끈다 — 시험 중에 실제 보관함으로 받지 않게.
시험이 끝나면 이 폴더를 옆으로 치워야(Hanishiki.test-<시각>) 진짜 갈아타기 때 이어받기가 돈다.
"""
import io
import json
import os
import shutil
import subprocess
import sys

APPDATA = os.environ["APPDATA"]
SRC = os.path.join(APPDATA, "Predormition")
DST = os.path.join(APPDATA, "Hanishiki")

if os.path.exists(DST) and os.listdir(DST):
    print("이미 있음:", DST)
    sys.exit(0)
os.makedirs(DST, exist_ok=True)
for f in os.listdir(SRC):
    if f.endswith(".json"):
        shutil.copy2(os.path.join(SRC, f), os.path.join(DST, f))
for d in ("python_env", "tools"):
    subprocess.run(["robocopy", os.path.join(SRC, d), os.path.join(DST, d), "/E", "/NFL", "/NDL", "/NJH", "/NJS", "/NP"],
                   capture_output=True)
cfgp = os.path.join(DST, "miyo_config.json")
raw = io.open(cfgp, encoding="utf-8").read()
cfg = json.loads(raw)
before = {k: cfg.get(k) for k in ("naikakukaiResume", "emailWatchResume")}
cfg["naikakukaiResume"] = False
cfg["emailWatchResume"] = False
io.open(cfgp, "w", encoding="utf-8", newline="\n").write(json.dumps(cfg, ensure_ascii=False, indent=4))
print("사본 만듦:", DST, "| 자동 재개 끔(원래 %s)" % before)
print("들어간 것:", sorted(os.listdir(DST)))
