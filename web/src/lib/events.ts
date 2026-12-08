export const IS_MOCK =
  typeof window !== "undefined" && new URLSearchParams(window.location.search).has("mock");

type Handler = (data: unknown) => void;
export type EventHandlers = Record<string, Handler | undefined> & {
  open?: () => void;
  error?: () => void;
};

const EVENT_NAMES = [
  "streams_tick",
  "usage_tick",
  "telemetry_tick",
  "allocate_state",
  "log_line",
  "logs_cleared",
  "job_state",
  "burst_state",
] as const;

/** Subscribe to dashboard server-sent events (or the in-browser mock). */
export function subscribeEvents(handlers: EventHandlers): () => void {
  if (IS_MOCK) {
    let unsub: (() => void) | null = null;
    let cancelled = false;
    void import("./mock").then(({ getMock }) => {
      if (!cancelled) unsub = getMock().subscribe(handlers) as unknown as () => void;
    });
    return () => {
      cancelled = true;
      unsub?.();
    };
  }

  const es = new EventSource("/api/events");
  es.onopen = () => handlers.open?.();
  es.onerror = () => handlers.error?.();
  for (const name of EVENT_NAMES) {
    es.addEventListener(name, (ev) => {
      const h = handlers[name];
      if (!h) return;
      try {
        h(JSON.parse((ev as MessageEvent).data || "{}"));
      } catch {
        // ignore malformed frames
      }
    });
  }
  return () => es.close();
}
