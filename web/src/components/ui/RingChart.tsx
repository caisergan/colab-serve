import * as React from "react";
import { cn } from "@/lib/utils";

export interface RingSegment {
  id: string;
  label: string;
  value: number;
  color: string;
}

export interface RingChartProps {
  segments: readonly RingSegment[];
  size?: number;
  thickness?: number;
  padAngleDeg?: number;
  activeIndex: number | null;
  onActiveChange: (index: number | null) => void;
  centerValue: React.ReactNode;
  centerLabel?: React.ReactNode;
  ariaLabel?: string;
  className?: string;
}

function polar(r: number, deg: number): [number, number] {
  const rad = (deg * Math.PI) / 180;
  return [Math.cos(rad) * r, Math.sin(rad) * r];
}

/** Annular sector path centered at (0, 0), angles in degrees clockwise from 3 o'clock. */
function annularSectorPath(rInner: number, rOuter: number, startDeg: number, endDeg: number): string {
  const sweep = endDeg - startDeg;
  if (sweep <= 0.05 || rOuter <= rInner) return "";
  const clampedSweep = Math.min(359.98, sweep);
  const a1 = startDeg + clampedSweep;
  const largeArc = clampedSweep > 180 ? 1 : 0;
  const [ox0, oy0] = polar(rOuter, startDeg);
  const [ox1, oy1] = polar(rOuter, a1);
  const [ix1, iy1] = polar(rInner, a1);
  const [ix0, iy0] = polar(rInner, startDeg);
  return [
    `M ${ox0.toFixed(2)} ${oy0.toFixed(2)}`,
    `A ${rOuter.toFixed(2)} ${rOuter.toFixed(2)} 0 ${largeArc} 1 ${ox1.toFixed(2)} ${oy1.toFixed(2)}`,
    `L ${ix1.toFixed(2)} ${iy1.toFixed(2)}`,
    `A ${rInner.toFixed(2)} ${rInner.toFixed(2)} 0 ${largeArc} 0 ${ix0.toFixed(2)} ${iy0.toFixed(2)}`,
    "Z",
  ].join(" ");
}

/**
 * Dependency-free interactive SVG ring/donut chart with CSS Grid center stacking
 * (no foreignObject bugs), outward hover emphasis, and theme-token styling.
 */
export function RingChart({
  segments,
  size = 114,
  thickness = 13,
  padAngleDeg = 2.6,
  activeIndex,
  onActiveChange,
  centerValue,
  centerLabel,
  ariaLabel = "Distribution ring chart",
  className,
}: RingChartProps) {
  const positive = React.useMemo(() => segments.filter((s) => s.value > 0), [segments]);
  const total = React.useMemo(() => positive.reduce((sum, s) => sum + s.value, 0), [positive]);

  const outerR = size / 2 - 4;
  const innerR = Math.max(12, outerR - thickness);
  const midR = (innerR + outerR) / 2;
  const center = size / 2;
  const holeSize = Math.max(40, innerR * 2 - 8);

  // Allocate angular sweeps with a small visibility floor so tiny slices stay hoverable.
  const arcs = React.useMemo(() => {
    if (total <= 0 || positive.length === 0) return [];
    if (positive.length === 1) {
      return [{ seg: positive[0], origIndex: segments.indexOf(positive[0]), full: true, startDeg: -90, endDeg: 270 }];
    }
    const minDeg = Math.min(6, 180 / positive.length);
    const rawDegs = positive.map((s) => (s.value / total) * 360);
    const floored = rawDegs.map((d) => Math.max(minDeg, d));
    const flooredSum = floored.reduce((a, b) => a + b, 0);
    const scale = 360 / flooredSum;

    let cursor = -90;
    return positive.map((seg, idx) => {
      const span = floored[idx] * scale;
      const gap = Math.min(padAngleDeg, span * 0.35);
      const startDeg = cursor + gap / 2;
      const endDeg = cursor + span - gap / 2;
      cursor += span;
      return {
        seg,
        origIndex: segments.indexOf(seg),
        full: false,
        startDeg,
        endDeg,
      };
    });
  }, [positive, segments, total, padAngleDeg]);

  const hasActive = activeIndex !== null && activeIndex >= 0 && activeIndex < segments.length;

  return (
    <div
      className={cn("relative grid shrink-0 select-none place-items-center", className)}
      style={{ width: size, height: size, gridTemplateColumns: "1fr", gridTemplateRows: "1fr" }}
      onMouseLeave={() => onActiveChange(null)}
    >
      <svg
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        role="img"
        aria-label={ariaLabel}
        className="block overflow-visible"
        style={{ gridArea: "1 / 1" }}
      >
        <g transform={`translate(${center}, ${center})`}>
          {/* Subtle empty track ring (only shown when empty so populated slice gaps stay crisp negative space) */}
          {arcs.length === 0 && (
            <>
              <circle
                cx={0}
                cy={0}
                r={midR}
                fill="none"
                stroke="var(--muted)"
                strokeWidth={thickness}
                opacity={0.9}
              />
              <circle
                cx={0}
                cy={0}
                r={innerR - 4}
                fill="none"
                stroke="var(--border)"
                strokeWidth={1}
                strokeDasharray="2 3"
              />
            </>
          )}

          {arcs.map((a) => {
            const isActive = hasActive && activeIndex === a.origIndex;
            const isDimmed = hasActive && !isActive;

            if (a.full) {
              return (
                <circle
                  key={a.seg.id}
                  cx={0}
                  cy={0}
                  r={midR}
                  fill="none"
                  stroke={a.seg.color}
                  strokeWidth={thickness}
                  className="cursor-pointer outline-none transition-[transform,opacity] duration-200 ease-out"
                  style={{
                    transform: isActive ? "scale(1.035)" : "scale(1)",
                    opacity: isDimmed ? 0.3 : 1,
                  }}
                  tabIndex={0}
                  aria-label={`${a.seg.label}: ${a.seg.value.toLocaleString("en-US")}`}
                  onMouseEnter={() => onActiveChange(a.origIndex)}
                  onFocus={() => onActiveChange(a.origIndex)}
                  onBlur={() => onActiveChange(null)}
                />
              );
            }

            const d = annularSectorPath(innerR, outerR, a.startDeg, a.endDeg);
            return (
              <path
                key={a.seg.id}
                d={d}
                fill={a.seg.color}
                className="cursor-pointer outline-none transition-[transform,opacity] duration-200 ease-out"
                style={{
                  transform: isActive ? "scale(1.05)" : "scale(1)",
                  opacity: isDimmed ? 0.28 : 1,
                }}
                tabIndex={0}
                aria-label={`${a.seg.label}: ${a.seg.value.toLocaleString("en-US")}`}
                onMouseEnter={() => onActiveChange(a.origIndex)}
                onFocus={() => onActiveChange(a.origIndex)}
                onBlur={() => onActiveChange(null)}
              />
            );
          })}
        </g>
      </svg>

      {/* Center readout stacked via CSS grid */}
      <div
        aria-hidden
        className="pointer-events-none flex flex-col items-center justify-center text-center leading-tight"
        style={{ gridArea: "1 / 1", width: holeSize, height: holeSize }}
      >
        <div className="max-w-full truncate font-mono text-[15px] font-medium tracking-tight tabular-nums text-foreground">
          {centerValue}
        </div>
        {centerLabel && (
          <div className="mt-0.5 max-w-full truncate font-mono text-[9.5px] tabular-nums text-muted-foreground">
            {centerLabel}
          </div>
        )}
      </div>
    </div>
  );
}
