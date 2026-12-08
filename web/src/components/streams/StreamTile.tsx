import * as React from "react";
import { Check, ChevronRight, Copy, Maximize2 } from "lucide-react";
import type { StreamItem } from "@/types";
import { cn, formatNumber } from "@/lib/utils";
import { Drawer, KV } from "@/components/ui/kit";
import { fullStreamText, isActive, sourceLabel, StreamStatus, useCopy } from "./streamUtils";

/* -------------------------------------------------------------------------- */
/*                                 Stream tile                                */
/* -------------------------------------------------------------------------- */
export function StreamTile({ stream: s, onOpen, dense }: { stream: StreamItem; onOpen: () => void; dense?: boolean }) {
  const bodyRef = React.useRef<HTMLDivElement>(null);
  const pinnedRef = React.useRef(true);
  const [copied, copy] = useCopy();
  const active = isActive(s);

  React.useEffect(() => {
    if (active && pinnedRef.current && bodyRef.current) bodyRef.current.scrollTop = bodyRef.current.scrollHeight;
  }, [s.content_text, s.reasoning_chars, active]);

  const pct =
    s.progress != null ? Math.max(3, Math.min(100, s.progress * 100)) : s.status === "done" ? 100 : s.status === "streaming" ? 40 : 6;

  return (
    <article
      className={cn(
        "group flex min-w-0 flex-col bg-card transition-colors",
        s.status === "error" && "bg-destructive/[0.04]"
      )}
    >
      <header className="flex items-center justify-between gap-2 px-3 pt-2.5 pb-2">
        <button type="button" onClick={onOpen} className="flex min-w-0 cursor-pointer items-center gap-2 text-left">
          <span className="truncate text-[12.5px] font-medium text-foreground group-hover:underline group-hover:decoration-border-strong group-hover:underline-offset-2">
            {s.title}
          </span>
        </button>
        <div className="flex shrink-0 items-center gap-2.5">
          <span className="font-mono text-[12px] tabular-nums text-foreground">
            {s.status === "prefill" ? "—" : Math.round(s.tok_s)}
            <span className="ml-0.5 text-[10.5px] text-muted-foreground">tok/s</span>
          </span>
          <button
            type="button"
            aria-label="Copy output"
            onClick={() => copy(fullStreamText(s))}
            className="cursor-pointer text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100 hover:text-foreground focus-visible:opacity-100"
          >
            {copied ? <Check className="h-3.5 w-3.5 text-success" /> : <Copy className="h-3.5 w-3.5" />}
          </button>
          <button
            type="button"
            aria-label="Open details"
            onClick={onOpen}
            className="cursor-pointer text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100 hover:text-foreground focus-visible:opacity-100"
          >
            <Maximize2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </header>

      <div
        ref={bodyRef}
        onScroll={(e) => {
          const el = e.currentTarget;
          pinnedRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 24;
        }}
        className={cn(
          "overflow-y-auto border-y border-border/60 bg-background/35 px-3 py-2 font-mono text-[11.5px] leading-[1.65] text-foreground/85",
          dense ? "h-40" : "h-52"
        )}
      >
        {s.reasoning_chars > 0 && (
          <div className="mb-2 border-l-2 border-border-strong/70 pl-2.5 text-[11px] italic leading-relaxed text-muted-foreground line-clamp-3">
            {s.reasoning_text}
          </div>
        )}
        {s.status === "error" ? (
          <p className="text-destructive">{s.error || "Stream failed"}</p>
        ) : s.content_text ? (
          <div className="whitespace-pre-wrap break-words">
            {s.content_text}
            {s.status === "streaming" && <span className="ml-0.5 inline-block h-3 w-1.5 animate-pulse bg-accent-brand align-middle" />}
          </div>
        ) : (
          <span className="text-muted-foreground/75">
            {s.status === "prefill" ? `Prefilling ${formatNumber(s.prompt_tokens)} prompt tokens…` : s.reasoning_chars > 0 ? "Thinking…" : "Waiting for first token…"}
          </span>
        )}
      </div>

      <footer className="px-3 pt-2 pb-2.5">
        <div className="flex items-center justify-between gap-2 font-mono text-[10.5px] tabular-nums text-muted-foreground">
          <span className="flex min-w-0 items-center gap-2.5 truncate">
            <StreamStatus s={s} />
            {s.ttft_ms != null && <span>ttft {Math.round(s.ttft_ms)}ms</span>}
            {s.cache_hit_pct != null && <span className="text-success" title="Prefix cache hit">{s.cache_hit_pct}% hit</span>}
          </span>
          <span className="shrink-0">
            {formatNumber(s.tokens)} tok · {s.duration_s.toFixed(1)}s
          </span>
        </div>
        <div className="mt-2 h-[2px] w-full overflow-hidden rounded-full bg-muted">
          <div
            className={cn(
              "h-full rounded-full transition-[width] duration-300",
              s.status === "error" ? "bg-destructive" : s.status === "done" ? "bg-muted-foreground/50" : s.status === "prefill" ? "animate-pulse bg-warning" : "bg-accent-brand"
            )}
            style={{ width: `${pct}%` }}
          />
        </div>
      </footer>
    </article>
  );
}

