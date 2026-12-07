import * as React from "react";
import { RotateCcw, Save, SlidersHorizontal } from "lucide-react";
import type { AppearanceConfig } from "@/lib/theme";
import type { GlobalSettings, ModelFamily, SettingsResponse } from "@/types";
import { api } from "@/lib/api";
import { cn } from "@/lib/utils";
import {
  Badge,
  Button,
  Input,
  Select,
  Separator,
  Switch,
} from "@/components/ui/primitives";
import { CodeBlock } from "@/components/ui/CodeBlock";
import { AppearancePanel } from "@/components/AppearancePanel";

interface SettingsViewProps {
  initialSection?: "appearance" | "global" | ModelFamily | "raw";
  appearance: AppearanceConfig;
  isDark: boolean;
  onUpdateAppearance: (patch: Partial<AppearanceConfig>) => void;
  onResetAppearance: () => void;
  onChanged: () => void;
  onNotify: (msg: string, tone?: "info" | "success" | "error") => void;
}

type SectionKey = "appearance" | "global" | ModelFamily | "raw";

const NAV_ITEMS: Array<{ id: SectionKey; label: string; group: "general" | "models" | "inspect" }> = [
  { id: "appearance", label: "Appearance", group: "general" },
  { id: "global", label: "Global Defaults", group: "general" },
  { id: "qwen4-nvfp4", label: "qwen4-nvfp4", group: "models" },
  { id: "qwen4", label: "qwen4 (GGUF)", group: "models" },
  { id: "glm53", label: "glm53 (321B)", group: "models" },
  { id: "ds41", label: "ds41 (748B)", group: "models" },
  { id: "raw", label: "Raw JSON", group: "inspect" },
];

function FieldRow({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="grid items-center gap-2 py-3 sm:grid-cols-12 sm:gap-4">
      <div className="sm:col-span-6">
        <div className="text-xs font-medium text-foreground">{label}</div>
        {hint && <p className="mt-0.5 text-[11px] leading-snug text-muted-foreground">{hint}</p>}
      </div>
      <div className="flex items-center justify-start sm:col-span-6 sm:justify-end">
        {children}
      </div>
    </div>
  );
}

