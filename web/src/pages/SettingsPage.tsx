import * as React from "react";
import { FileJson, Palette, RotateCcw, Save, Settings2 } from "lucide-react";
import type { Dashboard } from "@/hooks/useDashboard";
import type { GlobalSettings, ModelFamily, SettingsResponse } from "@/types";
import { api } from "@/lib/api";
import { cn } from "@/lib/utils";
import { Button, Input, Select, Switch } from "@/components/ui/primitives";
import { CodeBlock } from "@/components/ui/CodeBlock";
import { AppearancePanel } from "@/components/AppearancePanel";
import { Segmented } from "@/components/ui/kit";

export type SettingsTab = "general" | "appearance" | "raw";

const TABS: Array<{ id: SettingsTab; label: string; Icon: React.ComponentType<{ className?: string }> }> = [
  { id: "general", label: "General", Icon: Settings2 },
  { id: "appearance", label: "Appearance", Icon: Palette },
  { id: "raw", label: "settings.json", Icon: FileJson },
];

function Row({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="grid items-center gap-2 px-4 py-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:gap-8">
      <div>
        <div className="text-[13px] text-foreground">{label}</div>
        {hint && <p className="mt-0.5 text-[11.5px] leading-snug text-muted-foreground">{hint}</p>}
      </div>
      <div className="flex justify-start sm:justify-end">{children}</div>
    </div>
  );
}

