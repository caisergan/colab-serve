#!/usr/bin/env bash
# Safely tear down local SSH tunnel AND stop the billable Colab G4 session.
# Usage:
#   ./stop.sh [SESSION=colab-g4] [LOCAL_PORT=18100]
#   ./stop.sh [--session colab-g4] [--port 18100]
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
if [ -n "${COLAB_BIN:-}" ]; then
  :
elif [ -x "$HOME/.local/bin/colab" ]; then
  COLAB_BIN="$HOME/.local/bin/colab"
elif command -v colab >/dev/null 2>&1; then
  COLAB_BIN="$(command -v colab)"
else
  COLAB_BIN="$HOME/.local/bin/colab"
fi

CONFIG_FILE="${COLAB_SERVE_CONFIG:-${XDG_CONFIG_HOME:-$HOME/.config}/colab-serve/settings.json}"

SESSION="colab-g4"
SESSION_EXPLICIT="0"
LOCAL_PORT="18100"
PORT_EXPLICIT="0"
POS_IDX=0

while [ $# -gt 0 ]; do
  case "$1" in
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

# Inherit saved global session/port when invoked standalone without explicit args
if [ -f "$CONFIG_FILE" ] && command -v python3 >/dev/null 2>&1; then
  if [ "$SESSION_EXPLICIT" = "0" ] || [ "$PORT_EXPLICIT" = "0" ]; then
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
except Exception:
    pass
PY
)"
    while IFS='=' read -r _k _v; do
      case "$_k" in
        session) [ "$SESSION_EXPLICIT" = "0" ] && SESSION="$_v" ;;
        port)    [ "$PORT_EXPLICIT" = "0" ] && LOCAL_PORT="$_v" ;;
      esac
    done <<< "$_cfg_kv"
  fi
fi

PIDFILE="/tmp/colab-tunnel-${SESSION}-${LOCAL_PORT}.pid"
SSHPIDFILE="/tmp/colab-tunnel-${SESSION}-${LOCAL_PORT}.ssh.pid"
BINDPORTFILE="/tmp/colab-tunnel-${SESSION}-${LOCAL_PORT}.bindport"
METAFILE="/tmp/colab-tunnel-${SESSION}-${LOCAL_PORT}.env"
CTRL_SOCK="/tmp/colab-ssh-${SESSION}.sock"
BIND_PORT=""
if [ -f "$BINDPORTFILE" ]; then
  BIND_PORT="$(cat "$BINDPORTFILE" 2>/dev/null || true)"
fi

if [ -f "$PIDFILE" ]; then
  PID="$(cat "$PIDFILE" 2>/dev/null || true)"
  if [ -n "$PID" ] && kill -0 "$PID" 2>/dev/null; then
    echo "[stop] Stopping background tunnel PID $PID..."
    kill "$PID" 2>/dev/null || true
  fi
  rm -f "$PIDFILE"
fi

if [ -f "$SSHPIDFILE" ]; then
  SSH_PID="$(cat "$SSHPIDFILE" 2>/dev/null || true)"
  if [ -n "$SSH_PID" ] && kill -0 "$SSH_PID" 2>/dev/null; then
    _comm="$(ps -p "$SSH_PID" -o comm= 2>/dev/null | xargs || true)"
    if [ "${_comm##*/}" = "ssh" ]; then
      echo "[stop] Stopping SSH forwarder PID $SSH_PID..."
      kill "$SSH_PID" 2>/dev/null || true
    fi
  fi
  rm -f "$SSHPIDFILE"
fi
rm -f "$METAFILE" "$BINDPORTFILE" "$CTRL_SOCK"

# Anchored fallback: kill only lingering ssh -L port-forwarders for this exact local port (or tap-redirected bind port)
pkill -f -- "ssh .*-L (127\.0\.0\.1:)?${LOCAL_PORT}:127\.0\.0\.1:" 2>/dev/null || true
if [ -n "$BIND_PORT" ] && [[ "$BIND_PORT" =~ ^[0-9]+$ ]] && [ "$BIND_PORT" != "$LOCAL_PORT" ]; then
  pkill -f -- "ssh .*-L (127\.0\.0\.1:)?${BIND_PORT}:127\.0\.0\.1:" 2>/dev/null || true
fi

if ! command -v "$COLAB_BIN" >/dev/null 2>&1 && [ ! -x "$COLAB_BIN" ]; then
  echo "[stop] Warning: colab CLI not found at '$COLAB_BIN'; local tunnel cleaned up only." >&2
  exit 1
fi

echo "[stop] Stopping Colab session '${SESSION}' (from ${SCRIPT_DIR})..."
"$COLAB_BIN" stop -s "$SESSION" || true

echo ""
echo "=== Active sessions ==="
"$COLAB_BIN" sessions || true
echo "=== Compute unit usage ==="
"$COLAB_BIN" usage || true
