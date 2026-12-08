import type {
  AllocatorState,
  LogEntry,
  ModelCatalogItem,
  ModelUsageStats,
  OverviewResponse,
  SettingsDocument,
  StreamItem,
  UsageBucket,
} from "@/types";

/**
 * In-browser mock backend for design review & offline development.
 * Enable with `?mock` (live model), `?mock=offline` or `?mock=search`.
 * Never loaded unless the query flag is present (dynamic import).
 */

type Handler = (data: unknown) => void;
type Handlers = Record<string, Handler | undefined> & { open?: () => void; error?: () => void };

const CATALOG: ModelCatalogItem[] = [
  {
    id: "qwen4-nvfp4",
    title: "Qwen4-35B-A3B Uncensored NVFP4",
    shortTitle: "Qwen4 NVFP4",
    badge: "Recommended",
    gpuRequirement: "G4 only (Blackwell 96 GB)",
    gpus: ["G4"],
    engine: "SGLang qwen4 + DFlash2 + RadixCache",
    repo: "dealignai/Qwen4-35B-A3B-UNCENSORED-NVFP4",
    speed: "130-200 tok/s solo · 450-775 tok/s agg",
    context: "262K (up to 1M) · ~1.05M BF16 KV",
    setup: "~4-6m cold · ~45s warm",
    whenToPick: "Best overall for daily coding and 1-32 parallel agents (pi, Codex, Claude Code). API-only.",
    requiresHfToken: false,
    defaults: { profile: "speed", spec: "dflash", ctx: 262144, kv: "bf16", moe_backend: "auto", hicache_gb: 0 },
  },
  {
    id: "qwen4",
    title: "Qwen4-35B-A3B Uncensored GGUF",
    shortTitle: "Qwen4 GGUF",
    badge: "Vision + Web UI",
    gpuRequirement: "G4 / H100 / A100",
    gpus: ["auto", "G4", "H100", "A100"],
    engine: "Prebuilt llama.cpp CUDA-12.8 + MTP",
    repo: "AtomicChat/Qwen4-35B-A3B-Uncensored-GGUF",
    speed: "Fast 4-8 unified KV slots",
    context: "131K-524K · unified KV pool",
    setup: "~2-4m cold (~20s prebuilt binary)",
    whenToPick: "Pick for image/screenshot vision input, browser Web UI, or H100/A100 fallback when G4 is busy.",
    requiresHfToken: false,
    defaults: { quant: "q8_0", ctx: 131072, reasoning: "auto", vision: true, mtp: true, profile: "speed", engine: "prebuilt", kv: "q8_0", gpu: "auto" },
  },
  {
    id: "glm53",
    title: "GLM-5.3-Flash 321B",
    shortTitle: "GLM-5.3 321B",
    badge: "321B MoE · 2–4 agents",
    gpuRequirement: "G4 / H100",
    gpus: ["G4", "H100", "auto"],
    engine: "Maya Maxrio9 v3 · Multi-DFlash2 Q6_K · Batched MoE",
    repo: "turboderp/GLM-5.3-Flash-exl3 (sc_*) · MikeRoz Uncensored",
    speed: "2–4 agents batched · 99–188 tok/s solo",
    context: "131K–262K · 64K VRAM KV · 32 RAM ckpts",
    setup: "~5–8m cold (101–156 GiB EXL3)",
    whenToPick: "Frontier 321B MoE tuned for 2–4 high-reasoning coding agents (sc_3.10bpw default, 1-click switch to MikeRoz uncensored).",
    requiresHfToken: false,
    defaults: { variant: "stock", tier: "3.05", ctx: 131072, profile: "agents", engine: "v3", kv: "auto", gpu: "G4" },
  },
  {
    id: "ds41",
    title: "DeepSeek-V4.1-Flash Abliterated",
    shortTitle: "DeepSeek-V4.1 748B",
    badge: "748B · HF_TOKEN",
    gpuRequirement: "G4 (176 GiB RAM + SSD)",
    gpus: ["G4", "H100", "auto"],
    engine: "Project Maya DS4 + SLOT_KEEP + INDEX_TC",
    repo: "orcarouter/DeepSeek-V4.1-Flash-1017-abliterated-GGUF",
    speed: "Highest raw intelligence",
    context: "131K-262K · parallel RAM+SSD split",
    setup: "~10-15m cold (275 GB gated repo)",
    whenToPick: "Hardest reasoning tasks where maximum 748B capability outweighs setup time. Requires HF_TOKEN.",
    requiresHfToken: true,
    defaults: { drafter: "xs2", ctx: 131072, profile: "single", gpu: "G4" },
  },
];

