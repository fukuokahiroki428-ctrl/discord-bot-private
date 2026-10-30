# -*- coding: utf-8 -*-
"""organize.py 윈도우 단독 시험 — 맥 akashi/tests/organize.py 의 가짜 자료 + 윈도우에서만 깨질 곳(260자 · 잠금 · 접두어 누출).

앱 없이 --rules-file 로 돌린다. 모든 자료는 지어낸 것이고 시험 폴더(D:\\PredormitionTest\\organize_t)에서만 쓴다.
"""
import hashlib
import json
import os
import shutil
import subprocess
import sys
import time
from pathlib import Path

PY = r"D:\새 폴더 (2)\Predormition\python_env\python.exe"
ORG = r"D:\새 폴더 (2)\Predormition-src\windows\resources\tools\organize.py"
BASE = Path(r"D:\PredormitionTest\organize_t")
LP = "\\\\?\\"
ACC = '공작함 아카시・@akashi_demo-(X ／ twitter.com)'
fails = []


def check(name, ok, detail=''):
    print(('  OK  ' if ok else '  XX  ') + name + ('' if ok else '\n        ' + str(detail)))
    if not ok:
        fails.append(name)


def make_downloads(root: Path) -> Path:
    u = root / 'twitter' / 'akashi_demo'
    for d in ('media/_complete', 'media/sub', 'profiles/target/공작함 아카시(@akashi_demo)',
              'profiles/followers/Stranger(@someone)', 'captures'):
        (u / d).mkdir(parents=True, exist_ok=True)
    files = {
        'media/20251103_142000_111.jpg': b'A' * 100,
        'media/_complete/20251103_142000_111.jpg': b'A' * 100,
        'media/20190430_235900_222.png': b'B' * 50,
        'media/20190501_000100_333.mp4': b'C' * 70,
        'media/nodate.jpg': b'D' * 30,
        'media/sub/20251110_000000_dup.jpg': b'E' * 10,
        'media/_complete/20251110_000000_dup.jpg': b'F' * 10,
        'media/note.txt': b'not media',
        'media/20251101_000000_x.mp4.part': b'partial',
        'captures/20251103_142000_111.html': b'<html></html>',
        'profiles/followers/Stranger(@someone)/profile_20261003.jpg': b'Q' * 9,
    }
    for rel, data in files.items():
        (u / rel).write_bytes(data)
    t = time.mktime((2024, 7, 15, 1, 1, 0, 0, 0, -1))
    os.utime(u / 'media/nodate.jpg', (t, t))
    # 260자 넘는 받은 곳 — 일본어 긴 폴더 넷 + 긴 이름(윈도우 파이썬이 접두어 없이는 못 여는 깊이)
    deep = Path(LP + str(u / 'media')) / ('ながいフォルダ名' * 6) / ('ながいフォルダ名' * 6) / ('ながいフォルダ名' * 6)
    deep.mkdir(parents=True, exist_ok=True)
    long_file = deep / ('20250102_030405_' + 'あ' * 70 + '.jpg')
    long_file.write_bytes(b'L' * 40)
    return u, len(str(long_file)) - len(LP)


def snapshot(root: Path) -> dict:
    out = {}
    for dp, dn, fn in os.walk(LP + str(root)):
        for f in fn:
            p = os.path.join(dp, f)
            st = os.stat(p)
            out[p[len(LP):]] = (hashlib.sha256(open(p, 'rb').read()).hexdigest(), st.st_mtime_ns)
    return out


def tree(dest: Path) -> list:
    out = []
    for dp, dn, fn in os.walk(LP + str(dest)):
        for f in fn:
            if not f.startswith('.'):
                out.append(os.path.relpath(os.path.join(dp, f), LP + str(dest)).replace('\\', '/'))
    return sorted(out)


def run(rules_file: Path):
    r = subprocess.run([PY, ORG, '--rules-file', str(rules_file)], capture_output=True, timeout=120,
                       env=dict(os.environ, PYTHONIOENCODING='utf-8'))
    out = r.stdout.decode('utf-8', 'replace')
    evs = [json.loads(l) for l in out.splitlines() if l.strip().startswith('{')]
    return r.returncode, evs, out, r.stderr.decode('utf-8', 'replace')


