# `colab-serve` — One-Command Open-Weight LLM Launcher for Google Colab GPUs

Run open-weight LLMs (Qwen4, GLM-5.3, DeepSeek-V4.1) on **Google Colab G4 (Blackwell 96 GB)**, **H100 (80 GB)**, or **A100**, tunneled directly to `http://127.0.0.1:18100` with both **OpenAI** (`/v1/chat/completions`) and **Anthropic** (`/v1/messages`) APIs.

Built for solo coding and multi-agent workflows (`pi`, Claude Code, Codex, OpenCode, OpenAI SDK) on **macOS** and **Linux**.

---

## Features

- **Automatic GPU allocation retries**: smart backoff when busy, instant stop on auth/quota errors (`--no-wait` to disable)
- **Multi-GPU auto-fallback (optional)**: with `--gpu auto`, rotates `G4 → H100` and adapts automatically to whichever GPU is assigned
- **Live credit & VM check**: shows Colab account, CU balance, hours left, active VMs, and one-key account switch (`a`)
- **No wasted credits**: local pre-flight checks before billing, `--dry-run` mode, and one-command `./stop.sh` teardown
- **Fast setup & warm reuse**: parallel weight download + engine setup, and ~45s warm restarts on running VMs
- **Auto-reconnecting SSH tunnel**: foreground or `--bg`, auto-reconnects on drops, keeps macOS awake, tuned for 8–32 agent streams
- **Live VM shell without disconnects**: `./start.sh ssh` reuses the active tunnel so you avoid Colab's `HTTP 429` limit
- **2-Enter interactive menu + full CLI**: press Enter twice for recommended defaults or saved presets, or customize via prompts/flags
- **Settings & per-model presets**: save your own defaults globally and per model in `~/.config/colab-serve/settings.json` (`s` in menu or `./start.sh settings`)
- **Web dashboard & live streams wall**: browser control plane (`./start.sh web` or `w` in menu) with real-time aggregate `tok/s` sparkline, per-stream output & collapsible reasoning cards, standalone GPU machine allocator with live retry search & desktop/browser notifications, multi-palette theming, live console logs, and visual preset editor
- **Built-in speed benchmark**: live solo or concurrent (`--bench` / `--bench-concur N`) TTFT + `tok/s` test on startup
- **High multi-agent cache hit rate**: lossless prefix caching, `cached_tokens` reporting, and opt-in host RAM KV cache (`--hicache`)
- **macOS desktop alerts**: native sound notifications when a GPU is allocated, when the model is ready, or when allocation/provisioning fails (`--no-notify` to disable)
- **Ready-to-use `pi` coding-agent kit**: pre-tuned model configs and a fast-compaction extension in [`extras/pi/`](./extras/pi/README.md)

---

## Prerequisites & 3-Step Quick Start

