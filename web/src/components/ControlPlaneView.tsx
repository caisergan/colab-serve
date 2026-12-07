import * as React from "react";
import {
  Cable,
  Cpu,
  ExternalLink,
  Play,
  Power,
  RefreshCw,
  SlidersHorizontal,
  Terminal,
} from "lucide-react";
import type {
  ModelFamily,
  OverviewResponse,
} from "@/types";
import { api } from "@/lib/api";
import { cn, formatClock } from "@/lib/utils";
import {
  Badge,
  Button,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@/components/ui/primitives";
import { CodeBlock } from "@/components/ui/CodeBlock";

interface ControlPlaneViewProps {
  overview: OverviewResponse;
  refreshing: boolean;
  onRefresh: () => void;
  onNotify: (msg: string, tone?: "info" | "success" | "error") => void;
  onJumpToLogs: () => void;
  onEditPreset: (family: ModelFamily) => void;
}

export function ControlPlaneView({
  overview,
  refreshing,
  onRefresh,
  onNotify,
  onJumpToLogs,
  onEditPreset,
}: ControlPlaneViewProps) {
  const [confirmStopSession, setConfirmStopSession] = React.useState<string | null>(null);
  const [busyAction, setBusyAction] = React.useState<string | null>(null);

  const { colab, server, proxy, job, saved_models, catalog, effective_global } = overview;
  const isJobRunning = Boolean(job?.running);
  const apiPort = proxy.client_port || effective_global.port || 18100;
  const activeModel = server.model_id || "qwen4-35b-a3b-uncensored-nvfp4";

  const handleLaunch = async (family: ModelFamily, dryRun = false) => {
    setBusyAction(`${family}:${dryRun ? "dry" : "run"}`);
    try {
      await api.launchModel({ model: family, dry_run: dryRun });
      onNotify(
        dryRun ? `Running dry-run validation for ${family}...` : `Launching ${family}...`,
        "info"
      );
      onJumpToLogs();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Failed to launch model", "error");
    } finally {
      setBusyAction(null);
    }
  };

  const handleReconnectTunnel = async (session: string) => {
    setBusyAction(`tunnel:${session}`);
    try {
      await api.connectTunnel(session);
      onNotify(`Reconnecting tunnel to ${session}...`, "info");
      onJumpToLogs();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Failed to connect tunnel", "error");
    } finally {
      setBusyAction(null);
    }
  };

  const handleStopVm = async (session: string) => {
    setBusyAction(`stop:${session}`);
    setConfirmStopSession(null);
    try {
      await api.stopVm(session);
      onNotify(`Stopping ${session} and ending Colab billing...`, "info");
      onJumpToLogs();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Failed to stop VM", "error");
    } finally {
      setBusyAction(null);
    }
  };

  const rateActive = Boolean(
    colab.usage_rate && !/^0(\.0+)?\/hr$/i.test(colab.usage_rate.trim())
  );

  const snippetPi = `{
  "providers": {
    "local": {
      "name": "Local (colab-serve)",
      "baseUrl": "http://127.0.0.1:${apiPort}/v1",
      "apiKey": "sk-local",
      "api": "openai-completions",
      "models": [
        {
          "id": "${activeModel}",
          "reasoning": true,
          "contextWindow": ${server.max_model_len || 262144},
          "maxTokens": 32768
        }
      ]
    }
  }
}`;

  const snippetClaude = `ANTHROPIC_BASE_URL="http://127.0.0.1:${apiPort}" \\
ANTHROPIC_AUTH_TOKEN="sk-local" \\
ANTHROPIC_MODEL="${activeModel}" \\
claude`;

  const snippetOpenAI = `export OPENAI_BASE_URL="http://127.0.0.1:${apiPort}/v1"
export OPENAI_API_KEY="sk-local"
export OPENAI_MODEL="${activeModel}"`;

  const snippetCurl = `curl -s http://127.0.0.1:${apiPort}/v1/models | python3 -m json.tool`;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-base font-semibold tracking-tight text-foreground">
            Control Plane
          </h1>
          <p className="text-xs text-muted-foreground">
            Monitor Colab credits, manage active GPU runtimes, and launch models with saved presets.
          </p>
        </div>
        <Button size="sm" variant="outline" onClick={onRefresh} disabled={refreshing}>
          <RefreshCw className={cn("h-3.5 w-3.5", refreshing && "animate-spin")} />
          Refresh Status
        </Button>
      </div>

      {/* Account, Compute Units & Active VMs */}
      <section className="overflow-hidden rounded-lg border border-border bg-card">
        <div className="grid divide-y divide-border sm:grid-cols-4 sm:divide-x sm:divide-y-0">
          <div className="px-4 py-3">
            <div className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
              Colab Account
            </div>
            <div className="mt-1 truncate text-xs font-medium text-foreground">
              {colab.email || (colab.cli_available ? "Unavailable" : "CLI not found")}
            </div>
            <div className="mt-0.5 font-mono text-[10.5px] text-muted-foreground">
              {colab.updated_at ? `checked ${formatClock(colab.updated_at)}` : "not queried"}
            </div>
          </div>

          <div className="px-4 py-3">
            <div className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
              Compute Units
            </div>
            <div className="mt-1 font-mono text-lg font-bold tabular-nums text-foreground">
              {colab.balance_cu !== null ? `${colab.balance_cu.toFixed(2)} CU` : "—"}
            </div>
            <div className="mt-0.5 font-mono text-[10.5px] tabular-nums text-muted-foreground">
              {colab.g4_hours !== null
                ? `~${colab.g4_hours}h G4 · ~${colab.h100_hours}h H100`
                : "run colab login"}
            </div>
          </div>

          <div className="px-4 py-3">
            <div className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
              Burn Rate
            </div>
            <div
              className={cn(
                "mt-1 font-mono text-lg font-bold tabular-nums",
                rateActive ? "text-warning" : "text-success"
              )}
            >
              {colab.usage_rate || "—"}
            </div>
            <div className="mt-0.5 font-mono text-[10.5px] tabular-nums text-muted-foreground">
              {colab.active_assignments !== null
                ? `${colab.active_assignments} active assignment${colab.active_assignments === 1 ? "" : "s"}`
                : "billing idle"}
            </div>
          </div>

          <div className="px-4 py-3">
            <div className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
              Local API Tunnel
            </div>
            <div className="mt-1 flex items-center gap-1.5 font-mono text-xs font-semibold text-foreground">
              <span
                className={cn(
                  "h-2 w-2 rounded-full",
                  server.online ? "bg-success" : "bg-muted-foreground/45"
                )}
              />
              127.0.0.1:{apiPort}
            </div>
            <div className="mt-0.5 font-mono text-[10.5px] text-muted-foreground">
              {server.online
                ? `${server.engine || "server"} ready`
                : "no active listener"}
            </div>
          </div>
        </div>

        {/* Active VMs Row */}
        <div className="border-t border-border bg-sidebar/45 px-4 py-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-mono text-[10.5px] font-semibold uppercase tracking-wider text-muted-foreground">
              Active Colab VMs ({colab.sessions.length})
            </span>
            {colab.error && (
              <span className="font-mono text-[11px] text-warning">{colab.error}</span>
            )}
          </div>

          {colab.sessions.length === 0 ? (
            <p className="mt-2 text-xs text-muted-foreground">
              No billable Colab VMs currently running. Pick a model below to allocate a runtime.
            </p>
          ) : (
            <div className="mt-2.5 divide-y divide-border/70 rounded-md border border-border bg-card">
              {colab.sessions.map((s) => (
                <div
                  key={s.name}
                  className="flex flex-wrap items-center justify-between gap-3 px-3 py-2.5"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <Badge variant="success" dot="success" pulse>
                        {s.gpu}
                      </Badge>
                      <span className="font-mono text-xs font-semibold text-foreground">
                        {s.name}
                      </span>
                    </div>
                    <p className="mt-0.5 truncate font-mono text-[11px] text-muted-foreground">
                      {s.raw}
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <Button
                      size="xs"
                      variant="outline"
                      disabled={isJobRunning || busyAction !== null}
                      onClick={() => handleReconnectTunnel(s.name)}
                    >
                      <Cable className="h-3 w-3" />
                      Reconnect Tunnel
                    </Button>

                    {confirmStopSession === s.name ? (
                      <div className="flex items-center gap-1">
                        <Button
                          size="xs"
                          variant="destructive"
                          disabled={isJobRunning}
                          onClick={() => handleStopVm(s.name)}
                        >
                          Confirm Stop
                        </Button>
                        <Button
                          size="xs"
                          variant="ghost"
                          onClick={() => setConfirmStopSession(null)}
                        >
                          Cancel
                        </Button>
                      </div>
                    ) : (
                      <Button
                        size="xs"
                        variant="destructive"
                        disabled={isJobRunning || busyAction !== null}
                        onClick={() => setConfirmStopSession(s.name)}
                      >
                        <Power className="h-3 w-3" />
                        Stop Billing
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Model Launcher Catalog */}
      <section className="space-y-3">
        <div className="flex items-baseline justify-between gap-2">
          <h2 className="text-sm font-semibold text-foreground">Models &amp; Launchers</h2>
          <span className="font-mono text-[11px] text-muted-foreground">
            Saved presets apply automatically on launch
          </span>
        </div>

        <div className="grid gap-3 lg:grid-cols-2">
          {catalog.map((m) => {
            const hasSaved = saved_models.includes(m.id);
            const isDefault = effective_global.default_model === m.id;
            return (
              <div
                key={m.id}
                className={cn(
                  "flex flex-col justify-between rounded-lg border bg-card p-4 transition-colors duration-150",
                  m.id === "qwen4-nvfp4"
                    ? "border-border-strong/80"
                    : "border-border hover:border-border-strong/70"
                )}
              >
                <div>
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <h3 className="text-sm font-semibold text-foreground">{m.title}</h3>
                        <Badge variant={m.id === "qwen4-nvfp4" ? "brand" : "outline"}>
                          {m.badge}
                        </Badge>
                        {hasSaved && <Badge variant="success">Saved Preset</Badge>}
                        {isDefault && <Badge variant="default">Default</Badge>}
                      </div>
                      <p className="mt-1 font-mono text-[11px] text-muted-foreground">
                        {m.engine}
                      </p>
                    </div>
                  </div>

                  <p className="mt-2.5 text-xs leading-relaxed text-foreground/85">
                    {m.whenToPick}
                  </p>

                  <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1.5 border-t border-border/70 pt-2.5 font-mono text-[11px]">
                    <div>
                      <dt className="text-[10px] uppercase text-muted-foreground">GPU</dt>
                      <dd className="text-foreground/90">{m.gpuRequirement}</dd>
                    </div>
                    <div>
                      <dt className="text-[10px] uppercase text-muted-foreground">Throughput</dt>
                      <dd className="text-foreground/90">{m.speed}</dd>
                    </div>
                    <div>
                      <dt className="text-[10px] uppercase text-muted-foreground">Context &amp; KV</dt>
                      <dd className="text-foreground/90">{m.context}</dd>
                    </div>
                    <div>
                      <dt className="text-[10px] uppercase text-muted-foreground">Setup Time</dt>
                      <dd className="text-foreground/90">{m.setup}</dd>
                    </div>
                  </dl>
                </div>

                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-border/70 pt-3">
                  <div className="flex items-center gap-1.5">
                    <Button
                      size="sm"
                      variant={m.id === "qwen4-nvfp4" ? "primary" : "secondary"}
                      disabled={isJobRunning || busyAction !== null}
                      onClick={() => handleLaunch(m.id, false)}
                    >
                      <Play className="h-3 w-3" />
                      Launch
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={isJobRunning || busyAction !== null}
                      onClick={() => handleLaunch(m.id, true)}
                    >
                      <Terminal className="h-3 w-3" />
                      Dry-Run
                    </Button>
                  </div>

                  <Button
                    size="xs"
                    variant="ghost"
                    onClick={() => onEditPreset(m.id)}
                  >
                    <SlidersHorizontal className="h-3 w-3" />
                    {hasSaved ? "Edit Preset" : "Configure Preset"}
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Client Connection Snippets */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-foreground">Connect Clients</h2>
            <p className="text-xs text-muted-foreground">
              OpenAI &amp; Anthropic endpoints ready on{" "}
              <code className="font-mono text-foreground">http://127.0.0.1:{apiPort}</code>
              {proxy.mode === "secondary" && (
                <>
                  {" "}
                  (live stream tap proxy also available on{" "}
                  <code className="font-mono text-accent-brand">:{proxy.tap_port}</code>)
                </>
              )}
            </p>
          </div>
          {server.online && server.engine !== "SGLang" && (
            <a
              href={`http://127.0.0.1:${apiPort}/`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 font-mono text-[11px] text-accent-brand hover:underline"
            >
              Open Built-in Web UI
              <ExternalLink className="h-3 w-3" />
            </a>
          )}
        </div>

        <Tabs defaultValue="pi" className="space-y-2.5">
          <TabsList>
            <TabsTrigger value="pi">
              <Cpu className="h-3 w-3" />
              pi Harness
            </TabsTrigger>
            <TabsTrigger value="claude">Claude Code</TabsTrigger>
            <TabsTrigger value="openai">OpenAI SDK / Codex</TabsTrigger>
            <TabsTrigger value="curl">curl</TabsTrigger>
          </TabsList>

          <TabsContent value="pi">
            <CodeBlock
              title="~/.pi/agent/models.json (see extras/pi/ for full anti-loop & fast compaction kit)"
              language="json"
              code={snippetPi}
            />
          </TabsContent>
          <TabsContent value="claude">
            <CodeBlock title="Claude Code (Anthropic Messages API)" language="bash" code={snippetClaude} />
          </TabsContent>
          <TabsContent value="openai">
            <CodeBlock title="OpenAI SDK / Codex / OpenCode" language="bash" code={snippetOpenAI} />
          </TabsContent>
          <TabsContent value="curl">
            <CodeBlock title="Verify live endpoint" language="bash" code={snippetCurl} />
          </TabsContent>
        </Tabs>
      </section>
    </div>
  );
}