const GLOBAL_DEFAULTS = {
  default_model: "qwen4-nvfp4" as const,
  port: 18100,
  session: "colab-g4",
  tunnel_mode: "fg" as const,
  notify: true,
  wait_for_gpu: true,
  bench: false,
  bench_concur: 0,
  gpu_order: "G4 H100",
};

const TITLES = [
  "pi · refactor auth middleware",
  "claude-code · fix flaky e2e test",
  "codex · write migration 0042",
  "pi · summarize PR #318 review",
  "opencode · add rate limiter",
  "pi · explain tunnel.sh retry loop",
  "claude-code · bump vite to v6",
  "codex · generate OpenAPI types",
];

const OUTPUTS = [
  "I'll split the middleware into two layers: token verification and session hydration.\n\n```ts\nexport async function verifyToken(req: Request) {\n  const header = req.headers.get(\"authorization\");\n  if (!header?.startsWith(\"Bearer \")) throw new AuthError(401);\n  return jwt.verify(header.slice(7), PUBLIC_KEY);\n}\n```\n\nNext, the session layer reads the verified claims and attaches the user record. This keeps the hot path free of DB calls when the token is invalid.",
  "The test is flaky because `waitForSelector` races the route transition. Replace it with an assertion on the URL first, then on the element:\n\n```ts\nawait expect(page).toHaveURL(/\\/dashboard/);\nawait expect(page.getByRole(\"heading\", { name: \"Overview\" })).toBeVisible();\n```\n\nThis removed 14/14 failures across 50 local runs.",
  "Migration plan:\n1. Add nullable `tenant_id` column\n2. Backfill in batches of 10k rows\n3. Add NOT NULL + index concurrently\n\n```sql\nALTER TABLE events ADD COLUMN tenant_id uuid;\nCREATE INDEX CONCURRENTLY idx_events_tenant ON events (tenant_id);\n```",
  "PR #318 introduces per-model presets persisted to settings.json. Reviewers flagged two issues: atomic writes on macOS and validation of `gpu_order`. Both are addressed in the follow-up commit; remaining nit is naming of `bench_concur`.",
  "Token bucket per API key, refilled every 250ms. Using a sliding window would be more accurate but costs an extra sorted-set op per request.\n\n```go\ntype Bucket struct {\n  tokens   float64\n  last     time.Time\n  rate     float64\n}\n```",
  "tunnel.sh wraps ssh in a loop with exponential backoff capped at 30s. It also sets ServerAliveInterval=15 so dead connections are detected within ~45s, then re-execs with the same port forwarding.",
];

const REASONING =
  "The user wants a minimal diff. Let me check where the current middleware is mounted and whether other routes depend on req.user being set early. If so, splitting needs a compatibility shim...";

function now() {
  return Date.now() / 1000;
}

let logId = 1;
function mkLog(level: LogEntry["level"], source: string, message: string, ts = now()): LogEntry {
  return { id: logId++, ts, level, source, message };
}

function mkUsageBucket(models: Array<{ model: string; requests: number; input: number; cached: number; output: number; last: number }>, started: number): UsageBucket {
  const rows: ModelUsageStats[] = models
    .map((m) => {
      const prompt = m.input + m.cached;
      return {
        model: m.model,
        requests: m.requests,
        input_tokens: m.input,
        cached_tokens: m.cached,
        output_tokens: m.output,
        total_tokens: m.input + m.cached + m.output,
        cache_hit_pct: prompt > 0 ? Math.round((m.cached / prompt) * 1000) / 10 : null,
        last_used_at: m.last,
      };
    })
    .sort((a, b) => b.total_tokens - a.total_tokens);
  const input_tokens = rows.reduce((s, r) => s + r.input_tokens, 0);
  const cached_tokens = rows.reduce((s, r) => s + r.cached_tokens, 0);
  const output_tokens = rows.reduce((s, r) => s + r.output_tokens, 0);
  const requests = rows.reduce((s, r) => s + r.requests, 0);
  const prompt = input_tokens + cached_tokens;
  return {
    started_at: started,
    updated_at: rows.length ? Math.max(...rows.map((r) => r.last_used_at ?? started)) : null,
    requests,
    input_tokens,
    cached_tokens,
    output_tokens,
    total_tokens: input_tokens + cached_tokens + output_tokens,
    cache_hit_pct: prompt > 0 ? Math.round((cached_tokens / prompt) * 1000) / 10 : null,
    models: rows,
  };
}

