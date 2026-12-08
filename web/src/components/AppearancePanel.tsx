import { Check, Palette, RotateCcw } from "lucide-react";
import {
  DEFAULT_APPEARANCE,
  THEME_ACCENTS,
  THEME_PALETTES,
  type AppearanceConfig,
  type ThemeDensity,
  type ThemeMode,
  type ThemeRadius,
} from "@/lib/theme";
import { cn } from "@/lib/utils";
import { Badge, Button, Separator } from "@/components/ui/primitives";

interface AppearancePanelProps {
  appearance: AppearanceConfig;
  isDark: boolean;
  onUpdate: (patch: Partial<AppearanceConfig>) => void;
  onReset: () => void;
}

/**
 * Miniature SVG mode preview cards inspired by coss ui p-radio-group-6.
 */
function ModePreviewSvg({ mode }: { mode: ThemeMode }) {
  if (mode === "system") {
    return (
      <svg aria-hidden viewBox="0 0 112 68" className="h-full w-full" fill="none">
        <rect x="0" y="0" width="56" height="68" fill="#f4f2ee" />
        <rect x="56" y="0" width="56" height="68" fill="#11100f" />
        <rect x="8" y="10" width="48" height="58" rx="4" fill="#ffffff" stroke="#dedad2" />
        <rect x="16" y="19" width="28" height="6" rx="2" fill="#d4cfc7" />
        <rect x="16" y="30" width="34" height="14" rx="2" fill="#eeebe5" />
        <rect x="16" y="49" width="24" height="4" rx="2" fill="#c78328" />
        <rect x="56" y="10" width="48" height="58" rx="4" fill="#1a1816" stroke="#2f2b27" />
        <rect x="64" y="19" width="28" height="6" rx="2" fill="#3a3530" />
        <rect x="64" y="30" width="34" height="14" rx="2" fill="#25221f" />
        <rect x="64" y="49" width="28" height="4" rx="2" fill="#e5a64e" />
      </svg>
    );
  }
  const dark = mode === "dark";
  return (
    <svg aria-hidden viewBox="0 0 112 68" className="h-full w-full" fill="none">
      <rect width="112" height="68" fill={dark ? "#11100f" : "#f4f2ee"} />
      <rect x="0" y="0" width="26" height="68" fill={dark ? "#171513" : "#eae6df"} />
      <rect x="6" y="10" width="14" height="4" rx="1.5" fill={dark ? "#e5a64e" : "#b8741e"} />
      <rect x="6" y="20" width="14" height="3" rx="1.5" fill={dark ? "#3b3632" : "#cdc7be"} />
      <rect x="6" y="27" width="11" height="3" rx="1.5" fill={dark ? "#2c2825" : "#dad5cd"} />
      <rect
        x="34"
        y="10"
        width="70"
        height="18"
        rx="3"
        fill={dark ? "#1c1a17" : "#ffffff"}
        stroke={dark ? "#2f2b27" : "#dedad2"}
      />
      <rect x="40" y="16" width="22" height="5" rx="1.5" fill={dark ? "#ede8e1" : "#24201c"} />
      <path
        d="M72 23 L80 18 L88 20 L98 14"
        stroke={dark ? "#e5a64e" : "#b8741e"}
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <rect
        x="34"
        y="34"
        width="33"
        height="26"
        rx="3"
        fill={dark ? "#1c1a17" : "#ffffff"}
        stroke={dark ? "#2f2b27" : "#dedad2"}
      />
      <rect
        x="71"
        y="34"
        width="33"
        height="26"
        rx="3"
        fill={dark ? "#1c1a17" : "#ffffff"}
        stroke={dark ? "#2f2b27" : "#dedad2"}
      />
    </svg>
  );
}

