import * as React from "react";
import {
  Boxes,
  CheckCircle2,
  Flame,
  Loader2,
  Moon,
  Palette,
  PanelBottom,
  Play,
  Radar,
  RefreshCw,
  Search,
  Square,
  Sun,
  Terminal,
  TerminalSquare,
  X,
  XCircle,
} from "lucide-react";
import type { ModelFamily } from "@/types";
import { useDashboard } from "@/hooks/useDashboard";
import { IS_MOCK } from "@/lib/events";
import { cn, formatElapsed } from "@/lib/utils";
import { Button } from "@/components/ui/primitives";
import { Kbd } from "@/components/ui/kit";
import { LiveLogStream } from "@/components/ui/LiveLogStream";
import { ThemePopover } from "@/components/ThemePopover";
import { MobileNav, ROUTES, Sidebar, type RouteKey } from "@/components/shell/Sidebar";
import { StatusBar } from "@/components/shell/StatusBar";
import { CommandPalette, type Command } from "@/components/shell/CommandPalette";
import { Toaster } from "@/components/shell/Toaster";
import { StreamDrawer } from "@/components/streams/StreamTile";
import { OverviewPage } from "@/pages/OverviewPage";
import { StreamsPage } from "@/pages/StreamsPage";
import { MachinesPage } from "@/pages/MachinesPage";
import { ModelsPage } from "@/pages/ModelsPage";
import { SettingsPage, type SettingsTab } from "@/pages/SettingsPage";

/* --------------------------------- Routing -------------------------------- */
interface Route {
  key: RouteKey;
  model: ModelFamily;
  settingsTab: SettingsTab;
}
const FAMILIES: ModelFamily[] = ["qwen4-nvfp4", "qwen4", "glm53", "ds41"];

function parseHash(): Route {
  const [, key = "overview", sub] = window.location.hash.split("/");
  const k = (Object.keys(ROUTES) as RouteKey[]).includes(key as RouteKey) ? (key as RouteKey) : "overview";
  return {
    key: k,
    model: FAMILIES.includes(sub as ModelFamily) ? (sub as ModelFamily) : "qwen4-nvfp4",
    settingsTab: sub === "appearance" || sub === "raw" ? sub : "general",
  };
}

function useHashRoute(): [Route, (key: RouteKey, sub?: string) => void] {
  const [route, setRoute] = React.useState<Route>(() => parseHash());
  React.useEffect(() => {
    const on = () => setRoute(parseHash());
    window.addEventListener("hashchange", on);
    return () => window.removeEventListener("hashchange", on);
  }, []);
  const navigate = React.useCallback((key: RouteKey, sub?: string) => {
    window.location.hash = sub ? `/${key}/${sub}` : `/${key}`;
  }, []);
  return [route, navigate];
}

