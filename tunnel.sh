#!/usr/bin/env bash
# Resilient SSH local port-forward from local machine -> Colab GPU model server (:8090)
# Multi-agent hardened (Compression=no, IPQoS=throughput, TCPKeepAlive=yes, ulimit -n bump).
# Usage:
#   ./tunnel.sh [SESSION=colab-g4] [LOCAL_PORT=18100] [--bg] [--bench] [--bench-concur N]
#   ./tunnel.sh [--session colab-g4] [--port 18100] [--bg] [--bench] [--bench-concur N]
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

CONFIG_FILE="${COLAB_SERVE_CONFIG:-${XDG_CONFIG_HOME:-$HOME/.config}/colab-serve/settings.json}"

SESSION="colab-g4"
SESSION_EXPLICIT="0"
LOCAL_PORT="18100"
PORT_EXPLICIT="0"
MODE="fg"
MODE_EXPLICIT="0"
BENCH_ON="0"
BENCH_CONCUR="0"
POS_IDX=0

while [ $# -gt 0 ]; do
  case "$1" in
    --bg) MODE="--bg"; MODE_EXPLICIT="1"; shift ;;
    fg|--fg) MODE="fg"; MODE_EXPLICIT="1"; shift ;;
    --bench) BENCH_ON="1"; shift ;;
    --bench-concur)
      [ $# -ge 2 ] || { echo "Missing value for $1" >&2; exit 1; }
      if [[ "$2" =~ ^[0-9]+$ ]] && [ "$2" -ge 1 ] && [ "$2" -le 32 ]; then
        BENCH_ON="1"; BENCH_CONCUR="$2"
      else
        echo "Invalid --bench-concur '$2' (expected integer 1..32)" >&2
        exit 1
      fi
      shift 2
      ;;
    --session|-s)
      [ $# -ge 2 ] || { echo "Missing value for $1" >&2; exit 1; }
      SESSION="$2"; SESSION_EXPLICIT="1"; shift 2
      ;;
    --port|-p)
      [ $# -ge 2 ] || { echo "Missing value for $1" >&2; exit 1; }
      LOCAL_PORT="$2"; PORT_EXPLICIT="1"; shift 2
      ;;
    -h|--help)
      sed -n '2,/^set -euo pipefail$/{ /^set -euo pipefail$/d; p; }' "$0"
      exit 0
      ;;
    *)
      if [ "$POS_IDX" -eq 0 ]; then
        SESSION="$1"; SESSION_EXPLICIT="1"
      elif [ "$POS_IDX" -eq 1 ]; then
        LOCAL_PORT="$1"; PORT_EXPLICIT="1"
      else
        echo "Unknown arg: $1" >&2
        exit 1
      fi
      POS_IDX=$((POS_IDX + 1))
      shift
      ;;
  esac
done

# Inherit saved global session/port/tunnel_mode when invoked standalone without explicit args
if [ -f "$CONFIG_FILE" ] && command -v python3 >/dev/null 2>&1; then
  if [ "$SESSION_EXPLICIT" = "0" ] || [ "$PORT_EXPLICIT" = "0" ] || [ "$MODE_EXPLICIT" = "0" ]; then
    _cfg_kv="$(python3 - "$CONFIG_FILE" <<'PY' 2>/dev/null || true
import json, re, sys
try:
    with open(sys.argv[1], "r", encoding="utf-8") as fh:
        g = (json.load(fh) or {}).get("global") or {}
    if isinstance(g, dict):
        s = g.get("session")
        if isinstance(s, str) and re.fullmatch(r"[A-Za-z0-9._-]{1,64}", s):
            print(f"session={s}")
        p = g.get("port")
        if isinstance(p, int) and not isinstance(p, bool) and 1 <= p <= 65535:
            print(f"port={p}")
        tm = g.get("tunnel_mode")
        if tm in ("fg", "bg", "--bg"):
            print("mode=--bg" if tm in ("bg", "--bg") else "mode=fg")
except Exception:
    pass
PY
)"
    while IFS='=' read -r _k _v; do
      case "$_k" in
        session) [ "$SESSION_EXPLICIT" = "0" ] && SESSION="$_v" ;;
        port)    [ "$PORT_EXPLICIT" = "0" ] && LOCAL_PORT="$_v" ;;
        mode)    [ "$MODE_EXPLICIT" = "0" ] && MODE="$_v" ;;
      esac
    done <<< "$_cfg_kv"
  fi
fi

# Raise macOS default 256 soft file-descriptor limit so 8-32+ concurrent pi SSE streams never hit EMFILE
ulimit -n 4096 2>/dev/null || ulimit -n 2048 2>/dev/null || true

