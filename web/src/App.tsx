import * as React from "react";
import {
  Activity,
  Cpu,
  Moon,
  SlidersHorizontal,
  Square,
  Sun,
  TerminalSquare,
} from "lucide-react";
import type {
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
import { cn } from "@/lib/utils";
import { Badge, Button, Skeleton } from "@/components/ui/primitives";
import { LiveLogStream } from "@/components/ui/LiveLogStream";
import { StreamsView } from "@/components/StreamsView";
import { ControlPlaneView } from "@/components/ControlPlaneView";
import { SettingsView } from "@/components/SettingsView";

type TabKey = "streams" | "control" | "logs" | "settings";

interface ToastMsg {
  id: number;
  text: string;
  tone: "info" | "success" | "error";
}

export default function App() {
  const [tab, setTab] = React.useState<TabKey>("streams");
  const [settingsSection, setSettingsSection] = React.useState<"global" | ModelFamily | "raw">("global");
  const [dark, setDark] = React.useState<boolean>(() => {
    try {
      const saved = localStorage.getItem("colab-serve-theme");
      return saved ? saved === "dark" : true;
    } catch {
      return true;
    }
  });

  const [overview, setOverview] = React.useState<OverviewResponse | null>(null);
  const [logs, setLogs] = React.useState<LogEntry[]>([]);
  const [refreshing, setRefreshing] = React.useState(false);
  const [sseConnected, setSseConnected] = React.useState(false);
  const [toast, setToast] = React.useState<ToastMsg | null>(null);

  const notify = React.useCallback((text: string, tone: "info" | "success" | "error" = "info") => {
    const id = Date.now();
    setToast({ id, text, tone });
    setTimeout(() => {
      setToast((cur) => (cur && cur.id === id ? null : cur));
    }, 3600);
  }, []);

  React.useEffect(() => {
    document.documentElement.classList.toggle("dark", dark);
    try {
      localStorage.setItem("colab-serve-theme", dark ? "dark" : "light");
    } catch {
      // ignore
    }
  }, [dark]);

  const fetchOverview = React.useCallback(async (force = false) => {
    if (force) setRefreshing(true);
    try {
      const [ov, lg] = await Promise.all([api.getOverview(force), api.getLogs()]);
      setOverview(ov);
      setLogs(lg.logs);
    } catch (err) {
      notify(err instanceof Error ? err.message : "Failed to reach dashboard backend", "error");
    } finally {
      if (force) setRefreshing(false);
    }
  }, [notify]);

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
          burst_running: boolean;
        };
        setOverview((prev) =>
          prev
            ? {
                ...prev,
                server: msg.server,
                proxy: msg.proxy,
                job: msg.job,
                burst_running: msg.burst_running,
              }
            : prev
        );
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
  }, [fetchOverview]);

  const handleCancelJob = async () => {
    try {
      await api.cancelAction();
      notify("Sent cancel signal to active job", "info");
    } catch (err) {
      notify(err instanceof Error ? err.message : "Cancel failed", "error");
    }
  };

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
      pill:
        overview && overview.colab.sessions.length > 0 ? (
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
        {/* Brand + Theme */}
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
                    overview?.server.online ? "bg-success" : "bg-muted-foreground/45"
                  )}
                />
                {overview?.server.online ? "model online" : "standby"}
              </div>
            </div>
          </div>

          <Button
            size="icon"
            variant="ghost"
            onClick={() => setDark((d) => !d)}
            aria-label={dark ? "Switch to light theme" : "Switch to dark theme"}
            title={dark ? "Switch to light theme" : "Switch to dark theme"}
          >
            {dark ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
          </Button>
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
                      Real-time output from start.sh, tunnel.sh, stop.sh, tap proxy, and benchmark bursts.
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
                  streaming={Boolean(overview.job?.running || overview.burst_running)}
                  onClear={() => void api.clearLogs()}
                  className="min-h-0 flex-1"
                />
              </div>
            )}

            {tab === "settings" && (
              <SettingsView
                initialSection={settingsSection}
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
