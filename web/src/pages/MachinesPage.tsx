import * as React from "react";
import {
  Bell,
  BellOff,
  Cable,
  CheckCircle2,
  Cpu,
  ExternalLink,
  Loader2,
  Plug,
  Power,
  Radar,
  RefreshCw,
  Server,
  Square,
  User,
  XCircle,
} from "lucide-react";
import type { Dashboard } from "@/hooks/useDashboard";
import type { RouteKey } from "@/components/shell/Sidebar";
import { getBrowserNotifyState, requestBrowserNotifyPermission, type BrowserNotifyState } from "@/lib/notify";
import { cn, formatClock, formatElapsed } from "@/lib/utils";
import { Button, Input, Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/primitives";
import { CodeBlock } from "@/components/ui/CodeBlock";
import { EmptyState, KV, Panel, PanelHeader, StatusDot, Surface } from "@/components/ui/kit";

const GPU_CHOICES = [
  { id: "G4", name: "G4", vram: "96 GB Blackwell", rate: 12.35, note: "Best for qwen4-nvfp4" },
  { id: "H100", name: "H100", vram: "80 GB Hopper", rate: 18.05, note: "Fallback, GGUF / GLM" },
  { id: "auto", name: "Auto", vram: "rotate order", rate: null, note: "" },
  { id: "A100", name: "A100", vram: "High-mem", rate: null, note: "GGUF only" },
] as const;

export function MachinesPage({ dash, onNavigate }: { dash: Dashboard; onNavigate: (r: RouteKey) => void }) {
  const { overview, actions, busy, refresh, refreshing } = dash;
  const [gpu, setGpu] = React.useState<string>("G4");
  const [session, setSession] = React.useState<string>(overview?.effective_global.session || "colab-g4");
  const [perm, setPerm] = React.useState<BrowserNotifyState>(() => getBrowserNotifyState());
  const [confirmStop, setConfirmStop] = React.useState<string | null>(null);
  if (!overview) return null;

  const { colab, allocator: al, server, proxy, job, effective_global } = overview;
  const searching = al.status === "searching";
  const apiPort = proxy.client_port || effective_global.port || 18100;
  const model = server.model_id || "qwen4-35b-a3b-uncensored-nvfp4";
  const rateActive = Boolean(colab.usage_rate && !/^0(\.0+)?\/hr$/i.test(colab.usage_rate.trim()));

  const snippets = {
    pi: `{
  "providers": {
    "local": {
      "name": "Local (colab-serve)",
      "baseUrl": "http://127.0.0.1:${apiPort}/v1",
      "apiKey": "sk-local",
      "api": "openai-completions",
      "models": [
        { "id": "${model}", "reasoning": true, "contextWindow": ${server.max_model_len || 262144}, "maxTokens": 32768 }
      ]
    }
  }
}`,
    claude: `ANTHROPIC_BASE_URL="http://127.0.0.1:${apiPort}" \\
ANTHROPIC_AUTH_TOKEN="sk-local" \\
ANTHROPIC_MODEL="${model}" \\
claude`,
    openai: `export OPENAI_BASE_URL="http://127.0.0.1:${apiPort}/v1"
export OPENAI_API_KEY="sk-local"
export OPENAI_MODEL="${model}"`,
    curl: `curl -s http://127.0.0.1:${apiPort}/v1/models | python3 -m json.tool`,
  };

  return (
    <div className="space-y-4">
      <Surface className="lg:grid-cols-12">
        {/* ---------------------------- Allocator ---------------------------- */}
        <Panel className="lg:col-span-8">
          <PanelHeader
            title="Allocate GPU machine"
            icon={Radar}
            meta="retries with backoff when busy · alerts when found"
            actions={
              perm === "granted" ? (
                <span className="inline-flex items-center gap-1.5 font-mono text-[11px] text-success"><Bell className="h-3 w-3" /> alerts on</span>
              ) : perm === "denied" ? (
                <span className="inline-flex items-center gap-1.5 font-mono text-[11px] text-muted-foreground" title="Browser blocked notifications; macOS alerts still fire">
                  <BellOff className="h-3 w-3" /> browser blocked
                </span>
              ) : perm === "default" ? (
                <Button size="xs" variant="outline" onClick={async () => setPerm(await requestBrowserNotifyPermission())}>
                  <Bell className="h-3 w-3" /> Enable alerts
                </Button>
              ) : null
            }
          />

          {searching ? (
            <div className="px-4 pb-4">
              <div className="rounded-lg border border-warning/30 bg-warning/[0.06] p-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <Loader2 className="h-4 w-4 animate-spin text-warning" />
                    <div>
                      <div className="text-[13px] font-medium text-foreground">Searching for {al.current_gpu || al.gpu_pref} · {al.session}</div>
                      <div className="font-mono text-[11px] text-muted-foreground">{al.message}</div>
                    </div>
                  </div>
                  <Button size="sm" variant="destructive" onClick={() => void actions.cancelAllocate()}>
                    <Square className="h-3 w-3" /> Cancel search
                  </Button>
                </div>
                {/* candidate rotation */}
                <div className="mt-4 flex flex-wrap items-center gap-1.5 font-mono text-[11px]">
                  {al.candidates.map((c, i) => (
                    <React.Fragment key={c}>
                      {i > 0 && <span className="text-muted-foreground">→</span>}
                      <span
                        className={cn(
                          "rounded-[4px] border px-2 py-0.5",
                          c === al.current_gpu ? "border-warning/50 bg-warning/15 text-warning" : "border-border text-muted-foreground"
                        )}
                      >
                        {c}
                      </span>
                    </React.Fragment>
                  ))}
                </div>
                <div className="mt-4 grid grid-cols-3 gap-4">
                  <KV label="Cycle">#{al.cycle}</KV>
                  <KV label="Elapsed">{formatElapsed(al.elapsed_s)}</KV>
                  <KV label="Next retry">{al.retry_in_s != null ? `${Math.ceil(al.retry_in_s)}s` : "—"}</KV>
                </div>
                {al.retry_in_s != null && (
                  <div className="mt-3 h-1 overflow-hidden rounded-full bg-muted">
                    <div className="h-full bg-warning transition-[width] duration-500 ease-linear" style={{ width: `${Math.max(0, 100 - (al.retry_in_s / 30) * 100)}%` }} />
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="space-y-4 px-4 pb-4">
              {al.status === "found" && (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-success/30 bg-success/[0.06] px-4 py-3">
                  <span className="flex items-center gap-2.5 text-[13px] text-foreground">
                    <CheckCircle2 className="h-4 w-4 text-success" /> Colab {al.allocated_gpu} allocated as <b className="font-mono font-medium">{al.session}</b> on cycle #{al.cycle}
                  </span>
                  <span className="flex gap-1.5">
                    <Button size="sm" variant="primary" onClick={() => onNavigate("models")}>Launch a model</Button>
                    <Button size="sm" variant="ghost" onClick={() => void actions.dismissAllocate()}>Dismiss</Button>
                  </span>
                </div>
              )}
              {al.status === "error" && (
                <div className="flex items-center justify-between gap-3 rounded-lg border border-destructive/30 bg-destructive/[0.06] px-4 py-3 text-[13px]">
                  <span className="flex items-center gap-2.5 text-foreground"><XCircle className="h-4 w-4 text-destructive" /> {al.error || al.message}</span>
                  <Button size="sm" variant="ghost" onClick={() => void actions.dismissAllocate()}>Dismiss</Button>
                </div>
              )}

              <div role="radiogroup" aria-label="Target GPU" className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {GPU_CHOICES.map((g) => {
                  const active = gpu === g.id;
                  const hours = g.rate && colab.balance_cu != null ? (colab.balance_cu / g.rate).toFixed(1) : null;
                  return (
                    <button
                      key={g.id}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      onClick={() => setGpu(g.id)}
                      className={cn(
                        "relative cursor-pointer rounded-lg border p-3 text-left transition-colors",
                        active ? "border-accent-brand/70 bg-accent-brand/[0.07]" : "border-border hover:border-border-strong"
                      )}
                    >
                      <span className={cn("absolute top-3 right-3 h-3 w-3 rounded-full border", active ? "border-accent-brand bg-accent-brand shadow-[inset_0_0_0_2px_var(--card)]" : "border-border-strong")} />
                      <div className="text-sm font-medium text-foreground">{g.name}</div>
                      <div className="font-mono text-[10.5px] text-muted-foreground">{g.id === "auto" ? effective_global.gpu_order.trim().replace(/\s+/g, " → ") : g.vram}</div>
                      <div className="mt-2.5 font-mono text-[11px] tabular-nums text-foreground/85">
                        {g.rate ? `${g.rate} CU/h` : "—"}
                        {hours && <span className="text-muted-foreground"> · ≈{hours}h</span>}
                      </div>
                    </button>
                  );
                })}
              </div>
              <div className="flex flex-wrap items-end justify-between gap-3">
                <label className="block">
                  <span className="mb-1 block text-[11px] text-muted-foreground">Session name</span>
                  <Input value={session} onChange={(e) => setSession(e.target.value)} placeholder="colab-g4" className="h-8 w-48 font-mono" />
                </label>
                <Button size="md" variant="primary" disabled={busy !== null || !colab.cli_available} onClick={() => void actions.allocate(gpu, session)}>
                  {busy === "allocate" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Radar className="h-3.5 w-3.5" />}
                  Allocate {gpu === "auto" ? "first available" : gpu}
                </Button>
              </div>
            </div>
          )}
        </Panel>

        {/* ----------------------------- Account ----------------------------- */}
        <Panel className="lg:col-span-4">
          <PanelHeader
            title="Colab account"
            icon={User}
            actions={
              <Button size="xs" variant="ghost" onClick={() => void refresh(true)} disabled={refreshing} aria-label="Refresh account">
                <RefreshCw className={cn("h-3 w-3", refreshing && "animate-spin")} />
              </Button>
            }
          />
          <div className="grid flex-1 grid-cols-2 content-start gap-x-4 gap-y-4 px-4 pb-4">
            <KV label="Account" className="col-span-2" mono={false}>{colab.email || (colab.cli_available ? "Unavailable" : "colab CLI not found")}</KV>
            <KV label="Balance">{colab.balance_cu != null ? `${colab.balance_cu.toFixed(2)} CU` : "—"}</KV>
            <KV label="Burn rate">
              <span className={cn("inline-flex items-center gap-1.5", rateActive ? "text-warning" : "")}>
                <StatusDot tone={rateActive ? "warning" : "muted"} pulse={rateActive} /> {colab.usage_rate || "—"}
              </span>
            </KV>
            <KV label="G4 runway">{colab.g4_hours != null ? `≈${colab.g4_hours}h` : "—"}</KV>
            <KV label="H100 runway">{colab.h100_hours != null ? `≈${colab.h100_hours}h` : "—"}</KV>
            <KV label="Assignments">{colab.active_assignments ?? "—"}</KV>
            <KV label="Checked">{colab.updated_at ? formatClock(colab.updated_at) : "—"}</KV>
            {colab.error && <p className="col-span-2 font-mono text-[11px] text-warning">{colab.error}</p>}
          </div>
        </Panel>

        {/* ---------------------------- Active VMs --------------------------- */}
        <Panel className="lg:col-span-12">
          <PanelHeader title="Active VMs" icon={Server} meta={`${colab.sessions.length} billable`} />
          {colab.sessions.length === 0 ? (
            <EmptyState icon={Cpu} title="No billable VMs running" className="py-8">
              Allocate a machine above, or launch a model directly — start.sh allocates on demand.
            </EmptyState>
          ) : (
            <div className="px-2 pb-2">
              {colab.sessions.map((s) => (
                <div key={s.name} className="flex flex-wrap items-center justify-between gap-3 rounded-md px-2 py-2.5 hover:bg-muted/30">
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="flex h-8 w-8 items-center justify-center rounded-md border border-border bg-background font-mono text-[11px] font-medium text-foreground">{s.gpu}</span>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 font-mono text-[13px] text-foreground">
                        {s.name} <StatusDot tone="success" pulse />
                      </div>
                      <div className="truncate font-mono text-[11px] text-muted-foreground">{s.raw}</div>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Button size="sm" variant="outline" disabled={Boolean(job?.running) || busy !== null} onClick={() => void actions.reconnect(s.name)}>
                      <Cable className="h-3 w-3" /> Reconnect tunnel
                    </Button>
                    {confirmStop === s.name ? (
                      <>
                        <Button size="sm" variant="destructive" onClick={() => { setConfirmStop(null); void actions.stopVm(s.name); }}>Confirm stop</Button>
                        <Button size="sm" variant="ghost" onClick={() => setConfirmStop(null)}>Cancel</Button>
                      </>
                    ) : (
                      <Button size="sm" variant="destructive" disabled={Boolean(job?.running) || busy !== null} onClick={() => setConfirmStop(s.name)}>
                        <Power className="h-3 w-3" /> Stop billing
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </Panel>
      </Surface>

      {/* --------------------------- Connect clients -------------------------- */}
      <Surface>
        <Panel>
          <PanelHeader
            title="Connect clients"
            icon={Plug}
            meta={`OpenAI + Anthropic on http://127.0.0.1:${apiPort}`}
            actions={
              server.online && server.engine !== "SGLang" ? (
                <a href={`http://127.0.0.1:${apiPort}/`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-mono text-[11px] text-accent-brand hover:underline">
                  Built-in Web UI <ExternalLink className="h-3 w-3" />
                </a>
              ) : undefined
            }
          />
          <Tabs defaultValue="pi" className="space-y-3 px-4 pb-4">
            <TabsList>
              <TabsTrigger value="pi">pi harness</TabsTrigger>
              <TabsTrigger value="claude">Claude Code</TabsTrigger>
              <TabsTrigger value="openai">OpenAI SDK / Codex</TabsTrigger>
              <TabsTrigger value="curl">curl</TabsTrigger>
            </TabsList>
            <TabsContent value="pi"><CodeBlock title="~/.pi/agent/models.json" language="json" code={snippets.pi} /></TabsContent>
            <TabsContent value="claude"><CodeBlock title="Claude Code · Anthropic Messages API" language="bash" code={snippets.claude} /></TabsContent>
            <TabsContent value="openai"><CodeBlock title="OpenAI SDK / Codex / OpenCode" language="bash" code={snippets.openai} /></TabsContent>
            <TabsContent value="curl"><CodeBlock title="Verify live endpoint" language="bash" code={snippets.curl} /></TabsContent>
          </Tabs>
        </Panel>
      </Surface>
    </div>
  );
}
