import * as React from "react";
import { Check, ChevronDown, ChevronRight } from "lucide-react";
import type { StreamItem } from "@/types";
import { cn, formatNumber } from "@/lib/utils";
import { Badge } from "@/components/ui/primitives";

interface StreamCardProps {
  stream: StreamItem;
  dense?: boolean;
}

export function StreamCard({ stream, dense = false }: StreamCardProps) {
  const [reasoningOpen, setReasoningOpen] = React.useState(false);
  const [copied, setCopied] = React.useState(false);
  const bodyRef = React.useRef<HTMLDivElement>(null);
  const userScrolledRef = React.useRef(false);

  const isStreaming = stream.status === "streaming";
  const isPrefill = stream.status === "prefill";
  const isDone = stream.status === "done";
  const isError = stream.status === "error";

  React.useEffect(() => {
    if ((isStreaming || isPrefill) && !userScrolledRef.current && bodyRef.current) {
      bodyRef.current.scrollTop = bodyRef.current.scrollHeight;
    }
  }, [stream.content_text, stream.reasoning_chars, isStreaming, isPrefill]);

  const handleScroll = () => {
    const el = bodyRef.current;
    if (!el) return;
    const atBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 20;
    userScrolledRef.current = !atBottom;
  };

  const handleCopy = async () => {
    const full =
      stream.reasoning_text && stream.content_text
        ? `<think>\n${stream.reasoning_text}\n</think>\n\n${stream.content_text}`
        : stream.content_text || stream.reasoning_text || "";
    try {
      await navigator.clipboard.writeText(full);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // ignore
    }
  };

  const progressPct =
    stream.progress !== null
      ? Math.max(4, Math.min(100, Math.round(stream.progress * 100)))
      : isDone
        ? 100
        : isStreaming
          ? Math.min(92, Math.max(12, Math.round((stream.tokens / 320) * 100)))
          : 8;

  return (
    <article
      className={cn(
        "group flex flex-col overflow-hidden rounded-lg border bg-card transition-colors duration-150",
        isStreaming
          ? "border-border-strong/90"
          : isError
            ? "border-destructive/45"
            : "border-border hover:border-border-strong/80"
      )}
    >
      {/* Card Header */}
      <header className="flex items-center justify-between gap-2 border-b border-border/80 bg-sidebar/55 px-2.5 py-2">
        <div className="flex min-w-0 flex-1 items-center gap-1.5">
          <span
            className={cn(
              "h-1.5 w-1.5 shrink-0 rounded-full",
              isStreaming
                ? "bg-success"
                : isPrefill
                  ? "bg-warning animate-pulse"
                  : isError
                    ? "bg-destructive"
                    : "bg-muted-foreground/55"
            )}
          />
          <h3
            title={stream.title}
            className="truncate text-[11.5px] font-medium text-foreground/95"
          >
            {stream.title}
          </h3>
        </div>

        <div className="flex shrink-0 items-center gap-1.5 font-mono text-[10px] tabular-nums">
          {isStreaming && (
            <Badge variant="success" dot="success" pulse className="px-1.5 py-0 text-[9px]">
              STREAMING
            </Badge>
          )}
          {isPrefill && (
            <Badge variant="warning" dot="warning" pulse className="px-1.5 py-0 text-[9px]">
              PREFILL
            </Badge>
          )}
          {isDone && (
            <Badge variant="outline" className="px-1.5 py-0 text-[9px]">
              DONE
            </Badge>
          )}
          {isError && (
            <Badge variant="destructive" className="px-1.5 py-0 text-[9px]">
              ERR
            </Badge>
          )}

          <span className="text-muted-foreground">
            <strong className="font-semibold text-foreground">{formatNumber(stream.tokens)}</strong>{" "}
            <span className="hidden 2xl:inline">tok</span>
          </span>

          <span className="font-semibold text-foreground">
            {Math.round(stream.tok_s)}
            <span className="ml-0.5 font-normal text-muted-foreground">tok/s</span>
          </span>

          <span className="hidden text-muted-foreground/85 xl:inline">
            pk {Math.round(stream.peak_tok_s)}
          </span>

          <button
            type="button"
            onClick={handleCopy}
            aria-label="Copy stream output"
            className="inline-flex h-5 items-center gap-1 rounded-xs border border-border bg-card px-1.5 font-mono text-[9.5px] font-medium uppercase tracking-wide text-muted-foreground transition-colors hover:border-border-strong hover:text-foreground cursor-pointer"
          >
            {copied ? (
              <span className="inline-flex items-center gap-0.5 text-success">
                <Check className="h-2.5 w-2.5" />
                OK
              </span>
            ) : (
              <span>COPY</span>
            )}
          </button>
        </div>
      </header>

      {/* Output Body */}
      <div
        ref={bodyRef}
        data-stream-body
        onScroll={handleScroll}
        className={cn(
          "flex-1 overflow-y-auto px-3 py-2.5 font-mono text-[11.5px] leading-[1.6] text-foreground/88",
          dense ? "h-44" : "h-56"
        )}
      >
        {stream.reasoning_chars > 0 && (
          <div className="mb-2 rounded-md border border-border/80 bg-sidebar/65">
            <button
              type="button"
              onClick={() => setReasoningOpen((v) => !v)}
              className="flex w-full items-center justify-between gap-2 px-2.5 py-1.5 text-left font-mono text-[10.5px] text-muted-foreground transition-colors hover:text-foreground cursor-pointer"
            >
              <span className="inline-flex items-center gap-1 italic">
                {reasoningOpen ? (
                  <ChevronDown className="h-3 w-3 shrink-0" />
                ) : (
                  <ChevronRight className="h-3 w-3 shrink-0" />
                )}
                Reasoning
                {isStreaming && !stream.content_text && (
                  <span className="ml-1 inline-block h-1.5 w-1.5 animate-pulse rounded-full bg-accent-brand" />
                )}
              </span>
              <span className="tabular-nums text-[10px] text-muted-foreground/80">
                {formatNumber(stream.reasoning_chars)} chars
              </span>
            </button>
            {reasoningOpen && (
              <div className="max-h-36 overflow-y-auto border-t border-border/70 px-2.5 py-2 whitespace-pre-wrap text-[11px] leading-relaxed text-muted-foreground">
                {stream.reasoning_text}
              </div>
            )}
          </div>
        )}

        {isError ? (
          <p className="text-destructive">{stream.error || "Stream failed"}</p>
        ) : stream.content_text ? (
          <div className="whitespace-pre-wrap break-words">
            {stream.content_text}
            {isStreaming && (
              <span className="ml-0.5 inline-block h-3 w-1.5 align-middle bg-accent-brand/80 animate-pulse" />
            )}
          </div>
        ) : isPrefill ? (
          <span className="text-muted-foreground/75">Prefilling prompt...</span>
        ) : stream.reasoning_chars > 0 ? (
          <span className="text-muted-foreground/75">Thinking...</span>
        ) : (
          <span className="text-muted-foreground/65">Waiting for first token...</span>
        )}
      </div>

      {/* Micro telemetry footer + hairline progress bar */}
      <footer className="border-t border-border/60 bg-sidebar/35 px-2.5 pt-1.5 pb-2">
        <div className="mb-1.5 flex items-center justify-between gap-2 font-mono text-[10px] tabular-nums text-muted-foreground">
          <div className="flex items-center gap-2 truncate">
            <span className="uppercase text-muted-foreground/75">
              {stream.source === "client" ? stream.api_format : "burst"}
            </span>
            {stream.ttft_ms !== null && <span>TTFT {Math.round(stream.ttft_ms)}ms</span>}
            {stream.cache_hit_pct !== null && (
              <span className="text-success">{stream.cache_hit_pct}% cache</span>
            )}
          </div>
          <span>{stream.duration_s.toFixed(1)}s</span>
        </div>
        <div className="h-[2.5px] w-full overflow-hidden rounded-full bg-muted">
          <div
            className={cn(
              "h-full rounded-full transition-all duration-200",
              isError
                ? "bg-destructive"
                : isDone
                  ? "bg-success/80"
                  : isPrefill
                    ? "bg-warning animate-pulse"
                    : "bg-accent-brand"
            )}
            style={{ width: `${progressPct}%` }}
          />
        </div>
      </footer>
    </article>
  );
}
