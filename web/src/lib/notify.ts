export type BrowserNotifyState = "granted" | "denied" | "default" | "unsupported";

export function getBrowserNotifyState(): BrowserNotifyState {
  if (typeof window === "undefined" || !("Notification" in window)) {
    return "unsupported";
  }
  return Notification.permission as BrowserNotifyState;
}

export async function requestBrowserNotifyPermission(): Promise<BrowserNotifyState> {
  if (typeof window === "undefined" || !("Notification" in window)) {
    return "unsupported";
  }
  if (Notification.permission === "granted" || Notification.permission === "denied") {
    return Notification.permission as BrowserNotifyState;
  }
  try {
    const res = await Notification.requestPermission();
    return res as BrowserNotifyState;
  } catch {
    return "default";
  }
}

export function playFoundChime(kind: "success" | "error" = "success"): void {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    const notes = kind === "success" ? [587.33, 880.0] : [311.13, 233.08]; // D5 -> A5 warm chime
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(freq, now + idx * 0.11);
      gain.gain.setValueAtTime(0.0001, now + idx * 0.11);
      gain.gain.exponentialRampToValueAtTime(0.08, now + idx * 0.11 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.11 + 0.28);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.11);
      osc.stop(now + idx * 0.11 + 0.3);
    });
    setTimeout(() => {
      void ctx.close().catch(() => {});
    }, 700);
  } catch {
    // Audio playback blocked by browser autoplay policy — fail silently
  }
}

export function fireMachineNotification(title: string, body: string, kind: "success" | "error" = "success"): void {
  playFoundChime(kind);
  if (typeof window !== "undefined" && "Notification" in window && Notification.permission === "granted") {
    try {
      const n = new Notification(title, {
        body,
        tag: "colab-serve-allocator",
        requireInteraction: kind === "success",
      });
      n.onclick = () => {
        window.focus();
        n.close();
      };
    } catch {
      // ignore
    }
  }
}
