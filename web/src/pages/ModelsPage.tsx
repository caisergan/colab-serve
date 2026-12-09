import * as React from "react";
import { AlertTriangle, Bug, Check, Copy, Feather, Gem, Image as ImageIcon, Play, RotateCcw, Save, ScrollText, Star, Terminal, User, Users, Zap } from "lucide-react";
import type { Dashboard } from "@/hooks/useDashboard";
import type { ModelFamily, SettingsResponse } from "@/types";
import { api } from "@/lib/api";
import {
  buildCliPreview,
  fieldValueToString,
  isFieldModified,
  PRESET_SCHEMA,
  type PresetField,
} from "@/lib/presets";
import { RECIPES, recipeValues, type Recipe, type RecipeIcon } from "@/lib/recipes";
import { cn } from "@/lib/utils";
import { Button, Select, Switch } from "@/components/ui/primitives";
import { Panel, Segmented, StatusDot, Surface } from "@/components/ui/kit";
import { useCopy } from "@/components/streams/streamUtils";

const GLM53_STOCK_BRANCH: Record<string, string> = {
  "2.51": "sc_2.60bpw",
  "3.05": "sc_3.10bpw",
  "4.05": "sc_4.10bpw",
};

function displayRepo(model: { id: ModelFamily; repo: string }, draft: Record<string, unknown>): string {
  if (model.id !== "glm53") return model.repo;
  const tier = fieldValueToString(draft.tier) || "3.05";
  const variant = fieldValueToString(draft.variant) || "stock";
  if (variant === "uncensored") {
    return `MikeRoz/GLM-5.3-Flash-Uncensored-${tier}bpw-h6-exl3`;
  }
  const branch = GLM53_STOCK_BRANCH[tier] ?? "sc_3.10bpw";
  return `turboderp/GLM-5.3-Flash-exl3 (${branch})`;
}

function servingFamily(modelId: string | null): ModelFamily | null {
  if (!modelId) return null;
  const m = modelId.toLowerCase();
  if (m.includes("nvfp4")) return "qwen4-nvfp4";
  if (m.includes("qwen4")) return "qwen4";
  if (m.includes("glm")) return "glm53";
  if (m.includes("deepseek") || m.includes("ds4")) return "ds41";
  return null;
}

