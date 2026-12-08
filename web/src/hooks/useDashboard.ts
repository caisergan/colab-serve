import * as React from "react";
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
  UsageSnapshot,
} from "@/types";
import { api } from "@/lib/api";
import { IS_MOCK, subscribeEvents } from "@/lib/events";
import { fireMachineNotification, requestBrowserNotifyPermission } from "@/lib/notify";
import {
  applyAppearanceToDom,
  DEFAULT_APPEARANCE,
  loadStoredAppearance,
  resolveIsDark,
  sanitizeAppearance,
  type AppearanceConfig,
} from "@/lib/theme";

export type Tone = "info" | "success" | "error";
export interface Toast {
  id: number;
  text: string;
  tone: Tone;
}

export function useDashboard() {
  const [overview, setOverview] = React.useState<OverviewResponse | null>(null);
  const [logs, setLogs] = React.useState<LogEntry[]>([]);
  const [live, setLive] = React.useState(false);
  const [refreshing, setRefreshing] = React.useState(false);
  const [toasts, setToasts] = React.useState<Toast[]>([]);
  const [busy, setBusy] = React.useState<string | null>(null);

  const [appearance, setAppearance] = React.useState<AppearanceConfig>(() => loadStoredAppearance());
  const [isDark, setIsDark] = React.useState<boolean>(() => resolveIsDark(loadStoredAppearance().mode));
  const hydratedUiRef = React.useRef(false);
  const prevAllocRef = React.useRef<AllocatorState["status"]>("idle");

  const notify = React.useCallback((text: string, tone: Tone = "info") => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t.slice(-2), { id, text, tone }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 4500);
  }, []);
  const dismissToast = React.useCallback((id: number) => setToasts((t) => t.filter((x) => x.id !== id)), []);

  /* ------------------------------ Appearance ------------------------------ */
  React.useEffect(() => {
    setIsDark(applyAppearanceToDom(appearance));
    if (appearance.mode !== "system" || !window.matchMedia) return;
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => setIsDark(applyAppearanceToDom(appearance));
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, [appearance]);

  const updateAppearance = React.useCallback((patch: Partial<AppearanceConfig>) => {
    setAppearance((prev) => {
      const next = sanitizeAppearance({ ...prev, ...patch });
      setIsDark(applyAppearanceToDom(next));
      void api.saveUiSettings(next).catch(() => {});
      return next;
    });
  }, []);

  const resetAppearance = React.useCallback(() => {
    setAppearance(DEFAULT_APPEARANCE);
    setIsDark(applyAppearanceToDom(DEFAULT_APPEARANCE));
    void api.resetSettings("ui").catch(() => {});
    notify("Appearance reset to Obsidian dark");
  }, [notify]);

  /* -------------------------------- Fetching ------------------------------ */
  const refresh = React.useCallback(
    async (force = false) => {
      if (force) setRefreshing(true);
      try {
        const [ov, lg] = await Promise.all([api.getOverview(force), api.getLogs()]);
        setOverview(ov);
        setLogs(lg.logs);
        prevAllocRef.current = ov.allocator?.status ?? "idle";
        if (!hydratedUiRef.current) {
          hydratedUiRef.current = true;
          if (ov.ui && Object.keys(ov.ui).length > 0) {
            const merged = sanitizeAppearance(ov.ui);
            setAppearance(merged);
            setIsDark(applyAppearanceToDom(merged));
          }
        }
      } catch (err) {
        notify(err instanceof Error ? err.message : "Dashboard backend unreachable", "error");
      } finally {
        if (force) setRefreshing(false);
      }
    },
    [notify]
  );

  React.useEffect(() => {
    void refresh(false);
  }, [refresh]);

  /* ---------------------------------- SSE --------------------------------- */
  React.useEffect(() => {
    return subscribeEvents({
      open: () => setLive(true),
      error: () => setLive(false),
      streams_tick: (d) => {
        const snap = d as StreamsSnapshot;
        setOverview((p) => (p ? { ...p, streams: snap } : p));
      },
      usage_tick: (d) => {
        const usage = d as UsageSnapshot;
        setOverview((p) => (p ? { ...p, usage } : p));
      },
      telemetry_tick: (d) => {
        const m = d as {
          server: ServerTelemetry;
          proxy: ProxyInfo;
          job: RunnerJob | null;
          allocator?: AllocatorState;
          burst_running: boolean;
        };
        setOverview((p) =>
          p
            ? {
                ...p,
                server: m.server,
                proxy: m.proxy,
                job: m.job,
                allocator: m.allocator ?? p.allocator,
                burst_running: m.burst_running,
              }
            : p
        );
      },
      allocate_state: (d) => {
        const next = d as AllocatorState;
        const prev = prevAllocRef.current;
        prevAllocRef.current = next.status;
        setOverview((p) => (p ? { ...p, allocator: next } : p));
        if (prev === "searching" && next.status === "found") {
          const gpu = next.allocated_gpu || next.current_gpu || "GPU";
          const title = `Colab ${gpu} machine found`;
          fireMachineNotification(title, `Session '${next.session}' allocated on cycle #${next.cycle}.`, "success");
          notify(`${title} · ${next.session}`, "success");
          void refresh(true);
        } else if (prev === "searching" && next.status === "error") {
          const body = next.error || next.message || "Allocation rejected";
          fireMachineNotification("Colab allocation failed", body, "error");
          notify(body, "error");
        }
      },
      log_line: (d) => {
        const e = d as LogEntry;
        setLogs((p) => {
          const n = [...p, e];
          return n.length > 800 ? n.slice(n.length - 800) : n;
        });
      },
      logs_cleared: () => setLogs([]),
      job_state: (d) => {
        const job = d as RunnerJob;
        setOverview((p) => (p ? { ...p, job } : p));
        if (!job.running) void refresh(true);
      },
      burst_state: (d) => {
        const m = d as { running: boolean; result?: BurstResult };
        setOverview((p) =>
          p ? { ...p, burst_running: m.running, last_burst: m.result ?? p.last_burst } : p
        );
      },
    });
  }, [notify, refresh]);

  /* ------------- Client-side 1 Hz throughput history (15 min ring) ------------- */
  const [history, setHistory] = React.useState<number[]>(() =>
    IS_MOCK && new URLSearchParams(window.location.search).get("mock") !== "offline"
      ? Array.from({ length: 900 }, (_, i) => {
          const v = 380 + Math.sin(i / 23) * 160 + Math.sin(i / 7) * 70 + Math.cos(i / 3.1) * 35;
          return i % 97 < 9 ? 0 : Math.max(0, Math.round(v));
        })
      : []
  );
  const aggRef = React.useRef(0);
  aggRef.current = overview?.streams.aggregate_tok_s ?? 0;
  React.useEffect(() => {
    const id = setInterval(() => {
      setHistory((h) => {
        const n = [...h, Math.round(aggRef.current)];
        return n.length > 900 ? n.slice(n.length - 900) : n;
      });
    }, 1000);
    return () => clearInterval(id);
  }, []);

  /* -------------------------------- Actions ------------------------------- */
  const run = React.useCallback(
    async (key: string, fn: () => Promise<unknown>, okMsg?: string, errMsg = "Action failed") => {
      setBusy(key);
      try {
        await fn();
        if (okMsg) notify(okMsg);
        return true;
      } catch (err) {
        notify(err instanceof Error ? err.message : errMsg, "error");
        return false;
      } finally {
        setBusy(null);
      }
    },
    [notify]
  );

  const actions = React.useMemo(
    () => ({
      launch: (family: ModelFamily, dryRun = false) =>
        run(
          `launch:${family}:${dryRun ? "dry" : "run"}`,
          () => api.launchModel({ model: family, dry_run: dryRun }),
          dryRun ? `Dry-run for ${family} started` : `Launching ${family}…`
        ),
      allocate: async (gpu: string, session: string) => {
        if (!overview) return false;
        const g = overview.effective_global;
        await requestBrowserNotifyPermission().catch(() => "unsupported");
        return run(
          "allocate",
          () =>
            api.allocateMachine({
              gpu,
              session: session.trim() || g.session || "colab-g4",
              gpu_order: g.gpu_order,
              wait: g.wait_for_gpu,
              notify: g.notify,
            }),
          `Searching for a Colab ${gpu} machine…`
        );
      },
      cancelAllocate: () => run("cancel-alloc", () => api.cancelAllocate(), "Cancelling GPU search…"),
      dismissAllocate: () => run("dismiss-alloc", () => api.dismissAllocate()),
      cancelJob: () => run("cancel-job", () => api.cancelAction(), "Sent cancel to running job"),
      stopVm: (session: string) =>
        run(`stop:${session}`, () => api.stopVm(session), `Stopping ${session} — billing ends when VM is released`),
      reconnect: (session: string) =>
        run(`tunnel:${session}`, () => api.connectTunnel(session), `Reconnecting tunnel to ${session}…`),
      burst: (streams: number, maxTokens: number, prompt?: string) =>
        run("burst", () =>
          api.startBurst({ streams, max_tokens: maxTokens, prompt: prompt?.trim() || undefined, shared_prefix: true })
        ),
      cancelBurst: () => run("cancel-burst", () => api.cancelBurst(), "Cancelling burst…"),
      clearStreams: () => run("clear-streams", () => api.clearStreams()),
      resetUsage: (scope: "session" | "all") =>
        run(
          `reset-usage:${scope}`,
          async () => {
            const res = await api.resetUsage(scope);
            setOverview((p) => (p ? { ...p, usage: res.usage } : p));
          },
          scope === "all" ? "Cleared all-time & session token stats" : "Cleared session token stats"
        ),
      clearLogs: () => run("clear-logs", () => api.clearLogs()),
    }),
    [overview, run]
  );

  return {
    overview,
    logs,
    history,
    live,
    refreshing,
    refresh,
    toasts,
    notify,
    dismissToast,
    busy,
    actions,
    appearance,
    isDark,
    updateAppearance,
    resetAppearance,
  };
}

export type Dashboard = ReturnType<typeof useDashboard>;
