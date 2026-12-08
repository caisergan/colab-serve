import type { AppearanceConfig } from "@/lib/theme";
import type {
  AllocatorState,
  GlobalSettings,
  LogEntry,
  ModelFamily,
  OverviewResponse,
  RunnerJob,
  SettingsResponse,
  UsageSnapshot,
} from "@/types";
import { IS_MOCK } from "@/lib/events";

async function req<T>(url: string, init?: RequestInit): Promise<T> {
  if (IS_MOCK) {
    const { getMock } = await import("./mock");
    return (await getMock().handle(url, init)) as T;
  }
  const res = await fetch(url, {
    headers: { "Content-Type": "application/json" },
    ...init,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((data as { error?: string }).error || `Request failed (${res.status})`);
  }
  return data as T;
}

export const api = {
  getOverview: (refresh = false) =>
    req<OverviewResponse>(`/api/overview${refresh ? "?refresh=1" : ""}`),
  getSettings: () => req<SettingsResponse>("/api/settings"),
  saveGlobalSettings: (payload: GlobalSettings) =>
    req<{ ok: boolean; settings: SettingsResponse["settings"] }>("/api/settings/global", {
      method: "PUT",
      body: JSON.stringify(payload),
    }),
  saveUiSettings: (payload: AppearanceConfig) =>
    req<{ ok: boolean; settings: SettingsResponse["settings"] }>("/api/settings/ui", {
      method: "PUT",
      body: JSON.stringify(payload),
    }),
  saveModelPreset: (family: ModelFamily, payload: Record<string, unknown>) =>
    req<{ ok: boolean; settings: SettingsResponse["settings"] }>(`/api/settings/models/${family}`, {
      method: "PUT",
      body: JSON.stringify(payload),
    }),
  resetSettings: (target: "all" | "global" | "ui" | ModelFamily) =>
    req<{ ok: boolean; settings: SettingsResponse["settings"] }>("/api/settings/reset", {
      method: "POST",
      body: JSON.stringify({ target }),
    }),
  getLogs: () => req<{ logs: LogEntry[]; job: RunnerJob | null }>("/api/logs"),
  clearLogs: () => req<{ ok: boolean }>("/api/logs/clear", { method: "POST", body: "{}" }),
  allocateMachine: (payload: {
    gpu: string;
    session?: string;
    gpu_order?: string;
    wait?: boolean;
    notify?: boolean;
  }) =>
    req<{ ok: boolean; allocator: AllocatorState }>("/api/actions/allocate", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  cancelAllocate: () =>
    req<{ ok: boolean; cancelled: boolean; allocator: AllocatorState }>(
      "/api/actions/allocate/cancel",
      { method: "POST", body: "{}" }
    ),
  dismissAllocate: () =>
    req<{ ok: boolean; allocator: AllocatorState }>("/api/actions/allocate/dismiss", {
      method: "POST",
      body: "{}",
    }),
  launchModel: (payload: Record<string, unknown>) =>
    req<{ ok: boolean; job: RunnerJob }>("/api/actions/launch", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  stopVm: (session?: string) =>
    req<{ ok: boolean; job: RunnerJob }>("/api/actions/stop", {
      method: "POST",
      body: JSON.stringify(session ? { session } : {}),
    }),
  connectTunnel: (session?: string) =>
    req<{ ok: boolean; job: RunnerJob }>("/api/actions/tunnel", {
      method: "POST",
      body: JSON.stringify(session ? { session } : {}),
    }),
  cancelAction: () =>
    req<{ ok: boolean; cancelled: boolean }>("/api/actions/cancel", {
      method: "POST",
      body: "{}",
    }),
  startBurst: (payload: {
    streams: number;
    max_tokens: number;
    prompt?: string;
    shared_prefix?: boolean;
  }) =>
    req<{ ok: boolean; running: boolean }>("/api/streams/burst", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  cancelBurst: () =>
    req<{ ok: boolean; cancelled: boolean }>("/api/streams/cancel", {
      method: "POST",
      body: "{}",
    }),
  clearStreams: () =>
    req<{ ok: boolean; removed: number }>("/api/streams/clear", {
      method: "POST",
      body: "{}",
    }),
  getUsage: () => req<UsageSnapshot>("/api/usage"),
  resetUsage: (scope: "session" | "all") =>
    req<{ ok: boolean; usage: UsageSnapshot }>("/api/usage/reset", {
      method: "POST",
      body: JSON.stringify({ scope }),
    }),
};
