#!/usr/bin/env bash
# Unified Colab GPU model launcher (G4 RTX PRO 6000 96 GB / H100 80 GB / A100).
# Multi-agent ready (e.g. `pi` harness on http://127.0.0.1:18100/v1).
# Displays Google Colab account email & compute-unit balance first, then opens an
# interactive model + GPU selector (or launches directly via CLI args).
#
# Supported models (pick based on GPU & workload):
#   - qwen4-nvfp4 [★ Recommended · G4]   Qwen4-35B-A3B Uncensored NVFP4 via SGLang + DFlash2 + RadixCache (8-32 agents, fastest coder)
#   - qwen4       [G4 / H100 / A100]     Qwen4-35B-A3B Uncensored GGUF via prebuilt llama.cpp (Vision + Web UI + H100/A100 fallback)
#   - glm53       [321B · G4 / H100]     GLM-5.3-Flash 321B-A18B EXL3 (Self-Calibrated stock / Uncensored) via Maxrio9 v3 / stock Maya + Multi-DFlash2 (1-8 agents, default 4)
#   - ds41        [748B · G4, HF_TOKEN]  DeepSeek-V4.1-Flash Abliterated 748B Mix-128G via Project Maya (max intelligence, long download)
#
# Usage:
#   ./start.sh                                                     # Show account/credits + interactive selector (models + active VMs + settings + web)
#   ./start.sh web [--web-port 18101] [--no-open]                  # Launch local Web Dashboard & Live Streams Wall (aliases: ui, dashboard)
#   ./start.sh settings [show|reset [all|global|<model>]]          # Configure global defaults & per-model presets (~/.config/colab-serve/settings.json)
#   ./start.sh ssh [SESSION] [--force]                             # Enter an active Colab VM via interactive SSH shell (aliases: shell, connect, enter)
#   ./start.sh tunnel [SESSION] [--port 18100] [--bg] [--bench]    # Reconnect local API tunnel to an active Colab VM
#   ./start.sh stop [SESSION]                                      # Stop an active Colab VM & local tunnel
#   ./start.sh qwen4-nvfp4 [--profile speed|concur] [--spec dflash|nextn|none] [--no-dflash] [--kv bf16|fp8_e4m3|fp8_e5m2] [--moe-backend auto|marlin|cutlass|flashinfer_cutlass] [--hicache|--hicache-gb N] [--gpu g4] [--ctx 262144] [--bg] [--bench]
#   ./start.sh qwen4 [q8_0|q6_k|q5_k_m|q4_k_m|iq4_xs|iq3_s|iq2_xs|iq2_xxs] [--profile speed|concur] [--engine prebuilt|source] [--parallel 1..8] [--kv q8_0|bf16|f16] [--gpu auto|g4|h100|a100] [--ctx 131072] [--reasoning auto|on|off] [--no-vision] [--no-mtp] [--bg] [--bench]
#   ./start.sh glm53 [2.51|2.60|3.05|3.10|4.05|4.10] [--variant stock|uncensored] [--engine v3|stock] [--profile agents|single|concur|prefill-fast] [--parallel 1..8] [--kv auto|int8|k8v4] [--gpu g4|h100|auto] [--ctx 131072|262144] [--bg] [--bench]
#   ./start.sh ds41 [--profile single|concur] [--parallel 1..8] [--drafter xs2|full|none] [--gpu g4|h100|auto] [--ctx 131072|262144] [--bg] [--bench]
#   ./start.sh [model options...] [--port 18100] [--session colab-g4] [--bg|--fg] [--bench|--no-bench] [--bench-concur N] [--wait|--no-wait] [--notify|--no-notify] [--no-preset] [--dry-run]
#
# Examples:
#   ./start.sh                                     # Interactive account check + model & GPU picker (Enter ×2 launches recommended/preset setup)
#   ./start.sh web                                 # Open local Web Dashboard & Live Streams Wall on http://127.0.0.1:18101
#   ./start.sh settings                            # Interactive settings & per-model presets editor
#   ./start.sh settings show                       # Print saved settings & presets JSON
#   ./start.sh qwen4-nvfp4                         # Multi-agent #1: Qwen4 NVFP4 + DFlash2 + RadixCache + Mamba L3/64 (G4, speed)
#   ./start.sh qwen4-nvfp4 --hicache               # Same + opt-in CPU RAM L2 KV HiCache (up to 120 GiB host RAM for long sessions)
#   ./start.sh qwen4-nvfp4 --profile concur --bench # Heavy 8-32 pi agent swarm (flashinfer_cutlass + live benchmark)
#   ./start.sh qwen4                               # Qwen4 Q8_0, prebuilt CUDA-12.8 binary, --parallel 4 --kv-unified + Vision + Web UI
#   ./start.sh qwen4 --gpu h100                    # Force H100 80 GB HBM3 (prebuilt CUDA-12.8, ~15s engine setup)
#   ./start.sh glm53                               # GLM-5.3-Flash Self-Calibrated sc_3.10bpw, Maxrio9 v3, 4-agent profile (G4)
#   ./start.sh glm53 --variant uncensored 2.51 --profile concur --parallel 8  # GLM-5.3-Flash Uncensored 8-agent swarm
#   ./start.sh glm53 3.10 --profile prefill-fast   # GLM-5.3-Flash v3 single-slot with TF32/BF16-TC prefill acceleration
#   ./start.sh ds41 --drafter xs2 --profile concur # DeepSeek-V4.1-Flash Abliterated (parallel RAM+SSD download, SLOT_KEEP=1)
#   ./start.sh qwen4-nvfp4 --no-preset --dry-run   # Ignore saved presets & show built-in plan without starting a VM
#
# Tuning env vars:
#   COLAB_SERVE_CONFIG=...         # Override settings/presets JSON path (default: ~/.config/colab-serve/settings.json)
#   COLAB_RETRY_BASE=12            # Fixed seconds between retry cycles (default: 10,12,15,18,22)
#   COLAB_WAIT_CAP=25              # Max seconds between retry cycles (default: 25)
#   COLAB_CLI_REQUEST_TIMEOUT=35   # HTTP timeout per assign call in seconds (default: 35)
#   COLAB_NOTIFY=0                 # Disable macOS desktop notifications (default: 1 on macOS; or pass --no-notify)
#   COLAB_NOTIFY_SOUND=Glass       # Override macOS notification sound (default: Glass/Hero/Basso)
#   COLAB_GPU_ORDER="G4 H100"      # Candidate order when --gpu auto (default: "G4 H100")
#   SGLANG_GIT_REPO=...            # Override SGLang git repo (default: https://github.com/sgl-project/sglang.git)
#   SGLANG_GIT_REF=qwen4           # Override SGLang git branch/ref (default: qwen4 day-0 PR #55182; auto-fallback to main)
#   SGLANG_WHL_INDEX=...           # Override SGLang cu130 wheel index for kernels/deps (default: https://docs.sglang.ai/whl/cu130/)
#   SGLANG_PIP_SPEC=...            # Optional: bypass git source & install custom SGLang pip spec/wheel directly
#   MAYA_REPO=... / MAYA_REF=...   # Override Project Maya git repo/ref (invalidates build cache)
#   LLAMA_CPP_TAG=...              # Pin ggml-org/llama.cpp prebuilt release tag (e.g. b13040)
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
KEY="${COLAB_SSH_KEY:-$HOME/.ssh/id_ed25519_colab}"
CONFIG_FILE="${COLAB_SERVE_CONFIG:-${XDG_CONFIG_HOME:-$HOME/.config}/colab-serve/settings.json}"

ENV_NOTIFY_SET="0"
[ -n "${COLAB_NOTIFY+x}" ] && ENV_NOTIFY_SET="1"
ENV_GPU_ORDER_SET="0"
[ -n "${COLAB_GPU_ORDER+x}" ] && ENV_GPU_ORDER_SET="1"

USE_PRESETS="1"
PRESET_APPLIED="0"
GLOBAL_SETTINGS_LOADED="0"
SETTINGS_CORRUPT_WARNED="0"
DEFAULT_MODEL_SAVED=""
SETTINGS_SUBCMD=""
SETTINGS_TARGET=""

MODEL_FAMILY=""
MODEL_EXPLICIT="0"
ACTION_MODE="launch"
SSH_FORCE="0"
FORCE_MENU="0"
GPU_PREF=""
GPU_EXPLICIT="0"
MODEL_PROFILE=""
PROFILE_EXPLICIT="0"
MODEL_ENGINE=""
ENGINE_EXPLICIT="0"
PARALLEL=""
PARALLEL_EXPLICIT="0"
KV_ARG=""
KV_EXPLICIT="0"
GLM_TIER="3.05"
GLM_TIER_EXPLICIT="0"
GLM_VARIANT="stock"
GLM_VARIANT_EXPLICIT="0"
QWEN_QUANT="q8_0"
QUANT_EXPLICIT="0"
QWEN_REASONING="auto"
REASONING_EXPLICIT="0"
QWEN_VISION="1"
VISION_EXPLICIT="0"
QWEN_MTP="1"
MTP_EXPLICIT="0"
QWEN_NVFP4_SPEC="dflash"
SPEC_EXPLICIT="0"
QWEN_NVFP4_KV="bf16"
QWEN_NVFP4_MOE="auto"
QWEN_NVFP4_HICACHE_GB="0"
HICACHE_EXPLICIT="0"
MOE_EXPLICIT="0"
QWEN_KV="q8_0"
GLM_KV="auto"
DS4_DRAFTER="xs2"
DRAFTER_EXPLICIT="0"
CTX="131072"
CTX_EXPLICIT="0"
LOCAL_PORT="18100"
PORT_EXPLICIT="0"
SESSION="colab-g4"
SESSION_EXPLICIT="0"
TUNNEL_MODE="fg"
TUNNEL_EXPLICIT="0"
BENCH_ON="0"
BENCH_EXPLICIT="0"
BENCH_CONCUR="0"
BENCH_CONCUR_EXPLICIT="0"
WAIT_FOR_GPU="1"
WAIT_EXPLICIT="0"
NOTIFY_ON="${COLAB_NOTIFY:-1}"
NOTIFY_EXPLICIT="0"
DRY_RUN="0"
WEB_PORT="18101"
WEB_NO_OPEN="0"

normalize_qwen_quant() {
  local raw
  raw="$(printf '%s' "$1" | tr '[:upper:]' '[:lower:]')"
  raw="${raw#ad-}"
  case "$raw" in
    q8_0|q8)     printf 'q8_0' ;;
    q6_k|q6)     printf 'q6_k' ;;
    q5_k_m|q5)   printf 'q5_k_m' ;;
    q4_k_m|q4)   printf 'q4_k_m' ;;
    iq4_xs|iq4)  printf 'iq4_xs' ;;
    iq3_s|iq3)   printf 'iq3_s' ;;
    iq2_xs)      printf 'iq2_xs' ;;
    iq2_xxs)     printf 'iq2_xxs' ;;
    *) return 1 ;;
  esac
}

normalize_gpu_pref() {
  local raw
  raw="$(printf '%s' "$1" | tr '[:upper:]' '[:lower:]')"
  case "$raw" in
    auto|any) printf 'auto' ;;
    g4)       printf 'G4' ;;
    h100)     printf 'H100' ;;
    a100)     printf 'A100' ;;
    *) return 1 ;;
  esac
}

gpu_display_label() {
  case "$1" in
    G4)   printf 'NVIDIA RTX PRO 6000 Blackwell (96 GB VRAM / 176 GiB RAM)' ;;
    H100) printf 'NVIDIA H100 Hopper (80 GB HBM3 / ~167 GiB RAM)' ;;
    A100) printf 'NVIDIA A100 Ampere (40–80 GB HBM2e)' ;;
    auto) printf 'Auto (%s)' "${COLAB_GPU_ORDER:-G4 H100}" ;;
    *)    printf 'Colab %s' "$1" ;;
  esac
}

gpu_rate_label() {
  case "$1" in
    G4)   printf '~12.35 CU/hr' ;;
    H100) printf '~18.05 CU/hr' ;;
    A100) printf '~5–12 CU/hr' ;;
    *)    printf '~11–18 CU/hr' ;;
  esac
}

notify_mac() {
  local title="$1"
  local body="$2"
  local sound="${COLAB_NOTIFY_SOUND:-${3:-Glass}}"
  [ "$NOTIFY_ON" = "1" ] || return 0
  [ "$DRY_RUN" = "1" ] && return 0
  [ "$(uname -s)" = "Darwin" ] || return 0
  if command -v terminal-notifier >/dev/null 2>&1; then
    terminal-notifier -title "$title" -message "$body" -sound "$sound" >/dev/null 2>&1 &
  elif command -v osascript >/dev/null 2>&1; then
    osascript \
      -e 'on run argv' \
      -e 'display notification (item 2 of argv) with title (item 1 of argv) sound name (item 3 of argv)' \
      -e 'end run' \
      -- "$title" "$body" "$sound" >/dev/null 2>&1 &
  fi
}

while [ $# -gt 0 ]; do
  case "$1" in
    settings|config|preset|presets)
      ACTION_MODE="settings"; SETTINGS_SUBCMD="${SETTINGS_SUBCMD:-menu}"; shift ;;
    web|ui|dashboard)
      ACTION_MODE="web"; shift ;;
    --web-port)
      [ $# -ge 2 ] || { echo "Missing value for --web-port" >&2; exit 1; }
      if [[ "$2" =~ ^[0-9]+$ ]] && [ "$2" -ge 1 ] && [ "$2" -le 65535 ]; then
        WEB_PORT="$2"
      else
        echo "Invalid --web-port '$2' (expected integer 1..65535)" >&2
        exit 1
      fi
      shift 2
      ;;
    --no-open)
      WEB_NO_OPEN="1"; shift ;;
    ssh|shell|connect|enter|in)
      ACTION_MODE="ssh"; shift ;;
    tunnel|connect-api)
      ACTION_MODE="tunnel"; shift ;;
    stop)
      ACTION_MODE="stop"; shift ;;
    --force)
      SSH_FORCE="1"; shift ;;
    qwen4|qwen|qwen4-35b|qwen4-35b-a3b)
      if [ "$ACTION_MODE" = "settings" ] && [ "$SETTINGS_SUBCMD" = "reset" ] && [ -z "$SETTINGS_TARGET" ]; then
        SETTINGS_TARGET="qwen4"
      else
        MODEL_FAMILY="qwen4"; MODEL_EXPLICIT="1"
      fi
      shift ;;
    qwen4-nvfp4|qwen4-sglang|qwen4-dealign|dealign|dealignai|nvfp4)
      if [ "$ACTION_MODE" = "settings" ] && [ "$SETTINGS_SUBCMD" = "reset" ] && [ -z "$SETTINGS_TARGET" ]; then
        SETTINGS_TARGET="qwen4-nvfp4"
      else
        MODEL_FAMILY="qwen4-nvfp4"; MODEL_EXPLICIT="1"
      fi
      shift ;;
    glm53|glm|glm-5.3)
      if [ "$ACTION_MODE" = "settings" ] && [ "$SETTINGS_SUBCMD" = "reset" ] && [ -z "$SETTINGS_TARGET" ]; then
        SETTINGS_TARGET="glm53"
      else
        MODEL_FAMILY="glm53"; MODEL_EXPLICIT="1"
      fi
      shift ;;
    ds41|ds4|deepseek|deepseek-v4.1|deepseek-v4.1-flash)
      if [ "$ACTION_MODE" = "settings" ] && [ "$SETTINGS_SUBCMD" = "reset" ] && [ -z "$SETTINGS_TARGET" ]; then
        SETTINGS_TARGET="ds41"
      else
        MODEL_FAMILY="ds41"; MODEL_EXPLICIT="1"
      fi
      shift ;;
    --model|-m)
      [ $# -ge 2 ] || { echo "Missing value for $1" >&2; exit 1; }
      case "$2" in
        qwen4|qwen|qwen4-35b|qwen4-35b-a3b) MODEL_FAMILY="qwen4"; MODEL_EXPLICIT="1" ;;
        qwen4-nvfp4|qwen4-sglang|qwen4-dealign|dealign|dealignai|nvfp4) MODEL_FAMILY="qwen4-nvfp4"; MODEL_EXPLICIT="1" ;;
        glm53|glm|glm-5.3) MODEL_FAMILY="glm53"; MODEL_EXPLICIT="1" ;;
        ds41|ds4|deepseek|deepseek-v4.1|deepseek-v4.1-flash) MODEL_FAMILY="ds41"; MODEL_EXPLICIT="1" ;;
        *) echo "Unknown --model '$2' (expected: qwen4, qwen4-nvfp4, glm53, or ds41)" >&2; exit 1 ;;
      esac
      shift 2
      ;;
    --gpu|-g)
      [ $# -ge 2 ] || { echo "Missing value for $1" >&2; exit 1; }
      if _g="$(normalize_gpu_pref "$2")"; then
        GPU_PREF="$_g"; GPU_EXPLICIT="1"
      else
        echo "Unknown --gpu '$2' (expected: auto, g4, h100, or a100)" >&2
        exit 1
      fi
      shift 2
      ;;
    --menu|-i|--interactive)
      FORCE_MENU="1"; shift ;;
    2.51|2.60)
      MODEL_FAMILY="glm53"; MODEL_EXPLICIT="1"
      GLM_TIER="2.51"; GLM_TIER_EXPLICIT="1"; shift ;;
    3.05|3.10)
      MODEL_FAMILY="glm53"; MODEL_EXPLICIT="1"
      GLM_TIER="3.05"; GLM_TIER_EXPLICIT="1"; shift ;;
    4.05|4.10)
      MODEL_FAMILY="glm53"; MODEL_EXPLICIT="1"
      GLM_TIER="4.05"; GLM_TIER_EXPLICIT="1"; shift ;;
    --variant)
      [ $# -ge 2 ] || { echo "Missing value for --variant" >&2; exit 1; }
      _var="$(printf '%s' "$2" | tr '[:upper:]' '[:lower:]')"
      case "$_var" in
        stock|sc|self-calibrated|turboderp)
          GLM_VARIANT="stock"; GLM_VARIANT_EXPLICIT="1"
          ;;
        uncensored|abliterated|mikeroz)
          GLM_VARIANT="uncensored"; GLM_VARIANT_EXPLICIT="1"
          ;;
        *)
          echo "Unknown --variant '$2' (expected: stock [sc|self-calibrated|turboderp] or uncensored [abliterated|mikeroz])" >&2
          exit 1
          ;;
      esac
      shift 2
      ;;
    --quant|-q)
      [ $# -ge 2 ] || { echo "Missing value for $1" >&2; exit 1; }
      if _q="$(normalize_qwen_quant "$2")"; then
        MODEL_FAMILY="qwen4"; MODEL_EXPLICIT="1"
        QWEN_QUANT="$_q"; QUANT_EXPLICIT="1"
      else
        echo "Unknown --quant '$2' (expected: q8_0, q6_k, q5_k_m, q4_k_m, iq4_xs, iq3_s, iq2_xs, iq2_xxs)" >&2
        exit 1
      fi
      shift 2
      ;;
    --reasoning)
      [ $# -ge 2 ] || { echo "Missing value for --reasoning" >&2; exit 1; }
      case "$2" in
        auto|on|off) QWEN_REASONING="$2"; REASONING_EXPLICIT="1" ;;
        *) echo "Unknown --reasoning '$2' (expected: auto, on, or off)" >&2; exit 1 ;;
      esac
      shift 2
      ;;
    --vision)       QWEN_VISION="1"; VISION_EXPLICIT="1"; shift ;;
    --no-vision)    QWEN_VISION="0"; VISION_EXPLICIT="1"; shift ;;
    --mtp)          QWEN_MTP="1"; MTP_EXPLICIT="1"; shift ;;
    --no-mtp)       QWEN_MTP="0"; MTP_EXPLICIT="1"; shift ;;
    --spec)
      [ $# -ge 2 ] || { echo "Missing value for --spec" >&2; exit 1; }
      _spec="$(printf '%s' "$2" | tr '[:upper:]' '[:lower:]')"
      case "$_spec" in
        dflash|nextn|none) QWEN_NVFP4_SPEC="$_spec"; SPEC_EXPLICIT="1" ;;
        *) echo "Unknown --spec '$2' (expected: dflash, nextn, or none)" >&2; exit 1 ;;
      esac
      shift 2
      ;;
    --no-dflash)
      QWEN_NVFP4_SPEC="none"; SPEC_EXPLICIT="1"; shift ;;
    --hicache)
      QWEN_NVFP4_HICACHE_GB="auto"; HICACHE_EXPLICIT="1"; shift ;;
    --no-hicache)
      QWEN_NVFP4_HICACHE_GB="0"; HICACHE_EXPLICIT="1"; shift ;;
    --hicache-gb)
      [ $# -ge 2 ] || { echo "Missing value for --hicache-gb" >&2; exit 1; }
      if [ "$2" = "auto" ]; then
        QWEN_NVFP4_HICACHE_GB="auto"; HICACHE_EXPLICIT="1"
      elif [[ "$2" =~ ^[0-9]+$ ]] && [ "$2" -ge 0 ] && [ "$2" -le 512 ]; then
        QWEN_NVFP4_HICACHE_GB="$2"; HICACHE_EXPLICIT="1"
      else
        echo "Invalid --hicache-gb '$2' (expected integer 0..512 or auto)" >&2
        exit 1
      fi
      shift 2
      ;;
    --kv)
      [ $# -ge 2 ] || { echo "Missing value for --kv" >&2; exit 1; }
      _kv="$(printf '%s' "$2" | tr '[:upper:]' '[:lower:]')"
      case "$_kv" in
        auto|bf16|fp8_e4m3|fp8_e5m2|int8|k8v4|q8_0|f16)
          KV_ARG="$_kv"; KV_EXPLICIT="1"
          ;;
        *)
          echo "Unknown --kv '$2' (expected: auto, bf16, fp8_e4m3, fp8_e5m2, int8, k8v4, q8_0, or f16)" >&2
          exit 1
          ;;
      esac
      shift 2
      ;;
    --moe-backend)
      [ $# -ge 2 ] || { echo "Missing value for --moe-backend" >&2; exit 1; }
      _moe="$(printf '%s' "$2" | tr '[:upper:]' '[:lower:]')"
      case "$_moe" in
        auto|marlin)
          QWEN_NVFP4_MOE="$_moe"; MOE_EXPLICIT="1"
          ;;
        cutlass|flashinfer_cutlass)
          QWEN_NVFP4_MOE="flashinfer_cutlass"; MOE_EXPLICIT="1"
          ;;
        *)
          echo "Unknown --moe-backend '$2' (expected: auto, marlin, cutlass, or flashinfer_cutlass)" >&2
          exit 1
          ;;
      esac
      shift 2
      ;;
    --profile)
      [ $# -ge 2 ] || { echo "Missing value for --profile" >&2; exit 1; }
      _prof="$(printf '%s' "$2" | tr '[:upper:]' '[:lower:]')"
      case "$_prof" in
        agents|speed|concur|single|prefill-fast)
          MODEL_PROFILE="$_prof"; PROFILE_EXPLICIT="1"
          ;;
        *)
          echo "Unknown --profile '$2' (expected: agents, speed, concur, single, or prefill-fast)" >&2
          exit 1
          ;;
      esac
      shift 2
      ;;
    --engine)
      [ $# -ge 2 ] || { echo "Missing value for --engine" >&2; exit 1; }
      _eng="$(printf '%s' "$2" | tr '[:upper:]' '[:lower:]')"
      case "$_eng" in
        v3|stock|prebuilt|source)
          MODEL_ENGINE="$_eng"; ENGINE_EXPLICIT="1"
          ;;
        *)
          echo "Unknown --engine '$2' (expected: v3, stock, prebuilt, or source)" >&2
          exit 1
          ;;
      esac
      shift 2
      ;;
    --parallel)
      [ $# -ge 2 ] || { echo "Missing value for --parallel" >&2; exit 1; }
      if [[ "$2" =~ ^[1-8]$ ]]; then
        PARALLEL="$2"; PARALLEL_EXPLICIT="1"
      else
        echo "Invalid --parallel '$2' (expected integer 1..8)" >&2
        exit 1
      fi
      shift 2
      ;;
    --bench)
      BENCH_ON="1"; BENCH_EXPLICIT="1"; shift ;;
    --no-bench)
      BENCH_ON="0"; BENCH_CONCUR="0"; BENCH_EXPLICIT="1"; BENCH_CONCUR_EXPLICIT="1"; shift ;;
    --bench-concur)
      [ $# -ge 2 ] || { echo "Missing value for --bench-concur" >&2; exit 1; }
      if [[ "$2" =~ ^[0-9]+$ ]] && [ "$2" -ge 1 ] && [ "$2" -le 32 ]; then
        BENCH_ON="1"; BENCH_CONCUR="$2"; BENCH_EXPLICIT="1"; BENCH_CONCUR_EXPLICIT="1"
      else
        echo "Invalid --bench-concur '$2' (expected integer 1..32)" >&2
        exit 1
      fi
      shift 2
      ;;
    --drafter)
      [ $# -ge 2 ] || { echo "Missing value for --drafter" >&2; exit 1; }
      case "$2" in
        xs2|full|none) DS4_DRAFTER="$2"; DRAFTER_EXPLICIT="1" ;;
        *) echo "Unknown --drafter '$2' (expected: xs2, full, or none)" >&2; exit 1 ;;
      esac
      shift 2
      ;;
    --no-drafter)
      DS4_DRAFTER="none"; DRAFTER_EXPLICIT="1"; shift ;;
    --ctx)
      [ $# -ge 2 ] || { echo "Missing value for --ctx" >&2; exit 1; }
      if [[ "$2" =~ ^[0-9]+$ ]] && [ "$2" -gt 0 ]; then
        CTX="$2"; CTX_EXPLICIT="1"
      else
        echo "Invalid --ctx '$2' (expected positive integer token count, e.g. 131072 or 262144)" >&2
        exit 1
      fi
      shift 2
      ;;
    --port|-p)
      [ $# -ge 2 ] || { echo "Missing value for $1" >&2; exit 1; }
      if [[ "$2" =~ ^[0-9]+$ ]] && [ "$2" -ge 1 ] && [ "$2" -le 65535 ]; then
        LOCAL_PORT="$2"; PORT_EXPLICIT="1"
      else
        echo "Invalid --port '$2' (expected integer 1..65535)" >&2
        exit 1
      fi
      shift 2
      ;;
    --session|-s)
      [ $# -ge 2 ] || { echo "Missing value for $1" >&2; exit 1; }
      SESSION="$2"; SESSION_EXPLICIT="1"; shift 2
      ;;
    --bg)           TUNNEL_MODE="--bg"; TUNNEL_EXPLICIT="1"; shift ;;
    --fg)           TUNNEL_MODE="fg"; TUNNEL_EXPLICIT="1"; shift ;;
    --wait)         WAIT_FOR_GPU="1"; WAIT_EXPLICIT="1"; shift ;;
    --no-wait)      WAIT_FOR_GPU="0"; WAIT_EXPLICIT="1"; shift ;;
    --notify)       NOTIFY_ON="1"; NOTIFY_EXPLICIT="1"; shift ;;
    --no-notify)    NOTIFY_ON="0"; NOTIFY_EXPLICIT="1"; shift ;;
    --no-preset|--no-presets|--defaults)
      USE_PRESETS="0"; shift ;;
    --dry-run)      DRY_RUN="1"; shift ;;
    -h|--help)
      sed -n '2,/^set -euo pipefail$/{ /^set -euo pipefail$/d; p; }' "$0"
      exit 0
      ;;
    *)
      if [ "$ACTION_MODE" = "settings" ] && [[ "$1" != -* ]]; then
        if [ "$SETTINGS_SUBCMD" = "menu" ]; then
          case "$1" in
            show|view|list|dump) SETTINGS_SUBCMD="show" ;;
            reset|clear)         SETTINGS_SUBCMD="reset" ;;
            *) echo "Unknown settings subcommand '$1' (expected: show or reset)" >&2; exit 1 ;;
          esac
          shift
        elif [ "$SETTINGS_SUBCMD" = "reset" ] && [ -z "$SETTINGS_TARGET" ]; then
          case "$1" in
            all|global|qwen4-nvfp4|qwen4|glm53|ds41) SETTINGS_TARGET="$1" ;;
            *) echo "Unknown settings reset target '$1' (expected: all, global, qwen4-nvfp4, qwen4, glm53, or ds41)" >&2; exit 1 ;;
          esac
          shift
        else
          echo "Unexpected arg for settings: $1" >&2
          exit 1
        fi
      elif [ "$ACTION_MODE" != "launch" ] && [ "$SESSION_EXPLICIT" = "0" ] && [[ "$1" != -* ]]; then
        SESSION="$1"; SESSION_EXPLICIT="1"
        shift
      elif _q="$(normalize_qwen_quant "$1" 2>/dev/null)"; then
        MODEL_FAMILY="qwen4"; MODEL_EXPLICIT="1"
        QWEN_QUANT="$_q"; QUANT_EXPLICIT="1"
        shift
      else
        echo "Unknown arg: $1 (try ./start.sh --help)" >&2
        exit 1
      fi
      ;;
  esac
done

LOCAL_IS_TTY=0
if [ -t 1 ] && [ -z "${NO_COLOR:-}" ]; then
  LOCAL_IS_TTY=1
fi

if [ "$LOCAL_IS_TTY" -eq 1 ]; then
  C_RESET=$'\033[0m'
  C_BOLD=$'\033[1m'
  C_DIM=$'\033[2m'
  C_CYAN=$'\033[36m'
  C_GREEN=$'\033[32m'
  C_YELLOW=$'\033[33m'
  C_RED=$'\033[31m'
  C_MAGENTA=$'\033[35m'
else
  C_RESET=""
  C_BOLD=""
  C_DIM=""
  C_CYAN=""
  C_GREEN=""
  C_YELLOW=""
  C_RED=""
  C_MAGENTA=""
fi

