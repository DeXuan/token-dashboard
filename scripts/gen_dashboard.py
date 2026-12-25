# -*- coding: utf-8 -*-
"""WorkBuddy Token 消耗看板构建脚本

扫描 ~/.workbuddy/projects/<工作空间>/*.jsonl，抽取请求级 usage 数据，
生成看板 token-dashboard.html + token-data.js（默认外置数据；--standalone 可内联成单文件离线版）。

跨平台：Windows / macOS / Linux 通用，仅依赖 Python 标准库（3.8+）。

用法：
    python gen_dashboard.py                    # 输出到当前目录 token-dashboard.html
    python gen_dashboard.py --out 看板.html     # 自定义输出路径
    python gen_dashboard.py --projects <目录>   # 自定义会话日志目录
"""
import argparse, json, glob, os, re, sys, datetime, zlib

# Windows 控制台 GBK 环境下防止中文 print 报错
try:
    sys.stdout.reconfigure(encoding="utf-8")
except Exception:
    pass

_ap = argparse.ArgumentParser(description="WorkBuddy Token 消耗看板生成器")
_ap.add_argument("--projects", default=os.path.join(os.path.expanduser("~"), ".workbuddy", "projects"),
                 help="WorkBuddy 会话日志目录（默认 ~/.workbuddy/projects）")
_ap.add_argument("--out", default="token-dashboard.html", help="输出 HTML 路径（默认当前目录 token-dashboard.html）")
_ap.add_argument("--template", default="", help="HTML 模板路径（默认脚本同目录 template.html）")
_ap.add_argument("--no-compress", action="store_true", help="不压缩 token-data.js（调试用）")
_ap.add_argument("--standalone", action="store_true", help="把数据内联进 HTML（本地离线打开用）")
_args = _ap.parse_args()

PROJECTS = _args.projects
OUT = _args.out
def parse_ts(v):
    if isinstance(v, (int, float)):
        if v > 1e12: return v / 1000.0
        if v > 1e9: return float(v)
    if isinstance(v, str):
        s = v.strip()
        for fmt_ in ('%Y-%m-%dT%H:%M:%S.%fZ', '%Y-%m-%dT%H:%M:%SZ',
                     '%Y-%m-%d %H:%M:%S', '%Y-%m-%dT%H:%M:%S.%f'):
            try:
                import calendar
                return calendar.timegm(datetime.datetime.strptime(s, fmt_).timetuple())
            except Exception:
                pass
        try: return float(s) / 1000.0
        except Exception: return None
    return None

def grab(o):
    pd = o.get('providerData')
    if not isinstance(pd, dict): return None
    ru = pd.get('rawUsage') or {}; u = pd.get('usage') or {}
    tt = ru.get('total_tokens') or u.get('totalTokens')
    if not tt: return None
    model = pd.get('model') or pd.get('requestModelId') or pd.get('requestModelName') or 'unknown'
    ptd = ru.get('prompt_tokens_details') or {}
    ch = ru.get('prompt_cache_hit_tokens')
    if ch is None: ch = ptd.get('cached_tokens') or 0  # 兜底：DeepSeek 风格顶层字段 → OpenAI 风格嵌套字段（claude/qwen/glm）
    cw = ptd.get('cached_creation_tokens') or ptd.get('cache_write_tokens') or 0  # 缓存写入（Claude 按 1.25× 输入价计）
    return dict(tt=int(tt), it=int(ru.get('prompt_tokens') or u.get('inputTokens') or 0),
                ot=int(ru.get('completion_tokens') or u.get('outputTokens') or 0),
                ch=int(ch or 0), cw=int(cw or 0), model=model)

_SR_RE = re.compile(r'<system-reminder\b[^>]*>.*?</system-reminder>', re.S | re.I)
_UQ_RE = re.compile(r'<user_query>(.*?)</user_query>', re.S | re.I)
_TAG_RE = re.compile(r'<[^>]+>')


def _clean_user_text(raw: str) -> str:
    """剥掉 WorkBuddy 的上下文包装，留下真正的用户输入。"""
    t = _SR_RE.sub(' ', raw)
    queries = _UQ_RE.findall(t)
    if queries:
        t = max(queries, key=len)
    t = _TAG_RE.sub(' ', t)
    return ' '.join(t.split())


def session_title(o, fallback):
    """提取首条真实用户输入作为会话标题。

    旧实现遇到 '<' 开头直接放弃，WorkBuddy 又会把上下文包在
    <system-reminder> 里，导致 95% 的会话都叫「(无标题会话)」。这里先剥
    内部包装、优先取 <user_query>，再取第一段有效文本。
    """
    if o.get('role') != 'user':
        return None
    c = o.get('content')
    parts = []
    if isinstance(c, str):
        parts = [c]
    elif isinstance(c, list):
        for seg in c:
            if isinstance(seg, dict) and seg.get('type') in ('input_text', 'text'):
                parts.append(seg.get('text') or '')
    for raw in parts:
        t = _clean_user_text(raw)
        if t and len(t) >= 2 and not t.startswith('<'):
            return t[:42]
    return None


MODEL_MERGE={'glm-5.2-x':'glm-5.2'}