function addMockUsage(bucket: UsageBucket, model: string, dReq: number, dIn: number, dCached: number, dOut: number, ts: number) {
  bucket.requests += dReq;
  bucket.input_tokens += dIn;
  bucket.cached_tokens += dCached;
  bucket.output_tokens += dOut;
  bucket.total_tokens = bucket.input_tokens + bucket.cached_tokens + bucket.output_tokens;
  const prompt = bucket.input_tokens + bucket.cached_tokens;
  bucket.cache_hit_pct = prompt > 0 ? Math.round((bucket.cached_tokens / prompt) * 1000) / 10 : null;
  bucket.updated_at = ts;
  let row = bucket.models.find((m) => m.model === model);
  if (!row) {
    row = { model, requests: 0, input_tokens: 0, cached_tokens: 0, output_tokens: 0, total_tokens: 0, cache_hit_pct: null, last_used_at: ts };
    bucket.models.push(row);
  }
  row.requests += dReq;
  row.input_tokens += dIn;
  row.cached_tokens += dCached;
  row.output_tokens += dOut;
  row.total_tokens = row.input_tokens + row.cached_tokens + row.output_tokens;
  const mPrompt = row.input_tokens + row.cached_tokens;
  row.cache_hit_pct = mPrompt > 0 ? Math.round((row.cached_tokens / mPrompt) * 1000) / 10 : null;
  row.last_used_at = ts;
  bucket.models.sort((a, b) => b.total_tokens - a.total_tokens);
}

type Scenario = "live" | "offline" | "search";

class MockBackend {
  scenario: Scenario;
  overview: OverviewResponse;
  logs: LogEntry[] = [];
  settings: SettingsDocument;
  subs = new Set<Handlers>();
  streamTargets = new Map<string, { text: string; target: number; reasoning: number }>();
  tick = 0;
  burstSeq = 0;