# ---------------------------------------------------------------------------
# 0. Settings & Per-Model Presets (~/.config/colab-serve/settings.json)
# ---------------------------------------------------------------------------
settings_display_path() {
  local tilde='~'
  case "$CONFIG_FILE" in
    "$HOME"/*) printf '%s/%s' "$tilde" "${CONFIG_FILE#"$HOME"/}" ;;
    *)         printf '%s' "$CONFIG_FILE" ;;
  esac
}

settings_load_kv() {
  local section="$1"
  local family="${2:-}"
  [ -f "$CONFIG_FILE" ] || return 0
  command -v python3 >/dev/null 2>&1 || return 0

  local out="" rc=0
  out="$(python3 - "$CONFIG_FILE" "$section" "$family" <<'PY'
import json, re, sys

path, section, family = sys.argv[1], sys.argv[2], sys.argv[3]
try:
    with open(path, "r", encoding="utf-8") as fh:
        data = json.load(fh)
    if not isinstance(data, dict):
        raise ValueError("root must be a JSON object")
except FileNotFoundError:
    sys.exit(0)
except Exception as exc:
    sys.stderr.write(f"invalid settings JSON ({path}): {exc}\n")
    sys.exit(3)

def emit(k, v):
    s = str(v).replace("\r", "").replace("\n", "").strip()
    if s != "":
        print(f"{k}={s}")

def as_bool(v):
    if isinstance(v, bool):
        return "1" if v else "0"
    if isinstance(v, (int, str)) and str(v).lower() in ("1", "true", "yes", "on"):
        return "1"
    if isinstance(v, (int, str)) and str(v).lower() in ("0", "false", "no", "off"):
        return "0"
    return None

if section == "global":
    g = data.get("global")
    if not isinstance(g, dict):
        sys.exit(0)
    emitted = False
    dm = g.get("default_model")
    if dm in ("qwen4-nvfp4", "qwen4", "glm53", "ds41"):
        emit("default_model", dm); emitted = True
    port = g.get("port")
    if isinstance(port, int) and not isinstance(port, bool) and 1 <= port <= 65535:
        emit("port", port); emitted = True
    sess = g.get("session")
    if isinstance(sess, str) and re.fullmatch(r"[A-Za-z0-9._-]{1,64}", sess):
        emit("session", sess); emitted = True
    tm = g.get("tunnel_mode")
    if tm in ("fg", "bg", "--bg"):
        emit("tunnel_mode", "--bg" if tm in ("bg", "--bg") else "fg"); emitted = True
    for key in ("notify", "wait_for_gpu", "bench"):
        if key in g:
            b = as_bool(g[key])
            if b is not None:
                emit(key, b); emitted = True
    bc = g.get("bench_concur")
    if isinstance(bc, int) and not isinstance(bc, bool) and 0 <= bc <= 32:
        emit("bench_concur", bc); emitted = True
    go = g.get("gpu_order")
    if isinstance(go, str):
        toks = [t.upper() for t in go.split() if t.upper() in ("G4", "H100", "A100")]
        if toks:
            emit("gpu_order", " ".join(toks)); emitted = True
    if emitted:
        emit("loaded", "1")
elif section == "model":
    models = data.get("models")
    if not isinstance(models, dict):
        sys.exit(0)
    m = models.get(family)
    if not isinstance(m, dict) or not m:
        sys.exit(0)
    emit("has_preset", "1")
    ctx = m.get("ctx")
    if isinstance(ctx, int) and not isinstance(ctx, bool) and ctx > 0:
        emit("ctx", ctx)
    gpu = m.get("gpu")
    if isinstance(gpu, str):
        gl = gpu.lower()
        gmap = {"auto": "auto", "g4": "G4", "h100": "H100", "a100": "A100"}
        if gl in gmap:
            emit("gpu", gmap[gl])
    prof = m.get("profile")
    if isinstance(prof, str) and prof in ("agents", "speed", "concur", "single", "prefill-fast"):
        emit("profile", prof)
    eng = m.get("engine")
    if isinstance(eng, str) and eng in ("v3", "stock", "prebuilt", "source"):
        emit("engine", eng)
    par = m.get("parallel")
    if isinstance(par, int) and not isinstance(par, bool) and 1 <= par <= 8:
        emit("parallel", par)
    kv = m.get("kv")
    if isinstance(kv, str) and kv in ("auto", "bf16", "fp8_e4m3", "fp8_e5m2", "int8", "k8v4", "q8_0", "f16"):
        emit("kv", kv)
    if family == "qwen4-nvfp4":
        spec = m.get("spec")
        if spec in ("dflash", "nextn", "none"):
            emit("spec", spec)
        moe = m.get("moe_backend")
        if moe in ("auto", "marlin", "flashinfer_cutlass"):
            emit("moe_backend", moe)
        hc = m.get("hicache_gb")
        if hc == "auto":
            emit("hicache_gb", "auto")
        elif isinstance(hc, int) and not isinstance(hc, bool) and 0 <= hc <= 512:
            emit("hicache_gb", hc)
        elif isinstance(hc, str) and hc.isdigit() and 0 <= int(hc) <= 512:
            emit("hicache_gb", int(hc))
    elif family == "qwen4":
        q = m.get("quant")
        if q in ("q8_0", "q6_k", "q5_k_m", "q4_k_m", "iq4_xs", "iq3_s", "iq2_xs", "iq2_xxs"):
            emit("quant", q)
        r = m.get("reasoning")
        if r in ("auto", "on", "off"):
            emit("reasoning", r)
        for bk in ("vision", "mtp"):
            if bk in m:
                b = as_bool(m[bk])
                if b is not None:
                    emit(bk, b)
    elif family == "glm53":
        tier = str(m.get("tier") or "")
        tier_map = {"2.51": "2.51", "2.60": "2.51", "3.05": "3.05", "3.10": "3.05", "4.05": "4.05", "4.10": "4.05"}
        if tier in tier_map:
            emit("tier", tier_map[tier])
        var = m.get("variant")
        if isinstance(var, str):
            vl = var.lower()
            vmap = {
                "stock": "stock",
                "sc": "stock",
                "self-calibrated": "stock",
                "turboderp": "stock",
                "uncensored": "uncensored",
                "abliterated": "uncensored",
                "mikeroz": "uncensored",
            }
            if vl in vmap:
                emit("variant", vmap[vl])
    elif family == "ds41":
        dr = m.get("drafter")
        if dr in ("xs2", "full", "none"):
            emit("drafter", dr)
PY
)" || rc=$?

  if [ "$rc" -eq 3 ]; then
    if [ "$SETTINGS_CORRUPT_WARNED" = "0" ]; then
      printf '  %s!%s Warning: ignoring corrupt settings file %s (using built-in defaults)\n' \
        "$C_YELLOW" "$C_RESET" "$(settings_display_path)" >&2
      SETTINGS_CORRUPT_WARNED="1"
    fi
    return 0
  fi
  [ -n "$out" ] && printf '%s\n' "$out"
  return 0
}

settings_has_model_preset() {
  local family="$1"
  local kv
  kv="$(settings_load_kv model "$family")"
  grep -q '^has_preset=1$' <<<"$kv"
}

settings_fmt_ctx_short() {
  case "${1:-}" in
    65536)   printf '64K' ;;
    131072)  printf '131K' ;;
    262144)  printf '262K' ;;
    524288)  printf '524K' ;;
    1048576) printf '1M' ;;
    *)       printf '%s' "${1:-131K}" ;;
  esac
}

settings_model_summary() {
  local family="$1"
  local mode="${2:-saved}"
  if [ "$mode" = "effective" ]; then
    case "$family" in
      qwen4-nvfp4)
        local _p="${MODEL_PROFILE:-speed}"
        local _hc="hicache=off"
        if [ "$QWEN_NVFP4_HICACHE_GB" = "auto" ]; then
          _hc="hicache=auto"
        elif [ "${QWEN_NVFP4_HICACHE_GB:-0}" != "0" ]; then
          _hc="hicache=${QWEN_NVFP4_HICACHE_GB}GiB"
        fi
        printf 'G4 Blackwell · %s · %s ctx · %s · %s KV · %s' \
          "$_p" "$(settings_fmt_ctx_short "$CTX")" "$QWEN_NVFP4_SPEC" "$QWEN_NVFP4_KV" "$_hc"
        ;;
      qwen4)
        local _p="${MODEL_PROFILE:-speed}" _v="vision=on" _m="mtp=on"
        [ "$QWEN_VISION" = "0" ] && _v="vision=off"
        [ "$QWEN_MTP" = "0" ] && _m="mtp=off"
        printf '%s GPU · %s · %s ctx · %s · %s · %s · %s KV' \
          "${GPU_PREF:-auto}" "$QWEN_QUANT" "$(settings_fmt_ctx_short "$CTX")" "$_p" "$_v" "$_m" "$QWEN_KV"
        ;;
      glm53)
        local _v="${GLM_VARIANT:-stock}" _p="${MODEL_PROFILE:-agents}" _e="${MODEL_ENGINE:-v3}"
        local _par="$PARALLEL"
        if [ -z "$_par" ]; then
          case "$_p" in
            agents) _par="4" ;;
            concur) _par="8" ;;
            *)      _par="1" ;;
          esac
        fi
        local _t_lbl="$GLM_TIER"
        if [ "$_v" = "stock" ]; then
          case "$GLM_TIER" in
            2.51) _t_lbl="sc_2.60" ;;
            3.05) _t_lbl="sc_3.10" ;;
            4.05) _t_lbl="sc_4.10" ;;
          esac
        fi
        printf '%s GPU · %s · %s bpw · %s ctx · %s (%s slots) · %s · kv=%s' \
          "${GPU_PREF:-G4}" "$_v" "$_t_lbl" "$(settings_fmt_ctx_short "$CTX")" "$_p" "$_par" "$_e" "$GLM_KV"
        ;;
      ds41)
        local _p="${MODEL_PROFILE:-single}"
        printf '%s GPU · Mix-128G · drafter=%s · %s ctx · %s' \
          "${GPU_PREF:-G4}" "$DS4_DRAFTER" "$(settings_fmt_ctx_short "$CTX")" "$_p"
        ;;
    esac
    return 0
  fi

  # Summarize saved preset (from file) cleanly in a subshell
  (
    USE_PRESETS="1"
    init_model_defaults "$family" "force"
    apply_model_preset "$family" "force"
    settings_model_summary "$family" "effective"
  )
}

settings_global_summary() {
  (
    USE_PRESETS="1"
    apply_global_settings "force"
    local _dm="${DEFAULT_MODEL_SAVED:-qwen4-nvfp4}"
    local _tm="fg"
    [ "$TUNNEL_MODE" = "--bg" ] && _tm="bg"
    local _nf="on"; [ "$NOTIFY_ON" = "0" ] && _nf="off"
    local _wt="on"; [ "$WAIT_FOR_GPU" = "0" ] && _wt="off"
    local _bn="off"
    if [ "$BENCH_ON" = "1" ]; then
      if [ "$BENCH_CONCUR" -gt 1 ]; then
        _bn="on(x${BENCH_CONCUR})"
      else
        _bn="on"
      fi
    fi
    printf 'default=%s · port=%s · session=%s · tunnel=%s · notify=%s · wait=%s · bench=%s' \
      "$_dm" "$LOCAL_PORT" "$SESSION" "$_tm" "$_nf" "$_wt" "$_bn"
  )
}

apply_global_settings() {
  local force="${1:-}"
  GLOBAL_SETTINGS_LOADED="0"
  DEFAULT_MODEL_SAVED=""

  if [ "$force" = "force" ] || [ "$PORT_EXPLICIT" = "0" ]; then LOCAL_PORT="18100"; fi
  if [ "$force" = "force" ] || [ "$SESSION_EXPLICIT" = "0" ]; then SESSION="colab-g4"; fi
  if [ "$force" = "force" ] || [ "$TUNNEL_EXPLICIT" = "0" ]; then TUNNEL_MODE="fg"; fi
  if [ "$force" = "force" ] || [ "$WAIT_EXPLICIT" = "0" ]; then WAIT_FOR_GPU="1"; fi
  if [ "$force" = "force" ] || { [ "$NOTIFY_EXPLICIT" = "0" ] && [ "$ENV_NOTIFY_SET" = "0" ]; }; then
    NOTIFY_ON="${COLAB_NOTIFY:-1}"
    [ "$force" = "force" ] && NOTIFY_ON="1"
  fi
  if [ "$force" = "force" ] || [ "$BENCH_EXPLICIT" = "0" ]; then BENCH_ON="0"; fi
  if [ "$force" = "force" ] || [ "$BENCH_CONCUR_EXPLICIT" = "0" ]; then BENCH_CONCUR="0"; fi
  if [ "$force" = "force" ] || [ "$ENV_GPU_ORDER_SET" = "0" ]; then
    [ "$force" = "force" ] && COLAB_GPU_ORDER="G4 H100"
  fi

  if [ "$USE_PRESETS" != "1" ] && [ "$force" != "force" ]; then
    return 0
  fi

  local kv _k _v
  kv="$(settings_load_kv global)"
  [ -n "$kv" ] || return 0

  while IFS='=' read -r _k _v; do
    [ -n "$_k" ] || continue
    case "$_k" in
      loaded) GLOBAL_SETTINGS_LOADED="1" ;;
      default_model) DEFAULT_MODEL_SAVED="$_v" ;;
      port)
        if [ "$force" = "force" ] || [ "$PORT_EXPLICIT" = "0" ]; then LOCAL_PORT="$_v"; fi
        ;;
      session)
        if [ "$force" = "force" ] || [ "$SESSION_EXPLICIT" = "0" ]; then SESSION="$_v"; fi
        ;;
      tunnel_mode)
        if [ "$force" = "force" ] || [ "$TUNNEL_EXPLICIT" = "0" ]; then TUNNEL_MODE="$_v"; fi
        ;;
      notify)
        if [ "$force" = "force" ] || { [ "$NOTIFY_EXPLICIT" = "0" ] && [ "$ENV_NOTIFY_SET" = "0" ]; }; then
          NOTIFY_ON="$_v"
        fi
        ;;
      wait_for_gpu)
        if [ "$force" = "force" ] || [ "$WAIT_EXPLICIT" = "0" ]; then WAIT_FOR_GPU="$_v"; fi
        ;;
      bench)
        if [ "$force" = "force" ] || [ "$BENCH_EXPLICIT" = "0" ]; then BENCH_ON="$_v"; fi
        ;;
      bench_concur)
        if [ "$force" = "force" ] || [ "$BENCH_CONCUR_EXPLICIT" = "0" ]; then BENCH_CONCUR="$_v"; fi
        ;;
      gpu_order)
        if [ "$force" = "force" ] || [ "$ENV_GPU_ORDER_SET" = "0" ]; then
          COLAB_GPU_ORDER="$_v"
        fi
        ;;
    esac
  done <<< "$kv"
}

init_model_defaults() {
  local family="$1"
  local force="${2:-}"

  if [ "$force" = "force" ] || [ "$PROFILE_EXPLICIT" = "0" ]; then MODEL_PROFILE=""; fi
  if [ "$force" = "force" ] || [ "$ENGINE_EXPLICIT" = "0" ]; then MODEL_ENGINE=""; fi
  if [ "$force" = "force" ] || [ "$PARALLEL_EXPLICIT" = "0" ]; then PARALLEL=""; fi
  if [ "$force" = "force" ] || [ "$KV_EXPLICIT" = "0" ]; then
    KV_ARG=""
    QWEN_NVFP4_KV="bf16"
    QWEN_KV="q8_0"
    GLM_KV="auto"
  fi
  if [ "$force" = "force" ] || [ "$MOE_EXPLICIT" = "0" ]; then QWEN_NVFP4_MOE="auto"; fi
  if [ "$force" = "force" ] || [ "$SPEC_EXPLICIT" = "0" ]; then QWEN_NVFP4_SPEC="dflash"; fi
  if [ "$force" = "force" ] || [ "$HICACHE_EXPLICIT" = "0" ]; then QWEN_NVFP4_HICACHE_GB="0"; fi
  if [ "$force" = "force" ] || [ "$QUANT_EXPLICIT" = "0" ]; then QWEN_QUANT="q8_0"; fi
  if [ "$force" = "force" ] || [ "$REASONING_EXPLICIT" = "0" ]; then QWEN_REASONING="auto"; fi
  if [ "$force" = "force" ] || [ "$VISION_EXPLICIT" = "0" ]; then QWEN_VISION="1"; fi
  if [ "$force" = "force" ] || [ "$MTP_EXPLICIT" = "0" ]; then QWEN_MTP="1"; fi
  if [ "$force" = "force" ] || [ "$GLM_TIER_EXPLICIT" = "0" ]; then GLM_TIER="3.05"; fi
  if [ "$force" = "force" ] || [ "$GLM_VARIANT_EXPLICIT" = "0" ]; then GLM_VARIANT="stock"; fi
  if [ "$force" = "force" ] || [ "$DRAFTER_EXPLICIT" = "0" ]; then DS4_DRAFTER="xs2"; fi

  if [ "$force" = "force" ] || [ "$CTX_EXPLICIT" = "0" ]; then
    if [ "$family" = "qwen4-nvfp4" ]; then
      CTX="262144"
    else
      CTX="131072"
    fi
  fi
  if [ "$force" = "force" ] || [ "$GPU_EXPLICIT" = "0" ]; then
    if [ "$family" = "qwen4" ]; then
      GPU_PREF="auto"
    else
      GPU_PREF="G4"
    fi
  fi
}

apply_model_preset() {
  local family="$1"
  local force="${2:-}"
  PRESET_APPLIED="0"
  if [ "$USE_PRESETS" != "1" ] && [ "$force" != "force" ]; then
    return 0
  fi

  local kv _k _v
  kv="$(settings_load_kv model "$family")"
  [ -n "$kv" ] || return 0

  while IFS='=' read -r _k _v; do
    [ -n "$_k" ] || continue
    case "$_k" in
      has_preset) PRESET_APPLIED="1" ;;
      ctx)
        if [ "$force" = "force" ] || [ "$CTX_EXPLICIT" = "0" ]; then CTX="$_v"; fi
        ;;
      gpu)
        if [ "$force" = "force" ] || [ "$GPU_EXPLICIT" = "0" ]; then GPU_PREF="$_v"; fi
        ;;
      profile)
        if [ "$force" = "force" ] || [ "$PROFILE_EXPLICIT" = "0" ]; then MODEL_PROFILE="$_v"; fi
        ;;
      engine)
        if [ "$force" = "force" ] || [ "$ENGINE_EXPLICIT" = "0" ]; then MODEL_ENGINE="$_v"; fi
        ;;
      parallel)
        if [ "$force" = "force" ] || [ "$PARALLEL_EXPLICIT" = "0" ]; then PARALLEL="$_v"; fi
        ;;
      kv)
        if [ "$force" = "force" ] || [ "$KV_EXPLICIT" = "0" ]; then
          KV_ARG="$_v"
          case "$family" in
            qwen4-nvfp4) QWEN_NVFP4_KV="$_v" ;;
            qwen4)       QWEN_KV="$_v" ;;
            glm53)       GLM_KV="$_v" ;;
          esac
        fi
        ;;
      spec)
        if [ "$force" = "force" ] || [ "$SPEC_EXPLICIT" = "0" ]; then QWEN_NVFP4_SPEC="$_v"; fi
        ;;
      moe_backend)
        if [ "$force" = "force" ] || [ "$MOE_EXPLICIT" = "0" ]; then QWEN_NVFP4_MOE="$_v"; fi
        ;;
      hicache_gb)
        if [ "$force" = "force" ] || [ "$HICACHE_EXPLICIT" = "0" ]; then QWEN_NVFP4_HICACHE_GB="$_v"; fi
        ;;
      quant)
        if [ "$force" = "force" ] || [ "$QUANT_EXPLICIT" = "0" ]; then QWEN_QUANT="$_v"; fi
        ;;
      reasoning)
        if [ "$force" = "force" ] || [ "$REASONING_EXPLICIT" = "0" ]; then QWEN_REASONING="$_v"; fi
        ;;
      vision)
        if [ "$force" = "force" ] || [ "$VISION_EXPLICIT" = "0" ]; then QWEN_VISION="$_v"; fi
        ;;
      mtp)
        if [ "$force" = "force" ] || [ "$MTP_EXPLICIT" = "0" ]; then QWEN_MTP="$_v"; fi
        ;;
      tier)
        if [ "$force" = "force" ] || [ "$GLM_TIER_EXPLICIT" = "0" ]; then GLM_TIER="$_v"; fi
        ;;
      variant)
        if [ "$force" = "force" ] || [ "$GLM_VARIANT_EXPLICIT" = "0" ]; then GLM_VARIANT="$_v"; fi
        ;;
      drafter)
        if [ "$force" = "force" ] || [ "$DRAFTER_EXPLICIT" = "0" ]; then DS4_DRAFTER="$_v"; fi
        ;;
    esac
  done <<< "$kv"
}

save_global_settings() {
  if ! command -v python3 >/dev/null 2>&1; then
    printf '  %s✗%s python3 is required to save settings.\n' "$C_RED" "$C_RESET" >&2
    return 1
  fi
  local _tm="fg"
  [ "$TUNNEL_MODE" = "--bg" ] && _tm="bg"
  python3 - "$CONFIG_FILE" \
    "${DEFAULT_MODEL_SAVED:-qwen4-nvfp4}" \
    "$LOCAL_PORT" \
    "$SESSION" \
    "$_tm" \
    "$NOTIFY_ON" \
    "$WAIT_FOR_GPU" \
    "$BENCH_ON" \
    "$BENCH_CONCUR" \
    "${COLAB_GPU_ORDER:-G4 H100}" <<'PY'
import json, os, sys, tempfile

path, def_model, port, sess, tmode, notify, wait_gpu, bench, bench_c, gpu_order = sys.argv[1:11]
data = {}
if os.path.exists(path):
    try:
        with open(path, "r", encoding="utf-8") as fh:
            loaded = json.load(fh)
        if isinstance(loaded, dict):
            data = loaded
    except Exception:
        data = {}

data["version"] = 1
data["global"] = {
    "default_model": def_model,
    "port": int(port),
    "session": sess,
    "tunnel_mode": tmode,
    "notify": notify == "1",
    "wait_for_gpu": wait_gpu == "1",
    "bench": bench == "1",
    "bench_concur": int(bench_c),
    "gpu_order": gpu_order,
}
if not isinstance(data.get("models"), dict):
    data["models"] = {}

parent = os.path.dirname(os.path.abspath(path))
os.makedirs(parent, exist_ok=True)
fd, tmp = tempfile.mkstemp(prefix=".settings-", suffix=".tmp", dir=parent)
try:
    with os.fdopen(fd, "w", encoding="utf-8") as fh:
        json.dump(data, fh, indent=2)
        fh.write("\n")
    os.chmod(tmp, 0o600)
    os.replace(tmp, path)
except Exception:
    try:
        os.unlink(tmp)
    except OSError:
        pass
    raise
PY
}

save_model_preset() {
  local family="$1"
  if ! command -v python3 >/dev/null 2>&1; then
    printf '  %s✗%s python3 is required to save presets.\n' "$C_RED" "$C_RESET" >&2
    return 1
  fi
  python3 - "$CONFIG_FILE" "$family" \
    "$CTX" "$GPU_PREF" "$MODEL_PROFILE" "$MODEL_ENGINE" "$PARALLEL" \
    "$QWEN_NVFP4_SPEC" "$QWEN_NVFP4_KV" "$QWEN_NVFP4_MOE" "$QWEN_NVFP4_HICACHE_GB" \
    "$QWEN_QUANT" "$QWEN_REASONING" "$QWEN_VISION" "$QWEN_MTP" "$QWEN_KV" \
    "$GLM_TIER" "$GLM_KV" "$GLM_VARIANT" "$DS4_DRAFTER" <<'PY'
import json, os, sys, tempfile

(
    path, family,
    ctx, gpu, profile, engine, parallel,
    nv_spec, nv_kv, nv_moe, nv_hc,
    q_quant, q_reas, q_vis, q_mtp, q_kv,
    glm_tier, glm_kv, glm_variant, ds4_draft,
) = sys.argv[1:21]

data = {}
if os.path.exists(path):
    try:
        with open(path, "r", encoding="utf-8") as fh:
            loaded = json.load(fh)
        if isinstance(loaded, dict):
            data = loaded
    except Exception:
        data = {}

data["version"] = 1
if not isinstance(data.get("global"), dict):
    data["global"] = {}
if not isinstance(data.get("models"), dict):
    data["models"] = {}

entry = {}
if family == "qwen4-nvfp4":
    entry = {
        "profile": profile or "speed",
        "spec": nv_spec or "dflash",
        "ctx": int(ctx),
        "kv": nv_kv or "bf16",
        "moe_backend": nv_moe or "auto",
        "hicache_gb": "auto" if nv_hc == "auto" else int(nv_hc or 0),
    }
elif family == "qwen4":
    entry = {
        "quant": q_quant or "q8_0",
        "ctx": int(ctx),
        "reasoning": q_reas or "auto",
        "vision": q_vis != "0",
        "mtp": q_mtp != "0",
        "profile": profile or "speed",
        "engine": engine or "prebuilt",
        "kv": q_kv or "q8_0",
        "gpu": gpu or "auto",
    }
    if parallel.isdigit():
        entry["parallel"] = int(parallel)
elif family == "glm53":
    entry = {
        "variant": glm_variant or "stock",
        "tier": glm_tier or "3.05",
        "ctx": int(ctx),
        "profile": profile or "agents",
        "engine": engine or "v3",
        "kv": glm_kv or "auto",
        "gpu": gpu or "G4",
    }
    if parallel.isdigit():
        entry["parallel"] = int(parallel)
elif family == "ds41":
    entry = {
        "drafter": ds4_draft or "xs2",
        "ctx": int(ctx),
        "profile": profile or "single",
        "gpu": gpu or "G4",
    }
    if parallel.isdigit():
        entry["parallel"] = int(parallel)

data["models"][family] = entry

parent = os.path.dirname(os.path.abspath(path))
os.makedirs(parent, exist_ok=True)
fd, tmp = tempfile.mkstemp(prefix=".settings-", suffix=".tmp", dir=parent)
try:
    with os.fdopen(fd, "w", encoding="utf-8") as fh:
        json.dump(data, fh, indent=2)
        fh.write("\n")
    os.chmod(tmp, 0o600)
    os.replace(tmp, path)
except Exception:
    try:
        os.unlink(tmp)
    except OSError:
        pass
    raise
PY
}

reset_settings_target() {
  local target="$1"
  if [ "$target" = "all" ]; then
    rm -f "$CONFIG_FILE"
    printf '  %s✓%s Reset all settings & presets (%s removed).\n' "$C_GREEN" "$C_RESET" "$(settings_display_path)"
    return 0
  fi
  if [ ! -f "$CONFIG_FILE" ]; then
    printf '  %s·%s No saved settings file found (%s); already on built-in defaults.\n' "$C_DIM" "$C_RESET" "$(settings_display_path)"
    return 0
  fi
  python3 - "$CONFIG_FILE" "$target" <<'PY'
import json, os, sys, tempfile

path, target = sys.argv[1], sys.argv[2]
try:
    with open(path, "r", encoding="utf-8") as fh:
        data = json.load(fh)
    if not isinstance(data, dict):
        data = {}
except Exception:
    os.unlink(path)
    sys.exit(0)

if target == "global":
    data.pop("global", None)
elif isinstance(data.get("models"), dict):
    data["models"].pop(target, None)

has_global = isinstance(data.get("global"), dict) and len(data["global"]) > 0
has_models = isinstance(data.get("models"), dict) and len(data["models"]) > 0
if not has_global and not has_models:
    os.unlink(path)
    sys.exit(0)

parent = os.path.dirname(os.path.abspath(path))
fd, tmp = tempfile.mkstemp(prefix=".settings-", suffix=".tmp", dir=parent)
try:
    with os.fdopen(fd, "w", encoding="utf-8") as fh:
        json.dump(data, fh, indent=2)
        fh.write("\n")
    os.chmod(tmp, 0o600)
    os.replace(tmp, path)
except Exception:
    try:
        os.unlink(tmp)
    except OSError:
        pass
    raise
PY
  printf '  %s✓%s Reset %s preset to built-in defaults.\n' "$C_GREEN" "$C_RESET" "$target"
}

show_settings_json() {
  printf '\n  %sConfig File:%s %s\n' "$C_DIM" "$C_RESET" "$(settings_display_path)"
  if [ ! -f "$CONFIG_FILE" ]; then
    printf '  %s(no settings saved yet — using built-in defaults)%s\n\n' "$C_DIM" "$C_RESET"
    return 0
  fi
  printf '\n'
  cat "$CONFIG_FILE"
  printf '\n'
}

apply_global_settings

# ---------------------------------------------------------------------------
# 1. Always show Google Colab account email & compute-unit balance first
# ---------------------------------------------------------------------------
COLAB_CLI_OK=0
if command -v "$COLAB_BIN" >/dev/null 2>&1 || [ -x "$COLAB_BIN" ]; then
  COLAB_CLI_OK=1
fi

CACHED_USAGE_OUT=""
CACHED_SESSIONS_OUT=""
ACTIVE_SESSIONS=()
ACTIVE_SESSION_GPUS=()
ACTIVE_SESSION_LINES=()
PICKED_SESSION=""

show_account_banner() {
  local tmp_whoami tmp_usage tmp_sessions
  local email="" balance="" rate="" assignments="" sessions_out=""
  local g4_hours="" h100_hours=""

  ACTIVE_SESSIONS=()
  ACTIVE_SESSION_GPUS=()
  ACTIVE_SESSION_LINES=()

  if [ "$COLAB_CLI_OK" -ne 1 ]; then
    printf '\n'
    printf '%s╭──────────────────────────────────────────────────────────────────────╮%s\n' "$C_YELLOW" "$C_RESET"
    printf '%s│%s  %sGoogle Colab Account · CLI Not Found%s                                %s│%s\n' \
      "$C_YELLOW" "$C_RESET" "$C_BOLD" "$C_RESET" "$C_YELLOW" "$C_RESET"
    printf '%s╰──────────────────────────────────────────────────────────────────────╯%s\n' "$C_YELLOW" "$C_RESET"
    printf '  %s!%s colab CLI not found at %s (install google-colab-cli or set COLAB_BIN)\n' \
      "$C_YELLOW" "$C_RESET" "$COLAB_BIN"
    return 0
  fi

  tmp_whoami="$(mktemp)"
  tmp_usage="$(mktemp)"
  tmp_sessions="$(mktemp)"

  "$COLAB_BIN" whoami > "$tmp_whoami" 2>&1 &
  local pid_w=$!
  "$COLAB_BIN" usage > "$tmp_usage" 2>&1 &
  local pid_u=$!
  "$COLAB_BIN" sessions > "$tmp_sessions" 2>&1 &
  local pid_s=$!

  if [ "$LOCAL_IS_TTY" -eq 1 ]; then
    local frames=('⠋' '⠙' '⠹' '⠸' '⠼' '⠴' '⠦' '⠧' '⠇' '⠏')
    local idx=0
    while kill -0 "$pid_w" 2>/dev/null || kill -0 "$pid_u" 2>/dev/null || kill -0 "$pid_s" 2>/dev/null; do
      printf '\r\033[K  %s%s%s Fetching Colab account & compute units...' "$C_CYAN" "${frames[$idx]}" "$C_RESET"
      idx=$(( (idx + 1) % ${#frames[@]} ))
      sleep 0.12
    done
    printf '\r\033[K'
  fi

  wait "$pid_w" 2>/dev/null || true
  wait "$pid_u" 2>/dev/null || true
  wait "$pid_s" 2>/dev/null || true

  email="$(sed -nE 's/^[[:space:]]*Email:[[:space:]]*(.+)$/\1/p' "$tmp_whoami" | head -n 1 | tr -d '\r')"
  CACHED_USAGE_OUT="$(cat "$tmp_usage" 2>/dev/null || true)"
  balance="$(sed -nE 's/^[[:space:]]*Current balance:[[:space:]]*([0-9]+(\.[0-9]+)?).*/\1/p' <<<"$CACHED_USAGE_OUT" | head -n 1 | tr -d '\r')"
  rate="$(sed -nE 's/^[[:space:]]*Usage rate:[[:space:]]*(.+)$/\1/p' <<<"$CACHED_USAGE_OUT" | head -n 1 | tr -d '\r')"
  assignments="$(sed -nE 's/^[[:space:]]*Active assignments:[[:space:]]*([0-9]+).*/\1/p' <<<"$CACHED_USAGE_OUT" | head -n 1 | tr -d '\r')"
  sessions_out="$(cat "$tmp_sessions" 2>/dev/null || true)"
  CACHED_SESSIONS_OUT="$sessions_out"

  rm -f "$tmp_whoami" "$tmp_usage" "$tmp_sessions"

  if [ -n "$balance" ]; then
    g4_hours="$(awk -v b="$balance" 'BEGIN { printf "%.1f", b / 12.35 }')"
    h100_hours="$(awk -v b="$balance" 'BEGIN { printf "%.1f", b / 18.05 }')"
  fi

  printf '\n'
  printf '%s╭──────────────────────────────────────────────────────────────────────╮%s\n' "$C_MAGENTA" "$C_RESET"
  printf '%s│%s  %sGoogle Colab Account · Credits & Status%s                             %s│%s\n' \
    "$C_MAGENTA" "$C_RESET" "$C_BOLD" "$C_RESET" "$C_MAGENTA" "$C_RESET"
  printf '%s╰──────────────────────────────────────────────────────────────────────╯%s\n' "$C_MAGENTA" "$C_RESET"

  if [ -n "$email" ]; then
    printf '  %s%-15s%s %s%s%s\n' "$C_DIM" "Account Email" "$C_RESET" "$C_BOLD" "$email" "$C_RESET"
  else
    printf '  %s%-15s%s %s(unavailable — run colab whoami to check auth)%s\n' "$C_DIM" "Account Email" "$C_RESET" "$C_YELLOW" "$C_RESET"
  fi

  if [ -n "$balance" ]; then
    printf '  %s%-15s%s %s%s CU%s %s(~%s hrs G4 · ~%s hrs H100)%s\n' \
      "$C_DIM" "Compute Units" "$C_RESET" "$C_GREEN$C_BOLD" "$balance" "$C_RESET" "$C_DIM" "$g4_hours" "$h100_hours" "$C_RESET"
  else
    printf '  %s%-15s%s %s(unavailable — run colab usage to check)%s\n' "$C_DIM" "Compute Units" "$C_RESET" "$C_YELLOW" "$C_RESET"
  fi

  if [ -n "$rate" ]; then
    local rate_color="$C_GREEN"
    case "$rate" in
      0.00/hr|0/hr) rate_color="$C_GREEN" ;;
      *)            rate_color="$C_YELLOW" ;;
    esac
    printf '  %s%-15s%s %s%s%s' "$C_DIM" "Usage Rate" "$C_RESET" "$rate_color" "$rate" "$C_RESET"
    if [ -n "$assignments" ]; then
      printf ' %s(Active assignments: %s)%s' "$C_DIM" "$assignments" "$C_RESET"
    fi
    printf '\n'
  fi

  if [ -n "$sessions_out" ] && ! grep -qiE "no active sessions|warning:|error:|traceback" <<<"$sessions_out"; then
    local active_lines sline _sname _sgpu
    active_lines="$(printf '%s\n' "$sessions_out" | sed '/^[[:space:]]*$/d')"
    if [ -n "$active_lines" ]; then
      printf '  %s%-15s%s\n' "$C_DIM" "Active VMs" "$C_RESET"
      while IFS= read -r sline; do
        printf '    %s%s%s\n' "$C_YELLOW" "$sline" "$C_RESET"
        if [[ "$sline" =~ ^[[:space:]]*\[([^]]+)\][[:space:]]+(.*)$ ]]; then
          _sname="${BASH_REMATCH[1]}"
          _sgpu="$(sed -nE 's/.*Hardware:[[:space:]]*([A-Za-z0-9]+).*/\1/p' <<<"$sline" | head -n 1)"
          ACTIVE_SESSIONS+=("$_sname")
          ACTIVE_SESSION_GPUS+=("${_sgpu:-GPU}")
          ACTIVE_SESSION_LINES+=("$sline")
        fi
      done <<< "$active_lines"
    fi
  fi
}

ensure_ssh_key() {
  if [ ! -f "$KEY" ]; then
    printf '%s[start]%s Generating ed25519 SSH key for Colab at %s ...\n' "$C_CYAN" "$C_RESET" "$KEY"
    mkdir -p "$(dirname "$KEY")"
    ssh-keygen -t ed25519 -N "" -C "colab-cli" -f "$KEY"
  fi
}

pick_active_session() {
  local action_label="${1:-connect}"
  PICKED_SESSION=""

  if [ "$COLAB_CLI_OK" -ne 1 ]; then
    printf '\n  %s✗%s colab CLI not found at %s.\n' "$C_RED" "$C_RESET" "$COLAB_BIN" >&2
    return 1
  fi

  if [ "$SESSION_EXPLICIT" = "1" ]; then
    local s
    for s in "${ACTIVE_SESSIONS[@]}"; do
      if [ "$s" = "$SESSION" ]; then
        PICKED_SESSION="$SESSION"
        return 0
      fi
    done
    local st_rc=0 st_out
    st_out="$("$COLAB_BIN" status -s "$SESSION" 2>&1)" || st_rc=$?
    if [ "$st_rc" -eq 0 ] && ! grep -qiE "not found|no active sessions|does not exist" <<<"$st_out"; then
      PICKED_SESSION="$SESSION"
      return 0
    fi
    printf '\n  %s✗%s Active Colab VM '\''%s'\'' was not found (not auto-creating a new billable VM).\n' \
      "$C_YELLOW" "$C_RESET" "$SESSION" >&2
    return 1
  fi

  if [ "${#ACTIVE_SESSIONS[@]}" -eq 0 ]; then
    printf '\n  %s!%s No active Colab VMs to %s.\n' "$C_YELLOW" "$C_RESET" "$action_label" >&2
    return 1
  fi

  if [ "${#ACTIVE_SESSIONS[@]}" -eq 1 ]; then
    PICKED_SESSION="${ACTIVE_SESSIONS[0]}"
    return 0
  fi

  if [ ! -t 0 ]; then
    printf '\n  %s!%s Multiple active Colab VMs found. Specify one with --session <name>:\n' "$C_YELLOW" "$C_RESET" >&2
    local line
    for line in "${ACTIVE_SESSION_LINES[@]}"; do
      printf '    %s\n' "$line" >&2
    done
    return 1
  fi

  printf '\n  %sSelect Active VM (%s)%s\n' "$C_BOLD" "$action_label" "$C_RESET"
  local i
  for i in "${!ACTIVE_SESSIONS[@]}"; do
    printf '    %s%d)%s %s\n' "$C_CYAN" "$((i + 1))" "$C_RESET" "${ACTIVE_SESSION_LINES[$i]}"
  done
  printf '\n'
  local vchoice=""
  while true; do
    prompt_read "  ${C_BOLD}VM [1-${#ACTIVE_SESSIONS[@]}, default 1, q to cancel]:${C_RESET} " vchoice
    vchoice="${vchoice:-1}"
    case "$vchoice" in
      q|Q|cancel) return 1 ;;
    esac
    if [[ "$vchoice" =~ ^[0-9]+$ ]] && [ "$vchoice" -ge 1 ] && [ "$vchoice" -le "${#ACTIVE_SESSIONS[@]}" ]; then
      PICKED_SESSION="${ACTIVE_SESSIONS[$((vchoice - 1))]}"
      return 0
    fi
    local s
    for s in "${ACTIVE_SESSIONS[@]}"; do
      if [ "$vchoice" = "$s" ]; then
        PICKED_SESSION="$s"
        return 0
      fi
    done
    printf '  %sInvalid choice.%s Enter 1-%d or session name.\n' "$C_YELLOW" "$C_RESET" "${#ACTIVE_SESSIONS[@]}"
  done
}

enter_active_vm() {
  local mode="${1:-exec}"
  pick_active_session "enter shell" || return 1
  local ctrl_sock="/tmp/colab-ssh-${PICKED_SESSION}.sock"
  local ssh_args=(ssh -s "$PICKED_SESSION" -i "$KEY")
  [ "$SSH_FORCE" = "1" ] && ssh_args+=(--force)
  if [ "$DRY_RUN" = "1" ]; then
    if [ "$SSH_FORCE" != "1" ] && [ -S "$ctrl_sock" ] && ssh -S "$ctrl_sock" -O check root@colab >/dev/null 2>&1; then
      printf '\n  %s[dry-run]%s Would open multiplexed SSH shell via active tunnel: ssh -S %s -t root@colab\n\n' "$C_CYAN" "$C_RESET" "$ctrl_sock"
    else
      printf '\n  %s[dry-run]%s Would open SSH shell: %s %s\n\n' "$C_CYAN" "$C_RESET" "$COLAB_BIN" "${ssh_args[*]}"
    fi
    exit 0
  fi
  if [ "$SSH_FORCE" != "1" ] && [ -S "$ctrl_sock" ] && ssh -S "$ctrl_sock" -O check root@colab >/dev/null 2>&1; then
    printf '\n  %s▸%s Entering %s%s%s via active tunnel SSH socket %s(zero HTTP 429; tunnel & agents stay online)%s...\n\n' \
      "$C_CYAN" "$C_RESET" "$C_BOLD" "$PICKED_SESSION" "$C_RESET" "$C_DIM" "$C_RESET"
    if [ "$mode" = "exec" ]; then
      exec ssh -S "$ctrl_sock" -t root@colab 'cd /content && exec bash -l'
    fi
    ssh -S "$ctrl_sock" -t root@colab 'cd /content && exec bash -l' || true
    show_account_banner
    return 0
  fi
  ensure_ssh_key
  printf '\n  %s▸%s Entering active Colab VM %s%s%s %s(type '\''exit'\'' to disconnect; VM stays running)%s...\n\n' \
    "$C_CYAN" "$C_RESET" "$C_BOLD" "$PICKED_SESSION" "$C_RESET" "$C_DIM" "$C_RESET"
  if [ "$mode" = "exec" ]; then
    exec "$COLAB_BIN" "${ssh_args[@]}"
  fi
  "$COLAB_BIN" "${ssh_args[@]}" || true
  show_account_banner
}