export function ModelsPage({
  dash,
  selected,
  onSelect,
}: {
  dash: Dashboard;
  selected: ModelFamily;
  onSelect: (f: ModelFamily) => void;
}) {
  const { overview, actions, busy, notify, refresh } = dash;
  const [data, setData] = React.useState<SettingsResponse | null>(null);
  const [drafts, setDrafts] = React.useState<Partial<Record<ModelFamily, Record<string, unknown>>>>({});
  const [saving, setSaving] = React.useState(false);
  const [confirmReset, setConfirmReset] = React.useState(false);
  const [copied, copy] = useCopy();

  const hydrate = React.useCallback((res: SettingsResponse) => {
    setData(res);
    const next: Partial<Record<ModelFamily, Record<string, unknown>>> = {};
    for (const item of res.catalog) next[item.id] = { ...item.defaults, ...(res.settings.models?.[item.id] || {}) };
    setDrafts(next);
  }, []);

  const load = React.useCallback(async () => {
    try {
      hydrate(await api.getSettings());
    } catch (err) {
      notify(err instanceof Error ? err.message : "Failed to load presets", "error");
    }
  }, [hydrate, notify]);

  React.useEffect(() => {
    void load();
  }, [load]);

  React.useEffect(() => setConfirmReset(false), [selected]);

  if (!overview || !data) {
    return <div className="h-96 animate-pulse rounded-lg border border-border bg-card" />;
  }

  const catalog = data.catalog;
  const model = catalog.find((m) => m.id === selected) ?? catalog[0];
  const defaults = model.defaults;
  const saved = data.settings.models?.[model.id];
  const draft = drafts[model.id] ?? defaults;
  const savedMerged = { ...defaults, ...(saved || {}) };
  const effGlobal = { ...data.global_defaults, ...data.settings.global };
  const isDefault = effGlobal.default_model === model.id;
  const serving = servingFamily(overview.server.model_id);
  const jobRunning = Boolean(overview.job?.running);

  const fields = PRESET_SCHEMA[model.id].flatMap((g) => g.fields);
  const dirty = fields.some((f) => isFieldModified(draft, savedMerged, f.key));
  const overrides = fields.filter((f) => isFieldModified(draft, defaults, f.key)).length;
  const cli = buildCliPreview(model.id, draft, defaults);
  const recipes = RECIPES[model.id];
  const matches = (r: Recipe, values: Record<string, unknown>) => {
    const target = recipeValues(r, defaults);
    return fields.every((f) => !isFieldModified(values, target, f.key));
  };
  const activeRecipe = recipes.find((r) => matches(r, draft)) ?? null;

  const setField = (key: string, value: unknown) =>
    setDrafts((p) => ({ ...p, [model.id]: { ...(p[model.id] ?? defaults), [key]: value } }));

  const save = async () => {
    setSaving(true);
    try {
      await api.saveModelPreset(model.id, draft);
      await load();
      void refresh(false);
      notify(`Saved ${model.id} preset`, "success");
    } catch (err) {
      notify(err instanceof Error ? err.message : "Save failed", "error");
    } finally {
      setSaving(false);
    }
  };

  const reset = async () => {
    setSaving(true);
    setConfirmReset(false);
    try {
      await api.resetSettings(model.id);
      await load();
      void refresh(false);
      notify(`${model.id} reset to built-in defaults`);
    } catch (err) {
      notify(err instanceof Error ? err.message : "Reset failed", "error");
    } finally {
      setSaving(false);
    }
  };

  const makeDefault = async () => {
    try {
      await api.saveGlobalSettings({ ...effGlobal, default_model: model.id });
      await load();
      void refresh(false);
      notify(`${model.shortTitle} is now the default model`, "success");
    } catch (err) {
      notify(err instanceof Error ? err.message : "Failed to set default", "error");
    }
  };

  return (
    <Surface className="lg:grid-cols-12">
      {/* ------------------------------ Model list ------------------------------ */}
      <Panel className="lg:col-span-4 xl:col-span-3">
        <div className="lg:sticky lg:top-0">
        <div className="px-4 pt-3 pb-2 font-mono text-[10px] uppercase tracking-[0.08em] text-muted-foreground">Catalog</div>
        <div role="listbox" aria-label="Models" className="space-y-0.5 px-2 pb-2">
          {catalog.map((m) => {
            const active = m.id === model.id;
            const hasSaved = Boolean(data.settings.models?.[m.id]);
            return (
              <button
                key={m.id}
                role="option"
                aria-selected={active}
                type="button"
                onClick={() => onSelect(m.id)}
                className={cn(
                  "w-full cursor-pointer rounded-md px-3 py-2.5 text-left transition-colors",
                  active ? "bg-card-elevated" : "hover:bg-muted/40"
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className={cn("truncate text-[13px] font-medium", active ? "text-foreground" : "text-foreground/85")}>{m.shortTitle}</span>
                  <span className="flex shrink-0 items-center gap-1.5">
                    {effGlobal.default_model === m.id && <Star className="h-3 w-3 fill-accent-brand text-accent-brand" aria-label="Default" />}
                    {serving === m.id && overview.server.online && <StatusDot tone="success" pulse />}
                  </span>
                </div>
                <div className="mt-0.5 flex items-center gap-2 font-mono text-[10.5px] text-muted-foreground">
                  <span className="truncate">{m.id}</span>
                  {hasSaved && <span className="shrink-0 text-success">· preset</span>}
                </div>
              </button>
            );
          })}
        </div>
        </div>
      </Panel>

      {/* ------------------------------ Detail pane ----------------------------- */}
      <Panel className="lg:col-span-8 xl:col-span-9">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-border px-5 py-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg font-medium tracking-tight text-foreground">{model.title}</h2>
              <span className="rounded-[4px] border border-border px-1.5 py-px font-mono text-[10px] uppercase tracking-wider text-muted-foreground">{model.badge}</span>
              {serving === model.id && overview.server.online && (
                <span className="inline-flex items-center gap-1.5 font-mono text-[11px] text-success"><StatusDot tone="success" pulse /> serving</span>
              )}
            </div>
            <div className="mt-1 truncate font-mono text-[11.5px] text-muted-foreground">{displayRepo(model, draft)}</div>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            {!isDefault && (
              <Button size="sm" variant="ghost" onClick={() => void makeDefault()}>
                <Star className="h-3.5 w-3.5" /> Make default
              </Button>
            )}
            <Button size="sm" variant="outline" disabled={jobRunning || busy !== null} onClick={() => void actions.launch(model.id, true)}>
              <Terminal className="h-3.5 w-3.5" /> Dry-run
            </Button>
            <Button size="sm" variant="primary" disabled={jobRunning || busy !== null} onClick={() => void actions.launch(model.id)}>
              <Play className="h-3.5 w-3.5" /> Launch
            </Button>
          </div>
        </div>

        <dl className="grid grid-cols-2 divide-border border-b border-border sm:grid-cols-4 sm:divide-x">
          {[
            ["GPU", model.gpuRequirement],
            ["Throughput", model.speed],
            ["Context & KV", model.context],
            ["Setup", model.setup],
          ].map(([k, v]) => (
            <div key={k} className="px-5 py-3">
              <dt className="text-[11px] text-muted-foreground">{k}</dt>
              <dd className="mt-0.5 font-mono text-[12px] leading-snug text-foreground">{v}</dd>
            </div>
          ))}
        </dl>

        <div className="px-5 pt-4">
          <p className="max-w-[68ch] text-[13px] leading-relaxed text-foreground/80">{model.whenToPick}</p>
          {model.requiresHfToken && (
            <div className="mt-3 flex items-start gap-2 rounded-md border border-warning/30 bg-warning/[0.06] px-3 py-2 text-xs text-foreground">
              <AlertTriangle className="mt-px h-3.5 w-3.5 shrink-0 text-warning" />
              Gated Hugging Face repo — accept the model terms and set <code className="font-mono">HF_TOKEN=hf_…</code> in <code className="font-mono">.env</code> before launching.
            </div>
          )}
        </div>

        {/* Quick presets */}
        <div className="px-5 pt-6">
          <div className="flex items-end justify-between gap-3">
            <div>
              <h3 className="text-[13px] font-medium text-foreground">Quick presets</h3>
              <p className="text-[11.5px] text-muted-foreground">Pick a starting point for your workload, then fine-tune below and save.</p>
            </div>
            <span className="font-mono text-[11px] text-muted-foreground">
              {activeRecipe ? (
                <>matches <span className="text-foreground">{activeRecipe.name}</span></>
              ) : (
                "custom"
              )}
            </span>
          </div>
          <div className="mt-3 grid gap-2 sm:grid-cols-2 2xl:grid-cols-3">
            {recipes.map((r) => (
              <RecipeCard
                key={r.id}
                recipe={r}
                active={activeRecipe?.id === r.id}
                saved={matches(r, savedMerged)}
                onApply={() => setDrafts((p) => ({ ...p, [model.id]: recipeValues(r, defaults) }))}
              />
            ))}
          </div>
        </div>

        {/* Preset editor */}
        <div className="flex items-center justify-between px-5 pt-6 pb-1">
          <div>
            <h3 className="text-[13px] font-medium text-foreground">Fine-tune</h3>
            <p className="text-[11.5px] text-muted-foreground">
              Applied automatically by <code className="font-mono">./start.sh {model.id}</code> and the Launch button.
            </p>
          </div>
          <span className="font-mono text-[11px] text-muted-foreground">
            {saved ? <span className="text-success">saved</span> : "built-in"} · {overrides} override{overrides === 1 ? "" : "s"}
          </span>
        </div>

        <div className="px-5 pb-4">
          {PRESET_SCHEMA[model.id].map((group) => (
            <div key={group.title} className="mt-3">
              <div className="mb-1 font-mono text-[10px] uppercase tracking-[0.08em] text-muted-foreground/80">{group.title}</div>
              <div className="divide-y divide-border/70 rounded-lg border border-border">
                {group.fields.map((f) => (
                  <FieldRow
                    key={f.key}
                    field={f}
                    value={draft[f.key]}
                    defaultValue={defaults[f.key]}
                    modified={isFieldModified(draft, defaults, f.key)}
                    onChange={(v) => setField(f.key, v)}
                  />
                ))}
              </div>
            </div>
          ))}
        </div>

        {/* Sticky footer: CLI preview + actions */}
        <div className="sticky -bottom-5 mt-auto border-t border-border bg-card/95 px-5 py-3 backdrop-blur">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => copy(cli)}
              title="Copy equivalent CLI"
              className="group flex min-w-0 flex-1 cursor-pointer items-center gap-2 rounded-md border border-border bg-background px-3 py-1.5 text-left font-mono text-[11.5px] transition-colors hover:border-border-strong"
            >
              <span className="text-muted-foreground">$</span>
              <span className="truncate text-foreground/90">{cli}</span>
              <span className="ml-auto shrink-0 text-muted-foreground group-hover:text-foreground">
                {copied ? <Check className="h-3.5 w-3.5 text-success" /> : <Copy className="h-3.5 w-3.5" />}
              </span>
            </button>
            <div className="flex shrink-0 items-center gap-1.5">
              {confirmReset ? (
                <>
                  <Button size="sm" variant="destructive" onClick={() => void reset()}>Confirm reset</Button>
                  <Button size="sm" variant="ghost" onClick={() => setConfirmReset(false)}>Cancel</Button>
                </>
              ) : (
                <Button size="sm" variant="ghost" disabled={!saved || saving} onClick={() => setConfirmReset(true)}>
                  <RotateCcw className="h-3.5 w-3.5" /> Reset
                </Button>
              )}
              {dirty && (
                <Button size="sm" variant="ghost" onClick={() => setDrafts((p) => ({ ...p, [model.id]: savedMerged }))}>
                  Discard
                </Button>
              )}
              <Button size="sm" variant="primary" disabled={!dirty || saving} onClick={() => void save()}>
                <Save className="h-3.5 w-3.5" /> {dirty ? "Save preset" : "Saved"}
              </Button>
            </div>
          </div>
        </div>
      </Panel>
    </Surface>
  );
}

function FieldRow({
  field,
  value,
  defaultValue,
  modified,
  onChange,
}: {
  field: PresetField;
  value: unknown;
  defaultValue: unknown;
  modified: boolean;
  onChange: (v: unknown) => void;
}) {
  const defLabel =
    field.kind === "switch"
      ? defaultValue !== false
        ? "on"
        : "off"
      : field.options.find((o) => o.value === fieldValueToString(defaultValue))?.label ?? fieldValueToString(defaultValue);

  return (
    <div className="grid items-center gap-2 px-3.5 py-2.5 sm:grid-cols-[minmax(0,1fr)_auto] sm:gap-6">
      <div className="min-w-0">
        <div className="flex items-center gap-2 text-[12.5px] text-foreground">
          {field.label}
          {modified && (
            <span className="inline-flex items-center gap-1 rounded-[3px] bg-accent-brand/12 px-1.5 py-px font-mono text-[10px] text-accent-brand">
              <span className="h-1 w-1 rounded-full bg-accent-brand" />
              default {defLabel}
            </span>
          )}
        </div>
        {field.hint && <p className="mt-0.5 text-[11.5px] leading-snug text-muted-foreground">{field.hint}</p>}
      </div>
      <div className="flex justify-start sm:justify-end">
        {field.kind === "switch" ? (
          <Switch checked={value !== false} onCheckedChange={(v) => onChange(v)} aria-label={field.label} />
        ) : field.options.length <= 5 && field.options.every((o) => o.label.length <= 10) ? (
          <Segmented
            size="sm"
            aria-label={field.label}
            value={fieldValueToString(value)}
            onChange={(v) => onChange(coerce(field, v))}
            options={field.options.map((o) => ({
              value: o.value,
              label: (
                <span title={o.note}>
                  {o.label}
                </span>
              ),
            }))}
          />
        ) : (
          <Select
            aria-label={field.label}
            className="w-60 font-mono"
            value={fieldValueToString(value)}
            onChange={(e) => onChange(coerce(field, e.target.value))}
          >
            {field.options.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
                {o.note ? ` — ${o.note}` : ""}
              </option>
            ))}
          </Select>
        )}
      </div>
    </div>
  );
}