  constructor(scenario: Scenario) {
    this.scenario = scenario;
    const online = scenario === "live";
    this.settings = {
      version: 1,
      global: { session: "colab-g4", notify: true },
      models: { "qwen4-nvfp4": { profile: "concur", spec: "dflash", ctx: 262144, kv: "bf16", moe_backend: "auto", hicache_gb: "auto" } },
      ui: {},
    };
    const t = now();
    const allocator: AllocatorState = {
      status: scenario === "search" ? "searching" : "idle",
      session: "colab-g4",
      gpu_pref: "auto",
      candidates: ["G4", "H100"],
      current_gpu: "G4",
      allocated_gpu: null,
      cycle: scenario === "search" ? 7 : 0,
      retry_in_s: scenario === "search" ? 18 : null,
      message: scenario === "search" ? "G4 capacity busy in us-central1 — backing off" : "",
      started_at: scenario === "search" ? t - 214 : null,
      finished_at: null,
      elapsed_s: scenario === "search" ? 214 : 0,
      error: null,
    };
    this.overview = {
      colab: {
        cli_available: true,
        email: "ege@caisergan.dev",
        balance_cu: 142.38,
        g4_hours: 11.5,
        h100_hours: 7.9,
        usage_rate: online ? "12.35/hr" : "0/hr",
        active_assignments: online ? 1 : 0,
        sessions: online ? [{ name: "colab-g4", gpu: "G4", raw: "colab-g4  G4  RUNNING  us-central1-b  2h14m" }] : [],
        updated_at: t - 12,
        error: null,
      },
      server: {
        online,
        port: 18100,
        model_id: online ? "qwen4-35b-a3b-uncensored-nvfp4" : null,
        max_model_len: online ? 262144 : null,
        engine: online ? "SGLang" : null,
        cache_hit_rate_pct: online ? 96.4 : null,
        kv_usage_pct: online ? 38 : null,
        server_gen_tok_s: online ? 612 : null,
        running_reqs: online ? 5 : null,
        queued_reqs: online ? 0 : null,
        spec_algo: online ? "DFLASH2" : null,
        kv_dtype: online ? "bf16" : null,
        hicache: online ? true : null,
      },
      proxy: { mode: "primary", tap_port: 18100, upstream_port: 18102, client_port: 18100 },
      job: null,
      allocator,
      burst_running: false,
      last_burst: online
        ? {
            ok_count: 8,
            total_count: 8,
            aggregate_tok_s: 684,
            avg_stream_tok_s: 85.5,
            total_tokens: 4096,
            median_ttft_ms: 212,
            p95_ttft_ms: 388,
            cache_hit_pct: 97.2,
            wall_s: 6.1,
            model_id: "qwen4-35b-a3b-uncensored-nvfp4",
            finished_at: t - 420,
          }
        : null,
      settings_path: "~/.config/colab-serve/settings.json",
      settings_error: null,
      effective_global: { ...GLOBAL_DEFAULTS, session: "colab-g4" },
      ui: {},
      saved_models: ["qwen4-nvfp4"],
      catalog: CATALOG,
      streams: {
        aggregate_tok_s: 0,
        aggregate_peak_tok_s: online ? 742 : 0,
        total_tokens: online ? 1_284_550 : 0,
        session_tokens: online ? 38_912 : 0,
        active_streams: 0,
        total_streams: 0,
        avg_cache_hit_pct: online ? 96.8 : null,
        sparkline: online
          ? Array.from({ length: 60 }, (_, i) => 420 + Math.sin(i / 5) * 140 + Math.cos(i / 2.3) * 60 + (i % 7) * 9)
          : Array(60).fill(0),
        streams: [],
      },
      usage: {
        all_time: mkUsageBucket(
          [
            { model: "qwen4-35b-a3b-uncensored-nvfp4", requests: 214, input: 412_800, cached: 5_840_200, output: 196_400, last: t - 4 },
            { model: "glm-5.3-flash-uncensored", requests: 48, input: 168_400, cached: 1_420_600, output: 74_200, last: t - 1800 },
            { model: "qwen4-35b-a3b-uncensored-gguf", requests: 29, input: 94_100, cached: 612_000, output: 38_900, last: t - 5400 },
            { model: "deepseek-v4.1-flash-1017-abliterated", requests: 11, input: 58_300, cached: 294_000, output: 24_600, last: t - 12400 },
          ],
          t - 86400 * 5
        ),
        session: online
          ? mkUsageBucket(
              [
                { model: "qwen4-35b-a3b-uncensored-nvfp4", requests: 27, input: 52_400, cached: 794_200, output: 28_600, last: t - 4 },
                { model: "glm-5.3-flash-uncensored", requests: 5, input: 19_200, cached: 148_000, output: 8_400, last: t - 420 },
              ],
              t - 900
            )
          : mkUsageBucket([], t - 900),
        path: "~/.config/colab-serve/usage.json",
      },
    };

    const base = t - 900;
    this.logs = [
      mkLog("info", "dashboard", "colab-serve dashboard listening on http://127.0.0.1:18101", base),
      mkLog("info", "colab", "Account ege@caisergan.dev · 142.38 CU · G4 ≈ 11.5h", base + 2),
      ...(online
        ? [
            mkLog("info", "start.sh", "Allocating Colab G4 (Blackwell 96 GB) session colab-g4…", base + 4),
            mkLog("success", "start.sh", "GPU allocated: NVIDIA RTX PRO 6000 Blackwell (96 GB) after 2 cycles", base + 61),
            mkLog("info", "start.sh", "Parallel pull: weights 47.1 GB · SGLang cu130 wheel", base + 64),
            mkLog("info", "start.sh", "SGLang qwen4 --speculative-algorithm DFLASH2 --kv-cache-dtype bf16 --hicache auto", base + 302),
            mkLog("success", "start.sh", "Model ready · max_model_len=262144 · KV pool 1,071,104 tokens", base + 318),
            mkLog("success", "tunnel", "SSH tunnel up: 127.0.0.1:18102 → colab-g4:30000 (keepalive 15s)", base + 320),
            mkLog("info", "tap", "Live stream tap proxy :18100 → :18102 (OpenAI + Anthropic)", base + 321),
            mkLog("success", "bench", "Burst 8× · 684 tok/s aggregate · TTFT p50 212ms · cache 97.2%", base + 480),
          ]
        : []),
      ...(scenario === "search"
        ? [
            mkLog("info", "allocator", "Searching Colab G4 → H100 for session colab-g4", base + 686),
            mkLog("warning", "allocator", "G4 unavailable (capacity) — retry in 15s", base + 700),
            mkLog("warning", "allocator", "H100 unavailable (capacity) — retry in 30s", base + 760),
            mkLog("warning", "allocator", "G4 capacity busy in us-central1 — backing off", base + 880),
          ]
        : []),
    ];

    if (online) {
      for (let i = 0; i < 5; i++) this.spawnStream("client", i);
    }

    setInterval(() => this.step(), 500);
  }

