import * as React from "react";
import { ChevronUp, Loader2, PanelBottom, Square } from "lucide-react";
import type { OverviewResponse } from "@/types";
import { cn, formatElapsed } from "@/lib/utils";
import { Kbd, StatusDot } from "@/components/ui/kit";

function StatusBarItem({ children, className, title }: { children: React.ReactNode; className?: string; title?: string }) {
  return (
    <span title={title} className={cn("inline-flex h-full items-center gap-1.5 px-2.5", className)}>
      {children}
    </span>
  );
}

/** VS Code-style status bar: always-visible system state + running work. */
export function StatusBar({
  overview,
  live,
  consoleOpen,
  onToggleConsole,
  onCancelJob,
  onCancelAllocate,
  onOpenMachines,
}: {
  overview: OverviewResponse | null;
  live: boolean;
  consoleOpen: boolean;
  onToggleConsole: () => void;
  onCancelJob: () => void;
  onCancelAllocate: () => void;
  onOpenMachines: () => void;
}) {
  const server = overview?.server;
  const proxy = overview?.proxy;
  const job = overview?.job;
  const alloc = overview?.allocator;

  return (
    <footer className="flex h-7 shrink-0 items-stretch justify-between border-t border-border bg-sidebar font-mono text-[11px] text-muted-foreground">
      <div className="flex min-w-0 items-stretch divide-x divide-border/70 overflow-hidden">
        <StatusBarItem title="Server-sent events connection">
          <StatusDot tone={live ? "success" : "warning"} pulse={!live} />
          {live ? "live" : "reconnecting"}
        </StatusBarItem>
        <StatusBarItem title="Local OpenAI / Anthropic endpoint">
          <StatusDot tone={server?.online ? "success" : "muted"} />
          127.0.0.1:{proxy?.client_port ?? 18100}
        </StatusBarItem>
        {proxy && (
          <StatusBarItem className="hidden lg:inline-flex" title="Live stream tap proxy">
            {proxy.mode === "primary"
              ? `tap :${proxy.tap_port} → :${proxy.upstream_port}`
              : proxy.mode === "secondary"
                ? `attached :${proxy.upstream_port} · tap :${proxy.tap_port}`
                : `direct :${proxy.upstream_port}`}
          </StatusBarItem>
        )}
        {server?.online && server.model_id && (
          <StatusBarItem className="hidden xl:inline-flex text-foreground/80">{server.model_id}</StatusBarItem>
        )}
      </div>

      <div className="flex shrink-0 items-stretch divide-x divide-border/70">
        {alloc?.status === "searching" && (
          <span className="inline-flex items-center gap-2 bg-warning/10 px-2.5 text-warning">
            <button type="button" onClick={onOpenMachines} className="inline-flex cursor-pointer items-center gap-1.5">
              <Loader2 className="h-3 w-3 animate-spin" />
              {alloc.current_gpu || alloc.gpu_pref} · #{alloc.cycle} · {formatElapsed(alloc.elapsed_s)}
              {alloc.retry_in_s !== null && <span className="text-warning/75">retry {Math.ceil(alloc.retry_in_s)}s</span>}
            </button>
            <button
              type="button"
              onClick={onCancelAllocate}
              aria-label="Cancel GPU search"
              className="inline-flex h-4.5 w-4.5 cursor-pointer items-center justify-center rounded-[3px] hover:bg-warning/20"
            >
              <Square className="h-2.5 w-2.5" />
            </button>
          </span>
        )}
        {job?.running && (
          <span className="inline-flex items-center gap-2 bg-accent-brand/10 px-2.5 text-accent-brand">
            <Loader2 className="h-3 w-3 animate-spin" />
            {job.name} · {formatElapsed(job.elapsed_s)}
            <button
              type="button"
              onClick={onCancelJob}
              aria-label="Cancel job"
              className="inline-flex h-4.5 w-4.5 cursor-pointer items-center justify-center rounded-[3px] hover:bg-accent-brand/20"
            >
              <Square className="h-2.5 w-2.5" />
            </button>
          </span>
        )}
        <button
          type="button"
          onClick={onToggleConsole}
          className={cn(
            "inline-flex cursor-pointer items-center gap-1.5 px-2.5 transition-colors hover:bg-muted/60 hover:text-foreground",
            consoleOpen && "text-foreground"
          )}
        >
          <PanelBottom className="h-3.5 w-3.5" />
          Console
          <Kbd className="hidden h-4 border-border/70 bg-transparent sm:inline-flex">⌃`</Kbd>
          <ChevronUp className={cn("h-3 w-3 transition-transform", consoleOpen && "rotate-180")} />
        </button>
      </div>
    </footer>
  );
}
