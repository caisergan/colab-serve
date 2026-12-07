import * as React from "react";
import { cn, formatNumber } from "@/lib/utils";

/**
 * Responsive SVG area chart with hairline grid, right-aligned y labels,
 * live head dot and hover crosshair. No chart lib — keeps bundle tiny.
 */
export function AreaChart({
  points,
  height = 180,
  unit = "tok/s",
  secondsPerPoint = 1,
  className,
  emptyLabel = "No traffic yet",
}: {
  points: readonly number[];
  height?: number;
  unit?: string;
  secondsPerPoint?: number;
  className?: string;
  emptyLabel?: string;
}) {
  const wrapRef = React.useRef<HTMLDivElement>(null);
  const [width, setWidth] = React.useState(600);
  const [hover, setHover] = React.useState<number | null>(null);
  const gradId = React.useId().replace(/:/g, "");

  React.useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => setWidth(Math.max(120, entry.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const padR = 44;
  const padT = 8;
  const padB = 18;
  const w = width - padR;
  const h = height - padT - padB;

  const data = points.length >= 2 ? points : [0, 0];
  const rawMax = Math.max(...data, 1);
  const niceMax = niceCeil(rawMax * 1.12);
  const stepX = w / (data.length - 1);
  const y = (v: number) => padT + h - (v / niceMax) * h;
  const x = (i: number) => i * stepX;

  const line = data.map((v, i) => `${i === 0 ? "M" : "L"}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(" ");
  const area = `${line} L${x(data.length - 1).toFixed(1)},${padT + h} L0,${padT + h} Z`;
  const isEmpty = points.length < 2 || rawMax <= 1;
  const gridVals = [0, niceMax / 2, niceMax];
  const lastIdx = data.length - 1;

  const onMove = (e: React.MouseEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const px = e.clientX - rect.left;
    if (px > w) return setHover(null);
    setHover(Math.max(0, Math.min(lastIdx, Math.round(px / stepX))));
  };

  const spanSec = (data.length - 1) * secondsPerPoint;
  const fmtAgo = (s: number) => (s >= 60 ? `-${Math.round(s / 60)}m` : `-${Math.round(s)}s`);

  return (
    <div ref={wrapRef} className={cn("relative w-full select-none", className)} style={{ height }}>
      <svg
        width={width}
        height={height}
        className="block overflow-visible"
        onMouseMove={onMove}
        onMouseLeave={() => setHover(null)}
        role="img"
        aria-label={`Throughput chart, current ${formatNumber(data[lastIdx])} ${unit}`}
      >
        <defs>
          <linearGradient id={gradId} x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor="var(--accent-brand)" stopOpacity="0.28" />
            <stop offset="100%" stopColor="var(--accent-brand)" stopOpacity="0" />
          </linearGradient>
        </defs>

        {gridVals.map((gv, i) => (
          <g key={i}>
            <line
              x1={0}
              x2={w}
              y1={y(gv)}
              y2={y(gv)}
              stroke="var(--border)"
              strokeDasharray={i === 0 ? undefined : "2 4"}
            />
            <text
              x={w + 8}
              y={y(gv) + 3.5}
              className="fill-muted-foreground font-mono text-[10px] tabular-nums"
            >
              {formatCompactAxis(gv)}
            </text>
          </g>
        ))}

        {/* x labels */}
        <text x={0} y={height - 4} className="fill-muted-foreground font-mono text-[10px]">
          {fmtAgo(spanSec)}
        </text>
        <text x={w} y={height - 4} textAnchor="end" className="fill-muted-foreground font-mono text-[10px]">
          now
        </text>

        {!isEmpty && (
          <>
            <path d={area} fill={`url(#${gradId})`} />
            <path d={line} fill="none" stroke="var(--accent-brand)" strokeWidth={1.5} strokeLinejoin="round" />
            <circle cx={x(lastIdx)} cy={y(data[lastIdx])} r={6} fill="var(--accent-brand)" opacity={0.18}>
              <animate attributeName="r" values="3;8;3" dur="2s" repeatCount="indefinite" />
            </circle>
            <circle cx={x(lastIdx)} cy={y(data[lastIdx])} r={2.5} fill="var(--accent-brand)" />
          </>
        )}

        {hover !== null && !isEmpty && (
          <g pointerEvents="none">
            <line x1={x(hover)} x2={x(hover)} y1={padT} y2={padT + h} stroke="var(--border-strong)" />
            <circle cx={x(hover)} cy={y(data[hover])} r={3} fill="var(--card)" stroke="var(--accent-brand)" strokeWidth={1.5} />
          </g>
        )}
      </svg>

      {isEmpty && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center pr-11 font-mono text-[11px] text-muted-foreground">
          {emptyLabel}
        </div>
      )}

      {hover !== null && !isEmpty && (
        <div
          className="pointer-events-none absolute top-1 z-10 rounded-md border border-border bg-card-elevated px-2 py-1 font-mono text-[11px] tabular-nums shadow-lg"
          style={{ left: Math.min(Math.max(x(hover) - 50, 0), w - 100) }}
        >
          <span className="text-foreground">{formatNumber(data[hover])}</span>
          <span className="text-muted-foreground"> {unit} · {fmtAgo((lastIdx - hover) * secondsPerPoint)}</span>
        </div>
      )}
    </div>
  );
}

function niceCeil(v: number) {
  if (v <= 10) return 10;
  const mag = Math.pow(10, Math.floor(Math.log10(v)));
  const n = v / mag;
  const nice = n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10;
  return nice * mag;
}

function formatCompactAxis(v: number) {
  if (v >= 1000) return `${(v / 1000).toFixed(v % 1000 === 0 ? 0 : 1)}k`;
  return String(Math.round(v));
}