  emit(event: string, data: unknown) {
    for (const h of this.subs) h[event]?.(data);
  }

  log(level: LogEntry["level"], source: string, message: string) {
    const e = mkLog(level, source, message);
    this.logs.push(e);
    if (this.logs.length > 800) this.logs.shift();
    this.emit("log_line", e);
  }

  spawnStream(source: StreamItem["source"], idx: number) {
    const id = `s${Date.now().toString(36)}${idx}${Math.random().toString(36).slice(2, 5)}`;
    const text = OUTPUTS[(idx + this.burstSeq) % OUTPUTS.length];
    const s: StreamItem = {
      id,
      title: source === "burst" ? `burst #${this.burstSeq} · stream ${idx + 1}` : TITLES[(idx + this.tick) % TITLES.length],
      model: "qwen4-35b-a3b-uncensored-nvfp4",
      source,
      api_format: idx % 3 === 1 ? "anthropic" : "openai",
      status: "prefill",
      started_at: now(),
      duration_s: 0,
      ttft_ms: null,
      tokens: 0,
      max_tokens: source === "burst" ? 256 : 4096,
      tok_s: 0,
      peak_tok_s: 0,
      prompt_tokens: 18_000 + Math.round(Math.random() * 30_000),
      cached_tokens: null,
      cache_hit_pct: null,
      reasoning_chars: 0,
      reasoning_text: "",
      content_text: "",
      progress: null,
      error: null,
    };
    this.streamTargets.set(id, { text, target: source === "burst" ? 256 : 380 + Math.round(Math.random() * 520), reasoning: idx % 2 === 0 ? REASONING.length : 0 });
    this.overview.streams.streams.unshift(s);
    this.overview.streams.total_streams += 1;
  }

