import * as React from "react";
import {
  Activity,
  CheckCircle2,
  Cpu,
  Loader2,
  SlidersHorizontal,
  Square,
  TerminalSquare,
  X,
  XCircle,
} from "lucide-react";
import type {
  AllocatorState,
  BurstResult,
  LogEntry,
  ModelFamily,
  OverviewResponse,
  ProxyInfo,
  RunnerJob,
  ServerTelemetry,
  StreamsSnapshot,
} from "@/types";
import { api } from "@/lib/api";
import {
  applyAppearanceToDom,
  DEFAULT_APPEARANCE,
  loadStoredAppearance,
  resolveIsDark,
  sanitizeAppearance,
  type AppearanceConfig,
} from "@/lib/theme";
import { fireMachineNotification } from "@/lib/notify";
import { cn } from "@/lib/utils";
import { Badge, Button, Skeleton } from "@/components/ui/primitives";
import { LiveLogStream } from "@/components/ui/LiveLogStream";
import { StreamsView } from "@/components/StreamsView";
import { ControlPlaneView } from "@/components/ControlPlaneView";
import { SettingsView } from "@/components/SettingsView";
import { ThemePopover } from "@/components/ThemePopover";

type TabKey = "streams" | "control" | "logs" | "settings";
type SettingsSectionKey = "appearance" | "global" | ModelFamily | "raw";

interface ToastMsg {
  id: number;
  text: string;
  tone: "info" | "success" | "error";
}

