import * as React from "react";
import type { StreamItem } from "@/types";
import { cn } from "@/lib/utils";
import { StatusDot, type DotTone } from "@/components/ui/kit";

export function streamTone(s: StreamItem): DotTone {
  if (s.status === "streaming") return "success";
  if (s.status === "prefill") return "warning";
  if (s.status === "error") return "destructive";
  return "muted";
}

export function isActive(s: StreamItem) {
  return s.status === "streaming" || s.status === "prefill";
}

export function StreamStatus({ s, className }: { s: StreamItem; className?: string }) {
  const tone = streamTone(s);
  const label = s.status === "streaming" ? "streaming" : s.status === "prefill" ? "prefill" : s.status === "error" ? "error" : "done";
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 font-mono text-[10.5px]",
        tone === "success" && "text-success",
        tone === "warning" && "text-warning",
        tone === "destructive" && "text-destructive",
        tone === "muted" && "text-muted-foreground",
        className
      )}
    >
      <StatusDot tone={tone} pulse={isActive(s)} />
      {label}
    </span>
  );
}

/** Inline bar proportional to tok/s vs a reference max — makes the table scannable. */
export function RateBar({ value, max, className }: { value: number; max: number; className?: string }) {
  const pct = max > 0 ? Math.min(100, (value / max) * 100) : 0;
  return (
    <div className={cn("h-1 w-full overflow-hidden rounded-full bg-muted", className)}>
      <div className="h-full rounded-full bg-accent-brand transition-[width] duration-300" style={{ width: `${pct}%` }} />
    </div>
  );
}

export function sourceLabel(s: StreamItem) {
  return s.source === "burst" ? "burst" : s.api_format;
}

export function useCopy(): [boolean, (text: string) => void] {
  const [copied, setCopied] = React.useState(false);
  const copy = React.useCallback((text: string) => {
    void navigator.clipboard.writeText(text).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1400);
    });
  }, []);
  return [copied, copy];
}

export function fullStreamText(s: StreamItem) {
  return s.reasoning_text && s.content_text
    ? `<think>\n${s.reasoning_text}\n</think>\n\n${s.content_text}`
    : s.content_text || s.reasoning_text || "";
}