REMOTE_PORT="${REMOTE_PORT:-8090}"
KEY="${COLAB_SSH_KEY:-$HOME/.ssh/id_ed25519_colab}"
if [ -n "${COLAB_BIN:-}" ]; then
  :
elif [ -x "$HOME/.local/bin/colab" ]; then
  COLAB_BIN="$HOME/.local/bin/colab"
elif command -v colab >/dev/null 2>&1; then
  COLAB_BIN="$(command -v colab)"
else
  COLAB_BIN="$HOME/.local/bin/colab"
fi
PIDFILE="/tmp/colab-tunnel-${SESSION}-${LOCAL_PORT}.pid"
SSHPIDFILE="/tmp/colab-tunnel-${SESSION}-${LOCAL_PORT}.ssh.pid"
BINDPORTFILE="/tmp/colab-tunnel-${SESSION}-${LOCAL_PORT}.bindport"
LOGFILE="/tmp/colab-tunnel-${SESSION}-${LOCAL_PORT}.log"
METAFILE="/tmp/colab-tunnel-${SESSION}-${LOCAL_PORT}.env"
CTRL_SOCK="/tmp/colab-ssh-${SESSION}.sock"
TUNNEL_BIND_PORT="$LOCAL_PORT"
TAP_WEB_PORT=""
TAP_ANNOUNCED="0"

if [ -f "$METAFILE" ]; then
  # Preserve explicit env overrides from caller if already set
  _FAMILY_OVERRIDE="${MODEL_FAMILY:-}"
  _TITLE_OVERRIDE="${MODEL_TITLE:-}"
  _TIER_OVERRIDE="${MODEL_TIER:-}"
  _TIER_DESC_OVERRIDE="${MODEL_TIER_DESC:-}"
  _CTX_OVERRIDE="${MODEL_CTX:-}"
  _NAME_OVERRIDE="${MODEL_NAME:-}"
  _GPU_LABEL_OVERRIDE="${GPU_LABEL:-}"
  _GPU_RATE_OVERRIDE="${GPU_RATE:-}"
  # shellcheck disable=SC1090
  source "$METAFILE"
  [ -n "$_FAMILY_OVERRIDE" ] && MODEL_FAMILY="$_FAMILY_OVERRIDE"
  [ -n "$_TITLE_OVERRIDE" ] && MODEL_TITLE="$_TITLE_OVERRIDE"
  [ -n "$_TIER_OVERRIDE" ] && MODEL_TIER="$_TIER_OVERRIDE"
  [ -n "$_TIER_DESC_OVERRIDE" ] && MODEL_TIER_DESC="$_TIER_DESC_OVERRIDE"
  [ -n "$_CTX_OVERRIDE" ] && MODEL_CTX="$_CTX_OVERRIDE"
  [ -n "$_NAME_OVERRIDE" ] && MODEL_NAME="$_NAME_OVERRIDE"
  [ -n "$_GPU_LABEL_OVERRIDE" ] && GPU_LABEL="$_GPU_LABEL_OVERRIDE"
  [ -n "$_GPU_RATE_OVERRIDE" ] && GPU_RATE="$_GPU_RATE_OVERRIDE"
fi

if ! command -v "$COLAB_BIN" >/dev/null 2>&1 && [ ! -x "$COLAB_BIN" ]; then
  echo "[tunnel] Error: colab CLI not found at '$COLAB_BIN'." >&2
  exit 1
fi

IS_TTY=0
if [ -t 1 ] && [ -z "${NO_COLOR:-}" ]; then
  IS_TTY=1
fi

if [ "$IS_TTY" -eq 1 ]; then
  C_RESET=$'\033[0m'
  C_BOLD=$'\033[1m'
  C_DIM=$'\033[2m'
  C_CYAN=$'\033[36m'
  C_GREEN=$'\033[32m'
  C_YELLOW=$'\033[33m'
else
  C_RESET=""
  C_BOLD=""
  C_DIM=""
  C_CYAN=""
  C_GREEN=""
  C_YELLOW=""
fi

clear_line() {
  [ "$IS_TTY" -eq 1 ] && printf '\r\033[K' || true
}

fmt_duration() {
  local s="${1:-0}"
  printf '%02d:%02d' $((s / 60)) $((s % 60))
}

if [ ! -f "$KEY" ]; then
  printf '%s[tunnel]%s SSH key %s not found. Generating ed25519 key...\n' "$C_CYAN" "$C_RESET" "$KEY"
  mkdir -p "$(dirname "$KEY")"
  ssh-keygen -t ed25519 -N "" -C "colab-cli" -f "$KEY"
fi

