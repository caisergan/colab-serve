export type ThemeMode = "system" | "dark" | "light";
export type ThemePaletteId =
  "obsidian"
  | "graphite"
  | "midnight"
  | "tokyonight"
  | "catppuccin"
  | "rosepine"
  | "nordic"
  | "emerald"
  | "gruvbox"
  | "caffeine";
export type ThemeAccentId =
  | "default"
  | "amber"
  | "emerald"
  | "cobalt"
  | "copper"
  | "violet"
  | "mono";
export type ThemeDensity = "comfortable" | "compact";
export type ThemeRadius = "sharp" | "default" | "soft";

export interface AppearanceConfig {
  mode: ThemeMode;
  palette: ThemePaletteId;
  accent: ThemeAccentId;
  density: ThemeDensity;
  radius: ThemeRadius;
}

export const DEFAULT_APPEARANCE: AppearanceConfig = {
  mode: "dark",
  palette: "obsidian",
  accent: "default",
  density: "comfortable",
  radius: "default",
};

export interface PaletteMeta {
  id: ThemePaletteId;
  name: string;
  tagline: string;
  preview: {
    dark: { bg: string; sidebar: string; card: string; border: string; accent: string; ink: string };
    light: { bg: string; sidebar: string; card: string; border: string; accent: string; ink: string };
  };
}

export const THEME_PALETTES: PaletteMeta[] = [
  {
    id: "obsidian",
    name: "Obsidian",
    tagline: "Neutral graphite · signal blue",
    preview: {
      dark: { bg: "#090a0c", sidebar: "#0d0e11", card: "#121416", border: "#2d2f32", accent: "#59aaf8", ink: "#f2f3f5" },
      light: { bg: "#f5f7f9", sidebar: "#eff0f3", card: "#fdfeff", border: "#d4d6d9", accent: "#096acb", ink: "#101214" },
    },
  },
  {
    id: "graphite",
    name: "Graphite",
    tagline: "Pure monochrome · Vercel-like",
    preview: {
      dark: { bg: "#070707", sidebar: "#0b0b0b", card: "#101010", border: "#2b2b2b", accent: "#e8e8e8", ink: "#f3f3f3" },
      light: { bg: "#fafafa", sidebar: "#f3f3f3", card: "#fefefe", border: "#d9d9d9", accent: "#1b1b1b", ink: "#121212" },
    },
  },
  {
    id: "midnight",
    name: "Midnight",
    tagline: "Deep navy · electric cyan",
    preview: {
      dark: { bg: "#070e17", sidebar: "#0b121b", card: "#101822", border: "#2b343f", accent: "#44d4e2", ink: "#eff4fb" },
      light: { bg: "#f2f8fc", sidebar: "#ebf1f6", card: "#fcfeff", border: "#d0d7dd", accent: "#007c9b", ink: "#0e1215" },
    },
  },
  {
    id: "tokyonight",
    name: "Tokyo Night",
    tagline: "Ink blue · neon blue & pink",
    preview: {
      dark: { bg: "#111221", sidebar: "#151726", card: "#1a1d2d", border: "#36394c", accent: "#85a4fa", ink: "#f1f3fe" },
      light: { bg: "#f0f3fc", sidebar: "#e9edf7", card: "#f9fbff", border: "#ced2de", accent: "#3a61c4", ink: "#0f1117" },
    },
  },
  {
    id: "catppuccin",
    name: "Catppuccin",
    tagline: "Mocha & Latte · soft mauve",
    preview: {
      dark: { bg: "#161626", sidebar: "#1b1b2b", card: "#212132", border: "#3d3e51", accent: "#cca7f8", ink: "#f2f2fe" },
      light: { bg: "#eef2fa", sidebar: "#e6ebf5", card: "#f7f9fd", border: "#ccd1dc", accent: "#864ad2", ink: "#0f1217" },
    },
  },
  {
    id: "rosepine",
    name: "Rosé Pine",
    tagline: "Muted plum · rose & gold",
    preview: {
      dark: { bg: "#120f1d", sidebar: "#161422", card: "#1c1928", border: "#383547", accent: "#eeb3b1", ink: "#f3f2fc" },
      light: { bg: "#fcf4eb", sidebar: "#f7ede2", card: "#fffcf7", border: "#ddd2c6", accent: "#aa5766", ink: "#16100a" },
    },
  },
  {
    id: "nordic",
    name: "Nord",
    tagline: "Polar night · frost cyan",
    preview: {
      dark: { bg: "#191e28", sidebar: "#1e232d", card: "#232933", border: "#404753", accent: "#7fcbde", ink: "#f0f4fa" },
      light: { bg: "#f0f6fc", sidebar: "#e9eff6", card: "#fafdff", border: "#ced5dd", accent: "#2a7195", ink: "#0e1216" },
    },
  },
  {
    id: "emerald",
    name: "Emerald",
    tagline: "Carbon console · mineral jade",
    preview: {
      dark: { bg: "#070d0a", sidebar: "#0b110e", card: "#111614", border: "#2b322f", accent: "#4ad496", ink: "#f0f4f2" },
      light: { bg: "#f3f8f5", sidebar: "#ecf2ee", card: "#fcfffd", border: "#d1d8d4", accent: "#008554", ink: "#0f1211" },
    },
  },
  {
    id: "gruvbox",
    name: "Gruvbox",
    tagline: "Retro warm · orange & yellow",
    preview: {
      dark: { bg: "#1e1a15", sidebar: "#231e19", card: "#29241f", border: "#47413b", accent: "#ee8b3e", ink: "#f6f3ef" },
      light: { bg: "#f8f0d6", sidebar: "#f3e9ca", card: "#fcf7eb", border: "#dbcfac", accent: "#bc4f00", ink: "#171101" },
    },
  },
  {
    id: "caffeine",
    name: "Espresso",
    tagline: "Roasted brown · warm copper",
    preview: {
      dark: { bg: "#100b08", sidebar: "#150f0c", card: "#1b1511", border: "#37302b", accent: "#ef945f", ink: "#f7f2f0" },
      light: { bg: "#fcf6ee", sidebar: "#f7efe6", card: "#fffdfa", border: "#ddd4ca", accent: "#b2511e", ink: "#15110c" },
    },
  },
];