def short_ws(name):
    """工作空间目录名是路径 slug（如 c-Users-foo-WorkBuddy-2026-08-01-10-00-00），
    取 WorkBuddy 之后的部分作为短名；非 WorkBuddy 目录（如桌面工作区）原样返回"""
    i = name.rfind('-WorkBuddy-')
    if i >= 0 and name[i + 11:]:
        return name[i + 11:]
    return name

now = datetime.datetime.now()
gen_ms = int(now.timestamp() * 1000)

ws_names = {}      # folder -> short
ws_idx = {}        # folder -> index
models = [] ; model_idx = {}
sessions = {}      # sid -> dict
files = glob.glob(os.path.join(PROJECTS, '**', '*.jsonl'), recursive=True)
for fp in files:
    rel = os.path.relpath(fp, PROJECTS)
    parts = rel.split(os.sep)
    folder = parts[0]
    # 二级文件 = 会话文件；三级及更深（subagents/agent-*.jsonl）归属父会话
    sid = os.path.splitext(parts[1])[0] if len(parts) == 2 else parts[1]
    if folder not in ws_idx:
        ws_names[folder] = short_ws(folder)
        ws_idx[folder] = len(ws_idx)
    recs = []
    title = None
    with open(fp, encoding='utf-8', errors='ignore') as fh:
        for line in fh:
            try: o = json.loads(line)
            except Exception: continue
            if not isinstance(o, dict): continue
            sid_r = o.get('sessionId')
            if sid_r and len(parts) == 2: sid = sid_r  # 子代理文件保持归属父会话
            if title is None:
                t = session_title(o, sid)
                if t: title = t
            r = grab(o)
            if not r: continue
            r['model'] = MODEL_MERGE.get(r['model'], r['model'])
            ts = parse_ts(o.get('timestamp'))
            if not ts: continue
            if r['model'] not in model_idx:
                model_idx[r['model']] = len(models); models.append(r['model'])
            recs.append((int(ts // 60), model_idx[r['model']], r['tt'], r['it'], r['ot'], r['ch'], r['cw']))
    if not recs: continue
    recs.sort(key=lambda x: x[0])
    d = sessions.setdefault(sid, {'w': ws_idx[folder], 'id': sid, 't': title, 'r': []})
    d['r'].extend(recs)

sess_list = []
for sid, d in sessions.items():
    if not d['r']: continue
    title = d['t']
    if not title:
        first = d['r'][0]
        model_name = models[first[1]] if 0 <= first[1] < len(models) else 'unknown'
        when = datetime.datetime.fromtimestamp(first[0] * 60).strftime('%m-%d %H:%M')
        title = '未命名 · %s · %s' % (when, model_name)
    sess_list.append({'w': d['w'], 'id': sid[:8], 't': title, 'st': d['r'][0][0], 'r': d['r']})
sess_list.sort(key=lambda s: s['st'])

DATA = {'genMs': gen_ms, 'gen': now.strftime('%Y-%m-%d %H:%M'), 'ws': list(ws_names.values()), 'models': models, 'sess': sess_list}
js = json.dumps(DATA, ensure_ascii=False, separators=(',', ':')).replace('</', '<\\/')

TEMPLATE_PATH = os.path.join(os.path.dirname(os.path.abspath(__file__)), "template.html")

def load_template(path):
    path = path or TEMPLATE_PATH
    with open(path, encoding="utf-8") as fh:
        return fh.read()

# ---- write page + data --------------------------------------------------
out_dir = os.path.dirname(os.path.abspath(OUT)) or os.getcwd()
os.makedirs(out_dir, exist_ok=True)

data_out = os.path.join(out_dir, "token-data.js")
data_mode = "v1"
try:
    if _args.no_compress:
        raise RuntimeError("--no-compress")
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    import token_dash_codec as codec
    encoded = codec.encode(DATA)          # includes full decode/row-by-row self-check
    data_js = codec.to_js(encoded)
    data_mode = "v2"
except Exception as exc:                   # pragma: no cover - defensive fallback
    print("WARN: compression skipped (%s); writing plain payload" % exc, file=sys.stderr)
    data_js = "window.D=" + js + ";"

with open(data_out, "w", encoding="utf-8") as fh:
    fh.write(data_js)

html = load_template(_args.template)
if _args.standalone:
    html = html.replace('<script src="data/token-data.js?v=__GEN_MS__"></script>', '<script>' + chr(10) + data_js + chr(10) + '</script>')
html = html.replace("__GEN_MS__", str(gen_ms))
with open(OUT, "w", encoding="utf-8") as fh:
    fh.write(html)

size_html = os.path.getsize(OUT)
size_data = os.path.getsize(data_out)
gz_data = len(zlib.compress(data_js.encode("utf-8"), 9))
print("written:", OUT, "(%d bytes)" % size_html, "[standalone]" if _args.standalone else "")
print("data-js:", data_out, "(%d bytes, %s)" % (size_data, data_mode))
print("data-js gzip: %d bytes" % gz_data)
print("sessions:", len(sess_list), "| models:", len(models), "| workspaces:", len(ws_names), "| rows:", sum(len(x["r"]) for x in sess_list))