function coerce(field: PresetField, v: string): unknown {
  if (field.kind !== "select") return v;
  if (field.numeric) return Number(v);
  if (field.key === "parallel") return v === "" ? "" : Number(v);
  if (field.key === "hicache_gb") return v === "auto" ? "auto" : Number(v);
  return v;
}

const RECIPE_ICONS: Record<RecipeIcon, React.ComponentType<{ className?: string }>> = {
  solo: User,
  swarm: Users,
  context: ScrollText,
  quality: Gem,
  lean: Feather,
  vision: ImageIcon,
  fast: Zap,
  debug: Bug,
};

function RecipeCard({
  recipe: r,
  active,
  saved,
  onApply,
}: {
  recipe: Recipe;
  active: boolean;
  saved: boolean;
  onApply: () => void;
}) {
  const Icon = RECIPE_ICONS[r.icon];
  return (
    <button
      type="button"
      onClick={onApply}
      aria-pressed={active}
      className={cn(
        "group relative flex cursor-pointer flex-col rounded-lg border p-3 text-left transition-[border-color,background-color,transform] duration-150 active:scale-[0.99]",
        active
          ? "border-accent-brand/70 bg-accent-brand/[0.08] shadow-[0_0_0_1px_var(--accent-brand)]"
          : "border-border bg-background/30 hover:border-border-strong hover:bg-muted/30"
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <span className="flex min-w-0 items-center gap-2.5">
          <span
            className={cn(
              "flex h-7 w-7 shrink-0 items-center justify-center rounded-md border",
              active ? "border-accent-brand/50 bg-accent-brand text-accent-brand-foreground" : "border-border bg-muted/60 text-muted-foreground group-hover:text-foreground"
            )}
          >
            <Icon className="h-3.5 w-3.5" />
          </span>
          <span className="min-w-0">
            <span className="block truncate text-[13px] font-medium text-foreground">{r.name}</span>
            <span className="block font-mono text-[10.5px] text-muted-foreground">{r.tag}</span>
          </span>
        </span>
        <span className="flex shrink-0 items-center gap-1.5 font-mono text-[10px]">
          {r.recommended && !active && <span className="text-muted-foreground">recommended</span>}
          {saved && <span className="text-success">saved</span>}
          {active && (
            <span className="inline-flex items-center gap-1 text-accent-brand">
              <Check className="h-3 w-3" /> active
            </span>
          )}
        </span>
      </div>
      <p className="mt-2 text-[12px] leading-snug text-muted-foreground">{r.description}</p>
      <div className="mt-auto pt-2.5 font-mono text-[11px] text-foreground/85">{r.expect}</div>
    </button>
  );
}
