import * as React from "react";
import { Dialog as DialogPrimitive } from "radix-ui";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";

/* -------------------------------------------------------------------------- */
/*  Surface: one bordered plate whose children are separated by 1px hairlines */
/*  (gap-px over a border-colored background) — FleetWatch-style seamless grid */
/* -------------------------------------------------------------------------- */
export function Surface({ className, children }: { className?: string; children: React.ReactNode }) {
  return (
    <div
      className={cn(
        "grid gap-px overflow-hidden rounded-lg border border-border bg-card [&>*]:shadow-[0_0_0_1px_var(--border)]",
        className
      )}
    >
      {children}
    </div>
  );
}

export function Panel({
  className,
  children,
  as: Tag = "section",
}: {
  className?: string;
  children: React.ReactNode;
  as?: "section" | "div" | "article";
}) {
  return <Tag className={cn("flex min-w-0 flex-col bg-card", className)}>{children}</Tag>;
}

export function PanelHeader({
  title,
  icon: Icon,
  meta,
  actions,
  className,
}: {
  title: React.ReactNode;
  icon?: React.ComponentType<{ className?: string }>;
  meta?: React.ReactNode;
  actions?: React.ReactNode;
  className?: string;
}) {
  return (
    <header className={cn("flex min-h-11 items-center justify-between gap-3 px-4 pt-3 pb-2", className)}>
      <div className="flex min-w-0 items-center gap-2">
        {Icon && <Icon className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />}
        <h2 className="truncate text-[13px] font-medium tracking-tight text-foreground">{title}</h2>
        {meta && <span className="truncate font-mono text-[11px] text-muted-foreground">{meta}</span>}
      </div>
      {actions && <div className="flex shrink-0 items-center gap-1.5">{actions}</div>}
    </header>
  );
}

export function Eyebrow({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <div className={cn("font-mono text-[10px] font-medium uppercase tracking-[0.08em] text-muted-foreground", className)}>
      {children}
    </div>
  );
}

/* ------------------------------ Status dot ------------------------------ */
export type DotTone = "success" | "warning" | "destructive" | "brand" | "muted";
const DOT: Record<DotTone, string> = {
  success: "bg-success",
  warning: "bg-warning",
  destructive: "bg-destructive",
  brand: "bg-accent-brand",
  muted: "bg-muted-foreground/50",
};
export function StatusDot({ tone, pulse, className }: { tone: DotTone; pulse?: boolean; className?: string }) {
  return (
    <span className={cn("relative inline-flex h-1.5 w-1.5 shrink-0", className)}>
      {pulse && <span className={cn("absolute inset-0 animate-ping rounded-full opacity-60", DOT[tone])} />}
      <span className={cn("relative inline-flex h-1.5 w-1.5 rounded-full", DOT[tone])} />
    </span>
  );
}

/* -------------------------- Segmented bar meter -------------------------- */
export interface MeterSegment {
  value: number;
  tone: "brand" | "success" | "warning" | "destructive" | "muted";
  label?: string;
}
const SEG: Record<MeterSegment["tone"], string> = {
  brand: "bg-accent-brand",
  success: "bg-success",
  warning: "bg-warning",
  destructive: "bg-destructive",
  muted: "bg-muted-foreground/35",
};
export function Meter({
  segments,
  max = 100,
  className,
  height = "h-1.5",
}: {
  segments: MeterSegment[];
  max?: number;
  className?: string;
  height?: string;
}) {
  return (
    <div className={cn("flex w-full gap-0.5 overflow-hidden rounded-[2px] bg-muted", height, className)}>
      {segments.map((s, i) =>
        s.value > 0 ? (
          <div
            key={i}
            title={s.label}
            className={cn("h-full transition-[width] duration-500 ease-out first:rounded-l-[2px]", SEG[s.tone])}
            style={{ width: `${Math.min(100, (s.value / max) * 100)}%` }}
          />
        ) : null
      )}
    </div>
  );
}

/** Tick meter: N discrete ticks, filled up to value — reads well at a glance for % gauges. */
export function TickMeter({
  value,
  ticks = 32,
  tone = "brand",
  className,
}: {
  value: number | null;
  ticks?: number;
  tone?: MeterSegment["tone"];
  className?: string;
}) {
  const filled = value === null ? 0 : Math.round((Math.max(0, Math.min(100, value)) / 100) * ticks);
  return (
    <div className={cn("flex h-5 items-end gap-[2px]", className)} aria-hidden>
      {Array.from({ length: ticks }, (_, i) => (
        <span
          key={i}
          className={cn(
            "h-full flex-1 rounded-[1px] transition-colors duration-300",
            i < filled ? SEG[tone] : "bg-muted"
          )}
        />
      ))}
    </div>
  );
}

