import * as React from "react";
import { cn } from "@/lib/utils";

/**
 * Dependency-free inline SVG sparkline adapted from Interlace Design System's
 * Sparkline pattern: fixed intrinsic box (no layout reflow), warm subtle area
 * wash, crisp 1.5px stroke, and live end-cap dot.
 */
export interface SparklineProps {
  points: readonly number[];
  width?: number;
  height?: number;
  label?: string;
  className?: string;
}

export function Sparkline({
  points,
  width = 112,
  height = 28,
  label = "Aggregate throughput trend",
  className,
}: SparklineProps) {
  const gradId = React.useId();

  const { linePath, areaPath, lastPt } = React.useMemo(() => {
    const clean = points.filter((v) => Number.isFinite(v) && v >= 0);
    if (clean.length < 2) {
      return { linePath: "", areaPath: "", lastPt: null };
    }
    const padX = 3;
    const padY = 4;
    const w = width - padX * 2;
    const h = height - padY * 2;
    const maxV = Math.max(10, ...clean);
    const minV = 0;
    const span = Math.max(1e-6, maxV - minV);

    const coords = clean.map((v, i) => {
      const x = padX + (i / (clean.length - 1)) * w;
      const y = padY + h - ((v - minV) / span) * h;
      return { x: Number(x.toFixed(2)), y: Number(y.toFixed(2)) };
    });

    const line = coords
      .map((p, i) => `${i === 0 ? "M" : "L"}${p.x},${p.y}`)
      .join(" ");
    const baseY = (padY + h).toFixed(2);
    const area = `${line} L${coords[coords.length - 1].x},${baseY} L${coords[0].x},${baseY} Z`;
    return { linePath: line, areaPath: area, lastPt: coords[coords.length - 1] };
  }, [points, width, height]);

  if (!linePath) {
    return (
      <svg
        width={width}
        height={height}
        viewBox={`0 0 ${width} ${height}`}
        aria-hidden
        className={cn("shrink-0 overflow-visible", className)}
      >
        <line
          x1={3}
          y1={height - 5}
          x2={width - 3}
          y2={height - 5}
          stroke="currentColor"
          strokeWidth={1.25}
          strokeDasharray="2 3"
          className="text-border-strong"
        />
      </svg>
    );
  }

  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      role="img"
      aria-label={label}
      className={cn("shrink-0 overflow-visible", className)}
    >
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="var(--accent-brand)" stopOpacity="0.28" />
          <stop offset="100%" stopColor="var(--accent-brand)" stopOpacity="0.01" />
        </linearGradient>
      </defs>
      <path d={areaPath} fill={`url(#${gradId})`} />
      <path
        d={linePath}
        fill="none"
        stroke="var(--accent-brand)"
        strokeWidth={1.6}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {lastPt && (
        <circle
          cx={lastPt.x}
          cy={lastPt.y}
          r={2.2}
          fill="var(--accent-brand)"
        />
      )}
    </svg>
  );
}
