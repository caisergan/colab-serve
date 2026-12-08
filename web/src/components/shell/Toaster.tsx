import { CheckCircle2, Info, X, XCircle } from "lucide-react";
import type { Toast } from "@/hooks/useDashboard";
import { cn } from "@/lib/utils";

export function Toaster({ toasts, onDismiss }: { toasts: Toast[]; onDismiss: (id: number) => void }) {
  return (
    <div className="pointer-events-none fixed top-14 left-1/2 z-[60] flex w-[min(380px,calc(100vw-2rem))] -translate-x-1/2 flex-col gap-2" aria-live="polite">
      {toasts.map((t) => {
        const Icon = t.tone === "success" ? CheckCircle2 : t.tone === "error" ? XCircle : Info;
        return (
          <div
            key={t.id}
            role="status"
            className="pointer-events-auto flex items-start gap-2.5 rounded-lg border border-border bg-card-elevated px-3 py-2.5 shadow-xl animate-[toast-in_220ms_cubic-bezier(0.32,0.72,0,1)]"
          >
            <Icon
              className={cn(
                "mt-px h-4 w-4 shrink-0",
                t.tone === "success" ? "text-success" : t.tone === "error" ? "text-destructive" : "text-muted-foreground"
              )}
            />
            <p className="min-w-0 flex-1 text-[12.5px] leading-snug text-foreground">{t.text}</p>
            <button
              type="button"
              onClick={() => onDismiss(t.id)}
              aria-label="Dismiss"
              className="cursor-pointer text-muted-foreground transition-colors hover:text-foreground"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