function formatElapsedClock(secs: number): string {
  const s = Math.max(0, Math.floor(secs));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}`;
}

export default function App() {
  const [tab, setTab] = React.useState<TabKey>("streams");
  const [settingsSection, setSettingsSection] = React.useState<SettingsSectionKey>("appearance");

  const [appearance, setAppearance] = React.useState<AppearanceConfig>(() => loadStoredAppearance());
  const [isDark, setIsDark] = React.useState<boolean>(() => resolveIsDark(loadStoredAppearance().mode));
  const hydratedUiRef = React.useRef(false);

  const [overview, setOverview] = React.useState<OverviewResponse | null>(null);
  const [logs, setLogs] = React.useState<LogEntry[]>([]);
  const [refreshing, setRefreshing] = React.useState(false);
  const [sseConnected, setSseConnected] = React.useState(false);
  const [toast, setToast] = React.useState<ToastMsg | null>(null);
  const prevAllocStatusRef = React.useRef<AllocatorState["status"]>("idle");

  const notify = React.useCallback((text: string, tone: "info" | "success" | "error" = "info") => {
    const id = Date.now();
    setToast({ id, text, tone });
    setTimeout(() => {
      setToast((cur) => (cur && cur.id === id ? null : cur));
    }, 4000);
  }, []);

  // Apply appearance & react to OS color-scheme changes when mode === "system"
  React.useEffect(() => {
    setIsDark(applyAppearanceToDom(appearance));
    if (appearance.mode !== "system" || typeof window === "undefined" || !window.matchMedia) {
      return;
    }
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => setIsDark(applyAppearanceToDom(appearance));
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, [appearance]);

  const updateAppearance = React.useCallback(
    (patch: Partial<AppearanceConfig>) => {
      setAppearance((prev) => {
        const next = sanitizeAppearance({ ...prev, ...patch });
        setIsDark(applyAppearanceToDom(next));
        void api.saveUiSettings(next).catch(() => {});
        return next;
      });
    },
    []
  );

  const resetAppearance = React.useCallback(() => {
    setAppearance(DEFAULT_APPEARANCE);
    setIsDark(applyAppearanceToDom(DEFAULT_APPEARANCE));
    void api.resetSettings("ui").catch(() => {});
    notify("Reset appearance to Obsidian Dark", "info");
  }, [notify]);

  const fetchOverview = React.useCallback(
    async (force = false) => {
      if (force) setRefreshing(true);
      try {
        const [ov, lg] = await Promise.all([api.getOverview(force), api.getLogs()]);
        setOverview(ov);
        setLogs(lg.logs);
        prevAllocStatusRef.current = ov.allocator?.status ?? "idle";

        // Sync saved UI theme from settings.json on first load if present
        if (!hydratedUiRef.current && ov.ui && Object.keys(ov.ui).length > 0) {
          hydratedUiRef.current = true;
          const merged = sanitizeAppearance(ov.ui);
          setAppearance(merged);
          setIsDark(applyAppearanceToDom(merged));
        } else {
          hydratedUiRef.current = true;
        }
      } catch (err) {
        notify(err instanceof Error ? err.message : "Failed to reach dashboard backend", "error");
      } finally {
        if (force) setRefreshing(false);
      }
    },
    [notify]
  );

  React.useEffect(() => {
    void fetchOverview(false);
  }, [fetchOverview]);

  // Real-time SSE connection
  React.useEffect(() => {
    const es = new EventSource("/api/events");
    es.onopen = () => setSseConnected(true);
    es.onerror = () => setSseConnected(false);

    es.addEventListener("streams_tick", (ev) => {
      try {
        const snap = JSON.parse((ev as MessageEvent).data) as StreamsSnapshot;
        setOverview((prev) => (prev ? { ...prev, streams: snap } : prev));
      } catch {
        // ignore
      }
    });

    es.addEventListener("telemetry_tick", (ev) => {
      try {
        const msg = JSON.parse((ev as MessageEvent).data) as {
          server: ServerTelemetry;
          proxy: ProxyInfo;
          job: RunnerJob | null;
          allocator?: AllocatorState;
          burst_running: boolean;
        };
        setOverview((prev) =>
          prev
            ? {
                ...prev,
                server: msg.server,
                proxy: msg.proxy,
                job: msg.job,
                allocator: msg.allocator ?? prev.allocator,
                burst_running: msg.burst_running,
              }
            : prev
        );
      } catch {
        // ignore
      }
    });

    es.addEventListener("allocate_state", (ev) => {
      try {
        const nextAlloc = JSON.parse((ev as MessageEvent).data) as AllocatorState;
        const prevStatus = prevAllocStatusRef.current;
        prevAllocStatusRef.current = nextAlloc.status;

        setOverview((prev) => (prev ? { ...prev, allocator: nextAlloc } : prev));

        if (prevStatus === "searching" && nextAlloc.status === "found") {
          const gpu = nextAlloc.allocated_gpu || nextAlloc.current_gpu || "GPU";
          const sess = nextAlloc.session || "colab-g4";
          const title = `Colab ${gpu} Machine Found`;
          const body = `Session '${sess}' allocated on cycle #${nextAlloc.cycle}. Ready to launch a model.`;
          fireMachineNotification(title, body, "success");
          notify(`${title} (${sess})`, "success");
          void fetchOverview(true);
        } else if (prevStatus === "searching" && nextAlloc.status === "error") {
          const title = "Colab Machine Allocation Failed";
          const body = nextAlloc.error || nextAlloc.message || "Allocation rejected";
          fireMachineNotification(title, body, "error");
          notify(body, "error");
        }
      } catch {
        // ignore
      }
    });

    es.addEventListener("log_line", (ev) => {
      try {
        const entry = JSON.parse((ev as MessageEvent).data) as LogEntry;
        setLogs((prev) => {
          const next = [...prev, entry];
          return next.length > 800 ? next.slice(next.length - 800) : next;
        });
      } catch {
        // ignore
      }
    });

    es.addEventListener("logs_cleared", () => setLogs([]));

    es.addEventListener("job_state", (ev) => {
      try {
        const job = JSON.parse((ev as MessageEvent).data) as RunnerJob;
        setOverview((prev) => (prev ? { ...prev, job } : prev));
        if (!job.running) {
          void fetchOverview(true);
        }
      } catch {
        // ignore
      }
    });

    es.addEventListener("burst_state", (ev) => {
      try {
        const msg = JSON.parse((ev as MessageEvent).data) as {
          running: boolean;
          result?: BurstResult;
        };
        setOverview((prev) =>
          prev
            ? {
                ...prev,
                burst_running: msg.running,
                last_burst: msg.result ?? prev.last_burst,
              }
            : prev
        );
      } catch {
        // ignore
      }
    });

    return () => {
      es.close();
    };
  }, [fetchOverview, notify]);

  const handleCancelJob = async () => {
    try {
      await api.cancelAction();
      notify("Sent cancel signal to active job", "info");
    } catch (err) {
      notify(err instanceof Error ? err.message : "Cancel failed", "error");
    }
  };

  const handleCancelAllocate = async () => {
    try {
      await api.cancelAllocate();
      notify("Cancelling GPU machine search...", "info");
    } catch (err) {
      notify(err instanceof Error ? err.message : "Cancel failed", "error");
    }
  };

  const handleDismissAllocate = async () => {
    try {
      await api.dismissAllocate();
    } catch {
      // ignore
    }
  };

  const alloc = overview?.allocator;
  const isSearchingMachine = alloc?.status === "searching";

  const navItems: Array<{
    id: TabKey;
    label: string;
    Icon: React.ComponentType<{ className?: string }>;
    pill?: React.ReactNode;
  }> = [
    {
      id: "streams",
      label: "Live Streams",
      Icon: Activity,
      pill:
        overview && overview.streams.active_streams > 0 ? (
          <Badge variant="success" dot="success" pulse>
            {overview.streams.active_streams}
          </Badge>
        ) : undefined,
    },
    {
      id: "control",
      label: "Control Plane",
      Icon: Cpu,
      pill: isSearchingMachine ? (
        <Badge variant="warning" dot="warning" pulse>
          SEARCH
        </Badge>
      ) : overview && overview.colab.sessions.length > 0 ? (
        <Badge variant="brand">{overview.colab.sessions.length} VM</Badge>
      ) : undefined,
    },
    {
      id: "logs",
      label: "Live Logs",
      Icon: TerminalSquare,
      pill: overview?.job?.running ? (
        <Badge variant="warning" dot="warning" pulse>
          RUN
        </Badge>
      ) : undefined,
    },
    {
      id: "settings",
      label: "Settings & Presets",
      Icon: SlidersHorizontal,
      pill:
        overview && overview.saved_models.length > 0 ? (
          <span className="font-mono text-[10px] tabular-nums text-muted-foreground">
            {overview.saved_models.length}
          </span>
        ) : undefined,
    },
  ];

  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground md:flex-row">
      {/* Sidebar Rail */}
      <aside className="flex shrink-0 flex-col border-b border-border bg-sidebar md:sticky md:top-0 md:h-screen md:w-58 md:border-r md:border-b-0">
        {/* Brand + Quick Theme Popover */}
        <div className="flex items-center justify-between gap-2 border-b border-border px-4 py-3.5">
          <div className="flex items-center gap-2">
            <span className="flex h-6 w-6 items-center justify-center rounded-md border border-accent-brand/40 bg-accent-brand/15 font-mono text-xs font-bold text-accent-brand">
              C
            </span>
            <div>
              <div className="font-mono text-xs font-semibold tracking-tight text-foreground">
                colab-serve
              </div>
              <div className="flex items-center gap-1 font-mono text-[10px] text-muted-foreground">
                <span
                  className={cn(
                    "h-1.5 w-1.5 rounded-full",
                    overview?.server.online
                      ? "bg-success"
                      : isSearchingMachine
                        ? "bg-warning animate-pulse"
                        : "bg-muted-foreground/45"
                  )}
                />
                {overview?.server.online
                  ? "model online"
                  : isSearchingMachine
                    ? "searching gpu"
                    : "standby"}
              </div>
            </div>
          </div>

          <ThemePopover
            appearance={appearance}
            isDark={isDark}
            onUpdate={updateAppearance}
            onOpenFullAppearance={() => {
              setSettingsSection("appearance");
              setTab("settings");
            }}
          />
        </div>

        {/* Navigation */}
        <nav className="flex gap-1 overflow-x-auto p-2 md:flex-1 md:flex-col md:overflow-visible">
          {navItems.map(({ id, label, Icon, pill }) => {
            const active = tab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setTab(id)}
                className={cn(
                  "flex items-center justify-between gap-2 rounded-md px-2.5 py-2 text-xs font-medium whitespace-nowrap transition-colors duration-150 cursor-pointer",
                  active
                    ? "bg-card-elevated text-foreground"
                    : "text-muted-foreground hover:bg-muted/50 hover:text-foreground"
                )}
              >
                <span className="flex items-center gap-2">
                  <Icon
                    className={cn(
                      "h-3.5 w-3.5 shrink-0",
                      active ? "text-accent-brand" : "text-muted-foreground"
                    )}
                  />
                  {label}
                </span>
                {pill}
              </button>
            );
          })}
        </nav>

        {/* Sidebar Footer Status */}
        <div className="hidden space-y-2.5 border-t border-border p-3 md:block">
          {isSearchingMachine && alloc && (
            <div className="rounded-md border border-accent-brand/40 bg-accent-brand/10 p-2.5">
              <div className="flex items-center justify-between gap-1 font-mono text-[10.5px]">
                <span className="inline-flex items-center gap-1.5 truncate font-semibold text-accent-brand">
                  <Loader2 className="h-3 w-3 animate-spin shrink-0" />
                  Searching {alloc.current_gpu || alloc.gpu_pref}
                </span>
                <span className="tabular-nums text-muted-foreground">
                  {formatElapsedClock(alloc.elapsed_s)}
                </span>
              </div>
              <p className="mt-1 truncate font-mono text-[10px] text-muted-foreground">
                cycle #{alloc.cycle}
                {alloc.retry_in_s !== null ? ` · retry ${alloc.retry_in_s}s` : ""}
              </p>
              <Button
                size="xs"
                variant="destructive"
                className="mt-2 w-full"
                onClick={handleCancelAllocate}
              >
                <Square className="h-2.5 w-2.5" />
                Cancel Search
              </Button>
            </div>
          )}

          {overview?.job?.running && (
            <div className="rounded-md border border-warning/35 bg-warning/8 p-2.5">
              <div className="flex items-center justify-between gap-1 font-mono text-[10.5px]">
                <span className="truncate font-semibold text-warning">{overview.job.name}</span>
                <span className="tabular-nums text-muted-foreground">
                  {overview.job.elapsed_s.toFixed(0)}s
                </span>
              </div>
              <Button
                size="xs"
                variant="destructive"
                className="mt-2 w-full"
                onClick={handleCancelJob}
              >
                <Square className="h-2.5 w-2.5" />
                Cancel Job
              </Button>
            </div>
          )}

          <div className="space-y-1 font-mono text-[10.5px] text-muted-foreground">
            <div className="flex items-center justify-between">
              <span>Credits</span>
              <span className="tabular-nums text-foreground">
                {overview?.colab.balance_cu !== null && overview?.colab.balance_cu !== undefined
                  ? `${overview.colab.balance_cu.toFixed(1)} CU`
                  : "—"}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span>Endpoint</span>
              <span className="tabular-nums text-foreground">
                :{overview?.proxy.client_port ?? 18100}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span>Live Feed</span>
              <span className={sseConnected ? "text-success" : "text-warning"}>
                {sseConnected ? "SSE live" : "reconnecting"}
              </span>
            </div>
          </div>
        </div>
      </aside>

      {/* Main Content Surface */}
      <main className="min-w-0 flex-1 px-4 py-5 sm:px-6 lg:px-7">
        {/* Global Machine Allocation Status Banner */}
        {alloc && alloc.status !== "idle" && alloc.status !== "cancelled" && (
          <div
            role="status"
            aria-live="polite"
            className={cn(
              "mb-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border px-3.5 py-2.5",
              alloc.status === "searching" && "border-accent-brand/45 bg-accent-brand/10",
              alloc.status === "found" && "border-success/40 bg-success/10",
              alloc.status === "error" && "border-destructive/40 bg-destructive/10"
            )}
          >
            <div className="flex min-w-0 items-center gap-2.5">
              {alloc.status === "searching" && (
                <Loader2 className="h-4 w-4 shrink-0 animate-spin text-accent-brand" />
              )}
              {alloc.status === "found" && (
                <CheckCircle2 className="h-4 w-4 shrink-0 text-success" />
              )}
              {alloc.status === "error" && (
                <XCircle className="h-4 w-4 shrink-0 text-destructive" />
              )}
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-foreground">
                  {alloc.status === "searching" && (
                    <>
                      <span>Searching for GPU Machine...</span>
                      <Badge variant="brand">
                        {alloc.candidates.length > 1
                          ? alloc.candidates.join(" → ")
                          : alloc.current_gpu || alloc.gpu_pref}
                      </Badge>
                      <span className="font-mono text-[11px] font-normal tabular-nums text-muted-foreground">
                        cycle #{alloc.cycle} · {formatElapsedClock(alloc.elapsed_s)}
                      </span>
                    </>
                  )}
                  {alloc.status === "found" && (
                    <>
                      <span>
                        Machine Found: Colab {alloc.allocated_gpu} ({alloc.session})
                      </span>
                      <Badge variant="success">Ready</Badge>
                    </>
                  )}
                  {alloc.status === "error" && <span>Machine Allocation Failed</span>}
                </div>
                <p className="mt-0.5 truncate font-mono text-[11px] text-muted-foreground">
                  {alloc.error || alloc.message}
                </p>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-1.5">
              {alloc.status === "searching" ? (
                <Button size="xs" variant="destructive" onClick={handleCancelAllocate}>
                  <Square className="h-3 w-3" />
                  Cancel
                </Button>
              ) : (
                <>
                  {alloc.status === "found" && tab !== "control" && (
                    <Button size="xs" variant="primary" onClick={() => setTab("control")}>
                      Launch a Model
                    </Button>
                  )}
                  <Button
                    size="icon"
                    variant="ghost"
                    aria-label="Dismiss allocation status"
                    onClick={handleDismissAllocate}
                  >
                    <X className="h-3.5 w-3.5" />
                  </Button>
                </>
              )}
            </div>
          </div>
        )}

        {!overview ? (
          <div className="space-y-4">
            <Skeleton className="h-8 w-64" />
            <div className="grid grid-cols-4 gap-3">
              <Skeleton className="col-span-2 h-24" />
              <Skeleton className="h-24" />
              <Skeleton className="h-24" />
            </div>
            <Skeleton className="h-64 w-full" />
          </div>
        ) : (
          <>
            {tab === "streams" && (
              <StreamsView
                streams={overview.streams}
                server={overview.server}
                proxy={overview.proxy}
                burstRunning={overview.burst_running}
                lastBurst={overview.last_burst}
                onNotify={notify}
                onJumpToControl={() => setTab("control")}
              />
            )}

            {tab === "control" && (
              <ControlPlaneView
                overview={overview}
                refreshing={refreshing}
                onRefresh={() => void fetchOverview(true)}
                onNotify={notify}
                onJumpToLogs={() => setTab("logs")}
                onEditPreset={(family) => {
                  setSettingsSection(family);
                  setTab("settings");
                }}
              />
            )}

            {tab === "logs" && (
              <div className="flex h-[calc(100vh-3.5rem)] flex-col gap-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h1 className="text-base font-semibold tracking-tight text-foreground">
                      Live Console Logs
                    </h1>
                    <p className="text-xs text-muted-foreground">
                      Real-time output from start.sh, tunnel.sh, stop.sh, machine allocator, tap proxy, and benchmark bursts.
                    </p>
                  </div>
                  {overview.job?.running && (
                    <div className="flex items-center gap-2">
                      <Badge variant="warning" dot="warning" pulse>
                        {overview.job.name} · {overview.job.elapsed_s.toFixed(0)}s
                      </Badge>
                      <Button size="xs" variant="destructive" onClick={handleCancelJob}>
                        <Square className="h-3 w-3" />
                        Cancel
                      </Button>
                    </div>
                  )}
                </div>

                <LiveLogStream
                  entries={logs}
                  streaming={Boolean(overview.job?.running || overview.burst_running || isSearchingMachine)}
                  onClear={() => void api.clearLogs()}
                  className="min-h-0 flex-1"
                />
              </div>
            )}

            {tab === "settings" && (
              <SettingsView
                initialSection={settingsSection}
                appearance={appearance}
                isDark={isDark}
                onUpdateAppearance={updateAppearance}
                onResetAppearance={resetAppearance}
                onChanged={() => void fetchOverview(false)}
                onNotify={notify}
              />
            )}
          </>
        )}
      </main>

      {/* Restrained Toast */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className={cn(
            "fixed bottom-4 right-4 z-50 rounded-md border px-3.5 py-2 font-mono text-xs shadow-lg",
            toast.tone === "error"
              ? "border-destructive/45 bg-card text-destructive"
              : toast.tone === "success"
                ? "border-success/40 bg-card text-success"
                : "border-border-strong bg-card-elevated text-foreground"
          )}
        >
          {toast.text}
        </div>
      )}
    </div>
  );
}