export default function App() {
  const dash = useDashboard();
  const { overview, logs, live, actions, refresh, refreshing } = dash;
  const [route, navigate] = useHashRoute();
  const [paletteOpen, setPaletteOpen] = React.useState(false);
  const [consoleOpen, setConsoleOpen] = React.useState(false);
  const [streamId, setStreamId] = React.useState<string | null>(null);
  const mainRef = React.useRef<HTMLElement>(null);

  React.useEffect(() => {
    mainRef.current?.scrollTo({ top: 0 });
    setStreamId(null);
  }, [route.key]);

  const go = React.useCallback((r: RouteKey) => navigate(r), [navigate]);
  const openStream = React.useCallback((id: string) => setStreamId(id), []);
  const toggleConsole = React.useCallback(() => setConsoleOpen((v) => !v), []);

  /* ---------------------------- Keyboard shortcuts --------------------------- */
  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((v) => !v);
      } else if (e.ctrlKey && e.key === "`") {
        e.preventDefault();
        setConsoleOpen((v) => !v);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  /* --------------------------------- Commands -------------------------------- */
  const commands = React.useMemo<Command[]>(() => {
    const list: Command[] = (Object.keys(ROUTES) as RouteKey[]).map((k) => ({
      id: `nav:${k}`,
      group: "Go to",
      label: ROUTES[k].label,
      hint: ROUTES[k].blurb,
      Icon: ROUTES[k].Icon,
      run: () => navigate(k),
    }));
    if (overview) {
      const busy = Boolean(overview.job?.running);
      for (const m of overview.catalog) {
        list.push({
          id: `launch:${m.id}`,
          group: "Models",
          label: `Launch ${m.shortTitle}`,
          hint: m.id,
          Icon: Play,
          keywords: `start run ${m.id} ${m.title}`,
          disabled: busy,
          run: () => void actions.launch(m.id),
        });
      }
      for (const m of overview.catalog) {
        list.push({
          id: `dry:${m.id}`,
          group: "Models",
          label: `Dry-run ${m.shortTitle}`,
          hint: "validate, no billing",
          Icon: Terminal,
          keywords: `dry validate ${m.id}`,
          disabled: busy,
          run: () => void actions.launch(m.id, true),
        });
        list.push({
          id: `preset:${m.id}`,
          group: "Models",
          label: `Edit ${m.shortTitle} preset`,
          Icon: Boxes,
          keywords: `configure settings ${m.id}`,
          run: () => navigate("models", m.id),
        });
      }
      const searching = overview.allocator.status === "searching";
      list.push(
        {
          id: "alloc:g4",
          group: "Machines",
          label: "Allocate G4 machine",
          hint: "12.35 CU/h",
          Icon: Radar,
          disabled: searching,
          run: () => void actions.allocate("G4", overview.effective_global.session),
        },
        {
          id: "alloc:auto",
          group: "Machines",
          label: "Allocate first available GPU",
          hint: overview.effective_global.gpu_order,
          Icon: Radar,
          disabled: searching,
          run: () => void actions.allocate("auto", overview.effective_global.session),
        },
        {
          id: "alloc:cancel",
          group: "Machines",
          label: "Cancel GPU search",
          Icon: Square,
          disabled: !searching,
          run: () => void actions.cancelAllocate(),
        },
        ...overview.colab.sessions.map<Command>((s) => ({
          id: `stop:${s.name}`,
          group: "Machines",
          label: `Stop VM ${s.name}`,
          hint: `${s.gpu} · ends billing`,
          Icon: Square,
          keywords: "stop billing shutdown",
          run: () => {
            if (window.confirm(`Stop ${s.name} and end Colab billing?`)) void actions.stopVm(s.name);
          },
        })),
        {
          id: "burst:8",
          group: "Streams",
          label: "Run 8× benchmark burst",
          hint: "256 tok",
          Icon: Flame,
          disabled: !overview.server.online || overview.burst_running,
          run: () => {
            navigate("streams");
            void actions.burst(8, 256);
          },
        },
        {
          id: "job:cancel",
          group: "System",
          label: `Cancel ${overview.job?.name ?? "job"}`,
          Icon: Square,
          disabled: !busy,
          run: () => void actions.cancelJob(),
        }
      );
    }
    list.push(
      { id: "console", group: "System", label: consoleOpen ? "Hide console" : "Show console", hint: "⌃`", Icon: PanelBottom, run: toggleConsole },
      { id: "refresh", group: "System", label: "Refresh status", Icon: RefreshCw, run: () => void refresh(true) },
      {
        id: "theme",
        group: "System",
        label: dash.isDark ? "Switch to light mode" : "Switch to dark mode",
        Icon: dash.isDark ? Sun : Moon,
        run: () => dash.updateAppearance({ mode: dash.isDark ? "light" : "dark" }),
      },
      { id: "appearance", group: "System", label: "Appearance settings", Icon: Palette, run: () => navigate("settings", "appearance") }
    );
    return list;
  }, [overview, actions, navigate, consoleOpen, toggleConsole, refresh, dash]);

  const alloc = overview?.allocator;
  const stream = streamId ? overview?.streams.streams.find((s) => s.id === streamId) ?? null : null;
  const meta = ROUTES[route.key];

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-background text-foreground">
      <div className="flex min-h-0 flex-1">
        <Sidebar route={route.key} onNavigate={go} overview={overview} />

        <div className="flex min-w-0 flex-1 flex-col">
          {/* Top bar */}
          <header className="flex h-12 shrink-0 items-center justify-between gap-3 border-b border-border px-4 sm:px-6">
            <div className="flex min-w-0 items-baseline gap-3">
              <h1 className="text-[15px] font-medium tracking-tight text-foreground">{meta.label}</h1>
              <span className="hidden truncate text-[12px] text-muted-foreground lg:inline">{meta.blurb}</span>
              {IS_MOCK && (
                <span className="rounded-[3px] border border-warning/40 bg-warning/10 px-1.5 py-px font-mono text-[10px] uppercase tracking-wider text-warning">
                  mock data
                </span>
              )}
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                onClick={() => setPaletteOpen(true)}
                className="hidden h-8 w-64 cursor-pointer items-center gap-2 rounded-md border border-border bg-card px-2.5 text-left text-[12.5px] text-muted-foreground transition-colors hover:border-border-strong sm:flex"
              >
                <Search className="h-3.5 w-3.5" />
                <span className="flex-1">Search or run a command…</span>
                <Kbd>⌘K</Kbd>
              </button>
              <Button size="icon" variant="ghost" aria-label="Search" className="sm:hidden" onClick={() => setPaletteOpen(true)}>
                <Search className="h-4 w-4" />
              </Button>
              <Button size="icon" variant="ghost" aria-label="Refresh status" onClick={() => void refresh(true)} disabled={refreshing}>
                <RefreshCw className={cn("h-3.5 w-3.5", refreshing && "animate-spin")} />
              </Button>
              <ThemePopover
                appearance={dash.appearance}
                isDark={dash.isDark}
                onUpdate={dash.updateAppearance}
                onOpenFullAppearance={() => navigate("settings", "appearance")}
              />
            </div>
          </header>
          <MobileNav route={route.key} onNavigate={go} />

          {/* Allocation banner (found / error only — searching lives in the status bar) */}
          {alloc && (alloc.status === "found" || alloc.status === "error") && route.key !== "machines" && (
            <div
              role="status"
              className={cn(
                "flex items-center justify-between gap-3 border-b px-4 py-2 text-[12.5px] sm:px-6",
                alloc.status === "found" ? "border-success/25 bg-success/[0.07]" : "border-destructive/25 bg-destructive/[0.07]"
              )}
            >
              <span className="flex min-w-0 items-center gap-2 text-foreground">
                {alloc.status === "found" ? <CheckCircle2 className="h-4 w-4 shrink-0 text-success" /> : <XCircle className="h-4 w-4 shrink-0 text-destructive" />}
                <span className="truncate">
                  {alloc.status === "found"
                    ? `Colab ${alloc.allocated_gpu} ready as ${alloc.session} — found on cycle #${alloc.cycle} after ${formatElapsed(alloc.elapsed_s)}`
                    : alloc.error || alloc.message || "Machine allocation failed"}
                </span>
              </span>
              <span className="flex shrink-0 items-center gap-1">
                {alloc.status === "found" && (
                  <Button size="xs" variant="primary" onClick={() => navigate("models")}>Launch a model</Button>
                )}
                <Button size="icon" variant="ghost" className="h-6 w-6" aria-label="Dismiss" onClick={() => void actions.dismissAllocate()}>
                  <X className="h-3.5 w-3.5" />
                </Button>
              </span>
            </div>
          )}

          {/* Content */}
          <main ref={mainRef} className={cn("min-h-0 flex-1 overflow-y-auto", route.key === "logs" ? "p-0" : "px-4 py-5 sm:px-6")}>
            {!overview ? (
              <div className="space-y-4">
                <div className="h-14 w-80 animate-pulse rounded-lg bg-muted/60" />
                <div className="h-20 animate-pulse rounded-lg bg-muted/60" />
                <div className="grid gap-px lg:grid-cols-12">
                  <div className="h-72 animate-pulse rounded-lg bg-muted/60 lg:col-span-8" />
                  <div className="h-72 animate-pulse rounded-lg bg-muted/60 lg:col-span-4" />
                </div>
              </div>
            ) : (
              <div key={route.key} className="animate-[page-in_220ms_ease-out]">
                {route.key === "overview" && (
                  <OverviewPage dash={dash} onNavigate={go} onOpenStream={openStream} onToggleConsole={() => setConsoleOpen(true)} />
                )}
                {route.key === "streams" && <StreamsPage dash={dash} onNavigate={go} onOpenStream={openStream} />}
                {route.key === "machines" && <MachinesPage dash={dash} onNavigate={go} />}
                {route.key === "models" && (
                  <ModelsPage dash={dash} selected={route.model} onSelect={(f) => navigate("models", f)} />
                )}
                {route.key === "logs" && (
                  <div className="flex h-full flex-col p-4 sm:p-6">
                    <LiveLogStream
                      entries={logs}
                      streaming={Boolean(overview.job?.running || overview.burst_running || alloc?.status === "searching")}
                      onClear={() => void actions.clearLogs()}
                      className="min-h-[70vh] flex-1"
                    />
                  </div>
                )}
                {route.key === "settings" && (
                  <SettingsPage dash={dash} tab={route.settingsTab} onTab={(t) => navigate("settings", t)} />
                )}
              </div>
            )}
          </main>

          {/* Console panel */}
          {consoleOpen && route.key !== "logs" && (
            <section className="flex h-[38vh] min-h-56 shrink-0 flex-col border-t border-border bg-sidebar animate-[console-in_200ms_cubic-bezier(0.32,0.72,0,1)]">
              <div className="flex h-8 shrink-0 items-center justify-between border-b border-border px-4">
                <span className="flex items-center gap-2 font-mono text-[11px] text-muted-foreground">
                  <TerminalSquare className="h-3.5 w-3.5" /> console
                  {overview?.job?.running && (
                    <span className="inline-flex items-center gap-1 text-accent-brand">
                      <Loader2 className="h-3 w-3 animate-spin" /> {overview.job.name}
                    </span>
                  )}
                </span>
                <span className="flex items-center gap-1">
                  <Button size="xs" variant="ghost" onClick={() => navigate("logs")}>Open full logs</Button>
                  <Button size="icon" variant="ghost" className="h-6 w-6" aria-label="Close console" onClick={() => setConsoleOpen(false)}>
                    <X className="h-3.5 w-3.5" />
                  </Button>
                </span>
              </div>
              <div className="min-h-0 flex-1 p-2">
                <LiveLogStream
                  entries={logs}
                  streaming={Boolean(overview?.job?.running || overview?.burst_running || alloc?.status === "searching")}
                  onClear={() => void actions.clearLogs()}
                  className="h-full"
                />
              </div>
            </section>
          )}
        </div>
      </div>

      <StatusBar
        overview={overview}
        live={live}
        consoleOpen={consoleOpen}
        onToggleConsole={toggleConsole}
        onCancelJob={() => void actions.cancelJob()}
        onCancelAllocate={() => void actions.cancelAllocate()}
        onOpenMachines={() => navigate("machines")}
      />

      <CommandPalette open={paletteOpen} onOpenChange={setPaletteOpen} commands={commands} />
      <StreamDrawer stream={stream} onClose={() => setStreamId(null)} />
      <Toaster toasts={dash.toasts} onDismiss={dash.dismissToast} />
    </div>
  );
}
