---
name: token-dashboard
description: 生成 WorkBuddy Token 消耗看板（macOS 风格单页 + 请求级真实 usage，含 KPI 环比与趋势 / 洞察条 / 多视图热力图 / 0–24 时模型分布 / 每日模型比例 / 成本与缓存 / 模型总览 / 单次请求分布 / 工作空间-会话-请求三级下钻 / 模型筛选 / 命令面板 / 导出）。当用户想查看自己的 token 用量、消耗统计、成本审计时使用，例如"看看我的 token 用量""token 审计""生成本月消耗看板"。
---

# Token 消耗看板

为本机 WorkBuddy 生成一张请求级真实 usage 的 Token 消耗看板。

## 执行步骤

1. **确认数据目录**：默认 `~/.workbuddy/projects`（Windows / macOS / Linux 通用）。若用户想看其他目录的日志，用 `--projects` 参数传入。
2. **选择 Python**：优先使用平台的托管 Python 运行时；没有则用系统 `python3`（Windows 为 `python`）。脚本仅依赖标准库（3.8+），**无需安装任何依赖**。
3. **生成看板**（`scripts` 与 `SKILL.md` 同目录，用绝对路径调用）：

   ```
   # 本地离线查看：单文件（数据压缩后内联）
   python <skill目录>/scripts/gen_dashboard.py --out <工作区>/token-dashboard.html --standalone

   # 或者：页面 + 外置 data/token-data.js（需要本地 HTTP 服务）
   python <skill目录>/scripts/gen_dashboard.py --out <工作区>/token-dashboard.html
   ```

   - 默认输出 `token-dashboard.html`（以及同目录的 `token-data.js`）；`--standalone` 会把压缩数据内联进 HTML，直接双击即可离线打开。
   - 数据目录不存在时脚本会报错退出并提示，此时告知用户本机可能未使用过 WorkBuddy。
   - 旧版 `macos_skin.py` 仍保留；v2 模板已内置 macOS 皮肤，直接透传即可。

4. **部署到线上**（仅维护者）：运行 `deploy/update_token_dashboard.sh`，生成 `--standalone` 页面并原子替换 `tencent-cloud:/var/www/aihot-v2/token-dashboard.html`。

5. **展示结果**：打开生成的 `token-dashboard.html`，口头汇报关键数字：合计 token、日均、会话/轮次、输入输出比、缓存命中率、预估金额、TOP 模型。

## 看板能力

- KPI 卡片：合计 Token / 日均 / 会话 / 轮次 / 输入输出比 / 缓存命中率 / 预估金额（元），每张带环比上一周期徽标与迷你趋势线
- 洞察条：峰值日 / 最忙模型 / 最活跃工作空间 / 缓存节省 / 单次最大请求（点击联动）
- 日活热力图（按日期 / 按星期 × Token / 请求数 / 成本，20 分钟粒度，移动端按小时）、0–24 时模型山脊图、每日模型用量堆叠柱（含「其他」；每日/累计、7 日均线、超长区间按周汇总）、单次请求大小分布（50%/90% 分位，对数横轴）
- 成本与缓存：窗口成本与有效单价、缓存净节省与 Token 构成、月度预算（本地保存）、最贵会话 TOP 5、每日堆叠成本图
- 模型洞察：请求分布山脊图 + 模型总览表（请求/Token/占比/环比/缓存率/成本/牌价/活跃天/趋势，可排序）
- 全局模型筛选（弹层多选，全站联动）、工作空间 → 会话 → 单次请求三级下钻（散点 + 明细表，含成本列）
- 时间范围：1 / 3 / 7 / 30 / 90 天 + 自定义日期区间；导出 CSV / JSON / 文字摘要 / 视图链接 / 打印
- 命令面板（Ctrl/⌘ + K）、快捷键（`?` 帮助、`/` 搜索、`t` 主题、`1–4` 切范围、`Esc` 关闭）、URL hash 保存视图状态
- 深浅色主题（同步站点 `data-theme` / 系统偏好，记忆偏好）
- 响应式：桌面 12 列网格、移动端单列 + 2 列 KPI + 触屏 tooltip
- 数据无损压缩：6 MB → ~1.9 MB（gzip ~0.88 MB），页面内嵌解码器

## 数据与口径说明

- 数据源：`~/.workbuddy/projects/**/*.jsonl` 中每条记录的 `providerData.rawUsage / usage` 字段（请求级真实 usage，非估算）；深层子代理日志（`subagents/agent-*.jsonl`）自动归属父会话。
- 会话标题：优先取 `<user_query>`，剥掉 `<system-reminder>` 等上下文包装；取不到时用「未命名 · 时间 · 模型」兜底。
- 预估金额基于 `scripts/gen_dashboard.py` 头部 `PRICE` 表（单位：元/百万 token，格式 `[输入, 输出, 缓存命中]`），按每条请求的**实际缓存命中**计价：读命中走缓存价、缓存写入（Claude 系）按 1.25× 输入价、其余输入走输入价。不同用户套餐价格不同，**汇报时应说明这是按牌价的粗略预估**，用户可自行修改 `PRICE` 表。

## 注意

- Windows 控制台为 GBK 时脚本已内置 UTF-8 输出保护，若仍乱码不影响 HTML 生成。
- 看板内数据完全来自本机日志，不会外发；默认生成的是本地文件，不会自动上传。
- 详见 `README.md`（架构/部署/测试）与 `UPGRADE.md`（版本记录）。
