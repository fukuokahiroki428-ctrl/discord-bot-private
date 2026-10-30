# -*- coding: utf-8 -*-
"""윈도우 CMakeLists.txt 마무리 — merge/out 의 합친 판에서 충돌 셋을 풀고, 이름을 맥과 같게(Hanishiki / ハンイシキ).

- 충돌 #1(APPLE 프레임워크 줄): 윈도우 판(이 트리의 APPLE 갈래는 쓰지 않는다).
- 충돌 #2·#3(도구 스크립트 목록): 맥 목록 + 윈도우 ig_docids.py + 옛 트위터 보기 twitter_viewer.py.
- 합치기가 TerminalWindow 를 한 번 더 넣었다 — 하나만.
- 떠 있는 수집기 셋(InstagramCollector · DiscordCollector · YouTubeDownloader)을 뺀다(사용자 결정 2026-10-09).
- 대상 이름 Miyo → Hanishiki, 판 이름(CODENAME) · 만든 곳 · APP_NAME_ASCII/DISPLAY 정의(맥 CMake 와 같은 값).
- CNG(HotfixSig) 를 위해 bcrypt 링크.
"""
import io
import re

S = r"C:\Users\Admin\AppData\Local\Temp\claude\D--------2-\f8ffc228-19d9-4b79-92c2-30d7753a5e49\scratchpad"
DST = r"D:\새 폴더 (2)\Predormition-src\windows\CMakeLists.txt"
raw = io.open(S + r"\merge\out\CMakeLists.txt", encoding="utf-8", newline="").read()
crlf = "\r\n" in raw
s = raw.replace("\r\n", "\n")

TOOLS = "                        email_watch.py socks_relay.py x_session.py exif_tags.py ig_docids.py crawl_record.py organize.py twitter_viewer.py)"
blocks = list(re.finditer(r"<<<<<<< windows\n(.*?)\|\|\|\|\|\|\| mac@fork\n.*?=======\n(.*?)>>>>>>> mac@ueno\n", s, re.S))
assert len(blocks) == 3, len(blocks)
out, last = [], 0
for i, m in enumerate(blocks):
    out.append(s[last:m.start()])
    out.append(m.group(1) if i == 0 else TOOLS + "\n")
    last = m.end()
out.append(s[last:])
s = "".join(out)


def once(old, new):
    global s
    assert s.count(old) == 1, (s.count(old), old[:70])
    s = s.replace(old, new)


# TerminalWindow 가 두 번
once("""    src/core/Config.cpp
    src/core/HotfixSig.cpp
    src/core/TerminalWindow.cpp
)""", """    src/core/Config.cpp
    src/core/HotfixSig.cpp
)""")
once("""    src/core/Config.h
    src/core/HotfixSig.h
    src/core/TerminalWindow.h
)""", """    src/core/Config.h
    src/core/HotfixSig.h
)""")
for f in ("DiscordCollector", "InstagramCollector", "YouTubeDownloader"):
    for ext in ("cpp", "h"):
        once("    src/platforms/%s.%s\n" % (f, ext), "")
once("    src/core/Config.h\n    src/core/HotfixSig.h\n)", "    src/core/Config.h\n    src/core/HotfixSig.h\n    src/utils/JsonShape.h\n)")

# 대상 이름
s = re.sub(r"\bMiyo\b", "Hanishiki", s)

# 판 이름 · 만든 곳 — 맥 CMakeLists 와 같은 자리 · 같은 값
once("""project(Hanishiki VERSION ${PREDORMITION_VERSION} LANGUAGES CXX)
""", """project(Hanishiki VERSION ${PREDORMITION_VERSION} LANGUAGES CXX)

# ── 판 이름(코드네임) ──────────────────────────────────────────────────────
#   맥과 같다: 사용자에게 보이는 판 이름은 레포 루트의 CODENAME(예: 上野), 숫자(VERSION)는 기계용.
#   윈도우 설치기 · exe 판 정보 · 자동 판올림 비교는 숫자를 쓰고, 창 제목 · 정보 화면은 이름을 쓴다.
set_property(DIRECTORY APPEND PROPERTY CMAKE_CONFIGURE_DEPENDS "${CMAKE_CURRENT_LIST_DIR}/../CODENAME")
if(EXISTS "${CMAKE_CURRENT_LIST_DIR}/../CODENAME")
    file(READ "${CMAKE_CURRENT_LIST_DIR}/../CODENAME" PREDORMITION_CODENAME)
    string(STRIP "${PREDORMITION_CODENAME}" PREDORMITION_CODENAME)
else()
    set(PREDORMITION_CODENAME "")
endif()
message(STATUS "판 이름: ${PREDORMITION_CODENAME} (내부 ${PREDORMITION_VERSION})")

# ── 만든 곳 ── 맥과 같은 단일 출처. 앱 정보 화면 · exe 판 정보(.rc)가 이 값을 쓴다.
set(APP_VENDOR "ishikawa-Illusion")

add_compile_definitions(
    PREDORMITION_CODENAME="${PREDORMITION_CODENAME}"
    PREDORMITION_VERSION_STR="${PREDORMITION_VERSION}"
    APP_VENDOR_NAME="${APP_VENDOR}")
""")

# 윈도우 이름 — 맥과 같은 두 이름
once("""    if(NOT APP_NAME)
        set(APP_NAME "Predormition")
    endif()
    set_target_properties(Hanishiki PROPERTIES
        OUTPUT_NAME "${APP_NAME}"
        WIN32_EXECUTABLE TRUE
    )
""", """    # ★ 이름은 맥과 같다(사용자 결정 2026-10-09).
    #   APP_NAME(ASCII) — exe 이름(Hanishiki.exe)이자 사용자 데이터 폴더 이름(%APPDATA%\\Hanishiki).
    #     폴더 이름을 ASCII 로 두는 까닭은 맥과 같다(백업 · NAS 경로에서 일본어가 정규화로 어긋나기 쉽다).
    #   APP_DISPLAY_NAME — 창 제목 · 작업 표시줄 · 정보 화면 · exe 판 정보에 보이는 이름.
    #   옛 데이터(%APPDATA%\\Predormition 등)는 main.cpp 의 이어받기가 처음 켤 때 옮겨 온다.
    if(NOT APP_NAME)
        set(APP_NAME "Hanishiki")
    endif()
    if(NOT APP_DISPLAY_NAME)
        set(APP_DISPLAY_NAME "ハンイシキ")
    endif()
    set_target_properties(Hanishiki PROPERTIES
        OUTPUT_NAME "${APP_NAME}"
        WIN32_EXECUTABLE TRUE
    )
    # ★ 앱 이름을 코드에 박지 않는다(맥과 같은 매크로) — 이름을 바꿀 때 일부만 따라오던 사고를 막는다.
    target_compile_definitions(Hanishiki PRIVATE
        APP_NAME_ASCII="${APP_NAME}"
        APP_NAME_DISPLAY="${APP_DISPLAY_NAME}")
""")

once("""elseif(WIN32)
    target_link_libraries(Hanishiki PRIVATE dwmapi)
endif()""", """elseif(WIN32)
    # bcrypt — 고침 꾸러미 서명 검증(CNG, src/core/HotfixSig.cpp)
    target_link_libraries(Hanishiki PRIVATE dwmapi bcrypt)
endif()""")

io.open(DST, "w", encoding="utf-8", newline="\r\n" if crlf else "\n").write(s)
left = re.findall(r"\bMiyo\b|Predormition\"", s)
print("ok — 남은 옛 이름:", left)