MODELS_JSON=""
probe_models() {
  local resp http_code
  resp="$(curl -sS -m 2 -w $'\n%{http_code}' "http://127.0.0.1:${LOCAL_PORT}/v1/models" 2>/dev/null || true)"
  http_code="${resp##*$'\n'}"
  if [ "$http_code" = "200" ]; then
    MODELS_JSON="${resp%$'\n'*}"
    return 0
  fi
  return 1
}

detect_dashboard_tap_proxy() {
  local detected="" up_port="" web_port=""
  if command -v python3 >/dev/null 2>&1; then
    detected="$(python3 - "$LOCAL_PORT" <<'PY' 2>/dev/null || true
import json, os, sys, urllib.request
from pathlib import Path

api_port = int(sys.argv[1])

def emit(mode, tap, up, web):
    if mode == "primary" and tap == api_port and isinstance(up, int) and 1 <= up <= 65535 and up != api_port:
        print(f"{up} {web or ''}".strip())
        sys.exit(0)

# 1. State file written by dashboard/server.py
sf = Path(f"/tmp/colab-dashboard-tap-{api_port}.json")
if sf.exists():
    try:
        d = json.loads(sf.read_text(encoding="utf-8"))
        pid = int(d.get("pid") or 0)
        if pid > 0:
            os.kill(pid, 0)
            emit(d.get("mode"), d.get("tap_port"), d.get("upstream_port"), d.get("web_port"))
    except Exception:
        pass

# 2. Direct probe on tap port (works with any --web-port)
try:
    with urllib.request.urlopen(f"http://127.0.0.1:{api_port}/_colab_serve_tap", timeout=0.45) as r:
        if r.status == 200:
            d = json.loads(r.read().decode("utf-8", errors="replace"))
            if isinstance(d, dict) and d.get("colab_serve_tap"):
                emit(d.get("mode"), d.get("tap_port"), d.get("upstream_port"), d.get("web_port"))
except Exception:
    pass

# 3. Fallback probe on default dashboard web port (api_port + 1)
if api_port < 65535:
    try:
        with urllib.request.urlopen(f"http://127.0.0.1:{api_port + 1}/api/health", timeout=0.45) as r:
            if r.status == 200:
                d = json.loads(r.read().decode("utf-8", errors="replace"))
                p = d.get("proxy") if isinstance(d, dict) else None
                if isinstance(p, dict):
                    emit(p.get("mode"), p.get("tap_port"), p.get("upstream_port"), d.get("web_port"))
    except Exception:
        pass
PY
)"
  fi

  if [ -n "$detected" ]; then
    read -r up_port web_port <<<"$detected"
    if [[ "$up_port" =~ ^[0-9]+$ ]] && [ "$up_port" != "$LOCAL_PORT" ]; then
      TUNNEL_BIND_PORT="$up_port"
      TAP_WEB_PORT="$web_port"
      echo "$TUNNEL_BIND_PORT" > "$BINDPORTFILE"
      if [ "$TAP_ANNOUNCED" != "$TUNNEL_BIND_PORT" ]; then
        TAP_ANNOUNCED="$TUNNEL_BIND_PORT"
        if [ -n "$TAP_WEB_PORT" ]; then
          printf '%s[tunnel]%s Detected colab-serve Web Dashboard tap proxy on :%s -> binding SSH on :%s (clients use :%s, dashboard http://127.0.0.1:%s)\n' \
            "$C_CYAN" "$C_RESET" "$LOCAL_PORT" "$TUNNEL_BIND_PORT" "$LOCAL_PORT" "$TAP_WEB_PORT"
        else
          printf '%s[tunnel]%s Detected colab-serve Web Dashboard tap proxy on :%s -> binding SSH on :%s (clients still use :%s)\n' \
            "$C_CYAN" "$C_RESET" "$LOCAL_PORT" "$TUNNEL_BIND_PORT" "$LOCAL_PORT"
        fi
      fi
      return 0
    fi
  fi

  TUNNEL_BIND_PORT="$LOCAL_PORT"
  TAP_WEB_PORT=""
  rm -f "$BINDPORTFILE" 2>/dev/null || true
  return 1
}

is_local_port_in_use() {
  local port="$1"
  if command -v python3 >/dev/null 2>&1; then
    python3 - "$port" <<'PY' 2>/dev/null
import socket, sys
s = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
try:
    s.bind(("127.0.0.1", int(sys.argv[1])))
    sys.exit(1)
except OSError:
    sys.exit(0)
finally:
    s.close()
PY
    return $?
  fi
  return 1
}