def main():
    if BASE.exists():
        shutil.rmtree(LP + str(BASE))
    dl = BASE / 'dl'
    dest = BASE / 'out' / 'gaekkin'
    dest.parent.mkdir(parents=True, exist_ok=True)
    src, deep_len = make_downloads(dl)
    print('긴 경로 받은 파일: %d자' % deep_len)
    before = snapshot(dl)
    rules = BASE / 'rules.json'
    rules.write_text(json.dumps({'rules': [{'id': 'r1', 'platform': 'twitter', 'target': '@akashi_demo', 'name': '',
                                            'source': '', 'roots': [str(dl)], 'dest': str(dest)}],
                                 'captures': False}, ensure_ascii=False), encoding='utf-8')

    code, evs, out, err = run(rules)
    check('끝까지 돈다(종료 0 · done)', code == 0 and evs and evs[-1].get('ev') == 'done', err[-800:] or out[-800:])
    done = evs[-1] if evs else {}
    check('오류 0', done.get('errors') == 0, [e for e in evs if e.get('ev') == 'log' and e.get('level') != 'info'])
    leak = [l for l in out.splitlines() if '\\\\?\\\\' in l or '\\\\\\\\?' in l]
    check('앱으로 나가는 줄에 긴 경로 접두어가 새지 않는다', not leak, leak[:3])
    res = [e for e in evs if e.get('ev') == 'resolved']
    check('resolved 의 folder 가 보통 윈도우 경로', res and res[0].get('folder', '').startswith(str(dest)), res[:1])

    got = tree(dest)
    want_base = sorted([
        ACC + '/令和7年11月/20251103_142000_111.jpg',
        ACC + '/平成31年4月/20190430_235900_222.png',
        ACC + '/令和元年5月/20190501_000100_333.mp4',
        ACC + '/令和6年7月/nodate.jpg',
        ACC + '/令和7年11月/20251110_000000_dup.jpg',
        ACC + '/令和7年11月/20251110_000000_dup (2).jpg',
    ])
    long_name = '20250102_030405_' + 'あ' * 70 + '.jpg'
    want = sorted(want_base + [ACC + '/令和7年1月/' + long_name])
    check('정리 결과가 맥 기준과 같다(이름 · 연호 · 중복 · (2) · 빼기) + 긴 경로 파일', got == want,
          '더 있음: %s / 없음: %s' % (sorted(set(got) - set(want)), sorted(set(want) - set(got))))
    check('원본이 바이트 · 시각까지 그대로', snapshot(dl) == before)

    code2, evs2, out2, err2 = run(rules)
    d2 = evs2[-1] if evs2 else {}
    check('다시 돌리면 새로 두는 것 0', code2 == 0 and d2.get('copied') == 0, d2 or err2[-500:])

    # 잠금 — 같은 계정 폴더를 다른 정리가 잡고 있으면 건너뛴다
    import msvcrt
    lock = Path(LP + str(dest / ACC / '.hanishiki_organize.lock'))
    with open(lock, 'a') as f:
        f.seek(0)
        msvcrt.locking(f.fileno(), msvcrt.LK_NBLCK, 1)
        code3, evs3, out3, err3 = run(rules)
        f.seek(0)
        msvcrt.locking(f.fileno(), msvcrt.LK_UNLCK, 1)
    warn = [e for e in evs3 if e.get('ev') == 'log' and '다른 정리' in (e.get('msg') or '')]
    check('잠금이 걸린 폴더는 건너뛴다', bool(warn), evs3[-3:] or err3[-500:])

    # 겹침 — 정리할 곳이 받은 곳 안(대소문자만 다르게)
    rules2 = BASE / 'rules2.json'
    rules2.write_text(json.dumps({'rules': [{'id': 'r2', 'platform': 'twitter', 'target': '@akashi_demo',
                                             'source': '', 'roots': [str(dl)],
                                             'dest': str(dl).upper() + '\\TWITTER\\AKASHI_DEMO\\out'}]},
                                 ensure_ascii=False), encoding='utf-8')
    code4, evs4, out4, err4 = run(rules2)
    ov = [e for e in evs4 if e.get('ev') == 'log' and '겹칩니다' in (e.get('msg') or '')]
    check('받은 곳 안(대소문자 다름)을 정리할 곳으로 주면 거부', bool(ov), evs4[-3:] or err4[-500:])

    print('\n실패 %d건' % len(fails))
    return 1 if fails else 0


if __name__ == '__main__':
    sys.exit(main())