function PalettePreviewSvg({
  colors,
}: {
  colors: { bg: string; sidebar: string; card: string; border: string; accent: string; ink: string };
}) {
  return (
    <svg aria-hidden viewBox="0 0 160 72" className="h-full w-full" fill="none">
      <rect width="160" height="72" fill={colors.bg} />
      <rect x="0" y="0" width="34" height="72" fill={colors.sidebar} />
      <line x1="34" y1="0" x2="34" y2="72" stroke={colors.border} strokeWidth="1" />
      <rect x="7" y="9" width="18" height="4" rx="1.5" fill={colors.accent} />
      <rect x="7" y="19" width="20" height="3.5" rx="1.5" fill={colors.ink} fillOpacity="0.45" />
      <rect x="7" y="26" width="16" height="3" rx="1.5" fill={colors.ink} fillOpacity="0.22" />
      <rect x="7" y="33" width="18" height="3" rx="1.5" fill={colors.ink} fillOpacity="0.22" />

      {/* Top KPI strip */}
      <rect x="42" y="8" width="66" height="22" rx="3" fill={colors.card} stroke={colors.border} strokeWidth="1" />
      <rect x="48" y="14" width="22" height="5" rx="1.5" fill={colors.ink} fillOpacity="0.88" />
      <path
        d="M78 23 L85 18 L92 20 L101 13"
        stroke={colors.accent}
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <rect x="113" y="8" width="39" height="22" rx="3" fill={colors.card} stroke={colors.border} strokeWidth="1" />
      <rect x="119" y="14" width="18" height="5" rx="1.5" fill={colors.ink} fillOpacity="0.85" />
      <rect x="119" y="22" width="24" height="2.5" rx="1" fill={colors.ink} fillOpacity="0.28" />

      {/* Stream cards */}
      <rect x="42" y="35" width="52" height="29" rx="3" fill={colors.card} stroke={colors.border} strokeWidth="1" />
      <circle cx="48" cy="41" r="2" fill="#3ecf8e" />
      <rect x="53" y="39.5" width="22" height="3" rx="1" fill={colors.ink} fillOpacity="0.65" />
      <rect x="47" y="48" width="40" height="2.5" rx="1" fill={colors.ink} fillOpacity="0.25" />
      <rect x="47" y="53" width="32" height="2.5" rx="1" fill={colors.ink} fillOpacity="0.2" />
      <rect x="47" y="59" width="28" height="2" rx="1" fill={colors.accent} />

      <rect x="100" y="35" width="52" height="29" rx="3" fill={colors.card} stroke={colors.border} strokeWidth="1" />
      <circle cx="106" cy="41" r="2" fill="#3ecf8e" />
      <rect x="111" y="39.5" width="20" height="3" rx="1" fill={colors.ink} fillOpacity="0.65" />
      <rect x="105" y="48" width="38" height="2.5" rx="1" fill={colors.ink} fillOpacity="0.25" />
      <rect x="105" y="53" width="30" height="2.5" rx="1" fill={colors.ink} fillOpacity="0.2" />
      <rect x="105" y="59" width="36" height="2" rx="1" fill={colors.accent} />
    </svg>
  );
}

