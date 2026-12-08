# `pi` Coding Agent Setup for `colab-serve`

Battle-tested configuration templates and extension for running [`pi`](https://github.com/badlogic/pi-mono) (or MonoCode's `pi` harness) against local **Qwen4** and **GLM-5.3-Flash** (2–4 agent Maya v3) models served over `http://127.0.0.1:18100/v1`.

## Files Included

| File | Install Location | Purpose |
|---|---|---|
| [`models.example.json`](./models.example.json) | Merge into `~/.pi/agent/models.json` | Registers `local/qwen4-35b-a3b-uncensored-nvfp4` (SGLang G4), `local/qwen4-35b-a3b-uncensored-q8_0` (llama.cpp G4/H100), `local/glm-5.3-flash-sc-3.10bpw` (default self-calibrated Maya v3), and `local/glm-5.3-flash-uncensored-3.05bpw` (abliterated Maya v3) with model-specific sampling and prefix-cache-friendly chat-template kwargs. |
| [`settings.example.json`](./settings.example.json) | Merge into `~/.pi/agent/settings.json` | Sets default thinking level to `"high"` across all four local models (keeping GLM-5.3-Flash agents aligned on a single prefix) and triggers Qwen4 compaction earlier (`reserveTokens: 98304`, ~164K threshold on a 262K window). |
| [`qwen4-fast-compaction.ts`](./qwen4-fast-compaction.ts) | Copy to `~/.pi/agent/extensions/` | Intercepts `session_before_compact` **only** for `local/qwen4*` and `local/glm-5.3*` / `local/glm53*` models and runs non-thinking summarization (parallel split-turn, no tool schemas) in **~3–8 seconds** instead of 30–70s+. |

## Why These Tuning Settings Matter

### Qwen4 (NVFP4 / Q8_0)

Out of the box, two Qwen4-specific quirks break long multi-agent coding sessions if left unconfigured:

1. **Unbounded `xhigh` thinking loops:** Sending `reasoning_effort: "xhigh"` with `presence_penalty: 0` lets Qwen4 loop inside `<think>...</think>` until it hits `maxTokens` (32K) and returns an empty visible response. Mapping `max → high` and setting `presence_penalty: 0.35` preserves strong reasoning while eliminating runaway loops.
2. **Compaction RPC timeouts:** By default, `pi` runs context compaction using the session's active thinking level (`high`/`max`). On a 150K–220K transcript, Qwen4 burns 10K–25K reasoning tokens before writing the summary (30–70 seconds), tripping 15s RPC timeouts in host UIs. `qwen4-fast-compaction.ts` disables thinking only during compaction (`enable_thinking: false`, `presence_penalty: 1.5`), strips tool schemas, and executes split-turn summaries in parallel so compaction reliably finishes in ~3–8s.

### GLM-5.3-Flash (2–4 Agents on Maya v3)

Running 2–4 concurrent agents against `./start.sh glm53` (`glm-5.3-flash-sc-3.10bpw` default, or `glm-5.3-flash-uncensored-3.05bpw` with `--variant uncensored`) relies on two critical harness settings:

1. **High KV prefix cache hit rate (`clear_thinking: false` + uniform `high` effort):** Maya's `PREFIX_CUT` slot-sharing caches the common prompt prefix across all 2–4 agents. In GLM-5.3-Flash's chat template, token 2 encodes the reasoning effort (`<|system|>Reasoning Effort: High`). Mapping `medium`/`high`/`xhigh` all to `"high"`, defaulting every agent to `"high"` in `settings.example.json`, and setting `clear_thinking: false` keeps token 2, the system prompt, shared tool schemas, and prior thinking blocks byte-identical across turns and agents — hitting Maya's `PREFIX_CUT` slot on every turn instead of re-prefilling from token 2. Sampling uses Z.ai's official GLM-5.3-Flash parameters (`temperature: 1.0, top_p: 0.95` when thinking; `temperature: 0.7, top_p: 0.9` when `off`) without Qwen4's `top_k: 20` or `presence_penalty`.
2. **Avoiding 15s Pi RPC compaction timeouts:** Without `qwen4-fast-compaction.ts`, `pi` compacts GLM-5.3-Flash at `"high"` reasoning effort, which can spend 32K thinking tokens and trip MonoCode's 15s Pi RPC timeout. For `local/glm-5.3*` / `local/glm53*`, the extension sends both `reasoning_effort: "none"` and `chat_template_kwargs: { enable_thinking: false }` with `temperature: 0.7, top_p: 0.9` (cleanly disabling `<think>` mode in Maya) so compaction completes in seconds.

## Quick Install

```bash
mkdir -p ~/.pi/agent/extensions

# 1. Install the fast compaction extension (affects local/qwen4* and local/glm-5.3* / local/glm53* models)
cp extras/pi/qwen4-fast-compaction.ts ~/.pi/agent/extensions/

# 2. If you do not already have ~/.pi/agent/models.json or settings.json, copy them directly.
#    Otherwise, merge the `providers.local`, `modelThinkingLevels`, and `compaction` blocks manually.
cp -n extras/pi/models.example.json ~/.pi/agent/models.json
cp -n extras/pi/settings.example.json ~/.pi/agent/settings.json
```

> **Note:** If you start the Colab tunnel on a custom port (`./start.sh qwen4-nvfp4 --port 19100` or `./start.sh glm53 --port 19100`), update `providers.local.baseUrl` in `~/.pi/agent/models.json` accordingly.