/* ---------------------------- Segmented control --------------------------- */
export function Segmented<T extends string | number>({
  value,
  onChange,
  options,
  disabled,
  size = "sm",
  className,
  "aria-label": ariaLabel,
}: {
  value: T;
  onChange: (v: T) => void;
  options: ReadonlyArray<{ value: T; label: React.ReactNode }>;
  disabled?: boolean;
  size?: "xs" | "sm";
  className?: string;
  "aria-label"?: string;
}) {
  return (
    <div
      role="radiogroup"
      aria-label={ariaLabel}
      className={cn("inline-flex items-center rounded-md border border-border bg-background p-0.5", className)}
    >
      {options.map((o) => {
        const active = o.value === value;
        return (
          <button
            key={String(o.value)}
            type="button"
            role="radio"
            aria-checked={active}
            disabled={disabled}
            onClick={() => onChange(o.value)}
            className={cn(
              "inline-flex cursor-pointer items-center gap-1 rounded-[calc(var(--radius-md)-2px)] font-mono font-medium tabular-nums whitespace-nowrap transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-50",
              size === "xs" ? "h-5 px-1.5 text-[10.5px]" : "h-6 px-2 text-[11px]",
              active
                ? "bg-foreground font-semibold text-background"
                : "text-muted-foreground hover:bg-muted/60 hover:text-foreground"
            )}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

/* ---------------------------------- Kbd ---------------------------------- */
export function Kbd({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <kbd
      className={cn(
        "inline-flex h-4.5 min-w-4.5 items-center justify-center rounded-[3px] border border-border bg-muted/60 px-1 font-mono text-[10px] font-medium text-muted-foreground",
        className
      )}
    >
      {children}
    </kbd>
  );
}

/* --------------------------------- Drawer -------------------------------- */
export function Drawer({
  open,
  onOpenChange,
  title,
  description,
  children,
  width = "w-[min(560px,100vw)]",
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  title: React.ReactNode;
  description?: React.ReactNode;
  children: React.ReactNode;
  width?: string;
}) {
  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-40 bg-black/45 backdrop-blur-[1px] data-[state=open]:animate-[fade-in_160ms_ease-out]" />
        <DialogPrimitive.Content
          className={cn(
            "fixed inset-y-0 right-0 z-50 flex flex-col border-l border-border bg-card shadow-2xl outline-none data-[state=open]:animate-[drawer-in_220ms_cubic-bezier(0.32,0.72,0,1)]",
            width
          )}
        >
          <div className="flex items-start justify-between gap-3 border-b border-border px-5 py-4">
            <div className="min-w-0">
              <DialogPrimitive.Title className="truncate text-sm font-medium text-foreground">{title}</DialogPrimitive.Title>
              {description ? (
                <DialogPrimitive.Description className="mt-0.5 truncate font-mono text-[11px] text-muted-foreground">
                  {description}
                </DialogPrimitive.Description>
              ) : (
                <DialogPrimitive.Description className="sr-only">Details</DialogPrimitive.Description>
              )}
            </div>
            <DialogPrimitive.Close
              className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
              aria-label="Close"
            >
              <X className="h-4 w-4" />
            </DialogPrimitive.Close>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto">{children}</div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

/* ------------------------------ Key / value ------------------------------ */
export function KV({
  label,
  children,
  className,
  mono = true,
}: {
  label: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  mono?: boolean;
}) {
  return (
    <div className={cn("min-w-0", className)}>
      <Eyebrow className="normal-case tracking-normal text-[11px] font-normal">{label}</Eyebrow>
      <div className={cn("mt-0.5 truncate text-[13px] text-foreground", mono && "font-mono tabular-nums")}>{children}</div>
    </div>
  );
}

/* ------------------------------- Empty state ------------------------------ */
export function EmptyState({
  icon: Icon,
  title,
  children,
  action,
  className,
}: {
  icon: React.ComponentType<{ className?: string }>;
  title: React.ReactNode;
  children?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-col items-center justify-center px-6 py-12 text-center", className)}>
      <span className="flex h-9 w-9 items-center justify-center rounded-md border border-border bg-muted/50">
        <Icon className="h-4 w-4 text-muted-foreground" />
      </span>
      <h3 className="mt-3 text-[13px] font-medium text-foreground">{title}</h3>
      {children && <p className="mt-1 max-w-sm text-xs leading-relaxed text-muted-foreground">{children}</p>}
      {action && <div className="mt-4 flex items-center gap-2">{action}</div>}
    </div>
  );
}