export function AppearancePanel({
  appearance,
  isDark,
  onUpdate,
  onReset,
}: AppearancePanelProps) {
  const isCustom =
    appearance.mode !== DEFAULT_APPEARANCE.mode ||
    appearance.palette !== DEFAULT_APPEARANCE.palette ||
    appearance.accent !== DEFAULT_APPEARANCE.accent ||
    appearance.density !== DEFAULT_APPEARANCE.density ||
    appearance.radius !== DEFAULT_APPEARANCE.radius;

  return (
    <div className="rounded-lg border border-border bg-card p-5 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="flex items-center gap-2 text-sm font-semibold text-foreground">
            <Palette className="h-3.5 w-3.5 text-accent-brand" />
            Appearance &amp; Theming
          </h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Calibrated OKLCH themes synced across browser storage and settings.json with zero reload flash.
          </p>
        </div>
        {isCustom ? <Badge variant="brand">Custom</Badge> : <Badge variant="outline">Default</Badge>}
      </div>

      <Separator />

      {/* 1. Color Mode Cards (System / Dark / Light) */}
      <div className="space-y-2.5">
        <div>
          <div className="text-xs font-medium text-foreground">Color Mode</div>
          <p className="text-[11px] text-muted-foreground">
            Follow macOS / browser appearance automatically or lock to Dark or Light.
          </p>
        </div>
        <div className="grid grid-cols-3 gap-3 max-w-md">
          {(
            [
              { id: "system", label: "System" },
              { id: "dark", label: "Dark" },
              { id: "light", label: "Light" },
            ] as const
          ).map((m) => {
            const active = appearance.mode === m.id;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => onUpdate({ mode: m.id })}
                className="group flex flex-col items-start gap-1.5 text-left cursor-pointer"
              >
                <div
                  className={cn(
                    "aspect-[112/68] w-full overflow-hidden rounded-md border transition-all",
                    active
                      ? "border-accent-brand ring-2 ring-accent-brand/35"
                      : "border-border opacity-85 group-hover:opacity-100 group-hover:border-border-strong"
                  )}
                >
                  <ModePreviewSvg mode={m.id} />
                </div>
                <span
                  className={cn(
                    "flex items-center gap-1 text-xs font-medium",
                    active ? "text-foreground" : "text-muted-foreground group-hover:text-foreground"
                  )}
                >
                  {active && <Check className="h-3 w-3 text-accent-brand" />}
                  {m.label}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      <Separator />

      {/* 2. Surface Palettes (6 Dual-Mode Curated Palettes) */}
      <div className="space-y-2.5">
        <div>
          <div className="text-xs font-medium text-foreground">Surface Palette</div>
          <p className="text-[11px] text-muted-foreground">
            Every palette includes matched dark and light OKLCH surface ladders.
          </p>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {THEME_PALETTES.map((p) => {
            const active = appearance.palette === p.id;
            const sw = isDark ? p.preview.dark : p.preview.light;
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => onUpdate({ palette: p.id })}
                className={cn(
                  "group flex flex-col overflow-hidden rounded-lg border text-left transition-all cursor-pointer",
                  active
                    ? "border-accent-brand ring-2 ring-accent-brand/30 bg-card-elevated"
                    : "border-border bg-sidebar/40 hover:border-border-strong"
                )}
              >
                <div className="aspect-[160/72] w-full overflow-hidden border-b border-border/70">
                  <PalettePreviewSvg colors={sw} />
                </div>
                <div className="flex items-center justify-between gap-2 px-3 py-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                      {p.name}
                      {active && <Check className="h-3 w-3 text-accent-brand" />}
                    </div>
                    <p className="truncate text-[10.5px] text-muted-foreground">{p.tagline}</p>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      <Separator />

      {/* 3. Accent Override + Density + Radius */}
      <div className="grid gap-5 sm:grid-cols-2">
        <div className="space-y-2">
          <div className="text-xs font-medium text-foreground">Accent Color</div>
          <p className="text-[11px] text-muted-foreground">
            Use the palette default or override with a single restrained accent.
          </p>
          <div className="flex flex-wrap items-center gap-2 pt-1">
            {THEME_ACCENTS.map((a) => {
              const active = appearance.accent === a.id;
              const swatch = isDark ? a.swatchDark : a.swatchLight;
              return (
                <button
                  key={a.id}
                  type="button"
                  onClick={() => onUpdate({ accent: a.id })}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-[11px] font-medium transition-colors cursor-pointer",
                    active
                      ? "border-accent-brand/60 bg-card-elevated text-foreground"
                      : "border-border bg-sidebar/50 text-muted-foreground hover:border-border-strong hover:text-foreground"
                  )}
                >
                  <span
                    className="h-3 w-3 rounded-full border border-white/15 shrink-0"
                    style={{ background: swatch }}
                  />
                  {a.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="space-y-4">
          <div className="space-y-1.5">
            <div className="text-xs font-medium text-foreground">Interface Density</div>
            <p className="text-[11px] text-muted-foreground">
              Compact fits more live stream cards on screen simultaneously.
            </p>
            <div className="inline-flex rounded-md border border-border bg-sidebar p-0.5">
              {(
                [
                  { id: "comfortable", label: "Comfortable" },
                  { id: "compact", label: "Compact" },
                ] as Array<{ id: ThemeDensity; label: string }>
              ).map((d) => (
                <button
                  key={d.id}
                  type="button"
                  onClick={() => onUpdate({ density: d.id })}
                  className={cn(
                    "rounded-sm px-3 py-1 text-xs font-medium transition-colors cursor-pointer",
                    appearance.density === d.id
                      ? "bg-card-elevated text-foreground"
                      : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  {d.label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="text-xs font-medium text-foreground">Corner Radius</div>
            <div className="inline-flex rounded-md border border-border bg-sidebar p-0.5">
              {(
                [
                  { id: "sharp", label: "Sharp" },
                  { id: "default", label: "Default" },
                  { id: "soft", label: "Soft" },
                ] as Array<{ id: ThemeRadius; label: string }>
              ).map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => onUpdate({ radius: r.id })}
                  className={cn(
                    "rounded-sm px-3 py-1 text-xs font-medium transition-colors cursor-pointer",
                    appearance.radius === r.id
                      ? "bg-card-elevated text-foreground"
                      : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  {r.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      <div className="flex items-center justify-between border-t border-border pt-4">
        <span className="font-mono text-[11px] text-muted-foreground">
          Changes apply immediately and save automatically.
        </span>
        <Button size="sm" variant="ghost" disabled={!isCustom} onClick={onReset}>
          <RotateCcw className="h-3.5 w-3.5" />
          Reset Appearance
        </Button>
      </div>
    </div>
  );
}
