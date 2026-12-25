# -*- coding: utf-8 -*-
"""token-dashboard → macOS 深度视觉版 v2（窗口化 + 居中标题工具栏 + 交通灯 +
分段控件 + Apple 配色 + 字体栈/等宽数字 + 覆盖式滚动条）。不改动原数据与图表 JS，
仅在 </head> 前注入覆盖样式、把日期窗口按钮包成分段控件、在 <body> 内包裹窗口与工具栏。
日期排序兜底：若输入 HTML 仍含降序串则修正为升序（最早→最新）。"""

import sys, os, datetime

SRC = sys.argv[1] if len(sys.argv) > 1 else "token-dashboard.html"
OUT = sys.argv[2] if len(sys.argv) > 2 else "token-dashboard-macos.html"

# 数据更新时间：看板生成时刻即数据截止时刻（取自本机最新会话日志）
UPD = datetime.datetime.now().strftime("%Y-%m-%d %H:%M")

with open(SRC, encoding="utf-8", errors="ignore") as f:
    html = f.read()

# v2 模板已经内置 macOS 视觉层（macos-window / macos-skin）。
# 这种情况下只做透传，避免重复注入第二个窗口栏与样式块。
if 'class="macos-window"' in html or 'id="macos-skin"' in html:
    with open(OUT, "w", encoding="utf-8") as f:
        f.write(html)
    print("written:", os.path.abspath(OUT), "(%d bytes) [already skinned]" % len(html))
    raise SystemExit(0)

# 0) 日期排序兜底（最早→最新；与每日模型用量比例模块保持一致）
html = html.replace("Object.keys(A.daily).sort().reverse()", "Object.keys(A.daily).sort()")

# 1) 把四个日期窗口按钮包成 macOS 分段控件
PILLS = ('<button class="pill" data-w="1">1 天</button>'
         '<button class="pill" data-w="3">3 天</button>'
         '<button class="pill" data-w="7">近 7 天</button>'
         '<button class="pill on" data-w="30">近 30 天</button>')
if PILLS in html:
    html = html.replace(PILLS, '<div class="seg">' + PILLS + '</div>')

# 2) 注入工具栏 + 窗口包裹
BAR = (
    '<div class="macos-bar">'
    '<div class="macos-lights">'
    '<span class="dot red"></span><span class="dot yellow"></span><span class="dot green"></span>'
    '</div>'
    '<div class="macos-title">Token 消耗看板</div>'
    '<div class="macos-trailing"><span class="upd">数据更新 · ' + UPD + '</span></div>'
    '</div>'
)
if "<body>" in html:
    html = html.replace("<body>", "<body>\n<div class=\"macos-window\">\n" + BAR + "\n", 1)
if "</body>" in html:
    html = html.replace("</body>", "\n</div>\n</body>", 1)