wait_for_tunnel() {
  local pid="$1"
  local max_wait="$2"
  local label="$3"
  local t0=$SECONDS
  local last_probe=-1
  local frames=('⠋' '⠙' '⠹' '⠸' '⠼' '⠴' '⠦' '⠧' '⠇' '⠏')
  local idx=0

  if [ "$IS_TTY" -eq 0 ] && [ -n "$label" ]; then
    printf '%s\n' "$label"
  fi

  while true; do
    local elapsed=$((SECONDS - t0))
    if ! kill -0 "$pid" 2>/dev/null; then
      clear_line
      return 2
    fi
    if [ "$elapsed" -ge "$max_wait" ]; then
      break
    fi
    if [ "$last_probe" -lt 0 ] || [ $((elapsed - last_probe)) -ge 1 ]; then
      last_probe=$elapsed
      if probe_models; then
        clear_line
        return 0
      fi
    fi
    if [ "$IS_TTY" -eq 1 ] && [ -n "$label" ]; then
      printf '\r\033[K  %s%s%s %s %s%s%s' \
        "$C_CYAN" "${frames[$idx]}" "$C_RESET" \
        "$label" \
        "$C_DIM" "$(fmt_duration "$elapsed")" "$C_RESET"
      idx=$(( (idx + 1) % ${#frames[@]} ))
      sleep 0.2
    else
      sleep 1
    fi
  done

  clear_line
  return 1
}

detect_live_model_id() {
  if [ -n "$MODELS_JSON" ] && command -v python3 >/dev/null 2>&1; then
    python3 -c '
import json, sys
try:
    data = json.loads(sys.stdin.read())
    items = data.get("data") or []
    if items and isinstance(items[0], dict) and items[0].get("id"):
        print(items[0]["id"])
except Exception:
    pass
' <<<"$MODELS_JSON" 2>/dev/null || true
  fi
}

detect_live_model_ctx() {
  if [ -n "$MODELS_JSON" ] && command -v python3 >/dev/null 2>&1; then
    python3 -c '
import json, sys
try:
    data = json.loads(sys.stdin.read())
    items = data.get("data") or []
    if items and isinstance(items[0], dict):
        ml = items[0].get("max_model_len") or (items[0].get("meta") or {}).get("n_ctx_train")
        if ml:
            print(ml)
except Exception:
    pass
' <<<"$MODELS_JSON" 2>/dev/null || true
  fi
}

detect_model_name() {
  local live_id
  live_id="$(detect_live_model_id)"
  if [ -n "$live_id" ]; then
    printf '%s' "$live_id"
    return 0
  fi
  if [ -n "${MODEL_NAME:-}" ]; then
    printf '%s' "$MODEL_NAME"
    return 0
  fi
  if [ -n "${MODEL_TIER:-}" ]; then
    case "${MODEL_TITLE:-}" in
      *Self-Calibrated*) printf 'glm-5.3-flash-sc-%sbpw' "$MODEL_TIER" ;;
      *Uncensored*)      printf 'glm-5.3-flash-uncensored-%sbpw' "$MODEL_TIER" ;;
      *)                 printf 'glm-5.3-flash-%sbpw' "$MODEL_TIER" ;;
    esac
    return 0
  fi
  printf 'colab-g4-model'
}

format_ctx() {
  local raw="${1:-}"
  case "$raw" in
    65536)   printf '64K (65536)' ;;
    131072)  printf '131K (131072)' ;;
    262144)  printf '262K (262144)' ;;
    524288)  printf '524K (524288)' ;;
    1048576) printf '1M (1048576)' ;;
    "")      printf 'server active' ;;
    *)       printf '%s' "$raw" ;;
  esac
}

