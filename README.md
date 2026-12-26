# Token 消耗看板

把 WorkBuddy 本机会话日志里的**请求级真实 usage** 变成一张 macOS 风格的单页看板（v2.3 全面自检与精细化打磨）：KPI 环比与趋势、洞察条、多视图热力图、0–24 时模型分布、每日模型用量、成本与缓存、模型总览、单次请求大小分布，以及「工作空间 → 会话 → 请求」三级下钻；支持模型筛选、命令面板、快捷键、URL 状态分享与 CSV/JSON/摘要导出。

> 页面完全离线生成，数据来自本机 `~/.workbuddy/projects/**/*.jsonl`，不会外发。

![桌面端（浅色）](docs/screenshots/desktop-light.png)

| 深色 | 移动端 |
| --- | --- |
| ![桌面端（深色）](docs/screenshots/desktop-dark.png) | ![移动端](docs/screenshots/mobile-light.png) |

> 截图使用 `tests/make_demo.py` 生成的演示数据（不含任何真实用量）。

## 功能

| 模块 | 说明 |
| --- | --- |
| KPI 卡片 | 合计 Token / 日均（有数据天） / 会话 / 轮次 / 输入输出比 / 缓存命中率 / 预估金额；每张卡带**环比上一周期**徽标（涨跌着色，成本降为绿）与**迷你趋势线** |
| 洞察条 | 峰值日 / 最忙模型 / 最活跃工作空间 / 缓存节省 / 单次最大请求，点击直接定位（切到当日、筛模型、下钻工作空间、滚到成本卡） |
| 日活分布 | 热力图支持**按日期 / 按周（周一–周日）** 与 **Token / 请求数 / 成本** 三种指标；20 分钟粒度（移动端按小时）+ 凌晨/上午/下午/晚间四段占比 |
| 工作空间活跃分布 | 工作空间 / 会话两种列表，支持搜索、按 Token/会话数/**成本**排序、1X–5X 可视化倍率、分页加载；每项显示预估成本 |
| 0–24 时 · 模型分布 | TOP 8 模型山脊图，对数纵轴，点击图例高亮单模型 |
| 每日模型用量 | 堆叠柱（TOP 8 + 其他），点击下方模型卡片高亮；**每日 / 累计**切换、**7 日均线**（虚线）；超过 120 天自动按周汇总；「其他」保证柱高之和等于当日总量 |
| 成本与缓存 | 窗口成本（日均 / 平均每轮 / 有效单价 ¥每百万 token）、缓存净节省（读节省 − 写入溢价、四段 Token 构成条）、**月度预算**（本地存储、进度条、预计月底 / 超支提醒）、最贵会话 TOP 5（点击下钻）；每日堆叠成本图（TOP 6 模型 + 其他，超长区间按周汇总） |
| 模型洞察 | 请求分布山脊图 + **模型总览表**（请求 / Token / 占比 / 环比 / 缓存率 / 成本 / 牌价 / 活跃天 / 趋势，可排序，默认 TOP 10 可展开全部） |
| 三级下钻 | 工作空间 → 会话 → 请求散点 / 明细表（含成本列；大列表自动采样/截断并提示）；受模型筛选联动 |
| 全局模型筛选 | 工具栏「全部模型」弹层：搜索、勾选、全选/清空；KPI、洞察、热力、趋势、成本、模型表、下钻全部联动 |
| 模型家族合并 | 工具栏「按模型 / 按家族」：把厂商前缀（`ca-/gb-/sn-…`）、日期后缀（`-1017`）、`-sg`、`-v4-1-` 连接符、`DeepSeek` 大小写差异的同一模型合并为一个家族；家族牌价为各成员按 Token 加权的均价，成本仍按成员原价逐请求计价 |
| 工作空间周期对比 | 工作空间卡片显示与等长上一周期的 Token 环比（▲/▼/持平/新），悬停看上期/本期 |
| 时间刷选 | 在「每日模型用量」图上按住拖拽框选日期区间，松手即切到该区间（拖动 <6px 视为点击） |
| 保存的视图 | 工具栏 ☆：把当前视图（区间、模型筛选、热力视图/指标、工作空间下钻、家族模式、密度）命名保存，一键恢复或删除，最多 12 个 |
| 密度切换 | 工具栏 ≣ 或快捷键 `D`：舒适 / 紧凑两档，记忆到本机 |
| 打印报告版 | 导出菜单「打印报告版」：报告标题 + 区间/筛选 + 7 项 KPI + TOP 5 模型/工作空间表，A4 单列版式，强制白底，隐藏所有交互控件 |
| 可编辑牌价 | 工具栏 ¥：按原始模型修改输入/输出/缓存命中价（元/百万 token，家族模式下同样按原始模型编辑与计价），全站成本即时重算并记忆到本机；可一键恢复默认 |
| 视觉与可读性 | v2.3：卡片头统一高度、热力小时刻度像素级对齐、热力 7 档分位色阶、工作空间 24 小时活跃轮廓、次要文字与 SVG 轴对比度达 WCAG AA、键盘可聚焦热力格、移动端工具栏 3 行、平板 701–900px 弹层不裁切 |
| 时间范围 | 1 / 3 / 7 / 30 / **90 天**预设 + 自定义起止日期（带校验与重置）；环比自动取等长上一周期 |
| 导出与分享 | 导出菜单：CSV（当前视图与筛选）、JSON、文字摘要复制、当前视图链接复制、打印；操作均有 toast 反馈 |
| 命令面板 | `Ctrl/⌘ + K` 打开：21 条命令（时间范围、主题、热力视图/指标、每日/累计、模型总览、筛选、导出、复制、滚动到成本、帮助）+ 快速查找工作空间 / 会话 / 模型并直接筛选或下钻 |
| 快捷键 | `Ctrl/⌘+K` 命令面板、`?` 帮助、`/` 搜索、`t` 切主题、`d` 密度、`1–4` 切 1/3/7/30 天、`Esc` 关闭弹层/退出下钻 |
| URL 状态 | 当前视图（窗口或自定义区间、模型筛选、热力视图/指标、下钻工作空间、家族模式）写入 URL hash，可分享/收藏；解析使用名称而非下标 |
| 数据新鲜度 | 顶栏显示「数据更新 · 生成时间（N 分钟前）」，悬停看完整时间 |
| 主题 | 浅色 / 深色，自动跟随站点 `data-theme` 与系统偏好，记忆到 localStorage |
| 移动端 | 430px 无横向溢出；热力图自动切换 24 格/行；触屏可读取 tooltip；弹层自适应宽度 |
| 无障碍 | 语义化按钮、`aria-pressed`、键盘可操作、`prefers-reduced-motion`、可访问名称 |

## 快速开始

仅依赖 Python 标准库（3.8+）。

```bash
# 默认：生成页面 + 外置数据（token-dashboard.html + token-data.js）
python scripts/gen_dashboard.py --out out/token-dashboard.html

# 单文件离线版：把压缩后的数据内联进 HTML（推荐本地直接双击打开）
python scripts/gen_dashboard.py --out out/token-dashboard.html --standalone

# 自定义日志目录 / 调试
python scripts/gen_dashboard.py --projects /path/to/projects --out out/t.html
python scripts/gen_dashboard.py --out out/t.html --no-compress   # 不压缩，排查用
```

用本地 HTTP 服务打开外置数据版（`file://` 下外置 `<script src>` 会被浏览器拦截）：

```bash
cd out && python -m http.server 8000
# http://127.0.0.1:8000/token-dashboard.html
```

## 数据口径

- 数据源：`~/.workbuddy/projects/<工作空间>/**.jsonl` 中每条记录的 `providerData.rawUsage / usage`。
- 子代理日志（`subagents/agent-*.jsonl`）按 `sessionId` 归属父会话。
- 会话标题：优先取 `<user_query>`，剥掉 `<system-reminder>` 等内部包装；仍取不到时用「未命名 · 时间 · 模型」兜底。
- 模型名合并：`MODEL_MERGE = {'glm-5.2-x': 'glm-5.2'}`（脚本顶部可改）。
- 预估金额：按 `gen_dashboard.py` 头部 `PRICE` 表（元 / 百万 token，`[输入, 输出, 缓存命中]`）逐请求计价；缓存读走缓存价，缓存写（Claude）按 1.25× 输入价，其余走输入价。**是牌价估算，不代表实际账单**，可自行修改 `PRICE`。
- 缓存口径：每次请求的缓存读/写先按输入量截断（读 ≤ 输入，读 + 写 ≤ 输入）再累加，所有面板（KPI、热力、模型表、成本卡）使用同一口径；「缓存净节省」= 读节省 − 写入溢价（1.25× 输入价相对输入价的增量）。
- 环比：自动取与当前窗口等长的上一周期（自定义区间按天数推算）；上一周期为 0 时显示「—」。
- 月度预算：仅保存在浏览器 `localStorage`（`td_budget`），不上传；按「本月已用」与剩余天数估算月底支出。
- 本机偏好（均只存 `localStorage`，不随页面外发）：`td_family` 家族合并、`td_density` 密度、`td_views` 保存的视图、`td_prices` 自定义牌价（`{"模型名": [输入, 输出, 缓存命中]}`，仅存与默认表不同的项；读取时优先于内置 `PRICE` 表）。
- 家族合并口径：家族牌价 = 成员牌价按 Token 加权平均（用于模型总览展示）；成本始终按每条请求的原始模型牌价计算，因此合并前后的预估金额一致。

## 无损压缩（v2）

`token-data.js` 从 ~6.0 MB 压到 ~1.9 MB（gzip 后 ~0.88 MB），页面内嵌解码器在渲染前还原 `D.sess`：

- 列式存储 + 全局 delta + zigzag varint + base64；
- `col2(total) = col3(input) + col4(output)` 仅在例外处存 `(下标, 值)`；
- 模型下标定长 7 bit 打包（模型数 ≥ 128 时自动退回 varint）；
- `col6`（缓存写入）非零时单独存列，不丢数据；
- 编码器内置「编码 → 解码 → 逐行比对 + 元数据比对」自校验，失败自动回退为明文 JSON（v1）。

实现见 `scripts/token_dash_codec.py` 与 `scripts/template.html` 内联解码器。

## 部署（线上页面）

线上地址：`https://恭喜发财888.cn:9006/web/token-dashboard.html`（Basic Auth）。

推荐**单文件内联**部署：页面本身受 Basic Auth 保护，内联后只有 1 个文件需要上传，天然原子，也不再需要外置 `token-data.js`（避免了 `.gz` 静态旁路与陈旧缓存问题）。

```bash
bash deploy/update_token_dashboard.sh
```

脚本行为：生成 `--standalone` 页面 → 校验内联数据/皮肤 → `scp` 到临时文件 → 同目录 `mv` 原子替换 → 校验远端字节数 → 清理历史外置数据文件。

服务器侧要点：

- nginx 仅对 `location = /web/token-dashboard.html` 与历史 `/web/data/token-data.js` / `.gz` 启用 `auth_basic`；
- `Cache-Control: no-store`，`X-Robots-Tag: noindex, nofollow`；
- 站点主题注入器（`patch_subpages_theme.py`，每 10 分钟）会给页面加 TOC / FAB / dark-fix / 主题层 CSS / WCAG 对比度修正；看板通过「页面自净化」保持自带设计：
  - 提前置位 `window.__v2ReadInited/__v2DarkFix/__v2gf`，让 `v2read` / `v2darkfix` / `v2gridfix` 直接退出；
  - head 顶部脚本用 `MutationObserver` 移除注入的 `v2-theme-layer.css`（它用 `html[data-theme] .card` 等高优先级规则覆盖玻璃拟态令牌），并在清理时移除 `#v2-read-css`；
  - 监听 `[data-wcag]` 即时还原 `v2wcag` 改写的内联文字颜色（含主题切换后）；
  - CSS 隐藏 + DOM 清理注入的 TOC / 分享 / 样式 / 主题 / 返回 FAB 与阅读进度条；`<meta name="v2-toc" content="off">` 声明不注入目录；
  - 覆盖注入器隐藏 `#themeBtn` 的规则（注入 FAB 已清除，保留看板自带主题钮与 macOS 顶栏）。

## 测试

```bash
# 1) Python 单元 + 集成测试（编解码、标题、生成器、standalone、fallback）
python -W ignore -m unittest discover -s tests -p "test_*.py"

# 2) 生成演示数据 → 浏览器 E2E（110 项断言 + 截图）
python tests/make_demo.py tests/demo-projects
python scripts/gen_dashboard.py --projects tests/demo-projects/projects \
       --out out-demo/token-dashboard.html --standalone
node tests/e2e_token_dashboard.cjs --file out-demo/token-dashboard.html --shots docs/screenshots
```

真实数据下 E2E 为 111 项断言（演示数据跨度为 60 天，超长区间按周汇总一项条件跳过）。

E2E 覆盖：数据解码、KPI（环比/趋势线）、洞察条、图表渲染、深浅色、时间窗口（含 90 天预设）、热力视图/指标切换、工作空间/会话下钻、散点/明细表（含成本列）、搜索/排序/倍率/成本排序、模型高亮、模型筛选弹层与联动、自定义日期、超长区间按周汇总、成本与缓存卡（预算、Token 构成、最贵会话下钻）、模型总览表（排序/环比/牌价）、每日累计与 7 日均线、导出菜单（CSV/JSON 下载、摘要/链接复制、toast）、工作空间环比、密度切换与快捷键、模型家族合并开关、图表拖拽刷选、保存视图保存/恢复/删除、可编辑牌价即时生效与恢复、牌价分次保存互不覆盖、越界区间钳制、打印报告头、打印隐藏 tooltip/面包屑、命令面板（搜索/筛选/执行命令）、快捷键与帮助、URL hash、数据新鲜度、移动端无溢出、超窄屏 320px、触屏 tooltip、无 JS 异常；v2.3 追加：卡片头高度统一、工作空间卡片不重叠、热力刻度对齐与多档配色、牌价搜索空态与非法值拦截、701–900px 弹层不越界、帮助弹窗快捷键隔离与 Tab 焦点、Ctrl+K 叠层处理、自定义范围重置、深色打印浅色调色板。

## 目录结构

```
token-dashboard/
├── scripts/
│   ├── gen_dashboard.py      # 入口：扫描日志 → 生成页面 + 压缩数据
│   ├── token_dash_codec.py   # 无损编码/解码 + 自校验
│   ├── template.html         # 看板模板（设计令牌 / 样式 / 全部前端逻辑）
│   └── macos_skin.py         # 旧版换肤脚本（v2 模板已内置皮肤，自动透传）
├── tests/
│   ├── make_fixture.py       # 测试用小样本日志
│   ├── make_demo.py          # 截图/演示用合成数据（无真实用量）
│   ├── test_codec.py
│   ├── test_gen_dashboard.py
│   └── e2e_token_dashboard.cjs
├── deploy/
│   └── update_token_dashboard.sh
├── docs/screenshots/         # README 截图（演示数据）
├── UPGRADE.md                # 升级更新记录
├── SKILL.md                  # WorkBuddy 技能入口
└── README.md
```

## 隐私与安全

- 生成器只读本机文件，不发任何网络请求。
- 线上页面与数据接口均在 Basic Auth 之后；`noindex` + `robots.txt Disallow`。
- 会话标题、工作空间名在写入 `innerHTML` / `data-tip` 前统一 `esc()` 转义。
- 不要把真实 `token-data.js` 或真实数据截图提交到公开仓库；README 截图统一使用 `tests/make_demo.py` 的合成数据。

## 更新记录

见 [UPGRADE.md](UPGRADE.md)。
