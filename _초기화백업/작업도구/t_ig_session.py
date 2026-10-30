# -*- coding: utf-8 -*-
"""저장된 인스타 세션이 아직 살아 있는지 — 프로필 페이지 한 번의 응답 코드만 본다(값은 찍지 않는다)."""
import json
import os

import httpx

c = json.load(open(os.path.expandvars(r"%APPDATA%/HanishikiDev/hanishiki_config.json"), encoding="utf-8"))
acc = ((c.get("accounts") or {}).get("instagram") or [{}])[0]
cookie = acc.get("full_cookie") or ""
keys = sorted({p.split("=", 1)[0].strip() for p in cookie.split(";") if "=" in p})
print("쿠키 키:", keys)
ua = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/156.0.0.0 Safari/537.36"
with httpx.Client(follow_redirects=False, timeout=20, trust_env=False) as cl:
    r = cl.get("https://www.instagram.com/nokonoko666/", headers={"Cookie": cookie, "User-Agent": ua,
                                                                  "Accept": "text/html", "Accept-Language": "ko-KR,ko;q=0.9"})
    print("프로필 페이지:", r.status_code, "· 길이", len(r.content), "· 넘김 →", (r.headers.get("location") or "")[:60])
    r2 = cl.get("https://www.instagram.com/nokonoko666/", headers={"User-Agent": ua, "Accept": "text/html"})
    print("(비교) 쿠키 없이:", r2.status_code, "· 길이", len(r2.content))
