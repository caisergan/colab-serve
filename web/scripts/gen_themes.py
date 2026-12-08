#!/usr/bin/env python3
"""Generate colab-serve theme palettes (CSS tokens + TS preview metadata) from one spec.

Every theme shares the same contrast ladder (surface steps, text, borders) so all of
them stay readable; only hue, tint chroma and semantic/accent colors vary.
Run: python3 scripts/gen_themes.py  (rewrites the palette block in src/index.css and
the THEME_PALETTES block in src/lib/theme.ts)
"""
import math, re, pathlib

ROOT = pathlib.Path(__file__).resolve().parent.parent

# (L, C, H) tuples. dark/light: neutral hue + chroma + base lightness.
THEMES = [
    dict(id="obsidian", name="Obsidian", tagline="Neutral graphite · signal blue",
         dark=dict(h=260, c=0.005, b=0.145), light=dict(h=260, c=0.003, b=0.975),
         accent=((0.72, 0.14, 250), (0.53, 0.17, 255))),
    dict(id="graphite", name="Graphite", tagline="Pure monochrome · Vercel-like",
         dark=dict(h=0, c=0.0, b=0.13), light=dict(h=0, c=0.0, b=0.985),
         accent=((0.93, 0.0, 0), (0.22, 0.0, 0))),
    dict(id="midnight", name="Midnight", tagline="Deep navy · electric cyan",
         dark=dict(h=255, c=0.022, b=0.16), light=dict(h=240, c=0.008, b=0.975),
         accent=((0.80, 0.12, 205), (0.54, 0.11, 220))),
    dict(id="tokyonight", name="Tokyo Night", tagline="Ink blue · neon blue & pink",
         dark=dict(h=278, c=0.03, b=0.19), light=dict(h=270, c=0.012, b=0.965),
         accent=((0.73, 0.13, 268), (0.52, 0.16, 265)),
         success=((0.80, 0.14, 130), (0.55, 0.14, 135)),
         warning=((0.80, 0.11, 75), (0.62, 0.13, 65)),
         destructive=((0.71, 0.16, 8), (0.56, 0.19, 12))),
    dict(id="catppuccin", name="Catppuccin", tagline="Mocha & Latte · soft mauve",
         dark=dict(h=283, c=0.03, b=0.21), light=dict(h=265, c=0.012, b=0.96),
         accent=((0.79, 0.12, 305), (0.55, 0.20, 300)),
         success=((0.85, 0.12, 145), (0.58, 0.15, 145)),
         warning=((0.85, 0.10, 60), (0.66, 0.15, 55)),
         destructive=((0.75, 0.13, 5), (0.55, 0.19, 15))),
    dict(id="rosepine", name="Rosé Pine", tagline="Muted plum · rose & gold",
         dark=dict(h=292, c=0.028, b=0.18), light=dict(h=70, c=0.015, b=0.97),
         accent=((0.82, 0.07, 20), (0.56, 0.11, 10)),
         success=((0.80, 0.08, 200), (0.55, 0.09, 215)),
         warning=((0.85, 0.11, 75), (0.66, 0.13, 65)),
         destructive=((0.70, 0.15, 0), (0.55, 0.17, 5))),
    dict(id="nordic", name="Nord", tagline="Polar night · frost cyan",
         dark=dict(h=262, c=0.02, b=0.235), light=dict(h=250, c=0.01, b=0.97),
         accent=((0.80, 0.08, 215), (0.52, 0.09, 235)),
         success=((0.80, 0.10, 135), (0.55, 0.12, 140)),
         warning=((0.85, 0.10, 85), (0.65, 0.12, 75)),
         destructive=((0.68, 0.12, 20), (0.55, 0.15, 20))),
    dict(id="emerald", name="Emerald", tagline="Carbon console · mineral jade",
         dark=dict(h=165, c=0.01, b=0.15), light=dict(h=160, c=0.006, b=0.975),
         accent=((0.78, 0.15, 160), (0.54, 0.13, 160)),
         success=((0.82, 0.17, 135), (0.55, 0.15, 140))),
    dict(id="gruvbox", name="Gruvbox", tagline="Retro warm · orange & yellow",
         dark=dict(h=70, c=0.012, b=0.22), light=dict(h=92, c=0.035, b=0.955),
         accent=((0.73, 0.15, 55), (0.56, 0.16, 48)),
         success=((0.77, 0.14, 120), (0.53, 0.13, 125)),
         warning=((0.84, 0.14, 88), (0.62, 0.14, 80)),
         destructive=((0.66, 0.19, 30), (0.54, 0.20, 28))),
    dict(id="caffeine", name="Espresso", tagline="Roasted brown · warm copper",
         dark=dict(h=55, c=0.012, b=0.155), light=dict(h=70, c=0.012, b=0.975),
         accent=((0.75, 0.13, 50), (0.55, 0.14, 45)),
         warning=((0.83, 0.13, 88), (0.63, 0.14, 78))),
]

DEFAULT_SEM = dict(
    success=((0.77, 0.16, 152), (0.52, 0.14, 152)),
    warning=((0.80, 0.15, 70), (0.62, 0.15, 65)),
    destructive=((0.70, 0.18, 24), (0.55, 0.20, 25)),
)