### Prerequisites
- A **Google Colab Pro / Pay-As-You-Go** account with Compute Units (`G4` ≈ `12.35 CU/hr`, `H100` ≈ `18.05 CU/hr`).
- **macOS** (works on default Bash 3.2) or **Linux** with `ssh`, `curl`, and `python3`.
- [`google-colab-cli`](https://pypi.org/project/google-colab-cli/) installed and authenticated:

```bash
# Install Google Colab CLI (pick one):
uv tool install google-colab-cli
# or: pipx install google-colab-cli
# or: pip install google-colab-cli

# Authenticate with your Google account once:
colab login
```

### Launch in 3 Steps

```bash
# 1. Clone this repository
git clone https://github.com/caisergan/colab-serve.git
cd colab-serve

# 2. Check your Colab balance & launch interactively (Enter ×2 = recommended G4 setup)
./start.sh

# 3. IMPORTANT: Always stop your VM when finished to end Colab billing!
./stop.sh
```

> **Tip:** Run `./start.sh qwen4-nvfp4 --dry-run` first to verify your Colab login, credit balance, and launch plan without allocating a billable VM.

---

## Which Model Should I Pick?

| Scenario | Pick | GPU | Real-World Speed | Context & KV | First-Run Setup | Notes |
|---|---|---|---|---|---|---|
| **Daily coding & 1–32 parallel agents (`pi`, Codex, Claude Code)** | **`qwen4-nvfp4`** ★ | **G4 only** (Blackwell 96 GB) | **~130–200 tok/s solo**; **450–775 tok/s aggregate** across concurrent agents (DFlash2 + RadixCache) | **262K** (up to 1M), **~1.05M–1.1M BF16 KV** | ~4–6 min cold (47 GB + SGLang `cu130`); ~45s warm | Best overall speed, cost (`12.35 CU/hr`), and multi-agent cache hit rate (`95–99%`). API-only. |
| **Images / Vision, Browser Web UI, or H100 / A100 GPUs** | **`qwen4`** | **G4 / H100 / A100** | Fast single & 4–8 slot unified KV (`llama.cpp` + MTP) | **131K–524K** (`--kv-unified`, `q8_0` KV) | ~2–4 min cold (~15–25s prebuilt CUDA-12.8 binary + 23–60 GB GGUF) | Pick this when G4 is unavailable, you need multimodal vision (`mmproj` BF16), or you want a built-in Web UI. |
| **Harder frontier reasoning / 2–4 parallel agents (321B MoE)** | **`glm53`** | **G4 / H100** | **99–188 tok/s solo**; batched 2–4 agent Multi-DFlash2 `Q6_K` (`--profile agents` default, 4 slots) | **131K–262K** (64K VRAM `int8` KV + 32 RAM checkpoints + 16 `/dev/shm` slots) | ~5–8 min cold (`sc_3.10bpw` 119.2 GiB EXL3 + Maya v3 build) | Noticeably stronger reasoning than 35B models; defaults to `--variant stock` (`sc_3.10bpw`, `glm-5.3-flash-sc-3.10bpw`) with 1-click `--variant uncensored` (`3.05bpw`) + `PREFIX_CUT` / `SNAP_GEN`. |
| **Maximum intelligence on hardest tasks (748B)** | **`ds41`** | **G4** (176 GiB RAM + SSD split) | Slower than Qwen4/GLM, highest raw capability | **131K–262K** (`SLOT_KEEP=1`, `DS4_INDEX_TC=1`) | **~10–15 min cold** (114 GB RAM + 161 GB SSD parallel pull) | **Gated Hugging Face repo** — requires accepting terms and setting `HF_TOKEN` in `.env` before launch. |

### Quick Decision Guide
- **Not sure where to start?** Run `./start.sh` and press **Enter twice** → launches **`qwen4-nvfp4`** on Colab G4.
- **Colab G4 out of capacity, or need screenshot/image input?** Run `./start.sh qwen4 --gpu auto` (automatically tries `G4 → H100` with Vision + MTP + Web UI).
- **Need a 300B+ frontier brain for 2–4 parallel coding agents?** Run `./start.sh glm53` (defaults to `--variant stock` `sc_3.10bpw` + `--profile agents` with 4 slots; add `--variant uncensored` for abliterated `3.05bpw`).
- **Need maximum 748B capability and have an `HF_TOKEN`?** Put `HF_TOKEN=hf_...` in `.env` and run `./start.sh ds41`.

---

## Multi-Agent (`pi` Harness) & Client Setup

Once the launcher prints `READY (200 OK)`:

- **OpenAI Base URL:** `http://127.0.0.1:18100/v1` (recommended for `pi`, Codex, OpenCode, OpenAI SDK)
- **Anthropic Base URL:** `http://127.0.0.1:18100` (`/v1/messages`, for Claude Code)
- **Web UI (`qwen4` / `glm53` / `ds41`):** `http://127.0.0.1:18100/` *(SGLang `qwen4-nvfp4` is API-only)*
- **API Key:** `sk-local` (any non-empty string)

### Recommended `pi` Harness Setup (Ready-to-Use Templates in `extras/pi/`)

If you use [`pi`](https://github.com/badlogic/pi-mono) (standalone or inside MonoCode) with **Qwen4** or **GLM-5.3-Flash**, **do not skip [`extras/pi/`](./extras/pi/README.md)** — it includes sanitized templates and an extension that solve real multi-agent failure modes:

1. **Model-tuned sampling & prefix sharing (`extras/pi/models.example.json`):** For Qwen4, maps `max → high` and sets `temperature=1.0, top_p=0.95, top_k=20, presence_penalty=0.35` to prevent 32K thinking loops. For GLM-5.3-Flash (`glm-5.3-flash-sc-3.10bpw` and `glm-5.3-flash-uncensored-3.05bpw`), uses Z.ai's `temperature=1.0, top_p=0.95`, `clear_thinking: false`, and maps `medium`/`high`/`xhigh → high` so all 2–4 agents share token 2 (`<|system|>Reasoning Effort: High`) and hit Maya's `PREFIX_CUT` cache on every turn.
2. **Uniform thinking levels & early compaction (`extras/pi/settings.example.json`):** Defaults all four local models to `"high"` and sets `reserveTokens: 98304` (~164K compaction threshold on Qwen4's 262K window) so sessions compact cleanly before quality degrades.
3. **3–8s non-thinking compaction (`extras/pi/qwen4-fast-compaction.ts`):** Intercepts `session_before_compact` **only** for `local/qwen4*` and `local/glm-5.3*` / `local/glm53*` models and summarizes without thinking (`enable_thinking: false`, plus `reasoning_effort: "none"` for GLM-5.3-Flash, and parallel split-turn calls) — avoiding 30–70s+ reasoning compactions that trip 15s RPC timeouts.

See [`extras/pi/README.md`](./extras/pi/README.md) for copy-paste install commands.

### Other Clients

```bash
# OpenAI SDK / Codex / OpenCode
export OPENAI_BASE_URL="http://127.0.0.1:18100/v1"
export OPENAI_API_KEY="sk-local"
export OPENAI_MODEL="qwen4-35b-a3b-uncensored-nvfp4"

# Claude Code
ANTHROPIC_BASE_URL="http://127.0.0.1:18100" \
ANTHROPIC_AUTH_TOKEN="sk-local" \
ANTHROPIC_MODEL="qwen4-35b-a3b-uncensored-nvfp4" \
claude
```

---

## CLI Quick Reference

```bash
# Interactive account check + model & GPU selector
./start.sh

# 1. Qwen4-35B-A3B NVFP4 (SGLang + DFlash2 + RadixCache + Mamba L3/64, G4 Blackwell)
./start.sh qwen4-nvfp4                                     # Default speed profile (Marlin W4A16, 1-8 agents)
./start.sh qwen4-nvfp4 --profile concur --bench            # Heavy 8-32 agent swarm (flashinfer_cutlass W4A4 + burst bench)
./start.sh qwen4-nvfp4 --hicache                           # Opt-in CPU RAM L2 HiCache (auto up to 120 GiB host RAM)
./start.sh qwen4-nvfp4 --hicache-gb 96 --ctx 524288        # Custom 96 GiB host RAM L2 KV pool + 512K context
./start.sh qwen4-nvfp4 --spec nextn --kv fp8_e4m3          # Native MTP drafter + FP8 KV cache

# 2. Qwen4-35B-A3B GGUF (prebuilt llama.cpp, Vision + MTP + unified KV, G4/H100/A100)
./start.sh qwen4                                           # Q8_0, auto GPU (G4→H100), 4 unified slots, Vision + Web UI
./start.sh qwen4 --gpu h100 --parallel 4 --bench           # Force H100 80 GB (~15-25s prebuilt engine setup)
./start.sh qwen4 q4_k_m --gpu a100 --ctx 262144            # Compact 4-bit quant on A100

# 3. GLM-5.3-Flash 321B-A18B (Project Maya Maxrio9 v3 + Multi-DFlash2 Q6_K)
./start.sh glm53                                            # Default: --variant stock (sc_3.10bpw) + --profile agents (4 slots, 2-4 agents)
./start.sh glm53 --variant uncensored                       # 1-click switch to abliterated 3.05bpw (glm-5.3-flash-uncensored-3.05bpw)
./start.sh glm53 2.51 --profile single                      # Compact 2.51/2.60 bpw solo on G4 (99-188 tok/s)
./start.sh glm53 --profile concur --parallel 8 --bench      # 8 concurrent agents via batched multi-slot DFlash2

# 4. DeepSeek-V4.1-Flash Abliterated 748B (Project Maya DS4, gated repo: needs HF_TOKEN)
./start.sh ds41 --drafter xs2                              # Solo on G4 (parallel tmpfs RAM + /content SSD pull)
./start.sh ds41 --profile concur --parallel 4 --drafter xs2 # 4 concurrent slots + SLOT_KEEP=1

# Dry-run: check account balance & resolved config without starting any VM
./start.sh qwen4-nvfp4 --hicache --dry-run
```

### Web Dashboard & Live Streams Wall

Press `w` in the `./start.sh` menu (or run `./start.sh web`) to open the local browser dashboard on `http://127.0.0.1:18101` (zero npm/pip install required — served by Python 3 stdlib from the prebuilt React + Tailwind + shadcn/ui bundle).

- **Live Streams Wall & Detail Drawer:** Watch active `pi`, Claude Code, Codex, or OpenAI SDK streams in real time through the built-in zero-buffering tap proxy, or run 1–32 parallel burst streams directly from the UI — showing aggregate `tok/s` + sparkline, grid/table views, per-stream detail drawer with prefill/decode timeline, cache hit %, collapsible `Reasoning`, and 1-click Copy.
- **GPU Machine Allocator & Notifications:** Search for and reserve a Colab GPU (`G4`, `H100`, `auto`, `A100`) directly from `Machines` with live retry cycle, countdown, and status-bar progress across all views — triggering both a native macOS desktop notification and a browser Web Notification + subtle chime as soon as a machine is allocated.
- **10 Dual-Mode OKLCH Themes:** Switch between `System`, `Dark`, and `Light` modes, 10 high-contrast dual-mode palettes (`Obsidian`, `Graphite`, `Midnight`, `Tokyo Night`, `Catppuccin`, `Rosé Pine`, `Nord`, `Emerald`, `Gruvbox`, `Caffeine`), accent swatches, corner radius, and `Comfortable` / `Compact` density via the header quick switcher or `Settings → Appearance` (synced to `~/.config/colab-serve/settings.json`).
- **Overview, Models & Quick Presets, Command Palette & Console:** Monitor pipeline health and Colab Compute Units, apply 1-click per-model quick presets or fine-tune flags with live CLI preview, press `⌘K` to search/run commands, toggle the bottom live console (`⌃\``), and edit `~/.config/colab-serve/settings.json` visually (synced 1:1 with `./start.sh settings`).

```bash
./start.sh web                               # Launch Web Dashboard on http://127.0.0.1:18101
./start.sh web --web-port 19101 --no-open    # Custom dashboard port without auto-opening browser

# Frontend development mode (hot reload):
cd web && bun install && bun run dev
```

### Settings & Per-Model Presets

Press `s` in the `./start.sh` menu (or run `./start.sh settings`) to save your preferred global defaults (default model, port, session, tunnel mode, notifications, auto-retry, benchmark, GPU order) and individual presets for each model (`qwen4-nvfp4`, `qwen4`, `glm53`, `ds41`).

- **Storage:** `~/.config/colab-serve/settings.json` (override with `COLAB_SERVE_CONFIG`). Survives `git pull` / re-clones and is shared with standalone `./tunnel.sh` and `./stop.sh`.
- **Save on customize:** Answering `n` to `Use recommended defaults?` walks through the model's prompts and offers `Save these choices as your default preset? [y/N]`.
- **Precedence:** Explicit CLI flags > per-invocation env vars (`COLAB_NOTIFY`, `COLAB_GPU_ORDER`) > saved per-model preset > saved global defaults > built-in defaults.

```bash
./start.sh settings                          # Open interactive Settings & Model Presets menu
./start.sh settings show                     # Print current ~/.config/colab-serve/settings.json
./start.sh settings reset qwen4-nvfp4        # Reset one model preset (or: global, qwen4, glm53, ds41, all)
./start.sh qwen4-nvfp4 --no-preset --dry-run # Ignore saved presets for a single run
```

### Direct VM Management (While a VM Is Running)

When a tunnel is active, `./start.sh ssh` automatically multiplexes over the live tunnel's SSH `ControlMaster` socket — avoiding Colab's `HTTP 429` proxy rate limit and keeping all running agents connected.

```bash
./start.sh ssh       # Open an interactive shell in /content on your active VM (--force clears stale sshd)
./start.sh tunnel    # Reconnect local API tunnel (:8090 → 127.0.0.1:18100; supports --bg, --bench)
./start.sh stop      # Close local tunnel AND stop Colab billing
```

You can also invoke `./tunnel.sh [SESSION] [PORT] [--bg] [--bench]` and `./stop.sh [SESSION] [PORT]` directly.

### Universal Flags & Environment Variables

- `--profile <name>`:
  - `qwen4-nvfp4`: `speed` *(default — Marlin W4A16, lowest latency for 1–8 agents)* | `concur` (`flashinfer_cutlass` W4A4, peak 8–32 agent throughput)
  - `qwen4`: `speed` *(default — `--parallel 4`)* | `concur` (`--parallel 8`, `--kv-unified`)
  - `glm53`: `agents` *(default — 4 parallel slots for 2–4 agents, full Maxrio9 v3 multi-row batching, DFlash2 `Q6_K`, 64K VRAM `int8` KV, 32 RAM checkpoints, `/dev/shm` slots, `PREFIX_CUT` + `SNAP_GEN`)* | `single` | `concur` (`--parallel 8`) | `prefill-fast` (TF32/BF16-TC prefill, `--engine v3` only)
  - `ds41`: `single` *(default)* | `concur` (`--parallel 4`)
- `--variant stock|uncensored` *(`glm53`)*: `stock` *(default — `turboderp/GLM-5.3-Flash-exl3` self-calibrated `sc_3.10bpw`, model ID `glm-5.3-flash-sc-3.10bpw`; also `sc_2.60bpw`, `sc_4.10bpw`)* | `uncensored` (`MikeRoz/GLM-5.3-Flash-Uncensored-3.05bpw-h6-exl3`, model ID `glm-5.3-flash-uncensored-3.05bpw`; also `2.51bpw`, `4.05bpw`).
- `--gpu auto|g4|h100|a100`: Select accelerator (`auto` rotates `G4 → H100`, customizable via `COLAB_GPU_ORDER="G4 H100 A100"`). `qwen4-nvfp4` strictly requires Blackwell (`G4`) and rejects incompatible GPUs locally before allocating any VM.
- `--hicache` / `--hicache-gb <N>` / `--no-hicache` *(`qwen4-nvfp4`)*: Opt-in SGLang CPU RAM L2 hierarchical KV cache (`--hicache` auto-sizes up to `120 GiB` of Colab G4's 176 GiB RAM for multi-session prefix retention). Off by default so the default boot stays 100% live-verified.
- `--bench` / `--no-bench` / `--bench-concur <1..32>`: Runs (or suppresses) a live streaming TTFT + tok/s smoke test right after the tunnel reports `200 OK`.
- `--bg` / `--fg`: Run the local tunnel in background (logs in `/tmp/colab-tunnel-*.log`) or foreground.
- `--port <N>` / `--session <name>`: Customize local port (default `18100`) and Colab session name (default `colab-g4`).
- `--wait` / `--no-wait`: Enable or disable automatic GPU allocation retries when Colab GPUs are busy.
- `--notify` / `--no-notify` (or `COLAB_NOTIFY=0`): Enable or disable macOS desktop notifications (ignored on Linux).
- `--no-preset` (alias `--defaults`): Ignore saved `~/.config/colab-serve/settings.json` for this run and use built-in defaults.
- `--dry-run`: Print account balance and resolved plan without allocating a VM.
- **Env overrides:** `COLAB_SERVE_CONFIG`, `HF_TOKEN` (or place `HF_TOKEN=hf_...` in `.env` for gated repos like `ds41`), `COLAB_RETRY_BASE`, `COLAB_WAIT_CAP`, `COLAB_CLI_REQUEST_TIMEOUT`, `COLAB_GPU_ORDER`, `SGLANG_GIT_REPO`, `SGLANG_GIT_REF`, `SGLANG_WHL_INDEX`, `SGLANG_PIP_SPEC`, `MAYA_REPO`, `MAYA_REF`, `LLAMA_CPP_TAG`, `LLAMA_CPP_PREBUILT=0`.

---

## Model & Engine Deep Dive

### 1. `qwen4-nvfp4` — SGLang `qwen4` Day-0 + DFlash2 + Lossless Cache-Hit Tuning
Serves [`dealignai/Qwen4-35B-A3B-UNCENSORED-NVFP4`](https://huggingface.co/dealignai/Qwen4-35B-A3B-UNCENSORED-NVFP4) (46.9 GB ModelOpt-NVFP4) + bundled RadixArk DFlash2 block-8 drafter inside an isolated Python 3.12 venv (`/content/sglang-venv`).

**Lossless multi-agent optimizations enabled by default (all probed against `sglang.launch_server --help` for build portability):**
- **RadixAttention + LPM scheduling** (`--schedule-policy lpm`, `--chunked-prefill-size 8192`) with `--enable-mixed-chunk` intentionally omitted (prevents Qwen4 QSA's `_qsa_build_write_plan` `prefix_lens % 4 == 0` CUDA crash during concurrent decode + prefill and preserves full DFlash2 decode graphs).
- **Prefill CUDA graphs disabled, decode graphs kept ON** (`--cuda-graph-backend-prefill disabled`, `--cuda-graph-max-bs-decode 32`): saves ~3.5 GiB VRAM and ~33s warm-boot capture while keeping all 1–32 agent DFlash2 decode steps CUDA-graphed.
- **Larger lossless BF16 KV pool** (`--mem-fraction-static 0.89` when prefill CGs are disabled; ~1.05M–1.1M token GPU KV pool with ~5.5 GiB VRAM headroom).
- **Fine-grained Mamba/GDN prefix checkpoints** (`--hybrid-cache-checkpoints-level 3 --mamba-track-interval 64`): uses Qwen4's idle Mamba state pool to checkpoint recurrent states at `page_size=64` granularity, preventing 50K+ cascade prefix misses across agent turns.
- **Accurate client cache telemetry** (`--enable-cache-report`): populates `usage.prompt_tokens_details.cached_tokens` in OpenAI responses so agent UIs show real `95–99%` cache hit ratios instead of `0%`.
- **Optional CPU RAM L2 KV cache** (`--hicache` / `--hicache-gb <N>`): offloads evicted KV pages to Colab G4's 176 GiB host RAM (`write_back`, `page_first`).

### 2. `qwen4` — Prebuilt `llama.cpp` GGUF + Vision + MTP
Serves [`AtomicChat/Qwen4-35B-A3B-Uncensored-GGUF`](https://huggingface.co/AtomicChat/Qwen4-35B-A3B-Uncensored-GGUF) with official prebuilt CUDA-12.8 binaries (~15–25s setup, automatic source fallback), `--kv-unified`, `--cont-batching`, `--ctx-checkpoints 32`, `--spec-type draft-mtp`, and `mmproj-Qwen4-35B-A3B-BF16.gguf` (+0.90 GB) for image input.

| CLI Arg | Quant | Size | Top-1 Agreement | Best For |
|---|---|---:|---:|---|
| `q8_0` *(default)* | `Q8_0` (2 parts) | 60.0 GB | 91.60% | Highest fidelity on G4 96 GB & H100 80 GB |
| `q6_k` | `AD-Q6_K` (2 parts) | 54.1 GB | 91.54% | Near-lossless with extra KV headroom |
| `q5_k_m` | `AD-Q5_K_M` | 43.7 GB | 91.26% | Single-file balanced quality |
| `q4_k_m` | `AD-Q4_K_M` | 38.6 GB | 90.52% | Fast download / A100 40–80 GB |
| `iq4_xs` | `AD-IQ4_XS` | 35.4 GB | 89.97% | Compact 4-bit |
| `iq3_s` | `AD-IQ3_S` | 31.1 GB | 88.00% | Compact 3-bit |
| `iq2_xs` / `iq2_xxs` | `AD-IQ2_XS` / `XXS` | 23–24 GB | 76.8–79.6% | Ultra-compact / lowest refusals |

### 3. `glm53` & `ds41` — Project Maya Frontier MoEs
- **`glm53`**: Defaults to `--variant stock` ([`turboderp/GLM-5.3-Flash-exl3`](https://huggingface.co/turboderp/GLM-5.3-Flash-exl3) self-calibrated `sc_3.10bpw`, 119.2 GiB, model ID `glm-5.3-flash-sc-3.10bpw`; also `sc_2.60bpw` / `sc_4.10bpw`) with a 1-click switch to `--variant uncensored` (`MikeRoz/GLM-5.3-Flash-Uncensored-3.05bpw-h6-exl3`, model ID `glm-5.3-flash-uncensored-3.05bpw`; also `2.51bpw` / `4.05bpw`). Runs **Maxrio9 v3** (`glm53-dflash-opt-v3`, `--engine stock` falls back to `mw00/project-maya`) with `--profile agents` (4 parallel slots for 2–4 agents) by default:
  - **Speculative decoding & batching:** DFlash2 `Q6_K` (`MULTI_DFLASH_MAX=4 / CAP=32`), full multi-row GPU batching (`GROUP_EXPERTS`, `ROWS_BATCH`, `ROWS_ATTN`, `ROWS_SMALL`, `SKIP_EMPTY`, `WIN_EARLY_ROUTE`, `WIN_ROUTE_GLOBAL`, `WIN_ROUTE_PARW/PARX`, `WIN_SCRATCH_16`), balanced PCIe+CPU (`WIN_ALLCPU_MAX_T=8`, `PROMOTE_MIN=4`), and Tensor-Core prefill (`PRESTAGE_PROP`, `PREFILL_W16_CACHE`, `PREFILL_BF16_TC`, `SGEMM_TF32`, `mma64`, `KDA_CHUNK=2`).
  - **KV cache, slots & prefix sharing:** 64K VRAM-resident `int8` KV, 32 RAM checkpoints (`MULTI_CKPTS=1, CKPTS=8`), 16 conversation slots (`SLOT_DIR=/dev/shm/maya-slots` when RAM headroom allows, `SLOT_MIN=512`, `SLOT_KEEP=1`), `PREFIX_CUT=1`, `SNAP_GEN=1`, and server default `"reasoning_effort": "high"`. Also supports `--profile single`, `--profile concur`, and `--profile prefill-fast`.
- **`ds41`** (`orcarouter/DeepSeek-V4.1-Flash-1017-abliterated-GGUF`): Splits the 748B Mix-128G backbone into `tmpfs` RAM (114 GB) and Q6_K Engram onto `/content` SSD (161 GB) in parallel with compiling `maya-ds4`, with `DS4_INDEX_TC=1` and `MAYA_DS4_SLOT_KEEP=1`. Requires accepting terms on Hugging Face and saving `HF_TOKEN=hf_...` in `.env`.

---

## Repository Layout

```text
colab-serve/
├── start.sh                 # Unified interactive & CLI Colab GPU launcher + SSH/tunnel/stop shortcuts
├── tunnel.sh                # Resilient ControlMaster SSH tunnel + live --bench smoke benchmark
├── stop.sh                  # Stops local tunnel & ends billable Colab VM session
├── dashboard/
│   └── server.py            # Stdlib Python 3 dashboard server, SSE tap proxy & GPU machine allocator
├── web/                     # React + Tailwind v4 + shadcn/ui dashboard source & prebuilt dist/
├── extras/
│   └── pi/                  # Ready-to-use pi harness configs & Qwen4/GLM-5.3 fast-compaction extension
│       ├── README.md
│       ├── models.example.json
│       ├── settings.example.json
│       └── qwen4-fast-compaction.ts
├── configs/                 # Legacy reference JSON snapshots (not loaded by start.sh)
├── LICENSE                  # MIT License
└── README.md
```

---

## Troubleshooting & Known Quirks

- **`colab: command not found`:** Install `google-colab-cli` (`uv tool install google-colab-cli`), ensure `~/.local/bin` is on your `PATH`, and run `colab login`.
- **`qwen4-nvfp4` rejected on H100/A100:** NVFP4 kernels require NVIDIA Blackwell (`sm_100`/`sm_120`, Colab G4). Use `./start.sh qwen4 --gpu h100` for Hopper/Ampere.
- **Sending screenshots/images to `qwen4-nvfp4`:** `dealignai/Qwen4-35B-A3B-UNCENSORED-NVFP4` includes the vision encoder weights, but current SGLang builds may lack `Qwen4VLProcessor` for multimodal image inputs. For reliable image/screenshot tasks, use `./start.sh qwen4` (GGUF + BF16 `mmproj`).
- **Colab SSH `HTTP 429` when opening a second shell:** Always use `./start.sh ssh` (or press `c` in `./start.sh`) instead of raw `colab ssh` while a tunnel is active — `start.sh` reuses the existing SSH `ControlMaster` socket without hitting Colab's proxy API again.
- **`ds41` fails before starting VM:** `orcarouter/DeepSeek-V4.1-Flash-1017-abliterated-GGUF` is a gated Hugging Face repository. Accept the license on Hugging Face, create `.env` (git-ignored) with `HF_TOKEN=hf_...`, and re-run `./start.sh ds41`.
- **Switch Google accounts:** Press `a` in the `./start.sh` interactive menu.

---

## License

[MIT](./LICENSE)
