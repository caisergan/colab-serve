import * as React from "react";
import {
  AlertTriangle,
  ArrowDown,
  Check,
  CheckCircle2,
  Copy,
  Info,
  Pause,
  Play,
  Search,
  Trash2,
  XCircle,
} from "lucide-react";
import type { LogEntry } from "@/types";
import { cn, formatClock } from "@/lib/utils";
import { Button, Input } from "@/components/ui/primitives";

/**
 * Adapted from Motiq LiveLogStream:
 * - Auto-follow that never fights manual scrolling: scroll up to pause follow
 *   and reveal a "N new lines — jump to latest" control.
 * - Severity communicated via icon + monospace prefix + semantic color.
 */
interface LiveLogStreamProps {
  entries: LogEntry[];
  streaming?: boolean;
  onClear?: () => void;
  className?: string;
}

const LEVEL_STYLES: Record<
  LogEntry["level"],
  { short: string; cls: string; Icon: React.ComponentType<{ className?: string }> }
> = {
  debug: { short: "DBG", cls: "text-muted-foreground", Icon: Info },
  info: { short: "INFO", cls: "text-muted-foreground", Icon: Info },
  success: { short: "OK", cls: "text-success", Icon: CheckCircle2 },
  warning: { short: "WARN", cls: "text-warning", Icon: AlertTriangle },
  error: { short: "ERR", cls: "text-destructive", Icon: XCircle },
};

const FILTER_LEVELS: Array<{ id: "all" | LogEntry["level"]; label: string }> = [
  { id: "all", label: "All" },
  { id: "info", label: "Info" },
  { id: "success", label: "OK" },
  { id: "warning", label: "Warn" },
  { id: "error", label: "Err" },
];

