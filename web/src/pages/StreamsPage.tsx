import * as React from "react";
import { Activity, Flame, LayoutGrid, Play, Rows3, Square, Trash2, Zap } from "lucide-react";
import type { Dashboard } from "@/hooks/useDashboard";
import type { RouteKey } from "@/components/shell/Sidebar";
import { cn, formatNumber } from "@/lib/utils";
import { Button, Input } from "@/components/ui/primitives";
import { EmptyState, Panel, Segmented, Surface } from "@/components/ui/kit";
import { Sparkline } from "@/components/ui/Sparkline";
import { StreamTile } from "@/components/streams/StreamTile";
import { isActive, RateBar, sourceLabel, StreamStatus } from "@/components/streams/streamUtils";

type Filter = "all" | "active" | "done" | "client" | "burst";

export function StreamsPage({
  dash,
  onNavigate,
  onOpenStream,
}: {
  dash: Dashboard;
  onNavigate: (r: RouteKey) => void;
  onOpenStream: (id: string) => void;
}) {
  const { overview, actions, busy } = dash;
  const [count, setCount] = React.useState(8);
  const [maxTokens, setMaxTokens] = React.useState(256);
  const [prompt, setPrompt] = React.useState("");
  const [filter, setFilter] = React.useState<Filter>("all");
  const [view, setView] = React.useState<"grid" | "table">("grid");

  const all = overview?.streams.streams ?? [];
  const visible = React.useMemo(
    () =>
      all.filter((s) => {
        if (filter === "active") return isActive(s);
        if (filter === "done") return s.status === "done" || s.status === "error";
        if (filter === "client") return s.source === "client";
        if (filter === "burst") return s.source === "burst";
        return true;
      }),
    [all, filter]
  );
  if (!overview) return null;
  const { streams, server, proxy, burst_running: burstRunning, last_burst: lb } = overview;
  const maxRate = Math.max(1, ...visible.map((s) => s.peak_tok_s));

  return (
    <div className="space-y-4">
      {/* KPI strip */}
      <Surface className="grid-cols-2 lg:grid-cols-5">
        <Panel className="col-span-2 flex-row items-center justify-between gap-4 px-4 py-3">
          <div>
            <div className="text-[11px] text-muted-foreground">Aggregate</div>
            <div className="mt-0.5 flex items-baseline gap-1.5">
              <span className="font-mono text-3xl font-medium tracking-[-0.03em] tabular-nums text-foreground">{formatNumber(streams.aggregate_tok_s)}</span>
              <span className="font-mono text-[11px] text-muted-foreground">tok/s</span>
            </div>
          </div>
          <Sparkline points={streams.sparkline} width={160} height={40} className="hidden sm:block" />
        </Panel>
        {[
          ["Active", `${streams.active_streams}`, `of ${formatNumber(streams.total_streams)} total`],
          ["Peak", formatNumber(streams.aggregate_peak_tok_s), "tok/s aggregate"],
          ["Cache hit", streams.avg_cache_hit_pct != null ? `${streams.avg_cache_hit_pct}%` : "—", `${formatNumber(streams.session_tokens)} session tok`],
        ].map(([k, v, sub]) => (
          <Panel key={k} className="px-4 py-3">
            <div className="text-[11px] text-muted-foreground">{k}</div>
            <div className="mt-0.5 font-mono text-2xl font-medium tracking-[-0.02em] tabular-nums text-foreground">{v}</div>
            <div className="font-mono text-[10.5px] text-muted-foreground">{sub}</div>
          </Panel>
        ))}
      </Surface>

      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-card p-1.5 pl-3">
          <span className="inline-flex items-center gap-1.5 text-[12px] font-medium text-foreground">
            <Flame className="h-3.5 w-3.5 text-muted-foreground" /> Burst
          </span>
          <Segmented
            size="xs"
            value={count}
            onChange={setCount}
            disabled={burstRunning}
            aria-label="Concurrent streams"
            options={[1, 4, 8, 16, 32].map((n) => ({ value: n, label: `${n}×` }))}
          />
          <Segmented
            size="xs"
            value={maxTokens}
            onChange={setMaxTokens}
            disabled={burstRunning}
            aria-label="Max tokens"
            options={[128, 256, 512, 1024].map((n) => ({ value: n, label: n }))}
          />
          <Input
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            disabled={burstRunning}
            placeholder="Prompt (blank = diverse set)"
            className="h-7 w-52 text-[11.5px]"
          />
          {burstRunning ? (
            <Button size="sm" variant="destructive" onClick={() => void actions.cancelBurst()}>
              <Square className="h-3 w-3" /> Stop
            </Button>
          ) : (
            <Button size="sm" variant="primary" disabled={!server.online || busy !== null} onClick={() => void actions.burst(count, maxTokens, prompt)}>
              <Play className="h-3 w-3" /> Run {count}×
            </Button>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          <Segmented
            size="xs"
            value={filter}
            onChange={setFilter}
            aria-label="Filter streams"
            options={[
              { value: "all", label: `All ${all.length}` },
              { value: "active", label: "Live" },
              { value: "done", label: "Done" },
              { value: "client", label: "Client" },
              { value: "burst", label: "Burst" },
            ]}
          />
          <Segmented
            size="xs"
            value={view}
            onChange={setView}
            aria-label="View"
            options={[
              { value: "grid", label: <LayoutGrid className="h-3 w-3" aria-label="Grid" /> },
              { value: "table", label: <Rows3 className="h-3 w-3" aria-label="Table" /> },
            ]}
          />
          <Button size="xs" variant="ghost" disabled={streams.total_streams === 0} onClick={() => void actions.clearStreams()} title="Clear finished streams">
            <Trash2 className="h-3.5 w-3.5" />
          </Button>
        </div>
      </div>

      {lb && (
        <div className="flex flex-wrap items-center gap-x-5 gap-y-1 rounded-md border border-border bg-card/60 px-3 py-2 font-mono text-[11px] tabular-nums text-muted-foreground">
          <span className="inline-flex items-center gap-1.5 text-foreground">
            <Zap className="h-3 w-3 text-accent-brand" /> Last burst {lb.ok_count}/{lb.total_count} ok
          </span>
          <span><b className="font-medium text-foreground">{lb.aggregate_tok_s}</b> tok/s agg</span>
          <span><b className="font-medium text-foreground">{lb.avg_stream_tok_s}</b> /stream</span>
          {lb.median_ttft_ms != null && <span>ttft p50 <b className="font-medium text-foreground">{lb.median_ttft_ms}ms</b> · p95 {lb.p95_ttft_ms}ms</span>}
          {lb.cache_hit_pct != null && <span className="text-success">{lb.cache_hit_pct}% cache</span>}
          <span className="ml-auto">wall {lb.wall_s}s</span>
        </div>
      )}

      {visible.length === 0 ? (
        <div className="rounded-lg border border-dashed border-border bg-card/40">
          <EmptyState
            icon={Activity}
            title={server.online ? "Waiting for requests" : "No model server online"}
            action={
              server.online ? (
                <Button size="sm" variant="primary" onClick={() => void actions.burst(count, maxTokens, prompt)}>
                  <Play className="h-3.5 w-3.5" /> Run {count}-stream burst
                </Button>
              ) : (
                <Button size="sm" variant="primary" onClick={() => onNavigate("models")}>Launch a model</Button>
              )
            }
          >
            {server.online ? (
              <>
                Requests sent to <code className="font-mono text-foreground">http://127.0.0.1:{proxy.tap_port}/v1</code> by pi, Claude Code, Codex or any OpenAI SDK stream here automatically.
              </>
            ) : (
              "Launch a model or reconnect an active Colab tunnel to start streaming."
            )}
          </EmptyState>
        </div>
      ) : view === "grid" ? (
        <Surface
          className={cn(
            visible.length === 1 ? "grid-cols-1" : visible.length === 2 ? "lg:grid-cols-2" : "md:grid-cols-2 xl:grid-cols-3",
            visible.length > 6 && "2xl:grid-cols-4"
          )}
        >
          {visible.map((s) => (
            <StreamTile key={s.id} stream={s} dense={visible.length > 4} onOpen={() => onOpenStream(s.id)} />
          ))}
        </Surface>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-border bg-card">
          <table className="w-full min-w-[760px] text-left">
            <thead className="border-b border-border bg-sidebar/50">
              <tr className="font-mono text-[10px] uppercase tracking-[0.08em] text-muted-foreground">
                <th className="px-4 py-2.5 font-medium">Request</th>
                <th className="px-3 py-2.5 font-medium">Source</th>
                <th className="px-3 py-2.5 font-medium">Status</th>
                <th className="w-44 px-3 py-2.5 font-medium">tok/s</th>
                <th className="px-3 py-2.5 text-right font-medium">Tokens</th>
                <th className="px-3 py-2.5 text-right font-medium">TTFT</th>
                <th className="px-3 py-2.5 text-right font-medium">Cache</th>
                <th className="px-4 py-2.5 text-right font-medium">Duration</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((s) => (
                <tr key={s.id} onClick={() => onOpenStream(s.id)} className="cursor-pointer border-t border-border/60 text-[12.5px] transition-colors first:border-t-0 hover:bg-muted/40">
                  <td className="max-w-0 px-4 py-2.5"><div className="truncate text-foreground">{s.title}</div></td>
                  <td className="px-3 py-2.5 font-mono text-[11px] text-muted-foreground">{sourceLabel(s)}</td>
                  <td className="px-3 py-2.5"><StreamStatus s={s} /></td>
                  <td className="px-3 py-2.5">
                    <div className="flex items-center gap-2">
                      <span className="w-8 shrink-0 text-right font-mono tabular-nums text-foreground">{s.status === "prefill" ? "—" : Math.round(s.tok_s)}</span>
                      <RateBar value={s.tok_s} max={maxRate} />
                    </div>
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono tabular-nums">{formatNumber(s.tokens)}</td>
                  <td className="px-3 py-2.5 text-right font-mono tabular-nums text-muted-foreground">{s.ttft_ms != null ? `${Math.round(s.ttft_ms)}ms` : "—"}</td>
                  <td className="px-3 py-2.5 text-right font-mono tabular-nums text-success">{s.cache_hit_pct != null ? `${s.cache_hit_pct}%` : <span className="text-muted-foreground">—</span>}</td>
                  <td className="px-4 py-2.5 text-right font-mono tabular-nums text-muted-foreground">{s.duration_s.toFixed(1)}s</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
