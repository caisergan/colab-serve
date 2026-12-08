import * as React from "react";
import { Cable, PieChart, Power, RotateCcw, Wallet } from "lucide-react";
import type { Dashboard } from "@/hooks/useDashboard";
import type { ModelCatalogItem, ModelUsageStats, UsageBucket } from "@/types";
import { cn, formatClock, formatCompact, formatNumber } from "@/lib/utils";
import { Button } from "@/components/ui/primitives";
import { Meter, Panel, PanelHeader, Segmented, StatusDot } from "@/components/ui/kit";
import { RingChart, type RingSegment } from "@/components/ui/RingChart";

type PanelView = "compute" | "tokens";
type UsageScope = "all" | "session";
type TokenKind = "in" | "cached" | "out";

const VIEW_STORAGE_KEY = "colab-serve-compute-panel-view";
const SCOPE_STORAGE_KEY = "colab-serve-usage-scope";

const CHART_COLORS = [
  "var(--chart-1)",
  "var(--chart-2)",
  "var(--chart-3)",
  "var(--chart-4)",
  "var(--chart-5)",
] as const;

const EMPTY_BUCKET: UsageBucket = {
  started_at: 0,
  updated_at: null,
  requests: 0,
  input_tokens: 0,
  cached_tokens: 0,
  output_tokens: 0,
  total_tokens: 0,
  cache_hit_pct: null,
  models: [],
};

function readSessionPref<T extends string>(key: string, valid: readonly T[], fallback: T): T {
  try {
    const v = sessionStorage.getItem(key) as T | null;
    if (v && valid.includes(v)) return v;
  } catch {
    // ignore
  }
  return fallback;
}

function writeSessionPref(key: string, value: string) {
  try {
    sessionStorage.setItem(key, value);
  } catch {
    // ignore
  }
}

function formatShare(part: number, total: number): string {
  if (total <= 0 || part <= 0) return "0%";
  const pct = (part / total) * 100;
  if (pct < 0.1) return "<0.1%";
  if (pct < 10) return `${pct.toFixed(1)}%`;
  return `${Math.round(pct)}%`;
}

function formatModelLabel(rawModel: string, catalog: ModelCatalogItem[]): string {
  const clean = (rawModel || "").trim();
  if (!clean || clean === "unknown") return "Unknown model";
  const low = clean.toLowerCase();

  for (const item of catalog) {
    const idLow = item.id.toLowerCase();
    const repoBase = item.repo.split("/").pop()?.toLowerCase().replace(/\*+/g, "") ?? "";
    if (low === idLow || (repoBase && low.includes(repoBase))) {
      return item.shortTitle;
    }
  }
  if (low.includes("qwen4") && low.includes("nvfp4")) return "Qwen4 NVFP4";
  if (low.includes("qwen4") && low.includes("gguf")) return "Qwen4 GGUF";
  if (low.includes("glm-5.3") || low.includes("glm53")) return "GLM-5.3 321B";
  if (low.includes("deepseek-v4.1") || low.includes("ds41")) return "DeepSeek-V4.1";

  const withoutOrg = clean.includes("/") ? clean.slice(clean.lastIndexOf("/") + 1) : clean;
  return withoutOrg || clean;
}

interface DisplayModelRow {
  id: string;
  label: string;
  rawModel: string;
  color: string;
  stats: ModelUsageStats;
  sharePct: number;
}

