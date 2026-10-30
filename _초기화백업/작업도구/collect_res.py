# -*- coding: utf-8 -*-
"""워크플로 일지(journal.jsonl)에서 묶음별 풀이를 모아 merge/decisions.json · merge/followups.md 로.

custom 글은 merge/res/<묶음>/<custom_file>. 같은 조각을 두 번 풀었으면 나중 것을 쓴다.
CMakeLists 세 조각은 finalize_cmake.py 가 따로 했으므로 여기서는 '윈도우 파일 그대로' 로 둔다(조립 대상 아님).
"""
import io
import json
import os
import sys

S = os.path.dirname(os.path.abspath(__file__))
J = r"C:\Users\Admin\.claude\projects\D--------2-\f8ffc228-19d9-4b79-92c2-30d7753a5e49\subagents\workflows\wf_0fe06d0e-e8d\journal.jsonl"


def group_of(hid, groups):
    for g in groups:
        if any(h["id"] == hid for h in g["hunks"]):
            return g["key"]
    return None


def main():
    groups = json.load(io.open(os.path.join(S, "merge", "groups.json"), encoding="utf-8"))
    dec, fol, seen_groups = {}, [], {}
    for line in io.open(J, encoding="utf-8"):
        try:
            j = json.loads(line)
        except ValueError:
            continue
        if j.get("type") != "result":
            continue
        r = j.get("result") or j.get("value") or {}
        if not isinstance(r, dict) or "resolutions" not in r:
            continue
        keys = {group_of(x["hunk_id"], groups) for x in r["resolutions"]}
        keys.discard(None)
        gk = sorted(keys)[0] if keys else "?"
        seen_groups[gk] = len(r["resolutions"])
        for x in r["resolutions"]:
            cp = ""
            if x["mode"] == "custom":
                cp = os.path.join(S, "merge", "res", gk, x["custom_file"].replace("/", "\\"))
            dec[x["hunk_id"]] = {"mode": x["mode"], "custom_path": cp, "risk": x["risk"], "group": gk,
                                 "rationale": x["rationale"]}
        for f in r.get("followups", []):
            fol.append((gk, f))
    io.open(os.path.join(S, "merge", "decisions.json"), "w", encoding="utf-8").write(
        json.dumps(dec, ensure_ascii=False, indent=1))
    with io.open(os.path.join(S, "merge", "followups.md"), "w", encoding="utf-8") as f:
        for gk, x in fol:
            f.write("### [%s] %s (%s)\n- 무엇: %s\n- 어떻게: %s\n\n" % (gk, x.get("file"), x.get("line", ""), x["what"], x["how"]))
    total = sum(len(g["hunks"]) for g in groups)
    print("묶음:", ", ".join("%s(%d)" % kv for kv in sorted(seen_groups.items())))
    print("풀이 %d / %d 조각, followups %d" % (len(dec), total, len(fol)))
    missing = [g["key"] for g in groups if g["key"] not in seen_groups]
    print("아직 없는 묶음:", missing)


if __name__ == "__main__":
    main()
