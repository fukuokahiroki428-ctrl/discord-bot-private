# -*- coding: utf-8 -*-
"""organize.py(맥 ueno a17b4aa) 에 윈도우 갈래를 넣는다 — 맥 동작은 한 글자도 바꾸지 않는다."""
import io

P = r"D:\새 폴더 (2)\Predormition-src\windows\resources\tools\organize.py"
s = io.open(P, encoding="utf-8", newline="").read()
assert "\r\n" not in s


def rep(old, new, count=1):
    global s
    n = s.count(old)
    assert n == count, (n, old[:80])
    s = s.replace(old, new)


# 1) 머리말 — 윈도우에서 다른 것
rep("""  계정 폴더마다 잠금(flock)을 걸어 두 정리가 같은 곳에 동시에 쓰지 않는다.
표준 라이브러리만 쓴다.
""", """  계정 폴더마다 잠금(flock)을 걸어 두 정리가 같은 곳에 동시에 쓰지 않는다.
표준 라이브러리만 쓴다.

윈도우(같은 파일, os.name == 'nt' 갈래):
  · 잠금은 msvcrt.locking(fcntl 이 없다). clonefile · renamex_np 가 없어 복사 + os.link('없을 때만'), 하드 링크가 안 되는
    파일 시스템(exFAT 등)은 os.rename — 윈도우 rename 은 대상이 있으면 실패하니 그것이 곧 '없을 때만' 이다.
  · 260자 — 파이썬은 레지스트리(LongPathsEnabled) 없이는 긴 경로에서 죽는다. 받은 곳 · 정리할 곳 뿌리에 \\\\?\\ 를 붙여
    그 아래 모든 경로가 따라오게 하고, 앱에 내보낼 때는 뗀다(_ext · _show).
  · 겹침 검사는 inode 에 더해 대소문자 무시 경로 비교도 — exFAT 등은 파일 번호가 믿을 만하지 않다.
""")

# 2) import
rep("""import ctypes
import datetime as dt
import errno
import fcntl
import hashlib
""", """import ctypes
import datetime as dt
import errno
import hashlib
""")
rep("""import unicodedata

STOP = threading.Event()""", """import unicodedata

try:
    import fcntl
except ImportError:   # 윈도우
    fcntl = None
if os.name == 'nt':
    import msvcrt

STOP = threading.Event()""")

# 3) emit — 앱으로 나가는 글에서 \\?\ 를 뗀다
rep("""def emit(ev: str, **kw) -> None:
    kw['ev'] = ev
    try:""", """def _ext(p: str) -> str:
    \"\"\"윈도우: 절대 경로에 \\\\?\\ 를 붙인다(260자 넘는 경로를 파이썬이 다룰 수 있게). 그 밖에는 그대로.\"\"\"
    if os.name != 'nt' or not p:
        return p
    p = os.path.abspath(p)
    if p.startswith('\\\\\\\\?\\\\'):
        return p
    if p.startswith('\\\\\\\\'):
        return '\\\\\\\\?\\\\UNC\\\\' + p[2:]
    return '\\\\\\\\?\\\\' + p


def _show(s):
    \"\"\"앱 · 사람에게 보일 글에서 \\\\?\\ 접두어를 뗀다.\"\"\"
    if os.name != 'nt' or not isinstance(s, str):
        return s
    return s.replace('\\\\\\\\?\\\\UNC\\\\', '\\\\\\\\').replace('\\\\\\\\?\\\\', '')


def emit(ev: str, **kw) -> None:
    kw = {k: _show(v) for k, v in kw.items()}
    kw['ev'] = ev
    try:""")

# 4) publish — rename 대체가 '이미 있음' 을 False 로
rep("""    except OSError:
        if os.path.lexists(dst):
            return False
        os.rename(tmp, dst)
        return True
""", """    except OSError:
        if os.path.lexists(dst):
            return False
        try:
            os.rename(tmp, dst)   # 윈도우 rename 은 대상이 있으면 실패한다 — 그게 '없을 때만'
        except FileExistsError:
            return False
        return True
""")

# 5) find_sources — 뿌리에 접두어
rep("""    if src:
        src = os.path.expanduser(src)
        return ([src] if os.path.isdir(src) else []), None
    roots = [os.path.expanduser(r.strip()) for r in (rule.get('roots') or [rule.get('root') or '']) if r and r.strip()]""",
    """    if src:
        src = _ext(os.path.expanduser(src))
        return ([src] if os.path.isdir(src) else []), None
    roots = [_ext(os.path.expanduser(r.strip())) for r in (rule.get('roots') or [rule.get('root') or '']) if r and r.strip()]""")

# 6) overlap — 윈도우는 경로로도
rep("""    try:
        sa, sb = os.stat(a), os.stat(b)
    except OSError:
        return False
    ka, kb = (sa.st_dev, sa.st_ino), (sb.st_dev, sb.st_ino)""", """    if os.name == 'nt':   # exFAT 등은 파일 번호가 믿을 만하지 않다 — 대소문자 · 정규화 무시 경로로도 본다
        def norm(p):
            q = _show(os.path.realpath(p))
            return unicodedata.normalize('NFC', os.path.normcase(q)).rstrip('\\\\') + '\\\\'
        na, nb = norm(a), norm(b)
        if na.startswith(nb) or nb.startswith(na):
            return True
    try:
        sa, sb = os.stat(a), os.stat(b)
    except OSError:
        return False
    ka, kb = (sa.st_dev, sa.st_ino), (sb.st_dev, sb.st_ino)""")

# 7) run_rule — 정리할 곳에 접두어
rep("""    dest = os.path.expanduser((rule.get('dest') or '').strip())
    label = rule.get('target') or rule.get('name') or '?'""", """    dest = _ext(os.path.expanduser((rule.get('dest') or '').strip()))
    label = rule.get('target') or rule.get('name') or '?'""")

# 8) 잠금
rep("""        try:
            fcntl.flock(lockf, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except OSError:
            log(""", """        try:
            _lock(lockf)
        except OSError:
            log(""")
rep("""def wanted(name: str, captures: bool) -> bool:""", """def _lock(f) -> None:
    \"\"\"잡지 못하면 OSError. 맥 flock, 윈도우 msvcrt.locking(첫 바이트 — 파일 끝 너머도 잠글 수 있다). 닫으면 풀린다.\"\"\"
    if fcntl is not None:
        fcntl.flock(f, fcntl.LOCK_EX | fcntl.LOCK_NB)
        return
    f.seek(0)
    msvcrt.locking(f.fileno(), msvcrt.LK_NBLCK, 1)


def _unlock(f) -> None:
    if fcntl is None and not f.closed:
        try:
            f.seek(0)
            msvcrt.locking(f.fileno(), msvcrt.LK_UNLCK, 1)
        except OSError:
            pass


def wanted(name: str, captures: bool) -> bool:""")
rep("""        idx.save(prune=not STOP.is_set())
    finally:
        lockf.close()""", """        idx.save(prune=not STOP.is_set())
    finally:
        _unlock(lockf)
        lockf.close()""")

io.open(P, "w", encoding="utf-8", newline="").write(s)
print("ok")
