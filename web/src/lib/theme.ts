export type ThemeMode = "system" | "dark" | "light";
export type ThemePaletteId =
  | "obsidian"
  | "graphite"
  | "emerald"
  | "catppuccin"
  | "nordic"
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
    tagline: "Neutral graphite + signal blue (high contrast)",
    preview: {
      dark: { bg: "#121418", sidebar: "#171a1e", card: "#1d2025", border: "#363a41", accent: "#6aa8ff", ink: "#f4f6f9" },
      light: { bg: "#f6f7f9", sidebar: "#eff1f4", card: "#fefefe", border: "#d9dce1", accent: "#2f6bd6", ink: "#181b20" },
    },
  },
  {
    id: "graphite",
    name: "Graphite",
    tagline: "Precision neutral monochrome studio",
    preview: {
      dark: { bg: "#121316", sidebar: "#181a1f", card: "#1f2228", border: "#323640", accent: "#d4d8e2", ink: "#eef0f4" },
      light: { bg: "#f4f5f7", sidebar: "#ebedf1", card: "#fbfcfd", border: "#d8dce3", accent: "#2c313c", ink: "#1b1e24" },
    },
  },
  {
    id: "emerald",
    name: "Emerald",
    tagline: "Carbon dark console + mineral jade",
    preview: {
      dark: { bg: "#0f1211", sidebar: "#141917", card: "#1a201e", border: "#2a3531", accent: "#3ecf8e", ink: "#edf4f1" },
      light: { bg: "#f5f8f6", sidebar: "#ebf1ee", card: "#fcfefd", border: "#d3dfd9", accent: "#17885a", ink: "#16211c" },
    },
  },
  {
    id: "catppuccin",
    name: "Catppuccin",
    tagline: "Mocha & Latte soft lavender slate",
    preview: {
      dark: { bg: "#181825", sidebar: "#1e1e2e", card: "#242437", border: "#3b3c54", accent: "#cba6f7", ink: "#cdd6f4" },
      light: { bg: "#eff1f5", sidebar: "#e6e9ef", card: "#fbfcfe", border: "#ccd0da", accent: "#8839ef", ink: "#4c4f69" },
    },
  },
  {
    id: "nordic",
    name: "Nordic",
    tagline: "Polar slate + crisp glacier cyan",
    preview: {
      dark: { bg: "#141922", sidebar: "#1a202c", card: "#202836", border: "#323e52", accent: "#7cc6e8", ink: "#e8eef7" },
      light: { bg: "#f2f5f9", sidebar: "#e7edf5", card: "#fbfdff", border: "#ced9e8", accent: "#2578a5", ink: "#1d2736" },
    },
  },
  {
    id: "caffeine",
    name: "Espresso",
    tagline: "Roasted espresso + warm copper",
    preview: {
      dark: { bg: "#130f0d", sidebar: "#1b1512", card: "#231b17", border: "#3b2d26", accent: "#df8b5c", ink: "#f3eae4" },
      light: { bg: "#faf5f0", sidebar: "#f2e9e0", card: "#fffcf9", border: "#dfd1c4", accent: "#b3582c", ink: "#291e18" },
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
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<AppearanceConfig>;
      return sanitizeAppearance(parsed);
    }
    // Migrate legacy dark/light key if present
    const legacy = localStorage.getItem("colab-serve-theme");
    if (legacy === "light" || legacy === "dark") {
      return { ...DEFAULT_APPEARANCE, mode: legacy };
    }
  } catch {
    // ignore
  }
  return DEFAULT_APPEARANCE;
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
