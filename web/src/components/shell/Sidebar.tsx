import * as React from "react";
import {
  Activity,
  Boxes,
  Cpu,
  LayoutGrid,
  SlidersHorizontal,
  TerminalSquare,
} from "lucide-react";
import type { OverviewResponse } from "@/types";
import { cn } from "@/lib/utils";
import { Meter, StatusDot } from "@/components/ui/kit";

export type RouteKey = "overview" | "streams" | "machines" | "models" | "logs" | "settings";

export const ROUTES: Record<RouteKey, { label: string; Icon: React.ComponentType<{ className?: string }>; blurb: string }> = {
  overview: { label: "Overview", Icon: LayoutGrid, blurb: "Pipeline health, throughput and spend at a glance" },
  streams: { label: "Streams", Icon: Activity, blurb: "Every request through the tap proxy, live" },
  machines: { label: "Machines", Icon: Cpu, blurb: "Allocate Colab GPUs, manage VMs and connect clients" },
  models: { label: "Models", Icon: Boxes, blurb: "Launch models and tune per-model presets" },
  logs: { label: "Logs", Icon: TerminalSquare, blurb: "start.sh, tunnel, allocator, tap proxy and bench output" },
  settings: { label: "Settings", Icon: SlidersHorizontal, blurb: "Global defaults, appearance and raw settings.json" },
};

function SidebarNavButton({
  id,
  active,
  pill,
  onNavigate,
}: {
  id: RouteKey;
  active: boolean;
  pill?: React.ReactNode;
  onNavigate: (r: RouteKey) => void;
}) {
  const { label, Icon } = ROUTES[id];
  return (
    <button
      type="button"
      onClick={() => onNavigate(id)}
      aria-current={active ? "page" : undefined}
      className={cn(
        "group relative flex h-8 w-full cursor-pointer items-center justify-between gap-2 rounded-md px-2.5 text-[13px] transition-colors duration-150",
        active ? "bg-card-elevated text-foreground" : "text-muted-foreground hover:bg-muted/50 hover:text-foreground"
      )}
    >
      {active && <span className="absolute inset-y-1.5 -left-2 w-[2px] rounded-full bg-accent-brand" />}
      <span className="flex items-center gap-2.5">
        <Icon className={cn("h-4 w-4 shrink-0", active ? "text-foreground" : "text-muted-foreground group-hover:text-foreground")} />
        {label}
      </span>
      {pill}
    </button>
  );
}