  step() {
    this.tick++;
    const ov = this.overview;
    const st = ov.streams;
    let agg = 0;

    for (const s of st.streams) {
      const tgt = this.streamTargets.get(s.id);
      if (!tgt || s.status === "done" || s.status === "error") continue;
      s.duration_s = now() - s.started_at;
      if (s.status === "prefill") {
        if (s.duration_s > 0.4 + Math.random() * 0.6) {
          s.status = "streaming";
          s.ttft_ms = Math.round(s.duration_s * 1000);
          s.cached_tokens = Math.round((s.prompt_tokens || 0) * (0.9 + Math.random() * 0.09));
          s.cache_hit_pct = Math.round(((s.cached_tokens || 0) / (s.prompt_tokens || 1)) * 1000) / 10;
          if (s.source === "client") {
            const pt = s.prompt_tokens || 0;
            const cd = s.cached_tokens || 0;
            const fresh = Math.max(0, pt - cd);
            const ts = now();
            addMockUsage(ov.usage.all_time, s.model, 1, fresh, cd, 0, ts);
            addMockUsage(ov.usage.session, s.model, 1, fresh, cd, 0, ts);
          }
        }
        continue;
      }
      if (s.reasoning_chars < tgt.reasoning) {
        s.reasoning_chars = Math.min(tgt.reasoning, s.reasoning_chars + 40);
        s.reasoning_text = REASONING.slice(0, s.reasoning_chars);
      }
      const rate = 70 + Math.random() * 70;
      s.tok_s = rate;
      s.peak_tok_s = Math.max(s.peak_tok_s, rate);
      agg += rate;
      const add = Math.round(rate / 2);
      const prevTokens = s.tokens;
      s.tokens = Math.min(tgt.target, s.tokens + add);
      const deltaOut = s.tokens - prevTokens;
      if (s.source === "client" && deltaOut > 0) {
        const ts = now();
        addMockUsage(ov.usage.all_time, s.model, 0, 0, 0, deltaOut, ts);
        addMockUsage(ov.usage.session, s.model, 0, 0, 0, deltaOut, ts);
      }
      s.content_text = tgt.text.slice(0, Math.round((s.tokens / tgt.target) * tgt.text.length));
      s.progress = s.tokens / tgt.target;
      if (s.tokens >= tgt.target) {
        s.status = "done";
        s.tok_s = s.tokens / Math.max(0.1, s.duration_s - (s.ttft_ms || 0) / 1000);
      }
    }

    // keep the wall alive in live mode
    if (ov.server.online && !ov.burst_running) {
      const active = st.streams.filter((s) => s.status === "streaming" || s.status === "prefill").length;
      if (active < 4 && this.tick % 3 === 0) this.spawnStream("client", this.tick);
    }
    if (ov.burst_running) {
      const burstActive = st.streams.some((s) => s.source === "burst" && (s.status === "streaming" || s.status === "prefill"));
      if (!burstActive) {
        ov.burst_running = false;
        const burst = st.streams.filter((s) => s.source === "burst").slice(0, 8);
        ov.last_burst = {
          ok_count: burst.length,
          total_count: burst.length,
          aggregate_tok_s: Math.round(burst.reduce((a, s) => a + s.tok_s, 0)),
          avg_stream_tok_s: Math.round((burst.reduce((a, s) => a + s.tok_s, 0) / Math.max(1, burst.length)) * 10) / 10,
          total_tokens: burst.reduce((a, s) => a + s.tokens, 0),
          median_ttft_ms: 198,
          p95_ttft_ms: 342,
          cache_hit_pct: 97.6,
          wall_s: 4.8,
          model_id: ov.server.model_id || "",
          finished_at: now(),
        };
        this.emit("burst_state", { running: false, result: ov.last_burst });
        this.log("success", "bench", `Burst ${burst.length}× · ${ov.last_burst.aggregate_tok_s} tok/s aggregate · TTFT p50 198ms`);
      }
    }

    st.streams = st.streams.slice(0, 24);
    st.active_streams = st.streams.filter((s) => s.status === "streaming" || s.status === "prefill").length;
    st.aggregate_tok_s = agg;
    st.aggregate_peak_tok_s = Math.max(st.aggregate_peak_tok_s, agg);
    st.total_tokens += Math.round(agg / 2);
    st.session_tokens += Math.round(agg / 2);
    if (ov.server.online) {
      st.sparkline = [...st.sparkline.slice(1), agg];
      ov.server.server_gen_tok_s = Math.round(agg * 1.04);
      ov.server.running_reqs = st.active_streams;
      ov.server.kv_usage_pct = Math.round(30 + st.active_streams * 4 + Math.sin(this.tick / 9) * 3);
      ov.server.cache_hit_rate_pct = Math.round((95.5 + Math.sin(this.tick / 13) * 1.4) * 10) / 10;
    }

    // allocator
    const al = ov.allocator;
    if (al.status === "searching") {
      al.elapsed_s += 0.5;
      if (al.retry_in_s !== null) {
        al.retry_in_s = Math.max(0, Math.round((al.retry_in_s - 0.5) * 10) / 10);
        if (al.retry_in_s === 0) {
          al.cycle += 1;
          al.current_gpu = al.current_gpu === "G4" ? "H100" : "G4";
          al.retry_in_s = 15;
          al.message = `${al.current_gpu === "G4" ? "H100" : "G4"} unavailable (capacity) — trying ${al.current_gpu}`;
          this.log("warning", "allocator", al.message);
        }
      }
      if (this.scenario !== "search" && al.elapsed_s > 6) {
        al.status = "found";
        al.allocated_gpu = al.current_gpu;
        al.finished_at = now();
        al.retry_in_s = null;
        al.message = `Allocated ${al.allocated_gpu} on cycle #${al.cycle}`;
        ov.colab.sessions = [{ name: al.session || "colab-g4", gpu: al.allocated_gpu || "G4", raw: `${al.session}  ${al.allocated_gpu}  RUNNING  us-central1-b  0m` }];
        ov.colab.usage_rate = "12.35/hr";
        ov.colab.active_assignments = 1;
        this.log("success", "allocator", al.message);
      }
      this.emit("allocate_state", { ...al });
    }

    // job
    const job = ov.job;
    if (job?.running) {
      job.elapsed_s = now() - job.started_at;
      if (this.tick % 3 === 0) this.log("info", job.name, JOB_LINES[Math.floor(job.elapsed_s) % JOB_LINES.length]);
      if (job.elapsed_s > 7) {
        job.running = false;
        job.finished_at = now();
        job.exit_code = 0;
        this.log("success", job.name, `${job.name} finished (exit 0)`);
        if (job.name === "start.sh" && !job.command.includes("--dry-run")) this.bringOnline();
        if (job.name === "stop.sh") this.takeOffline();
        this.emit("job_state", { ...job });
      }
    }

    if (this.tick % 2 === 0) {
      this.emit("streams_tick", JSON.parse(JSON.stringify(st)));
      this.emit("usage_tick", JSON.parse(JSON.stringify(ov.usage)));
      this.emit("telemetry_tick", {
        server: { ...ov.server },
        proxy: ov.proxy,
        job: ov.job ? { ...ov.job } : null,
        allocator: { ...ov.allocator },
        burst_running: ov.burst_running,
      });
    }
  }