export function SettingsView({
  initialSection = "appearance",
  appearance,
  isDark,
  onUpdateAppearance,
  onResetAppearance,
  onChanged,
  onNotify,
}: SettingsViewProps) {
  const [section, setSection] = React.useState<SectionKey>(initialSection);
  const [data, setData] = React.useState<SettingsResponse | null>(null);
  const [saving, setSaving] = React.useState(false);
  const [confirmReset, setConfirmReset] = React.useState<string | null>(null);

  const [globalDraft, setGlobalDraft] = React.useState<GlobalSettings | null>(null);
  const [modelDrafts, setModelDrafts] = React.useState<Record<ModelFamily, Record<string, unknown>>>({
    "qwen4-nvfp4": {},
    qwen4: {},
    glm53: {},
    ds41: {},
  });

  React.useEffect(() => {
    setSection(initialSection);
  }, [initialSection]);

  const hydrate = React.useCallback((res: SettingsResponse) => {
    setData(res);
    setGlobalDraft({ ...res.global_defaults, ...res.settings.global });
    const nextModels = {} as Record<ModelFamily, Record<string, unknown>>;
    for (const item of res.catalog) {
      nextModels[item.id] = {
        ...item.defaults,
        ...(res.settings.models?.[item.id] || {}),
      };
    }
    setModelDrafts(nextModels);
  }, []);

  const load = React.useCallback(async () => {
    try {
      const res = await api.getSettings();
      hydrate(res);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Failed to load settings", "error");
    }
  }, [hydrate, onNotify]);

  React.useEffect(() => {
    void load();
  }, [load]);

  const updateModelField = (family: ModelFamily, key: string, value: unknown) => {
    setModelDrafts((prev) => ({
      ...prev,
      [family]: { ...prev[family], [key]: value },
    }));
  };

  const handleSaveGlobal = async () => {
    if (!globalDraft) return;
    setSaving(true);
    try {
      await api.saveGlobalSettings(globalDraft);
      await load();
      onChanged();
      onNotify("Saved global defaults to settings.json", "success");
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Failed to save global settings", "error");
    } finally {
      setSaving(false);
    }
  };

  const handleSaveModel = async (family: ModelFamily) => {
    setSaving(true);
    try {
      await api.saveModelPreset(family, modelDrafts[family]);
      await load();
      onChanged();
      onNotify(`Saved ${family} preset`, "success");
    } catch (err) {
      onNotify(err instanceof Error ? err.message : `Failed to save ${family} preset`, "error");
    } finally {
      setSaving(false);
    }
  };

  const handleReset = async (target: "all" | "global" | ModelFamily) => {
    setSaving(true);
    setConfirmReset(null);
    try {
      await api.resetSettings(target);
      await load();
      onChanged();
      onNotify(`Reset ${target} to built-in defaults`, "info");
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Reset failed", "error");
    } finally {
      setSaving(false);
    }
  };

  if (!data || !globalDraft) {
    return (
      <div className="rounded-lg border border-border bg-card p-6 text-xs text-muted-foreground">
        Loading settings...
      </div>
    );
  }

  const savedModels = data.settings.models || {};
  const hasGlobalSaved = Object.keys(data.settings.global || {}).length > 0;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-base font-semibold tracking-tight text-foreground">
            Settings &amp; Per-Model Presets
          </h1>
          <p className="font-mono text-[11px] text-muted-foreground">
            Synced 1:1 with <span className="text-foreground/90">{data.path}</span> (shared with CLI{" "}
            <code className="text-foreground/90">./start.sh settings</code>)
          </p>
        </div>
        {data.error && (
          <Badge variant="warning">Corrupt JSON ignored: {data.error}</Badge>
        )}
      </div>

      <div className="grid gap-4 lg:grid-cols-12">
        {/* Vertical Section Nav */}
        <aside className="lg:col-span-3">
          <nav className="space-y-4 rounded-lg border border-border bg-sidebar/65 p-2.5">
            {(["general", "models", "inspect"] as const).map((grp) => (
              <div key={grp} className="space-y-1">
                <div className="px-2 font-mono text-[10px] font-semibold uppercase tracking-wider text-muted-foreground/80">
                  {grp === "general" ? "General" : grp === "models" ? "Model Presets" : "Inspect"}
                </div>
                {NAV_ITEMS.filter((n) => n.group === grp).map((item) => {
                  const active = section === item.id;
                  const isSaved =
                    item.id === "appearance"
                      ? Boolean(data.settings.ui && Object.keys(data.settings.ui).length > 0)
                      : item.id === "global"
                        ? hasGlobalSaved
                        : item.id !== "raw" && Boolean(savedModels[item.id]);
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setSection(item.id);
                        setConfirmReset(null);
                      }}
                      className={cn(
                        "flex w-full items-center justify-between gap-2 rounded-md px-2.5 py-1.5 text-left text-xs font-medium transition-colors cursor-pointer",
                        active
                          ? "bg-card-elevated text-foreground"
                          : "text-muted-foreground hover:bg-muted/50 hover:text-foreground"
                      )}
                    >
                      <span className="truncate">{item.label}</span>
                      {isSaved && (
                        <span
                          className="h-1.5 w-1.5 shrink-0 rounded-full bg-success"
                          title="Custom preset saved"
                        />
                      )}
                    </button>
                  );
                })}
              </div>
            ))}
          </nav>
        </aside>

        {/* Form Content Panel */}
        <div className="lg:col-span-9">
          {section === "appearance" && (
            <AppearancePanel
              appearance={appearance}
              isDark={isDark}
              onUpdate={onUpdateAppearance}
              onReset={onResetAppearance}
            />
          )}

          {section === "global" && (
            <div className="rounded-lg border border-border bg-card p-5">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3">
                <div>
                  <h2 className="text-sm font-semibold text-foreground">Global Defaults</h2>
                  <p className="text-xs text-muted-foreground">
                    Applied across interactive, CLI, tunnel, and stop commands unless overridden by flags.
                  </p>
                </div>
                {hasGlobalSaved ? (
                  <Badge variant="success">Saved</Badge>
                ) : (
                  <Badge variant="outline">Built-in</Badge>
                )}
              </div>
              <Separator />

              <div className="divide-y divide-border/70">
                <FieldRow label="Default model" hint="Pre-selected model when running ./start.sh">
                  <Select
                    className="w-56 font-mono"
                    value={globalDraft.default_model}
                    onChange={(e) =>
                      setGlobalDraft({ ...globalDraft, default_model: e.target.value as ModelFamily })
                    }
                  >
                    <option value="qwen4-nvfp4">qwen4-nvfp4 (Recommended)</option>
                    <option value="qwen4">qwen4 (GGUF)</option>
                    <option value="glm53">glm53 (321B)</option>
                    <option value="ds41">ds41 (748B)</option>
                  </Select>
                </FieldRow>

                <FieldRow label="Local API port" hint="Default OpenAI/Anthropic local port (1-65535)">
                  <Input
                    type="number"
                    min={1}
                    max={65535}
                    className="w-36 font-mono tabular-nums"
                    value={globalDraft.port}
                    onChange={(e) =>
                      setGlobalDraft({ ...globalDraft, port: Number(e.target.value) || 18100 })
                    }
                  />
                </FieldRow>

                <FieldRow label="Colab session name" hint="Used by start.sh, tunnel.sh, and stop.sh">
                  <Input
                    className="w-52 font-mono"
                    value={globalDraft.session}
                    onChange={(e) =>
                      setGlobalDraft({ ...globalDraft, session: e.target.value })
                    }
                  />
                </FieldRow>

                <FieldRow label="Tunnel mode" hint="Foreground keeps logs attached; background detaches">
                  <Select
                    className="w-36 font-mono"
                    value={globalDraft.tunnel_mode}
                    onChange={(e) =>
                      setGlobalDraft({
                        ...globalDraft,
                        tunnel_mode: e.target.value === "bg" ? "bg" : "fg",
                      })
                    }
                  >
                    <option value="fg">Foreground (fg)</option>
                    <option value="bg">Background (bg)</option>
                  </Select>
                </FieldRow>

                <FieldRow
                  label="Auto-retry GPU allocation"
                  hint="Retry with smart backoff when Colab GPUs are temporarily busy"
                >
                  <Switch
                    checked={globalDraft.wait_for_gpu}
                    onCheckedChange={(v) => setGlobalDraft({ ...globalDraft, wait_for_gpu: v })}
                  />
                </FieldRow>

                <FieldRow
                  label="macOS desktop alerts"
                  hint="Sound notifications on GPU allocated, model ready, and errors"
                >
                  <Switch
                    checked={globalDraft.notify}
                    onCheckedChange={(v) => setGlobalDraft({ ...globalDraft, notify: v })}
                  />
                </FieldRow>

                <FieldRow
                  label="Auto smoke benchmark"
                  hint="Run TTFT + tok/s check automatically right after startup"
                >
                  <div className="flex items-center gap-3">
                    {globalDraft.bench && (
                      <Input
                        type="number"
                        min={0}
                        max={32}
                        title="Concurrent burst streams (0 = auto/solo)"
                        placeholder="0 = auto"
                        className="w-24 font-mono tabular-nums"
                        value={globalDraft.bench_concur}
                        onChange={(e) =>
                          setGlobalDraft({
                            ...globalDraft,
                            bench_concur: Math.max(0, Math.min(32, Number(e.target.value) || 0)),
                          })
                        }
                      />
                    )}
                    <Switch
                      checked={globalDraft.bench}
                      onCheckedChange={(v) =>
                        setGlobalDraft({
                          ...globalDraft,
                          bench: v,
                          bench_concur: v ? globalDraft.bench_concur : 0,
                        })
                      }
                    />
                  </div>
                </FieldRow>

                <FieldRow
                  label="Auto GPU fallback order"
                  hint="Space-separated order used with --gpu auto (e.g. G4 H100)"
                >
                  <Input
                    className="w-52 font-mono uppercase"
                    value={globalDraft.gpu_order}
                    onChange={(e) =>
                      setGlobalDraft({ ...globalDraft, gpu_order: e.target.value.toUpperCase() })
                    }
                  />
                </FieldRow>
              </div>

              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-4">
                {confirmReset === "global" ? (
                  <div className="flex items-center gap-1.5">
                    <Button size="xs" variant="destructive" onClick={() => handleReset("global")}>
                      Confirm Reset Global
                    </Button>
                    <Button size="xs" variant="ghost" onClick={() => setConfirmReset(null)}>
                      Cancel
                    </Button>
                  </div>
                ) : (
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={!hasGlobalSaved || saving}
                    onClick={() => setConfirmReset("global")}
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Reset Global
                  </Button>
                )}

                <Button size="sm" variant="primary" disabled={saving} onClick={handleSaveGlobal}>
                  <Save className="h-3.5 w-3.5" />
                  Save Global Defaults
                </Button>
              </div>
            </div>
          )}

          {section === "qwen4-nvfp4" && (
            <ModelPresetPanel
              title="Qwen4-35B-A3B Uncensored NVFP4"
              subtitle="SGLang qwen4 day-0 · Blackwell G4 only · RadixCache + Mamba L3/64"
              saved={Boolean(savedModels["qwen4-nvfp4"])}
              saving={saving}
              confirmReset={confirmReset === "qwen4-nvfp4"}
              onAskReset={() => setConfirmReset("qwen4-nvfp4")}
              onCancelReset={() => setConfirmReset(null)}
              onReset={() => handleReset("qwen4-nvfp4")}
              onSave={() => handleSaveModel("qwen4-nvfp4")}
            >
              <FieldRow label="Profile" hint="speed = Marlin W4A16 (1-8 agents); concur = flashinfer_cutlass W4A4 (8-32 agents)">
                <Select
                  className="w-52 font-mono"
                  value={String(modelDrafts["qwen4-nvfp4"].profile || "speed")}
                  onChange={(e) => updateModelField("qwen4-nvfp4", "profile", e.target.value)}
                >
                  <option value="speed">speed (Marlin, 1-8 agents)</option>
                  <option value="concur">concur (CUTLASS, 8-32 agents)</option>
                </Select>
              </FieldRow>
              <FieldRow label="Speculative decoding" hint="DFlash2 block-8 delivers highest solo + multi-agent speed">
                <Select
                  className="w-52 font-mono"
                  value={String(modelDrafts["qwen4-nvfp4"].spec || "dflash")}
                  onChange={(e) => updateModelField("qwen4-nvfp4", "spec", e.target.value)}
                >
                  <option value="dflash">dflash (DFlash2 block-8)</option>
                  <option value="nextn">nextn (Native MTP)</option>
                  <option value="none">none (disabled)</option>
                </Select>
              </FieldRow>
              <FieldRow label="Context length" hint="Max sequence window (tokens)">
                <Select
                  className="w-52 font-mono"
                  value={String(modelDrafts["qwen4-nvfp4"].ctx || 262144)}
                  onChange={(e) => updateModelField("qwen4-nvfp4", "ctx", Number(e.target.value))}
                >
                  <option value="131072">131K (131072)</option>
                  <option value="262144">262K (262144)</option>
                  <option value="524288">524K (524288)</option>
                  <option value="1048576">1M (1048576)</option>
                </Select>
              </FieldRow>
              <FieldRow label="KV cache dtype" hint="bf16 is lossless (~1.05M token GPU KV pool)">
                <Select
                  className="w-52 font-mono"
                  value={String(modelDrafts["qwen4-nvfp4"].kv || "bf16")}
                  onChange={(e) => updateModelField("qwen4-nvfp4", "kv", e.target.value)}
                >
                  <option value="bf16">bf16 (lossless)</option>
                  <option value="fp8_e4m3">fp8_e4m3</option>
                  <option value="fp8_e5m2">fp8_e5m2</option>
                </Select>
              </FieldRow>
              <FieldRow label="MoE runner backend" hint="auto selects Marlin for speed and flashinfer_cutlass for concur">
                <Select
                  className="w-52 font-mono"
                  value={String(modelDrafts["qwen4-nvfp4"].moe_backend || "auto")}
                  onChange={(e) => updateModelField("qwen4-nvfp4", "moe_backend", e.target.value)}
                >
                  <option value="auto">auto</option>
                  <option value="marlin">marlin</option>
                  <option value="flashinfer_cutlass">flashinfer_cutlass</option>
                </Select>
              </FieldRow>
              <FieldRow label="CPU RAM L2 HiCache" hint="Opt-in host RAM KV cache (up to 120 GiB on G4)">
                <Select
                  className="w-52 font-mono"
                  value={String(modelDrafts["qwen4-nvfp4"].hicache_gb ?? 0)}
                  onChange={(e) =>
                    updateModelField(
                      "qwen4-nvfp4",
                      "hicache_gb",
                      e.target.value === "auto" ? "auto" : Number(e.target.value)
                    )
                  }
                >
                  <option value="0">Off (default)</option>
                  <option value="auto">Auto (up to 120 GiB RAM)</option>
                  <option value="64">64 GiB</option>
                  <option value="96">96 GiB</option>
                  <option value="120">120 GiB</option>
                </Select>
              </FieldRow>
            </ModelPresetPanel>
          )}

          {section === "qwen4" && (
            <ModelPresetPanel
              title="Qwen4-35B-A3B Uncensored GGUF"
              subtitle="Prebuilt llama.cpp CUDA-12.8 · Vision mmproj + MTP + unified KV"
              saved={Boolean(savedModels.qwen4)}
              saving={saving}
              confirmReset={confirmReset === "qwen4"}
              onAskReset={() => setConfirmReset("qwen4")}
              onCancelReset={() => setConfirmReset(null)}
              onReset={() => handleReset("qwen4")}
              onSave={() => handleSaveModel("qwen4")}
            >
              <FieldRow label="Quantization" hint="Q8_0 (60 GB) fits completely in G4 96 GB and H100 80 GB">
                <Select
                  className="w-52 font-mono"
                  value={String(modelDrafts.qwen4.quant || "q8_0")}
                  onChange={(e) => updateModelField("qwen4", "quant", e.target.value)}
                >
                  <option value="q8_0">Q8_0 (60.0 GB · 91.6%)</option>
                  <option value="q6_k">AD-Q6_K (54.1 GB · 91.5%)</option>
                  <option value="q5_k_m">AD-Q5_K_M (43.7 GB · 91.3%)</option>
                  <option value="q4_k_m">AD-Q4_K_M (38.6 GB · 90.5%)</option>
                  <option value="iq4_xs">AD-IQ4_XS (35.4 GB)</option>
                  <option value="iq3_s">AD-IQ3_S (31.1 GB)</option>
                  <option value="iq2_xs">AD-IQ2_XS (24.2 GB)</option>
                  <option value="iq2_xxs">AD-IQ2_XXS (23.1 GB)</option>
                </Select>
              </FieldRow>
              <FieldRow label="Context length">
                <Select
                  className="w-52 font-mono"
                  value={String(modelDrafts.qwen4.ctx || 131072)}
                  onChange={(e) => updateModelField("qwen4", "ctx", Number(e.target.value))}
                >
                  <option value="65536">64K (65536)</option>
                  <option value="131072">131K (131072)</option>
                  <option value="262144">262K (262144)</option>
                  <option value="524288">524K (524288)</option>
                </Select>
              </FieldRow>
              <FieldRow label="GPU target" hint="auto rotates through your fallback GPU order">
                <Select
                  className="w-52 font-mono"
                  value={String(modelDrafts.qwen4.gpu || "auto")}
                  onChange={(e) => updateModelField("qwen4", "gpu", e.target.value)}
                >
                  <option value="auto">Auto (G4 → H100)</option>
                  <option value="G4">G4 96 GB</option>
                  <option value="H100">H100 80 GB</option>
                  <option value="A100">A100</option>
                </Select>
              </FieldRow>
              <FieldRow label="Profile" hint="speed = 4 unified slots; concur = 8 unified slots">
                <Select
                  className="w-52 font-mono"
                  value={String(modelDrafts.qwen4.profile || "speed")}
                  onChange={(e) => updateModelField("qwen4", "profile", e.target.value)}
                >
                  <option value="speed">speed (4 slots)</option>
                  <option value="concur">concur (8 slots)</option>
                </Select>
              </FieldRow>
              <FieldRow label="Reasoning mode">
                <Select
                  className="w-52 font-mono"
                  value={String(modelDrafts.qwen4.reasoning || "auto")}
                  onChange={(e) => updateModelField("qwen4", "reasoning", e.target.value)}
                >
                  <option value="auto">auto</option>
                  <option value="on">on</option>
                  <option value="off">off</option>
                </Select>
              </FieldRow>
              <FieldRow label="KV cache dtype">
                <Select
                  className="w-52 font-mono"
                  value={String(modelDrafts.qwen4.kv || "q8_0")}
                  onChange={(e) => updateModelField("qwen4", "kv", e.target.value)}
                >
                  <option value="q8_0">q8_0</option>
                  <option value="bf16">bf16</option>
                  <option value="f16">f16</option>
                </Select>
              </FieldRow>
              <FieldRow label="Vision projector (mmproj BF16)" hint="+0.9 GB for screenshot & image understanding">
                <Switch
                  checked={modelDrafts.qwen4.vision !== false}
                  onCheckedChange={(v) => updateModelField("qwen4", "vision", v)}
                />
              </FieldRow>
              <FieldRow label="Built-in MTP speculative decoding">
                <Switch
                  checked={modelDrafts.qwen4.mtp !== false}
                  onCheckedChange={(v) => updateModelField("qwen4", "mtp", v)}
                />
              </FieldRow>
            </ModelPresetPanel>
          )}

          {section === "glm53" && (
            <ModelPresetPanel
              title="GLM-5.3-Flash Uncensored (321B-A18B)"
              subtitle="Project Maya Maxrio9 v3 · EXL3 + Multi-DFlash2"
              saved={Boolean(savedModels.glm53)}
              saving={saving}
              confirmReset={confirmReset === "glm53"}
              onAskReset={() => setConfirmReset("glm53")}
              onCancelReset={() => setConfirmReset(null)}
              onReset={() => handleReset("glm53")}
              onSave={() => handleSaveModel("glm53")}
            >
              <FieldRow label="EXL3 Quantization Tier">
                <Select
                  className="w-52 font-mono"
                  value={String(modelDrafts.glm53.tier || "2.51")}
                  onChange={(e) => updateModelField("glm53", "tier", e.target.value)}
                >
                  <option value="2.51">2.51 bpw (98.1 GiB · fastest)</option>
                  <option value="3.05">3.05 bpw (117.5 GiB · balanced)</option>
                  <option value="4.05">4.05 bpw (153.8 GiB · Q4-class)</option>
                </Select>
              </FieldRow>
              <FieldRow label="Context length">
                <Select
                  className="w-52 font-mono"
                  value={String(modelDrafts.glm53.ctx || 131072)}
                  onChange={(e) => updateModelField("glm53", "ctx", Number(e.target.value))}
                >
                  <option value="131072">131K (131072)</option>
                  <option value="262144">262K (262144)</option>
                </Select>
              </FieldRow>
              <FieldRow label="Profile">
                <Select
                  className="w-52 font-mono"
                  value={String(modelDrafts.glm53.profile || "single")}
                  onChange={(e) => updateModelField("glm53", "profile", e.target.value)}
                >
                  <option value="single">single (solo)</option>
                  <option value="concur">concur (8 agents)</option>
                  <option value="prefill-fast">prefill-fast (v3 only)</option>
                </Select>
              </FieldRow>
              <FieldRow label="Engine">
                <Select
                  className="w-52 font-mono"
                  value={String(modelDrafts.glm53.engine || "v3")}
                  onChange={(e) => updateModelField("glm53", "engine", e.target.value)}
                >
                  <option value="v3">v3 (Maxrio9)</option>
                  <option value="stock">stock (upstream Maya)</option>
                </Select>
              </FieldRow>
              <FieldRow label="KV cache">
                <Select
                  className="w-52 font-mono"
                  value={String(modelDrafts.glm53.kv || "auto")}
                  onChange={(e) => updateModelField("glm53", "kv", e.target.value)}
                >
                  <option value="auto">auto</option>
                  <option value="int8">int8</option>
                  <option value="k8v4">k8v4</option>
                </Select>
              </FieldRow>
              <FieldRow label="GPU target">
                <Select
                  className="w-52 font-mono"
                  value={String(modelDrafts.glm53.gpu || "G4")}
                  onChange={(e) => updateModelField("glm53", "gpu", e.target.value)}
                >
                  <option value="G4">G4 96 GB</option>
                  <option value="H100">H100 80 GB</option>
                  <option value="auto">Auto (G4 → H100)</option>
                </Select>
              </FieldRow>
            </ModelPresetPanel>
          )}

          {section === "ds41" && (
            <ModelPresetPanel
              title="DeepSeek-V4.1-Flash Abliterated (748B)"
              subtitle="Project Maya DS4 · Mix-128G RAM + SSD split · requires HF_TOKEN"
              saved={Boolean(savedModels.ds41)}
              saving={saving}
              confirmReset={confirmReset === "ds41"}
              onAskReset={() => setConfirmReset("ds41")}
              onCancelReset={() => setConfirmReset(null)}
              onReset={() => handleReset("ds41")}
              onSave={() => handleSaveModel("ds41")}
            >
              <FieldRow label="DSpark Drafter">
                <Select
                  className="w-52 font-mono"
                  value={String(modelDrafts.ds41.drafter || "xs2")}
                  onChange={(e) => updateModelField("ds41", "drafter", e.target.value)}
                >
                  <option value="xs2">xs2 (4.25 GB · fast)</option>
                  <option value="full">full (7.97 GB)</option>
                  <option value="none">none (disabled)</option>
                </Select>
              </FieldRow>
              <FieldRow label="Context length">
                <Select
                  className="w-52 font-mono"
                  value={String(modelDrafts.ds41.ctx || 131072)}
                  onChange={(e) => updateModelField("ds41", "ctx", Number(e.target.value))}
                >
                  <option value="131072">131K (131072)</option>
                  <option value="262144">262K (262144)</option>
                </Select>
              </FieldRow>
              <FieldRow label="Profile">
                <Select
                  className="w-52 font-mono"
                  value={String(modelDrafts.ds41.profile || "single")}
                  onChange={(e) => updateModelField("ds41", "profile", e.target.value)}
                >
                  <option value="single">single (1 slot)</option>
                  <option value="concur">concur (4 slots, SLOT_KEEP=1)</option>
                </Select>
              </FieldRow>
              <FieldRow label="GPU target">
                <Select
                  className="w-52 font-mono"
                  value={String(modelDrafts.ds41.gpu || "G4")}
                  onChange={(e) => updateModelField("ds41", "gpu", e.target.value)}
                >
                  <option value="G4">G4 96 GB</option>
                  <option value="H100">H100 80 GB</option>
                  <option value="auto">Auto (G4 → H100)</option>
                </Select>
              </FieldRow>
            </ModelPresetPanel>
          )}

          {section === "raw" && (
            <div className="space-y-3">
              <CodeBlock
                title={data.path}
                language="json"
                code={JSON.stringify(data.settings, null, 2)}
              />
              <div className="flex items-center justify-between rounded-lg border border-border bg-card px-4 py-3">
                <div className="text-xs text-muted-foreground">
                  {data.exists
                    ? "Remove settings.json to restore pure built-in defaults across all models."
                    : "No settings file saved on disk yet (currently using built-in defaults)."}
                </div>
                {confirmReset === "all" ? (
                  <div className="flex items-center gap-1.5">
                    <Button size="xs" variant="destructive" onClick={() => handleReset("all")}>
                      Confirm Reset All
                    </Button>
                    <Button size="xs" variant="ghost" onClick={() => setConfirmReset(null)}>
                      Cancel
                    </Button>
                  </div>
                ) : (
                  <Button
                    size="xs"
                    variant="destructive"
                    disabled={!data.exists || saving}
                    onClick={() => setConfirmReset("all")}
                  >
                    <RotateCcw className="h-3 w-3" />
                    Reset All Settings
                  </Button>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function ModelPresetPanel({
  title,
  subtitle,
  saved,
  saving,
  confirmReset,
  onAskReset,
  onCancelReset,
  onReset,
  onSave,
  children,
}: {
  title: string;
  subtitle: string;
  saved: boolean;
  saving: boolean;
  confirmReset: boolean;
  onAskReset: () => void;
  onCancelReset: () => void;
  onReset: () => void;
  onSave: () => void;
  children: React.ReactNode;
}) {
  return (
    <div className="rounded-lg border border-border bg-card p-5">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3">
        <div>
          <h2 className="flex items-center gap-2 text-sm font-semibold text-foreground">
            <SlidersHorizontal className="h-3.5 w-3.5 text-accent-brand" />
            {title}
          </h2>
          <p className="mt-0.5 font-mono text-[11px] text-muted-foreground">{subtitle}</p>
        </div>
        {saved ? <Badge variant="success">Saved Preset</Badge> : <Badge variant="outline">Built-in</Badge>}
      </div>
      <Separator />
      <div className="divide-y divide-border/70">{children}</div>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-4">
        {confirmReset ? (
          <div className="flex items-center gap-1.5">
            <Button size="xs" variant="destructive" onClick={onReset}>
              Confirm Reset Preset
            </Button>
            <Button size="xs" variant="ghost" onClick={onCancelReset}>
              Cancel
            </Button>
          </div>
        ) : (
          <Button size="sm" variant="ghost" disabled={!saved || saving} onClick={onAskReset}>
            <RotateCcw className="h-3.5 w-3.5" />
            Reset Preset
          </Button>
        )}
        <Button size="sm" variant="primary" disabled={saving} onClick={onSave}>
          <Save className="h-3.5 w-3.5" />
          Save Preset
        </Button>
      </div>
    </div>
  );
}