export function Sidebar({
  route,
  onNavigate,
  overview,
}: {
  route: RouteKey;
  onNavigate: (r: RouteKey) => void;
  overview: OverviewResponse | null;
}) {
  const alloc = overview?.allocator;
  const searching = alloc?.status === "searching";
  const online = Boolean(overview?.server.online);
  const colab = overview?.colab;
  const rateActive = Boolean(colab?.usage_rate && !/^0(\.0+)?\/hr$/i.test(colab.usage_rate.trim()));

  const pills: Partial<Record<RouteKey, React.ReactNode>> = {
    streams:
      overview && overview.streams.active_streams > 0 ? (
        <span className="inline-flex items-center gap-1 font-mono text-[10.5px] tabular-nums text-success">
          <StatusDot tone="success" pulse />
          {overview.streams.active_streams}
        </span>
      ) : undefined,
    machines: searching ? (
      <span className="inline-flex items-center gap-1 font-mono text-[10.5px] text-warning">
        <StatusDot tone="warning" pulse />
        search
      </span>
    ) : colab && colab.sessions.length > 0 ? (
      <span className="font-mono text-[10.5px] tabular-nums text-muted-foreground">{colab.sessions.length} VM</span>
    ) : undefined,
    models:
      overview && overview.saved_models.length > 0 ? (
        <span className="font-mono text-[10.5px] tabular-nums text-muted-foreground">{overview.saved_models.length}</span>
      ) : undefined,
    logs: overview?.job?.running ? (
      <span className="inline-flex items-center gap-1 font-mono text-[10.5px] text-warning">
        <StatusDot tone="warning" pulse />
        run
      </span>
    ) : undefined,
  };

  return (
    <aside className="hidden w-56 shrink-0 flex-col border-r border-border bg-sidebar md:flex">
      {/* Brand */}
      <div className="flex h-12 items-center gap-2.5 border-b border-border px-4">
        <span className="relative flex h-6 w-6 items-center justify-center rounded-md bg-foreground text-background">
          <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" aria-hidden>
            <path d="M3 4h10M3 8h6M3 12h10" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
          </svg>
          <span
            className={cn(
              "absolute -right-0.5 -bottom-0.5 h-2 w-2 rounded-full border-2 border-sidebar",
              online ? "bg-success" : searching ? "bg-warning" : "bg-muted-foreground/60"
            )}
          />
        </span>
        <div className="leading-tight">
          <div className="text-[13px] font-semibold tracking-tight text-foreground">colab-serve</div>
          <div className="font-mono text-[10px] text-muted-foreground">
            {online ? "model online" : searching ? "searching gpu" : "standby"}
          </div>
        </div>
      </div>

      <nav className="flex-1 space-y-5 overflow-y-auto px-3 py-4">
        <div className="space-y-0.5">
          <div className="px-2.5 pb-1.5 font-mono text-[10px] uppercase tracking-[0.08em] text-muted-foreground/70">Operate</div>
          {(["overview", "streams", "machines", "models"] as const).map((id) => (
            <SidebarNavButton key={id} id={id} active={route === id} pill={pills[id]} onNavigate={onNavigate} />
          ))}
        </div>
        <div className="space-y-0.5">
          <div className="px-2.5 pb-1.5 font-mono text-[10px] uppercase tracking-[0.08em] text-muted-foreground/70">System</div>
          {(["logs", "settings"] as const).map((id) => (
            <SidebarNavButton key={id} id={id} active={route === id} pill={pills[id]} onNavigate={onNavigate} />
          ))}
        </div>
      </nav>

      {/* Compute card */}
      <div className="border-t border-border p-3">
        <button
          type="button"
          onClick={() => onNavigate("machines")}
          className="w-full cursor-pointer rounded-md border border-border bg-card p-3 text-left transition-colors hover:border-border-strong"
        >
          <div className="flex items-center justify-between">
            <span className="font-mono text-[10px] uppercase tracking-[0.08em] text-muted-foreground">Compute units</span>
            <span className={cn("inline-flex items-center gap-1 font-mono text-[10.5px] tabular-nums", rateActive ? "text-warning" : "text-muted-foreground")}>
              <StatusDot tone={rateActive ? "warning" : "muted"} pulse={rateActive} />
              {colab?.usage_rate || "—"}
            </span>
          </div>
          <div className="mt-1.5 flex items-baseline gap-1">
            <span className="font-mono text-xl font-semibold tracking-tight tabular-nums text-foreground">
              {colab?.balance_cu != null ? colab.balance_cu.toFixed(1) : "—"}
            </span>
            <span className="font-mono text-[11px] text-muted-foreground">CU</span>
          </div>
          <Meter
            className="mt-2"
            max={Math.max(24, (colab?.g4_hours ?? 0) + 4)}
            segments={[{ value: colab?.g4_hours ?? 0, tone: rateActive ? "warning" : "brand", label: "G4 hours left" }]}
          />
          <div className="mt-1.5 flex justify-between font-mono text-[10.5px] tabular-nums text-muted-foreground">
            <span>≈{colab?.g4_hours ?? "—"}h G4</span>
            <span>≈{colab?.h100_hours ?? "—"}h H100</span>
          </div>
        </button>
        <div className="mt-2 truncate px-1 font-mono text-[10.5px] text-muted-foreground" title={colab?.email || undefined}>
          {colab?.email || (colab?.cli_available === false ? "colab CLI not found" : "—")}
        </div>
      </div>
    </aside>
  );
}

/** Compact horizontal nav for small screens. */
export function MobileNav({ route, onNavigate }: { route: RouteKey; onNavigate: (r: RouteKey) => void }) {
  return (
    <nav className="flex gap-1 overflow-x-auto border-b border-border bg-sidebar px-2 py-1.5 md:hidden">
      {(Object.keys(ROUTES) as RouteKey[]).map((id) => {
        const { label, Icon } = ROUTES[id];
        return (
          <button
            key={id}
            type="button"
            onClick={() => onNavigate(id)}
            className={cn(
              "flex shrink-0 cursor-pointer items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs",
              route === id ? "bg-card-elevated text-foreground" : "text-muted-foreground"
            )}
          >
            <Icon className="h-3.5 w-3.5" />
            {label}
          </button>
        );
      })}
    </nav>
  );
}