# 3) 覆盖样式（raw 字符串，保留 CSS 反斜杠转义）
SKIN = r"""<style id="macos-skin">
:root{
  --bg:#f5f5f7;
  --card:rgba(255,255,255,0.62);
  --border:rgba(0,0,0,0.07);
  --border2:rgba(0,0,0,0.10);
  --border3:rgba(0,0,0,0.05);
  --t1:#1d1d1f; --t2:#6e6e73; --t3:#86868b; --t4:#a1a1a6; --t5:#8e8e93; --t6:#424245;
  --wcnm:#1d1d1f; --tdc:#1d1d1f;
  --row:rgba(0,0,0,0.025); --empty:rgba(0,0,0,0.03); --hover:rgba(0,0,0,0.02);
  --focus:rgba(0,0,0,0.12); --sep:rgba(0,0,0,0.10);
  --selbg:rgba(0,122,255,0.12); --selfg:#007aff; --selbd:rgba(0,122,255,0.4);
  --red:#ff3b30; --blue:#007aff;
  --tipbg:rgba(30,30,32,0.92); --tiptc:#fff;
  --barbg:rgba(246,246,248,0.72); --hair:rgba(0,0,0,0.10);
  --winbg:rgba(255,255,255,0.82); --segbg:rgba(120,120,128,0.12); --segpop:#fff;
}
body.dark{
  --bg:#161618;
  --card:rgba(58,58,62,0.55);
  --border:rgba(255,255,255,0.09); --border2:rgba(255,255,255,0.12); --border3:rgba(255,255,255,0.06);
  --t1:#f5f5f7; --t2:#aeaeb2; --t3:#8e8e93; --t4:#6e6e73; --t5:#8e8e93; --t6:#e5e5ea;
  --wcnm:#f5f5f7; --tdc:#f5f5f7;
  --row:rgba(255,255,255,0.04); --empty:rgba(255,255,255,0.03); --hover:rgba(255,255,255,0.03);
  --focus:rgba(255,255,255,0.18); --sep:rgba(255,255,255,0.12);
  --selbg:rgba(10,132,255,0.22); --selfg:#0a84ff; --selbd:rgba(10,132,255,0.55);
  --red:#ff453a; --blue:#0a84ff;
  --tipbg:rgba(240,240,245,0.95); --tiptc:#161618;
  --barbg:rgba(38,38,42,0.70); --hair:rgba(255,255,255,0.10);
  --winbg:rgba(40,40,44,0.88); --segbg:rgba(120,120,128,0.24); --segpop:rgba(74,74,80,0.95);
}
body{
  background:linear-gradient(135deg,#dbe4f2 0%,#f2f4f8 38%,#fbf6f0 100%)!important;
  padding:0!important; max-width:none!important; margin:0!important;
  font-family:-apple-system,BlinkMacSystemFont,"SF Pro Display","SF Pro Text","Helvetica Neue","Segoe UI Variable","Segoe UI","PingFang SC","Hiragino Sans GB","Microsoft YaHei",sans-serif!important;
  -webkit-font-smoothing:antialiased; -moz-osx-font-smoothing:grayscale;
  text-rendering:optimizeLegibility; font-variant-numeric:tabular-nums; letter-spacing:-0.01em;
}
body.dark{ background:linear-gradient(135deg,#0e0f12 0%,#181a1f 50%,#211c22 100%)!important; }

.macos-window{
  position:relative; max-width:1640px; margin:22px auto;
  background:var(--winbg); border:1px solid var(--hair); border-radius:14px;
  box-shadow:0 30px 80px rgba(0,0,0,0.20),0 4px 14px rgba(0,0,0,0.10);
  padding:0 18px 26px; overflow:visible;
}
.macos-bar{
  position:sticky; top:0; z-index:50;
  display:grid; grid-template-columns:1fr auto 1fr; align-items:center;
  height:46px; margin:0 -18px 16px; padding:0 18px;
  background:var(--barbg);
  -webkit-backdrop-filter:blur(26px) saturate(180%); backdrop-filter:blur(26px) saturate(180%);
  border-bottom:1px solid var(--hair); border-radius:14px 14px 0 0;
}
.macos-lights{display:flex; gap:9px; justify-self:start}
.macos-lights .dot{width:13px;height:13px;border-radius:50%;position:relative;box-shadow:inset 0 0 0 .5px rgba(0,0,0,.18);transition:filter .15s}
.macos-lights .red{background:#ff5f57}
.macos-lights .yellow{background:#febc2e}
.macos-lights .green{background:#28c840}
.macos-lights .dot:hover{filter:brightness(.94)}
.macos-lights .dot:hover::after{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;font-size:9px;font-weight:700;line-height:1;color:rgba(0,0,0,.55)}
.macos-lights .red:hover::after{content:'\00d7'}
.macos-lights .yellow:hover::after{content:'\2212'}
.macos-lights .green:hover::after{content:'\002b'}
.macos-title{justify-self:center;font-size:14px;font-weight:600;letter-spacing:-0.01em;color:var(--t1);white-space:nowrap}
.macos-trailing{justify-self:end;display:flex;align-items:center}
.macos-trailing .upd{font-size:11px;font-weight:500;color:var(--t3);font-variant-numeric:tabular-nums;letter-spacing:0;white-space:nowrap}

h1{font-weight:600;letter-spacing:-0.02em}
header h1{display:none!important}
.sub{color:var(--t3);font-size:11px}
.sec-h h2{font-size:13px;font-weight:600;letter-spacing:0;color:var(--t2)}

.card{
  background:var(--card)!important;
  -webkit-backdrop-filter:blur(22px) saturate(180%); backdrop-filter:blur(22px) saturate(180%);
  border:1px solid var(--border)!important; border-radius:14px!important;
  box-shadow:0 1px 2px rgba(0,0,0,0.04),0 10px 30px rgba(0,0,0,0.05);
  padding:16px 18px!important;
}

#kpis .kpi{background:rgba(255,255,255,0.5);border:1px solid var(--border);border-radius:12px;padding:12px 14px;box-shadow:0 1px 2px rgba(0,0,0,0.03)}
body.dark #kpis .kpi{background:rgba(255,255,255,0.04)}
#kpis .k{font-size:11px;color:var(--t3)!important;font-weight:500;letter-spacing:0}
#kpis .v{font-size:22px;font-weight:600;letter-spacing:-0.02em;color:var(--t1)!important;font-variant-numeric:tabular-nums;margin-top:4px}

.seg{display:inline-flex;background:var(--segbg);border-radius:9px;padding:2px;gap:2px;vertical-align:middle}
.seg .pill{border:none!important;background:transparent!important;color:var(--t2);border-radius:7px;padding:4px 13px;margin:0;font-size:12px;font-weight:500;letter-spacing:0;font-family:inherit}
.seg .pill:hover{background:rgba(120,120,128,0.12)!important;color:var(--t1)}
.seg .pill.on{background:var(--segpop)!important;color:var(--t1)!important;font-weight:600;box-shadow:0 1px 3px rgba(0,0,0,0.16),0 0 0 .5px rgba(0,0,0,0.05)}

.datepick{border:1px solid var(--border2);background:rgba(0,0,0,0.03);color:var(--t2);font-size:12px;padding:4px 8px;border-radius:7px;outline:none;font-family:inherit}
.datepick:focus{border-color:var(--selfg);background:rgba(0,122,255,0.06)}
.tbtn{border:1px solid var(--border2);background:var(--card);color:var(--t2);font-size:11px;padding:3px 11px;border-radius:999px;cursor:pointer;font-family:inherit}
.tbtn:hover{border-color:var(--focus);color:var(--t1)}
.chip{border:1px solid var(--border2);background:var(--card);color:var(--t2);font-size:11px;padding:3px 10px;border-radius:7px;cursor:pointer;font-family:inherit}
.chip.on{background:var(--selbg);color:var(--selfg);border-color:var(--selbd);font-weight:600}

#tip{background:var(--tipbg)!important;color:var(--tiptc)!important;border-radius:8px;padding:8px 10px;font-size:11px;line-height:1.5;box-shadow:0 6px 20px rgba(0,0,0,0.25);white-space:pre;font-family:inherit}

*::-webkit-scrollbar{width:11px;height:11px}
*::-webkit-scrollbar-track{background:transparent}
*::-webkit-scrollbar-thumb{background:rgba(120,120,128,0.4);border-radius:6px;border:3px solid transparent;background-clip:content-box}
*::-webkit-scrollbar-thumb:hover{background:rgba(120,120,128,0.6);background-clip:content-box}

/* ===== 移动端适配（≤700px 普通手机；≤480px 小屏如 iPhone SE / 安卓窄屏）===== */
/* 1) 窗口贴边、减少外边距，给内容更多横向空间 */
@media (max-width:700px){
  .macos-window{margin:10px;border-radius:12px;padding:0 12px 18px}
  .macos-bar{height:42px}
  /* 手机端隐藏副标题文案（"数据截至 … · 请求级真实 usage · 单文件离线可看"）：
     工具栏已显示标题与数据更新时间，这行在窄屏冗余。
     仅隐藏 #genAt 文本，保留其旁的「深色」主题按钮可点 */
  #genAt{display:none!important}
  /* KPI（合计/日均/会话/轮次/输入输出比/缓存命中率/预估金额）：
     7 列在窄屏挤爆 → 2 列网格，卡片内标签在上、数值居中放大，视觉对齐且密度高 */
  .kpis{grid-template-columns:repeat(2,1fr)!important;gap:8px!important}
  .kpi{padding:12px 13px!important;display:flex!important;flex-direction:column;
       justify-content:center;min-width:0!important;overflow:hidden!important}
  .kpis .kpi .k{font-size:10.5px!important;color:var(--t3)!important;letter-spacing:.01em;
       white-space:normal!important;line-height:1.3}
  .kpis .kpi .v{font-size:21px!important;font-weight:700!important;margin-top:5px!important;
       line-height:1.15;min-width:0;overflow-wrap:break-word;word-break:break-all;
       font-variant-numeric:tabular-nums}
  .kpis .kpi .v small{font-size:12px!important}
  /* 双栏图表（.wrap）→ 单列竖排 */
  .wrap{grid-template-columns:minmax(0,1fr)!important;gap:10px!important}
  /* 工具栏：标题与更新时间可能挤，缩小字号 */
  .macos-title{font-size:13px}
  .macos-trailing .upd{font-size:10px}
  /* 卡片更紧凑 */
  .card{padding:12px 12px!important}
  /* 表格容器横滑（JS 生成的 .rt 表可能超宽，外层滚动） */
  .card:has(>table), .rt{display:block;overflow-x:auto;-webkit-overflow-scrolling:touch;max-width:100%}
  .rt{min-width:420px}
}
/* 2) 极窄屏再收紧：KPI 单列、图表标题更小、分段控件按钮更紧凑 */
@media (max-width:480px){
  .macos-window{margin:6px;border-radius:10px;padding:0 8px 14px}
  .macos-bar{height:40px;margin:0 -8px 12px;padding:0 10px}
  /* 极窄屏仍用 2 列（1 列会让 7 张卡片排得过长、滚动疲劳），
     第 7 张（奇数末张）跨满两列收束整行，视觉更整 */
  .kpis{grid-template-columns:repeat(2,1fr)!important;gap:7px!important}
  .kpis .kpi:last-child{grid-column:1 / -1!important}
  .kpi{padding:10px 11px!important}
  .kpis .kpi .k{font-size:10px!important}
  .kpis .kpi .v{font-size:19px!important}
  .macos-title{font-size:12px}
  .macos-trailing .upd{font-size:9px}
  /* 分段控件在极窄屏缩小内边距，避免溢出 */
  .seg .pill{padding:4px 9px!important;font-size:11px!important}
  /* 卡片圆角/内边距进一步收紧 */
  .card{padding:10px!important;border-radius:12px!important}
}
/* 3) 通用兜底：任何内容超过视口都横向滚动，禁止整页横滑 */
@media (max-width:700px){
  html,body{overflow-x:hidden;-webkit-text-size-adjust:100%}
  /* 图片/Canvas 等自适应不溢出 */
  img,svg,canvas,video{max-width:100%!important;height:auto!important}
  /* 表格单元格允许换行，避免固定宽度撑爆 */
  .rt td,.rt th{white-space:normal;word-break:break-word}
}
</style>
"""

if "</head>" in html:
    html = html.replace("</head>", SKIN + "\n</head>", 1)
else:
    html = SKIN + html

with open(OUT, "w", encoding="utf-8") as f:
    f.write(html)

print("written:", os.path.abspath(OUT), "(%d bytes)" % len(html))
