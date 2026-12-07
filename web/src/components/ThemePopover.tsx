import * as React from "react";
import { Check, Monitor, Moon, Palette, SlidersHorizontal, Sun } from "lucide-react";
import { Popover } from "radix-ui";
import {
  THEME_ACCENTS,
  THEME_PALETTES,
  type AppearanceConfig,
  type ThemeMode,
} from "@/lib/theme";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/primitives";

interface ThemePopoverProps {
  appearance: AppearanceConfig;
  isDark: boolean;
  onUpdate: (patch: Partial<AppearanceConfig>) => void;
  onOpenFullAppearance: () => void;
}

const MODES: Array<{ id: ThemeMode; label: string; Icon: React.ComponentType<{ className?: string }> }> = [
  { id: "system", label: "System", Icon: Monitor },
  { id: "light", label: "Light", Icon: Sun },
  { id: "dark", label: "Dark", Icon: Moon },
];

export function ThemePopover({
  appearance,
  isDark,
  onUpdate,
  onOpenFullAppearance,
}: ThemePopoverProps) {
  const [open, setOpen] = React.useState(false);

  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger asChild>
        <Button
          size="icon"
          variant="ghost"
          aria-label="Theme & appearance"
          title="Theme & appearance"
          className="relative"
        >
          <Palette className="h-3.5 w-3.5" />
          <span
            className="absolute right-1 bottom-1 h-1.5 w-1.5 rounded-full bg-accent-brand ring-1 ring-sidebar"
            aria-hidden
          />
        </Button>
      </Popover.Trigger>

      <Popover.Portal>
        <Popover.Content
          side="bottom"
          align="end"
          sideOffset={8}
          collisionPadding={12}
          className="z-50 w-[320px] rounded-lg border border-border-strong bg-card p-3 shadow-xl outline-none"
        >
          <div className="space-y-3">
            {/* 3-Way Mode Pill (Kibo UI inspired) */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                  Color Mode
                </span>
                <span className="font-mono text-[10px] text-muted-foreground">
                  {appearance.mode === "system" ? (isDark ? "auto · dark" : "auto · light") : appearance.mode}
                </span>
              </div>
              <div className="grid grid-cols-3 gap-1 rounded-md border border-border bg-sidebar p-0.5">
                {MODES.map(({ id, label, Icon }) => {
                  const active = appearance.mode === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => onUpdate({ mode: id })}
                      className={cn(
                        "inline-flex items-center justify-center gap-1.5 rounded-sm py-1 text-[11px] font-medium transition-colors cursor-pointer",
                        active
                          ? "bg-card-elevated text-foreground"
                          : "text-muted-foreground hover:text-foreground"
                      )}
                    >
                      <Icon className="h-3 w-3" />
                      {label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 6 Curated Palettes */}
            <div className="space-y-1.5">
              <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                Palette
              </span>
              <div className="grid grid-cols-2 gap-1.5">
                {THEME_PALETTES.map((p) => {
                  const sw = isDark ? p.preview.dark : p.preview.light;
                  const active = appearance.palette === p.id;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => onUpdate({ palette: p.id })}
                      className={cn(
                        "flex items-center justify-between gap-2 rounded-md border px-2 py-1.5 text-left transition-colors cursor-pointer",
                        active
                          ? "border-accent-brand/60 bg-card-elevated text-foreground"
                          : "border-border bg-sidebar/55 text-muted-foreground hover:border-border-strong hover:text-foreground"
                      )}
                    >
                      <span className="flex items-center gap-1.5 min-w-0">
                        <span className="flex -space-x-1 shrink-0" aria-hidden>
                          <span
                            className="h-3 w-3 rounded-full border border-white/15"
                            style={{ backgroundColor: sw.bg }}
                          />
                          <span
                            className="h-3 w-3 rounded-full border border-white/15"
                            style={{ backgroundColor: sw.card }}
                          />
                          <span
                            className="h-3 w-3 rounded-full border border-white/15"
                            style={{ backgroundColor: sw.accent }}
                          />
                        </span>
                        <span className="truncate text-[11.5px] font-medium">{p.name}</span>
                      </span>
                      {active && <Check className="h-3 w-3 shrink-0 text-accent-brand" />}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Accent Override Swatches */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                  Accent
                </span>
                <span className="font-mono text-[10px] text-muted-foreground">
                  {THEME_ACCENTS.find((a) => a.id === appearance.accent)?.label}
                </span>
              </div>
              <div className="flex items-center justify-between gap-1 rounded-md border border-border bg-sidebar/55 px-2 py-1.5">
                {THEME_ACCENTS.map((a) => {
                  const active = appearance.accent === a.id;
                  const swatch = isDark ? a.swatchDark : a.swatchLight;
                  return (
                    <button
                      key={a.id}
                      type="button"
                      title={a.label}
                      aria-label={`Accent ${a.label}`}
                      onClick={() => onUpdate({ accent: a.id })}
                      className={cn(
                        "relative flex h-5 w-5 items-center justify-center rounded-full transition-transform cursor-pointer",
                        active ? "ring-2 ring-foreground ring-offset-2 ring-offset-card scale-105" : "hover:scale-110"
                      )}
                      style={{ background: swatch }}
                    />
                  );
                })}
              </div>
            </div>

            {/* Quick Density + Full Settings */}
            <div className="flex items-center justify-between gap-2 border-t border-border pt-2.5">
              <div className="flex items-center gap-1 rounded-md border border-border bg-sidebar p-0.5">
                {(["comfortable", "compact"] as const).map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => onUpdate({ density: d })}
                    className={cn(
                      "rounded-xs px-2 py-0.5 font-mono text-[10px] font-medium capitalize transition-colors cursor-pointer",
                      appearance.density === d
                        ? "bg-card-elevated text-foreground"
                        : "text-muted-foreground hover:text-foreground"
                    )}
                  >
                    {d === "comfortable" ? "Comfy" : "Compact"}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  onOpenFullAppearance();
                }}
                className="inline-flex items-center gap-1 font-mono text-[10.5px] text-muted-foreground hover:text-foreground cursor-pointer"
              >
                <SlidersHorizontal className="h-3 w-3" />
                Customize
              </button>
            </div>
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