tunnel_active_vm() {
  pick_active_session "connect API tunnel" || return 1
  local t_args=("$PICKED_SESSION" "$LOCAL_PORT" "$TUNNEL_MODE")
  if [ "$BENCH_ON" = "1" ]; then
    t_args+=(--bench)
    [ "$BENCH_CONCUR" -gt 1 ] && t_args+=(--bench-concur "$BENCH_CONCUR")
  fi
  if [ "$DRY_RUN" = "1" ]; then
    printf '\n  %s[dry-run]%s Would open API tunnel: %s/tunnel.sh %s\n\n' "$C_CYAN" "$C_RESET" "$SCRIPT_DIR" "${t_args[*]}"
    exit 0
  fi
  exec "${SCRIPT_DIR}/tunnel.sh" "${t_args[@]}"
}

stop_active_vm() {
  local confirm="${1:-0}"
  pick_active_session "stop" || return 1
  if [ "$DRY_RUN" = "1" ]; then
    printf '\n  %s[dry-run]%s Would stop VM: %s/stop.sh %s %s\n\n' "$C_CYAN" "$C_RESET" "$SCRIPT_DIR" "$PICKED_SESSION" "$LOCAL_PORT"
    exit 0
  fi
  if [ "$confirm" = "1" ]; then
    local reply=""
    prompt_read "  ${C_YELLOW}Stop ${PICKED_SESSION} and end Colab billing? [y/N]:${C_RESET} " reply
    case "$reply" in
      y|Y|yes|YES) ;;
      *) printf '  Cancelled.\n'; return 0 ;;
    esac
    "${SCRIPT_DIR}/stop.sh" "$PICKED_SESSION" "$LOCAL_PORT" || true
    show_account_banner
    return 0
  fi
  exec "${SCRIPT_DIR}/stop.sh" "$PICKED_SESSION" "$LOCAL_PORT"
}

switch_colab_account() {
  printf '\n  %s▸%s Clearing saved Colab OAuth credentials...\n' "$C_YELLOW" "$C_RESET"
  if [ "$(uname -s)" = "Darwin" ] && command -v security >/dev/null 2>&1; then
    security delete-generic-password -s "google-colab-cli" -a "oauth_token" >/dev/null 2>&1 || true
  else
    python3 -c 'import keyring; keyring.delete_password("google-colab-cli", "oauth_token")' >/dev/null 2>&1 || true
  fi
  rm -f "$HOME/.config/colab-cli/token.json" "$HOME/.config/colab-cli/sessions.json"
  printf '  %s▸%s Starting Google OAuth login...\n' "$C_CYAN" "$C_RESET"
  "$COLAB_BIN" whoami || true
  show_account_banner
}

# ---------------------------------------------------------------------------
# 2. Interactive Model & GPU Selector (when no model arg given or --menu)
# ---------------------------------------------------------------------------
prompt_read() {
  local prompt_str="$1"
  local __var="$2"
  local reply=""
  printf '%s' "$prompt_str"
  if ! IFS= read -r reply; then
    printf '\nCancelled.\n'
    exit 0
  fi
  printf -v "$__var" '%s' "$reply"
}

prompt_model_options() {
  local family="$1"
  local mode="${2:-launch}"
  local ask_all="0"
  [ "$mode" = "settings" ] && ask_all="1"

  if [ "$family" = "qwen4" ]; then
    if [ "$ask_all" = "1" ] || [ "$QUANT_EXPLICIT" = "0" ]; then
      printf '\n  %sQwen4-35B-A3B Uncensored Quantization%s %s(all fit 100%% in G4 96 GB & H100 80 GB)%s\n' \
        "$C_BOLD" "$C_RESET" "$C_DIM" "$C_RESET"
      printf '    %s1)%s %-10s %s60.0 GB (2 parts) · 91.60%% top-1 · Highest fidelity%s\n' "$C_CYAN" "$C_RESET" "Q8_0" "$C_DIM" "$C_RESET"
      printf '    %s2)%s %-10s %s54.1 GB (2 parts) · 91.54%% top-1 · Near-lossless%s\n' "$C_CYAN" "$C_RESET" "AD-Q6_K" "$C_DIM" "$C_RESET"
      printf '    %s3)%s %-10s %s43.7 GB (1 file)  · 91.26%% top-1 · Balanced high quality%s\n' "$C_CYAN" "$C_RESET" "AD-Q5_K_M" "$C_DIM" "$C_RESET"
      printf '    %s4)%s %-10s %s38.6 GB (1 file)  · 90.52%% top-1 · Fast download%s\n' "$C_CYAN" "$C_RESET" "AD-Q4_K_M" "$C_DIM" "$C_RESET"
      printf '    %s5)%s %-10s %s35.4 GB (1 file)  · 89.97%% top-1 · Compact 4-bit%s\n' "$C_CYAN" "$C_RESET" "AD-IQ4_XS" "$C_DIM" "$C_RESET"
      printf '    %s6)%s %-10s %s31.1 GB (1 file)  · 88.00%% top-1 · Compact 3-bit%s\n' "$C_CYAN" "$C_RESET" "AD-IQ3_S" "$C_DIM" "$C_RESET"
      printf '    %s7)%s %-10s %s24.2 GB (1 file)  · 79.62%% top-1 · 0/20 EN & XSTest refusals%s\n' "$C_CYAN" "$C_RESET" "AD-IQ2_XS" "$C_DIM" "$C_RESET"
      printf '    %s8)%s %-10s %s23.1 GB (1 file)  · 76.79%% top-1 · Smallest%s\n\n' "$C_CYAN" "$C_RESET" "AD-IQ2_XXS" "$C_DIM" "$C_RESET"

      local qdef="1"
      case "$QWEN_QUANT" in
        q8_0) qdef="1" ;; q6_k) qdef="2" ;; q5_k_m) qdef="3" ;; q4_k_m) qdef="4" ;;
        iq4_xs) qdef="5" ;; iq3_s) qdef="6" ;; iq2_xs) qdef="7" ;; iq2_xxs) qdef="8" ;;
      esac
      local qchoice=""
      while true; do
        prompt_read "  ${C_BOLD}Quant [1-8, default ${qdef} (${QWEN_QUANT})]:${C_RESET} " qchoice
        qchoice="${qchoice:-$qdef}"
        case "$qchoice" in
          1) QWEN_QUANT="q8_0"; break ;;
          2) QWEN_QUANT="q6_k"; break ;;
          3) QWEN_QUANT="q5_k_m"; break ;;
          4) QWEN_QUANT="q4_k_m"; break ;;
          5) QWEN_QUANT="iq4_xs"; break ;;
          6) QWEN_QUANT="iq3_s"; break ;;
          7) QWEN_QUANT="iq2_xs"; break ;;
          8) QWEN_QUANT="iq2_xxs"; break ;;
          *)
            if _q="$(normalize_qwen_quant "$qchoice" 2>/dev/null)"; then
              QWEN_QUANT="$_q"; break
            fi
            printf '  %sInvalid choice.%s Enter 1-8.\n' "$C_YELLOW" "$C_RESET"
            ;;
        esac
      done
    fi

    if [ "$ask_all" = "1" ] || [ "$CTX_EXPLICIT" = "0" ]; then
      local cchoice=""
      prompt_read "  ${C_BOLD}Context [1=131K, 2=262K, 3=524K, 4=64K, default $(settings_fmt_ctx_short "$CTX")]:${C_RESET} " cchoice
      if [ -n "$cchoice" ]; then
        case "$cchoice" in
          1|131k|131K|131072) CTX="131072" ;;
          2|262k|262K|262144) CTX="262144" ;;
          3|524k|524K|524288) CTX="524288" ;;
          4|64k|64K|65536)    CTX="65536" ;;
          [0-9]*)             CTX="$cchoice" ;;
        esac
      fi
    fi

    if [ "$ask_all" = "1" ] || [ "$REASONING_EXPLICIT" = "0" ]; then
      local rchoice=""
      prompt_read "  ${C_BOLD}Reasoning / Thinking [1=auto, 2=on, 3=off, default ${QWEN_REASONING}]:${C_RESET} " rchoice
      if [ -n "$rchoice" ]; then
        case "$rchoice" in
          1|auto) QWEN_REASONING="auto" ;;
          2|on)   QWEN_REASONING="on" ;;
          3|off)  QWEN_REASONING="off" ;;
        esac
      fi
    fi

    if [ "$ask_all" = "1" ] || [ "$VISION_EXPLICIT" = "0" ]; then
      local vhint="Y/n"
      [ "$QWEN_VISION" = "0" ] && vhint="y/N"
      local vchoice=""
      prompt_read "  ${C_BOLD}Vision projector mmproj BF16 (+0.9 GB) [${vhint}]:${C_RESET} " vchoice
      if [ -n "$vchoice" ]; then
        case "$vchoice" in
          n|N|no|NO|off|0) QWEN_VISION="0" ;;
          *)               QWEN_VISION="1" ;;
        esac
      fi
    fi

    if [ "$ask_all" = "1" ]; then
      local mhint="Y/n"
      [ "$QWEN_MTP" = "0" ] && mhint="y/N"
      local mchoice=""
      prompt_read "  ${C_BOLD}Built-in MTP speculative decoding [${mhint}]:${C_RESET} " mchoice
      if [ -n "$mchoice" ]; then
        case "$mchoice" in
          n|N|no|NO|off|0) QWEN_MTP="0" ;;
          *)               QWEN_MTP="1" ;;
        esac
      fi

      local pdef="${MODEL_PROFILE:-speed}"
      local pchoice=""
      prompt_read "  ${C_BOLD}Profile [1=speed (4 slots), 2=concur (8 slots), default ${pdef}]:${C_RESET} " pchoice
      if [ -n "$pchoice" ]; then
        case "$pchoice" in
          2|concur) MODEL_PROFILE="concur" ;;
          *)        MODEL_PROFILE="speed" ;;
        esac
      else
        MODEL_PROFILE="$pdef"
      fi

      local kchoice=""
      prompt_read "  ${C_BOLD}KV cache dtype [1=q8_0, 2=bf16, 3=f16, default ${QWEN_KV}]:${C_RESET} " kchoice
      if [ -n "$kchoice" ]; then
        case "$kchoice" in
          2|bf16) QWEN_KV="bf16"; KV_ARG="bf16" ;;
          3|f16)  QWEN_KV="f16"; KV_ARG="f16" ;;
          *)      QWEN_KV="q8_0"; KV_ARG="q8_0" ;;
        esac
      fi
    fi

  elif [ "$family" = "glm53" ]; then
    if [ "$ask_all" = "1" ] || [ "$GLM_VARIANT_EXPLICIT" = "0" ]; then
      printf '\n  %sGLM-5.3-Flash Weight Variant%s\n' "$C_BOLD" "$C_RESET"
      printf '    %s1)%s stock       %sturboderp Self-Calibrated EXL3 (recommended · higher quality)%s\n' "$C_CYAN" "$C_RESET" "$C_DIM" "$C_RESET"
      printf '    %s2)%s uncensored  %sMikeRoz Abliterated h6 EXL3%s\n\n' "$C_CYAN" "$C_RESET" "$C_DIM" "$C_RESET"

      local vchoice=""
      while true; do
        prompt_read "  ${C_BOLD}Variant [1=stock, 2=uncensored, default ${GLM_VARIANT}]:${C_RESET} " vchoice
        if [ -z "$vchoice" ]; then
          break
        fi
        case "$(printf '%s' "$vchoice" | tr '[:upper:]' '[:lower:]')" in
          1|stock|sc|self-calibrated|turboderp) GLM_VARIANT="stock"; break ;;
          2|uncensored|abliterated|mikeroz)     GLM_VARIANT="uncensored"; break ;;
          *) printf '  %sInvalid choice.%s Enter 1 or 2.\n' "$C_YELLOW" "$C_RESET" ;;
        esac
      done
    fi

    if [ "$ask_all" = "1" ] || [ "$GLM_TIER_EXPLICIT" = "0" ]; then
      local _tdef_lbl="$GLM_TIER bpw"
      if [ "$GLM_VARIANT" = "stock" ]; then
        printf '\n  %sGLM-5.3-Flash Self-Calibrated Quantization Tier%s\n' "$C_BOLD" "$C_RESET"
        printf '    %s1)%s sc_2.60 bpw  %s101.5 GiB · Speed pick%s\n' "$C_CYAN" "$C_RESET" "$C_DIM" "$C_RESET"
        printf '    %s2)%s sc_3.10 bpw  %s119.2 GiB · Balanced (recommended)%s\n' "$C_CYAN" "$C_RESET" "$C_DIM" "$C_RESET"
        printf '    %s3)%s sc_4.10 bpw  %s156.3 GiB · Q4-class quality%s\n\n' "$C_CYAN" "$C_RESET" "$C_DIM" "$C_RESET"
        case "$GLM_TIER" in
          2.51) _tdef_lbl="sc_2.60 bpw" ;;
          3.05) _tdef_lbl="sc_3.10 bpw" ;;
          4.05) _tdef_lbl="sc_4.10 bpw" ;;
        esac
      else
        printf '\n  %sGLM-5.3-Flash Uncensored Quantization Tier%s\n' "$C_BOLD" "$C_RESET"
        printf '    %s1)%s 2.51 bpw  %s98.1 GiB · Speed pick%s\n' "$C_CYAN" "$C_RESET" "$C_DIM" "$C_RESET"
        printf '    %s2)%s 3.05 bpw %s117.5 GiB · Balanced (recommended)%s\n' "$C_CYAN" "$C_RESET" "$C_DIM" "$C_RESET"
        printf '    %s3)%s 4.05 bpw %s153.8 GiB · Q4-class quality%s\n\n' "$C_CYAN" "$C_RESET" "$C_DIM" "$C_RESET"
      fi

      local tchoice=""
      while true; do
        prompt_read "  ${C_BOLD}Tier [1-3, default ${_tdef_lbl}]:${C_RESET} " tchoice
        if [ -z "$tchoice" ]; then
          break
        fi
        case "$(printf '%s' "$tchoice" | tr '[:upper:]' '[:lower:]')" in
          1|2.51|2.60|sc_2.60|sc_2.60bpw) GLM_TIER="2.51"; break ;;
          2|3.05|3.10|sc_3.10|sc_3.10bpw) GLM_TIER="3.05"; break ;;
          3|4.05|4.10|sc_4.10|sc_4.10bpw) GLM_TIER="4.05"; break ;;
          *) printf '  %sInvalid choice.%s Enter 1, 2, or 3.\n' "$C_YELLOW" "$C_RESET" ;;
        esac
      done
    fi

    if [ "$ask_all" = "1" ] || [ "$CTX_EXPLICIT" = "0" ]; then
      local cchoice=""
      prompt_read "  ${C_BOLD}Context [1=131K, 2=262K, default $(settings_fmt_ctx_short "$CTX")]:${C_RESET} " cchoice
      if [ -n "$cchoice" ]; then
        case "$cchoice" in
          2|262k|262K|262144) CTX="262144" ;;
          1|131k|131K|131072) CTX="131072" ;;
        esac
      fi
    fi

    if [ "$ask_all" = "1" ] || [ "$PROFILE_EXPLICIT" = "0" ]; then
      local pprev="${MODEL_PROFILE:-}"
      local pdef="${MODEL_PROFILE:-agents}"
      local pchoice=""
      prompt_read "  ${C_BOLD}Profile [1=agents (4 slots), 2=single (1 slot), 3=concur (8 slots), 4=prefill-fast, default ${pdef}]:${C_RESET} " pchoice
      if [ -n "$pchoice" ]; then
        case "$(printf '%s' "$pchoice" | tr '[:upper:]' '[:lower:]')" in
          1|agents)       MODEL_PROFILE="agents" ;;
          2|single|speed) MODEL_PROFILE="single" ;;
          3|concur)       MODEL_PROFILE="concur" ;;
          4|prefill-fast) MODEL_PROFILE="prefill-fast" ;;
          *)              MODEL_PROFILE="$pdef" ;;
        esac
      else
        MODEL_PROFILE="$pdef"
      fi
      if [ "$ask_all" != "1" ] && [ "$PARALLEL_EXPLICIT" = "0" ] && [ -n "$pprev" ] && [ "$MODEL_PROFILE" != "$pprev" ]; then
        PARALLEL=""
      fi
    fi

    if [ "$ask_all" = "1" ]; then
      local edef="${MODEL_ENGINE:-v3}"
      local echoice=""
      prompt_read "  ${C_BOLD}Engine [1=v3 (Maxrio9), 2=stock, default ${edef}]:${C_RESET} " echoice
      if [ -n "$echoice" ]; then
        case "$echoice" in
          2|stock) MODEL_ENGINE="stock" ;;
          *)       MODEL_ENGINE="v3" ;;
        esac
      else
        MODEL_ENGINE="$edef"
      fi

      local _pauto="4"
      case "${MODEL_PROFILE:-agents}" in
        concur) _pauto="8" ;;
        single|prefill-fast) _pauto="1" ;;
      esac
      local _par_lbl="${PARALLEL:-auto (${_pauto})}"
      local parchoice=""
      prompt_read "  ${C_BOLD}Parallel slots [1-8 or auto, default ${_par_lbl}]:${C_RESET} " parchoice
      if [ -n "$parchoice" ]; then
        case "$(printf '%s' "$parchoice" | tr '[:upper:]' '[:lower:]')" in
          auto|0) PARALLEL="" ;;
          [1-8])  PARALLEL="$parchoice" ;;
        esac
      fi

      local kchoice=""
      prompt_read "  ${C_BOLD}KV cache [1=auto, 2=int8, 3=k8v4, default ${GLM_KV}]:${C_RESET} " kchoice
      if [ -n "$kchoice" ]; then
        case "$kchoice" in
          2|int8) GLM_KV="int8"; KV_ARG="int8" ;;
          3|k8v4) GLM_KV="k8v4"; KV_ARG="k8v4" ;;
          *)      GLM_KV="auto"; KV_ARG="auto" ;;
        esac
      fi
    fi

  elif [ "$family" = "ds41" ]; then
    if [ "$ask_all" = "1" ] || [ "$DRAFTER_EXPLICIT" = "0" ]; then
      printf '\n  %sDeepSeek-V4.1-Flash Abliterated DSpark Drafter%s\n' "$C_BOLD" "$C_RESET"
      printf '    %s1)%s xs2   %s4.25 GB · Fast speculative decoding%s\n' "$C_CYAN" "$C_RESET" "$C_DIM" "$C_RESET"
      printf '    %s2)%s full  %s7.97 GB · Full DSpark drafter%s\n' "$C_CYAN" "$C_RESET" "$C_DIM" "$C_RESET"
      printf '    %s3)%s none  %sDisabled%s\n\n' "$C_CYAN" "$C_RESET" "$C_DIM" "$C_RESET"

      local dchoice=""
      while true; do
        prompt_read "  ${C_BOLD}Drafter [1-3, default ${DS4_DRAFTER}]:${C_RESET} " dchoice
        if [ -z "$dchoice" ]; then
          break
        fi
        case "$dchoice" in
          1|xs2)  DS4_DRAFTER="xs2"; break ;;
          2|full) DS4_DRAFTER="full"; break ;;
          3|none) DS4_DRAFTER="none"; break ;;
          *) printf '  %sInvalid choice.%s Enter 1, 2, or 3.\n' "$C_YELLOW" "$C_RESET" ;;
        esac
      done
    fi

    if [ "$ask_all" = "1" ] || [ "$CTX_EXPLICIT" = "0" ]; then
      local cchoice=""
      prompt_read "  ${C_BOLD}Context [1=131K, 2=262K, default $(settings_fmt_ctx_short "$CTX")]:${C_RESET} " cchoice
      if [ -n "$cchoice" ]; then
        case "$cchoice" in
          2|262k|262K|262144) CTX="262144" ;;
          1|131k|131K|131072) CTX="131072" ;;
        esac
      fi
    fi

    if [ "$ask_all" = "1" ] || [ "$PROFILE_EXPLICIT" = "0" ]; then
      local pdef="${MODEL_PROFILE:-single}"
      local pchoice=""
      while true; do
        prompt_read "  ${C_BOLD}Profile [1=single, 2=concur (parallel=4, SLOT_KEEP=1), default ${pdef}]:${C_RESET} " pchoice
        if [ -z "$pchoice" ]; then
          MODEL_PROFILE="$pdef"; break
        fi
        case "$pchoice" in
          1|single) MODEL_PROFILE="single"; break ;;
          2|concur) MODEL_PROFILE="concur"; break ;;
          *) printf '  %sInvalid choice.%s Enter 1 or 2.\n' "$C_YELLOW" "$C_RESET" ;;
        esac
      done
    fi

  elif [ "$family" = "qwen4-nvfp4" ]; then
    printf '\n  %sQwen4-35B-A3B Uncensored NVFP4 (SGLang, Blackwell G4)%s\n' "$C_BOLD" "$C_RESET"

    if [ "$ask_all" = "1" ] || [ "$SPEC_EXPLICIT" = "0" ]; then
      local schoice=""
      while true; do
        prompt_read "  ${C_BOLD}Speculative decoding [1=dflash, 2=nextn, 3=none, default ${QWEN_NVFP4_SPEC}]:${C_RESET} " schoice
        if [ -z "$schoice" ]; then
          break
        fi
        case "$schoice" in
          1|dflash|dflash2) QWEN_NVFP4_SPEC="dflash"; break ;;
          2|nextn|mtp)      QWEN_NVFP4_SPEC="nextn"; break ;;
          3|none|off)       QWEN_NVFP4_SPEC="none"; break ;;
          *) printf '  %sInvalid choice.%s Enter 1, 2, or 3.\n' "$C_YELLOW" "$C_RESET" ;;
        esac
      done
    fi

    if [ "$ask_all" = "1" ] || [ "$CTX_EXPLICIT" = "0" ]; then
      local cchoice=""
      prompt_read "  ${C_BOLD}Context [1=262K, 2=131K, 3=524K, 4=1M, default $(settings_fmt_ctx_short "$CTX")]:${C_RESET} " cchoice
      if [ -n "$cchoice" ]; then
        case "$cchoice" in
          1|262k|262K|262144)  CTX="262144" ;;
          2|131k|131K|131072)  CTX="131072" ;;
          3|524k|524K|524288)  CTX="524288" ;;
          4|1m|1M|1048576)     CTX="1048576" ;;
          [0-9]*)              CTX="$cchoice" ;;
        esac
      fi
    fi

    if [ "$ask_all" = "1" ] || [ "$KV_EXPLICIT" = "0" ]; then
      local kchoice=""
      while true; do
        prompt_read "  ${C_BOLD}KV cache dtype [1=bf16 (lossless), 2=fp8_e4m3, default ${QWEN_NVFP4_KV}]:${C_RESET} " kchoice
        if [ -z "$kchoice" ]; then
          KV_ARG="$QWEN_NVFP4_KV"; break
        fi
        case "$kchoice" in
          1|bf16)          QWEN_NVFP4_KV="bf16"; KV_ARG="bf16"; break ;;
          2|fp8|fp8_e4m3)  QWEN_NVFP4_KV="fp8_e4m3"; KV_ARG="fp8_e4m3"; break ;;
          fp8_e5m2)        QWEN_NVFP4_KV="fp8_e5m2"; KV_ARG="fp8_e5m2"; break ;;
          *) printf '  %sInvalid choice.%s Enter 1 or 2.\n' "$C_YELLOW" "$C_RESET" ;;
        esac
      done
    fi

    if [ "$ask_all" = "1" ] || [ "$PROFILE_EXPLICIT" = "0" ]; then
      local pdef="${MODEL_PROFILE:-speed}"
      local pchoice=""
      prompt_read "  ${C_BOLD}Profile [1=speed (Marlin, 1-8 agents), 2=concur (flashinfer_cutlass, 8-32 agents), default ${pdef}]:${C_RESET} " pchoice
      if [ -n "$pchoice" ]; then
        case "$pchoice" in
          2|concur) MODEL_PROFILE="concur" ;;
          *)        MODEL_PROFILE="speed" ;;
        esac
      else
        MODEL_PROFILE="$pdef"
      fi
    fi

    if [ "$ask_all" = "1" ] || [ "$HICACHE_EXPLICIT" = "0" ]; then
      local hdef="off"
      if [ "$QWEN_NVFP4_HICACHE_GB" = "auto" ]; then
        hdef="auto"
      elif [ "${QWEN_NVFP4_HICACHE_GB:-0}" != "0" ]; then
        hdef="${QWEN_NVFP4_HICACHE_GB}GiB"
      fi
      local hchoice=""
      prompt_read "  ${C_BOLD}CPU RAM L2 HiCache [1=off, 2=auto (up to 120 GiB RAM), or GB, default ${hdef}]:${C_RESET} " hchoice
      if [ -n "$hchoice" ]; then
        case "$hchoice" in
          1|off|no|n|N|0) QWEN_NVFP4_HICACHE_GB="0" ;;
          2|auto|on|y|Y)  QWEN_NVFP4_HICACHE_GB="auto" ;;
          *)
            if [[ "$hchoice" =~ ^[0-9]+$ ]] && [ "$hchoice" -ge 8 ] && [ "$hchoice" -le 512 ]; then
              QWEN_NVFP4_HICACHE_GB="$hchoice"
            else
              QWEN_NVFP4_HICACHE_GB="0"
            fi
            ;;
        esac
      fi
    fi
  fi

  if [ "$ask_all" = "1" ] || [ "$GPU_EXPLICIT" = "0" ]; then
    if [ "$family" = "qwen4-nvfp4" ]; then
      GPU_PREF="G4"
      printf '  %sGPU:%s G4 RTX PRO 6000 96 GB Blackwell %s(required for NVFP4)%s\n' \
        "$C_BOLD" "$C_RESET" "$C_DIM" "$C_RESET"
    else
      local gprompt
      if [ "$family" = "qwen4" ]; then
        gprompt="  ${C_BOLD}GPU [1=Auto G4→H100, 2=G4 96GB, 3=H100 80GB, 4=A100, default ${GPU_PREF}]:${C_RESET} "
      else
        gprompt="  ${C_BOLD}GPU [1=Auto G4→H100, 2=G4 96GB, 3=H100 80GB, default ${GPU_PREF}]:${C_RESET} "
      fi
      local gchoice=""
      prompt_read "$gprompt" gchoice
      if [ -n "$gchoice" ]; then
        case "$gchoice" in
          1|auto|any)  GPU_PREF="auto" ;;
          2|g4|G4)     GPU_PREF="G4" ;;
          3|h100|H100) GPU_PREF="H100" ;;
          4|a100|A100) GPU_PREF="A100" ;;
        esac
      fi
    fi
  fi
}

edit_global_settings_interactive() {
  (
    USE_PRESETS="1"
    apply_global_settings "force"

    printf '\n  %sGlobal Defaults%s %s(press Enter to keep current value)%s\n' "$C_BOLD" "$C_RESET" "$C_DIM" "$C_RESET"

    local dm_cur="${DEFAULT_MODEL_SAVED:-qwen4-nvfp4}"
    local dm_in=""
    prompt_read "  ${C_BOLD}Default model [1=qwen4-nvfp4, 2=qwen4, 3=glm53, 4=ds41, default ${dm_cur}]:${C_RESET} " dm_in
    case "$dm_in" in
      1|qwen4-nvfp4) DEFAULT_MODEL_SAVED="qwen4-nvfp4" ;;
      2|qwen4)       DEFAULT_MODEL_SAVED="qwen4" ;;
      3|glm53)       DEFAULT_MODEL_SAVED="glm53" ;;
      4|ds41)        DEFAULT_MODEL_SAVED="ds41" ;;
      "")            DEFAULT_MODEL_SAVED="$dm_cur" ;;
    esac

    local p_in=""
    while true; do
      prompt_read "  ${C_BOLD}Local API port [1-65535, default ${LOCAL_PORT}]:${C_RESET} " p_in
      if [ -z "$p_in" ]; then break; fi
      if [[ "$p_in" =~ ^[0-9]+$ ]] && [ "$p_in" -ge 1 ] && [ "$p_in" -le 65535 ]; then
        LOCAL_PORT="$p_in"; break
      fi
      printf '  %sInvalid port.%s Enter an integer 1-65535.\n' "$C_YELLOW" "$C_RESET"
    done

    local s_in=""
    while true; do
      prompt_read "  ${C_BOLD}Colab session name [default ${SESSION}]:${C_RESET} " s_in
      if [ -z "$s_in" ]; then break; fi
      if [[ "$s_in" =~ ^[A-Za-z0-9._-]+$ ]]; then
        SESSION="$s_in"; break
      fi
      printf '  %sInvalid session name.%s Use letters, digits, ., _, or -.\n' "$C_YELLOW" "$C_RESET"
    done

    local tm_cur="fg"; [ "$TUNNEL_MODE" = "--bg" ] && tm_cur="bg"
    local tm_in=""
    prompt_read "  ${C_BOLD}Tunnel mode [1=fg, 2=bg, default ${tm_cur}]:${C_RESET} " tm_in
    case "$tm_in" in
      2|bg|--bg) TUNNEL_MODE="--bg" ;;
      1|fg)      TUNNEL_MODE="fg" ;;
    esac

    local nh="Y/n"; [ "$NOTIFY_ON" = "0" ] && nh="y/N"
    local n_in=""
    prompt_read "  ${C_BOLD}macOS desktop notifications [${nh}]:${C_RESET} " n_in
    if [ -n "$n_in" ]; then
      case "$n_in" in
        n|N|no|NO|off|0) NOTIFY_ON="0" ;;
        *)               NOTIFY_ON="1" ;;
      esac
    fi

    local wh="Y/n"; [ "$WAIT_FOR_GPU" = "0" ] && wh="y/N"
    local w_in=""
    prompt_read "  ${C_BOLD}Auto-retry when GPU is busy [${wh}]:${C_RESET} " w_in
    if [ -n "$w_in" ]; then
      case "$w_in" in
        n|N|no|NO|off|0) WAIT_FOR_GPU="0" ;;
        *)               WAIT_FOR_GPU="1" ;;
      esac
    fi

    local bh="y/N"; [ "$BENCH_ON" = "1" ] && bh="Y/n"
    local b_in=""
    prompt_read "  ${C_BOLD}Auto smoke benchmark after startup [${bh}]:${C_RESET} " b_in
    if [ -n "$b_in" ]; then
      case "$b_in" in
        y|Y|yes|YES|on|1) BENCH_ON="1" ;;
        *)                BENCH_ON="0"; BENCH_CONCUR="0" ;;
      esac
    fi
    if [ "$BENCH_ON" = "1" ]; then
      local bc_in=""
      prompt_read "  ${C_BOLD}Concurrent benchmark burst streams [0=auto/solo, 1-32, default ${BENCH_CONCUR}]:${C_RESET} " bc_in
      if [[ "$bc_in" =~ ^[0-9]+$ ]] && [ "$bc_in" -le 32 ]; then
        BENCH_CONCUR="$bc_in"
      fi
    fi

    local go_cur="${COLAB_GPU_ORDER:-G4 H100}"
    local go_in=""
    prompt_read "  ${C_BOLD}Auto GPU fallback order [e.g. 'G4 H100', default '${go_cur}']:${C_RESET} " go_in
    if [ -n "$go_in" ]; then
      local _go_norm
      _go_norm="$(printf '%s' "$go_in" | tr '[:lower:]' '[:upper:]' | tr -s ' ')"
      COLAB_GPU_ORDER="$_go_norm"
    else
      COLAB_GPU_ORDER="$go_cur"
    fi

    save_global_settings
    printf '\n  %s✓%s Saved global defaults to %s\n' "$C_GREEN" "$C_RESET" "$(settings_display_path)"
  )
}

edit_model_preset_interactive() {
  local family="$1"
  (
    USE_PRESETS="1"
    init_model_defaults "$family" "force"
    apply_model_preset "$family" "force"
    prompt_model_options "$family" "settings"
    save_model_preset "$family"
    printf '\n  %s✓%s Saved %s preset to %s\n' "$C_GREEN" "$C_RESET" "$family" "$(settings_display_path)"
  )
}

run_settings_menu() {
  local standalone="${1:-0}"
  local back_lbl="Back to launcher"
  [ "$standalone" = "1" ] && back_lbl="Done"

  while true; do
    local g_sum m1_tag m2_tag m3_tag m4_tag
    g_sum="$(settings_global_summary)"
    if settings_has_model_preset "qwen4-nvfp4"; then
      m1_tag="${C_GREEN}[saved]${C_RESET} ${C_DIM}$(settings_model_summary qwen4-nvfp4)${C_RESET}"
    else
      m1_tag="${C_DIM}[built-in defaults]${C_RESET}"
    fi
    if settings_has_model_preset "qwen4"; then
      m2_tag="${C_GREEN}[saved]${C_RESET} ${C_DIM}$(settings_model_summary qwen4)${C_RESET}"
    else
      m2_tag="${C_DIM}[built-in defaults]${C_RESET}"
    fi
    if settings_has_model_preset "glm53"; then
      m3_tag="${C_GREEN}[saved]${C_RESET} ${C_DIM}$(settings_model_summary glm53)${C_RESET}"
    else
      m3_tag="${C_DIM}[built-in defaults]${C_RESET}"
    fi
    if settings_has_model_preset "ds41"; then
      m4_tag="${C_GREEN}[saved]${C_RESET} ${C_DIM}$(settings_model_summary ds41)${C_RESET}"
    else
      m4_tag="${C_DIM}[built-in defaults]${C_RESET}"
    fi

    printf '\n'
    printf '%s╭──────────────────────────────────────────────────────────────────────╮%s\n' "$C_CYAN" "$C_RESET"
    printf '%s│%s  %sSettings & Per-Model Presets%s                                        %s│%s\n' \
      "$C_CYAN" "$C_RESET" "$C_BOLD" "$C_RESET" "$C_CYAN" "$C_RESET"
    printf '%s╰──────────────────────────────────────────────────────────────────────╯%s\n' "$C_CYAN" "$C_RESET"
    printf '  %sFile:%s %s\n\n' "$C_DIM" "$C_RESET" "$(settings_display_path)"
    printf '  %sGlobal Defaults:%s\n' "$C_BOLD" "$C_RESET"
    printf '    %sg)%s Edit global defaults\n' "$C_CYAN$C_BOLD" "$C_RESET"
    printf '       %s%s%s\n\n' "$C_DIM" "$g_sum" "$C_RESET"
    printf '  %sModel Presets:%s\n' "$C_BOLD" "$C_RESET"
    printf '    %s1)%s %-13s %s\n' "$C_CYAN$C_BOLD" "$C_RESET" "qwen4-nvfp4" "$m1_tag"
    printf '    %s2)%s %-13s %s\n' "$C_CYAN$C_BOLD" "$C_RESET" "qwen4" "$m2_tag"
    printf '    %s3)%s %-13s %s\n' "$C_CYAN$C_BOLD" "$C_RESET" "glm53" "$m3_tag"
    printf '    %s4)%s %-13s %s\n' "$C_CYAN$C_BOLD" "$C_RESET" "ds41" "$m4_tag"
    printf '\n  %sv)%s View raw JSON   %sr)%s Reset preset/all   %sb)%s %s\n\n' \
      "$C_DIM" "$C_RESET" "$C_DIM" "$C_RESET" "$C_DIM" "$C_RESET" "$back_lbl"

    local schoice=""
    prompt_read "  ${C_BOLD}Settings [g, 1-4, v, r, b]:${C_RESET} " schoice
    case "${schoice:-b}" in
      g|G|global)      edit_global_settings_interactive; apply_global_settings ;;
      1|qwen4-nvfp4)   edit_model_preset_interactive "qwen4-nvfp4" ;;
      2|qwen4)         edit_model_preset_interactive "qwen4" ;;
      3|glm53)         edit_model_preset_interactive "glm53" ;;
      4|ds41)          edit_model_preset_interactive "ds41" ;;
      v|V|show|view)   show_settings_json ;;
      r|R|reset)
        local rtarget=""
        prompt_read "  ${C_BOLD}Reset target [all, global, qwen4-nvfp4, qwen4, glm53, ds41, or c=cancel]:${C_RESET} " rtarget
        case "$rtarget" in
          all|global|qwen4-nvfp4|qwen4|glm53|ds41)
            reset_settings_target "$rtarget"
            apply_global_settings
            ;;
          ""|c|C|cancel) printf '  Cancelled.\n' ;;
          *) printf '  %sUnknown target.%s\n' "$C_YELLOW" "$C_RESET" ;;
        esac
        ;;
      b|B|q|Q|back|done|exit)
        return 0
        ;;
      *)
        printf '  %sInvalid choice.%s Enter g, 1-4, v, r, or b.\n' "$C_YELLOW" "$C_RESET"
        ;;
    esac
  done
}

