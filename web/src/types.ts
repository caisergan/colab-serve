import type { AppearanceConfig } from "@/lib/theme";

export type ModelFamily = "qwen4-nvfp4" | "qwen4" | "glm53" | "ds41";

export interface GlobalSettings {
  default_model: ModelFamily;
  port: number;
  session: string;
  tunnel_mode: "fg" | "bg";
  notify: boolean;
  wait_for_gpu: boolean;
  bench: boolean;
  bench_concur: number;
  gpu_order: string;
}

export interface ModelCatalogItem {
  id: ModelFamily;
  title: string;
  shortTitle: string;
  badge: string;
  gpuRequirement: string;
  gpus: string[];
  engine: string;
  repo: string;
  speed: string;
  context: string;
  setup: string;
  whenToPick: string;
  requiresHfToken: boolean;
  defaults: Record<string, unknown>;
}

export interface SettingsDocument {
  version: number;
  global: Partial<GlobalSettings>;
  models: Partial<Record<ModelFamily, Record<string, unknown>>>;
  ui?: Partial<AppearanceConfig>;
}

export interface ColabSession {
  name: string;
  gpu: string;
  raw: string;
}

export interface ColabInfo {
  cli_available: boolean;
  email: string | null;
  balance_cu: number | null;
  g4_hours: number | null;
  h100_hours: number | null;
  usage_rate: string | null;
  active_assignments: number | null;
  sessions: ColabSession[];
  updated_at: number | null;
  error: string | null;
}

export interface ServerTelemetry {
  online: boolean;
  port: number;
  model_id: string | null;
  max_model_len: number | null;
  engine: string | null;
  cache_hit_rate_pct: number | null;
  kv_usage_pct: number | null;
  server_gen_tok_s: number | null;
  running_reqs: number | null;
  queued_reqs: number | null;
  spec_algo: string | null;
  kv_dtype: string | null;
  hicache: boolean | null;
}

export interface ProxyInfo {
  mode: "primary" | "secondary" | "direct";
  tap_port: number;
  upstream_port: number;
  client_port: number;
}

export interface RunnerJob {
  id: string;
  name: string;
  command: string;
  pid: number;
  running: boolean;
  started_at: number;
  finished_at: number | null;
  exit_code: number | null;
  elapsed_s: number;
}

export interface AllocatorState {
  status: "idle" | "searching" | "found" | "error" | "cancelled";
  session: string | null;
  gpu_pref: string | null;
  candidates: string[];
  current_gpu: string | null;
  allocated_gpu: string | null;
  cycle: number;
  retry_in_s: number | null;
  message: string;
  started_at: number | null;
  finished_at: number | null;
  elapsed_s: number;
  error: string | null;
}

export interface StreamItem {
  id: string;
  title: string;
  model: string;
  source: "client" | "burst";
  api_format: "openai" | "anthropic";
  status: "prefill" | "streaming" | "done" | "error";
  started_at: number;
  duration_s: number;
  ttft_ms: number | null;
  tokens: number;
  max_tokens: number | null;
  tok_s: number;
  peak_tok_s: number;
  prompt_tokens: number | null;
  cached_tokens: number | null;
  cache_hit_pct: number | null;
  reasoning_chars: number;
  reasoning_text: string;
  content_text: string;
  progress: number | null;
  error: string | null;
}

export interface StreamsSnapshot {
  aggregate_tok_s: number;
  aggregate_peak_tok_s: number;
  total_tokens: number;
  session_tokens: number;
  active_streams: number;
  total_streams: number;
  avg_cache_hit_pct: number | null;
  sparkline: number[];
  streams: StreamItem[];
}

export interface BurstResult {
  ok_count: number;
  total_count: number;
  aggregate_tok_s: number;
  avg_stream_tok_s: number;
  total_tokens: number;
  median_ttft_ms: number | null;
  p95_ttft_ms: number | null;
  cache_hit_pct: number | null;
  wall_s: number;
  model_id: string;
  finished_at: number;
}

export interface LogEntry {
  id: number;
  ts: number;
  level: "debug" | "info" | "success" | "warning" | "error";
  source: string;
  message: string;
}

export interface ModelUsageStats {
  model: string;
  requests: number;
  input_tokens: number;
  cached_tokens: number;
  output_tokens: number;
  total_tokens: number;
  cache_hit_pct: number | null;
  last_used_at: number | null;
}

export interface UsageBucket {
  started_at: number;
  updated_at: number | null;
  requests: number;
  input_tokens: number;
  cached_tokens: number;
  output_tokens: number;
  total_tokens: number;
  cache_hit_pct: number | null;
  models: ModelUsageStats[];
}

export interface UsageSnapshot {
  all_time: UsageBucket;
  session: UsageBucket;
  path: string;
}

export interface OverviewResponse {
  colab: ColabInfo;
  server: ServerTelemetry;
  proxy: ProxyInfo;
  job: RunnerJob | null;
  allocator: AllocatorState;
  burst_running: boolean;
  last_burst: BurstResult | null;
  settings_path: string;
  settings_error: string | null;
  effective_global: GlobalSettings;
  ui?: Partial<AppearanceConfig>;
  saved_models: ModelFamily[];
  catalog: ModelCatalogItem[];
  streams: StreamsSnapshot;
  usage: UsageSnapshot;
}

export interface SettingsResponse {
  path: string;
  exists: boolean;
  error: string | null;
  settings: SettingsDocument;
  global_defaults: GlobalSettings;
  catalog: ModelCatalogItem[];
}