def ladder(mode, n):
    """Shared contrast ladder. Returns token -> (L, C, H)."""
    h, c, b = n["h"], n["c"], n["b"]
    if mode == "dark":
        return {
            "background": (b, c, h),
            "sidebar": (b + 0.02, c, h),
            "card": (b + 0.045, c * 1.05, h),
            "card-elevated": (b + 0.10, c * 1.1, h),
            "muted": (b + 0.11, c * 1.1, h),
            "foreground": (0.965, c * 0.5, h),
            "muted-foreground": (min(0.80, 0.70 + b * 0.4), c * 1.3 + 0.004 * (c > 0), h),
            "border": (b + 0.16, c * 1.1, h),
            "border-strong": (b + 0.285, c * 1.2, h),
        }
    return {
        "background": (b, c, h),
        "sidebar": (b - 0.02, c * 1.2, h),
        "card": (min(0.998, b + 0.022), c * 0.5, h),
        "card-elevated": (b - 0.02, c * 1.2, h),
        "muted": (b - 0.04, c * 1.4, h),
        "foreground": (0.18, max(c, 0.006) * (c > 0), h),
        "muted-foreground": (0.44, max(c * 1.5, 0.01) * (c > 0), h),
        "border": (b - 0.10, c * 1.4, h),
        "border-strong": (b - 0.235, c * 1.6, h),
    }


def ok(t):
    L, C, H = t
    return f"oklch({L:.3f} {C:.3f} {H:g})"


# ---- OKLCH -> sRGB hex (for preview swatches) ----
def oklch_to_hex(t):
    L, C, H = t
    a, b = C * math.cos(math.radians(H)), C * math.sin(math.radians(H))
    l_ = L + 0.3963377774 * a + 0.2158037573 * b
    m_ = L - 0.1055613458 * a - 0.0638541728 * b
    s_ = L - 0.0894841775 * a - 1.2914855480 * b
    l, m, s = l_ ** 3, m_ ** 3, s_ ** 3
    r = 4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s
    g = -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s
    bl = -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s

    def enc(x):
        x = max(0.0, min(1.0, x))
        x = 12.92 * x if x <= 0.0031308 else 1.055 * x ** (1 / 2.4) - 0.055
        return round(x * 255)

    return "#%02x%02x%02x" % (enc(r), enc(g), enc(bl))


def fg_for(acc):
    L, C, H = acc
    return (0.16, min(C * 0.25, 0.03), H) if L > 0.62 else (0.985, 0.004, H)


css_blocks, ts_items = [], []
for i, t in enumerate(THEMES):
    sem = {k: t.get(k, DEFAULT_SEM[k]) for k in DEFAULT_SEM}
    for mode, idx in (("light", 1), ("dark", 0)):
        toks = ladder(mode, t[mode])
        acc = t["accent"][idx]
        toks["accent-brand"] = acc
        toks["accent-brand-foreground"] = fg_for(acc)
        for k in sem:
            toks[k] = sem[k][idx]
        if mode == "light":
            sel = f':root[data-palette="{t["id"]}"]'
            if i == 0:
                sel = ":root,\n" + sel
        else:
            sel = f'.dark[data-palette="{t["id"]}"]'
            if i == 0:
                sel = ".dark,\n" + sel
        body = "\n".join(f"  --{k}: {ok(v)};" for k, v in toks.items())
        header = f"/* ---------- {t['name']} ({mode}) — {t['tagline']} ---------- */\n" if True else ""
        css_blocks.append(f"{header}{sel} {{\n{body}\n}}\n")
        t.setdefault("_prev", {})[mode] = {
            "bg": oklch_to_hex(toks["background"]),
            "sidebar": oklch_to_hex(toks["sidebar"]),
            "card": oklch_to_hex(toks["card"]),
            "border": oklch_to_hex(toks["border"]),
            "accent": oklch_to_hex(toks["accent-brand"]),
            "ink": oklch_to_hex(toks["foreground"]),
        }
    p = t["_prev"]
    fmt = lambda d: "{ " + ", ".join(f'{k}: "{v}"' for k, v in d.items()) + " }"
    ts_items.append(
        f'  {{\n    id: "{t["id"]}",\n    name: "{t["name"]}",\n    tagline: "{t["tagline"]}",\n'
        f'    preview: {{\n      dark: {fmt(p["dark"])},\n      light: {fmt(p["light"])},\n    }},\n  }},'
    )

BEGIN, END = "/* @@THEMES:BEGIN (generated by scripts/gen_themes.py) */", "/* @@THEMES:END */"
css_path = ROOT / "src/index.css"
css = css_path.read_text()
gen = BEGIN + "\n" + "\n".join(css_blocks) + END
if BEGIN in css:
    css = re.sub(re.escape(BEGIN) + r".*?" + re.escape(END), lambda _: gen, css, flags=re.S)
else:
    start = css.index("/* ==================== Palette 1")
    end = css.index(':root[data-accent="amber"]')
    css = css[:start] + gen + "\n\n/* ============================ Accent overrides ============================ */\n" + css[end:]
css_path.write_text(css)

ts_path = ROOT / "src/lib/theme.ts"
ts = ts_path.read_text()
ids = " | ".join(f'"{t["id"]}"' for t in THEMES)
ts = re.sub(r"export type ThemePaletteId =[^;]*;", f"export type ThemePaletteId =\n  {ids.replace(' | ', chr(10) + '  | ')};", ts, flags=re.S)
ts = re.sub(r"export const THEME_PALETTES: PaletteMeta\[\] = \[.*?\n\];",
            "export const THEME_PALETTES: PaletteMeta[] = [\n" + "\n".join(ts_items) + "\n];", ts, flags=re.S)
ts_path.write_text(ts)
print(f"generated {len(THEMES)} themes × 2 modes")
