import * as React from "react";
import {
  Activity,
  Flame,
  Play,
  Square,
  Trash2,
  Zap,
} from "lucide-react";
import type {
  BurstResult,
  ProxyInfo,
  ServerTelemetry,
  StreamsSnapshot,
} from "@/types";
import { api } from "@/lib/api";
import { cn, formatCtx, formatNumber } from "@/lib/utils";
import { Badge, Button, Input, Select } from "@/components/ui/primitives";
import { Sparkline } from "@/components/ui/Sparkline";
import { StreamCard } from "@/components/StreamCard";

interface StreamsViewProps {
  streams: StreamsSnapshot;
  server: ServerTelemetry;
  proxy: ProxyInfo;
  burstRunning: boolean;
  lastBurst: BurstResult | null;
  onNotify: (msg: string, tone?: "info" | "success" | "error") => void;
  onJumpToControl: () => void;
}

const STREAM_COUNTS = [1, 4, 8, 16] as const;

export function StreamsView({
  streams,
  server,
  proxy,
  burstRunning,
  lastBurst,
  onNotify,
  onJumpToControl,
}: StreamsViewProps) {
  const [burstCount, setBurstCount] = React.useState<number>(4);
  const [maxTokens, setMaxTokens] = React.useState<number>(256);
  const [customPrompt, setCustomPrompt] = React.useState("");
  const [filter, setFilter] = React.useState<"all" | "active" | "done" | "client">("all");
  const [busy, setBusy] = React.useState(false);

  const visibleStreams = React.useMemo(() => {
    return streams.streams.filter((s) => {
      if (filter === "active") return s.status === "streaming" || s.status === "prefill";
      if (filter === "done") return s.status === "done" || s.status === "error";
      if (filter === "client") return s.source === "client";
      return true;
    });
  }, [streams.streams, filter]);

  const handleRunBurst = async () => {
    setBusy(true);
    try {
      await api.startBurst({
        streams: burstCount,
        max_tokens: maxTokens,
        prompt: customPrompt.trim() || undefined,
        shared_prefix: true,
      });
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Failed to start burst", "error");
    } finally {
      setBusy(false);
    }
  };

  const handleCancelBurst = async () => {
    try {
      await api.cancelBurst();
      onNotify("Cancelling active burst...", "info");
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Failed to cancel burst", "error");
    }
  };

  const handleClear = async () => {
    try {
      await api.clearStreams();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Failed to clear streams", "error");
    }
  };

  // Server cell value: prefer live server throughput, then cache hit %, then KV %
  const serverMetricPrimary =
    server.server_gen_tok_s !== null && server.server_gen_tok_s > 0
      ? `${formatNumber(server.server_gen_tok_s)} tok/s`
      : server.cache_hit_rate_pct !== null
        ? `${server.cache_hit_rate_pct}%`
        : streams.avg_cache_hit_pct !== null
          ? `${streams.avg_cache_hit_pct}%`
          : "—";

  const serverMetricSub =
    server.server_gen_tok_s !== null && server.server_gen_tok_s > 0
      ? server.kv_usage_pct !== null
        ? `KV ${server.kv_usage_pct}%`
        : "server decode"
      : server.cache_hit_rate_pct !== null || streams.avg_cache_hit_pct !== null
        ? "cache hit"
        : server.kv_usage_pct !== null
          ? `KV ${server.kv_usage_pct}%`
          : server.online
            ? "online"
            : "offline";

  const gridColsClass =
    visibleStreams.length <= 1
      ? "grid-cols-1"
      : visibleStreams.length === 2
        ? "grid-cols-1 lg:grid-cols-2"
        : visibleStreams.length <= 6
          ? "grid-cols-1 md:grid-cols-2 xl:grid-cols-3"
          : "grid-cols-1 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4";

  const denseCards = visibleStreams.length >= 4;

  return (
    <div className="space-y-4">
      {/* Model Identity + Aggregate KPI Telemetry Strip */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="brand" className="px-2 py-0.5 text-[10.5px]">
              MODEL
            </Badge>
            <h1 className="font-mono text-base font-semibold tracking-tight text-foreground sm:text-lg">
              {server.model_id || "No model connected"}
            </h1>
            {server.online ? (
              <Badge variant="success" dot="success" pulse>
                {server.engine || "Online"}
                {server.max_model_len ? ` · ${formatCtx(server.max_model_len)}` : ""}
              </Badge>
            ) : (
              <Badge variant="outline" dot="muted">
                Offline
              </Badge>
            )}
            {server.spec_algo && (
              <Badge variant="outline">{server.spec_algo}</Badge>
            )}
            {server.hicache && <Badge variant="brand">HiCache RAM</Badge>}
          </div>

          <div className="flex items-center gap-2 font-mono text-[11px] text-muted-foreground">
            {proxy.mode === "primary" ? (
              <Badge variant="default" dot="success">
                Tap Proxy :{proxy.tap_port} → :{proxy.upstream_port}
              </Badge>
            ) : proxy.mode === "secondary" ? (
              <Badge variant="default" dot="brand">
                Attached :{proxy.upstream_port} · Tap :{proxy.tap_port}
              </Badge>
            ) : (
              <Badge variant="outline">Direct :{proxy.upstream_port}</Badge>
            )}
          </div>
        </div>

        {/* Asymmetric KPI Strip matching the live telemetry wall */}
        <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-12">
          {/* AGGREGATE + Sparkline (focal wider cell) */}
          <div className="col-span-2 flex items-center justify-between gap-4 rounded-lg border border-border bg-card px-4 py-3 lg:col-span-5">
            <div className="min-w-0">
              <div className="font-mono text-[10px] font-medium uppercase tracking-widest text-muted-foreground">
                Aggregate
              </div>
              <div className="mt-1 flex items-baseline gap-1.5">
                <span className="font-mono text-3xl font-bold tracking-tight tabular-nums text-foreground">
                  {formatNumber(streams.aggregate_tok_s)}
                </span>
                <span className="font-mono text-xs text-muted-foreground">tok/s</span>
              </div>
              <div className="mt-0.5 font-mono text-[11px] tabular-nums text-muted-foreground">
                peak <span className="text-foreground/90">{formatNumber(streams.aggregate_peak_tok_s)}</span>
              </div>
            </div>
            <Sparkline
              points={streams.sparkline}
              width={148}
              height={42}
              label={`Aggregate throughput ${Math.round(streams.aggregate_tok_s)} tokens per second`}
              className="hidden sm:block"
            />
          </div>

          {/* TOKENS */}
          <div className="flex flex-col justify-between rounded-lg border border-border bg-card px-3.5 py-3 lg:col-span-2">
            <div className="font-mono text-[10px] font-medium uppercase tracking-widest text-muted-foreground">
              Tokens
            </div>
            <div className="mt-1 font-mono text-2xl font-bold tracking-tight tabular-nums text-foreground">
              {formatNumber(streams.total_tokens)}
            </div>
            <div className="mt-0.5 font-mono text-[10.5px] tabular-nums text-muted-foreground">
              session {formatNumber(streams.session_tokens)}
            </div>
          </div>

          {/* SERVER / CACHE */}
          <div className="flex flex-col justify-between rounded-lg border border-border bg-card px-3.5 py-3 lg:col-span-3">
            <div className="font-mono text-[10px] font-medium uppercase tracking-widest text-muted-foreground">
              Server
            </div>
            <div className="mt-1 font-mono text-2xl font-bold tracking-tight tabular-nums text-foreground">
              {serverMetricPrimary}
            </div>
            <div className="mt-0.5 flex items-center gap-2 font-mono text-[10.5px] tabular-nums text-muted-foreground">
              <span>{serverMetricSub}</span>
              {server.running_reqs !== null && (
                <span>
                  · {server.running_reqs} run
                  {server.queued_reqs ? ` / ${server.queued_reqs} q` : ""}
                </span>
              )}
            </div>
          </div>

          {/* STREAMS */}
          <div className="flex flex-col justify-between rounded-lg border border-border bg-card px-3.5 py-3 lg:col-span-2">
            <div className="font-mono text-[10px] font-medium uppercase tracking-widest text-muted-foreground">
              Streams
            </div>
            <div className="mt-1 font-mono text-2xl font-bold tracking-tight tabular-nums text-foreground">
              {streams.active_streams}
              <span className="text-muted-foreground">/{streams.total_streams}</span>
            </div>
            <div className="mt-0.5 font-mono text-[10.5px] text-muted-foreground">
              {streams.active_streams > 0 ? "active now" : "idle"}
            </div>
          </div>
        </div>
      </section>

      {/* Live Burst Runner & Filter Toolbar */}
      <section className="flex flex-wrap items-center justify-between gap-2.5 rounded-lg border border-border bg-sidebar/70 px-3 py-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 font-mono text-[11px] font-medium text-foreground">
            <Flame className="h-3.5 w-3.5 text-accent-brand" />
            Burst
          </span>

          <div className="flex items-center rounded-md border border-border bg-background p-0.5">
            {STREAM_COUNTS.map((n) => (
              <button
                key={n}
                type="button"
                onClick={() => setBurstCount(n)}
                disabled={burstRunning}
                className={cn(
                  "rounded-xs px-2 py-0.5 font-mono text-[11px] font-medium tabular-nums transition-colors cursor-pointer",
                  burstCount === n
                    ? "bg-card-elevated text-foreground"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                {n}×
              </button>
            ))}
          </div>

          <Select
            value={String(maxTokens)}
            onChange={(e) => setMaxTokens(Number(e.target.value))}
            disabled={burstRunning}
            aria-label="Max tokens per stream"
            className="h-7 w-28 font-mono text-[11px]"
          >
            <option value="128">128 tok</option>
            <option value="256">256 tok</option>
            <option value="512">512 tok</option>
            <option value="1024">1024 tok</option>
          </Select>

          <Input
            value={customPrompt}
            onChange={(e) => setCustomPrompt(e.target.value)}
            disabled={burstRunning}
            placeholder="Optional prompt (blank = diverse test set)"
            className="h-7 w-56 text-[11px] sm:w-64"
          />

          {burstRunning ? (
            <Button size="sm" variant="destructive" onClick={handleCancelBurst}>
              <Square className="h-3 w-3" />
              Stop Burst
            </Button>
          ) : (
            <Button
              size="sm"
              variant="primary"
              disabled={!server.online || busy}
              onClick={handleRunBurst}
            >
              <Play className="h-3 w-3" />
              Run {burstCount} {burstCount === 1 ? "Stream" : "Streams"}
            </Button>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          <div className="flex items-center rounded-md border border-border bg-background p-0.5">
            {(
              [
                ["all", "All"],
                ["active", "Streaming"],
                ["done", "Done"],
                ["client", "Client"],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setFilter(key)}
                className={cn(
                  "rounded-xs px-2 py-0.5 font-mono text-[10.5px] font-medium transition-colors cursor-pointer",
                  filter === key
                    ? "bg-card-elevated text-foreground"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                {label}
              </button>
            ))}
          </div>
          <Button
            size="xs"
            variant="ghost"
            onClick={handleClear}
            disabled={streams.total_streams === 0}
            title="Clear completed streams"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Clear
          </Button>
        </div>
      </section>

      {/* Last Burst Summary Strip */}
      {lastBurst && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border bg-card/65 px-3 py-1.5 font-mono text-[11px] tabular-nums text-muted-foreground">
          <div className="flex flex-wrap items-center gap-3">
            <span className="inline-flex items-center gap-1 font-medium text-foreground">
              <Zap className="h-3 w-3 text-accent-brand" />
              Last burst ({lastBurst.ok_count}/{lastBurst.total_count} OK)
            </span>
            <span>
              agg <strong className="text-foreground">{lastBurst.aggregate_tok_s}</strong> tok/s
            </span>
            <span>
              avg <strong className="text-foreground">{lastBurst.avg_stream_tok_s}</strong>/stream
            </span>
            {lastBurst.median_ttft_ms !== null && (
              <span>
                TTFT med <strong className="text-foreground">{lastBurst.median_ttft_ms}ms</strong>
                {lastBurst.p95_ttft_ms !== null ? ` · p95 ${lastBurst.p95_ttft_ms}ms` : ""}
              </span>
            )}
            {lastBurst.cache_hit_pct !== null && (
              <span className="text-success">{lastBurst.cache_hit_pct}% cache</span>
            )}
          </div>
          <span>wall {lastBurst.wall_s}s</span>
        </div>
      )}

      {/* Live Stream Wall Grid */}
      {visibleStreams.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-border bg-card/45 px-6 py-16 text-center">
          <Activity className="h-6 w-6 text-muted-foreground/70" />
          <h2 className="mt-3 text-sm font-semibold text-foreground">
            {server.online ? "Ready to capture live streams" : "No model server online yet"}
          </h2>
          <p className="mt-1.5 max-w-md text-xs leading-relaxed text-muted-foreground">
            {server.online ? (
              proxy.mode === "primary" ? (
                <>
                  Any request sent by <code className="font-mono text-foreground">pi</code>, Claude Code, Codex, or OpenAI SDK to{" "}
                  <code className="font-mono text-foreground">http://127.0.0.1:{proxy.tap_port}/v1</code> streams live here automatically, or click{" "}
                  <strong className="text-foreground">Run {burstCount} Streams</strong> above to benchmark concurrency right now.
                </>
              ) : (
                <>
                  Click <strong className="text-foreground">Run {burstCount} Streams</strong> above to launch a live multi-stream wall, or point clients to the live-tap proxy at{" "}
                  <code className="font-mono text-foreground">http://127.0.0.1:{proxy.tap_port}/v1</code> to inspect agent sessions in real time.
                </>
              )
            ) : (
              <>
                Launch a model or reconnect an active Colab tunnel from the Control Plane to start streaming.
              </>
            )}
          </p>
          <div className="mt-4 flex items-center gap-2">
            {server.online ? (
              <Button variant="primary" size="sm" onClick={handleRunBurst}>
                <Play className="h-3.5 w-3.5" />
                Run {burstCount}-Stream Live Burst
              </Button>
            ) : (
              <Button variant="primary" size="sm" onClick={onJumpToControl}>
                Open Control Plane
              </Button>
            )}
          </div>
        </div>
      ) : (
        <div data-stream-grid className={cn("grid gap-3", gridColsClass)}>
          {visibleStreams.map((stream) => (
            <StreamCard key={stream.id} stream={stream} dense={denseCards} />
          ))}
        </div>
      )}
    </div>
  );
}
