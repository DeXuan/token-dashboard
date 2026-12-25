# -*- coding: utf-8 -*-
"""Generate a deterministic, privacy-safe DEMO dataset for screenshots/tests.

Usage: python tests/make_demo.py [out_dir]
Creates <out_dir>/projects/<workspace>/<session>.jsonl (no real user data).
"""

from __future__ import annotations

import datetime
import json
import os
import random
import shutil
import sys

SEED = 20261225
MODELS = [
    ("claude-opus-4-8", 1.6),
    ("deepseek-v4-flash", 1.2),
    ("deepseek-v4-pro", 0.8),
    ("glm-5.2", 1.0),
    ("hy4-flash-free", 0.9),
    ("qwen3-max", 0.6),
    ("kimi-k2", 0.5),
    ("minimax-m2", 0.4),
]
WORKSPACES = [
    ("c-Users-demo-projects-peak-dashboard", ["修复 KPI 卡片在窄屏下的溢出", "给趋势图加上按周聚合", "重构数据层缓存", "排查今日数据缺失"]),
    ("c-Users-demo-Desktop-morning-brief", ["生成 12 月 25 日 AI 晨报", "校对头条摘要", "补充模型榜单卡片", "修复移动端排版"]),
    ("c-Users-demo-Desktop-health", ["整理年度体检报告", "对比两次体检指标", "导出用药提醒表"]),
    ("demo-data-pipeline", ["重跑昨晚的清洗任务", "排查分区表延迟", "补一份口径说明"]),
    ("demo-doc-assistant", ["把会议纪要整理成待办", "润色产品更新说明", "生成接口变更清单"]),
    ("2026-11-02-10-30-00", ["搭建周报工作台", "调整看板配色", "增加导出按钮"]),
    ("demo-infra-monitor", ["汇总节点健康检查", "排查磁盘告警", "更新巡检脚本"]),
    ("demo-cost-audit", ["核对本月云账单", "整理成本分摊表", "对比三种实例价格"]),
    ("c-Users-demo-projects-notes", ["把访谈记录整理成稿", "生成目录页", "校对错别字"]),
    ("demo-lab-eval", ["对比新模型评测结果", "整理失败样例", "生成评测周报"]),
    ("c-Users-demo-Downloads-firmware", ["整理固件升级说明", "核对校验和", "写回滚步骤"]),
    ("demo-ops-runbook", ["补全发布检查单", "整理故障复盘模板", "更新值班表"]),
]


def main() -> str:
    out = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(__file__), "demo-projects")
    proj = os.path.join(out, "projects")
    if os.path.isdir(out):
        shutil.rmtree(out)
    os.makedirs(proj, exist_ok=True)
    rnd = random.Random(SEED)
    now = datetime.datetime.now().replace(second=0, microsecond=0)
    end = now - datetime.timedelta(minutes=20)
    start = end - datetime.timedelta(days=60)

    model_names = [m for m, _ in MODELS]
    weights = [w for _, w in MODELS]
    total_sessions = 0
    total_rows = 0

    for wi, (ws, titles) in enumerate(WORKSPACES):
        wsdir = os.path.join(proj, ws)
        os.makedirs(wsdir, exist_ok=True)
        n_sess = 14 - wi
        for si in range(n_sess):
            title = rnd.choice(titles) + (" #%d" % (si + 1) if si % 3 == 0 else "")
            sid = "demo-%02d-%02d-%04d" % (wi, si, rnd.randint(1000, 9999))
            n_req = rnd.randint(25, 140)
            # bias activity to working hours (9-23) with a few late-night spikes
            day = rnd.randint(0, 59)
            base = start + datetime.timedelta(days=day, hours=rnd.randint(8, 22), minutes=rnd.randint(0, 50))
            lines = [json.dumps({
                "role": "user", "timestamp": int(base.timestamp() * 1000),
                "content": "<system-reminder>demo</system-reminder>\n<user_query>%s</user_query>" % title,
            }, ensure_ascii=False)]
            ts = base
            for r in range(n_req):
                ts += datetime.timedelta(minutes=rnd.choice([1, 2, 2, 3, 5, 8]))
                model = rnd.choices(model_names, weights=weights)[0]
                if model.startswith("claude-opus"):
                    inp = rnd.randint(40_000, 160_000)
                    out = rnd.randint(800, 6_000)
                    cache = int(inp * rnd.uniform(0.55, 0.95))
                    cw = max(0, inp - cache - rnd.randint(1000, 8000))
                else:
                    inp = rnd.randint(6_000, 90_000)
                    out = rnd.randint(300, 4_000)
                    cache = int(inp * rnd.uniform(0.55, 0.95))
                    cw = 0
                ru = {
                    "prompt_tokens": inp, "completion_tokens": out, "total_tokens": inp + out,
                    "prompt_cache_hit_tokens": cache,
                    "prompt_tokens_details": {"cached_tokens": cache},
                }
                if cw:
                    ru["prompt_tokens_details"]["cached_creation_tokens"] = cw
                lines.append(json.dumps({
                    "role": "assistant", "type": "function_call", "timestamp": int(ts.timestamp() * 1000),
                    "sessionId": sid,
                    "providerData": {"model": model, "rawModelId": model, "rawUsage": ru,
                                     "usage": {"inputTokens": inp, "outputTokens": out, "totalTokens": inp + out}},
                }, ensure_ascii=False))
                total_rows += 1
            with open(os.path.join(wsdir, sid + ".jsonl"), "w", encoding="utf-8") as fh:
                fh.write("\n".join(lines) + "\n")
            total_sessions += 1

    print("demo projects:", proj, "| sessions:", total_sessions, "| rows:", total_rows)
    return proj


if __name__ == "__main__":
    main()