export function ComputeUsagePanel({ dash }: { dash: Dashboard }) {
  const { overview, actions, busy } = dash;

  const [view, setViewState] = React.useState<PanelView>(() =>
    readSessionPref(VIEW_STORAGE_KEY, ["compute", "tokens"] as const, "compute")
  );
  const [scope, setScopeState] = React.useState<UsageScope>(() =>
    readSessionPref(SCOPE_STORAGE_KEY, ["all", "session"] as const, "all")
  );
  const [confirmStop, setConfirmStop] = React.useState<string | null>(null);
  const [confirmReset, setConfirmReset] = React.useState(false);
  const [hoveredModel, setHoveredModel] = React.useState<number | null>(null);
  const [hoveredToken, setHoveredToken] = React.useState<TokenKind | null>(null);

  const setView = React.useCallback((next: PanelView) => {
    setViewState(next);
    setConfirmReset(false);
    setHoveredModel(null);
    setHoveredToken(null);
    writeSessionPref(VIEW_STORAGE_KEY, next);
  }, []);

  const setScope = React.useCallback((next: UsageScope) => {
    setScopeState(next);
    setConfirmReset(false);
    setHoveredModel(null);
    writeSessionPref(SCOPE_STORAGE_KEY, next);
  }, []);

  const usage = overview?.usage;
  const bucket: UsageBucket = usage ? (scope === "all" ? usage.all_time : usage.session) : EMPTY_BUCKET;
  const catalog = overview?.catalog ?? [];

  // Build top-4 models + optional "Other" roll-up so the ring & legend stay crisp.
  const modelRows = React.useMemo<DisplayModelRow[]>(() => {
    const models = bucket.models.filter((m) => m.total_tokens > 0 || m.requests > 0);
    if (models.length === 0) return [];
    const total = Math.max(1, bucket.total_tokens);
    const maxNamed = models.length > 5 ? 4 : models.length;
    const head = models.slice(0, maxNamed);
    const tail = models.slice(maxNamed);

    const rows: DisplayModelRow[] = head.map((m, idx) => ({
      id: m.model,
      label: formatModelLabel(m.model, catalog),
      rawModel: m.model,
      color: CHART_COLORS[idx % CHART_COLORS.length],
      stats: m,
      sharePct: (m.total_tokens / total) * 100,
    }));

    if (tail.length > 0) {
      const aggIn = tail.reduce((s, m) => s + m.input_tokens, 0);
      const aggCd = tail.reduce((s, m) => s + m.cached_tokens, 0);
      const aggOut = tail.reduce((s, m) => s + m.output_tokens, 0);
      const aggReq = tail.reduce((s, m) => s + m.requests, 0);
      const aggTot = aggIn + aggCd + aggOut;
      const aggPrompt = aggIn + aggCd;
      rows.push({
        id: "__other__",
        label: `Other (+${tail.length})`,
        rawModel: tail.map((m) => m.model).join(", "),
        color: CHART_COLORS[4],
        stats: {
          model: "__other__",
          requests: aggReq,
          input_tokens: aggIn,
          cached_tokens: aggCd,
          output_tokens: aggOut,
          total_tokens: aggTot,
          cache_hit_pct: aggPrompt > 0 ? Math.round((aggCd / aggPrompt) * 1000) / 10 : null,
          last_used_at: tail[0]?.last_used_at ?? null,
        },
        sharePct: (aggTot / total) * 100,
      });
    }

    return rows;
  }, [bucket.models, bucket.total_tokens, catalog]);

  const ringSegments = React.useMemo<RingSegment[]>(
    () =>
      modelRows.map((r) => ({
        id: r.id,
        label: r.label,
        value: r.stats.total_tokens,
        color: r.color,
      })),
    [modelRows]
  );

  // Clamp hovered index if the list shrinks (e.g. after reset or scope toggle)
  const activeIdx = hoveredModel !== null && hoveredModel < modelRows.length ? hoveredModel : null;
  const activeModel = activeIdx !== null ? modelRows[activeIdx] : null;

  if (!overview) return null;

  const { colab, job, proxy } = overview;
  const rateActive = Boolean(colab.usage_rate && !/^0(\.0+)?\/hr$/i.test(colab.usage_rate.trim()));
  const hasUsageData = bucket.total_tokens > 0 || bucket.requests > 0;
  const hasAllTimeData = (usage?.all_time.total_tokens ?? 0) > 0;

  const tokenParts: Array<{
    key: TokenKind;
    label: string;
    value: number;
    swatchClass: string;
    barColor: string;
    hint: string;
  }> = [
    {
      key: "in",
      label: "In",
      value: bucket.input_tokens,
      swatchClass: "bg-token-in",
      barColor: "var(--token-in)",
      hint: "Uncached prompt tokens",
    },
    {
      key: "cached",
      label: "Cached",
      value: bucket.cached_tokens,
      swatchClass: "bg-token-cached",
      barColor: "var(--token-cached)",
      hint: "Prefix & KV cache hits",
    },
    {
      key: "out",
      label: "Out",
      value: bucket.output_tokens,
      swatchClass: "bg-token-out",
      barColor: "var(--token-out)",
      hint: "Generated output tokens",
    },
  ];

  const ringCenterValue = activeModel
    ? formatShare(activeModel.stats.total_tokens, bucket.total_tokens)
    : bucket.total_tokens > 0
      ? formatCompact(bucket.total_tokens)
      : "0";

  const ringCenterLabel = activeModel
    ? formatCompact(activeModel.stats.total_tokens)
    : modelRows.length > 0
      ? `${bucket.models.length} ${bucket.models.length === 1 ? "model" : "models"}`
      : "tokens";

  return (
    <Panel className="lg:col-span-4">
      <PanelHeader
        title={view === "compute" ? "Compute" : "Tokens"}
        icon={view === "compute" ? Wallet : PieChart}
        meta={
          view === "compute"
            ? colab.updated_at
              ? `checked ${formatClock(colab.updated_at)}`
              : undefined
            : scope === "all"
              ? "all-time"
              : "session"
        }
        actions={
          <Segmented
            size="xs"
            value={view}
            onChange={setView}
            aria-label="Compute panel view"
            options={[
              { value: "compute", label: "Compute" },
              { value: "tokens", label: "Tokens" },
            ]}
          />
        }
      />

      {view === "compute" ? (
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
            <span
              className={cn(
                "inline-flex items-center gap-1.5 font-mono text-[12px] tabular-nums",
                rateActive ? "text-warning" : "text-muted-foreground"
              )}
            >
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
                  <span className="text-foreground">
                    {gpu} <span className="text-muted-foreground">· {rate}</span>
                  </span>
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
                      <Button
                        size="xs"
                        variant="destructive"
                        onClick={() => {
                          setConfirmStop(null);
                          void actions.stopVm(s.name);
                        }}
                      >
                        Confirm stop
                      </Button>
                      <Button size="xs" variant="ghost" onClick={() => setConfirmStop(null)}>
                        Cancel
                      </Button>
                    </span>
                  ) : (
                    <span className="flex items-center gap-1">
                      <Button
                        size="xs"
                        variant="ghost"
                        aria-label={`Reconnect tunnel to ${s.name}`}
                        disabled={busy !== null || Boolean(job?.running)}
                        onClick={() => void actions.reconnect(s.name)}
                      >
                        <Cable className="h-3 w-3" />
                      </Button>
                      <Button
                        size="xs"
                        variant="ghost"
                        className="text-destructive hover:text-destructive"
                        disabled={busy !== null || Boolean(job?.running)}
                        onClick={() => setConfirmStop(s.name)}
                      >
                        <Power className="h-3 w-3" /> Stop
                      </Button>
                    </span>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      ) : (
        <div className="flex flex-1 flex-col gap-3.5 px-4 pt-1 pb-4">
          {/* Served total + scope & reset */}
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div
                className="flex items-baseline gap-1.5"
                title={hasUsageData ? `${formatNumber(bucket.total_tokens)} tokens served` : "No tokens served yet"}
              >
                <span className="font-mono text-3xl font-medium tracking-[-0.03em] tabular-nums text-foreground">
                  {bucket.total_tokens > 0 ? formatCompact(bucket.total_tokens) : "0"}
                </span>
                <span className="font-mono text-xs text-muted-foreground">tok</span>
              </div>
              <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 font-mono text-[10.5px] tabular-nums text-muted-foreground">
                <span>
                  {formatNumber(bucket.requests)} {bucket.requests === 1 ? "req" : "reqs"}
                </span>
                {bucket.cache_hit_pct != null && (
                  <>
                    <span aria-hidden className="text-border-strong">
                      ·
                    </span>
                    <span className="text-success">{bucket.cache_hit_pct}% cache</span>
                  </>
                )}
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-1 pt-0.5">
              {confirmReset ? (
                <div className="flex items-center gap-1">
                  <Button
                    size="xs"
                    variant="destructive"
                    disabled={busy !== null}
                    onClick={() => {
                      setConfirmReset(false);
                      void actions.resetUsage(scope);
                    }}
                  >
                    Reset {scope === "all" ? "all" : "session"}
                  </Button>
                  <Button size="xs" variant="ghost" onClick={() => setConfirmReset(false)}>
                    Cancel
                  </Button>
                </div>
              ) : (
                <>
                  <div
                    role="radiogroup"
                    aria-label="Usage timeframe"
                    className="inline-flex items-center rounded-md border border-border bg-muted/65 p-0.5"
                  >
                    {(
                      [
                        { value: "all", label: "All" },
                        { value: "session", label: "Session" },
                      ] as const
                    ).map((opt) => {
                      const active = scope === opt.value;
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          role="radio"
                          aria-checked={active}
                          onClick={() => setScope(opt.value)}
                          className={cn(
                            "h-5 cursor-pointer rounded-[calc(var(--radius-md)-2px)] px-1.5 font-mono text-[10.5px] transition-colors duration-150",
                            active
                              ? "bg-card font-semibold text-foreground shadow-[0_1px_2px_rgba(0,0,0,0.12)] ring-1 ring-border"
                              : "text-muted-foreground hover:text-foreground"
                          )}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                  <Button
                    size="icon"
                    variant="ghost"
                    className="h-6 w-6"
                    disabled={!hasUsageData || busy !== null}
                    onClick={() => setConfirmReset(true)}
                    aria-label={`Reset ${scope === "all" ? "all-time" : "session"} token stats`}
                    title={`Reset ${scope === "all" ? "all-time" : "session"} counters`}
                  >
                    <RotateCcw className="h-3 w-3" />
                  </Button>
                </>
              )}
            </div>
          </div>

          {/* In / Cached / Out breakdown */}
          <div>
            <div
              className="flex h-1.5 w-full gap-0.5 overflow-hidden rounded-[2px] bg-muted"
              role="img"
              aria-label={`Token breakdown: ${formatNumber(bucket.input_tokens)} in, ${formatNumber(bucket.cached_tokens)} cached, ${formatNumber(bucket.output_tokens)} out`}
            >
              {tokenParts.map((part) => {
                if (part.value <= 0 || bucket.total_tokens <= 0) return null;
                const pct = (part.value / bucket.total_tokens) * 100;
                const dimmed = hoveredToken !== null && hoveredToken !== part.key;
                return (
                  <div
                    key={part.key}
                    title={`${part.label}: ${formatNumber(part.value)} (${formatShare(part.value, bucket.total_tokens)})`}
                    onMouseEnter={() => setHoveredToken(part.key)}
                    onMouseLeave={() => setHoveredToken(null)}
                    className="h-full cursor-default transition-[width,opacity] duration-300 ease-out first:rounded-l-[2px] last:rounded-r-[2px]"
                    style={{
                      width: `${pct}%`,
                      minWidth: "4px",
                      backgroundColor: part.barColor,
                      opacity: dimmed ? 0.28 : 1,
                    }}
                  />
                );
              })}
            </div>

            <dl className="mt-2.5 grid grid-cols-3 gap-1.5">
              {tokenParts.map((part) => {
                const isHover = hoveredToken === part.key;
                const isDimmed = hoveredToken !== null && !isHover;
                return (
                  <div
                    key={part.key}
                    title={`${part.hint}: ${formatNumber(part.value)} tokens`}
                    onMouseEnter={() => setHoveredToken(part.key)}
                    onMouseLeave={() => setHoveredToken(null)}
                    className={cn(
                      "rounded-sm px-1.5 py-1 transition-[background-color,opacity] duration-150",
                      isHover && "bg-muted/50",
                      isDimmed && "opacity-55"
                    )}
                  >
                    <dt className="flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.06em] text-muted-foreground">
                      <span className={cn("h-2 w-2 shrink-0 rounded-[2px]", part.swatchClass)} aria-hidden />
                      {part.label}
                    </dt>
                    <dd className="mt-0.5 flex items-baseline justify-between gap-1 font-mono tabular-nums">
                      <span className="text-[12.5px] font-medium text-foreground">
                        {part.value > 0 ? formatCompact(part.value) : "0"}
                      </span>
                      <span className="text-[10px] text-muted-foreground">
                        {formatShare(part.value, bucket.total_tokens)}
                      </span>
                    </dd>
                  </div>
                );
              })}
            </dl>
          </div>

          {/* Model usage ring chart & interactive legend */}
          <div className="mt-auto border-t border-border pt-3">
            <div className="mb-2.5 flex items-center justify-between gap-2">
              <span className="font-mono text-[10px] uppercase tracking-[0.08em] text-muted-foreground">
                Model usage
              </span>
              {activeModel ? (
                <span className="truncate font-mono text-[10.5px] tabular-nums text-muted-foreground">
                  {formatNumber(activeModel.stats.requests)} {activeModel.stats.requests === 1 ? "req" : "reqs"}
                  {activeModel.stats.cache_hit_pct != null && (
                    <>
                      {" · "}
                      <span className="text-success">{activeModel.stats.cache_hit_pct}% cache</span>
                    </>
                  )}
                </span>
              ) : (
                <span className="font-mono text-[10.5px] tabular-nums text-muted-foreground">
                  {bucket.models.length} {bucket.models.length === 1 ? "model" : "models"}
                </span>
              )}
            </div>

            <div className="flex items-center gap-4">
              <RingChart
                size={112}
                thickness={13}
                segments={ringSegments}
                activeIndex={activeIdx}
                onActiveChange={setHoveredModel}
                centerValue={ringCenterValue}
                centerLabel={ringCenterLabel}
                ariaLabel={`Model token usage distribution across ${bucket.models.length} models`}
              />

              {modelRows.length === 0 ? (
                <div className="min-w-0 flex-1 space-y-1.5 text-xs leading-relaxed text-muted-foreground">
                  {scope === "session" && hasAllTimeData ? (
                    <>
                      <p>No client requests this session.</p>
                      <button
                        type="button"
                        onClick={() => setScope("all")}
                        className="cursor-pointer font-mono text-[11px] text-accent-brand hover:underline"
                      >
                        View all-time ({formatCompact(usage?.all_time.total_tokens)})
                      </button>
                    </>
                  ) : (
                    <p>
                      Client traffic through <span className="font-mono text-foreground">:{proxy.tap_port}</span> appears
                      here. Burst runs are excluded.
                    </p>
                  )}
                </div>
              ) : (
                <ul className="min-w-0 flex-1 space-y-1" role="list">
                  {modelRows.map((row, idx) => {
                    const isHover = activeIdx === idx;
                    const isDimmed = activeIdx !== null && !isHover;
                    return (
                      <li key={row.id}>
                        <div
                          tabIndex={0}
                          title={`${row.rawModel}\nIn: ${formatNumber(row.stats.input_tokens)} · Cached: ${formatNumber(row.stats.cached_tokens)} · Out: ${formatNumber(row.stats.output_tokens)}`}
                          onMouseEnter={() => setHoveredModel(idx)}
                          onMouseLeave={() => setHoveredModel(null)}
                          onFocus={() => setHoveredModel(idx)}
                          onBlur={() => setHoveredModel(null)}
                          className={cn(
                            "flex cursor-default items-center justify-between gap-2 rounded-sm px-1.5 py-1 outline-none transition-[background-color,opacity] duration-150 focus-visible:ring-1 focus-visible:ring-accent-brand/60",
                            isHover && "bg-muted/60",
                            isDimmed && "opacity-45"
                          )}
                        >
                          <span className="flex min-w-0 items-center gap-2">
                            <span
                              aria-hidden
                              className="h-2 w-2 shrink-0 rounded-[2px]"
                              style={{ backgroundColor: row.color }}
                            />
                            <span className="truncate text-[11.5px] text-foreground">{row.label}</span>
                          </span>
                          <span className="flex shrink-0 items-baseline gap-1.5 font-mono text-[11px] tabular-nums">
                            <span className="text-foreground">{formatCompact(row.stats.total_tokens)}</span>
                            <span className="w-8 text-right text-[10px] text-muted-foreground">
                              {formatShare(row.stats.total_tokens, bucket.total_tokens)}
                            </span>
                          </span>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </div>
        </div>
      )}
    </Panel>
  );
}