export function LiveLogStream({
  entries,
  streaming = false,
  onClear,
  className,
}: LiveLogStreamProps) {
  const [levelFilter, setLevelFilter] = React.useState<"all" | LogEntry["level"]>("all");
  const [query, setQuery] = React.useState("");
  const [paused, setPaused] = React.useState(false);
  const [following, setFollowing] = React.useState(true);
  const [unseenCount, setUnseenCount] = React.useState(0);
  const [copied, setCopied] = React.useState(false);
  const scrollRef = React.useRef<HTMLDivElement>(null);
  const prevLenRef = React.useRef(entries.length);

  const filtered = React.useMemo(() => {
    const q = query.trim().toLowerCase();
    return entries.filter((e) => {
      if (levelFilter !== "all" && e.level !== levelFilter) return false;
      if (q && !e.message.toLowerCase().includes(q) && !e.source.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [entries, levelFilter, query]);

  React.useEffect(() => {
    const delta = entries.length - prevLenRef.current;
    prevLenRef.current = entries.length;
    if (delta <= 0) return;

    if (following && !paused && scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
      setUnseenCount(0);
    } else {
      setUnseenCount((c) => c + delta);
    }
  }, [entries.length, following, paused]);

  const handleScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    const atBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 28;
    setFollowing(atBottom);
    if (atBottom) setUnseenCount(0);
  };

  const jumpToLatest = () => {
    setPaused(false);
    setFollowing(true);
    setUnseenCount(0);
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  };

  const handleCopy = async () => {
    const txt = filtered
      .map((e) => `${formatClock(e.ts)} [${LEVEL_STYLES[e.level].short}] (${e.source}) ${e.message}`)
      .join("\n");
    try {
      await navigator.clipboard.writeText(txt);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // ignore
    }
  };

  return (
    <div
      className={cn(
        "relative flex flex-col overflow-hidden rounded-lg border border-border bg-card",
        className
      )}
    >
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-sidebar/80 px-3 py-2">
        <div className="flex items-center gap-2">
          <span className="inline-flex items-center gap-1.5 font-mono text-[11px] font-semibold text-foreground">
            <span
              className={cn(
                "h-1.5 w-1.5 rounded-full",
                streaming ? "bg-success animate-pulse" : "bg-muted-foreground/50"
              )}
            />
            Console Stream
          </span>
          <span className="font-mono text-[11px] tabular-nums text-muted-foreground">
            {filtered.length} lines
          </span>
          <div className="ml-1 flex items-center gap-0.5 rounded-md border border-border bg-background p-0.5">
            {FILTER_LEVELS.map((lv) => (
              <button
                key={lv.id}
                type="button"
                onClick={() => setLevelFilter(lv.id)}
                className={cn(
                  "rounded-xs px-2 py-0.5 font-mono text-[10px] font-medium transition-colors cursor-pointer",
                  levelFilter === lv.id
                    ? "bg-card-elevated text-foreground"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                {lv.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <div className="relative w-44">
            <Search className="pointer-events-none absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter logs..."
              className="h-7 pl-7 text-[11px]"
            />
          </div>
          <Button
            size="xs"
            variant="outline"
            onClick={() => setPaused((p) => !p)}
            title={paused ? "Resume auto-scroll" : "Pause auto-scroll"}
          >
            {paused ? <Play className="h-3 w-3" /> : <Pause className="h-3 w-3" />}
            {paused ? "Resume" : "Pause"}
          </Button>
          <Button size="xs" variant="outline" onClick={handleCopy}>
            {copied ? <Check className="h-3 w-3 text-success" /> : <Copy className="h-3 w-3" />}
            {copied ? "Copied" : "Copy"}
          </Button>
          {onClear && (
            <Button size="xs" variant="ghost" onClick={onClear} title="Clear logs">
              <Trash2 className="h-3 w-3" />
            </Button>
          )}
        </div>
      </div>

      {/* Viewport */}
      <div
        ref={scrollRef}
        onScroll={handleScroll}
        className="flex-1 overflow-y-auto overflow-x-auto p-3 font-mono text-[11.5px] leading-5"
      >
        {filtered.length === 0 ? (
          <div className="flex h-full min-h-48 flex-col items-center justify-center gap-1.5 text-center text-muted-foreground">
            <p className="text-xs font-medium text-foreground/80">No log lines yet</p>
            <p className="max-w-sm text-[11px]">
              Launch a model, reconnect a tunnel, run a burst benchmark, or save a preset to see live output streamed here.
            </p>
          </div>
        ) : (
          <div className="space-y-0.5">
            {filtered.map((entry) => {
              const meta = LEVEL_STYLES[entry.level] || LEVEL_STYLES.info;
              const Icon = meta.Icon;
              return (
                <div
                  key={entry.id}
                  className={cn(
                    "flex items-start gap-2 rounded-xs px-1.5 py-0.5 hover:bg-muted/40",
                    entry.level === "error" && "bg-destructive/8",
                    entry.level === "warning" && "bg-warning/6"
                  )}
                >
                  <span className="shrink-0 tabular-nums text-[10.5px] text-muted-foreground/70">
                    {formatClock(entry.ts)}
                  </span>
                  <span
                    className={cn(
                      "inline-flex w-12 shrink-0 items-center gap-1 text-[10px] font-semibold",
                      meta.cls
                    )}
                  >
                    <Icon className="h-3 w-3 shrink-0" />
                    {meta.short}
                  </span>
                  <span className="w-20 shrink-0 truncate text-[10.5px] text-accent-brand/85">
                    {entry.source}
                  </span>
                  <span className="whitespace-pre text-foreground/92">{entry.message}</span>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Jump to latest pill */}
      {(!following || paused) && unseenCount > 0 && (
        <button
          type="button"
          onClick={jumpToLatest}
          className="absolute bottom-3 right-4 inline-flex items-center gap-1.5 rounded-full border border-accent-brand/40 bg-card-elevated px-3 py-1 font-mono text-[11px] font-medium text-accent-brand shadow-md transition-colors hover:bg-muted cursor-pointer"
        >
          <ArrowDown className="h-3 w-3" />
          {unseenCount} new {unseenCount === 1 ? "line" : "lines"} · jump to latest
        </button>
      )}
    </div>
  );
}