print_ready_summary() {
  local tunnel_mode_desc="$1"
  local model_name live_id live_ctx model_title tier_display ctx_val ctx_display stop_cmd

  live_id="$(detect_live_model_id)"
  live_ctx="$(detect_live_model_ctx)"
  model_name="$(detect_model_name)"

  # If cached .env metadata came from a previous model, ignore stale title/tier/family so banner matches live /v1/models
  if [ -n "$live_id" ] && [ -n "${MODEL_NAME:-}" ] && [ "$live_id" != "$MODEL_NAME" ]; then
    MODEL_FAMILY=""
    MODEL_TITLE=""
    MODEL_TIER=""
    MODEL_TIER_DESC=""
    MODEL_CTX=""
    MODEL_NAME="$live_id"
  fi

  model_title="${MODEL_TITLE:-}"
  if [ -z "$model_title" ]; then
    case "$model_name" in
      *qwen4*nvfp4*)      model_title="Qwen4-35B-A3B Uncensored NVFP4" ;;
      *qwen4*|*qwen*)     model_title="Qwen4-35B-A3B Uncensored" ;;
      *deepseek*|*ds4*)   model_title="DeepSeek-V4.1-Flash Abliterated" ;;
      *glm*sc*)           model_title="GLM-5.3-Flash Self-Calibrated" ;;
      *glm*uncensored*)   model_title="GLM-5.3-Flash Uncensored" ;;
      *glm*)              model_title="GLM-5.3-Flash" ;;
      *)                  model_title="$model_name" ;;
    esac
  fi
  tier_display="${MODEL_TIER_DESC:-}"
  if [ -z "$tier_display" ]; then
    tier_display="${MODEL_TIER:-}"
    if [ -z "$tier_display" ]; then
      if [[ "$model_name" == *qwen4*nvfp4* ]]; then
        tier_display="GPTQ-NVFP4 (SGLang qwen4 + DFlash2 + RadixCache)"
      elif [[ "$model_name" =~ ([0-9]+\.[0-9]+)bpw ]]; then
        tier_display="${BASH_REMATCH[1]} bpw EXL3"
      else
        tier_display="live server"
      fi
    elif [[ "$tier_display" =~ ^[0-9]+\.[0-9]+$ ]]; then
      tier_display="${tier_display} bpw EXL3"
    fi
  fi
  ctx_val="${MODEL_CTX:-$live_ctx}"
  ctx_display="$(format_ctx "$ctx_val")"

  if [ "$PWD" = "$SCRIPT_DIR" ]; then
    stop_cmd="./stop.sh"
  else
    stop_cmd="${SCRIPT_DIR}/stop.sh"
  fi
  if [ "$SESSION" != "colab-g4" ] || [ "$LOCAL_PORT" != "18100" ]; then
    stop_cmd="${stop_cmd} ${SESSION} ${LOCAL_PORT}"
  fi

  printf '\n'
  printf '%s╭──────────────────────────────────────────────────────────────────────╮%s\n' "$C_GREEN" "$C_RESET"
  printf '%s│%s  %s● %-49s — READY (200 OK)%s %s│%s\n' \
    "$C_GREEN" "$C_RESET" "$C_GREEN$C_BOLD" "$model_title" "$C_RESET" "$C_GREEN" "$C_RESET"
  printf '%s╰──────────────────────────────────────────────────────────────────────╯%s\n' "$C_GREEN" "$C_RESET"
  printf '  %s%-19s%s %sONLINE%s %s(Colab session: %s, %s)%s\n' \
    "$C_DIM" "Status" "$C_RESET" "$C_GREEN$C_BOLD" "$C_RESET" "$C_DIM" "$SESSION" "${GPU_RATE:-~12.35 CU/hr}" "$C_RESET"
  printf '  %s%-19s%s %s\n' "$C_DIM" "GPU" "$C_RESET" "${GPU_LABEL:-NVIDIA RTX PRO 6000 Blackwell (96 GB)}"
  printf '  %s%-19s%s %s%s%s / %s\n' "$C_DIM" "Profile / Context" "$C_RESET" "$C_BOLD" "$tier_display" "$C_RESET" "$ctx_display"
  printf '  %s%-19s%s %s\n' "$C_DIM" "Tunnel Mode" "$C_RESET" "$tunnel_mode_desc"
  printf '  %s%-19s%s %s\n' "$C_DIM" "Local Host / IP" "$C_RESET" "127.0.0.1"
  printf '  %s%-19s%s %s\n' "$C_DIM" "Local Port" "$C_RESET" "$LOCAL_PORT"
  printf '  %s%-19s%s %s%s%s\n' "$C_DIM" "Model Name" "$C_RESET" "$C_BOLD" "$model_name" "$C_RESET"
  printf '  %s%-19s%s %shttp://127.0.0.1:%s/v1%s\n' "$C_DIM" "OpenAI Base URL" "$C_RESET" "$C_CYAN" "$LOCAL_PORT" "$C_RESET"
  printf '  %s%-19s%s %shttp://127.0.0.1:%s%s\n' "$C_DIM" "Anthropic Base URL" "$C_RESET" "$C_CYAN" "$LOCAL_PORT" "$C_RESET"
  if [ "${MODEL_FAMILY:-}" != "qwen4-nvfp4" ] && [[ "$model_name" != *nvfp4* ]]; then
    printf '  %s%-19s%s %shttp://127.0.0.1:%s/%s %s(llama.cpp / Maya)%s\n' "$C_DIM" "Web UI" "$C_RESET" "$C_CYAN" "$LOCAL_PORT" "$C_RESET" "$C_DIM" "$C_RESET"
  fi
  printf '  %s%-19s%s %s\n' "$C_DIM" "API Key" "$C_RESET" "sk-local (any non-empty string)"
  printf '\n'
  printf '  %sOpenAI env%s\n' "$C_BOLD" "$C_RESET"
  printf '    %sexport OPENAI_BASE_URL="http://127.0.0.1:%s/v1"%s\n' "$C_CYAN" "$LOCAL_PORT" "$C_RESET"
  printf '    %sexport OPENAI_API_KEY="sk-local"%s\n' "$C_CYAN" "$C_RESET"
  printf '    %sexport OPENAI_MODEL="%s"%s\n' "$C_CYAN" "$model_name" "$C_RESET"
  printf '\n'
  printf '  %sClaude Code%s\n' "$C_BOLD" "$C_RESET"
  printf '    %sANTHROPIC_BASE_URL="http://127.0.0.1:%s" \\%s\n' "$C_CYAN" "$LOCAL_PORT" "$C_RESET"
  printf '    %sANTHROPIC_AUTH_TOKEN="sk-local" \\%s\n' "$C_CYAN" "$C_RESET"
  printf '    %sANTHROPIC_MODEL="%s" \\%s\n' "$C_CYAN" "$model_name" "$C_RESET"
  printf '    %sclaude%s\n' "$C_CYAN" "$C_RESET"
  printf '\n'
  printf '  %sQuick curl check%s\n' "$C_BOLD" "$C_RESET"
  printf '    %scurl -s http://127.0.0.1:%s/v1/models | head -c 200; echo%s\n' "$C_DIM" "$LOCAL_PORT" "$C_RESET"
  printf '\n'
  printf '  %sStop & end Colab billing when done%s\n' "$C_BOLD" "$C_RESET"
  printf '    %s%s%s\n' "$C_YELLOW$C_BOLD" "$stop_cmd" "$C_RESET"
  printf '%s────────────────────────────────────────────────────────────────────────%s\n\n' "$C_DIM" "$C_RESET"
}

