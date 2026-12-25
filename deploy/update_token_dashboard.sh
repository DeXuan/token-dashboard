#!/usr/bin/env bash
# Token 用量看板 v2 · 生成 → 单文件内联 → 原子部署 → 校验
#
# 为什么内联：页面本身由 nginx Basic Auth 保护；内联压缩数据后只有 1 个
# 文件需要部署，天然原子，也不会再出现 token-data.js.gz 的鉴权旁路与
# gzip_static 陈旧缓存问题。页面 gzip 后约 0.9 MB。
set -euo pipefail

SKILL_DIR="${HOME}/.workbuddy/skills/token-dashboard/scripts"
WORK="${HOME}/WorkBuddy/2026-10-10-11-54-28"
OUT="${WORK}/token-dashboard.html"
LOG="${WORK}/token-dashboard-deploy.log"
HOST="tencent-cloud"
RDIR="/var/www/aihot-v2"
REMOTE_PAGE="${RDIR}/token-dashboard.html"

TS=$(date '+%Y-%m-%d %H:%M:%S')
log() { echo "[$TS] $*" | tee -a "$LOG"; }

# 自动探测可用的 Python（不硬编码版本，避免运行时被轮替后整链失效）
PYS_DIR="$HOME/.workbuddy/binaries/python/versions"
PY=""
if [ -d "$PYS_DIR" ]; then
  for cand in "$PYS_DIR"/*/python.exe; do
    if [ -x "$cand" ]; then PY="$cand"; break; fi
  done
fi
if [ -z "$PY" ]; then
  PY=$(command -v python3 || command -v python || true)
fi
if [ -z "$PY" ] || ! "$PY" --version >/dev/null 2>&1; then
  log "FATAL: 找不到可用 Python"
  echo "DEPLOY_FAIL no_python"
  exit 1
fi

log "===== start (py=$PY) ====="

# 1) 扫描本机会话日志 → 单文件看板（数据无损压缩后内联）
if ! "$PY" "$SKILL_DIR/gen_dashboard.py" --out "$OUT" --standalone >>"$LOG" 2>&1; then
  log "DEPLOY_FAIL generate"
  exit 1
fi
if [ ! -s "$OUT" ]; then
  log "DEPLOY_FAIL empty_page"
  exit 1
fi
if ! grep -q 'window\.D=' "$OUT"; then
  log "DEPLOY_FAIL no_inline_data"
  exit 1
fi
if ! grep -q 'id="macos-skin"\|class="macos-window"' "$OUT"; then
  log "DEPLOY_FAIL missing_skin"
  exit 1
fi

# 2) 原子部署：先传临时文件，再在同一目录内 mv（读者只会看到旧版或新版）
TMP="${RDIR}/.token-dashboard.html.tmp.$$"
if ! scp -q -o BatchMode=yes -o ConnectTimeout=20 "$OUT" "${HOST}:${TMP}"; then
  log "DEPLOY_FAIL scp"
  exit 1
fi
if ! ssh -o BatchMode=yes -o ConnectTimeout=20 "$HOST" "mv -f '${TMP}' '${REMOTE_PAGE}'"; then
  log "DEPLOY_FAIL swap"
  exit 1
fi

# 3) 校验远端大小与本地一致
LSIZE=$(wc -c < "$OUT")
RSIZE=$(ssh -o BatchMode=yes -o ConnectTimeout=20 "$HOST" "stat -c %s '${REMOTE_PAGE}'" 2>/dev/null || echo 0)
if [ "$LSIZE" != "$RSIZE" ]; then
  log "DEPLOY_FAIL size_mismatch local=${LSIZE} remote=${RSIZE}"
  exit 1
fi

# 4) 关闭历史旁路：旧版外置数据文件的 .gz 曾可直接匿名下载（nginx 只给
#    /web/data/token-data.js 加了 auth，.gz 没有）。新版已内联，删除旧文件。
ssh -o BatchMode=yes -o ConnectTimeout=20 "$HOST" "rm -f '${RDIR}/data/token-data.js' '${RDIR}/data/token-data.js.gz'" >/dev/null 2>&1 || log "WARN: legacy data cleanup failed"

log "DEPLOY_OK page=${LSIZE} bytes -> ${REMOTE_PAGE}"
echo "DEPLOY_OK size=${LSIZE}"