  bringOnline() {
    const s = this.overview.server;
    Object.assign(s, {
      online: true,
      model_id: "qwen4-35b-a3b-uncensored-nvfp4",
      max_model_len: 262144,
      engine: "SGLang",
      cache_hit_rate_pct: 95.1,
      kv_usage_pct: 12,
      server_gen_tok_s: 0,
      running_reqs: 0,
      queued_reqs: 0,
      spec_algo: "DFLASH2",
      kv_dtype: "bf16",
      hicache: true,
    });
  }

  takeOffline() {
    const ov = this.overview;
    Object.assign(ov.server, { online: false, model_id: null, engine: null, server_gen_tok_s: null, running_reqs: null, kv_usage_pct: null, cache_hit_rate_pct: null });
    ov.colab.sessions = [];
    ov.colab.usage_rate = "0/hr";
    ov.colab.active_assignments = 0;
  }

  startJob(name: string, command: string) {
    this.overview.job = {
      id: Math.random().toString(36).slice(2),
      name,
      command,
      pid: 40000 + Math.floor(Math.random() * 9000),
      running: true,
      started_at: now(),
      finished_at: null,
      exit_code: null,
      elapsed_s: 0,
    };
    this.log("info", name, `$ ${command}`);
    this.emit("job_state", { ...this.overview.job });
    return this.overview.job;
  }

