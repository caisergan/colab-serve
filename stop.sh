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

SESSION="colab-g4"
LOCAL_PORT="18100"
POS_IDX=0

while [ $# -gt 0 ]; do
  case "$1" in
    --session|-s)
      [ $# -ge 2 ] || { echo "Missing value for $1" >&2; exit 1; }
      SESSION="$2"; shift 2
      ;;
    --port|-p)
      [ $# -ge 2 ] || { echo "Missing value for $1" >&2; exit 1; }
      LOCAL_PORT="$2"; shift 2
      ;;
    -h|--help)
      sed -n '2,/^set -euo pipefail$/{ /^set -euo pipefail$/d; p; }' "$0"
      exit 0
      ;;
    *)
      if [ "$POS_IDX" -eq 0 ]; then
        SESSION="$1"
      elif [ "$POS_IDX" -eq 1 ]; then
        LOCAL_PORT="$1"
      else
        echo "Unknown arg: $1" >&2
        exit 1
      fi
      POS_IDX=$((POS_IDX + 1))
      shift
      ;;
  esac
done

PIDFILE="/tmp/colab-tunnel-${SESSION}-${LOCAL_PORT}.pid"
SSHPIDFILE="/tmp/colab-tunnel-${SESSION}-${LOCAL_PORT}.ssh.pid"
METAFILE="/tmp/colab-tunnel-${SESSION}-${LOCAL_PORT}.env"
CTRL_SOCK="/tmp/colab-ssh-${SESSION}.sock"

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
rm -f "$METAFILE" "$CTRL_SOCK"

# Anchored fallback: kill only lingering ssh -L port-forwarders for this exact local port
pkill -f -- "ssh .*-L (127\.0\.0\.1:)?${LOCAL_PORT}:127\.0\.0\.1:" 2>/dev/null || true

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