run_smoke_bench() {
  [ "$BENCH_ON" = "1" ] || return 0
  if ! command -v python3 >/dev/null 2>&1; then
    printf '  %s!%s python3 not found; skipping --bench.\n' "$C_YELLOW" "$C_RESET"
    return 0
  fi
  local model_name
  model_name="$(detect_model_name)"
  printf '  %s▸%s Running live streaming smoke benchmark (%s, port %s)...\n' \
    "$C_CYAN" "$C_RESET" "$model_name" "$LOCAL_PORT"
  python3 - "$LOCAL_PORT" "$model_name" "$BENCH_CONCUR" <<'PY' || true
import concurrent.futures
import json
import sys
import time
import urllib.request

port = int(sys.argv[1])
model = sys.argv[2]
concur = int(sys.argv[3])
url = f"http://127.0.0.1:{port}/v1/chat/completions"

SHARED_SYS = (
    "You are an autonomous multi-agent coding assistant inside the pi harness. "
    "Tools available: read_file, edit_file, run_shell, search_code. "
    "Always reply concisely and deterministically with exact code. "
) * 8

def run_one(prompt, max_tokens=128, use_shared_sys=False):
    msgs = []
    if use_shared_sys:
        msgs.append({"role": "system", "content": SHARED_SYS})
    msgs.append({"role": "user", "content": prompt})
    body = json.dumps({
        "model": model,
        "messages": msgs,
        "max_tokens": max_tokens,
        "temperature": 1.0,
        "top_p": 0.95,
        "stream": True,
        "stream_options": {"include_usage": True},
    }).encode("utf-8")
    req = urllib.request.Request(
        url,
        data=body,
        headers={
            "Content-Type": "application/json",
            "Authorization": "Bearer sk-local",
        },
        method="POST",
    )
    t0 = time.perf_counter()
    first_tok_t = None
    chunks = 0
    usage_comp = None
    with urllib.request.urlopen(req, timeout=120) as resp:
        for raw in resp:
            line = raw.decode("utf-8", errors="replace").strip()
            if not line.startswith("data:"):
                continue
            payload = line[5:].strip()
            if payload == "[DONE]":
                break
            try:
                ev = json.loads(payload)
            except Exception:
                continue
            u = ev.get("usage")
            if isinstance(u, dict) and u.get("completion_tokens"):
                usage_comp = int(u["completion_tokens"])
            choices = ev.get("choices") or []
            if choices:
                delta = choices[0].get("delta") or {}
                txt = (delta.get("content") or "") + (delta.get("reasoning_content") or "")
                if txt:
                    if first_tok_t is None:
                        first_tok_t = time.perf_counter()
                    chunks += 1
    t1 = time.perf_counter()
    toks = usage_comp if usage_comp is not None else chunks
    ttft_ms = ((first_tok_t - t0) * 1000.0) if first_tok_t is not None else ((t1 - t0) * 1000.0)
    decode_s = max(1e-6, t1 - (first_tok_t or t0))
    tps = (max(0, toks - 1) / decode_s) if toks > 1 else (toks / max(1e-6, t1 - t0))
    return {"ok": True, "ttft_ms": ttft_ms, "tps": tps, "tokens": toks, "total_s": t1 - t0}

try:
    r = run_one("Write a concise Python quicksort implementation with type annotations.", 128, False)
    print(
        f"  [bench solo]       TTFT={r['ttft_ms']:.0f} ms | "
        f"Decode={r['tps']:.1f} tok/s | Tokens={r['tokens']} | Total={r['total_s']:.2f}s"
    )
except Exception as exc:
    print(f"  [bench solo]       FAILED: {exc}", file=sys.stderr)
    sys.exit(0)

if concur > 1:
    t_wall0 = time.perf_counter()
    prompts = [f"Agent #{i+1}: write a short Python helper to parse CSV row {i+1}." for i in range(concur)]
    results = []
    with concurrent.futures.ThreadPoolExecutor(max_workers=concur) as ex:
        futs = [ex.submit(run_one, p, 96, True) for p in prompts]
        for f in futs:
            try:
                results.append(f.result())
            except Exception as exc:
                results.append({"ok": False, "err": str(exc)})
    wall_s = max(1e-6, time.perf_counter() - t_wall0)
    good = [x for x in results if x.get("ok")]
    if good:
        tot_tok = sum(x["tokens"] for x in good)
        agg_tps = tot_tok / wall_s
        ttfts = sorted(x["ttft_ms"] for x in good)
        med_ttft = ttfts[len(ttfts) // 2]
        p95_ttft = ttfts[min(len(ttfts) - 1, int(len(ttfts) * 0.95))]
        avg_stream = sum(x["tps"] for x in good) / len(good)
        print(
            f"  [bench concur x{concur}] {len(good)}/{concur} OK | "
            f"Aggregate={agg_tps:.1f} tok/s (avg {avg_stream:.1f}/stream) | "
            f"TTFT med={med_ttft:.0f} ms p95={p95_ttft:.0f} ms | Wall={wall_s:.2f}s"
        )
    else:
        print(f"  [bench concur x{concur}] FAILED: {results[0].get('err', 'unknown')}", file=sys.stderr)
PY
}

SSH_PID=""
cleanup() {
  clear_line
  printf '\n%s[tunnel]%s Stopped.\n' "$C_YELLOW" "$C_RESET"
  if [ -n "$SSH_PID" ] && kill -0 "$SSH_PID" 2>/dev/null; then
    kill "$SSH_PID" 2>/dev/null || true
    wait "$SSH_PID" 2>/dev/null || true
  fi
  rm -f "$PIDFILE" "$SSHPIDFILE" "$BINDPORTFILE" "$CTRL_SOCK"
  exit 0
}

run_loop() {
  local printed_summary=0
  local ran_bench=0
  local wait_label rc mode_note
  trap cleanup INT TERM
  while true; do
    detect_dashboard_tap_proxy || true

    if is_local_port_in_use "$TUNNEL_BIND_PORT"; then
      clear_line
      printf '%s[tunnel]%s Error: 127.0.0.1:%s is already in use by another process.\n' \
        "$C_YELLOW" "$C_RESET" "$TUNNEL_BIND_PORT" >&2
      if command -v lsof >/dev/null 2>&1; then
        lsof -nP -iTCP:"$TUNNEL_BIND_PORT" -sTCP:LISTEN 2>/dev/null | sed 's/^/  /' >&2 || true
      fi
      printf '  Stop the conflicting process or run with a different port (e.g. --port %s).\n' \
        "$((LOCAL_PORT + 10))" >&2
      rm -f "$SSHPIDFILE" "$BINDPORTFILE" "$CTRL_SOCK"
      exit 1
    fi

    if [ "$printed_summary" -eq 0 ] && [ "${TUNNEL_QUIET_SUMMARY:-0}" != "1" ]; then
      if [ "$TUNNEL_BIND_PORT" != "$LOCAL_PORT" ]; then
        wait_label="Opening SSH tunnel to 127.0.0.1:${LOCAL_PORT} (via dashboard tap :${TUNNEL_BIND_PORT})..."
      else
        wait_label="Opening SSH tunnel to 127.0.0.1:${LOCAL_PORT}..."
      fi
    else
      wait_label=""
      printf '%s[tunnel]%s Connecting 127.0.0.1:%s -> Colab(%s):%s ...\n' \
        "$C_CYAN" "$C_RESET" "$TUNNEL_BIND_PORT" "$SESSION" "$REMOTE_PORT"
    fi

    rm -f "$CTRL_SOCK" 2>/dev/null || true
    ssh -N \
      -L "127.0.0.1:${TUNNEL_BIND_PORT}:127.0.0.1:${REMOTE_PORT}" \
      -i "$KEY" \
      -o IdentitiesOnly=yes \
      -o "ProxyCommand=${COLAB_BIN} ssh --proxy-mode -s ${SESSION} -i ${KEY}" \
      -o ControlMaster=yes \
      -o "ControlPath=${CTRL_SOCK}" \
      -o ControlPersist=no \
      -o StrictHostKeyChecking=no \
      -o UserKnownHostsFile=/dev/null \
      -o ExitOnForwardFailure=yes \
      -o Compression=no \
      -o IPQoS=throughput \
      -o TCPKeepAlive=yes \
      -o ServerAliveInterval=15 \
      -o ServerAliveCountMax=4 \
      -o ConnectTimeout=20 \
      root@colab < /dev/null &
    SSH_PID=$!
    echo "$SSH_PID" > "$SSHPIDFILE"

    rc=0
    wait_for_tunnel "$SSH_PID" 60 "$wait_label" || rc=$?
    if [ "$rc" -eq 0 ]; then
      if [ "$printed_summary" -eq 0 ] && [ "${TUNNEL_QUIET_SUMMARY:-0}" != "1" ]; then
        if [ "$TUNNEL_BIND_PORT" != "$LOCAL_PORT" ]; then
          mode_note="foreground via dashboard tap proxy (:${LOCAL_PORT} -> SSH :${TUNNEL_BIND_PORT}; Ctrl+C to close)"
        else
          mode_note="foreground (Ctrl+C to close tunnel; Colab VM stays running)"
        fi
        print_ready_summary "$mode_note"
        printed_summary=1
      elif [ "$printed_summary" -eq 1 ]; then
        printf '%s[tunnel]%s Reconnected at %s: http://127.0.0.1:%s/v1 %s(200 OK)%s\n' \
          "$C_GREEN" "$C_RESET" "$(date '+%H:%M:%S')" "$LOCAL_PORT" "$C_GREEN" "$C_RESET"
      fi
      if [ "$ran_bench" -eq 0 ] && [ "$BENCH_ON" = "1" ] && [ "${TUNNEL_QUIET_SUMMARY:-0}" != "1" ]; then
        ran_bench=1
        run_smoke_bench
      fi
    fi

    wait "$SSH_PID" || true
    SSH_PID=""
    rm -f "$SSHPIDFILE" "$CTRL_SOCK"
    printf '%s[tunnel]%s Disconnected at %s. Reconnecting in 3s (Ctrl+C to stop)...\n' \
      "$C_YELLOW" "$C_RESET" "$(date '+%H:%M:%S')"
    sleep 3
  done
}

if [ "$MODE" = "--bg" ]; then
  if [ -f "$PIDFILE" ]; then
    existing_pid="$(cat "$PIDFILE" 2>/dev/null || true)"
    if [ -n "$existing_pid" ] && kill -0 "$existing_pid" 2>/dev/null; then
      if probe_models; then
        print_ready_summary "background (already running, PID ${existing_pid}, log: ${LOGFILE})"
        run_smoke_bench
      else
        printf '%s[tunnel]%s Already running (PID %s) on 127.0.0.1:%s, waiting for 200 OK (log: %s)\n' \
          "$C_CYAN" "$C_RESET" "$existing_pid" "$LOCAL_PORT" "$LOGFILE"
      fi
      exit 0
    fi
    rm -f "$PIDFILE" "$SSHPIDFILE"
  fi

  TUNNEL_QUIET_SUMMARY=1 nohup "${SCRIPT_DIR}/tunnel.sh" "$SESSION" "$LOCAL_PORT" fg > "$LOGFILE" 2>&1 < /dev/null &
  bg_pid=$!
  echo "$bg_pid" > "$PIDFILE"

  rc=0
  wait_for_tunnel "$bg_pid" 30 "Opening SSH tunnel to 127.0.0.1:${LOCAL_PORT}..." || rc=$?
  if [ "$rc" -eq 0 ]; then
    print_ready_summary "background (PID ${bg_pid}, log: ${LOGFILE})"
    run_smoke_bench
    exit 0
  elif [ "$rc" -eq 2 ]; then
    printf '[tunnel] Background tunnel exited unexpectedly. Log (%s):\n' "$LOGFILE" >&2
    cat "$LOGFILE" >&2 || true
    rm -f "$PIDFILE" "$SSHPIDFILE"
    exit 1
  fi

  printf '%s[tunnel]%s Started in background (PID %s), still waiting for /v1/models 200 OK.\n' \
    "$C_YELLOW" "$C_RESET" "$bg_pid"
  printf '  Check log: %s\n' "$LOGFILE"
else
  run_loop
fi