/* -------------------------------------------------------------------------- */
/*                                Stream drawer                               */
/* -------------------------------------------------------------------------- */
export function StreamDrawer({ stream: s, onClose }: { stream: StreamItem | null; onClose: () => void }) {
  const [copied, copy] = useCopy();
  const [showReasoning, setShowReasoning] = React.useState(false);

  // Timeline milestones
  const ttftS = s?.ttft_ms != null ? s.ttft_ms / 1000 : null;
  const total = s ? Math.max(s.duration_s, 0.001) : 1;

  return (
    <Drawer
      open={Boolean(s)}
      onOpenChange={(o) => !o && onClose()}
      title={s?.title ?? ""}
      description={s ? `${s.model} · ${sourceLabel(s)} · ${s.id}` : undefined}
    >
      {s && (
        <div className="space-y-5 p-5">
          <div className="flex items-center justify-between">
            <StreamStatus s={s} className="text-[12px]" />
            <button
              type="button"
              onClick={() => copy(fullStreamText(s))}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-border px-2 py-1 font-mono text-[11px] text-muted-foreground transition-colors hover:border-border-strong hover:text-foreground"
            >
              {copied ? <Check className="h-3 w-3 text-success" /> : <Copy className="h-3 w-3" />}
              {copied ? "copied" : "copy output"}
            </button>
          </div>

          <div className="grid grid-cols-3 gap-px overflow-hidden rounded-lg border border-border bg-border">
            {[
              ["tok/s", s.status === "prefill" ? "—" : Math.round(s.tok_s)],
              ["Peak", Math.round(s.peak_tok_s)],
              ["Tokens", `${formatNumber(s.tokens)}${s.max_tokens ? ` / ${formatNumber(s.max_tokens)}` : ""}`],
              ["TTFT", s.ttft_ms != null ? `${Math.round(s.ttft_ms)} ms` : "—"],
              ["Prompt", formatNumber(s.prompt_tokens)],
              ["Cached", s.cached_tokens != null ? `${formatNumber(s.cached_tokens)} · ${s.cache_hit_pct}%` : "—"],
            ].map(([k, v]) => (
              <div key={String(k)} className="bg-card px-3 py-2.5">
                <KV label={k}>{v}</KV>
              </div>
            ))}
          </div>

          {/* Timeline */}
          <div>
            <div className="mb-2 flex justify-between font-mono text-[10.5px] text-muted-foreground">
              <span>request</span>
              <span>{s.duration_s.toFixed(2)}s</span>
            </div>
            <div className="relative h-2 w-full overflow-hidden rounded-full bg-muted">
              {ttftS == null && s.status === "prefill" && <div className="absolute inset-0 animate-pulse bg-warning/60" />}
              {ttftS != null && (
                <div className="absolute inset-y-0 left-0 bg-warning/70" style={{ width: `${Math.min(100, (ttftS / total) * 100)}%` }} title="Prefill" />
              )}
              {ttftS != null && (
                <div
                  className={cn("absolute inset-y-0", s.status === "error" ? "bg-destructive" : "bg-accent-brand")}
                  style={{ left: `${Math.min(100, (ttftS / total) * 100)}%`, right: 0 }}
                  title="Decode"
                />
              )}
            </div>
            <div className="mt-1.5 flex gap-4 font-mono text-[10.5px] text-muted-foreground">
              <span className="inline-flex items-center gap-1.5"><span className="h-1.5 w-1.5 rounded-full bg-warning/70" /> prefill {ttftS != null ? `${ttftS.toFixed(2)}s` : "…"}</span>
              <span className="inline-flex items-center gap-1.5"><span className="h-1.5 w-1.5 rounded-full bg-accent-brand" /> decode {ttftS != null ? `${Math.max(0, s.duration_s - ttftS).toFixed(2)}s` : "—"}</span>
            </div>
          </div>

          {s.reasoning_chars > 0 && (
            <div className="rounded-lg border border-border">
              <button
                type="button"
                onClick={() => setShowReasoning((v) => !v)}
                className="flex w-full cursor-pointer items-center justify-between px-3 py-2 text-left text-xs text-muted-foreground transition-colors hover:text-foreground"
              >
                <span className="inline-flex items-center gap-1.5">
                  <ChevronRight className={cn("h-3.5 w-3.5 transition-transform", showReasoning && "rotate-90")} />
                  Reasoning
                </span>
                <span className="font-mono text-[10.5px] tabular-nums">{formatNumber(s.reasoning_chars)} chars</span>
              </button>
              {showReasoning && (
                <div className="max-h-56 overflow-y-auto border-t border-border px-3 py-2.5 font-mono text-[11.5px] leading-relaxed whitespace-pre-wrap text-muted-foreground">
                  {s.reasoning_text}
                </div>
              )}
            </div>
          )}

          <div>
            <div className="mb-2 font-mono text-[10px] uppercase tracking-[0.08em] text-muted-foreground">Output</div>
            <div className="rounded-lg border border-border bg-background/50 p-3.5 font-mono text-[12px] leading-[1.7] whitespace-pre-wrap break-words text-foreground/90">
              {s.status === "error" ? <span className="text-destructive">{s.error}</span> : s.content_text || <span className="text-muted-foreground">No output yet…</span>}
              {s.status === "streaming" && <span className="ml-0.5 inline-block h-3 w-1.5 animate-pulse bg-accent-brand align-middle" />}
            </div>
          </div>
        </div>
      )}
    </Drawer>
  );
}
