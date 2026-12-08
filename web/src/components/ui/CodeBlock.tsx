import * as React from "react";
import { Check, Copy } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Adapted from Interlace Design System's CodeBlock pattern:
 * <figure> with header bar (title left, language tag + Copy/Copied button right)
 * and horizontally scrollable <pre><code> that preserves exact indentation.
 */
export interface CodeBlockProps {
  title: string;
  language?: string;
  code: string;
  className?: string;
}

export function CodeBlock({ title, language, code, className }: CodeBlockProps) {
  const [copied, setCopied] = React.useState(false);
  const timerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);

  React.useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard fallback ignored cleanly
    }
  };

  return (
    <figure
      className={cn(
        "overflow-hidden rounded-lg border border-border bg-card",
        className
      )}
    >
      <figcaption className="flex items-center justify-between gap-2 border-b border-border bg-sidebar/80 px-3 py-2">
        <span className="truncate font-mono text-[11px] font-medium text-foreground">
          {title}
        </span>
        <div className="flex items-center gap-2 shrink-0">
          {language && (
            <span className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
              {language}
            </span>
          )}
          <button
            type="button"
            onClick={handleCopy}
            aria-label={copied ? "Copied to clipboard" : `Copy ${title}`}
            className="inline-flex h-6 items-center gap-1 rounded-sm border border-border bg-card px-2 font-mono text-[10px] font-medium text-muted-foreground transition-colors duration-150 hover:border-border-strong hover:text-foreground cursor-pointer"
          >
            {copied ? (
              <>
                <Check className="h-3 w-3 text-success" />
                <span className="text-success">Copied</span>
              </>
            ) : (
              <>
                <Copy className="h-3 w-3" />
                <span>Copy</span>
              </>
            )}
          </button>
        </div>
      </figcaption>
      <pre className="overflow-x-auto p-3 font-mono text-[12px] leading-relaxed text-foreground/92">
        <code>{code}</code>
      </pre>
    </figure>
  );
}
