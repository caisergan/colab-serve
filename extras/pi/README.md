# `pi` Coding Agent Setup for `colab-serve`

Battle-tested configuration templates and extension for running [`pi`](https://github.com/badlogic/pi-mono) (or MonoCode's `pi` harness) against local Qwen4 models served over `http://127.0.0.1:18100/v1`.

## Files Included

| File | Install Location | Purpose |
|---|---|---|
| [`models.example.json`](./models.example.json) | Merge into `~/.pi/agent/models.json` | Registers `local/qwen4-35b-a3b-uncensored-nvfp4` (SGLang G4) and `local/qwen4-35b-a3b-uncensored-q8_0` (llama.cpp G4/H100) with tuned anti-loop sampling (`presence_penalty: 0.35`, `max → high`). |
| [`settings.example.json`](./settings.example.json) | Merge into `~/.pi/agent/settings.json` | Sets default thinking level to `"high"` and triggers compaction earlier (`reserveTokens: 98304`, ~164K threshold on a 262K window) before the model gets degraded or hits context pressure. |
| [`qwen4-fast-compaction.ts`](./qwen4-fast-compaction.ts) | Copy to `~/.pi/agent/extensions/` | Intercepts `session_before_compact` **only** for `local/qwen4*` models and runs non-thinking summarization (`enable_thinking: false`, `presence_penalty: 1.5`, parallel split-turn) in **~3–8 seconds** instead of 30–70s. |

## Why These Tuning Settings Matter

Out of the box, two Qwen4-specific quirks break long multi-agent coding sessions if left unconfigured:

1. **Unbounded `xhigh` thinking loops:** Sending `reasoning_effort: "xhigh"` with `presence_penalty: 0` lets Qwen4 loop inside `<think>...</think>` until it hits `maxTokens` (32K) and returns an empty visible response. Mapping `max → high` and setting `presence_penalty: 0.35` preserves strong reasoning while eliminating runaway loops.
2. **Compaction RPC timeouts:** By default, `pi` runs context compaction using the session's active thinking level (`high`/`max`). On a 150K–220K transcript, Qwen4 burns 10K–25K reasoning tokens before writing the summary (30–70 seconds), tripping 15s RPC timeouts in host UIs. `qwen4-fast-compaction.ts` disables thinking only during compaction, strips tool schemas, and executes split-turn summaries in parallel so compaction reliably finishes in ~3–8s.

## Quick Install

```bash
mkdir -p ~/.pi/agent/extensions

# 1. Install the fast compaction extension (only affects local/qwen4* models)
cp extras/pi/qwen4-fast-compaction.ts ~/.pi/agent/extensions/

# 2. If you do not already have ~/.pi/agent/models.json or settings.json, copy them directly.
#    Otherwise, merge the `providers.local`, `modelThinkingLevels`, and `compaction` blocks manually.
cp -n extras/pi/models.example.json ~/.pi/agent/models.json
cp -n extras/pi/settings.example.json ~/.pi/agent/settings.json
```

> **Note:** If you start the Colab tunnel on a custom port (`./start.sh qwen4-nvfp4 --port 19100`), update `providers.local.baseUrl` in `~/.pi/agent/models.json` accordingly.