export function SettingsPage({
  dash,
  tab,
  onTab,
}: {
  dash: Dashboard;
  tab: SettingsTab;
  onTab: (t: SettingsTab) => void;
}) {
  const { notify, refresh, appearance, isDark, updateAppearance, resetAppearance } = dash;
  const [data, setData] = React.useState<SettingsResponse | null>(null);
  const [draft, setDraft] = React.useState<GlobalSettings | null>(null);
  const [saving, setSaving] = React.useState(false);
  const [confirm, setConfirm] = React.useState<"global" | "all" | null>(null);

  const load = React.useCallback(async () => {
    try {
      const res = await api.getSettings();
      setData(res);
      setDraft({ ...res.global_defaults, ...res.settings.global });
    } catch (err) {
      notify(err instanceof Error ? err.message : "Failed to load settings", "error");
    }
  }, [notify]);

  React.useEffect(() => {
    void load();
  }, [load, tab]);

  const saved = data ? { ...data.global_defaults, ...data.settings.global } : null;
  const dirty = Boolean(draft && saved && JSON.stringify(draft) !== JSON.stringify(saved));
  const hasSaved = Boolean(data && Object.keys(data.settings.global || {}).length > 0);

  const save = async () => {
    if (!draft) return;
    setSaving(true);
    try {
      await api.saveGlobalSettings(draft);
      await load();
      void refresh(false);
      notify("Global defaults saved to settings.json", "success");
    } catch (err) {
      notify(err instanceof Error ? err.message : "Save failed", "error");
    } finally {
      setSaving(false);
    }
  };

  const reset = async (target: "global" | "all") => {
    setSaving(true);
    setConfirm(null);
    try {
      await api.resetSettings(target);
      await load();
      void refresh(false);
      notify(target === "all" ? "All settings reset to built-in defaults" : "Global defaults reset");
    } catch (err) {
      notify(err instanceof Error ? err.message : "Reset failed", "error");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border">
        <div role="tablist" className="flex gap-4">
          {TABS.map(({ id, label, Icon }) => (
            <button
              key={id}
              role="tab"
              aria-selected={tab === id}
              type="button"
              onClick={() => onTab(id)}
              className={cn(
                "relative -mb-px flex cursor-pointer items-center gap-1.5 border-b-2 px-0.5 pb-2.5 text-[13px] transition-colors",
                tab === id ? "border-foreground text-foreground" : "border-transparent text-muted-foreground hover:text-foreground"
              )}
            >
              <Icon className="h-3.5 w-3.5" />
              {label}
            </button>
          ))}
        </div>
        {data && (
          <span title={data.path} className="max-w-[300px] truncate pb-2.5 font-mono text-[11px] text-muted-foreground">
            {data.path}
            {data.error && <span className="text-warning"> · corrupt JSON ignored</span>}
          </span>
        )}
      </div>

      {tab === "appearance" && (
        <AppearancePanel appearance={appearance} isDark={isDark} onUpdate={updateAppearance} onReset={resetAppearance} />
      )}

      {tab === "general" && (
        <>
          {!draft ? (
            <div className="h-80 animate-pulse rounded-lg border border-border bg-card" />
          ) : (
            <div className="space-y-5">
              <section>
                <h3 className="mb-2 text-[13px] font-medium text-foreground">Launch</h3>
                <div className="divide-y divide-border/70 rounded-lg border border-border bg-card">
                  <Row label="Default model" hint="Pre-selected when running ./start.sh and on Overview quick launch">
                    <Select className="w-56 font-mono" value={draft.default_model} onChange={(e) => setDraft({ ...draft, default_model: e.target.value as ModelFamily })}>
                      {(data?.catalog ?? []).map((m) => (
                        <option key={m.id} value={m.id}>{m.id} — {m.shortTitle}</option>
                      ))}
                    </Select>
                  </Row>
                  <Row label="Auto-retry GPU allocation" hint="Smart backoff while Colab GPUs are busy; stops instantly on auth/quota errors">
                    <Switch checked={draft.wait_for_gpu} onCheckedChange={(v) => setDraft({ ...draft, wait_for_gpu: v })} />
                  </Row>
                  <Row label="GPU fallback order" hint="Space-separated rotation used with --gpu auto">
                    <Input className="w-44 font-mono uppercase" value={draft.gpu_order} onChange={(e) => setDraft({ ...draft, gpu_order: e.target.value.toUpperCase() })} />
                  </Row>
                  <Row label="Smoke benchmark on startup" hint="TTFT + tok/s check right after the model is ready (0 concurrent = solo)">
                    <div className="flex items-center gap-3">
                      {draft.bench && (
                        <Input
                          type="number"
                          min={0}
                          max={32}
                          aria-label="Concurrent streams"
                          className="w-20 font-mono tabular-nums"
                          value={draft.bench_concur}
                          onChange={(e) => setDraft({ ...draft, bench_concur: Math.max(0, Math.min(32, Number(e.target.value) || 0)) })}
                        />
                      )}
                      <Switch checked={draft.bench} onCheckedChange={(v) => setDraft({ ...draft, bench: v, bench_concur: v ? draft.bench_concur : 0 })} />
                    </div>
                  </Row>
                </div>
              </section>

              <section>
                <h3 className="mb-2 text-[13px] font-medium text-foreground">Connection</h3>
                <div className="divide-y divide-border/70 rounded-lg border border-border bg-card">
                  <Row label="Local API port" hint="OpenAI + Anthropic endpoint on 127.0.0.1">
                    <Input type="number" min={1} max={65535} className="w-28 font-mono tabular-nums" value={draft.port} onChange={(e) => setDraft({ ...draft, port: Number(e.target.value) || 18100 })} />
                  </Row>
                  <Row label="Colab session name" hint="Shared by start.sh, tunnel.sh and stop.sh">
                    <Input className="w-44 font-mono" value={draft.session} onChange={(e) => setDraft({ ...draft, session: e.target.value })} />
                  </Row>
                  <Row label="Tunnel mode" hint="Foreground keeps logs attached; background detaches">
                    <Segmented
                      value={draft.tunnel_mode}
                      onChange={(v) => setDraft({ ...draft, tunnel_mode: v })}
                      options={[
                        { value: "fg", label: "foreground" },
                        { value: "bg", label: "background" },
                      ]}
                    />
                  </Row>
                  <Row label="macOS desktop alerts" hint="Sound + notification when a GPU is allocated, the model is ready, or something fails">
                    <Switch checked={draft.notify} onCheckedChange={(v) => setDraft({ ...draft, notify: v })} />
                  </Row>
                </div>
              </section>

              <div className="flex items-center justify-between">
                {confirm === "global" ? (
                  <span className="flex gap-1.5">
                    <Button size="sm" variant="destructive" onClick={() => void reset("global")}>Confirm reset</Button>
                    <Button size="sm" variant="ghost" onClick={() => setConfirm(null)}>Cancel</Button>
                  </span>
                ) : (
                  <Button size="sm" variant="ghost" disabled={!hasSaved || saving} onClick={() => setConfirm("global")}>
                    <RotateCcw className="h-3.5 w-3.5" /> Reset to built-in
                  </Button>
                )}
                <span className="flex gap-1.5">
                  {dirty && saved && (
                    <Button size="sm" variant="ghost" onClick={() => setDraft(saved)}>Discard</Button>
                  )}
                  <Button size="sm" variant="primary" disabled={!dirty || saving} onClick={() => void save()}>
                    <Save className="h-3.5 w-3.5" /> {dirty ? "Save changes" : "Saved"}
                  </Button>
                </span>
              </div>
            </div>
          )}
        </>
      )}

      {tab === "raw" && data && (
        <div className="space-y-3">
          <CodeBlock title={data.path} language="json" code={JSON.stringify(data.settings, null, 2)} />
          <div className="flex items-center justify-between rounded-lg border border-destructive/25 bg-destructive/[0.04] px-4 py-3">
            <div>
              <div className="text-[13px] text-foreground">Reset everything</div>
              <div className="text-[11.5px] text-muted-foreground">
                {data.exists ? "Deletes settings.json — all models fall back to built-in defaults." : "No settings file on disk yet."}
              </div>
            </div>
            {confirm === "all" ? (
              <span className="flex gap-1.5">
                <Button size="sm" variant="destructive" onClick={() => void reset("all")}>Confirm</Button>
                <Button size="sm" variant="ghost" onClick={() => setConfirm(null)}>Cancel</Button>
              </span>
            ) : (
              <Button size="sm" variant="destructive" disabled={!data.exists || saving} onClick={() => setConfirm("all")}>
                <RotateCcw className="h-3.5 w-3.5" /> Reset all
              </Button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
