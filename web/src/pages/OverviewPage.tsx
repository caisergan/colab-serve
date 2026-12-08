import * as React from "react";
import {
  Activity,
  ArrowUpRight,
  Cable,
  Flame,
  Gauge,
  Play,
  Power,
  Radar,
  Terminal,
  TerminalSquare,
  Wallet,
} from "lucide-react";
import type { Dashboard } from "@/hooks/useDashboard";
import type { RouteKey } from "@/components/shell/Sidebar";
import { cn, formatClock, formatCompact, formatCtx, formatElapsed, formatNumber } from "@/lib/utils";
import { Button } from "@/components/ui/primitives";
import { AreaChart } from "@/components/ui/AreaChart";
import {
  EmptyState,
  Eyebrow,
  Meter,
  Panel,
  PanelHeader,
  Segmented,
  StatusDot,
  Surface,
  TickMeter,
  type DotTone,
} from "@/components/ui/kit";
import { isActive, RateBar, sourceLabel, StreamStatus } from "@/components/streams/streamUtils";

const RANGES = [
  { value: 60, label: "1m" },
  { value: 300, label: "5m" },
  { value: 900, label: "15m" },
] as const;

export function OverviewPage({
  dash,
  onNavigate,
  onOpenStream,
  onToggleConsole,
}: {
  dash: Dashboard;
  onNavigate: (r: RouteKey) => void;
  onOpenStream: (id: string) => void;
  onToggleConsole: () => void;
}) {
  const { overview, history, logs, actions, busy } = dash;
  const [range, setRange] = React.useState<number>(300);
  const [confirmStop, setConfirmStop] = React.useState<string | null>(null);

  // Pad history so the chart always spans the selected range
  const series = React.useMemo(() => {
    const slice = history.slice(-range);
    return slice.length < range ? [...Array(range - slice.length).fill(0), ...slice] : slice;
  }, [history, range]);

  if (!overview) return null;

  const { server, streams, colab, allocator, job, proxy, effective_global, catalog } = overview;
  const searching = allocator.status === "searching";
  const launching = Boolean(job?.running && (job.name.startsWith("launch:") || job.name === "start.sh"));
  const hasVm = colab.sessions.length > 0;
  const rateActive = Boolean(colab.usage_rate && !/^0(\.0+)?\/hr$/i.test(colab.usage_rate.trim()));
  const defaultModel = catalog.find((m) => m.id === effective_global.default_model) ?? catalog[0];

  const peakInRange = Math.max(0, ...series);
  const active = series.filter((v) => v > 0);
  const avgInRange = active.length ? active.reduce((a, b) => a + b, 0) / active.length : 0;

  const topStreams = streams.streams.slice(0, 6);
  const maxRate = Math.max(1, ...topStreams.map((s) => s.peak_tok_s || s.tok_s));
  const recentLogs = logs.slice(-7).reverse();

  /* -------------------------- Pipeline stage model -------------------------- */
  const stages: Array<{ n: string; label: string; tone: DotTone; pulse?: boolean; value: string; sub: string; go: RouteKey }> = [
    {
      n: "01",
      label: "GPU machine",
      tone: hasVm ? "success" : searching ? "warning" : "muted",
      pulse: searching,
      value: hasVm ? `${colab.sessions[0].gpu} · ${colab.sessions[0].name}` : searching ? `Searching ${allocator.current_gpu || allocator.gpu_pref}` : "No VM",
      sub: hasVm
        ? `${colab.sessions.length} running · ${colab.usage_rate}`
        : searching
          ? `cycle #${allocator.cycle} · ${formatElapsed(allocator.elapsed_s)}`
          : "Allocate a Colab runtime",
      go: "machines",
    },
    {
      n: "02",
      label: "Model server",
      tone: server.online ? "success" : launching ? "brand" : "muted",
      pulse: launching,
      value: server.online ? server.engine || "Online" : launching ? "Launching…" : "Offline",
      sub: server.online ? `${formatCtx(server.max_model_len)} ctx · ${server.spec_algo ?? "no spec"}` : launching ? `start.sh · ${formatElapsed(job?.elapsed_s)}` : `Default: ${defaultModel?.shortTitle ?? "—"}`,
      go: "models",
    },
    {
      n: "03",
      label: "Tunnel & tap",
      tone: server.online ? "success" : "muted",
      value: server.online ? `:${proxy.client_port}` : "—",
      sub: proxy.mode === "primary" ? `tap → :${proxy.upstream_port}` : proxy.mode === "secondary" ? `tap on :${proxy.tap_port}` : "direct, no tap",
      go: "machines",
    },
    {
      n: "04",
      label: "Clients",
      tone: streams.active_streams > 0 ? "success" : server.online ? "brand" : "muted",
      pulse: streams.active_streams > 0,
      value: streams.active_streams > 0 ? `${streams.active_streams} streaming` : server.online ? "Ready" : "—",
      sub: server.online ? `${formatNumber(streams.total_streams)} requests this session` : "Connect pi, Claude Code, Codex",
      go: "streams",
    },
  ];

  return (
    <div className="space-y-4">
      {/* ------------------------------ Hero strip ----------------------------- */}
      <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-4">
        <div className="min-w-0">
          <Eyebrow>Serving</Eyebrow>
          <h1 className="mt-1 flex min-w-0 items-center gap-2.5 font-mono text-xl font-medium tracking-tight text-foreground">
            <StatusDot tone={server.online ? "success" : "muted"} pulse={server.online} className="h-2 w-2 [&>span]:h-2 [&>span]:w-2" />
            <span className="truncate">{server.model_id || "No model online"}</span>
          </h1>
        </div>
        {!server.online ? (
          <div className="flex items-center gap-2">
            <Button
              size="md"
              variant="outline"
              disabled={searching || busy !== null || !colab.cli_available}
              onClick={() => onNavigate("machines")}
            >
              <Radar className="h-3.5 w-3.5" /> {searching ? "Searching GPU…" : "Allocate GPU"}
            </Button>
            {defaultModel && (
              <Button
                size="md"
                variant="primary"
                disabled={busy !== null || Boolean(job?.running)}
                onClick={() => void actions.launch(defaultModel.id)}
              >
                <Play className="h-3.5 w-3.5" /> {launching ? "Launching…" : `Launch ${defaultModel.shortTitle}`}
              </Button>
            )}
          </div>
        ) : (
        <dl className="flex flex-wrap items-stretch divide-x divide-border">
          {[
            ["Engine", server.engine ?? "—"],
            ["Context", formatCtx(server.max_model_len)],
            ["Speculative", server.spec_algo ?? "—"],
            ["KV dtype", server.kv_dtype ?? "—"],
            ["HiCache", server.hicache == null ? "—" : server.hicache ? "on" : "off"],
          ].map(([k, v]) => (
            <div key={k} className="px-4 first:pl-0 last:pr-0">
              <dt className="text-[11px] text-muted-foreground">{k}</dt>
              <dd className="mt-0.5 font-mono text-[13px] tabular-nums text-foreground">{v}</dd>
            </div>
          ))}
        </dl>
        )}
      </div>

      {/* ---------------------------- Pipeline rail ---------------------------- */}
      <Surface className="grid-cols-2 lg:grid-cols-4">
        {stages.map((s) => (
          <button
            key={s.n}
            type="button"
            onClick={() => onNavigate(s.go)}
            className="group flex min-w-0 cursor-pointer flex-col bg-card px-4 py-3 text-left transition-colors hover:bg-card-elevated/60"
          >
            <div className="flex items-center justify-between">
              <span className="font-mono text-[10px] uppercase tracking-[0.08em] text-muted-foreground">
                <span className="text-muted-foreground/60">{s.n}</span> {s.label}
              </span>
              <ArrowUpRight className="h-3.5 w-3.5 text-muted-foreground/0 transition-colors group-hover:text-muted-foreground" />
            </div>
            <div className="mt-2 flex min-w-0 items-center gap-2 text-sm font-medium text-foreground">
              <StatusDot tone={s.tone} pulse={s.pulse} />
              <span className="truncate">{s.value}</span>
            </div>
            <div className="mt-0.5 truncate font-mono text-[11px] text-muted-foreground">{s.sub}</div>
          </button>
        ))}
      </Surface>

      {/* ------------------------------ Main grid ------------------------------ */}
      <Surface className="lg:grid-cols-12">
        {/* Throughput */}
        <Panel className="lg:col-span-8">
          <PanelHeader
            title="Throughput"
            icon={Activity}
            meta="aggregate decode across all streams"
            actions={<Segmented size="xs" value={range} onChange={setRange} options={RANGES} aria-label="Time range" />}
          />
          <div className="flex flex-wrap items-end gap-x-8 gap-y-3 px-4 pt-1">
            <div>
              <div className="flex items-baseline gap-1.5">
                <span className="font-mono text-4xl font-medium tracking-[-0.03em] tabular-nums text-foreground">
                  {formatNumber(streams.aggregate_tok_s)}
                </span>
                <span className="font-mono text-xs text-muted-foreground">tok/s now</span>
              </div>
            </div>
            <dl className="flex gap-6 pb-1 font-mono text-[12px] tabular-nums">
              <div>
                <dt className="text-[11px] font-sans text-muted-foreground">Peak ({RANGES.find((r) => r.value === range)?.label})</dt>
                <dd className="text-foreground">{formatNumber(peakInRange)}</dd>
              </div>
              <div>
                <dt className="text-[11px] font-sans text-muted-foreground">Avg active</dt>
                <dd className="text-foreground">{formatNumber(avgInRange)}</dd>
              </div>
              <div>
                <dt className="text-[11px] font-sans text-muted-foreground">All-time peak</dt>
                <dd className="text-foreground">{formatNumber(streams.aggregate_peak_tok_s)}</dd>
              </div>
              <div>
                <dt className="text-[11px] font-sans text-muted-foreground">Tokens</dt>
                <dd className="text-foreground">{formatCompact(streams.total_tokens)}</dd>
              </div>
            </dl>
          </div>
          <div className="px-4 pt-3 pb-3">
            <AreaChart points={series} height={188} emptyLabel={server.online ? "Waiting for traffic…" : "Model offline"} />
          </div>
        </Panel>

        {/* Engine pressure */}
        <Panel className="lg:col-span-4">
          <PanelHeader title="Engine pressure" icon={Gauge} meta={server.engine ?? undefined} />
          <div className="flex flex-1 flex-col justify-between gap-5 px-4 pt-1 pb-4">
            <div>
              <div className="flex items-baseline justify-between">
                <span className="text-xs text-muted-foreground">KV cache usage</span>
                <span className="font-mono text-sm tabular-nums text-foreground">
                  {server.kv_usage_pct != null ? `${server.kv_usage_pct}%` : "—"}
                </span>
              </div>
              <TickMeter
                className="mt-2"
                value={server.kv_usage_pct}
                tone={(server.kv_usage_pct ?? 0) > 85 ? "destructive" : (server.kv_usage_pct ?? 0) > 65 ? "warning" : "brand"}
              />
            </div>
            <div>
              <div className="flex items-baseline justify-between">
                <span className="text-xs text-muted-foreground">Prefix cache hit</span>
                <span className="font-mono text-sm tabular-nums text-foreground">
                  {server.cache_hit_rate_pct != null
                    ? `${server.cache_hit_rate_pct}%`
                    : streams.avg_cache_hit_pct != null
                      ? `${streams.avg_cache_hit_pct}%`
                      : "—"}
                </span>
              </div>
              <TickMeter className="mt-2" value={server.cache_hit_rate_pct ?? streams.avg_cache_hit_pct} tone="success" />
            </div>
            <div className="grid grid-cols-3 gap-3 border-t border-border pt-4">
              {[
                ["Running", server.running_reqs],
                ["Queued", server.queued_reqs],
                ["Decode", server.server_gen_tok_s != null ? formatNumber(server.server_gen_tok_s) : null],
              ].map(([k, v]) => (
                <div key={String(k)}>
                  <div className="text-[11px] text-muted-foreground">{k}</div>
                  <div className={cn("mt-0.5 font-mono text-lg tabular-nums", k === "Queued" && Number(v) > 0 ? "text-warning" : "text-foreground")}>
                    {v ?? "—"}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </Panel>

        {/* Live streams */}
        <Panel className="lg:col-span-8">
          <PanelHeader
            title="Live streams"
            icon={Activity}
            meta={`${streams.active_streams} active · ${formatNumber(streams.total_streams)} total`}
            actions={
              <Button size="xs" variant="ghost" onClick={() => onNavigate("streams")}>
                Open wall <ArrowUpRight className="h-3 w-3" />
              </Button>
            }
          />
          {topStreams.length === 0 ? (
            <EmptyState
              icon={Activity}
              title={server.online ? "No requests yet" : "Nothing streaming"}
              action={
                server.online ? (
                  <Button size="sm" variant="primary" disabled={busy !== null} onClick={() => void actions.burst(8, 256)}>
                    <Flame className="h-3.5 w-3.5" /> Run 8× burst
                  </Button>
                ) : undefined
              }
            >
              {server.online
                ? `Point any OpenAI or Anthropic client at http://127.0.0.1:${proxy.tap_port}/v1 and requests appear here live.`
                : "Launch a model to start serving requests."}
            </EmptyState>
          ) : (
            <div className="overflow-x-auto px-2 pb-2">
              <table className="w-full min-w-[620px] table-fixed text-left">
                <thead>
                  <tr className="font-mono text-[10px] uppercase tracking-[0.08em] text-muted-foreground">
                    <th className="px-2 py-2 font-medium">Request</th>
                    <th className="w-24 px-2 py-2 font-medium">Status</th>
                    <th className="w-36 px-2 py-2 font-medium">tok/s</th>
                    <th className="w-16 px-2 py-2 text-right font-medium">Tokens</th>
                    <th className="w-16 px-2 py-2 text-right font-medium">TTFT</th>
                    <th className="w-16 px-2 py-2 text-right font-medium">Cache</th>
                  </tr>
                </thead>
                <tbody>
                  {topStreams.map((s) => (
                    <tr
                      key={s.id}
                      onClick={() => onOpenStream(s.id)}
                      className="cursor-pointer border-t border-border/70 text-[12.5px] transition-colors hover:bg-muted/40"
                    >
                      <td className="max-w-0 px-2 py-2">
                        <div className="truncate text-foreground">{s.title}</div>
                        <div className="font-mono text-[10.5px] text-muted-foreground">{sourceLabel(s)}</div>
                      </td>
                      <td className="px-2 py-2">
                        <StreamStatus s={s} />
                      </td>
                      <td className="px-2 py-2">
                        <div className="flex items-center gap-2">
                          <span className="w-8 shrink-0 text-right font-mono text-[12px] tabular-nums text-foreground">
                            {isActive(s) || s.status === "done" ? Math.round(s.tok_s) : "—"}
                          </span>
                          <RateBar value={s.tok_s} max={maxRate} />
                        </div>
                      </td>
                      <td className="px-2 py-2 text-right font-mono tabular-nums text-foreground/90">{formatNumber(s.tokens)}</td>
                      <td className="px-2 py-2 text-right font-mono tabular-nums text-muted-foreground">
                        {s.ttft_ms != null ? `${Math.round(s.ttft_ms)}ms` : "—"}
                      </td>
                      <td className="px-2 py-2 text-right font-mono tabular-nums text-success">
                        {s.cache_hit_pct != null ? `${s.cache_hit_pct}%` : <span className="text-muted-foreground">—</span>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>

        {/* Compute */}
        <Panel className="lg:col-span-4">
          <PanelHeader
            title="Compute"
            icon={Wallet}
            meta={colab.updated_at ? `checked ${formatClock(colab.updated_at)}` : undefined}
          />
          <div className="flex flex-1 flex-col gap-4 px-4 pt-1 pb-4">
            <div className="flex items-end justify-between">
              <div>
                <div className="flex items-baseline gap-1">
                  <span className="font-mono text-3xl font-medium tracking-[-0.03em] tabular-nums text-foreground">
                    {colab.balance_cu != null ? colab.balance_cu.toFixed(2) : "—"}
                  </span>
                  <span className="font-mono text-xs text-muted-foreground">CU</span>
                </div>
              </div>
              <span className={cn("inline-flex items-center gap-1.5 font-mono text-[12px] tabular-nums", rateActive ? "text-warning" : "text-muted-foreground")}>
                <StatusDot tone={rateActive ? "warning" : "muted"} pulse={rateActive} />
                {colab.usage_rate || "—"}
              </span>
            </div>
            <div className="space-y-2.5">
              {[
                ["G4", colab.g4_hours, "12.35 CU/h"],
                ["H100", colab.h100_hours, "18.05 CU/h"],
              ].map(([gpu, hrs, rate]) => (
                <div key={String(gpu)}>
                  <div className="mb-1 flex justify-between font-mono text-[11px] tabular-nums">
                    <span className="text-foreground">{gpu} <span className="text-muted-foreground">· {rate}</span></span>
                    <span className="text-muted-foreground">≈{hrs ?? "—"}h left</span>
                  </div>
                  <Meter max={24} segments={[{ value: Number(hrs ?? 0), tone: gpu === "G4" ? "brand" : "muted" }]} />
                </div>
              ))}
            </div>
            <div className="mt-auto border-t border-border pt-3">
              <div className="mb-2 font-mono text-[10px] uppercase tracking-[0.08em] text-muted-foreground">
                Active VMs ({colab.sessions.length})
              </div>
              {colab.sessions.length === 0 ? (
                <p className="text-xs text-muted-foreground">No billable VMs running.</p>
              ) : (
                colab.sessions.map((s) => (
                  <div key={s.name} className="flex items-center justify-between gap-2 py-1">
                    <span className="flex min-w-0 items-center gap-2 font-mono text-[12px]">
                      <StatusDot tone="success" pulse />
                      <span className="text-foreground">{s.gpu}</span>
                      <span className="truncate text-muted-foreground">{s.name}</span>
                    </span>
                    {confirmStop === s.name ? (
                      <span className="flex items-center gap-1">
                        <Button size="xs" variant="destructive" onClick={() => { setConfirmStop(null); void actions.stopVm(s.name); }}>
                          Confirm stop
                        </Button>
                        <Button size="xs" variant="ghost" onClick={() => setConfirmStop(null)}>Cancel</Button>
                      </span>
                    ) : (
                      <span className="flex items-center gap-1">
                        <Button size="xs" variant="ghost" aria-label={`Reconnect tunnel to ${s.name}`} disabled={busy !== null || Boolean(job?.running)} onClick={() => void actions.reconnect(s.name)}>
                          <Cable className="h-3 w-3" />
                        </Button>
                        <Button size="xs" variant="ghost" className="text-destructive hover:text-destructive" disabled={busy !== null || Boolean(job?.running)} onClick={() => setConfirmStop(s.name)}>
                          <Power className="h-3 w-3" /> Stop
                        </Button>
                      </span>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        </Panel>

        {/* Activity */}
        <Panel className="lg:col-span-8">
          <PanelHeader
            title="Recent activity"
            icon={TerminalSquare}
            actions={
              <Button size="xs" variant="ghost" onClick={onToggleConsole}>
                Open console <ArrowUpRight className="h-3 w-3" />
              </Button>
            }
          />
          <ol className="px-4 pb-3 font-mono text-[11.5px]">
            {recentLogs.length === 0 && <li className="py-6 text-center text-muted-foreground">No log lines yet</li>}
            {recentLogs.map((l) => (
              <li key={l.id} className="flex gap-3 border-t border-border/60 py-1.5 first:border-t-0">
                <span className="shrink-0 tabular-nums text-muted-foreground/80">{formatClock(l.ts)}</span>
                <span
                  className={cn(
                    "w-16 shrink-0 truncate",
                    l.level === "error" ? "text-destructive" : l.level === "warning" ? "text-warning" : l.level === "success" ? "text-success" : "text-muted-foreground"
                  )}
                >
                  {l.source}
                </span>
                <span className="min-w-0 truncate text-foreground/85">{l.message}</span>
              </li>
            ))}
          </ol>
        </Panel>

        {/* Quick actions */}
        <Panel className="lg:col-span-4">
          <PanelHeader title="Quick actions" icon={Play} />
          <div className="flex flex-1 flex-col gap-2 px-4 pb-4">
            {defaultModel && (
              <div className="rounded-md border border-border bg-background/40 p-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-[11px] text-muted-foreground">Default model</div>
                    <div className="truncate text-[13px] font-medium text-foreground">{defaultModel.shortTitle}</div>
                  </div>
                  {overview.saved_models.includes(defaultModel.id) && (
                    <span className="font-mono text-[10px] text-success">preset saved</span>
                  )}
                </div>
                <div className="mt-2.5 flex gap-1.5">
                  <Button size="sm" variant="primary" className="flex-1" disabled={busy !== null || Boolean(job?.running)} onClick={() => void actions.launch(defaultModel.id)}>
                    <Play className="h-3 w-3" /> Launch
                  </Button>
                  <Button size="sm" variant="outline" disabled={busy !== null || Boolean(job?.running)} onClick={() => void actions.launch(defaultModel.id, true)}>
                    <Terminal className="h-3 w-3" /> Dry-run
                  </Button>
                </div>
              </div>
            )}
            <button
              type="button"
              disabled={searching || busy !== null || !colab.cli_available}
              onClick={() => void actions.allocate(effective_global.gpu_order.includes(" ") ? "auto" : "G4", effective_global.session)}
              className="flex cursor-pointer items-center justify-between rounded-md border border-border px-3 py-2.5 text-left transition-colors hover:border-border-strong hover:bg-muted/30 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <span className="flex items-center gap-2.5">
                <Radar className={cn("h-4 w-4 text-muted-foreground", searching && "animate-spin text-warning")} />
                <span>
                  <span className="block text-[13px] text-foreground">{searching ? "Searching for GPU…" : "Allocate GPU machine"}</span>
                  <span className="block font-mono text-[10.5px] text-muted-foreground">{effective_global.gpu_order.trim().replace(/\s+/g, " → ")} · {effective_global.session}</span>
                </span>
              </span>
              <ArrowUpRight className="h-3.5 w-3.5 text-muted-foreground" />
            </button>
            <button
              type="button"
              disabled={!server.online || overview.burst_running || busy !== null}
              onClick={() => void actions.burst(8, 256)}
              className="flex cursor-pointer items-center justify-between rounded-md border border-border px-3 py-2.5 text-left transition-colors hover:border-border-strong hover:bg-muted/30 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <span className="flex items-center gap-2.5">
                <Flame className="h-4 w-4 text-muted-foreground" />
                <span>
                  <span className="block text-[13px] text-foreground">{overview.burst_running ? "Burst running…" : "Benchmark 8× burst"}</span>
                  <span className="block font-mono text-[10.5px] text-muted-foreground">
                    {overview.last_burst ? `last: ${overview.last_burst.aggregate_tok_s} tok/s · p50 ${overview.last_burst.median_ttft_ms}ms` : "256 tok · shared prefix"}
                  </span>
                </span>
              </span>
              <ArrowUpRight className="h-3.5 w-3.5 text-muted-foreground" />
            </button>
          </div>
        </Panel>
      </Surface>
    </div>
  );
}