run_settings_action() {
  case "${SETTINGS_SUBCMD:-menu}" in
    show)
      show_settings_json
      return 0
      ;;
    reset)
      if [ -z "$SETTINGS_TARGET" ]; then
        if [ -t 0 ]; then
          prompt_read "  ${C_BOLD}Reset target [all, global, qwen4-nvfp4, qwen4, glm53, ds41, or c=cancel]:${C_RESET} " SETTINGS_TARGET
          case "$SETTINGS_TARGET" in
            ""|c|C|cancel) printf '  Cancelled.\n'; return 0 ;;
          esac
        else
          echo "Usage: ./start.sh settings reset <all|global|qwen4-nvfp4|qwen4|glm53|ds41>" >&2
          return 1
        fi
      fi
      case "$SETTINGS_TARGET" in
        all|global|qwen4-nvfp4|qwen4|glm53|ds41) reset_settings_target "$SETTINGS_TARGET" ;;
        *) echo "Unknown reset target '$SETTINGS_TARGET' (expected: all, global, qwen4-nvfp4, qwen4, glm53, or ds41)" >&2; return 1 ;;
      esac
      return 0
      ;;
    *)
      if [ ! -t 0 ]; then
        show_settings_json
        return 0
      fi
      run_settings_menu 1
      return 0
      ;;
  esac
}

launch_web_dashboard() {
  local mode="${1:-exec}"
  local srv="${SCRIPT_DIR}/dashboard/server.py"
  if [ ! -f "$srv" ]; then
    printf '\n  %s✗%s Web dashboard server not found at %s.\n' "$C_RED" "$C_RESET" "$srv" >&2
    return 1
  fi
  if ! command -v python3 >/dev/null 2>&1; then
    printf '\n  %s✗%s python3 is required to run the web dashboard.\n' "$C_RED" "$C_RESET" >&2
    return 1
  fi
  local args=(
    "$srv"
    --web-port "$WEB_PORT"
    --api-port "$LOCAL_PORT"
    --config "$CONFIG_FILE"
  )
  [ "$WEB_NO_OPEN" = "1" ] && args+=(--no-open)
  if [ "$DRY_RUN" = "1" ]; then
    printf '\n  %s[dry-run]%s Would start Web Dashboard on http://127.0.0.1:%s (API port %s, config %s)\n\n' \
      "$C_CYAN" "$C_RESET" "$WEB_PORT" "$LOCAL_PORT" "$(settings_display_path)"
    exit 0
  fi
  printf '\n  %s▸%s Starting colab-serve Web Dashboard on %shttp://127.0.0.1:%s%s...\n\n' \
    "$C_CYAN" "$C_RESET" "$C_BOLD" "$WEB_PORT" "$C_RESET"
  if [ "$mode" = "exec" ]; then
    exec python3 "${args[@]}"
  fi
  python3 "${args[@]}" || true
}

if [ "$ACTION_MODE" = "settings" ]; then
  run_settings_action
  exit $?
fi

if [ "$ACTION_MODE" = "web" ]; then
  launch_web_dashboard exec
  exit $?
fi

show_account_banner

case "$ACTION_MODE" in
  ssh)    enter_active_vm exec; exit $? ;;
  tunnel) tunnel_active_vm; exit $? ;;
  stop)   stop_active_vm 0; exit $? ;;
esac

run_interactive_selector() {
  while true; do
    local _def_choice="1"
    case "${DEFAULT_MODEL_SAVED:-}" in
      qwen4-nvfp4) _def_choice="1" ;;
      qwen4)       _def_choice="2" ;;
      glm53)       _def_choice="3" ;;
      ds41)        _def_choice="4" ;;
    esac

    local _b1="" _b2="" _b3="" _b4=""
    if [ "$USE_PRESETS" = "1" ]; then
      settings_has_model_preset "qwen4-nvfp4" && _b1=" ${C_CYAN}[saved preset]${C_RESET}"
      settings_has_model_preset "qwen4"       && _b2=" ${C_CYAN}[saved preset]${C_RESET}"
      settings_has_model_preset "glm53"       && _b3=" ${C_CYAN}[saved preset]${C_RESET}"
      settings_has_model_preset "ds41"        && _b4=" ${C_CYAN}[saved preset]${C_RESET}"
    fi

    printf '\n'
    printf '%s╭──────────────────────────────────────────────────────────────────────╮%s\n' "$C_CYAN" "$C_RESET"
    printf '%s│%s  %sSelect Model · Google Colab GPU Launcher%s                            %s│%s\n' \
      "$C_CYAN" "$C_RESET" "$C_BOLD" "$C_RESET" "$C_CYAN" "$C_RESET"
    printf '%s╰──────────────────────────────────────────────────────────────────────╯%s\n' "$C_CYAN" "$C_RESET"
    printf '  %s1)%s %sQwen4-35B-A3B Uncensored NVFP4%s  %s★ Recommended · G4 Blackwell%s%s\n' \
      "$C_CYAN$C_BOLD" "$C_RESET" "$C_BOLD" "$C_RESET" "$C_GREEN" "$C_RESET" "$_b1"
    printf '     %sFastest multi-agent coder (8-32 agents) · 262K ctx · SGLang + DFlash2 + RadixCache%s\n' \
      "$C_DIM" "$C_RESET"
    printf '  %s2)%s %sQwen4-35B-A3B Uncensored GGUF%s   %sG4 / H100 / A100 · Vision + Web UI%s%s\n' \
      "$C_CYAN$C_BOLD" "$C_RESET" "$C_BOLD" "$C_RESET" "$C_DIM" "$C_RESET" "$_b2"
    printf '     %sUse for images, H100/A100 fallback, or browser Web UI · ~20s prebuilt llama.cpp%s\n' \
      "$C_DIM" "$C_RESET"
    printf '  %s3)%s %sGLM-5.3-Flash (SC / Uncensored)%s %s321B-A18B · G4 / H100%s%s\n' \
      "$C_CYAN$C_BOLD" "$C_RESET" "$C_BOLD" "$C_RESET" "$C_DIM" "$C_RESET" "$_b3"
    printf '     %sFrontier 321B reasoning & coding · EXL3 + Maya v3 Multi-DFlash2 (default: 4 agents)%s\n' \
      "$C_DIM" "$C_RESET"
    printf '  %s4)%s %sDeepSeek-V4.1-Flash Abliterated%s %s748B · G4 · requires HF_TOKEN%s%s\n' \
      "$C_CYAN$C_BOLD" "$C_RESET" "$C_BOLD" "$C_RESET" "$C_DIM" "$C_RESET" "$_b4"
    printf '     %sMaximum intelligence 748B Mix-128G · long download · hardest tasks%s\n' \
      "$C_DIM" "$C_RESET"
    if [ "${#ACTIVE_SESSIONS[@]}" -gt 0 ]; then
      local _vm_hint
      if [ "${#ACTIVE_SESSIONS[@]}" -eq 1 ]; then
        _vm_hint="${ACTIVE_SESSIONS[0]} · ${ACTIVE_SESSION_GPUS[0]}"
      else
        _vm_hint="${#ACTIVE_SESSIONS[@]} active VMs"
      fi
      printf '\n  %sActive VMs (%s):%s\n' "$C_YELLOW$C_BOLD" "$_vm_hint" "$C_RESET"
      printf '  %sc)%s %sEnter active VM shell%s           %sSSH directly into /content (no extra script needed)%s\n' \
        "$C_YELLOW$C_BOLD" "$C_RESET" "$C_BOLD" "$C_RESET" "$C_DIM" "$C_RESET"
      printf '  %st)%s %sConnect API tunnel%s              %sForward :8090 → http://127.0.0.1:%s%s\n' \
        "$C_YELLOW$C_BOLD" "$C_RESET" "$C_BOLD" "$C_RESET" "$C_DIM" "$LOCAL_PORT" "$C_RESET"
      printf '  %sx)%s %sStop active VM%s                  %sClose tunnel & stop Colab billing%s\n' \
        "$C_YELLOW$C_BOLD" "$C_RESET" "$C_BOLD" "$C_RESET" "$C_DIM" "$C_RESET"
    fi
    printf '\n  %sw)%s Web dashboard   %ss)%s Settings & presets   %sa)%s Switch account   %sq)%s Quit\n\n' \
      "$C_CYAN$C_BOLD" "$C_RESET" "$C_DIM" "$C_RESET" "$C_DIM" "$C_RESET" "$C_DIM" "$C_RESET"

    local choice="" prompt_lbl
    if [ "${#ACTIVE_SESSIONS[@]}" -gt 0 ]; then
      prompt_lbl="  ${C_BOLD}Choice [1-4, c=shell, t=tunnel, x=stop, w=web, s=settings, a, q, default ${_def_choice}]:${C_RESET} "
    else
      prompt_lbl="  ${C_BOLD}Model [1-4, w=web, s=settings, a, q, default ${_def_choice}]:${C_RESET} "
    fi
    prompt_read "$prompt_lbl" choice
    choice="${choice:-$_def_choice}"
    case "$choice" in
      1|qwen4-nvfp4|qwen4-sglang|qwen4-dealign|dealign|dealignai|nvfp4) MODEL_FAMILY="qwen4-nvfp4"; break ;;
      2|qwen4|qwen) MODEL_FAMILY="qwen4"; break ;;
      3|glm53|glm)  MODEL_FAMILY="glm53"; break ;;
      4|ds41|ds4)   MODEL_FAMILY="ds41"; break ;;
      c|C|ssh|shell|connect|enter|in) enter_active_vm menu || true; continue ;;
      t|T|tunnel) tunnel_active_vm || true; continue ;;
      x|X|stop)   stop_active_vm 1 || true; continue ;;
      w|W|web|ui|dashboard) launch_web_dashboard menu; apply_global_settings; show_account_banner; continue ;;
      s|S|settings|config|preset|presets) run_settings_menu 0; apply_global_settings; continue ;;
      a|A|account|switch) switch_colab_account; continue ;;
      q|Q|quit|exit) printf '  Bye.\n\n'; exit 0 ;;
      *) printf '  %sInvalid choice.%s Enter 1-4, c, t, x, w, s, a, or q.\n' "$C_YELLOW" "$C_RESET" ;;
    esac
  done

  # If exactly 1 compatible active VM is running and user didn't pass --session, reuse it automatically
  if [ "$SESSION_EXPLICIT" = "0" ] && [ "${#ACTIVE_SESSIONS[@]}" -eq 1 ]; then
    if [ "$MODEL_FAMILY" != "qwen4-nvfp4" ] || [ "${ACTIVE_SESSION_GPUS[0]}" = "G4" ]; then
      SESSION="${ACTIVE_SESSIONS[0]}"
    fi
  fi

  init_model_defaults "$MODEL_FAMILY"
  apply_model_preset "$MODEL_FAMILY"

  local _eff_summary
  _eff_summary="$(settings_model_summary "$MODEL_FAMILY" "effective")"
  local use_defaults=""
  if [ "$PRESET_APPLIED" = "1" ]; then
    printf '\n  %sSaved preset:%s %s\n' "$C_GREEN" "$C_RESET" "$_eff_summary"
    prompt_read "  ${C_BOLD}Use saved preset? [Y/n]:${C_RESET} " use_defaults
  else
    printf '\n  %sRecommended defaults:%s %s\n' "$C_DIM" "$C_RESET" "$_eff_summary"
    prompt_read "  ${C_BOLD}Use recommended defaults? [Y/n]:${C_RESET} " use_defaults
  fi
  case "${use_defaults:-y}" in
    n|N|no|NO) ;;
    *) return 0 ;;
  esac

  prompt_model_options "$MODEL_FAMILY" "launch"

  local save_ans=""
  printf '\n'
  prompt_read "  ${C_BOLD}Save these choices as your default preset for ${MODEL_FAMILY}? [y/N]:${C_RESET} " save_ans
  case "$save_ans" in
    y|Y|yes|YES)
      if save_model_preset "$MODEL_FAMILY"; then
        PRESET_APPLIED="1"
        printf '  %s✓%s Saved %s preset to %s\n' "$C_GREEN" "$C_RESET" "$MODEL_FAMILY" "$(settings_display_path)"
      fi
      ;;
  esac
}

if [ "$FORCE_MENU" = "1" ] || [ "$MODEL_EXPLICIT" = "0" ]; then
  if [ -t 0 ]; then
    run_interactive_selector
  else
    MODEL_FAMILY="${MODEL_FAMILY:-${DEFAULT_MODEL_SAVED:-qwen4}}"
    init_model_defaults "$MODEL_FAMILY"
    apply_model_preset "$MODEL_FAMILY"
  fi
else
  init_model_defaults "$MODEL_FAMILY"
  apply_model_preset "$MODEL_FAMILY"
fi

# Resolve per-model profile, engine, parallel slots, KV dtype & MoE runner
if [ "$MODEL_FAMILY" = "qwen4-nvfp4" ]; then
  if [ -z "$MODEL_PROFILE" ] || [ "$MODEL_PROFILE" = "single" ]; then
    MODEL_PROFILE="speed"
  elif [ "$MODEL_PROFILE" != "speed" ] && [ "$MODEL_PROFILE" != "concur" ]; then
    echo "Invalid --profile '${MODEL_PROFILE}' for qwen4-nvfp4 (expected: speed or concur)" >&2
    exit 1
  fi
  if [ -n "$KV_ARG" ]; then
    case "$KV_ARG" in
      auto|bf16) QWEN_NVFP4_KV="bf16" ;;
      fp8_e4m3|fp8_e5m2) QWEN_NVFP4_KV="$KV_ARG" ;;
      *) echo "Invalid --kv '${KV_ARG}' for qwen4-nvfp4 (expected: bf16, fp8_e4m3, or fp8_e5m2)" >&2; exit 1 ;;
    esac
  fi
  if [ "$MOE_EXPLICIT" = "0" ] && [ "$QWEN_NVFP4_MOE" = "auto" ]; then
    if [ "$MODEL_PROFILE" = "concur" ]; then
      QWEN_NVFP4_MOE="flashinfer_cutlass"
    else
      QWEN_NVFP4_MOE="auto"
    fi
  fi
  if [ "$BENCH_ON" = "1" ] && [ "$BENCH_CONCUR" = "0" ] && [ "$MODEL_PROFILE" = "concur" ]; then
    BENCH_CONCUR="4"
  fi
elif [ "$MODEL_FAMILY" = "qwen4" ]; then
  if [ -z "$MODEL_PROFILE" ] || [ "$MODEL_PROFILE" = "single" ]; then
    MODEL_PROFILE="speed"
  elif [ "$MODEL_PROFILE" != "speed" ] && [ "$MODEL_PROFILE" != "concur" ]; then
    echo "Invalid --profile '${MODEL_PROFILE}' for qwen4 (expected: speed or concur)" >&2
    exit 1
  fi
  if [ -z "$MODEL_ENGINE" ]; then
    MODEL_ENGINE="prebuilt"
  elif [ "$MODEL_ENGINE" != "prebuilt" ] && [ "$MODEL_ENGINE" != "source" ]; then
    echo "Invalid --engine '${MODEL_ENGINE}' for qwen4 (expected: prebuilt or source)" >&2
    exit 1
  fi
  if [ -z "$PARALLEL" ]; then
    if [ "$MODEL_PROFILE" = "concur" ]; then
      PARALLEL="8"
    else
      PARALLEL="4"
    fi
  fi
  if [ -n "$KV_ARG" ]; then
    case "$KV_ARG" in
      auto|q8_0) QWEN_KV="q8_0" ;;
      bf16|f16)  QWEN_KV="$KV_ARG" ;;
      *) echo "Invalid --kv '${KV_ARG}' for qwen4 (expected: q8_0, bf16, or f16)" >&2; exit 1 ;;
    esac
  fi
  if [ "$BENCH_ON" = "1" ] && [ "$BENCH_CONCUR" = "0" ] && [ "$MODEL_PROFILE" = "concur" ]; then
    BENCH_CONCUR="$PARALLEL"
  fi
elif [ "$MODEL_FAMILY" = "glm53" ]; then
  if [ -z "$MODEL_PROFILE" ]; then
    MODEL_PROFILE="agents"
  elif [ "$MODEL_PROFILE" = "speed" ]; then
    MODEL_PROFILE="single"
  elif [ "$MODEL_PROFILE" != "agents" ] && [ "$MODEL_PROFILE" != "single" ] && [ "$MODEL_PROFILE" != "concur" ] && [ "$MODEL_PROFILE" != "prefill-fast" ]; then
    echo "Invalid --profile '${MODEL_PROFILE}' for glm53 (expected: agents, single, concur, or prefill-fast)" >&2
    exit 1
  fi
  if [ -z "$MODEL_ENGINE" ]; then
    MODEL_ENGINE="v3"
  elif [ "$MODEL_ENGINE" != "v3" ] && [ "$MODEL_ENGINE" != "stock" ]; then
    echo "Invalid --engine '${MODEL_ENGINE}' for glm53 (expected: v3 or stock)" >&2
    exit 1
  fi
  if [ "$MODEL_ENGINE" = "stock" ] && [ "$MODEL_PROFILE" = "prefill-fast" ]; then
    echo "Invalid combination: --profile prefill-fast requires --engine v3 (TF32/BF16-TC prefill kernels are only in Maxrio9 v3, not stock)" >&2
    exit 1
  fi
  if [ -z "$PARALLEL" ]; then
    case "$MODEL_PROFILE" in
      agents) PARALLEL="4" ;;
      concur) PARALLEL="8" ;;
      *)      PARALLEL="1" ;;
    esac
  fi
  if [ -n "$KV_ARG" ]; then
    case "$KV_ARG" in
      auto|int8|k8v4) GLM_KV="$KV_ARG" ;;
      *) echo "Invalid --kv '${KV_ARG}' for glm53 (expected: auto, int8, or k8v4)" >&2; exit 1 ;;
    esac
  fi
  if [ "$BENCH_ON" = "1" ] && [ "$BENCH_CONCUR" = "0" ] && [ "$PARALLEL" -gt 1 ]; then
    if [ "$PARALLEL" -lt 4 ]; then
      BENCH_CONCUR="$PARALLEL"
    else
      BENCH_CONCUR="4"
    fi
  fi
else
  if [ -z "$MODEL_PROFILE" ] || [ "$MODEL_PROFILE" = "speed" ]; then
    MODEL_PROFILE="single"
  elif [ "$MODEL_PROFILE" != "single" ] && [ "$MODEL_PROFILE" != "concur" ]; then
    echo "Invalid --profile '${MODEL_PROFILE}' for ds41 (expected: single or concur)" >&2
    exit 1
  fi
  if [ -z "$PARALLEL" ]; then
    if [ "$MODEL_PROFILE" = "concur" ]; then
      PARALLEL="4"
    else
      PARALLEL="1"
    fi
  fi
  if [ "$BENCH_ON" = "1" ] && [ "$BENCH_CONCUR" = "0" ] && [ "$PARALLEL" -gt 1 ]; then
    BENCH_CONCUR="$PARALLEL"
  fi
fi

# ---------------------------------------------------------------------------
# 3. Resolve HF_TOKEN & model metadata
# ---------------------------------------------------------------------------
HF_TOKEN_SOURCE="none"
RESOLVED_HF_TOKEN="${HF_TOKEN:-}"
if [ -n "$RESOLVED_HF_TOKEN" ]; then
  HF_TOKEN_SOURCE="env"
elif [ -f "${SCRIPT_DIR}/.env" ]; then
  _env_token="$({ grep -E '^[[:space:]]*(export[[:space:]]+)?HF_TOKEN=' "${SCRIPT_DIR}/.env" || true; } | tail -n 1 | sed -E 's/^[[:space:]]*(export[[:space:]]+)?HF_TOKEN=//' | sed -E 's/^[[:space:]]+|[[:space:]]+$//g' | sed -E 's/^"(.*)"$/\1/; s/^'\''(.*)'\''$/\1/' || true)"
  if [ -n "$_env_token" ] && [ "$_env_token" != "hf_your_token_here" ]; then
    RESOLVED_HF_TOKEN="$_env_token"
    HF_TOKEN_SOURCE="${SCRIPT_DIR}/.env"
  fi
fi
if [ -z "$RESOLVED_HF_TOKEN" ] && [ -f "$HOME/.cache/huggingface/token" ]; then
  _cache_token="$(tr -d '\r\n' < "$HOME/.cache/huggingface/token")"
  if [ -n "$_cache_token" ]; then
    RESOLVED_HF_TOKEN="$_cache_token"
    HF_TOKEN_SOURCE="$HOME/.cache/huggingface/token"
  fi
fi

HF_REV=""
if [ "$MODEL_FAMILY" = "qwen4" ]; then
  HF_REPO="AtomicChat/Qwen4-35B-A3B-Uncensored-GGUF"
  MODEL_DIR="qwen4-35b-a3b-uncensored"
  case "$QWEN_QUANT" in
    q8_0)
      QWEN_LABEL="Q8_0"
      QWEN_SIZE_GB="60.0 GB"
      QWEN_ENTRY_FILE="Qwen4-35B-A3B-Uncensored-Q8_0-00001-of-00002.gguf"
      QWEN_PATTERNS="Qwen4-35B-A3B-Uncensored-Q8_0-00001-of-00002.gguf,Qwen4-35B-A3B-Uncensored-Q8_0-00002-of-00002.gguf"
      ;;
    q6_k)
      QWEN_LABEL="AD-Q6_K"
      QWEN_SIZE_GB="54.1 GB"
      QWEN_ENTRY_FILE="Qwen4-35B-A3B-Uncensored-AD-Q6_K-00001-of-00002.gguf"
      QWEN_PATTERNS="Qwen4-35B-A3B-Uncensored-AD-Q6_K-00001-of-00002.gguf,Qwen4-35B-A3B-Uncensored-AD-Q6_K-00002-of-00002.gguf"
      ;;
    q5_k_m)
      QWEN_LABEL="AD-Q5_K_M"
      QWEN_SIZE_GB="43.7 GB"
      QWEN_ENTRY_FILE="Qwen4-35B-A3B-Uncensored-AD-Q5_K_M.gguf"
      QWEN_PATTERNS="Qwen4-35B-A3B-Uncensored-AD-Q5_K_M.gguf"
      ;;
    q4_k_m)
      QWEN_LABEL="AD-Q4_K_M"
      QWEN_SIZE_GB="38.6 GB"
      QWEN_ENTRY_FILE="Qwen4-35B-A3B-Uncensored-AD-Q4_K_M.gguf"
      QWEN_PATTERNS="Qwen4-35B-A3B-Uncensored-AD-Q4_K_M.gguf"
      ;;
    iq4_xs)
      QWEN_LABEL="AD-IQ4_XS"
      QWEN_SIZE_GB="35.4 GB"
      QWEN_ENTRY_FILE="Qwen4-35B-A3B-Uncensored-AD-IQ4_XS.gguf"
      QWEN_PATTERNS="Qwen4-35B-A3B-Uncensored-AD-IQ4_XS.gguf"
      ;;
    iq3_s)
      QWEN_LABEL="AD-IQ3_S"
      QWEN_SIZE_GB="31.1 GB"
      QWEN_ENTRY_FILE="Qwen4-35B-A3B-Uncensored-AD-IQ3_S.gguf"
      QWEN_PATTERNS="Qwen4-35B-A3B-Uncensored-AD-IQ3_S.gguf"
      ;;
    iq2_xs)
      QWEN_LABEL="AD-IQ2_XS"
      QWEN_SIZE_GB="24.2 GB"
      QWEN_ENTRY_FILE="Qwen4-35B-A3B-Uncensored-AD-IQ2_XS.gguf"
      QWEN_PATTERNS="Qwen4-35B-A3B-Uncensored-AD-IQ2_XS.gguf"
      ;;
    iq2_xxs)
      QWEN_LABEL="AD-IQ2_XXS"
      QWEN_SIZE_GB="23.1 GB"
      QWEN_ENTRY_FILE="Qwen4-35B-A3B-Uncensored-AD-IQ2_XXS.gguf"
      QWEN_PATTERNS="Qwen4-35B-A3B-Uncensored-AD-IQ2_XXS.gguf"
      ;;
  esac
  TIER="$QWEN_LABEL"
  MODEL_NAME="qwen4-35b-a3b-uncensored-${QWEN_QUANT}"
  MODEL_TITLE="Qwen4-35B-A3B Uncensored"
  _vis_txt="vision=off"
  [ "$QWEN_VISION" = "1" ] && _vis_txt="vision=BF16"
  _mtp_txt="mtp=off"
  [ "$QWEN_MTP" = "1" ] && _mtp_txt="mtp=on"
  MODEL_TIER_DESC="${QWEN_LABEL} GGUF (${QWEN_SIZE_GB}, ${MODEL_ENGINE} llama.cpp, profile=${MODEL_PROFILE}, parallel=${PARALLEL}, kv=${QWEN_KV}, reasoning=${QWEN_REASONING}, ${_vis_txt}, ${_mtp_txt})"
  ENGINE_DESC="llama.cpp (${MODEL_ENGINE}, CUDA-12.8 sm_120a/90/80, kv-unified)"
elif [ "$MODEL_FAMILY" = "qwen4-nvfp4" ]; then
  HF_REPO="dealignai/Qwen4-35B-A3B-UNCENSORED-NVFP4"
  MODEL_DIR="qwen4-nvfp4-dealignai"
  TIER="NVFP4"
  MODEL_NAME="qwen4-35b-a3b-uncensored-nvfp4"
  MODEL_TITLE="Qwen4-35B-A3B Uncensored NVFP4"
  _hc_txt="hicache=off"
  if [ "$QWEN_NVFP4_HICACHE_GB" = "auto" ]; then
    _hc_txt="hicache=auto"
  elif [ "$QWEN_NVFP4_HICACHE_GB" != "0" ]; then
    _hc_txt="hicache=${QWEN_NVFP4_HICACHE_GB}GiB"
  fi
  MODEL_TIER_DESC="GPTQ-NVFP4 (46.9 GB, SGLang 1.0, profile=${MODEL_PROFILE}, spec=${QWEN_NVFP4_SPEC}, kv=${QWEN_NVFP4_KV}, moe=${QWEN_NVFP4_MOE}, RadixCache+LPM+L3/64, ${_hc_txt})"
  ENGINE_DESC="SGLang qwen4 day-0 cu130 (Blackwell sm_120, 1-32 agents)"
elif [ "$MODEL_FAMILY" = "glm53" ]; then
  TIER="$GLM_TIER"
  GLM_TIER_LABEL=""
  if [ "$GLM_VARIANT" = "stock" ]; then
    HF_REPO="turboderp/GLM-5.3-Flash-exl3"
    SPEC_MIN_P="0.90"
    MODEL_TITLE="GLM-5.3-Flash Self-Calibrated"
    case "$TIER" in
      2.51)
        HF_REV="sc_2.60bpw"
        MODEL_DIR="turboderp-sc-2.60bpw"
        MODEL_NAME="glm-5.3-flash-sc-2.60bpw"
        GLM_TIER_LABEL="sc_2.60 bpw (101.5 GiB)"
        ;;
      3.05)
        HF_REV="sc_3.10bpw"
        MODEL_DIR="turboderp-sc-3.10bpw"
        MODEL_NAME="glm-5.3-flash-sc-3.10bpw"
        GLM_TIER_LABEL="sc_3.10 bpw (119.2 GiB)"
        ;;
      4.05)
        HF_REV="sc_4.10bpw"
        MODEL_DIR="turboderp-sc-4.10bpw"
        MODEL_NAME="glm-5.3-flash-sc-4.10bpw"
        GLM_TIER_LABEL="sc_4.10 bpw (156.3 GiB)"
        ;;
    esac
  else
    HF_REV=""
    SPEC_MIN_P="0.95"
    MODEL_TITLE="GLM-5.3-Flash Uncensored"
    case "$TIER" in
      2.51)
        HF_REPO="MikeRoz/GLM-5.3-Flash-Uncensored-2.51bpw-h6-exl3"
        MODEL_DIR="MikeRoz-2.51bpw-uncensored"
        MODEL_NAME="glm-5.3-flash-uncensored-2.51bpw"
        GLM_TIER_LABEL="2.51 bpw (98.1 GiB)"
        ;;
      3.05)
        HF_REPO="MikeRoz/GLM-5.3-Flash-Uncensored-3.05bpw-h6-exl3"
        MODEL_DIR="MikeRoz-3.05bpw-uncensored"
        MODEL_NAME="glm-5.3-flash-uncensored-3.05bpw"
        GLM_TIER_LABEL="3.05 bpw (117.5 GiB)"
        ;;
      4.05)
        HF_REPO="MikeRoz/GLM-5.3-Flash-Uncensored-4.05bpw-h6-exl3"
        MODEL_DIR="MikeRoz-4.05bpw-uncensored"
        MODEL_NAME="glm-5.3-flash-uncensored-4.05bpw"
        GLM_TIER_LABEL="4.05 bpw (153.8 GiB)"
        ;;
    esac
  fi
  MODEL_TIER_DESC="${GLM_TIER_LABEL} EXL3 + DFlash2 Q6_K (variant=${GLM_VARIANT}, engine=${MODEL_ENGINE}, profile=${MODEL_PROFILE}, parallel=${PARALLEL}, kv=${GLM_KV})"
  if [ "$MODEL_ENGINE" = "v3" ]; then
    ENGINE_DESC="Project Maya Maxrio9 v3 (glm53-dflash-opt-v3, auto CUDA arch)"
  else
    ENGINE_DESC="Project Maya stock (mw00/project-maya, auto CUDA arch)"
  fi
else
  HF_REPO="orcarouter/DeepSeek-V4.1-Flash-1017-abliterated-GGUF"
  MODEL_DIR="ds41-abliterated"
  SPEC_MIN_P=""
  TIER="Mix-128G"
  MODEL_NAME="deepseek-v4.1-flash-abliterated"
  MODEL_TITLE="DeepSeek-V4.1-Flash Abliterated"
  MODEL_TIER_DESC="Mix-128G GGUF (tmpfs 114GB + /content 161GB Engram, profile=${MODEL_PROFILE}, parallel=${PARALLEL}, drafter=${DS4_DRAFTER}, SLOT_KEEP=1, INDEX_TC=1)"
  ENGINE_DESC="Project Maya (maya-ds4, auto CUDA arch)"
fi

printf '\n'
printf '%s╭──────────────────────────────────────────────────────────────────────╮%s\n' "$C_CYAN" "$C_RESET"
printf '%s│%s  %s%-45s · Colab Launcher%s      %s│%s\n' \
  "$C_CYAN" "$C_RESET" "$C_BOLD" "$MODEL_TITLE" "$C_RESET" "$C_CYAN" "$C_RESET"
printf '%s╰──────────────────────────────────────────────────────────────────────╯%s\n' "$C_CYAN" "$C_RESET"
printf '  %s%-12s%s %s%s%s\n' "$C_DIM" "Session" "$C_RESET" "$C_BOLD" "$SESSION" "$C_RESET"
printf '  %s%-12s%s %s\n' "$C_DIM" "GPU Target" "$C_RESET" "$(gpu_display_label "$GPU_PREF")"
printf '  %s%-12s%s %s\n' "$C_DIM" "Engine" "$C_RESET" "$ENGINE_DESC"
printf '  %s%-12s%s %s%s%s\n' "$C_DIM" "Model" "$C_RESET" "$C_CYAN" "$MODEL_NAME" "$C_RESET"
if [ -n "$HF_REV" ]; then
  printf '  %s%-12s%s %s %s@ %s%s\n' "$C_DIM" "HF Repo" "$C_RESET" "$HF_REPO" "$C_DIM" "$HF_REV" "$C_RESET"
else
  printf '  %s%-12s%s %s\n' "$C_DIM" "HF Repo" "$C_RESET" "$HF_REPO"
fi
printf '  %s%-12s%s %s\n' "$C_DIM" "Profile" "$C_RESET" "$MODEL_TIER_DESC"
printf '  %s%-12s%s %s\n' "$C_DIM" "Context" "$C_RESET" "$CTX"
printf '  %s%-12s%s %s\n' "$C_DIM" "Local Port" "$C_RESET" "$LOCAL_PORT"
if [ "$USE_PRESETS" = "0" ]; then
  printf '  %s%-12s%s %sbypassed (--no-preset)%s\n' "$C_DIM" "Preset" "$C_RESET" "$C_DIM" "$C_RESET"
elif [ "$PRESET_APPLIED" = "1" ]; then
  printf '  %s%-12s%s %ssaved (%s)%s\n' "$C_DIM" "Preset" "$C_RESET" "$C_GREEN" "$(settings_display_path)" "$C_RESET"
elif [ "$GLOBAL_SETTINGS_LOADED" = "1" ]; then
  printf '  %s%-12s%s %sglobal defaults (%s)%s\n' "$C_DIM" "Preset" "$C_RESET" "$C_CYAN" "$(settings_display_path)" "$C_RESET"
else
  printf '  %s%-12s%s %sbuilt-in defaults%s\n' "$C_DIM" "Preset" "$C_RESET" "$C_DIM" "$C_RESET"
fi
if [ -n "$RESOLVED_HF_TOKEN" ]; then
  printf '  %s%-12s%s %sconfigured (%s)%s\n' "$C_DIM" "HF Token" "$C_RESET" "$C_GREEN" "$HF_TOKEN_SOURCE" "$C_RESET"
else
  printf '  %s%-12s%s %snot set%s\n' "$C_DIM" "HF Token" "$C_RESET" "$C_YELLOW" "$C_RESET"
fi
if [ "$BENCH_ON" = "1" ]; then
  if [ "$BENCH_CONCUR" -gt 1 ]; then
    printf '  %s%-12s%s %s%s%s\n' "$C_DIM" "Smoke Bench" "$C_RESET" "$C_GREEN" "enabled (solo + ${BENCH_CONCUR}-way concurrent burst)" "$C_RESET"
  else
    printf '  %s%-12s%s %s%s%s\n' "$C_DIM" "Smoke Bench" "$C_RESET" "$C_GREEN" "enabled (solo TTFT + tok/s)" "$C_RESET"
  fi
fi
if [ "$MODEL_FAMILY" = "qwen4-nvfp4" ] && [ "$GPU_PREF" != "G4" ]; then
  printf '  %s%-12s%s %s! %s requires NVIDIA Blackwell (sm_100/sm_120, e.g. Colab G4); --gpu %s is unsupported.%s\n' \
    "$C_DIM" "Warning" "$C_RESET" "$C_YELLOW" "$HF_REPO" "$GPU_PREF" "$C_RESET"
fi

if [ "$DRY_RUN" = "1" ]; then
  printf '\n  %s[dry-run]%s Validation complete. No Colab VM was started.\n' "$C_CYAN" "$C_RESET"
  if [ "$MODEL_FAMILY" = "ds41" ] && [ -z "$RESOLVED_HF_TOKEN" ]; then
    printf '  %s[note]%s ds41 requires HF_TOKEN before launching (gated repo).\n' "$C_YELLOW" "$C_RESET"
  fi
  if [ "$MODEL_FAMILY" = "qwen4-nvfp4" ] && [ "$GPU_PREF" != "G4" ]; then
    printf '  %s[note]%s %s requires NVIDIA Blackwell (sm_100/sm_120, e.g. Colab G4). Use --gpu g4 or ./start.sh qwen4 --gpu %s.\n' \
      "$C_YELLOW" "$C_RESET" "$HF_REPO" "$(printf '%s' "$GPU_PREF" | tr '[:upper:]' '[:lower:]')"
  fi
  printf '\n'
  exit 0
fi

