import * as React from "react";
import { Dialog as DialogPrimitive } from "radix-ui";
import { CornerDownLeft, Search } from "lucide-react";
import { cn } from "@/lib/utils";
import { Kbd } from "@/components/ui/kit";

export interface Command {
  id: string;
  group: string;
  label: string;
  hint?: string;
  Icon?: React.ComponentType<{ className?: string }>;
  keywords?: string;
  disabled?: boolean;
  run: () => void;
}

export function CommandPalette({
  open,
  onOpenChange,
  commands,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  commands: Command[];
}) {
  const [query, setQuery] = React.useState("");
  const [active, setActive] = React.useState(0);
  const listRef = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    if (open) {
      setQuery("");
      setActive(0);
    }
  }, [open]);

  const filtered = React.useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = commands.filter((c) => !c.disabled);
    if (!q) return list;
    return list
      .map((c) => {
        const hay = `${c.label} ${c.group} ${c.keywords ?? ""} ${c.hint ?? ""}`.toLowerCase();
        const idx = hay.indexOf(q);
        const words = q.split(/\s+/).every((w) => hay.includes(w));
        return { c, score: idx === 0 ? 0 : idx > 0 ? 1 : words ? 2 : 99 };
      })
      .filter((x) => x.score < 99)
      .sort((a, b) => a.score - b.score)
      .map((x) => x.c);
  }, [commands, query]);

  React.useEffect(() => setActive(0), [query]);

  React.useEffect(() => {
    listRef.current?.querySelector<HTMLElement>(`[data-idx="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [active]);

  const exec = (c: Command | undefined) => {
    if (!c) return;
    onOpenChange(false);
    setTimeout(() => c.run(), 0);
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((a) => Math.min(filtered.length - 1, a + 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((a) => Math.max(0, a - 1));
    } else if (e.key === "Enter") {
      e.preventDefault();
      exec(filtered[active]);
    }
  };

  let lastGroup = "";

  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-black/50 data-[state=open]:animate-[fade-in_120ms_ease-out]" />
        <DialogPrimitive.Content
          onKeyDown={onKeyDown}
          className="fixed top-[14vh] left-1/2 z-50 w-[min(600px,calc(100vw-2rem))] -translate-x-1/2 overflow-hidden rounded-xl border border-border-strong/70 bg-card shadow-2xl outline-none data-[state=open]:animate-[palette-in_160ms_cubic-bezier(0.32,0.72,0,1)]"
        >
          <DialogPrimitive.Title className="sr-only">Command palette</DialogPrimitive.Title>
          <DialogPrimitive.Description className="sr-only">Search pages and run actions</DialogPrimitive.Description>
          <div className="flex items-center gap-2.5 border-b border-border px-4">
            <Search className="h-4 w-4 shrink-0 text-muted-foreground" />
            <input
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search pages, launch models, run actions…"
              className="h-12 w-full bg-transparent text-sm text-foreground outline-none placeholder:text-muted-foreground/70"
              aria-label="Command search"
            />
            <Kbd>esc</Kbd>
          </div>
          <div ref={listRef} className="max-h-[52vh] overflow-y-auto p-1.5" role="listbox">
            {filtered.length === 0 && (
              <div className="px-3 py-10 text-center text-xs text-muted-foreground">No matching commands</div>
            )}
            {filtered.map((c, i) => {
              const header = c.group !== lastGroup ? c.group : null;
              lastGroup = c.group;
              const Icon = c.Icon;
              return (
                <React.Fragment key={c.id}>
                  {header && (
                    <div className="px-2.5 pt-2.5 pb-1 font-mono text-[10px] uppercase tracking-[0.08em] text-muted-foreground/75">
                      {header}
                    </div>
                  )}
                  <button
                    type="button"
                    role="option"
                    aria-selected={i === active}
                    data-idx={i}
                    onMouseMove={() => setActive(i)}
                    onClick={() => exec(c)}
                    className={cn(
                      "flex h-9 w-full cursor-pointer items-center justify-between gap-3 rounded-md px-2.5 text-left text-[13px] transition-colors",
                      i === active ? "bg-muted text-foreground" : "text-foreground/85"
                    )}
                  >
                    <span className="flex min-w-0 items-center gap-2.5">
                      {Icon && <Icon className="h-4 w-4 shrink-0 text-muted-foreground" />}
                      <span className="truncate">{c.label}</span>
                    </span>
                    <span className="flex shrink-0 items-center gap-2">
                      {c.hint && <span className="font-mono text-[11px] text-muted-foreground">{c.hint}</span>}
                      {i === active && <CornerDownLeft className="h-3.5 w-3.5 text-muted-foreground" />}
                    </span>
                  </button>
                </React.Fragment>
              );
            })}
          </div>
          <div className="flex items-center justify-between border-t border-border bg-sidebar/60 px-4 py-2 font-mono text-[10.5px] text-muted-foreground">
            <span className="flex items-center gap-1.5">
              <Kbd>↑</Kbd>
              <Kbd>↓</Kbd> navigate <Kbd className="ml-2">↵</Kbd> run
            </span>
            <span>{filtered.length} commands</span>
          </div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