export interface AccentMeta {
  id: ThemeAccentId;
  label: string;
  swatchDark: string;
  swatchLight: string;
}

export const THEME_ACCENTS: AccentMeta[] = [
  { id: "default", label: "Palette", swatchDark: "conic-gradient(#6aa8ff, #3ecf8e, #7cc6e8, #cba6f7, #6aa8ff)", swatchLight: "conic-gradient(#2f6bd6, #17885a, #2578a5, #8839ef, #2f6bd6)" },
  { id: "amber", label: "Amber", swatchDark: "#e5a64e", swatchLight: "#b8741e" },
  { id: "emerald", label: "Emerald", swatchDark: "#3ecf8e", swatchLight: "#17885a" },
  { id: "cobalt", label: "Cobalt", swatchDark: "#6ba4ff", swatchLight: "#2563c9" },
  { id: "copper", label: "Copper", swatchDark: "#e4865c", swatchLight: "#b85028" },
  { id: "violet", label: "Violet", swatchDark: "#c29bf5", swatchLight: "#7942cc" },
  { id: "mono", label: "Mono", swatchDark: "#e5e7eb", swatchLight: "#262930" },
];

const STORAGE_KEY = "colab-serve-appearance";

export function loadStoredAppearance(): AppearanceConfig {
  const fromUrl = urlOverrides();
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<AppearanceConfig>;
      return sanitizeAppearance({ ...parsed, ...fromUrl });
    }
    // Migrate legacy dark/light key if present
    const legacy = localStorage.getItem("colab-serve-theme");
    if (legacy === "light" || legacy === "dark") {
      return { ...DEFAULT_APPEARANCE, mode: legacy };
    }
  } catch {
    // ignore
  }
  return sanitizeAppearance({ ...DEFAULT_APPEARANCE, ...fromUrl });
}

/** `?theme=<palette>&mode=dark|light` — shareable previews. */
function urlOverrides(): Partial<AppearanceConfig> {
  if (typeof window === "undefined") return {};
  const q = new URLSearchParams(window.location.search);
  const out: Partial<AppearanceConfig> = {};
  const t = q.get("theme");
  const m = q.get("mode");
  if (t) out.palette = t as ThemePaletteId;
  if (m === "dark" || m === "light" || m === "system") out.mode = m;
  return out;
}

export function sanitizeAppearance(raw: Partial<AppearanceConfig> | null | undefined): AppearanceConfig {
  if (!raw || typeof raw !== "object") return DEFAULT_APPEARANCE;
  const mode = raw.mode === "system" || raw.mode === "dark" || raw.mode === "light" ? raw.mode : DEFAULT_APPEARANCE.mode;
  const palette = THEME_PALETTES.some((p) => p.id === raw.palette)
    ? (raw.palette as ThemePaletteId)
    : DEFAULT_APPEARANCE.palette;
  const accent = THEME_ACCENTS.some((a) => a.id === raw.accent)
    ? (raw.accent as ThemeAccentId)
    : DEFAULT_APPEARANCE.accent;
  const density = raw.density === "compact" || raw.density === "comfortable" ? raw.density : DEFAULT_APPEARANCE.density;
  const radius = raw.radius === "sharp" || raw.radius === "default" || raw.radius === "soft" ? raw.radius : DEFAULT_APPEARANCE.radius;
  return { mode, palette, accent, density, radius };
}

export function resolveIsDark(mode: ThemeMode): boolean {
  if (mode === "dark") return true;
  if (mode === "light") return false;
  return typeof window !== "undefined" && window.matchMedia?.("(prefers-color-scheme: dark)").matches;
}

export function applyAppearanceToDom(cfg: AppearanceConfig): boolean {
  const isDark = resolveIsDark(cfg.mode);
  const el = document.documentElement;
  el.classList.toggle("dark", isDark);
  el.dataset.palette = cfg.palette;
  el.dataset.accent = cfg.accent;
  el.dataset.density = cfg.density;
  el.dataset.radius = cfg.radius;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(cfg));
  } catch {
    // ignore
  }
  return isDark;
}