# Local pre-flight guard: reject qwen4-nvfp4 on non-Blackwell GPUs BEFORE allocating a billable VM
if [ "$MODEL_FAMILY" = "qwen4-nvfp4" ] && [ "$GPU_PREF" != "G4" ]; then
  printf '\n  %s✗%s %s requires NVIDIA Blackwell (sm_100/sm_120, e.g. Colab G4); --gpu %s is unsupported.\n' \
    "$C_RED" "$C_RESET" "$HF_REPO" "$GPU_PREF" >&2
  printf '    No Colab VM was started. Choose one of:\n' >&2
  printf '    - Blackwell G4 (NVFP4 + DFlash2): ./start.sh qwen4-nvfp4 --gpu g4\n' >&2
  printf '    - Hopper/Ampere (GGUF Q8_0):      ./start.sh qwen4 --gpu %s --quant q8_0\n\n' \
    "$(printf '%s' "$GPU_PREF" | tr '[:upper:]' '[:lower:]')" >&2
  exit 1
fi

if [ "$MODEL_FAMILY" = "ds41" ] && [ -z "$RESOLVED_HF_TOKEN" ]; then
  printf '\n  %s✗%s DeepSeek-V4.1-Flash Abliterated (%s) is a gated Hugging Face repo.\n' \
    "$C_YELLOW" "$C_RESET" "$HF_REPO" >&2
  printf '    Set HF_TOKEN before launching (no Colab VM was started):\n' >&2
  printf '    1. Accept terms at: https://huggingface.co/%s\n' "$HF_REPO" >&2
  printf '    2. Create %s/.env with: HF_TOKEN=hf_...\n' "$SCRIPT_DIR" >&2
  printf '       (or export HF_TOKEN=hf_..., or run hf auth login)\n' >&2
  printf '    3. Re-run: ./start.sh ds41\n\n' >&2
  exit 1
fi

if [ "$COLAB_CLI_OK" -ne 1 ]; then
  echo "[start] Error: colab CLI not found at '$COLAB_BIN'." >&2
  echo "[start] Install google-colab-cli or set COLAB_BIN=/path/to/colab." >&2
  exit 1
fi

ensure_ssh_key

# Prevent macOS idle sleep while provisioning & tunneling (automatically exits when $$ exits)
if [ "$(uname -s)" = "Darwin" ] && command -v caffeinate >/dev/null 2>&1; then
  caffeinate -i -w $$ >/dev/null 2>&1 &
fi

# ---------------------------------------------------------------------------
# 4. Fast, non-blocking GPU allocation with spinner, timeout, and auto-fallback
# ---------------------------------------------------------------------------
ALLOCATED_GPU=""

sleep_with_countdown() {
  local secs="$1"
  local attempt="$2"
  local label="$3"
  local spin_chars='⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏'
  local idx=0
  local rem="$secs"

  if [ "$LOCAL_IS_TTY" -eq 1 ]; then
    while [ "$rem" -gt 0 ]; do
      local f="${spin_chars:$((idx % 10)):1}"
      printf '\r  %s%s%s %s busy. Next check (#%s) in %02ds... %s(Ctrl+C to stop)%s\033[K' \
        "$C_YELLOW" "$f" "$C_RESET" "$label" "$attempt" "$rem" "$C_DIM" "$C_RESET"
      sleep 1
      rem=$((rem - 1))
      idx=$((idx + 1))
    done
    printf '\r\033[K'
  else
    printf '  %s busy. Waiting %ss before retry #%s...\n' "$label" "$secs" "$attempt"
    sleep "$secs"
  fi
}