  async handle(url: string, init?: RequestInit): Promise<unknown> {
    const method = (init?.method || "GET").toUpperCase();
    const body = init?.body ? JSON.parse(String(init.body)) : {};
    const path = url.split("?")[0];
    await new Promise((r) => setTimeout(r, 120));
    const ov = this.overview;

    if (path === "/api/overview") {
      ov.saved_models = Object.keys(this.settings.models || {}) as OverviewResponse["saved_models"];
      ov.effective_global = { ...GLOBAL_DEFAULTS, ...this.settings.global } as OverviewResponse["effective_global"];
      ov.ui = this.settings.ui;
      return JSON.parse(JSON.stringify(ov));
    }
    if (path === "/api/logs") return { logs: [...this.logs], job: ov.job };
    if (path === "/api/logs/clear") {
      this.logs = [];
      this.emit("logs_cleared", {});
      return { ok: true };
    }
    if (path === "/api/settings") {
      return {
        path: ov.settings_path,
        exists: true,
        error: null,
        settings: JSON.parse(JSON.stringify(this.settings)),
        global_defaults: GLOBAL_DEFAULTS,
        catalog: CATALOG,
      };
    }
    if (path === "/api/settings/global" && method === "PUT") {
      this.settings.global = body;
      return { ok: true, settings: this.settings };
    }
    if (path === "/api/settings/ui" && method === "PUT") {
      this.settings.ui = body;
      return { ok: true, settings: this.settings };
    }
    if (path.startsWith("/api/settings/models/") && method === "PUT") {
      const fam = path.split("/").pop() as keyof NonNullable<SettingsDocument["models"]>;
      this.settings.models = { ...this.settings.models, [fam]: body };
      return { ok: true, settings: this.settings };
    }
    if (path === "/api/settings/reset") {
      const t = body.target as string;
      if (t === "all") this.settings = { version: 1, global: {}, models: {}, ui: {} };
      else if (t === "global") this.settings.global = {};
      else if (t === "ui") this.settings.ui = {};
      else if (this.settings.models) delete this.settings.models[t as keyof typeof this.settings.models];
      return { ok: true, settings: this.settings };
    }
    if (path === "/api/actions/allocate") {
      Object.assign(ov.allocator, {
        status: "searching",
        session: body.session || "colab-g4",
        gpu_pref: body.gpu,
        candidates: body.gpu === "auto" ? ["G4", "H100"] : [body.gpu],
        current_gpu: body.gpu === "auto" ? "G4" : body.gpu,
        allocated_gpu: null,
        cycle: 1,
        retry_in_s: 3,
        message: "Requesting runtime…",
        started_at: now(),
        finished_at: null,
        elapsed_s: 0,
        error: null,
      });
      this.log("info", "allocator", `Searching Colab ${body.gpu} for session ${body.session}`);
      this.emit("allocate_state", { ...ov.allocator });
      return { ok: true, allocator: ov.allocator };
    }
    if (path === "/api/actions/allocate/cancel") {
      ov.allocator.status = "cancelled";
      this.emit("allocate_state", { ...ov.allocator });
      this.log("warning", "allocator", "Search cancelled by user");
      return { ok: true, cancelled: true, allocator: ov.allocator };
    }
    if (path === "/api/actions/allocate/dismiss") {
      ov.allocator.status = "idle";
      this.emit("allocate_state", { ...ov.allocator });
      return { ok: true, allocator: ov.allocator };
    }
    if (path === "/api/actions/launch") {
      const cmd = `./start.sh ${body.model} --bg --port 18102${body.dry_run ? " --dry-run" : ""}`;
      return { ok: true, job: this.startJob("start.sh", cmd) };
    }
    if (path === "/api/actions/stop") return { ok: true, job: this.startJob("stop.sh", `./stop.sh ${body.session || "colab-g4"} 18102`) };
    if (path === "/api/actions/tunnel") return { ok: true, job: this.startJob("tunnel.sh", `./tunnel.sh ${body.session || "colab-g4"} 18102 --bg`) };
    if (path === "/api/actions/cancel") {
      if (ov.job) {
        ov.job.running = false;
        ov.job.exit_code = 130;
        this.emit("job_state", { ...ov.job });
        this.log("warning", ov.job.name, "Cancelled (SIGINT)");
      }
      return { ok: true, cancelled: true };
    }
    if (path === "/api/streams/burst") {
      this.burstSeq++;
      ov.burst_running = true;
      for (let i = 0; i < (body.streams || 4); i++) this.spawnStream("burst", i);
      this.emit("burst_state", { running: true });
      this.log("info", "bench", `Burst ${body.streams}× · max_tokens ${body.max_tokens} · shared prefix`);
      return { ok: true, running: true };
    }
    if (path === "/api/streams/cancel") {
      ov.burst_running = false;
      for (const s of ov.streams.streams) if (s.source === "burst" && s.status !== "done") s.status = "error", (s.error = "cancelled");
      return { ok: true, cancelled: true };
    }
    if (path === "/api/streams/clear") {
      const before = ov.streams.streams.length;
      ov.streams.streams = ov.streams.streams.filter((s) => s.status === "streaming" || s.status === "prefill");
      return { ok: true, removed: before - ov.streams.streams.length };
    }
    if (path === "/api/usage") {
      return JSON.parse(JSON.stringify(ov.usage));
    }
    if (path === "/api/usage/reset") {
      const scope = body.scope === "all" ? "all" : "session";
      const ts = now();
      ov.usage.session = mkUsageBucket([], ts);
      if (scope === "all") ov.usage.all_time = mkUsageBucket([], ts);
      this.emit("usage_tick", JSON.parse(JSON.stringify(ov.usage)));
      return { ok: true, usage: JSON.parse(JSON.stringify(ov.usage)) };
    }
    throw new Error(`Mock: unhandled ${method} ${path}`);
  }

  subscribe(h: Handlers) {
    this.subs.add(h);
    setTimeout(() => h.open?.(), 50);
    return () => this.subs.delete(h);
  }
}

const JOB_LINES = [
  "Checking colab login & CU balance…",
  "Reusing warm VM colab-g4 (weights cached)",
  "Starting SGLang server (DFlash2 · RadixCache)…",
  "Waiting for /health …",
  "Tunnel forwarding 127.0.0.1:18102",
];

let instance: MockBackend | null = null;
export function getMock(): MockBackend {
  if (!instance) {
    const q = new URLSearchParams(window.location.search).get("mock");
    const scenario: Scenario = q === "offline" ? "offline" : q === "search" ? "search" : "live";
    instance = new MockBackend(scenario);
  }
  return instance;
}
