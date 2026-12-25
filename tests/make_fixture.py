# -*- coding: utf-8 -*-
"""Create a deterministic synthetic WorkBuddy log tree for tests/screenshots.

Usage: python tests/make_fixture.py [out_dir]
Writes <out_dir>/projects/<workspace>/<session>.jsonl and prints the path.
"""

from __future__ import annotations

import json
import os
import shutil
import sys

BASE_MS = 1796000000000  # 2026-11-30-ish, fixed for reproducibility


def rec_user(text: str, ts: int) -> dict:
    return {
        "role": "user",
        "timestamp": ts,
        "content": (
            '<system-reminder data-role="user-context">\n<user_info>\nOS Version: win32\n'
            "Workspace Folder: C:/demo\n</user_info>\n</system-reminder>\n"
            "<user_query>%s</user_query>" % text
        ),
    }


def rec_usage(ts: int, model: str, inp: int, out: int, cache: int, cw: int = 0, session_id: str = "") -> dict:
    ru = {
        "prompt_tokens": inp,
        "completion_tokens": out,
        "total_tokens": inp + out,
        "prompt_cache_hit_tokens": cache,
        "prompt_tokens_details": {"cached_tokens": cache},
    }
    if cw:
        ru["prompt_tokens_details"]["cached_creation_tokens"] = cw
    return {
        "role": "assistant",
        "type": "function_call",
        "timestamp": ts,
        "sessionId": session_id,
        "providerData": {
            "model": model,
            "requestModelId": model,
            "rawUsage": ru,
            "usage": {"inputTokens": inp, "outputTokens": out, "totalTokens": inp + out},
        },
    }


def write_session(path: str, title: str, rows, session_id: str = "") -> None:
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8") as fh:
        fh.write(json.dumps(rec_user(title, BASE_MS), ensure_ascii=False) + "\n")
        fh.write("{broken json line\n")
        for i, (model, inp, out, cache, cw) in enumerate(rows):
            ts = BASE_MS + i * 3_600_000 + 60_000  # one hour apart
            fh.write(json.dumps(rec_usage(ts, model, inp, out, cache, cw, session_id), ensure_ascii=False) + "\n")


def main() -> str:
    out = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(__file__), "fixture")
    proj = os.path.join(out, "projects")
    if os.path.isdir(out):
        shutil.rmtree(out)
    os.makedirs(proj, exist_ok=True)

    ws1 = os.path.join(proj, "c-Users-demo-Desktop-alpha")
    write_session(
        os.path.join(ws1, "sess-a.jsonl"),
        "帮我检查构建并修复失败的单测",
        [
            ("glm-5.2", 4000, 800, 1000, 0),
            ("glm-5.2-x", 5000, 900, 2000, 0),  # merged to glm-5.2 by MODEL_MERGE
            ("deepseek-v4-flash", 20000, 3000, 15000, 0),
            ("claude-opus-4-8", 30000, 4000, 10000, 5000),  # non-zero cache write
            ("hy4-flash-free", 1000, 200, 0, 0),
        ],
    )
    write_session(
        os.path.join(ws1, "sess-b.jsonl"),
        "整理周报",
        [("hy4-flash-free", 800, 120, 0, 0), ("hy4-flash-free", 900, 140, 0, 0)],
    )
    # subagent log belongs to parent session via sessionId
    sub = os.path.join(ws1, "sess-a", "subagents")
    os.makedirs(sub, exist_ok=True)
    with open(os.path.join(sub, "agent-1.jsonl"), "w", encoding="utf-8") as fh:
        for i in range(3):
            fh.write(json.dumps(rec_usage(BASE_MS + 7_200_000 + i * 60_000, "glm-5.2", 1000, 100, 500, 0, "sess-a"), ensure_ascii=False) + "\n")

    ws2 = os.path.join(proj, "2026-08-07-15-33-18")
    write_session(
        os.path.join(ws2, "sess-c.jsonl"),
        "写一个响应式落地页",
        [("deepseek-v4-pro", 12000, 2000, 6000, 0), ("glm-5.2", 3000, 500, 1000, 0)],
    )

    # a workspace with no usage must be ignored
    empty = os.path.join(proj, "empty-workspace")
    os.makedirs(empty, exist_ok=True)
    with open(os.path.join(empty, "sess-empty.jsonl"), "w", encoding="utf-8") as fh:
        fh.write(json.dumps(rec_user("only chatter", BASE_MS), ensure_ascii=False) + "\n")

    print(proj)
    return proj


if __name__ == "__main__":
    main()