try_assign_once() {
  local target_gpu="$1"
  local cycle="$2"
  local out_file="$3"
  local req_timeout="${COLAB_CLI_REQUEST_TIMEOUT:-35}"
  local cmd=("$COLAB_BIN" new -s "$SESSION" --gpu "$target_gpu")

  # NOTE: Never pass --high-mem for G4 or H100 (backend rejects shape=hm on G4; H100 already gives full RAM).
  # For A100, --high-mem requests the larger RAM shape.
  if [ "$target_gpu" = "A100" ]; then
    cmd+=(--high-mem)
  fi

  COLAB_CLI_ASSIGN_RETRIES=0 COLAB_CLI_REQUEST_TIMEOUT="$req_timeout" \
    "${cmd[@]}" > "$out_file" 2>&1 &
  local pid=$!

  local t0=$SECONDS
  local frames=('⠋' '⠙' '⠹' '⠸' '⠼' '⠴' '⠦' '⠧' '⠇' '⠏')
  local idx=0
  if [ "$LOCAL_IS_TTY" -eq 1 ]; then
    while kill -0 "$pid" 2>/dev/null; do
      local elapsed=$((SECONDS - t0))
      printf '\r\033[K  %s%s%s Requesting %s%s%s (cycle #%s, %s)... %s%02d:%02d%s' \
        "$C_CYAN" "${frames[$idx]}" "$C_RESET" \
        "$C_BOLD" "$target_gpu" "$C_RESET" \
        "$cycle" "$(gpu_rate_label "$target_gpu")" \
        "$C_DIM" $((elapsed / 60)) $((elapsed % 60)) "$C_RESET"
      idx=$(( (idx + 1) % ${#frames[@]} ))
      sleep 0.15
    done
    printf '\r\033[K'
  else
    printf '  Requesting %s (cycle #%s)...\n' "$target_gpu" "$cycle"
  fi

  local rc=0
  wait "$pid" || rc=$?
  return "$rc"
}

create_gpu_session() {
  local cycle=1
  local base_delays=(10 12 15 18 22)
  local max_cap="${COLAB_WAIT_CAP:-25}"
  local custom_base="${COLAB_RETRY_BASE:-}"
  local max_attempts="${COLAB_MAX_ATTEMPTS:-0}"

  local candidates=()
  if [ "$GPU_PREF" = "auto" ]; then
    read -r -a candidates <<< "${COLAB_GPU_ORDER:-G4 H100}"
  else
    candidates=("$GPU_PREF")
  fi

  local cand_desc="" c
  for c in "${candidates[@]}"; do
    cand_desc="${cand_desc:+${cand_desc} → }${c}"
  done
  printf '\n  %s▸%s Allocating Colab session %s%s%s (%s)...\n' \
    "$C_YELLOW" "$C_RESET" "$C_BOLD" "$SESSION" "$C_RESET" "$cand_desc"

  local out_file
  out_file="$(mktemp)"

  while true; do
    local next_candidates=()
    local had_retryable=0

    for gpu in "${candidates[@]}"; do
      local rc=0
      try_assign_once "$gpu" "$cycle" "$out_file" || rc=$?
      local out
      out="$(cat "$out_file" 2>/dev/null || true)"

      if [ "$rc" -eq 0 ] && ! grep -qiE "Error:|Traceback|Service Unavailable|Allocation refused|Backend rejected" <<<"$out"; then
        ALLOCATED_GPU="$gpu"
        rm -f "$out_file"
        printf '  %s✓%s Colab %s%s%s session %s%s%s allocated (cycle #%s)\n' \
          "$C_GREEN" "$C_RESET" "$C_BOLD" "$gpu" "$C_RESET" "$C_BOLD" "$SESSION" "$C_RESET" "$cycle"
        notify_mac "Colab ${gpu} Allocated" "${SESSION} allocated (cycle #${cycle}) — provisioning ${MODEL_TITLE}" "Glass"
        return 0
      fi

      local clean_err
      clean_err="$(printf '%s\n' "$out" | sed -E '/^[╭│╰]/d' | tr '\n' ' ' | tr -s ' ')"

      # Fatal account / auth / rate-limit errors -> hard stop
      if grep -qiE "TooManyAssignmentsError|Too Many Requests|Unauthorized|Forbidden|invalid_grant|token.*expired|HTTP[^0-9]*(401|403|429)" <<<"$clean_err"; then
        rm -f "$out_file"
        printf '\n  %s✗%s Colab rejected allocation (hard stop, not retrying):\n' "$C_YELLOW" "$C_RESET" >&2
        printf '%s\n' "$out" >&2
        notify_mac "Colab Allocation Failed" "${SESSION}: allocation rejected (auth/quota/rate limit)" "Basso"
        return 1
      fi

      # Entitlement / unsupported accelerator on this account -> drop this GPU if other candidates exist
      if grep -qiE "Backend rejected|not entitled|no quota|insufficient|Allocation refused|precondition failed" <<<"$clean_err"; then
        if [ "${#candidates[@]}" -gt 1 ]; then
          printf '  %s!%s %s unavailable/unentitled on this account — skipping %s\n' \
            "$C_YELLOW" "$C_RESET" "$gpu" "$gpu"
          continue
        fi
        rm -f "$out_file"
        printf '\n  %s✗%s Colab rejected allocation for %s:\n' "$C_YELLOW" "$C_RESET" "$gpu" >&2
        printf '%s\n' "$out" >&2
        notify_mac "Colab Allocation Failed" "${SESSION}: ${gpu} rejected by Colab" "Basso"
        return 1
      fi

      # Retryable capacity / timeout error
      if [ "$WAIT_FOR_GPU" = "1" ] && grep -qiE "Service[[:space:]]*Unavailable|503|502|504|ReadTimeout|timed out|Temporary|capacity|Resource[[:space:]]*Exhausted" <<<"$clean_err"; then
        had_retryable=1
        next_candidates+=("$gpu")
        if [ "${#candidates[@]}" -gt 1 ]; then
          printf '  %s·%s %s busy (503/timeout), trying next candidate...\n' "$C_DIM" "$C_RESET" "$gpu"
          sleep 2
        fi
        continue
      fi

      rm -f "$out_file"
      printf '\n  %s✗%s Failed to create Colab %s session:\n' "$C_YELLOW" "$C_RESET" "$gpu" >&2
      printf '%s\n' "$out" >&2
      notify_mac "Colab Allocation Failed" "${SESSION}: failed to create Colab ${gpu} session" "Basso"
      return 1
    done

    if [ "${#next_candidates[@]}" -eq 0 ] || [ "$had_retryable" -eq 0 ]; then
      rm -f "$out_file"
      printf '\n  %s✗%s No eligible GPU candidates remaining.\n' "$C_YELLOW" "$C_RESET" >&2
      notify_mac "Colab Allocation Failed" "${SESSION}: no eligible GPU candidates remaining" "Basso"
      return 1
    fi

    candidates=("${next_candidates[@]}")

    if [ "$max_attempts" -gt 0 ] && [ "$cycle" -ge "$max_attempts" ]; then
      rm -f "$out_file"
      printf '\n  %s✗%s Reached COLAB_MAX_ATTEMPTS=%s without an available GPU.\n' "$C_YELLOW" "$C_RESET" "$max_attempts" >&2
      notify_mac "Colab Allocation Failed" "${SESSION}: reached COLAB_MAX_ATTEMPTS=${max_attempts}" "Basso"
      return 1
    fi

    local delay
    if [ -n "$custom_base" ]; then
      delay="$custom_base"
    else
      local idx=$((cycle - 1))
      if [ "$idx" -ge "${#base_delays[@]}" ]; then
        idx=$((${#base_delays[@]} - 1))
      fi
      delay="${base_delays[$idx]}"
      if [ "$delay" -ge 8 ]; then
        local jitter=$(( (RANDOM % 5) - 2 ))
        delay=$((delay + jitter))
      fi
    fi
    if [ "$delay" -gt "$max_cap" ]; then
      delay="$max_cap"
    fi
    [ "$delay" -lt 3 ] && delay=3

    cycle=$((cycle + 1))
    local label_str
    label_str="$(IFS='/'; printf '%s' "${candidates[*]}")"
    sleep_with_countdown "$delay" "$cycle" "$label_str"
  done
}

CREATED_NEW_SESSION="0"
session_rc=0
if [ -n "$CACHED_SESSIONS_OUT" ] && grep -qiE "no active sessions" <<<"$CACHED_SESSIONS_OUT"; then
  session_rc=1
  session_check="no active sessions"
else
  session_check="$("$COLAB_BIN" status -s "$SESSION" 2>&1)" || session_rc=$?
fi
if [ "$session_rc" -ne 0 ] || grep -qiE "not found|no active sessions|does not exist" <<<"$session_check"; then
  create_gpu_session
  CREATED_NEW_SESSION="1"
else
  # Detect GPU of already-running session
  _detected_hw="$(sed -nE 's/.*Hardware:[[:space:]]*([A-Za-z0-9]+).*/\1/p' <<<"$session_check" | head -n 1)"
  ALLOCATED_GPU="${_detected_hw:-$GPU_PREF}"
fi

printf '\n'
if [ "$CREATED_NEW_SESSION" = "1" ]; then
  if status_out="$("$COLAB_BIN" status -s "$SESSION" 2>&1)"; then
    while IFS= read -r line; do
      [ -n "$line" ] && printf '  %s%s%s\n' "$C_DIM" "$line" "$C_RESET"
    done <<< "$status_out"
    if [ -z "$ALLOCATED_GPU" ] || [ "$ALLOCATED_GPU" = "auto" ]; then
      _detected_hw="$(sed -nE 's/.*Hardware:[[:space:]]*([A-Za-z0-9]+).*/\1/p' <<<"$status_out" | head -n 1)"
      [ -n "$_detected_hw" ] && ALLOCATED_GPU="$_detected_hw"
    fi
  fi
  if usage_out="$("$COLAB_BIN" usage 2>&1)"; then
    while IFS= read -r line; do
      [ -n "$line" ] && printf '  %s%s%s\n' "$C_DIM" "$line" "$C_RESET"
    done <<< "$usage_out"
  fi
else
  while IFS= read -r line; do
    [ -n "$line" ] && printf '  %s%s%s\n' "$C_DIM" "$line" "$C_RESET"
  done <<< "$session_check"
  if [ -n "$CACHED_USAGE_OUT" ]; then
    while IFS= read -r line; do
      [ -n "$line" ] && printf '  %s%s%s\n' "$C_DIM" "$line" "$C_RESET"
    done <<< "$CACHED_USAGE_OUT"
  fi
fi

ALLOCATED_GPU="${ALLOCATED_GPU:-G4}"
GPU_LABEL="$(gpu_display_label "$ALLOCATED_GPU")"
GPU_RATE="$(gpu_rate_label "$ALLOCATED_GPU")"

REMOTE_SCRIPT_FILE="$(mktemp)"
chmod 600 "$REMOTE_SCRIPT_FILE"
trap 'rm -f "$REMOTE_SCRIPT_FILE"' EXIT

# Forward secrets & optional override env vars securely via stdin script (never in remote argv)
RESOLVED_HF_TOKEN="$RESOLVED_HF_TOKEN" python3 - <<'PY' > "$REMOTE_SCRIPT_FILE"
import os, shlex

fwd = [
    ("HF_TOKEN", os.environ.get("RESOLVED_HF_TOKEN", "")),
    ("SGLANG_GIT_REPO", os.environ.get("SGLANG_GIT_REPO", "")),
    ("SGLANG_GIT_REF", os.environ.get("SGLANG_GIT_REF", "")),
    ("SGLANG_WHL_INDEX", os.environ.get("SGLANG_WHL_INDEX", "")),
    ("SGLANG_PIP_SPEC", os.environ.get("SGLANG_PIP_SPEC", "")),
    ("MAYA_REPO", os.environ.get("MAYA_REPO", "")),
    ("MAYA_REF", os.environ.get("MAYA_REF", "")),
    ("LLAMA_CPP_TAG", os.environ.get("LLAMA_CPP_TAG", "")),
    ("LLAMA_CPP_PREBUILT", os.environ.get("LLAMA_CPP_PREBUILT", "")),
]
for k, v in fwd:
    if v:
        print(f"export {k}={shlex.quote(v)}")
PY

# ---------------------------------------------------------------------------
# 5. Remote provisioning scripts per model family (with auto CUDA arch & VRAM)
# ---------------------------------------------------------------------------
if [ "$MODEL_FAMILY" = "qwen4" ]; then
  cat >> "$REMOTE_SCRIPT_FILE" <<'REMOTE_EOF'
set -euo pipefail
HF_REPO="$1"
MODEL_DIR="$2"
QWEN_QUANT="$3"
ENTRY_FILE="$4"
PATTERNS_CSV="$5"
MODEL_NAME="$6"
CTX="$7"
REASONING_MODE="$8"
VISION_ON="$9"
MTP_ON="${10}"
ENGINE_MODE="${11:-prebuilt}"
PARALLEL="${12:-4}"
KV_TYPE="${13:-q8_0}"
IS_TTY="${14:-0}"
[ -n "${NO_COLOR:-}" ] && IS_TTY=0

if [ "$IS_TTY" -eq 1 ]; then
  C_RESET=$'\033[0m'
  C_BOLD=$'\033[1m'
  C_DIM=$'\033[2m'
  C_CYAN=$'\033[36m'
  C_GREEN=$'\033[32m'
  C_YELLOW=$'\033[33m'
  C_RED=$'\033[31m'
else
  C_RESET=""
  C_BOLD=""
  C_DIM=""
  C_CYAN=""
  C_GREEN=""
  C_YELLOW=""
  C_RED=""
fi

cleanup_line() {
  [ "$IS_TTY" -eq 1 ] && printf '\r\033[K' || true
}
trap 'cleanup_line; pkill -P $$ 2>/dev/null || true; exit 130' INT TERM

fmt_duration() {
  local s="${1:-0}"
  printf '%02d:%02d' $((s / 60)) $((s % 60))
}

step_header() {
  printf '\n%s[%s/5]%s %s%s%s\n' "$C_CYAN$C_BOLD" "$1" "$C_RESET" "$C_BOLD" "$2" "$C_RESET"
}

step_ok() {
  printf '  %s✓%s %s\n' "$C_GREEN" "$C_RESET" "$1"
}

step_warn() {
  printf '  %s!%s %s\n' "$C_YELLOW" "$C_RESET" "$1"
}

fail_with_log() {
  local msg="$1"
  local logfile="$2"
  local lines="${3:-50}"
  cleanup_line
  printf '  %s✗ %s%s\n' "$C_RED" "$msg" "$C_RESET" >&2
  if [ -f "$logfile" ]; then
    printf 'Last %s lines of %s:\n' "$lines" "$logfile" >&2
    tail -n "$lines" "$logfile" >&2 || true
  fi
  exit 42
}

stop_all_engines() {
  local pat='sglang\.launch_server|sglang serve|sglang::|llama-server|build/maya(-ds4)?([[:space:]]|$)|serve/server\.py'
  local pids="" pid i=0
  find_engine_pids() {
    pgrep -f "$pat" 2>/dev/null | awk -v me="$$" -v p="$PPID" '$1 != me && $1 != p' || true
  }
  pids="$(find_engine_pids)"
  [ -z "$pids" ] && return 0
  while IFS= read -r pid; do
    [ -n "$pid" ] && kill -TERM "$pid" 2>/dev/null || true
  done <<< "$pids"
  while [ "$i" -lt 30 ]; do
    pids="$(find_engine_pids)"
    [ -z "$pids" ] && return 0
    sleep 0.5
    i=$((i + 1))
  done
  pids="$(find_engine_pids)"
  if [ -n "$pids" ]; then
    while IFS= read -r pid; do
      [ -n "$pid" ] && kill -KILL "$pid" 2>/dev/null || true
    done <<< "$pids"
    sleep 0.5
  fi
}

LAST_DURATION=0
run_with_spinner() {
  local label="$1"
  local logfile="$2"
  shift 2
  local t0=$SECONDS
  "$@" > "$logfile" 2>&1 &
  local pid=$!
  local frames=('⠋' '⠙' '⠹' '⠸' '⠼' '⠴' '⠦' '⠧' '⠇' '⠏')
  local idx=0
  if [ "$IS_TTY" -eq 1 ]; then
    while kill -0 "$pid" 2>/dev/null; do
      local elapsed=$((SECONDS - t0))
      printf '\r\033[K  %s%s%s %s %s%s%s' \
        "$C_CYAN" "${frames[$idx]}" "$C_RESET" \
        "$label" \
        "$C_DIM" "$(fmt_duration "$elapsed")" "$C_RESET"
      idx=$(( (idx + 1) % ${#frames[@]} ))
      sleep 0.15
    done
    printf '\r\033[K'
  else
    printf '  %s\n' "$label"
  fi
  local rc=0
  wait "$pid" || rc=$?
  LAST_DURATION=$((SECONDS - t0))
  return "$rc"
}

run_parallel_2() {
  local label1="$1" log1="$2" fn1="$3"
  local label2="$4" log2="$5" fn2="$6"
  local t0=$SECONDS
  "$fn1" > "$log1" 2>&1 &
  local pid1=$!
  "$fn2" > "$log2" 2>&1 &
  local pid2=$!
  local frames=('⠋' '⠙' '⠹' '⠸' '⠼' '⠴' '⠦' '⠧' '⠇' '⠏')
  local idx=0 last_log=0
  if [ "$IS_TTY" -eq 0 ]; then
    printf '  ▸ [parallel] %s  +  %s\n' "$label1" "$label2"
  fi
  while kill -0 "$pid1" 2>/dev/null || kill -0 "$pid2" 2>/dev/null; do
    local elapsed=$((SECONDS - t0))
    local s1="done" s2="done"
    kill -0 "$pid1" 2>/dev/null && s1="running"
    kill -0 "$pid2" 2>/dev/null && s2="running"
    if [ "$IS_TTY" -eq 1 ]; then
      printf '\r\033[K  %s%s%s %s [%s] · %s [%s] %s%s%s' \
        "$C_CYAN" "${frames[$idx]}" "$C_RESET" \
        "$label1" "$s1" "$label2" "$s2" \
        "$C_DIM" "$(fmt_duration "$elapsed")" "$C_RESET"
      idx=$(( (idx + 1) % ${#frames[@]} ))
      sleep 0.2
    else
      if [ "$elapsed" -gt 0 ] && [ $((elapsed / 30)) -gt "$last_log" ]; then
        last_log=$((elapsed / 30))
        printf '  [parallel %s] %s=%s | %s=%s\n' "$(fmt_duration "$elapsed")" "$label1" "$s1" "$label2" "$s2"
      fi
      sleep 2
    fi
  done
  cleanup_line
  local rc1=0 rc2=0
  wait "$pid1" || rc1=$?
  wait "$pid2" || rc2=$?
  LAST_DURATION=$((SECONDS - t0))
  if [ "$rc1" -ne 0 ]; then
    fail_with_log "${label1} failed (rc=${rc1})." "$log1" 60
  fi
  if [ "$rc2" -ne 0 ]; then
    fail_with_log "${label2} failed (rc=${rc2})." "$log2" 60
  fi
}

export PATH="/usr/local/cuda/bin:$HOME/.local/bin:$HOME/.cargo/bin:/usr/local/bin:/usr/bin:/bin:$PATH"
export HF_XET_HIGH_PERFORMANCE=1

# Auto-detect GPU compute capability, VRAM, and CPU cores on the allocated VM
GPU_NAME="$(nvidia-smi --query-gpu=name --format=csv,noheader 2>/dev/null | head -n 1 | xargs || echo 'Unknown GPU')"
VRAM_MIB="$(nvidia-smi --query-gpu=memory.total --format=csv,noheader,nounits 2>/dev/null | head -n 1 | tr -dc '0-9' || echo '96000')"
[ -z "$VRAM_MIB" ] && VRAM_MIB="96000"
CUDA_ARCH="$(nvidia-smi --query-gpu=compute_cap --format=csv,noheader 2>/dev/null | head -n 1 | tr -d '. \r\n' || echo '120')"
[ -z "$CUDA_ARCH" ] && CUDA_ARCH="120"
NPROC="$(nproc 2>/dev/null || echo 16)"
BUILD_JOBS="$NPROC"
[ "$BUILD_JOBS" -gt 24 ] && BUILD_JOBS=24
RUN_THREADS="$((NPROC / 2))"
[ "$RUN_THREADS" -lt 4 ] && RUN_THREADS=4
[ "$RUN_THREADS" -gt 16 ] && RUN_THREADS=16

# Gracefully stop any previous servers & free space from other model families
stop_all_engines
if mountpoint -q /mnt/ds4-ram 2>/dev/null; then
  umount /mnt/ds4-ram 2>/dev/null || rm -rf /mnt/ds4-ram/* 2>/dev/null || true
fi
rm -rf /dev/shm/ds4-ram /dev/shm/maya-slots /content/models/ds41-* /content/models/MikeRoz-* /content/models/turboderp-* /content/models/dflash2 /content/models/qwen4-nvfp4-* 2>/dev/null || true

step_header 1 "Checking uv, hf_xet & dependencies (${GPU_NAME}, sm_${CUDA_ARCH}, $((VRAM_MIB / 1024)) GiB VRAM)"
install_deps() {
  if ! command -v curl >/dev/null 2>&1 || ! command -v tar >/dev/null 2>&1; then
    apt-get -qq update
    apt-get -qq install -y curl tar ca-certificates
  fi
  if ! command -v uv >/dev/null 2>&1; then
    curl -LsSf https://astral.sh/uv/install.sh | sh
    export PATH="$HOME/.local/bin:$HOME/.cargo/bin:$PATH"
  fi
  if ! python3 -c "import huggingface_hub, hf_xet, tqdm" 2>/dev/null; then
    uv pip install --system --break-system-packages -q huggingface_hub hf_xet tqdm 2>/dev/null || \
      pip -q install -U huggingface_hub hf_xet tqdm
  fi
}
if command -v curl >/dev/null 2>&1 && python3 -c "import huggingface_hub, hf_xet, tqdm" 2>/dev/null; then
  step_ok "Cached (hf_xet enabled)"
else
  run_with_spinner "Installing fast HF transfer stack (uv + hf_xet)..." /content/llama-deps.log install_deps || \
    fail_with_log "Failed to install tools/dependencies." /content/llama-deps.log 50
  step_ok "Dependencies ready in $(fmt_duration "$LAST_DURATION")"
fi

DST_DIR="/content/models/${MODEL_DIR}"
mkdir -p "$DST_DIR"
MMPROJ_FILE="mmproj-Qwen4-35B-A3B-BF16.gguf"
PULL_PATTERNS="$PATTERNS_CSV"
if [ "$VISION_ON" = "1" ]; then
  PULL_PATTERNS="${PULL_PATTERNS},${MMPROJ_FILE}"
fi

for f in "$DST_DIR"/*.gguf; do
  [ -e "$f" ] || continue
  base="$(basename "$f")"
  if [[ ",${PULL_PATTERNS}," != *",${base},"* ]]; then
    rm -f "$f"
  fi
done

need_dl=0
IFS=',' read -r -a _pat_arr <<< "$PULL_PATTERNS"
for p in "${_pat_arr[@]}"; do
  [ -f "${DST_DIR}/${p}" ] || need_dl=1
done
[ -f "${DST_DIR}/.dl_${QWEN_QUANT}_v${VISION_ON}" ] || need_dl=1

LLAMA_BIN_FILE="/content/.llama_server_bin"
USE_PREBUILT=1
[ "$ENGINE_MODE" = "source" ] && USE_PREBUILT=0
[ "${LLAMA_CPP_PREBUILT:-1}" = "0" ] && USE_PREBUILT=0

need_engine=1
if [ -f "$LLAMA_BIN_FILE" ]; then
  _prev_bin="$(cat "$LLAMA_BIN_FILE" 2>/dev/null || true)"
  if [ -n "$_prev_bin" ] && [ -x "$_prev_bin" ]; then
    if [ "$USE_PREBUILT" -eq 1 ] && [ -f "/content/llama-prebuilt/.prebuilt_${LLAMA_CPP_TAG:-auto}" ] && [[ "$_prev_bin" == /content/llama-prebuilt/* ]]; then
      need_engine=0
    elif [ "$USE_PREBUILT" -eq 0 ] && [ -f "/content/llama.cpp/build/.arch_${CUDA_ARCH}" ] && [ "$_prev_bin" = "/content/llama.cpp/build/bin/llama-server" ]; then
      need_engine=0
    fi
  fi
fi

build_llama_source() {
  if ! command -v ninja >/dev/null 2>&1 || ! command -v cmake >/dev/null 2>&1 || ! command -v g++ >/dev/null 2>&1; then
    apt-get -qq update
    apt-get -qq install -y ninja-build cmake build-essential
  fi
  if [ ! -f /content/llama.cpp/CMakeLists.txt ]; then
    rm -rf /content/llama.cpp
    git clone --depth 1 https://github.com/ggml-org/llama.cpp.git /content/llama.cpp
  fi
  cd /content/llama.cpp
  rm -rf /content/llama.cpp/build
  cmake -G Ninja -S . -B build \
    -DCMAKE_BUILD_TYPE=Release \
    -DGGML_CUDA=ON \
    -DCMAKE_CUDA_ARCHITECTURES="${CUDA_ARCH}" \
    -DLLAMA_BUILD_SERVER=ON \
    -DLLAMA_BUILD_TESTS=OFF \
    -DLLAMA_BUILD_EXAMPLES=OFF \
    -DLLAMA_OPENSSL=OFF \
    -DCMAKE_CUDA_COMPILER=/usr/local/cuda/bin/nvcc \
    -DCUDAToolkit_ROOT=/usr/local/cuda
  cmake --build build --target llama-server -j "${BUILD_JOBS}"
  touch "build/.arch_${CUDA_ARCH}"
  printf '%s\n' "/content/llama.cpp/build/bin/llama-server" > "$LLAMA_BIN_FILE"
}

setup_llama_prebuilt() {
  local pre_dir="/content/llama-prebuilt"
  rm -rf "$pre_dir"
  mkdir -p "$pre_dir"
  local urls_out bin_url cudart_url tag
  urls_out="$(LLAMA_CPP_TAG="${LLAMA_CPP_TAG:-}" python3 - <<'PY'
import json, os, urllib.request

req_tag = os.environ.get("LLAMA_CPP_TAG", "").strip()
headers = {"User-Agent": "colab-serve-launcher", "Accept": "application/vnd.github+json"}

def fetch_json(url):
    req = urllib.request.Request(url, headers=headers)
    with urllib.request.urlopen(req, timeout=20) as r:
        return json.loads(r.read().decode("utf-8"))

def find_assets(rel):
    tag = rel.get("tag_name", "")
    bin_u = ""
    crt_u = ""
    for a in rel.get("assets", []):
        name = a.get("name", "")
        u = a.get("browser_download_url", "")
        if name.endswith("-bin-ubuntu-cuda-12.8-x64.tar.gz"):
            if name.startswith("cudart-"):
                crt_u = u
            elif name.startswith("llama-"):
                bin_u = u
    return tag, bin_u, crt_u

tag = bin_u = crt_u = ""
if req_tag:
    rel = fetch_json(f"https://api.github.com/repos/ggml-org/llama.cpp/releases/tags/{req_tag}")
    tag, bin_u, crt_u = find_assets(rel)
else:
    rels = fetch_json("https://api.github.com/repos/ggml-org/llama.cpp/releases?per_page=12")
    for rel in rels:
        t, b, c = find_assets(rel)
        if b:
            tag, bin_u, crt_u = t, b, c
            break
    if not bin_u:
        # Fallback to stable v1.1.1 nightly-tag.txt pointer (b12977)
        rel = fetch_json("https://api.github.com/repos/ggml-org/llama.cpp/releases/tags/b12977")
        tag, bin_u, crt_u = find_assets(rel)

if not bin_u:
    raise SystemExit("No ubuntu-cuda-12.8-x64 asset found")
print(tag)
print(bin_u)
print(crt_u)
PY
)" || return 1

  tag="$(printf '%s\n' "$urls_out" | sed -n '1p')"
  bin_url="$(printf '%s\n' "$urls_out" | sed -n '2p')"
  cudart_url="$(printf '%s\n' "$urls_out" | sed -n '3p')"
  echo "[prebuilt] Downloading llama.cpp ${tag} (ubuntu-cuda-12.8-x64, native sm_120a + sm_90 + sm_80)..."
  curl -fSL -o "${pre_dir}/llama.tar.gz" "$bin_url"
  tar -xzf "${pre_dir}/llama.tar.gz" -C "$pre_dir"
  rm -f "${pre_dir}/llama.tar.gz"

  local srv_bin
  srv_bin="$(find "$pre_dir" -maxdepth 4 -type f -name 'llama-server' -perm -111 | head -n 1 || true)"
  [ -n "$srv_bin" ] || return 1
  local bin_dir
  bin_dir="$(dirname "$srv_bin")"

  # Only download the 594 MB cudart tarball if system CUDA 12 libs are absent
  local _ldcfg
  _ldcfg="$(ldconfig -p 2>/dev/null || true)"
  if ! (grep -q 'libcudart\.so\.12' <<<"$_ldcfg" && grep -q 'libcublas\.so\.12' <<<"$_ldcfg"); then
    if [ -n "$cudart_url" ]; then
      echo "[prebuilt] System CUDA 12 runtime libs missing; fetching cudart bundle..."
      curl -fSL -o "${pre_dir}/cudart.tar.gz" "$cudart_url"
      rm -rf "${pre_dir}/cudart_tmp"
      mkdir -p "${pre_dir}/cudart_tmp"
      tar -xzf "${pre_dir}/cudart.tar.gz" -C "${pre_dir}/cudart_tmp"
      find "${pre_dir}/cudart_tmp" \( -type f -o -type l \) -name '*.so*' -exec mv -f {} "$bin_dir"/ \;
      rm -rf "${pre_dir}/cudart_tmp" "${pre_dir}/cudart.tar.gz"
    fi
  else
    echo "[prebuilt] Reusing system libcudart.so.12 + libcublas.so.12 (skipped 594 MB cudart download)"
  fi

  # Smoke test glibc + CUDA device visibility
  if ! LD_LIBRARY_PATH="${bin_dir}:/usr/local/cuda/lib64:${LD_LIBRARY_PATH:-}" "$srv_bin" --version >/dev/null 2>&1; then
    echo "[prebuilt] Smoke test (--version) failed (likely glibc mismatch); will fall back to source build."
    return 1
  fi
  local _devs
  _devs="$(LD_LIBRARY_PATH="${bin_dir}:/usr/local/cuda/lib64:${LD_LIBRARY_PATH:-}" "$srv_bin" --list-devices 2>&1 || true)"
  if ! grep -qiE 'CUDA|RTX|H100|A100|Blackwell|Hopper|Ampere|NVIDIA' <<<"$_devs"; then
    echo "[prebuilt] Smoke test (--list-devices) found no CUDA GPU; will fall back to source build."
    return 1
  fi

  touch "${pre_dir}/.prebuilt_${LLAMA_CPP_TAG:-auto}"
  printf '%s\n' "$srv_bin" > "$LLAMA_BIN_FILE"
  echo "[prebuilt] Verified ${srv_bin} (${tag})"
}

setup_llama_engine_job() {
  if [ "$need_engine" -eq 0 ]; then
    echo "llama-server cached"
    return 0
  fi
  if [ "$USE_PREBUILT" -eq 1 ]; then
    if setup_llama_prebuilt; then
      return 0
    fi
    echo "[fallback] Prebuilt binary unavailable or incompatible; compiling llama.cpp from source for sm_${CUDA_ARCH}..."
  fi
  build_llama_source
}

download_qwen4_job() {
  if [ "$need_dl" -eq 0 ]; then
    echo "GGUF weights cached"
    return 0
  fi
  env HF_XET_HIGH_PERFORMANCE=1 python3 - "$HF_REPO" "$DST_DIR" "$PULL_PATTERNS" <<'PY'
import os, sys

repo, dst, patterns_csv = sys.argv[1], sys.argv[2], sys.argv[3]
patterns = [p for p in patterns_csv.split(",") if p]
os.environ["HF_HUB_DISABLE_PROGRESS_BARS"] = "1"

from huggingface_hub import snapshot_download

kwargs = {
    "repo_id": repo,
    "local_dir": dst,
    "allow_patterns": patterns,
    "max_workers": 8,
}
if os.environ.get("HF_TOKEN"):
    kwargs["token"] = os.environ["HF_TOKEN"]
snapshot_download(**kwargs)
PY
  rm -f "${DST_DIR}"/.dl_* 2>/dev/null || true
  touch "${DST_DIR}/.dl_${QWEN_QUANT}_v${VISION_ON}"
}

step_header 2 "Engine setup (llama.cpp ${ENGINE_MODE}) + Step 3 Download (${HF_REPO} ${QWEN_QUANT}) in parallel"
if [ "$need_engine" -eq 0 ] && [ "$need_dl" -eq 0 ]; then
  step_ok "Both llama-server and GGUF weights cached"
else
  run_parallel_2 \
    "llama-server (${ENGINE_MODE})" /content/llama-build.log setup_llama_engine_job \
    "GGUF download (${QWEN_QUANT})" /content/llama-dl.log download_qwen4_job
  step_ok "Engine + weights ready in $(fmt_duration "$LAST_DURATION")"
fi

LLAMA_SERVER_BIN="$(cat "$LLAMA_BIN_FILE")"
LLAMA_LIB_DIR="$(dirname "$LLAMA_SERVER_BIN")"
step_header 3 "Verified engine binary & model files"
step_ok "Binary: ${LLAMA_SERVER_BIN} | Weights: ${DST_DIR}"

step_header 4 "Configuring llama-server ($((VRAM_MIB / 1024)) GiB VRAM, parallel=${PARALLEL}, kv-unified)"
if [ "$REASONING_MODE" = "off" ]; then
  TEMP="0.7"
  TOP_P="0.80"
  PRESENCE_PENALTY="1.5"
else
  TEMP="1.0"
  TOP_P="0.95"
  PRESENCE_PENALTY="0.0"
fi

# Estimate total downloaded GGUF size in MiB to decide full-VRAM --no-mmap vs PLE-offload
MODEL_MIB="$(du -sm "$DST_DIR" | awk '{print $1}')"
LAZY_MODE="off"
EXTRA_OFFLOAD=()
USE_NO_MMAP=0
if [ "$((MODEL_MIB + 6144))" -gt "$VRAM_MIB" ]; then
  LAZY_MODE="auto"
  EXTRA_OFFLOAD=(-ot "per_layer_token_embd=CPU")
elif [ "$((MODEL_MIB + 12288))" -lt "$VRAM_MIB" ]; then
  USE_NO_MMAP=1
fi

# Size unified KV pool generously so --parallel > 1 NEVER slashes per-slot context
EFF_CTX="$CTX"
UNIFIED_PER_SLOT=""
if [ "$PARALLEL" -gt 1 ]; then
  if [ "$CTX" -eq 262144 ] && [ "$VRAM_MIB" -ge 88000 ]; then
    EFF_CTX="524288"
    UNIFIED_PER_SLOT="262144"
  elif [ "$CTX" -eq 131072 ] && [ "$VRAM_MIB" -ge 75000 ]; then
    EFF_CTX="262144"
    UNIFIED_PER_SLOT="131072"
  fi
fi

# Note: Do NOT pass --cache-reuse on Qwen4 (llama-server disables it for multimodal + hybrid GDN).
# Use --kv-unified + --ctx-checkpoints + --checkpoint-min-step 1024 for multi-agent prefix reuse.
SERVER_ARGS=(
  -m "${DST_DIR}/${ENTRY_FILE}"
  --alias "$MODEL_NAME"
  --host 127.0.0.1
  --port 8090
  -ngl 99
  --lazy-mode "$LAZY_MODE"
  --ctx-size "$EFF_CTX"
  --batch-size 4096
  --ubatch-size 1024
  --flash-attn on
  --cache-type-k "$KV_TYPE"
  --cache-type-v "$KV_TYPE"
  --jinja
  --reasoning "$REASONING_MODE"
  --temp "$TEMP"
  --top-p "$TOP_P"
  --top-k 20
  --min-p 0.0
  --presence-penalty "$PRESENCE_PENALTY"
  --repeat-penalty 1.0
  --parallel "$PARALLEL"
  --cont-batching
  --kv-unified
  --ctx-checkpoints 32
  --checkpoint-min-step 1024
  --slot-prompt-similarity 0.5
  --threads "$RUN_THREADS"
  --threads-batch "$BUILD_JOBS"
  --no-warmup
)

if [ -n "$UNIFIED_PER_SLOT" ]; then
  SERVER_ARGS+=(--kv-unified-per-slot "$UNIFIED_PER_SLOT")
fi
LOAD_MODE_DESC="auto"
if [ "$USE_NO_MMAP" -eq 1 ]; then
  _llama_help="$(LD_LIBRARY_PATH="${LLAMA_LIB_DIR}:/usr/local/cuda/lib64:${LD_LIBRARY_PATH:-}" "$LLAMA_SERVER_BIN" --help 2>&1 || true)"
  if grep -q -- '--load-mode' <<<"$_llama_help"; then
    SERVER_ARGS+=(--load-mode none)
    LOAD_MODE_DESC="none"
  elif grep -q -- '--no-mmap' <<<"$_llama_help"; then
    SERVER_ARGS+=(--no-mmap)
    LOAD_MODE_DESC="no-mmap"
  fi
fi
if [ "${#EXTRA_OFFLOAD[@]}" -gt 0 ]; then
  SERVER_ARGS+=("${EXTRA_OFFLOAD[@]}")
fi
if [ "$VISION_ON" = "1" ] && [ -f "${DST_DIR}/${MMPROJ_FILE}" ]; then
  SERVER_ARGS+=(--mmproj "${DST_DIR}/${MMPROJ_FILE}")
fi
if [ "$MTP_ON" = "1" ]; then
  SERVER_ARGS+=(--spec-type draft-mtp --spec-draft-n-max 2)
fi

printf '%q ' "$LLAMA_SERVER_BIN" "${SERVER_ARGS[@]}" > /content/llama-qwen4.cmd
printf '\n' >> /content/llama-qwen4.cmd
step_ok "Config ready: parallel=${PARALLEL}, kv-unified (pool=${EFF_CTX}), kv=${KV_TYPE}, load-mode=${LOAD_MODE_DESC}, cms=1024, vision=${VISION_ON}, mtp=${MTP_ON}"

step_header 5 "Loading Qwen4-35B-A3B Uncensored (${QWEN_QUANT}) onto ${GPU_NAME}"
stop_all_engines

CUDA_DEVICE_ORDER=PCI_BUS_ID CUDA_VISIBLE_DEVICES=0 \
  LD_LIBRARY_PATH="${LLAMA_LIB_DIR}:/usr/local/cuda/lib64:${LD_LIBRARY_PATH:-}" \
  nohup "$LLAMA_SERVER_BIN" "${SERVER_ARGS[@]}" \
  > /content/llama-server.log 2>&1 < /dev/null &
srv_pid=$!

ready=0
t0=$SECONDS
last_probe=-1
last_log=0
frames=('⠋' '⠙' '⠹' '⠸' '⠼' '⠴' '⠦' '⠧' '⠇' '⠏')
idx=0

if [ "$IS_TTY" -eq 0 ]; then
  printf '  Waiting for llama-server model load...\n'
fi

while true; do
  elapsed=$((SECONDS - t0))
  if ! kill -0 "$srv_pid" 2>/dev/null; then
    fail_with_log "llama-server exited unexpectedly during load." /content/llama-server.log 50
  fi
  if [ "$elapsed" -ge 420 ]; then
    break
  fi
  if [ "$last_probe" -lt 0 ] || [ $((elapsed - last_probe)) -ge 1 ]; then
    last_probe=$elapsed
    if curl -sf http://127.0.0.1:8090/health >/dev/null 2>&1 && \
       curl -sf http://127.0.0.1:8090/v1/models >/dev/null 2>&1; then
      ready=1
      break
    fi
  fi
  if [ "$IS_TTY" -eq 1 ]; then
    printf '\r\033[K  %s%s%s Loading model into VRAM... %s%s%s' \
      "$C_CYAN" "${frames[$idx]}" "$C_RESET" \
      "$C_DIM" "$(fmt_duration "$elapsed")" "$C_RESET"
    idx=$(( (idx + 1) % ${#frames[@]} ))
    sleep 0.2
  else
    if [ "$elapsed" -gt 0 ] && [ $((elapsed / 30)) -gt "$last_log" ]; then
      last_log=$((elapsed / 30))
      printf '  still loading... (%s)\n' "$(fmt_duration "$elapsed")"
    fi
    sleep 1
  fi
done

cleanup_line
if [ "$ready" -ne 1 ]; then
  fail_with_log "llama-server did not become ready within 420s." /content/llama-server.log 50
fi
step_ok "Qwen4-35B-A3B ready in $(fmt_duration "$((SECONDS - t0))")"
REMOTE_EOF

elif [ "$MODEL_FAMILY" = "qwen4-nvfp4" ]; then
  cat >> "$REMOTE_SCRIPT_FILE" <<'REMOTE_EOF'
set -euo pipefail
HF_REPO="$1"
MODEL_DIR="$2"
MODEL_NAME="$3"
CTX="$4"
SPEC_MODE="$5"
KV_DTYPE="$6"
MOE_BACKEND="$7"
MODEL_PROFILE="${8:-speed}"
IS_TTY="${9:-0}"
HICACHE_GB="${10:-0}"
[ -n "${NO_COLOR:-}" ] && IS_TTY=0

if [ "$IS_TTY" -eq 1 ]; then
  C_RESET=$'\033[0m'
  C_BOLD=$'\033[1m'
  C_DIM=$'\033[2m'
  C_CYAN=$'\033[36m'
  C_GREEN=$'\033[32m'
  C_YELLOW=$'\033[33m'
  C_RED=$'\033[31m'
else
  C_RESET=""
  C_BOLD=""
  C_DIM=""
  C_CYAN=""
  C_GREEN=""
  C_YELLOW=""
  C_RED=""
fi

cleanup_line() {
  [ "$IS_TTY" -eq 1 ] && printf '\r\033[K' || true
}
trap 'cleanup_line; pkill -P $$ 2>/dev/null || true; exit 130' INT TERM

fmt_duration() {
  local s="${1:-0}"
  printf '%02d:%02d' $((s / 60)) $((s % 60))
}

step_header() {
  printf '\n%s[%s/5]%s %s%s%s\n' "$C_CYAN$C_BOLD" "$1" "$C_RESET" "$C_BOLD" "$2" "$C_RESET"
}

step_ok() {
  printf '  %s✓%s %s\n' "$C_GREEN" "$C_RESET" "$1"
}

step_warn() {
  printf '  %s!%s %s\n' "$C_YELLOW" "$C_RESET" "$1"
}

fail_with_log() {
  local msg="$1"
  local logfile="$2"
  local lines="${3:-60}"
  cleanup_line
  printf '  %s✗ %s%s\n' "$C_RED" "$msg" "$C_RESET" >&2
  if [ -f "$logfile" ]; then
    printf 'Last %s lines of %s:\n' "$lines" "$logfile" >&2
    tail -n "$lines" "$logfile" >&2 || true
  fi
  exit 42
}

stop_all_engines() {
  local pat='sglang\.launch_server|sglang serve|sglang::|llama-server|build/maya(-ds4)?([[:space:]]|$)|serve/server\.py'
  local pids="" pid i=0
  find_engine_pids() {
    pgrep -f "$pat" 2>/dev/null | awk -v me="$$" -v p="$PPID" '$1 != me && $1 != p' || true
  }
  pids="$(find_engine_pids)"
  [ -z "$pids" ] && return 0
  while IFS= read -r pid; do
    [ -n "$pid" ] && kill -TERM "$pid" 2>/dev/null || true
  done <<< "$pids"
  while [ "$i" -lt 30 ]; do
    pids="$(find_engine_pids)"
    [ -z "$pids" ] && return 0
    sleep 0.5
    i=$((i + 1))
  done
  pids="$(find_engine_pids)"
  if [ -n "$pids" ]; then
    while IFS= read -r pid; do
      [ -n "$pid" ] && kill -KILL "$pid" 2>/dev/null || true
    done <<< "$pids"
    sleep 0.5
  fi
}

LAST_DURATION=0
run_with_spinner() {
  local label="$1"
  local logfile="$2"
  shift 2
  local t0=$SECONDS
  "$@" > "$logfile" 2>&1 &
  local pid=$!
  local frames=('⠋' '⠙' '⠹' '⠸' '⠼' '⠴' '⠦' '⠧' '⠇' '⠏')
  local idx=0
  if [ "$IS_TTY" -eq 1 ]; then
    while kill -0 "$pid" 2>/dev/null; do
      local elapsed=$((SECONDS - t0))
      printf '\r\033[K  %s%s%s %s %s%s%s' \
        "$C_CYAN" "${frames[$idx]}" "$C_RESET" \
        "$label" \
        "$C_DIM" "$(fmt_duration "$elapsed")" "$C_RESET"
      idx=$(( (idx + 1) % ${#frames[@]} ))
      sleep 0.15
    done
    printf '\r\033[K'
  else
    printf '  %s\n' "$label"
  fi
  local rc=0
  wait "$pid" || rc=$?
  LAST_DURATION=$((SECONDS - t0))
  return "$rc"
}

run_parallel_2() {
  local label1="$1" log1="$2" fn1="$3"
  local label2="$4" log2="$5" fn2="$6"
  local t0=$SECONDS
  "$fn1" > "$log1" 2>&1 &
  local pid1=$!
  "$fn2" > "$log2" 2>&1 &
  local pid2=$!
  local frames=('⠋' '⠙' '⠹' '⠸' '⠼' '⠴' '⠦' '⠧' '⠇' '⠏')
  local idx=0 last_log=0
  if [ "$IS_TTY" -eq 0 ]; then
    printf '  ▸ [parallel] %s  +  %s\n' "$label1" "$label2"
  fi
  while kill -0 "$pid1" 2>/dev/null || kill -0 "$pid2" 2>/dev/null; do
    local elapsed=$((SECONDS - t0))
    local s1="done" s2="done"
    kill -0 "$pid1" 2>/dev/null && s1="running"
    kill -0 "$pid2" 2>/dev/null && s2="running"
    if [ "$IS_TTY" -eq 1 ]; then
      printf '\r\033[K  %s%s%s %s [%s] · %s [%s] %s%s%s' \
        "$C_CYAN" "${frames[$idx]}" "$C_RESET" \
        "$label1" "$s1" "$label2" "$s2" \
        "$C_DIM" "$(fmt_duration "$elapsed")" "$C_RESET"
      idx=$(( (idx + 1) % ${#frames[@]} ))
      sleep 0.2
    else
      if [ "$elapsed" -gt 0 ] && [ $((elapsed / 30)) -gt "$last_log" ]; then
        last_log=$((elapsed / 30))
        printf '  [parallel %s] %s=%s | %s=%s\n' "$(fmt_duration "$elapsed")" "$label1" "$s1" "$label2" "$s2"
      fi
      sleep 2
    fi
  done
  cleanup_line
  local rc1=0 rc2=0
  wait "$pid1" || rc1=$?
  wait "$pid2" || rc2=$?
  LAST_DURATION=$((SECONDS - t0))
  if [ "$rc1" -ne 0 ]; then
    fail_with_log "${label1} failed (rc=${rc1})." "$log1" 60
  fi
  if [ "$rc2" -ne 0 ]; then
    fail_with_log "${label2} failed (rc=${rc2})." "$log2" 60
  fi
}

if [ -x /usr/local/cuda-13.0/bin/nvcc ]; then
  CUDA_HOME="/usr/local/cuda-13.0"
else
  CUDA_HOME="/usr/local/cuda"
fi
export CUDA_HOME
export PATH="$CUDA_HOME/bin:$HOME/.local/bin:$HOME/.cargo/bin:/usr/local/bin:/usr/bin:/bin:$PATH"
export HF_XET_HIGH_PERFORMANCE=1

# Detect GPU compute capability & VRAM and verify NVIDIA Blackwell (sm_100/sm_120)
GPU_NAME="$(nvidia-smi --query-gpu=name --format=csv,noheader 2>/dev/null | head -n 1 | xargs || echo 'Unknown GPU')"
VRAM_MIB="$(nvidia-smi --query-gpu=memory.total --format=csv,noheader,nounits 2>/dev/null | head -n 1 | tr -dc '0-9' || echo '96000')"
[ -z "$VRAM_MIB" ] && VRAM_MIB="96000"
CUDA_ARCH="$(nvidia-smi --query-gpu=compute_cap --format=csv,noheader 2>/dev/null | head -n 1 | tr -d '. \r\n' || echo '')"

if [[ "$CUDA_ARCH" =~ ^[0-9]+$ ]] && [ "$CUDA_ARCH" -lt 100 ]; then
  printf '\n  %s✗ %s (sm_%s) is not an NVIDIA Blackwell GPU.%s\n' "$C_RED" "$GPU_NAME" "$CUDA_ARCH" "$C_RESET" >&2
  printf '    %s requires NVIDIA Blackwell (sm_100/sm_120, e.g. Colab G4).\n' "$HF_REPO" >&2
  printf '    Use ./start.sh qwen4-nvfp4 --gpu g4, or run GGUF on this GPU: ./start.sh qwen4 --gpu h100.\n\n' >&2
  exit 42
fi
[ -z "$CUDA_ARCH" ] && CUDA_ARCH="120"

# Gracefully stop previous servers (including setproctitle sglang::scheduler/detokenizer)
stop_all_engines
if mountpoint -q /mnt/ds4-ram 2>/dev/null; then
  umount /mnt/ds4-ram 2>/dev/null || rm -rf /mnt/ds4-ram/* 2>/dev/null || true
fi
rm -rf /dev/shm/ds4-ram /dev/shm/maya-slots /content/models/ds41-* /content/models/MikeRoz-* /content/models/turboderp-* /content/models/dflash2 /content/models/qwen4-35b-a3b-uncensored 2>/dev/null || true

step_header 1 "Checking build tools, git, ninja, uv, Python 3.12 venv & hf_xet (${GPU_NAME}, sm_${CUDA_ARCH}, $((VRAM_MIB / 1024)) GiB VRAM)"
check_python_h() {
  /content/sglang-venv/bin/python -c 'import os, sysconfig; inc = sysconfig.get_path("include"); assert inc and os.path.isfile(os.path.join(inc, "Python.h")), f"Missing Python.h in {inc}"'
}

setup_sglang_venv() {
  if ! command -v g++ >/dev/null 2>&1 || ! command -v curl >/dev/null 2>&1 || \
     ! command -v git >/dev/null 2>&1 || ! command -v ninja >/dev/null 2>&1 || \
     [ ! -f /etc/ssl/certs/ca-certificates.crt ]; then
    apt-get -qq update
    apt-get -qq install -y build-essential curl ca-certificates git ninja-build
  fi
  if ! command -v uv >/dev/null 2>&1; then
    curl -LsSf https://astral.sh/uv/install.sh | sh
    export PATH="$HOME/.local/bin:$HOME/.cargo/bin:$PATH"
  fi
  if [ ! -x /content/sglang-venv/bin/python ] || ! check_python_h 2>/dev/null; then
    rm -rf /content/sglang-venv
    uv venv /content/sglang-venv --python 3.12 --managed-python --seed
  fi
  check_python_h
  # Isolated tiny HF downloader venv so Step 2 (sglang install) overlaps Step 3 (weight download) race-free
  if [ ! -x /content/hf-venv/bin/python ] || ! /content/hf-venv/bin/python -c "import huggingface_hub, hf_xet" 2>/dev/null; then
    rm -rf /content/hf-venv
    uv venv /content/hf-venv --python 3.12 --managed-python
    uv pip install --python /content/hf-venv/bin/python -q huggingface_hub hf_xet tqdm
  fi
}

if command -v g++ >/dev/null 2>&1 && command -v curl >/dev/null 2>&1 && \
   command -v git >/dev/null 2>&1 && command -v ninja >/dev/null 2>&1 && \
   command -v uv >/dev/null 2>&1 && [ -x /content/sglang-venv/bin/python ] && \
   check_python_h 2>/dev/null && \
   [ -x /content/hf-venv/bin/python ] && \
   /content/hf-venv/bin/python -c "import huggingface_hub, hf_xet" 2>/dev/null; then
  step_ok "Cached (/content/sglang-venv + /content/hf-venv)"
else
  run_with_spinner "Setting up build tools, git, ninja, uv & Python 3.12 venvs..." /content/sglang-venv.log setup_sglang_venv || \
    fail_with_log "Failed to set up uv / Python 3.12 venv." /content/sglang-venv.log 60
  step_ok "Python 3.12 venvs ready in $(fmt_duration "$LAST_DURATION")"
fi

SGLANG_GIT_REPO_EFF="${SGLANG_GIT_REPO:-https://github.com/sgl-project/sglang.git}"
SGLANG_GIT_REF_EFF="${SGLANG_GIT_REF:-qwen4}"
SGLANG_WHL_INDEX_EFF="${SGLANG_WHL_INDEX:-https://docs.sglang.ai/whl/cu130/}"
SGLANG_PIP_SPEC_EFF="${SGLANG_PIP_SPEC:-}"
SGLANG_INSTALL_SIG="qwen4-src-v2|${SGLANG_GIT_REPO_EFF}|${SGLANG_GIT_REF_EFF}|${SGLANG_WHL_INDEX_EFF}|${SGLANG_PIP_SPEC_EFF}"
SGLANG_STAMP="/content/sglang-venv/.sglang_qwen4_ok"

check_sglang_qwen4() {
  /content/sglang-venv/bin/python - <<'PY'
import torch
assert torch.cuda.is_available(), "CUDA unavailable in sglang-venv"
import sglang
from sglang.srt.configs.qwen4_exp import Qwen4MoeConfig  # noqa: F401
from sglang.srt.parser.reasoning_parser import ReasoningParser
from sglang.srt.function_call.function_call_parser import FunctionCallParser
assert "qwen4" in ReasoningParser.DetectorMap, "Missing qwen4 reasoning parser in installed SGLang"
assert "qwen4" in FunctionCallParser.ToolCallParserEnum, "Missing qwen4 tool-call parser in installed SGLang"
PY
}

need_sglang=1
if [ -f "$SGLANG_STAMP" ] && [ "$(cat "$SGLANG_STAMP" 2>/dev/null || true)" = "$SGLANG_INSTALL_SIG" ] && \
   check_sglang_qwen4 2>/dev/null; then
  need_sglang=0
fi

DST_DIR="/content/models/${MODEL_DIR}"
mkdir -p "$DST_DIR"
need_dl=0
[ -f "${DST_DIR}/.dl_nvfp4_${SPEC_MODE}" ] || need_dl=1
[ -f "${DST_DIR}/config.json" ] || need_dl=1
if [ "$SPEC_MODE" = "dflash" ] && [ ! -f "${DST_DIR}/dflash2/config.json" ]; then
  need_dl=1
fi

install_sglang_job() {
  if [ "$need_sglang" -eq 0 ]; then
    echo "SGLang qwen4 cached (${SGLANG_INSTALL_SIG})"
    return 0
  fi
  if [ -n "$SGLANG_PIP_SPEC_EFF" ]; then
    echo "[sglang] Installing custom SGLANG_PIP_SPEC=${SGLANG_PIP_SPEC_EFF}"
    uv pip install --python /content/sglang-venv/bin/python \
      --prerelease=allow \
      --index-strategy unsafe-best-match \
      --extra-index-url https://download.pytorch.org/whl/cu130 \
      --extra-index-url "$SGLANG_WHL_INDEX_EFF" \
      "$SGLANG_PIP_SPEC_EFF" huggingface_hub hf_xet tqdm
  else
    # Qwen4 day-0 model + parsers + DFlash2 aux-hidden-state capture live on sgl-project/sglang branch `qwen4` (PR #55182)
    # until merged into main/nightly wheels. Install pure-Python editable (-e python) with SGLANG_BUILD_RUST_EXTS=none
    # while pulling prebuilt cu130 PyTorch + sglang-kernel wheels from the cu130 indexes (no Rust/Cargo required).
    if [ ! -d /content/sglang-src/.git ]; then
      rm -rf /content/sglang-src
      git init -q /content/sglang-src
      git -C /content/sglang-src remote add origin "$SGLANG_GIT_REPO_EFF"
    else
      git -C /content/sglang-src remote set-url origin "$SGLANG_GIT_REPO_EFF"
    fi
    if ! git -C /content/sglang-src fetch --depth 1 origin "$SGLANG_GIT_REF_EFF"; then
      if [ "$SGLANG_GIT_REF_EFF" = "qwen4" ]; then
        echo "[warn] Branch 'qwen4' not found on origin (likely merged into main); falling back to main"
        git -C /content/sglang-src fetch --depth 1 origin main
      else
        echo "[error] Failed to fetch SGLANG_GIT_REF=${SGLANG_GIT_REF_EFF} from ${SGLANG_GIT_REPO_EFF}" >&2
        return 1
      fi
    fi
    git -C /content/sglang-src checkout -f --detach FETCH_HEAD
    echo "[sglang] Checked out $(git -C /content/sglang-src rev-parse --short HEAD) (${SGLANG_GIT_REF_EFF})"
    uv pip install --python /content/sglang-venv/bin/python -q \
      "setuptools>=61.0" "setuptools-scm>=8.0" wheel
    # Remove any prior main wheel so editable qwen4 source is unambiguously active
    uv pip uninstall --python /content/sglang-venv/bin/python sglang >/dev/null 2>&1 || true
    env SGLANG_BUILD_RUST_EXTS=none SETUPTOOLS_SCM_PRETEND_VERSION=1.0.1.dev0 \
      uv pip install --python /content/sglang-venv/bin/python \
        --prerelease=allow \
        --index-strategy unsafe-best-match \
        --extra-index-url https://download.pytorch.org/whl/cu130 \
        --extra-index-url "$SGLANG_WHL_INDEX_EFF" \
        --no-build-isolation \
        -e /content/sglang-src/python \
        huggingface_hub hf_xet tqdm
  fi
  # Pre-install exact version-matched FlashInfer AOT cubins & cu130 JIT cache (mirrors official SGLang Dockerfile)
  _fi_ver="$(/content/sglang-venv/bin/python -c 'import importlib.metadata as m; print(m.version("flashinfer-python"))' 2>/dev/null || true)"
  if [ -n "$_fi_ver" ]; then
    uv pip install --python /content/sglang-venv/bin/python --no-deps \
      --index-url https://flashinfer.ai/whl "flashinfer-cubin==${_fi_ver}" || \
      echo "[warn] optional flashinfer-cubin==${_fi_ver} install skipped"
    uv pip install --python /content/sglang-venv/bin/python --no-deps \
      --index-url https://flashinfer.ai/whl/cu130 "flashinfer-jit-cache==${_fi_ver}" || \
      echo "[warn] optional flashinfer-jit-cache==${_fi_ver} install skipped"
  fi
  check_sglang_qwen4
  printf '%s\n' "$SGLANG_INSTALL_SIG" > "$SGLANG_STAMP"
}

download_nvfp4_job() {
  if [ "$need_dl" -eq 0 ]; then
    echo "NVFP4 weights cached"
    return 0
  fi
  env HF_XET_HIGH_PERFORMANCE=1 /content/hf-venv/bin/python - "$HF_REPO" "$DST_DIR" "$SPEC_MODE" <<'PY'
import os, sys

repo, dst, spec_mode = sys.argv[1], sys.argv[2], sys.argv[3]
os.environ["HF_HUB_DISABLE_PROGRESS_BARS"] = "1"

from huggingface_hub import snapshot_download

kwargs = {
    "repo_id": repo,
    "local_dir": dst,
    "max_workers": 8,
}
if spec_mode != "dflash":
    kwargs["ignore_patterns"] = ["dflash2/*"]
if os.environ.get("HF_TOKEN"):
    kwargs["token"] = os.environ["HF_TOKEN"]
snapshot_download(**kwargs)
PY
  touch "${DST_DIR}/.dl_nvfp4_${SPEC_MODE}"
}

step_header 2 "Installing SGLang (${SGLANG_GIT_REF_EFF}, cu130) + Step 3 Downloading ${HF_REPO} (46.9 GB) in parallel"
if [ "$need_sglang" -eq 0 ] && [ "$need_dl" -eq 0 ]; then
  step_ok "Both SGLang qwen4 venv and NVFP4 weights cached"
else
  run_parallel_2 \
    "SGLang ${SGLANG_GIT_REF_EFF} cu130 install" /content/sglang-install.log install_sglang_job \
    "NVFP4 download (46.9 GB)" /content/sglang-dl.log download_nvfp4_job
  step_ok "SGLang + NVFP4 weights ready in $(fmt_duration "$LAST_DURATION")"
fi

step_header 3 "Verified SGLang Qwen4 CUDA stack & checkpoint layout"
TORCH_INFO="$(/content/sglang-venv/bin/python -c '
import importlib.metadata as m, torch
cuda_v = torch.version.cuda or "0.0"
cuda_maj = int(cuda_v.split(".")[0]) if cuda_v[0].isdigit() else 0
cudnn_v = torch.backends.cudnn.version() or 0
try:
    fi_v = m.version("flashinfer-python")
except Exception:
    fi_v = "unknown"
print(f"{torch.__version__} {cuda_maj} {cudnn_v} {fi_v}")
' 2>/dev/null || echo 'unknown 13 91500 unknown')"
TORCH_VER="$(awk '{print $1}' <<<"$TORCH_INFO")"
TORCH_CUDA_MAJOR="$(awk '{print $2}' <<<"$TORCH_INFO")"
CUDNN_NUM="$(awk '{print $3}' <<<"$TORCH_INFO")"
FI_VER="$(awk '{print $4}' <<<"$TORCH_INFO")"
SGLANG_SHA="wheel"
if [ -d /content/sglang-src/.git ]; then
  SGLANG_SHA="$(git -C /content/sglang-src rev-parse --short HEAD 2>/dev/null || echo 'src')"
fi
step_ok "PyTorch ${TORCH_VER} (CUDA ${TORCH_CUDA_MAJOR}, cuDNN ${CUDNN_NUM}, FlashInfer ${FI_VER}, SGLang@${SGLANG_SHA}) | Weights: ${DST_DIR}"

step_header 4 "Configuring SGLang Qwen4 multi-agent server ($((VRAM_MIB / 1024)) GiB VRAM, sm_${CUDA_ARCH}, profile=${MODEL_PROFILE})"
# Verify exact SGLang 1.0 CUDA graph & parser flags
CG_BS_FLAG="--cuda-graph-max-bs-decode"
_sglang_help="$(/content/sglang-venv/bin/python -m sglang.launch_server --help 2>&1 || true)"
if ! grep -q -- '--cuda-graph-max-bs-decode' <<<"$_sglang_help"; then
  CG_BS_FLAG="--cuda-graph-max-bs"
  step_warn "Using legacy ${CG_BS_FLAG} (custom SGLang build without --cuda-graph-max-bs-decode)"
fi
REASONING_PARSER_VAL="qwen4"
TOOL_PARSER_VAL="qwen4"
if ! grep -q -- 'qwen4' <<<"$_sglang_help"; then
  REASONING_PARSER_VAL="auto"
  TOOL_PARSER_VAL="auto"
  step_warn "Using auto reasoning/tool parsers (custom SGLang build)"
fi

# SGLang qwen4 branch: disable ONLY prefill CUDA graphs (keeps all DFlash2 target+draft decode
# CUDA graphs ON; saves ~3.5 GB VRAM and ~33s warm-boot TileLang capture overhead on 58 prefill shapes).
# With prefill CUDA graphs disabled, raising --mem-fraction-static 0.85 -> 0.89 adds ~3.8 GiB (~190K tokens)
# to the lossless BF16 KV pool (~1.05M-1.1M tokens) while still keeping ~5.5 GiB VRAM headroom.
PREFILL_CG_DESC="default"
MEM_FRAC="0.85"
if grep -q -- '--cuda-graph-backend-prefill' <<<"$_sglang_help"; then
  PREFILL_CG_DESC="disabled"
  MEM_FRAC="0.89"
fi

# 32 concurrent sequences = only 20 captured graphs (1..8 + even 10..32) -> fast startup + full 1-32 pi agent coverage!
# NOTE: Intentionally omit --enable-mixed-chunk on Qwen4 QSA + DFlash2:
#   qwen_sparse_attn_backend._qsa_build_write_plan routes ForwardMode.MIXED through the extend path
#   and executes torch._assert_async((prefix_lens % 4 == 0).all()), crashing CUDA whenever an active
#   decode step (non-4-aligned prefix_len) merges with a concurrent prefill; mixed batches also degrade
#   DFlash2 speculative decodes to plain 1-token steps. Page-aligned chunked prefill (page_size=64)
#   without mixed-chunk keeps both QSA invariants and full DFlash2 decode CUDA graphs intact.
SERVER_ARGS=(
  -m sglang.launch_server
  --model-path "$DST_DIR"
  --served-model-name "$MODEL_NAME"
  --trust-remote-code
  --tp-size 1
  --context-length "$CTX"
  --kv-cache-dtype "$KV_DTYPE"
  --mem-fraction-static "$MEM_FRAC"
  --schedule-policy lpm
  --chunked-prefill-size 8192
  --max-running-requests 32
  "$CG_BS_FLAG" 32
  --linear-attn-decode-backend flashinfer
  --mamba-ssm-dtype bfloat16
  --reasoning-parser "$REASONING_PARSER_VAL"
  --tool-call-parser "$TOOL_PARSER_VAL"
  --host 127.0.0.1
  --port 8090
)

if [ "$PREFILL_CG_DESC" = "disabled" ]; then
  SERVER_ARGS+=(--cuda-graph-backend-prefill disabled)
fi

# Lossless cache-hit & telemetry optimizations (probed against --help for build portability):
# 1. --enable-cache-report populates usage.prompt_tokens_details.cached_tokens in OpenAI responses.
# 2. --hybrid-cache-checkpoints-level 3 + --mamba-track-interval 64 checkpoints Mamba/GDN recurrent states
#    at page_size=64 granularity using the idle Mamba slot pool, preventing 50K+ cascade prefix misses.
CACHE_REPORT_DESC="off"
if grep -q -- '--enable-cache-report' <<<"$_sglang_help"; then
  SERVER_ARGS+=(--enable-cache-report)
  CACHE_REPORT_DESC="on"
fi

MAMBA_CKPT_DESC="default"
if grep -q -- '--hybrid-cache-checkpoints-level' <<<"$_sglang_help"; then
  SERVER_ARGS+=(--hybrid-cache-checkpoints-level 3)
  MAMBA_CKPT_DESC="L3"
  if grep -q -- '--mamba-track-interval' <<<"$_sglang_help"; then
    SERVER_ARGS+=(--mamba-track-interval 64)
    MAMBA_CKPT_DESC="L3/64"
  fi
fi

# Opt-in L2 CPU RAM HiCache (--hicache / --hicache-gb <N>) for multi-session KV retention across 176 GiB host RAM
HICACHE_DESC="off"
if [ "${HICACHE_GB:-0}" != "0" ]; then
  if grep -q -- '--enable-hierarchical-cache' <<<"$_sglang_help"; then
    _hc_target=0
    if [ "$HICACHE_GB" = "auto" ]; then
      _avail_ram_gb="$(awk '/MemAvailable:/ {printf "%d", $2/1048576}' /proc/meminfo 2>/dev/null || echo 0)"
      if [ "${_avail_ram_gb:-0}" -ge 40 ]; then
        _hc_target=$((_avail_ram_gb - 24))
        [ "$_hc_target" -gt 120 ] && _hc_target=120
      else
        step_warn "Skipping HiCache: only ${_avail_ram_gb} GiB host RAM available (need >= 40 GiB)"
      fi
    elif [[ "$HICACHE_GB" =~ ^[0-9]+$ ]] && [ "$HICACHE_GB" -ge 8 ]; then
      _hc_target="$HICACHE_GB"
    else
      step_warn "Ignoring --hicache-gb ${HICACHE_GB} (minimum 8 GiB)"
    fi
    if [ "$_hc_target" -ge 8 ]; then
      SERVER_ARGS+=(--enable-hierarchical-cache --hicache-size "$_hc_target")
      if grep -q -- '--hicache-io-backend' <<<"$_sglang_help"; then
        SERVER_ARGS+=(--hicache-io-backend kernel)
      fi
      if grep -q -- '--hicache-mem-layout' <<<"$_sglang_help"; then
        SERVER_ARGS+=(--hicache-mem-layout page_first)
      fi
      if grep -q -- '--hicache-write-policy' <<<"$_sglang_help"; then
        SERVER_ARGS+=(--hicache-write-policy write_back)
      fi
      HICACHE_DESC="${_hc_target}GiB(RAM)"
    fi
  else
    step_warn "Requested --hicache but this SGLang build lacks --enable-hierarchical-cache"
  fi
fi

# SM100+ FlashInfer GDN prefill requires CUDA 13+ (attention_hook.py:435-449)
if [ "${TORCH_CUDA_MAJOR:-0}" -ge 13 ]; then
  SERVER_ARGS+=(--linear-attn-prefill-backend flashinfer)
else
  step_warn "PyTorch CUDA ${TORCH_CUDA_MAJOR} < 13: leaving linear-attn prefill on auto/triton"
fi

# SGLang qwen4 branch (model_overrides/qwen4_exp.py:98-100) validates --qsa-indexer-dtype fp8_e4m3 on SM90/SM100/SM120
if [[ "$CUDA_ARCH" =~ ^(9|10|12)[0-9]$ ]]; then
  SERVER_ARGS+=(--qsa-indexer-dtype fp8_e4m3)
fi

if [ "$VRAM_MIB" -ge 65536 ]; then
  SERVER_ARGS+=(--no-ple-offload-embedding)
  PLE_DESC="VRAM"
else
  SERVER_ARGS+=(--ple-offload-embedding)
  PLE_DESC="CPU-offload"
fi

if [ "$SPEC_MODE" = "dflash" ]; then
  if [ -d "${DST_DIR}/dflash2" ] && [ -f "${DST_DIR}/dflash2/config.json" ]; then
    DRAFT_PATH="${DST_DIR}/dflash2"
  else
    DRAFT_PATH="RadixArk/Qwen4-35B-A3B-Dflash2"
  fi
  SERVER_ARGS+=(
    --speculative-algorithm DFLASH
    --speculative-draft-model-path "$DRAFT_PATH"
    --speculative-dflash-block-size 8
    --speculative-draft-kv-cache-dtype bf16
    --speculative-use-block-verification
  )
elif [ "$SPEC_MODE" = "nextn" ]; then
  SERVER_ARGS+=(
    --speculative-algorithm NEXTN
    --speculative-num-steps 3
    --speculative-eagle-topk 1
    --speculative-num-draft-tokens 4
  )
fi

if [ "$MOE_BACKEND" = "flashinfer_cutlass" ] || [ "$MOE_BACKEND" = "cutlass" ]; then
  SERVER_ARGS+=(--moe-runner-backend flashinfer_cutlass)
elif [ "$MOE_BACKEND" = "marlin" ]; then
  SERVER_ARGS+=(--moe-runner-backend marlin)
fi

EXTRA_ENV=(
  "PATH=/content/sglang-venv/bin:${PATH}"
  CUDA_DEVICE_ORDER=PCI_BUS_ID
  CUDA_VISIBLE_DEVICES=0
  HF_XET_HIGH_PERFORMANCE=1
  PYTORCH_CUDA_ALLOC_CONF=expandable_segments:True
  SGLANG_RUST_BUILD_MODE=never
)
if [ "${CUDNN_NUM:-91500}" -gt 0 ] && [ "${CUDNN_NUM:-91500}" -lt 91500 ]; then
  EXTRA_ENV+=(SGLANG_DISABLE_CUDNN_CHECK=1)
  step_warn "cuDNN ${CUDNN_NUM} < 91500 detected: enabling SGLANG_DISABLE_CUDNN_CHECK=1"
fi

printf '%q ' env "${EXTRA_ENV[@]}" /content/sglang-venv/bin/python "${SERVER_ARGS[@]}" > /content/sglang-qwen4.cmd
printf '\n' >> /content/sglang-qwen4.cmd
step_ok "Config ready: profile=${MODEL_PROFILE}, spec=${SPEC_MODE}, kv=${KV_DTYPE}, mem=${MEM_FRAC}, moe=${MOE_BACKEND}, ple=${PLE_DESC}, prefill_cg=${PREFILL_CG_DESC}, cache_report=${CACHE_REPORT_DESC}, mamba_ckpt=${MAMBA_CKPT_DESC}, hicache=${HICACHE_DESC}, cg_bs=32, RadixCache=ON"

step_header 5 "Loading Qwen4-35B-A3B Uncensored NVFP4 onto ${GPU_NAME} (SGLang@${SGLANG_SHA})"
stop_all_engines

pushd /tmp >/dev/null
env "${EXTRA_ENV[@]}" \
  nohup /content/sglang-venv/bin/python "${SERVER_ARGS[@]}" \
  > /content/sglang-server.log 2>&1 < /dev/null &
srv_pid=$!
popd >/dev/null

ready=0
t0=$SECONDS
last_probe=-1
last_log=0
frames=('⠋' '⠙' '⠹' '⠸' '⠼' '⠴' '⠦' '⠧' '⠇' '⠏')
idx=0

if [ "$IS_TTY" -eq 0 ]; then
  printf '  Waiting for SGLang server startup (FlashInfer kernels + 20 CUDA graphs)...\n'
fi

while true; do
  elapsed=$((SECONDS - t0))
  if ! kill -0 "$srv_pid" 2>/dev/null; then
    fail_with_log "SGLang server exited unexpectedly during load." /content/sglang-server.log 60
  fi
  if [ "$elapsed" -ge 1200 ]; then
    break
  fi
  if [ "$last_probe" -lt 0 ] || [ $((elapsed - last_probe)) -ge 1 ]; then
    last_probe=$elapsed
    if curl -sf http://127.0.0.1:8090/health >/dev/null 2>&1 && \
       curl -sf http://127.0.0.1:8090/v1/models >/dev/null 2>&1; then
      ready=1
      break
    fi
  fi
  if [ "$IS_TTY" -eq 1 ]; then
    printf '\r\033[K  %s%s%s Loading NVFP4 weights & capturing 20 CUDA graphs... %s%s%s' \
      "$C_CYAN" "${frames[$idx]}" "$C_RESET" \
      "$C_DIM" "$(fmt_duration "$elapsed")" "$C_RESET"
    idx=$(( (idx + 1) % ${#frames[@]} ))
    sleep 0.2
  else
    if [ "$elapsed" -gt 0 ] && [ $((elapsed / 30)) -gt "$last_log" ]; then
      last_log=$((elapsed / 30))
      printf '  still loading SGLang... (%s)\n' "$(fmt_duration "$elapsed")"
    fi
    sleep 1
  fi
done

cleanup_line
if [ "$ready" -ne 1 ]; then
  fail_with_log "SGLang server did not become ready within 1200s." /content/sglang-server.log 60
fi
step_ok "Qwen4-35B-A3B Uncensored NVFP4 ready in $(fmt_duration "$((SECONDS - t0))")"
REMOTE_EOF

elif [ "$MODEL_FAMILY" = "glm53" ]; then
  cat >> "$REMOTE_SCRIPT_FILE" <<'REMOTE_EOF'
set -euo pipefail
HF_REPO="$1"
HF_REV="${2:-}"
MODEL_DIR="$3"
MODEL_NAME="$4"
GLM_VARIANT="${5:-stock}"
CTX="$6"
SPEC_MIN_P="$7"
TIER="$8"
ENGINE_MODE="${9:-v3}"
MODEL_PROFILE="${10:-agents}"
PARALLEL="${11:-4}"
GLM_KV="${12:-auto}"
IS_TTY="${13:-0}"
[ -n "${NO_COLOR:-}" ] && IS_TTY=0

if [ "$IS_TTY" -eq 1 ]; then
  C_RESET=$'\033[0m'
  C_BOLD=$'\033[1m'
  C_DIM=$'\033[2m'
  C_CYAN=$'\033[36m'
  C_GREEN=$'\033[32m'
  C_YELLOW=$'\033[33m'
  C_RED=$'\033[31m'
else
  C_RESET=""
  C_BOLD=""
  C_DIM=""
  C_CYAN=""
  C_GREEN=""
  C_YELLOW=""
  C_RED=""
fi

cleanup_line() {
  [ "$IS_TTY" -eq 1 ] && printf '\r\033[K' || true
}
trap 'cleanup_line; pkill -P $$ 2>/dev/null || true; exit 130' INT TERM

fmt_duration() {
  local s="${1:-0}"
  printf '%02d:%02d' $((s / 60)) $((s % 60))
}

step_header() {
  printf '\n%s[%s/6]%s %s%s%s\n' "$C_CYAN$C_BOLD" "$1" "$C_RESET" "$C_BOLD" "$2" "$C_RESET"
}

step_ok() {
  printf '  %s✓%s %s\n' "$C_GREEN" "$C_RESET" "$1"
}

step_warn() {
  printf '  %s!%s %s\n' "$C_YELLOW" "$C_RESET" "$1"
}

fail_with_log() {
  local msg="$1"
  local logfile="$2"
  local lines="${3:-50}"
  cleanup_line
  printf '  %s✗ %s%s\n' "$C_RED" "$msg" "$C_RESET" >&2
  if [ -f "$logfile" ]; then
    printf 'Last %s lines of %s:\n' "$lines" "$logfile" >&2
    tail -n "$lines" "$logfile" >&2 || true
  fi
  exit 42
}

stop_all_engines() {
  local pat='sglang\.launch_server|sglang serve|sglang::|llama-server|build/maya(-ds4)?([[:space:]]|$)|serve/server\.py'
  local pids="" pid i=0
  find_engine_pids() {
    pgrep -f "$pat" 2>/dev/null | awk -v me="$$" -v p="$PPID" '$1 != me && $1 != p' || true
  }
  pids="$(find_engine_pids)"
  [ -z "$pids" ] && return 0
  while IFS= read -r pid; do
    [ -n "$pid" ] && kill -TERM "$pid" 2>/dev/null || true
  done <<< "$pids"
  while [ "$i" -lt 30 ]; do
    pids="$(find_engine_pids)"
    [ -z "$pids" ] && return 0
    sleep 0.5
    i=$((i + 1))
  done
  pids="$(find_engine_pids)"
  if [ -n "$pids" ]; then
    while IFS= read -r pid; do
      [ -n "$pid" ] && kill -KILL "$pid" 2>/dev/null || true
    done <<< "$pids"
    sleep 0.5
  fi
}

LAST_DURATION=0
run_with_spinner() {
  local label="$1"
  local logfile="$2"
  shift 2
  local t0=$SECONDS
  "$@" > "$logfile" 2>&1 &
  local pid=$!
  local frames=('⠋' '⠙' '⠹' '⠸' '⠼' '⠴' '⠦' '⠧' '⠇' '⠏')
  local idx=0
  if [ "$IS_TTY" -eq 1 ]; then
    while kill -0 "$pid" 2>/dev/null; do
      local elapsed=$((SECONDS - t0))
      printf '\r\033[K  %s%s%s %s %s%s%s' \
        "$C_CYAN" "${frames[$idx]}" "$C_RESET" \
        "$label" \
        "$C_DIM" "$(fmt_duration "$elapsed")" "$C_RESET"
      idx=$(( (idx + 1) % ${#frames[@]} ))
      sleep 0.15
    done
    printf '\r\033[K'
  else
    printf '  %s\n' "$label"
  fi
  local rc=0
  wait "$pid" || rc=$?
  LAST_DURATION=$((SECONDS - t0))
  return "$rc"
}

run_parallel_2() {
  local label1="$1" log1="$2" fn1="$3"
  local label2="$4" log2="$5" fn2="$6"
  local t0=$SECONDS
  "$fn1" > "$log1" 2>&1 &
  local pid1=$!
  "$fn2" > "$log2" 2>&1 &
  local pid2=$!
  local frames=('⠋' '⠙' '⠹' '⠸' '⠼' '⠴' '⠦' '⠧' '⠇' '⠏')
  local idx=0 last_log=0
  if [ "$IS_TTY" -eq 0 ]; then
    printf '  ▸ [parallel] %s  +  %s\n' "$label1" "$label2"
  fi
  while kill -0 "$pid1" 2>/dev/null || kill -0 "$pid2" 2>/dev/null; do
    local elapsed=$((SECONDS - t0))
    local s1="done" s2="done"
    kill -0 "$pid1" 2>/dev/null && s1="running"
    kill -0 "$pid2" 2>/dev/null && s2="running"
    if [ "$IS_TTY" -eq 1 ]; then
      printf '\r\033[K  %s%s%s %s [%s] · %s [%s] %s%s%s' \
        "$C_CYAN" "${frames[$idx]}" "$C_RESET" \
        "$label1" "$s1" "$label2" "$s2" \
        "$C_DIM" "$(fmt_duration "$elapsed")" "$C_RESET"
      idx=$(( (idx + 1) % ${#frames[@]} ))
      sleep 0.2
    else
      if [ "$elapsed" -gt 0 ] && [ $((elapsed / 30)) -gt "$last_log" ]; then
        last_log=$((elapsed / 30))
        printf '  [parallel %s] %s=%s | %s=%s\n' "$(fmt_duration "$elapsed")" "$label1" "$s1" "$label2" "$s2"
      fi
      sleep 2
    fi
  done
  cleanup_line
  local rc1=0 rc2=0
  wait "$pid1" || rc1=$?
  wait "$pid2" || rc2=$?
  LAST_DURATION=$((SECONDS - t0))
  if [ "$rc1" -ne 0 ]; then
    fail_with_log "${label1} failed (rc=${rc1})." "$log1" 60
  fi
  if [ "$rc2" -ne 0 ]; then
    fail_with_log "${label2} failed (rc=${rc2})." "$log2" 60
  fi
}

export PATH="/usr/local/cuda/bin:$HOME/.local/bin:$HOME/.cargo/bin:/usr/local/bin:/usr/bin:/bin:$PATH"
export HF_XET_HIGH_PERFORMANCE=1

GPU_NAME="$(nvidia-smi --query-gpu=name --format=csv,noheader 2>/dev/null | head -n 1 | xargs || echo 'Unknown GPU')"
VRAM_MIB="$(nvidia-smi --query-gpu=memory.total --format=csv,noheader,nounits 2>/dev/null | head -n 1 | tr -dc '0-9' || echo '96000')"
[ -z "$VRAM_MIB" ] && VRAM_MIB="96000"
CUDA_ARCH="$(nvidia-smi --query-gpu=compute_cap --format=csv,noheader 2>/dev/null | head -n 1 | tr -d '. \r\n' || echo '120')"
[ -z "$CUDA_ARCH" ] && CUDA_ARCH="120"
RAM_GIB="$(awk '/MemTotal:/ { printf "%d", $2 / 1048576 }' /proc/meminfo 2>/dev/null || echo 176)"
NPROC="$(nproc 2>/dev/null || echo 16)"
BUILD_JOBS="$NPROC"
[ "$BUILD_JOBS" -gt 24 ] && BUILD_JOBS=24

# Physical-core-aware CPU_LANE (avoid SMT oversubscription; leave 2 cores for GPU/I/O)
PHYS_CORES=""
if ls /sys/devices/system/cpu/cpu[0-9]*/topology/thread_siblings_list >/dev/null 2>&1; then
  PHYS_CORES="$(sort -u /sys/devices/system/cpu/cpu[0-9]*/topology/thread_siblings_list 2>/dev/null | sed '/^[[:space:]]*$/d' | wc -l | tr -dc '0-9' || true)"
fi
if ! [[ "$PHYS_CORES" =~ ^[0-9]+$ ]] || [ "$PHYS_CORES" -lt 1 ]; then
  if command -v lscpu >/dev/null 2>&1; then
    _cps="$(lscpu 2>/dev/null | awk -F: '/^Core\(s\) per socket:/ { gsub(/[^0-9]/, "", $2); print $2; exit }' || true)"
    _sock="$(lscpu 2>/dev/null | awk -F: '/^Socket\(s\):/ { gsub(/[^0-9]/, "", $2); print $2; exit }' || true)"
    if [[ "$_cps" =~ ^[0-9]+$ ]] && [[ "$_sock" =~ ^[0-9]+$ ]] && [ "$_cps" -ge 1 ] && [ "$_sock" -ge 1 ]; then
      PHYS_CORES="$((_cps * _sock))"
    fi
  fi
fi
if ! [[ "$PHYS_CORES" =~ ^[0-9]+$ ]] || [ "$PHYS_CORES" -lt 1 ] || [ "$PHYS_CORES" -gt "$NPROC" ]; then
  PHYS_CORES="$NPROC"
fi

if [ "$PHYS_CORES" -lt "$NPROC" ]; then
  CPU_LANE="$((PHYS_CORES - 2))"
  [ "$CPU_LANE" -gt 20 ] && CPU_LANE=20
  [ "$CPU_LANE" -lt 4 ] && CPU_LANE=4
else
  CPU_LANE="$((NPROC - 2))"
  [ "$CPU_LANE" -gt 18 ] && CPU_LANE=18
  [ "$CPU_LANE" -lt 4 ] && CPU_LANE=4
fi

HAS_AMX_BF16=0
if grep -qw amx_bf16 /proc/cpuinfo 2>/dev/null; then
  HAS_AMX_BF16=1
fi

# Gracefully stop any previous servers & free tmpfs RAM + /content disk when switching models
stop_all_engines
if mountpoint -q /mnt/ds4-ram 2>/dev/null; then
  umount /mnt/ds4-ram 2>/dev/null || rm -rf /mnt/ds4-ram/* 2>/dev/null || true
fi
rm -rf /dev/shm/ds4-ram /content/models/ds41-* /content/models/qwen4-* /content/models/qwen4-nvfp4-* 2>/dev/null || true

step_header 1 "Checking build tools, uv & Python dependencies (${GPU_NAME}, sm_${CUDA_ARCH}, ${RAM_GIB} GiB RAM, ${PHYS_CORES}c/${NPROC}t, AMX=${HAS_AMX_BF16})"
install_deps() {
  if ! command -v ninja >/dev/null 2>&1 || ! command -v cmake >/dev/null 2>&1 || ! command -v curl >/dev/null 2>&1; then
    apt-get -qq update
    apt-get -qq install -y aria2 ninja-build cmake build-essential curl ca-certificates
  fi
  if ! command -v uv >/dev/null 2>&1; then
    curl -LsSf https://astral.sh/uv/install.sh | sh
    export PATH="$HOME/.local/bin:$HOME/.cargo/bin:$PATH"
  fi
  if ! python3 -c "import huggingface_hub, hf_xet, jinja2, regex, yaml, tqdm, requests, PIL, psutil, jsonschema" 2>/dev/null; then
    uv pip install --system --break-system-packages -q huggingface_hub hf_xet jinja2 regex pyyaml tqdm requests pillow psutil "jsonschema>=4.18,<5" 2>/dev/null || \
      pip -q install -U huggingface_hub hf_xet jinja2 regex pyyaml tqdm requests pillow psutil "jsonschema>=4.18,<5"
  fi
}
if command -v ninja >/dev/null 2>&1 && command -v cmake >/dev/null 2>&1 && \
   python3 -c "import huggingface_hub, hf_xet, jinja2, regex, yaml, tqdm, requests, PIL, psutil, jsonschema" 2>/dev/null; then
  step_ok "Cached (hf_xet enabled)"
else
  run_with_spinner "Installing build tools, uv & Python packages..." /content/maya-deps.log install_deps || \
    fail_with_log "Failed to install tools/dependencies." /content/maya-deps.log 50
  step_ok "Dependencies ready in $(fmt_duration "$LAST_DURATION")"
fi

if [ "$ENGINE_MODE" = "v3" ]; then
  MAYA_REPO_EFF="${MAYA_REPO:-https://github.com/Maxrio9/project-maya.git}"
  MAYA_REF_EFF="${MAYA_REF:-glm53-dflash-opt-v3}"
else
  MAYA_REPO_EFF="${MAYA_REPO:-https://github.com/mw00/project-maya.git}"
  MAYA_REF_EFF="${MAYA_REF:-main}"
fi
MAYA_BUILD_SIG="${MAYA_REPO_EFF}|${MAYA_REF_EFF}|${CUDA_ARCH}"
MAYA_STAMP="/content/project-maya/build/.maya_build_ok"

need_maya=1
if [ -x /content/project-maya/build/maya ] && [ -f "$MAYA_STAMP" ] && \
   [ "$(cat "$MAYA_STAMP" 2>/dev/null || true)" = "$MAYA_BUILD_SIG" ]; then
  need_maya=0
fi

mkdir -p /content/models/dflash2 "/content/models/${MODEL_DIR}"
need_dflash=0
need_model=0
[ ! -f /content/models/dflash2/GLM-5.3-Flash-DFlash2-Q6_K.gguf ] && need_dflash=1
[ ! -f "/content/models/${MODEL_DIR}/pack/.packed_ok" ] && need_model=1

build_maya_job() {
  if [ "$need_maya" -eq 0 ]; then
    echo "Maya cached (${MAYA_BUILD_SIG})"
    return 0
  fi
  cd /content
  rm -rf /content/project-maya
  if ! git clone --depth 1 --branch "$MAYA_REF_EFF" "$MAYA_REPO_EFF" /content/project-maya; then
    rm -rf /content/project-maya
    git clone --depth 1 "$MAYA_REPO_EFF" /content/project-maya
    cd /content/project-maya
    git fetch --depth 1 origin "$MAYA_REF_EFF"
    git checkout FETCH_HEAD
  fi
  cd /content/project-maya
  python3 -c 'import setup as S; S.get_llama_cpp()'
  cmake -G Ninja -S . -B build \
    -DCMAKE_BUILD_TYPE=Release \
    -DSTRATA_ENABLE_CUDA=ON \
    -DCMAKE_CUDA_ARCHITECTURES="${CUDA_ARCH}" \
    -DSTRATA_NATIVE_EXPERTS=ON \
    -DSTRATA_BUILD_TESTS=OFF \
    -DCMAKE_CUDA_COMPILER=/usr/local/cuda/bin/nvcc \
    -DCUDAToolkit_ROOT=/usr/local/cuda \
    -DSTRATA_GGML_DIR=/content/project-maya/third_party/llama.cpp
  cmake --build build --target maya -j "${BUILD_JOBS}"
  printf '%s\n' "$MAYA_BUILD_SIG" > "$MAYA_STAMP"
}

download_glm53_job() {
  if [ "$need_dflash" -eq 1 ]; then
    local tmp="/content/models/dflash2/GLM-5.3-Flash-DFlash2-Q6_K.gguf.tmp"
    rm -f "$tmp"
    curl -fSL -o "$tmp" \
      "https://huggingface.co/Anbeeld/GLM-5.3-Flash-DFlash2-GGUF/resolve/f3569acb7f9cee95e66d24442d75536eb00ab842/GLM-5.3-Flash-DFlash2-Q6_K.gguf"
    mv -f "$tmp" /content/models/dflash2/GLM-5.3-Flash-DFlash2-Q6_K.gguf
    rm -f /content/models/dflash2/GLM-5.3-Flash-DFlash2-Q4_K_M.gguf 2>/dev/null || true
  fi
  if [ "$need_model" -eq 1 ]; then
    for d in /content/models/MikeRoz-* /content/models/turboderp-*; do
      if [ -d "$d" ] && [ "$(basename "$d")" != "$MODEL_DIR" ]; then
        rm -rf "$d"
        rm -rf /dev/shm/maya-slots 2>/dev/null || true
      fi
    done
    env HF_XET_HIGH_PERFORMANCE=1 python3 - "$HF_REPO" "$HF_REV" "/content/models/${MODEL_DIR}" <<'PY'
import os, sys

repo, rev, dst = sys.argv[1], sys.argv[2], sys.argv[3]
os.environ["HF_HUB_DISABLE_PROGRESS_BARS"] = "1"
from huggingface_hub import snapshot_download

kwargs = {
    "repo_id": repo,
    "local_dir": dst,
    "ignore_patterns": ["*.kate-swp"],
    "max_workers": 8,
}
if rev:
    kwargs["revision"] = rev
if os.environ.get("HF_TOKEN"):
    kwargs["token"] = os.environ["HF_TOKEN"]
snapshot_download(**kwargs)
PY
  fi
}

step_header 2 "Building Maya (${ENGINE_MODE}, sm_${CUDA_ARCH}) + Step 3 Downloading DFlash2 Q6_K & ${HF_REPO}${HF_REV:+@${HF_REV}} in parallel"
if [ "$need_maya" -eq 0 ] && [ "$need_dflash" -eq 0 ] && [ "$need_model" -eq 0 ]; then
  step_ok "Both Maya (${ENGINE_MODE}) and weights cached"
else
  run_parallel_2 \
    "Maya ${ENGINE_MODE} build (sm_${CUDA_ARCH})" /content/maya-build.log build_maya_job \
    "DFlash2 Q6_K + EXL3 (${MODEL_NAME}) download" /content/maya-dl.log download_glm53_job
  step_ok "Maya (${ENGINE_MODE}) + weights ready in $(fmt_duration "$LAST_DURATION")"
fi

step_header 3 "Verified Maya binary (${MAYA_REF_EFF}) & EXL3 weights"
step_ok "Binary: /content/project-maya/build/maya | Weights: /content/models/${MODEL_DIR}"

step_header 4 "Packing EXL3 weights (zero-copy)"
if [ -f "/content/models/${MODEL_DIR}/pack/.packed_ok" ]; then
  step_ok "Cached"
else
  rm -rf "/content/models/${MODEL_DIR}/pack"
  run_with_spinner "Packing EXL3 weights..." /content/maya-pack.log \
    python3 /content/project-maya/tools/exl3_pack.py --model "/content/models/${MODEL_DIR}" || \
    fail_with_log "Failed to pack EXL3 weights." /content/maya-pack.log 50
  touch "/content/models/${MODEL_DIR}/pack/.packed_ok"
  step_ok "Packed in $(fmt_duration "$LAST_DURATION")"
fi

step_header 5 "Writing Maya server config (variant=${GLM_VARIANT}, engine=${ENGINE_MODE}, profile=${MODEL_PROFILE}, parallel=${PARALLEL})"
KV_SUMMARY="$(python3 - \
  "$MODEL_DIR" "$MODEL_NAME" "$GLM_VARIANT" "$CTX" "$SPEC_MIN_P" "$TIER" \
  "$ENGINE_MODE" "$MODEL_PROFILE" "$PARALLEL" "$GLM_KV" \
  "$VRAM_MIB" "$RAM_GIB" "$CUDA_ARCH" "$CPU_LANE" "$HAS_AMX_BF16" <<'PY'
import json, os, sys

(
    model_dir, model_name, variant, ctx_s, spec_p, tier,
    engine_mode, profile, parallel_s, glm_kv,
    vram_mib_s, ram_gib_s, cuda_arch_s, cpu_lane_s, has_amx_s,
) = sys.argv[1:16]
ctx = int(ctx_s)
parallel = int(parallel_s)
vram_gib = int(vram_mib_s) / 1024.0
ram_gib = int(ram_gib_s)
cuda_arch = int(cuda_arch_s) if cuda_arch_s.isdigit() else 120
cpu_lane = int(cpu_lane_s)
has_amx_bf16 = int(has_amx_s)

pack = f"/content/models/{model_dir}/pack"
tier_gb_map = (
    {"2.51": 101.5, "3.05": 119.2, "4.05": 156.3}
    if variant == "stock"
    else {"2.51": 98.1, "3.05": 117.5, "4.05": 153.8}
)
tier_gb = tier_gb_map.get(tier, 120.0)
ram_resident = (ram_gib >= max(32.0, (tier_gb - vram_gib) + 20.0))

args = [
    "--glm-pack", pack,
    "--max-context", str(ctx),
    "--vram-reserve-mib", "200",
    "--dflash", "/content/models/dflash2/GLM-5.3-Flash-DFlash2-Q6_K.gguf",
    "--spec-min-p", spec_p,
]
if ram_resident:
    args.append("--glm-ram-resident")
if parallel > 1:
    args += ["--parallel", str(parallel)]

# Enforce generate.cpp:429-438 rule: --kv k8v4 is INCOMPATIBLE with --kv-resident / --kv-streaming on
need_streaming = (ctx > 131072) or (parallel >= 4 and ctx >= 131072)
if glm_kv == "k8v4":
    args += ["--kv", "k8v4", "--kv-streaming", "off"]
    kv_desc = "k8v4 (VRAM-resident, streaming=off)"
elif glm_kv == "int8" and not need_streaming:
    args += ["--kv", "int8", "--kv-streaming", "off"]
    kv_desc = "int8 (VRAM-resident, streaming=off)"
elif need_streaming:
    kv_res = "65536" if parallel <= 4 else "32768"
    args += ["--kv", "int8", "--kv-streaming", "on", "--kv-resident", kv_res]
    kv_desc = f"int8 (kv-streaming=on, kv-resident={kv_res})"
else:
    args += ["--kv", "k8v4", "--kv-streaming", "off"]
    kv_desc = "k8v4 (VRAM-resident)"

# Auto-gated RAM-backed slot cache (/dev/shm/maya-slots) when /dev/shm & free RAM have headroom
ram_spill_gb = max(0.0, tier_gb - max(0.0, vram_gib - 8.0))
ram_free_after = ram_gib - ram_spill_gb - 12.0
shm_avail_gb = 0.0
try:
    st = os.statvfs("/dev/shm")
    shm_avail_gb = (st.f_bavail * st.f_frsize) / (1024.0 ** 3)
except OSError:
    shm_avail_gb = 0.0

if shm_avail_gb >= 24.0 and ram_free_after >= 32.0:
    try:
        os.makedirs("/dev/shm/maya-slots", exist_ok=True)
        slot_dir = "/dev/shm/maya-slots"
        slot_gb = 20
    except OSError:
        slot_dir = f"{pack}/slots"
        slot_gb = 32
else:
    slot_dir = f"{pack}/slots"
    slot_gb = 32

env = {
    "CUDA_DEVICE_ORDER": "PCI_BUS_ID",
    "CUDA_VISIBLE_DEVICES": "0",
    "MAYA_GLM_CPU_LANE": str(cpu_lane),
    "MAYA_GLM_NGRAM_DRAFT": "1",
    "MAYA_GLM_DSA_GRAPHS": "1",
    "MAYA_GLM_RESIDENT_SKIP": "1",
    "MAYA_GLM_USAGE": f"/content/models/{model_dir}/expert_usage.txt",
    "MAYA_GLM_SLOTS": "16",
    "MAYA_GLM_SLOT_MIN": "512",
    "MAYA_GLM_SLOT_GB": str(slot_gb),
    "MAYA_GLM_SLOT_DIR": slot_dir,
    "MAYA_GLM_SLOT_KEEP": "1",
    "MAYA_GLM_SNAP_GEN": "1",
}
if ram_resident:
    env["MAYA_GLM_RAM_RESIDENT"] = "1"
if tier_gb > (vram_gib - 4.0):
    env["MAYA_GLM_PROMOTE_MIN"] = "4"

# NEVER combine MAYA_GLM_WIN_ROUTE_GLOBAL=1 with win_all_cpu_now
# (MAYA_GLM_PCIE_SHARE=0.00, MAYA_GLM_WIN_ALLCPU=1, or MAYA_GLM_WIN_ALLCPU_MAX_T):
# moe_route_win_global_kernel ignores cpu_plan and allocates VRAM spare slots,
# while glm_window.cu / glm_rows.cu skip moe_fetch_win when win_all_cpu_now is true,
# promoting uninitialized VRAM slots and corrupting router scores.
all_cpu_solo = (parallel == 1 and tier_gb <= (vram_gib + 6.0))
if all_cpu_solo:
    env["MAYA_GLM_PCIE_SHARE"] = "0.00"
else:
    env["MAYA_GLM_WIN_ALLCPU"] = "0"
    env["MAYA_GLM_PCIE_SHARE"] = "0.30"

if engine_mode == "v3":
    # Maxrio9 glm53-dflash-opt-v3 verified flags
    # (NEVER set MAYA_GLM_HC_FUSE=1: PR #1491 measured -3.0% decode regression)
    env.update({
        "MAYA_EXL3_CPU_AMX": str(has_amx_bf16),
        "MAYA_GLM_DFLASH_GPU_STAGE": "1",
        "MAYA_GLM_DFLASH_FUSED": "1",
        "MAYA_GLM_DFLASH_GRAPH": "1",
        "MAYA_EXL3_WIN_TOK": "1",
        "MAYA_GLM_WIN_STAGGER": "0",
        "MAYA_GLM_WIN_KDA_FUSED": "1",
        "MAYA_GLM_WIN_ROUTE_FUSED": "1",
        "MAYA_GLM_WIN_FETCH_OVERLAP": "1",
        "MAYA_GLM_WIN_CPU_MERGE": "1",
        "MAYA_GLM_WIN_EARLY_ROUTE": "1",
        "MAYA_GLM_CPU_PIN_1S": "1",
        "MAYA_GLM_X3_OVERSUB": "2",
    })
    if all_cpu_solo:
        # Disable global window routing so moe_route_win_kernel honors cpu_plan == 0x876543210
        env.update({
            "MAYA_GLM_WIN_ROUTE_GLOBAL": "0",
            "MAYA_GLM_WIN_ROUTE_PARW": "0",
            "MAYA_GLM_WIN_ROUTE_PARX": "0",
        })
    else:
        env.update({
            "MAYA_GLM_WIN_ROUTE_GLOBAL": "1",
            "MAYA_GLM_WIN_ROUTE_PARW": "1",
            "MAYA_GLM_WIN_ROUTE_PARX": "1",
            "MAYA_GLM_WIN_PCIE_PCT": "25",
            "MAYA_GLM_WIN_PCIE_CAP": "4",
            "MAYA_GLM_WIN_PCIE_PROMO_ONLY": "1",
        })
    if cuda_arch >= 80:
        env.update({
            "MAYA_GLM_PRESTAGE_PROP": "1",
            "MAYA_GLM_PREFILL_W16_CACHE": "1",
            "MAYA_GLM_SGEMM_TF32": "1",
            "MAYA_GLM_PREFILL_BF16_TC": "1",
            "MAYA_GLM_PREFILL_ATTN": "mma64",
            "MAYA_GLM_KDA_CHUNK": "2",
            "MAYA_GLM_KDA_CONV_V4": "1",
            "MAYA_GLM_PREFILL_STABLE": "0",
        })
    if parallel > 1:
        env.update({
            "MAYA_GLM_GROUP_EXPERTS": "1",
            "MAYA_GLM_ROWS_WIN_ROUTE": "1",
            "MAYA_GLM_SKIP_EMPTY": "1",
            "MAYA_GLM_ROWS_BATCH": "1",
            "MAYA_GLM_ROWS_KDA_WIN_MULTI": "1",
            "MAYA_GLM_ROWS_ATTN": "1",
            "MAYA_GLM_ROWS_SMALL": "1",
            "MAYA_GLM_ROWS_PCIE_PCT": "25",
            "MAYA_GLM_ROWS_PCIE_CAP": "8",
            "MAYA_GLM_ROWS_PCIE_PROMO_ONLY": "1",
            "MAYA_GLM_MULTI_DFLASH": "1",
            "MAYA_GLM_MULTI_DFLASH_BATCH": "1",
            "MAYA_GLM_MULTI_DFLASH_WATERFILL": "1",
            "MAYA_GLM_DFLASH_BGRAPH": "1",
            "MAYA_GLM_MULTI_DFLASH_C1": "1",
            "MAYA_GLM_MULTI_DFLASH_MAX": "4" if parallel <= 4 else "8",
            "MAYA_GLM_MULTI_DFLASH_CAP": "32" if parallel <= 4 else "48",
            "MAYA_GLM_MULTI_HOST_SNAP": "1",
            "MAYA_GLM_PREFIX_CUT": "1",
            "MAYA_GLM_MULTI_CKPTS": "1",
            "MAYA_GLM_CKPTS": "8" if parallel <= 4 else "4",
            "MAYA_GLM_PREFILL_INTERLEAVE": "4096,2" if parallel <= 4 else "2048,2",
        })
    else:
        env["MAYA_GLM_CKPT_EVERY"] = "0"
elif engine_mode == "stock" and parallel > 1:
    env.update({
        "MAYA_GLM_GROUP_EXPERTS": "1",
        "MAYA_GLM_SKIP_EMPTY": "1",
        "MAYA_GLM_ROWS_BATCH": "1",
        "MAYA_GLM_ROWS_ATTN": "1",
        "MAYA_GLM_ROWS_SMALL": "1",
        "MAYA_GLM_MULTI_HOST_SNAP": "1",
        "MAYA_GLM_PREFIX_CUT": "1",
        "MAYA_GLM_MULTI_CKPTS": "1",
        "MAYA_GLM_CKPTS": "8" if parallel <= 4 else "4",
        "MAYA_GLM_PREFILL_INTERLEAVE": "4096,2" if parallel <= 4 else "2048,2",
    })

cfg = {
    "exe": "/content/project-maya/build/maya",
    "pack": pack,
    "tokenizer": f"{pack}/tokenizer",
    "model": model_name,
    "model_name": model_name,
    "host": "127.0.0.1",
    "port": 8090,
    "max_context": ctx,
    "sampling": {"temperature": 1.0, "top_p": 0.95},
    "reasoning_effort": "high",
    "args": args,
    "env": env,
}
with open("/content/maya-glm53.json", "w") as f:
    json.dump(cfg, f, indent=2)
print(f"{kv_desc} | ram_resident={int(ram_resident)} | slots={slot_dir}({slot_gb}G) | amx={has_amx_bf16}")
PY
)"
if [ "$GLM_KV" = "k8v4" ] && { [ "$CTX" -gt 131072 ] || { [ "$PARALLEL" -ge 4 ] && [ "$CTX" -ge 131072 ]; }; }; then
  step_warn "--kv k8v4 disables --kv-streaming (incompatible with --kv-resident); ensure VRAM fits ${PARALLEL}x${CTX}"
fi
step_ok "Config ready: ${KV_SUMMARY}, engine=${ENGINE_MODE}, profile=${MODEL_PROFILE}, parallel=${PARALLEL}, CPU_LANE=${CPU_LANE}"

step_header 6 "Loading ${MODEL_NAME} into GPU VRAM"
stop_all_engines

nohup python3 /content/project-maya/serve/server.py \
  --engine maya \
  --config /content/maya-glm53.json \
  --host 127.0.0.1 \
  --port 8090 \
  > /content/maya-server.log 2>&1 < /dev/null &
srv_pid=$!

ready=0
t0=$SECONDS
last_probe=-1
last_log=0
frames=('⠋' '⠙' '⠹' '⠸' '⠼' '⠴' '⠦' '⠧' '⠇' '⠏')
idx=0

if [ "$IS_TTY" -eq 0 ]; then
  printf '  Waiting for model load (cold ~3-5 min first time, ~25s warm)...\n'
fi

while true; do
  elapsed=$((SECONDS - t0))
  if ! kill -0 "$srv_pid" 2>/dev/null; then
    fail_with_log "Maya server exited unexpectedly during load." /content/maya-server.log 40
  fi
  if [ "$elapsed" -ge 540 ]; then
    break
  fi
  if [ "$last_probe" -lt 0 ] || [ $((elapsed - last_probe)) -ge 1 ]; then
    last_probe=$elapsed
    if curl -sf http://127.0.0.1:8090/v1/models >/dev/null 2>&1; then
      ready=1
      break
    fi
  fi
  if [ "$IS_TTY" -eq 1 ]; then
    printf '\r\033[K  %s%s%s Loading model into VRAM... %s%s%s' \
      "$C_CYAN" "${frames[$idx]}" "$C_RESET" \
      "$C_DIM" "$(fmt_duration "$elapsed")" "$C_RESET"
    idx=$(( (idx + 1) % ${#frames[@]} ))
    sleep 0.2
  else
    if [ "$elapsed" -gt 0 ] && [ $((elapsed / 30)) -gt "$last_log" ]; then
      last_log=$((elapsed / 30))
      printf '  still loading... (%s)\n' "$(fmt_duration "$elapsed")"
    fi
    sleep 1
  fi
done

cleanup_line
if [ "$ready" -ne 1 ]; then
  fail_with_log "Maya server did not become ready within 540s." /content/maya-server.log 40
fi
step_ok "Model ready in $(fmt_duration "$((SECONDS - t0))")"
REMOTE_EOF

else
  # DeepSeek-V4.1-Flash-1017 Abliterated (Mix-128G) with 3-way parallel build + tmpfs (114 GB) + /content (161 GB Engram)
  cat >> "$REMOTE_SCRIPT_FILE" <<'REMOTE_EOF'
set -euo pipefail
CTX="$1"
DRAFTER_MODE="$2"
MODEL_PROFILE="${3:-single}"
PARALLEL="${4:-1}"
IS_TTY="${5:-0}"
[ -n "${NO_COLOR:-}" ] && IS_TTY=0

if [ "$IS_TTY" -eq 1 ]; then
  C_RESET=$'\033[0m'
  C_BOLD=$'\033[1m'
  C_DIM=$'\033[2m'
  C_CYAN=$'\033[36m'
  C_GREEN=$'\033[32m'
  C_RED=$'\033[31m'
else
  C_RESET=""
  C_BOLD=""
  C_DIM=""
  C_CYAN=""
  C_GREEN=""
  C_RED=""
fi

cleanup_line() {
  [ "$IS_TTY" -eq 1 ] && printf '\r\033[K' || true
}
trap 'cleanup_line; pkill -P $$ 2>/dev/null || true; exit 130' INT TERM

fmt_duration() {
  local s="${1:-0}"
  printf '%02d:%02d' $((s / 60)) $((s % 60))
}

step_header() {
  printf '\n%s[%s/7]%s %s%s%s\n' "$C_CYAN$C_BOLD" "$1" "$C_RESET" "$C_BOLD" "$2" "$C_RESET"
}

step_ok() {
  printf '  %s✓%s %s\n' "$C_GREEN" "$C_RESET" "$1"
}

fail_with_log() {
  local msg="$1"
  local logfile="$2"
  local lines="${3:-50}"
  cleanup_line
  printf '  %s✗ %s%s\n' "$C_RED" "$msg" "$C_RESET" >&2
  if [ -f "$logfile" ]; then
    printf 'Last %s lines of %s:\n' "$lines" "$logfile" >&2
    tail -n "$lines" "$logfile" >&2 || true
  fi
  exit 42
}

stop_all_engines() {
  local pat='sglang\.launch_server|sglang serve|sglang::|llama-server|build/maya(-ds4)?([[:space:]]|$)|serve/server\.py'
  local pids="" pid i=0
  find_engine_pids() {
    pgrep -f "$pat" 2>/dev/null | awk -v me="$$" -v p="$PPID" '$1 != me && $1 != p' || true
  }
  pids="$(find_engine_pids)"
  [ -z "$pids" ] && return 0
  while IFS= read -r pid; do
    [ -n "$pid" ] && kill -TERM "$pid" 2>/dev/null || true
  done <<< "$pids"
  while [ "$i" -lt 30 ]; do
    pids="$(find_engine_pids)"
    [ -z "$pids" ] && return 0
    sleep 0.5
    i=$((i + 1))
  done
  pids="$(find_engine_pids)"
  if [ -n "$pids" ]; then
    while IFS= read -r pid; do
      [ -n "$pid" ] && kill -KILL "$pid" 2>/dev/null || true
    done <<< "$pids"
    sleep 0.5
  fi
}

LAST_DURATION=0
run_with_spinner() {
  local label="$1"
  local logfile="$2"
  shift 2
  local t0=$SECONDS
  "$@" > "$logfile" 2>&1 &
  local pid=$!
  local frames=('⠋' '⠙' '⠹' '⠸' '⠼' '⠴' '⠦' '⠧' '⠇' '⠏')
  local idx=0
  if [ "$IS_TTY" -eq 1 ]; then
    while kill -0 "$pid" 2>/dev/null; do
      local elapsed=$((SECONDS - t0))
      printf '\r\033[K  %s%s%s %s %s%s%s' \
        "$C_CYAN" "${frames[$idx]}" "$C_RESET" \
        "$label" \
        "$C_DIM" "$(fmt_duration "$elapsed")" "$C_RESET"
      idx=$(( (idx + 1) % ${#frames[@]} ))
      sleep 0.15
    done
    printf '\r\033[K'
  else
    printf '  %s\n' "$label"
  fi
  local rc=0
  wait "$pid" || rc=$?
  LAST_DURATION=$((SECONDS - t0))
  return "$rc"
}

run_parallel_3() {
  local label1="$1" log1="$2" fn1="$3"
  local label2="$4" log2="$5" fn2="$6"
  local label3="$7" log3="$8" fn3="$9"
  local t0=$SECONDS
  "$fn1" > "$log1" 2>&1 &
  local pid1=$!
  "$fn2" > "$log2" 2>&1 &
  local pid2=$!
  "$fn3" > "$log3" 2>&1 &
  local pid3=$!
  local frames=('⠋' '⠙' '⠹' '⠸' '⠼' '⠴' '⠦' '⠧' '⠇' '⠏')
  local idx=0 last_log=0
  if [ "$IS_TTY" -eq 0 ]; then
    printf '  ▸ [parallel-3] %s  +  %s  +  %s\n' "$label1" "$label2" "$label3"
  fi
  while kill -0 "$pid1" 2>/dev/null || kill -0 "$pid2" 2>/dev/null || kill -0 "$pid3" 2>/dev/null; do
    local elapsed=$((SECONDS - t0))
    local s1="done" s2="done" s3="done"
    kill -0 "$pid1" 2>/dev/null && s1="running"
    kill -0 "$pid2" 2>/dev/null && s2="running"
    kill -0 "$pid3" 2>/dev/null && s3="running"
    if [ "$IS_TTY" -eq 1 ]; then
      printf '\r\033[K  %s%s%s %s [%s] · %s [%s] · %s [%s] %s%s%s' \
        "$C_CYAN" "${frames[$idx]}" "$C_RESET" \
        "$label1" "$s1" "$label2" "$s2" "$label3" "$s3" \
        "$C_DIM" "$(fmt_duration "$elapsed")" "$C_RESET"
      idx=$(( (idx + 1) % ${#frames[@]} ))
      sleep 0.2
    else
      if [ "$elapsed" -gt 0 ] && [ $((elapsed / 30)) -gt "$last_log" ]; then
        last_log=$((elapsed / 30))
        printf '  [parallel %s] %s=%s | %s=%s | %s=%s\n' \
          "$(fmt_duration "$elapsed")" "$label1" "$s1" "$label2" "$s2" "$label3" "$s3"
      fi
      sleep 2
    fi
  done
  cleanup_line
  local rc1=0 rc2=0 rc3=0
  wait "$pid1" || rc1=$?
  wait "$pid2" || rc2=$?
  wait "$pid3" || rc3=$?
  LAST_DURATION=$((SECONDS - t0))
  if [ "$rc1" -ne 0 ]; then
    fail_with_log "${label1} failed (rc=${rc1})." "$log1" 60
  fi
  if [ "$rc2" -ne 0 ]; then
    fail_with_log "${label2} failed (rc=${rc2})." "$log2" 60
  fi
  if [ "$rc3" -ne 0 ]; then
    fail_with_log "${label3} failed (rc=${rc3})." "$log3" 60
  fi
}

export PATH="/usr/local/cuda/bin:$HOME/.local/bin:$HOME/.cargo/bin:/usr/local/bin:/usr/bin:/bin:$PATH"
export HF_XET_HIGH_PERFORMANCE=1

CUDA_ARCH="$(nvidia-smi --query-gpu=compute_cap --format=csv,noheader 2>/dev/null | head -n 1 | tr -d '. \r\n' || echo '120')"
[ -z "$CUDA_ARCH" ] && CUDA_ARCH="120"
NPROC="$(nproc 2>/dev/null || echo 16)"
BUILD_JOBS="$NPROC"
[ "$BUILD_JOBS" -gt 24 ] && BUILD_JOBS=24
LOAD_THREADS="$((NPROC / 2))"
[ "$LOAD_THREADS" -gt 24 ] && LOAD_THREADS=24
[ "$LOAD_THREADS" -lt 8 ] && LOAD_THREADS=8

step_header 1 "Preparing storage split (tmpfs RAM disk + /content disk)"
stop_all_engines
# Free GLM-5.3 and Qwen4 model caches if switching models on the same VM
rm -rf /dev/shm/maya-slots /content/models/MikeRoz-* /content/models/turboderp-* /content/models/dflash2 /content/models/qwen4-* /content/models/qwen4-nvfp4-* 2>/dev/null || true

RAM_BASE="/mnt/ds4-ram"
mkdir -p "$RAM_BASE"
if ! mountpoint -q "$RAM_BASE" 2>/dev/null; then
  if ! mount -t tmpfs -o size=124G,mode=0755 tmpfs "$RAM_BASE" 2>/dev/null; then
    mount -o remount,size=124G /dev/shm 2>/dev/null || true
    RAM_BASE="/dev/shm/ds4-ram"
    mkdir -p "$RAM_BASE"
  fi
fi

RAM_AVAIL_GB="$(df -BG --output=avail "$RAM_BASE" | tail -n 1 | tr -dc '0-9')"
DISK_AVAIL_GB="$(df -BG --output=avail /content | tail -n 1 | tr -dc '0-9')"
step_ok "RAM disk (${RAM_BASE}): ${RAM_AVAIL_GB} GiB free | /content disk: ${DISK_AVAIL_GB} GiB free"

if [ ! -f "${RAM_BASE}/Mix-128G/.backbone_ok" ] && [ "${RAM_AVAIL_GB:-0}" -lt 114 ]; then
  printf '  %s✗ RAM disk %s has only %s GiB free (need >= 114 GiB for Mix-128G backbone).%s\n' \
    "$C_RED" "$RAM_BASE" "$RAM_AVAIL_GB" "$C_RESET" >&2
  exit 42
fi
REQ_DISK_GB=168
if [ "$DRAFTER_MODE" = "full" ]; then
  REQ_DISK_GB=172
fi
if [ ! -f "/content/models/ds41-engram/.engram_ok" ] && [ "${DISK_AVAIL_GB:-0}" -lt "$REQ_DISK_GB" ]; then
  printf '  %s✗ /content has only %s GiB free (need >= %s GiB for Q6_K Engram + DSpark [%s]).%s\n' \
    "$C_RED" "$DISK_AVAIL_GB" "$REQ_DISK_GB" "$DRAFTER_MODE" "$C_RESET" >&2
  df -h /content >&2
  exit 42
fi

step_header 2 "Checking build tools, uv & Python dependencies (hf_xet)"
install_deps() {
  if ! command -v ninja >/dev/null 2>&1 || ! command -v cmake >/dev/null 2>&1 || ! command -v curl >/dev/null 2>&1; then
    apt-get -qq update
    apt-get -qq install -y aria2 ninja-build cmake build-essential curl ca-certificates
  fi
  if ! command -v uv >/dev/null 2>&1; then
    curl -LsSf https://astral.sh/uv/install.sh | sh
    export PATH="$HOME/.local/bin:$HOME/.cargo/bin:$PATH"
  fi
  if ! python3 -c "import huggingface_hub, hf_xet, jinja2, regex, yaml, tqdm, requests, PIL, psutil, jsonschema" 2>/dev/null; then
    uv pip install --system --break-system-packages -q huggingface_hub hf_xet jinja2 regex pyyaml tqdm requests pillow psutil "jsonschema>=4.18,<5" 2>/dev/null || \
      pip -q install -U huggingface_hub hf_xet jinja2 regex pyyaml tqdm requests pillow psutil "jsonschema>=4.18,<5"
  fi
}
if command -v ninja >/dev/null 2>&1 && command -v cmake >/dev/null 2>&1 && \
   python3 -c "import huggingface_hub, hf_xet, jinja2, regex, yaml, tqdm, requests, PIL, psutil, jsonschema" 2>/dev/null; then
  step_ok "Cached (hf_xet enabled)"
else
  run_with_spinner "Installing build tools, uv & Python packages..." /content/maya-deps.log install_deps || \
    fail_with_log "Failed to install tools/dependencies." /content/maya-deps.log 50
  step_ok "Dependencies ready in $(fmt_duration "$LAST_DURATION")"
fi

MAYA_DS4_REPO="${MAYA_REPO:-https://github.com/mw00/project-maya.git}"
MAYA_DS4_REF="${MAYA_REF:-main}"
MAYA_DS4_SIG="${MAYA_DS4_REPO}|${MAYA_DS4_REF}|${CUDA_ARCH}"
MAYA_DS4_STAMP="/content/project-maya/build/.maya_ds4_build_ok"

need_ds4_build=1
if [ -x /content/project-maya/build/maya-ds4 ] && [ -f "$MAYA_DS4_STAMP" ] && \
   [ "$(cat "$MAYA_DS4_STAMP" 2>/dev/null || true)" = "$MAYA_DS4_SIG" ]; then
  need_ds4_build=0
fi

mkdir -p /content/models/ds41-engram /content/models/ds41-dspark /content/models/ds41-abliterated

hf_pull() {
  local xet_cache="$1"
  local repo="$2"
  local rev="$3"
  local dst="$4"
  local patterns="$5"
  mkdir -p "$xet_cache"
  env HF_XET_HIGH_PERFORMANCE=1 HF_XET_CACHE="$xet_cache" python3 - "$repo" "$rev" "$dst" "$patterns" <<'PY'
import os, sys

repo, rev, dst, patterns_csv = sys.argv[1], sys.argv[2], sys.argv[3], sys.argv[4]
patterns = [p for p in patterns_csv.split(",") if p]
os.environ["HF_HUB_DISABLE_PROGRESS_BARS"] = "1"

from huggingface_hub import snapshot_download

kwargs = {
    "repo_id": repo,
    "revision": rev,
    "local_dir": dst,
    "allow_patterns": patterns,
    "max_workers": 8,
}
if os.environ.get("HF_TOKEN"):
    kwargs["token"] = os.environ["HF_TOKEN"]
snapshot_download(**kwargs)
PY
}

build_maya_ds4_job() {
  if [ "$need_ds4_build" -eq 0 ]; then
    echo "maya-ds4 cached (${MAYA_DS4_SIG})"
    return 0
  fi
  cd /content
  rm -rf /content/project-maya
  if ! git clone --depth 1 --branch "$MAYA_DS4_REF" "$MAYA_DS4_REPO" /content/project-maya; then
    rm -rf /content/project-maya
    git clone --depth 1 "$MAYA_DS4_REPO" /content/project-maya
    cd /content/project-maya
    git fetch --depth 1 origin "$MAYA_DS4_REF"
    git checkout FETCH_HEAD
  fi
  cd /content/project-maya
  python3 -c 'import setup as S; S.get_llama_cpp()'
  cmake -G Ninja -S . -B build \
    -DCMAKE_BUILD_TYPE=Release \
    -DSTRATA_ENABLE_CUDA=ON \
    -DCMAKE_CUDA_ARCHITECTURES="${CUDA_ARCH}" \
    -DSTRATA_NATIVE_EXPERTS=ON \
    -DSTRATA_BUILD_TESTS=OFF \
    -DCMAKE_CUDA_COMPILER=/usr/local/cuda/bin/nvcc \
    -DCUDAToolkit_ROOT=/usr/local/cuda \
    -DSTRATA_GGML_DIR=/content/project-maya/third_party/llama.cpp
  cmake --build build --target maya-ds4 -j "${BUILD_JOBS}"
  printf '%s\n' "$MAYA_DS4_SIG" > "$MAYA_DS4_STAMP"
}

download_ds4_ram_job() {
  if [ -f "${RAM_BASE}/Mix-128G/.backbone_ok" ]; then
    echo "Mix-128G backbone cached in ${RAM_BASE}/Mix-128G"
    return 0
  fi
  hf_pull \
    "/tmp/xet-ds4-ram" \
    "orcarouter/DeepSeek-V4.1-Flash-1017-abliterated-GGUF" \
    "349470a09c1fca35862b0796e726b9fe00a947df" \
    "$RAM_BASE" \
    "Mix-128G/DeepSeek-V4.1-Flash-1017-abliterated-Mix-128G-00001-of-00005.gguf,Mix-128G/DeepSeek-V4.1-Flash-1017-abliterated-Mix-128G-00003-of-00005.gguf,Mix-128G/DeepSeek-V4.1-Flash-1017-abliterated-Mix-128G-00004-of-00005.gguf,Mix-128G/DeepSeek-V4.1-Flash-1017-abliterated-Mix-128G-00005-of-00005.gguf"
  touch "${RAM_BASE}/Mix-128G/.backbone_ok"
}

download_ds4_disk_job() {
  if [ ! -f "/content/models/ds41-engram/.engram_ok" ]; then
    hf_pull \
      "/tmp/xet-ds4-disk" \
      "peasantsmith/DeepSeek-V4.1-Flash-1017-Maya-GGUF" \
      "c33d87b8c7a3b7d55e71324dc82395587a870b0b" \
      "/content/models/ds41-engram" \
      "Maya-XS/DeepSeek-V4.1-Flash-1017-Maya-XS-IQ1_S-00004-of-00005.gguf,Maya-XS/DeepSeek-V4.1-Flash-1017-Maya-XS-IQ1_S-00005-of-00005.gguf"
    touch "/content/models/ds41-engram/.engram_ok"
  fi
  if [ "$DRAFTER_MODE" = "xs2" ]; then
    if [ ! -f "/content/models/ds41-dspark/dspark/dspark-xs2.json" ] || [ ! -f "/content/models/ds41-dspark/dspark/dspark-xs2.bin" ]; then
      hf_pull \
        "/tmp/xet-ds4-disk" \
        "peasantsmith/DeepSeek-V4.1-Flash-1017-Maya-GGUF" \
        "c33d87b8c7a3b7d55e71324dc82395587a870b0b" \
        "/content/models/ds41-dspark" \
        "dspark/dspark-xs2.bin,dspark/dspark-xs2.json"
    fi
  elif [ "$DRAFTER_MODE" = "full" ]; then
    if [ ! -f "/content/models/ds41-dspark/dspark/dspark.json" ] || [ ! -f "/content/models/ds41-dspark/dspark/dspark.bin" ]; then
      hf_pull \
        "/tmp/xet-ds4-disk" \
        "peasantsmith/DeepSeek-V4.1-Flash-1017-Maya-GGUF" \
        "c33d87b8c7a3b7d55e71324dc82395587a870b0b" \
        "/content/models/ds41-dspark" \
        "dspark/dspark.bin,dspark/dspark.json"
    fi
  fi
}

step_header 3 "3-Way Parallel Pipeline: maya-ds4 build + Mix-128G -> RAM + Engram/DSpark -> /content"
run_parallel_3 \
  "maya-ds4 build (sm_${CUDA_ARCH})" /content/maya-ds4-build.log build_maya_ds4_job \
  "Mix-128G -> RAM (114 GB)" /content/maya-ds4-ram.log download_ds4_ram_job \
  "Engram+DSpark -> SSD (165 GB)" /content/maya-ds4-disk.log download_ds4_disk_job
rm -rf /tmp/xet-ds4-ram /tmp/xet-ds4-disk 2>/dev/null || true
step_ok "3-way build + dual-device downloads finished in $(fmt_duration "$LAST_DURATION")"

DRAFTER_JSON=""
if [ "$DRAFTER_MODE" = "xs2" ]; then
  DRAFTER_JSON="/content/models/ds41-dspark/dspark/dspark-xs2.json"
elif [ "$DRAFTER_MODE" = "full" ]; then
  DRAFTER_JSON="/content/models/ds41-dspark/dspark/dspark.json"
fi
step_header 4 "Verified maya-ds4 binary, tmpfs backbone & Engram tables"
step_ok "Binary: /content/project-maya/build/maya-ds4 | Drafter: ${DRAFTER_MODE}"

step_header 5 "Packing DeepSeek-V4.1-Flash GGUF + Engram (zero-copy)"
PACK_DIR="/content/models/ds41-abliterated/maya-ds4"
PACK_STAMP="${PACK_DIR}/.packed_${DRAFTER_MODE}"
if [ -f "$PACK_STAMP" ]; then
  step_ok "Cached (${PACK_DIR})"
else
  rm -rf "$PACK_DIR"
  pack_cmd=(
    python3 /content/project-maya/tools/ds4/pack_gguf.py
    --model "${RAM_BASE}/Mix-128G"
    --out "$PACK_DIR"
    --engram /content/models/ds41-engram/Maya-XS
    --without DeepSeek-V4.1-Flash-1017-abliterated-Mix-128G-00002-of-00005.gguf
  )
  if [ -n "$DRAFTER_JSON" ]; then
    pack_cmd+=(--drafter "$DRAFTER_JSON")
  fi
  run_with_spinner "Indexing GGUF tensors, Engram hash tables & tokenizer..." /content/maya-ds4-pack.log "${pack_cmd[@]}" || \
    fail_with_log "Failed to pack DeepSeek-V4.1-Flash GGUF." /content/maya-ds4-pack.log 50
  touch "$PACK_STAMP"
  step_ok "Packed in $(fmt_duration "$LAST_DURATION")"
fi

step_header 6 "Writing maya-ds4 server config (profile=${MODEL_PROFILE}, parallel=${PARALLEL}, SLOT_KEEP=1, INDEX_TC=1)"
python3 - "$PACK_DIR" "$CTX" "$DRAFTER_MODE" "$PARALLEL" "$LOAD_THREADS" <<'PY'
import json, sys

pack, ctx, drafter_mode, parallel, load_threads = (
    sys.argv[1], int(sys.argv[2]), sys.argv[3], int(sys.argv[4]), int(sys.argv[5])
)

args = [
    "--pack", pack,
    "--max-context", str(ctx),
    "--tp", "1",
    "--threads", "on",
    "--mmap-experts", "on",
    "--reserve-mib", "512",
    "--vision", "off",
]
if parallel > 1:
    args += ["--parallel", str(parallel)]
if drafter_mode == "none":
    args += ["--dspark", "none"]

cfg = {
    "exe": "/content/project-maya/build/maya-ds4",
    "cwd": "/content/project-maya",
    "tokenizer": f"{pack}/tokenizer",
    "model": "deepseek-v4.1-flash-abliterated",
    "model_name": "deepseek-v4.1-flash-abliterated",
    "host": "127.0.0.1",
    "port": 8090,
    "max_context": ctx,
    "gpu": [0],
    "sampling": {"temperature": 1.0, "top_p": 1.0},
    "reasoning_effort": "high",
    "args": args,
    "env": {
        "CUDA_DEVICE_ORDER": "PCI_BUS_ID",
        "CUDA_VISIBLE_DEVICES": "0",
        "DS4_INDEX_TC": "1",
        "MAYA_DS4_LOAD_THREADS": str(load_threads),
        "MAYA_DS4_LOAD_DROP_CACHE": "1",
        "MAYA_DS4_SLOT_KEEP": "1",
        "MAYA_DS4_SLOT_CAP": "8",
    },
}
with open("/content/maya-ds41.json", "w") as f:
    json.dump(cfg, f, indent=2)
PY
step_ok "Config ready: parallel=${PARALLEL}, DS4_INDEX_TC=1, LOAD_THREADS=${LOAD_THREADS}, SLOT_KEEP=1 (cap=8), drafter=${DRAFTER_MODE}"

step_header 7 "Loading DeepSeek-V4.1-Flash Abliterated into GPU VRAM"
stop_all_engines

nohup python3 /content/project-maya/serve/server.py \
  --engine maya \
  --config /content/maya-ds41.json \
  --host 127.0.0.1 \
  --port 8090 \
  > /content/maya-server.log 2>&1 < /dev/null &
srv_pid=$!

ready=0
t0=$SECONDS
last_probe=-1
last_log=0
frames=('⠋' '⠙' '⠹' '⠸' '⠼' '⠴' '⠦' '⠧' '⠇' '⠏')
idx=0

if [ "$IS_TTY" -eq 0 ]; then
  printf '  Waiting for maya-ds4 model load...\n'
fi

while true; do
  elapsed=$((SECONDS - t0))
  if ! kill -0 "$srv_pid" 2>/dev/null; then
    fail_with_log "maya-ds4 server exited unexpectedly during load." /content/maya-server.log 50
  fi
  if [ "$elapsed" -ge 600 ]; then
    break
  fi
  if [ "$last_probe" -lt 0 ] || [ $((elapsed - last_probe)) -ge 1 ]; then
    last_probe=$elapsed
    if curl -sf http://127.0.0.1:8090/v1/models >/dev/null 2>&1; then
      ready=1
      break
    fi
  fi
  if [ "$IS_TTY" -eq 1 ]; then
    printf '\r\033[K  %s%s%s Loading DeepSeek-V4.1-Flash into VRAM... %s%s%s' \
      "$C_CYAN" "${frames[$idx]}" "$C_RESET" \
      "$C_DIM" "$(fmt_duration "$elapsed")" "$C_RESET"
    idx=$(( (idx + 1) % ${#frames[@]} ))
    sleep 0.2
  else
    if [ "$elapsed" -gt 0 ] && [ $((elapsed / 30)) -gt "$last_log" ]; then
      last_log=$((elapsed / 30))
      printf '  still loading... (%s)\n' "$(fmt_duration "$elapsed")"
    fi
    sleep 1
  fi
done

cleanup_line
if [ "$ready" -ne 1 ]; then
  fail_with_log "maya-ds4 server did not become ready within 600s." /content/maya-server.log 50
fi
step_ok "DeepSeek-V4.1-Flash ready in $(fmt_duration "$((SECONDS - t0))")"
REMOTE_EOF
fi

run_remote_provision() {
  local max_ssh_tries=4
  local ssh_try=1
  local ssh_bin="${SSH_BIN:-ssh}"
  local remote_cmd

  if [ "$MODEL_FAMILY" = "qwen4" ]; then
    remote_cmd="bash -s -- $(printf '%q ' "$HF_REPO" "$MODEL_DIR" "$QWEN_QUANT" "$QWEN_ENTRY_FILE" "$QWEN_PATTERNS" "$MODEL_NAME" "$CTX" "$QWEN_REASONING" "$QWEN_VISION" "$QWEN_MTP" "$MODEL_ENGINE" "$PARALLEL" "$QWEN_KV" "$LOCAL_IS_TTY")"
  elif [ "$MODEL_FAMILY" = "qwen4-nvfp4" ]; then
    remote_cmd="bash -s -- $(printf '%q ' "$HF_REPO" "$MODEL_DIR" "$MODEL_NAME" "$CTX" "$QWEN_NVFP4_SPEC" "$QWEN_NVFP4_KV" "$QWEN_NVFP4_MOE" "$MODEL_PROFILE" "$LOCAL_IS_TTY" "$QWEN_NVFP4_HICACHE_GB")"
  elif [ "$MODEL_FAMILY" = "glm53" ]; then
    remote_cmd="bash -s -- $(printf '%q ' "$HF_REPO" "$HF_REV" "$MODEL_DIR" "$MODEL_NAME" "$GLM_VARIANT" "$CTX" "$SPEC_MIN_P" "$TIER" "$MODEL_ENGINE" "$MODEL_PROFILE" "$PARALLEL" "$GLM_KV" "$LOCAL_IS_TTY")"
  else
    remote_cmd="bash -s -- $(printf '%q ' "$CTX" "$DS4_DRAFTER" "$MODEL_PROFILE" "$PARALLEL" "$LOCAL_IS_TTY")"
  fi

  local ctrl_sock="/tmp/colab-ssh-${SESSION}.sock"

  while [ "$ssh_try" -le "$max_ssh_tries" ]; do
    local rc=0
    if [ -S "$ctrl_sock" ] && "$ssh_bin" -S "$ctrl_sock" -O check root@colab >/dev/null 2>&1; then
      "$ssh_bin" -S "$ctrl_sock" root@colab "$remote_cmd" < "$REMOTE_SCRIPT_FILE" || rc=$?
    else
      "$ssh_bin" -i "$KEY" \
        -o IdentitiesOnly=yes \
        -o "ProxyCommand=${COLAB_BIN} ssh --proxy-mode -s ${SESSION} -i ${KEY}" \
        -o StrictHostKeyChecking=no \
        -o UserKnownHostsFile=/dev/null \
        -o Compression=no \
        -o IPQoS=throughput \
        -o TCPKeepAlive=yes \
        -o ServerAliveInterval=15 \
        -o ServerAliveCountMax=6 \
        -o ConnectTimeout=25 \
        root@colab \
        "$remote_cmd" \
        < "$REMOTE_SCRIPT_FILE" || rc=$?
    fi

    if [ "$rc" -eq 0 ]; then
      return 0
    fi
    if [ "$rc" -eq 42 ] || [ "$rc" -eq 130 ]; then
      return "$rc"
    fi

    if [ "$ssh_try" -lt "$max_ssh_tries" ]; then
      local st_rc=0 st_out
      st_out="$("$COLAB_BIN" status -s "$SESSION" 2>&1)" || st_rc=$?
      if [ "$st_rc" -ne 0 ] || grep -qiE "not found|no active sessions|does not exist" <<<"$st_out"; then
        printf '\n  %s✗%s Colab session %s%s%s is no longer active.\n' \
          "$C_YELLOW" "$C_RESET" "$C_BOLD" "$SESSION" "$C_RESET" >&2
        if [ "$WAIT_FOR_GPU" = "1" ]; then
          printf '  %s▸%s Re-allocating GPU session...\n' "$C_YELLOW" "$C_RESET"
          create_gpu_session
          GPU_LABEL="$(gpu_display_label "$ALLOCATED_GPU")"
          GPU_RATE="$(gpu_rate_label "$ALLOCATED_GPU")"
          ssh_try=$((ssh_try + 1))
          continue
        fi
        return 1
      fi

      local wait_s=$((ssh_try * 5))
      printf '\n  %s▸%s SSH/WebSocket interrupted (rc=%s). Keep-alive reconnecting (%s/%s) in %ss...\n' \
        "$C_YELLOW" "$C_RESET" "$rc" "$ssh_try" "$max_ssh_tries" "$wait_s" >&2
      sleep "$wait_s"
    fi
    ssh_try=$((ssh_try + 1))
  done

  printf '\n  %s✗%s Could not complete SSH provisioning after %s attempts.\n' \
    "$C_YELLOW" "$C_RESET" "$max_ssh_tries" >&2
  printf '  If Colab VM is still running, stop billing with: %s/stop.sh %s %s\n' \
    "$SCRIPT_DIR" "$SESSION" "$LOCAL_PORT" >&2
  return 1
}

write_tunnel_meta() {
  METAFILE="/tmp/colab-tunnel-${SESSION}-${LOCAL_PORT}.env"
  cat > "$METAFILE" <<EOF
MODEL_FAMILY="${MODEL_FAMILY}"
MODEL_TITLE="${MODEL_TITLE}"
MODEL_TIER="${TIER}"
MODEL_TIER_DESC="${MODEL_TIER_DESC}"
MODEL_CTX="${CTX}"
MODEL_NAME="${MODEL_NAME}"
GPU_LABEL="${GPU_LABEL}"
GPU_RATE="${GPU_RATE}"
EOF
}

write_tunnel_meta
prov_rc=0
run_remote_provision || prov_rc=$?
rm -f "$REMOTE_SCRIPT_FILE"
if [ "$prov_rc" -ne 0 ]; then
  if [ "$prov_rc" -ne 130 ]; then
    notify_mac "Colab Provisioning Failed" "${MODEL_TITLE} failed on ${SESSION} (${ALLOCATED_GPU}) — check terminal" "Basso"
  fi
  exit "$prov_rc"
fi
notify_mac "${MODEL_TITLE} Ready" "${ALLOCATED_GPU} (${SESSION}) live on http://127.0.0.1:${LOCAL_PORT}/v1" "Hero"

write_tunnel_meta

export MODEL_FAMILY="$MODEL_FAMILY"
export MODEL_TITLE="$MODEL_TITLE"
export MODEL_TIER="$TIER"
export MODEL_TIER_DESC="$MODEL_TIER_DESC"
export MODEL_CTX="$CTX"
export MODEL_NAME="$MODEL_NAME"
export GPU_LABEL="$GPU_LABEL"
export GPU_RATE="$GPU_RATE"

TUNNEL_ARGS=("$SESSION" "$LOCAL_PORT" "$TUNNEL_MODE")
if [ "$BENCH_ON" = "1" ]; then
  TUNNEL_ARGS+=(--bench)
  if [ "$BENCH_CONCUR" -gt 1 ]; then
    TUNNEL_ARGS+=(--bench-concur "$BENCH_CONCUR")
  fi
fi
exec "${SCRIPT_DIR}/tunnel.sh" "${TUNNEL_ARGS[@]}"
