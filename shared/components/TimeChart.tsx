'use client';

import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Legend } from './ui';

export interface ChartSeries {
  label: string;
  color: string;
  points: { ts: number; value: number }[];
  /** Optional per-series unit/decimals for mixed charts (SOC + km…). */
  unit?: string;
  decimals?: number;
  /**
   * Series with very different magnitudes (kWh next to km) can be drawn
   * against a second scale on the right edge.
   */
  axis?: 'left' | 'right';
  /** Text for enum-like values (0/1/2 …) instead of raw numbers. */
  labels?: Record<number, string>;
}

const W_PAD = { left: 46, right: 14, top: 14, bottom: 26 };

function timeLabel(ts: number, spanMs: number): string {
  const date = new Date(ts);
  if (spanMs > 3 * 86_400_000) {
    return date.toLocaleDateString('tr-TR', { day: '2-digit', month: '2-digit' });
  }
  return date.toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });
}

function fullTime(ts: number): string {
  return new Date(ts).toLocaleString('tr-TR', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function TimeChart({
  series,
  unit = '',
  decimals = 1,
  height = 240,
  yMin,
  yMax,
}: {
  series: ChartSeries[];
  unit?: string;
  decimals?: number;
  height?: number;
  /** Optional fixed axis bounds (e.g. 0 for minutes, 0–100 for a ratio). */
  yMin?: number;
  yMax?: number;
}) {
  const boxRef = useRef<HTMLDivElement>(null);
  const clipId = `clip${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  const dragging = useRef(false);
  const [width, setWidth] = useState(0);
  const [hoverTs, setHoverTs] = useState<number | null>(null);
  const barRef = useRef<HTMLDivElement>(null);
  const handleDrag = useRef<'from' | 'to' | null>(null);
  const pressStart = useRef<{ x: number; ts: number; touch: boolean } | null>(null);
  const lastTap = useRef<{ at: number; x: number } | null>(null);
  const panStart = useRef<{ x: number; from: number; to: number } | null>(null);
  const [dragSel, setDragSel] = useState<{ from: number; to: number } | null>(null);
  const [zoom, setZoom] = useState<{ from: number; to: number } | null>(null);

  useEffect(() => {
    const node = boxRef.current;
    if (!node) return;

    const measure = () => {
      const rect = node.getBoundingClientRect();
      if (rect.width > 0) setWidth(rect.width);
    };

    // Measure immediately: some embedded browsers only deliver the first
    // ResizeObserver callback after a later layout pass.
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    window.addEventListener('resize', measure);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, []);

  const clean = useMemo(
    () =>
      series
        .map((entry) => ({
          ...entry,
          points: [...entry.points].sort((a, b) => a.ts - b.ts),
        }))
        .filter((entry) => entry.points.length > 0),
    [series],
  );

  // Sorted sample timestamps: the scrubber jumps between real data points
  // instead of floating freely, so the guide always lands on a measurement.
  const stamps = useMemo(() => {
    const seen = new Set<number>();
    for (const entry of clean) {
      for (const point of entry.points) seen.add(point.ts);
    }
    return [...seen].sort((a, b) => a - b);
  }, [clean]);

  // Full data range; the brush window is a slice of it. A single sample still
  // needs a visible span, otherwise the chart would render nothing.
  const domain = useMemo(() => {
    if (stamps.length === 0) return null;
    const min = stamps[0];
    const max = stamps[stamps.length - 1];
    if (max > min) return { min, max };
    return { min: min - 30_000, max: max + 30_000 };
  }, [stamps]);

  useEffect(() => {
    if (!zoom || !domain) return;
    if (zoom.to <= zoom.from || zoom.from < domain.min || zoom.to > domain.max) setZoom(null);
  }, [domain, zoom]);

  const xmin = zoom && domain ? Math.max(domain.min, zoom.from) : domain?.min ?? 0;
  const xmax = zoom && domain ? Math.min(domain.max, zoom.to) : domain?.max ?? 0;

  const geometry = useMemo(() => {
    const all = clean.flatMap((entry) => entry.points);
    if (width === 0 || all.length === 0) return null;

    const hasRight = clean.some((entry) => entry.axis === 'right');
    // The right axis needs room for its own labels.
    const padRight = hasRight ? 48 : W_PAD.right;

    const scaleOf = (list: typeof clean) => {
      const points = list.flatMap((entry) => entry.points);
      if (points.length === 0) return null;
      let min = Math.min(...points.map((point) => point.value));
      let max = Math.max(...points.map((point) => point.value));
      if (max - min < 0.0001) {
        min -= 1;
        max += 1;
      }
      const padding = (max - min) * 0.12;
      return { min: min - padding, max: max + padding };
    };

    const leftSeries = clean.filter((entry) => entry.axis !== 'right');
    const rightSeries = clean.filter((entry) => entry.axis === 'right');
    // Only the visible slice decides the vertical scale, so a brush zoom
    // actually fills the chart instead of showing a flat line.
    const visibleOnly = (list: typeof clean) =>
      list
        .map((entry) => ({
          ...entry,
          points: entry.points.filter((point) => point.ts >= xmin && point.ts <= xmax),
        }))
        .filter((entry) => entry.points.length > 0);
    const leftScale = scaleOf(visibleOnly(leftSeries.length > 0 ? leftSeries : clean));
    if (!leftScale) return null;
    const rightScale = hasRight ? scaleOf(visibleOnly(rightSeries)) : null;

    // Fixed bounds belong to the main (left) axis.
    if (yMin !== undefined) leftScale.min = yMin;
    if (yMax !== undefined) leftScale.max = yMax;

    const plotW = width - W_PAD.left - padRight;
    const plotH = height - W_PAD.top - W_PAD.bottom;
    const xFor = (ts: number) =>
      W_PAD.left + ((ts - xmin) / Math.max(1, xmax - xmin)) * plotW;
    const inScale = (scale: { min: number; max: number }, value: number) =>
      W_PAD.top + plotH - ((value - scale.min) / Math.max(0.000001, scale.max - scale.min)) * plotH;
    const yForValue = (value: number, axis?: 'left' | 'right') =>
      inScale(axis === 'right' && rightScale ? rightScale : leftScale, value);

    const paths = clean.map((entry) => ({
      ...entry,
      d: entry.points
        .map(
          (point, index) =>
            `${index === 0 ? 'M' : 'L'}${xFor(point.ts).toFixed(1)} ${yForValue(
              point.value,
              entry.axis,
            ).toFixed(1)}`,
        )
        .join(' '),
    }));

    const ticksFor = (scale: { min: number; max: number }) =>
      [scale.min, (scale.min + scale.max) / 2, scale.max].map((value) => ({
        value,
        y: inScale(scale, value),
      }));
    // Enum-like series get one tick per named value instead of min/mid/max.
    const leftLabels = leftSeries.length === 1 ? leftSeries[0].labels : undefined;
    const yTicks = leftLabels
      ? Object.keys(leftLabels)
          .map(Number)
          .filter((value) => Number.isFinite(value))
          .map((value) => ({ value, y: inScale(leftScale, value) }))
      : ticksFor(leftScale);
    const rightTicks = rightScale ? ticksFor(rightScale) : [];
    // A single sample makes all three ticks land on the same pixel; keep one.
    const xTicks = [xmin, (xmin + xmax) / 2, xmax]
      .map((ts) => ({ ts, x: xFor(ts) }))
      .filter((tick, index, all) => all.findIndex((item) => Math.abs(item.x - tick.x) < 1) === index);

    return {
      xFor,
      yForValue,
      paths,
      yTicks,
      rightTicks,
      padRight,
      plotW,
      leftLabels,
      xTicks,
      xmin,
      xmax,
    };
  }, [clean, width, height, yMin, yMax, xmin, xmax]);

  const hover = useMemo(() => {
    if (!geometry || hoverTs === null) return null;
    const clampTs = Math.min(geometry.xmax, Math.max(geometry.xmin, hoverTs));
    const entries = clean
      .map((entry) => {
        let best = entry.points[0];
        for (const point of entry.points) {
          if (Math.abs(point.ts - clampTs) < Math.abs(best.ts - clampTs)) best = point;
        }
        return {
          label: entry.label,
          color: entry.color,
          unit: entry.unit,
          decimals: entry.decimals,
          axis: entry.axis,
          labels: entry.labels,
          point: best,
        };
      })
      .filter((entry) => entry.point);
    if (entries.length === 0) return null;
    return { ts: clampTs, entries };
  }, [clean, geometry, hoverTs]);

  const scrub = (clientX: number, element: HTMLDivElement) => {
    if (!geometry || stamps.length === 0) return;
    const rect = element.getBoundingClientRect();
    const x = ((clientX - rect.left) / Math.max(1, rect.width)) * width;
    const ratio = (x - W_PAD.left) / Math.max(1, width - W_PAD.left - geometry.padRight);
    const clamped = Math.min(1, Math.max(0, ratio));
    const raw = geometry.xmin + clamped * (geometry.xmax - geometry.xmin);
    // Nearest sample timestamp (binary search over the sorted list).
    let low = 0;
    let high = stamps.length - 1;
    while (low < high) {
      const mid = (low + high) >> 1;
      if (stamps[mid] < raw) low = mid + 1;
      else high = mid;
    }
    const after = stamps[low];
    const before = low > 0 ? stamps[low - 1] : after;
    setHoverTs(Math.abs(before - raw) <= Math.abs(after - raw) ? before : after);
  };

  const span = geometry ? geometry.xmax - geometry.xmin : 0;
  const legendItems = clean.map((entry) => {
    const hovered = hover?.entries.find((item) => item.label === entry.label);
    return {
      label: entry.label,
      color: entry.color,
      value: hovered ? formatValue(hovered.point.value, hovered) : undefined,
    };
  });
  const rightDecimals = clean.find((entry) => entry.axis === 'right')?.decimals ?? decimals;

  /** Chart timestamp for a horizontal screen position (plot area only). */
  const tsAt = (clientX: number, element: HTMLElement) => {
    const rect = element.getBoundingClientRect();
    const chartX = ((clientX - rect.left) / Math.max(1, rect.width)) * width;
    const plotW = width - W_PAD.left - (geometry?.padRight ?? W_PAD.right);
    const ratio = Math.min(1, Math.max(0, (chartX - W_PAD.left) / Math.max(1, plotW)));
    return xmin + ratio * (xmax - xmin);
  };

  /** Double tap / double click: zoom into a window, again to go back. */
  const zoomAround = (ts: number) => {
    if (!domain || domain.max <= domain.min) return;
    if (zoom) {
      setZoom(null);
      return;
    }
    const full = domain.max - domain.min;
    const half = full * 0.12;
    setZoom({
      from: Math.max(domain.min, ts - half),
      to: Math.min(domain.max, ts + half),
    });
  };

  const moveBrush = (clientX: number, handle: 'from' | 'to') => {
    const bar = barRef.current;
    if (!bar || !domain) return;
    const rect = bar.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / Math.max(1, rect.width)));
    const ts = domain.min + ratio * (domain.max - domain.min);
    const gap = (domain.max - domain.min) * 0.02;
    setZoom((prev) => {
      const current = prev ?? { from: domain.min, to: domain.max };
      return handle === 'from'
        ? { from: Math.min(ts, current.to - gap), to: current.to }
        : { from: current.from, to: Math.max(ts, current.from + gap) };
    });
  };

  /** Drag the green window sideways: the width stays, the position moves. */
  const panWindow = (clientX: number) => {
    const bar = barRef.current;
    const start = panStart.current;
    if (!bar || !domain || !start) return;
    const rect = bar.getBoundingClientRect();
    const span = domain.max - domain.min;
    const delta = ((clientX - start.x) / Math.max(1, rect.width)) * span;
    const width = start.to - start.from;
    const from = Math.min(Math.max(domain.min, start.from + delta), domain.max - width);
    setZoom({ from, to: from + width });
  };

  const brushStyle = (() => {
    if (!domain || domain.max <= domain.min) return null;
    const full = domain.max - domain.min;
    return {
      left: `${((xmin - domain.min) / full) * 100}%`,
      right: `${((domain.max - xmax) / full) * 100}%`,
    };
  })();

  function formatValue(
    value: number,
    entry?: { decimals?: number; unit?: string; labels?: Record<number, string> },
  ): string {
    const label = entry?.labels?.[Math.round(value)];
    if (label) return label;
    const text = value.toFixed(entry?.decimals ?? decimals);
    return entry?.unit ? `${text} ${entry.unit}` : text;
  }

  if (clean.length === 0) {
    return <div className="empty">Bu aralıkta veri yok.</div>;
  }

  const brush =
    zoom && domain && brushStyle ? (
      <div className="zoom-bar-wrap">
        <div className="zoom-bar" ref={barRef} role="presentation">
          <span
            className="zoom-selection"
            style={brushStyle}
            onPointerDown={(event) => {
              event.stopPropagation();
              if (!zoom) return;
              panStart.current = { x: event.clientX, from: zoom.from, to: zoom.to };
              try {
                event.currentTarget.setPointerCapture(event.pointerId);
              } catch {
                // best-effort
              }
            }}
            onPointerMove={(event) => {
              if (panStart.current) panWindow(event.clientX);
            }}
            onPointerUp={() => {
              panStart.current = null;
            }}
            onPointerCancel={() => {
              panStart.current = null;
            }}
          />
          <button
            type="button"
            className="zoom-grip"
            style={{ left: brushStyle.left }}
            aria-label="Başlangıç zamanını taşı"
            onPointerDown={(event) => {
              event.stopPropagation();
              handleDrag.current = 'from';
              try {
                event.currentTarget.setPointerCapture(event.pointerId);
              } catch {
                // best-effort
              }
            }}
            onPointerMove={(event) => {
              if (handleDrag.current === 'from') moveBrush(event.clientX, 'from');
            }}
            onPointerUp={() => {
              handleDrag.current = null;
            }}
            onPointerCancel={() => {
              handleDrag.current = null;
            }}
          />
          <button
            type="button"
            className="zoom-grip"
            style={{ left: `calc(100% - ${brushStyle.right})` }}
            aria-label="Bitiş zamanını taşı"
            onPointerDown={(event) => {
              event.stopPropagation();
              handleDrag.current = 'to';
              try {
                event.currentTarget.setPointerCapture(event.pointerId);
              } catch {
                // best-effort
              }
            }}
            onPointerMove={(event) => {
              if (handleDrag.current === 'to') moveBrush(event.clientX, 'to');
            }}
            onPointerUp={() => {
              handleDrag.current = null;
            }}
            onPointerCancel={() => {
              handleDrag.current = null;
            }}
          />
        </div>
      </div>
    ) : null;

  return (
    <div>
      <div
        ref={boxRef}
        className="chart-box"
        style={{ height }}
        onPointerDown={(event) => {
          if (!geometry) return;
          const pressed = tsAt(event.clientX, event.currentTarget);

          // Two quick taps anywhere on the plot zoom in (again zoom out).
          const now = Date.now();
          const previous = lastTap.current;
          if (
            previous &&
            now - previous.at < 420 &&
            Math.abs(event.clientX - previous.x) < 28
          ) {
            lastTap.current = null;
            zoomAround(pressed);
            return;
          }

          dragging.current = true;
          pressStart.current = {
            x: event.clientX,
            ts: pressed,
            touch: event.pointerType !== 'mouse',
          };
          if (event.pointerType === 'mouse') setDragSel({ from: pressed, to: pressed });
          try {
            event.currentTarget.setPointerCapture(event.pointerId);
          } catch {
            // Pointer capture is best-effort (older browsers).
          }
          scrub(event.clientX, event.currentTarget);
        }}
        onPointerMove={(event) => {
          if (!geometry) return;
          // Mouse scrubs on hover; touch scrubs while the finger is down.
          if (event.pointerType === 'mouse' || dragging.current) {
            scrub(event.clientX, event.currentTarget);
          }
          if (event.pointerType === 'mouse' && dragging.current) {
            const ts = tsAt(event.clientX, event.currentTarget);
            setDragSel((prev) => (prev ? { from: prev.from, to: ts } : { from: ts, to: ts }));
          }
        }}
        onPointerUp={(event) => {
          dragging.current = false;
          setDragSel(null);
          const start = pressStart.current;
          pressStart.current = null;
          if (!start) return;

          const moved = Math.abs(event.clientX - start.x);

          if (start.touch) {
            // Remember a clean tap; the next quick tap zooms in.
            lastTap.current = moved < 10 ? { at: Date.now(), x: event.clientX } : null;
            return;
          }

          // Mouse: press, drag sideways, release → that range becomes the view.
          if (moved > 24) {
            const a = tsAt(start.x, event.currentTarget);
            const b = tsAt(event.clientX, event.currentTarget);
            setZoom({ from: Math.min(a, b), to: Math.max(a, b) });
            lastTap.current = null;
          } else if (moved < 10) {
            lastTap.current = { at: Date.now(), x: event.clientX };
          }
        }}
        onPointerCancel={() => {
          dragging.current = false;
          lastTap.current = null;
        }}
        onPointerLeave={(event) => {
          if (event.pointerType === 'mouse') setHoverTs(null);
        }}
      >
        {geometry ? (
          <svg width={width} height={height}>
            <defs>
              <clipPath id={clipId}>
                <rect
                  x={W_PAD.left - 2}
                  y={0}
                  width={Math.max(0, geometry.plotW + 4)}
                  height={height}
                />
              </clipPath>
            </defs>
            {geometry.yTicks.map((tick, index) => (
              <g key={`y-${index}`}>
                <line
                  x1={W_PAD.left}
                  y1={tick.y}
                  x2={width - geometry.padRight}
                  y2={tick.y}
                  stroke="#16212b"
                  strokeWidth={1}
                />
                <text
                  x={W_PAD.left - 6}
                  y={tick.y + 3}
                  fill="#7a8a99"
                  fontSize={10}
                  textAnchor="end"
                >
                  {geometry.leftLabels?.[Math.round(tick.value)] ??
                    tick.value.toFixed(decimals === 0 ? 0 : 1)}
                </text>
              </g>
            ))}
            {geometry.rightTicks.map((tick, index) => (
              <g key={`yr-${index}`}>
                <line
                  x1={width - geometry.padRight}
                  y1={tick.y}
                  x2={width - geometry.padRight + 4}
                  y2={tick.y}
                  stroke="#2a3a49"
                  strokeWidth={1}
                />
                <text
                  x={width - geometry.padRight + 7}
                  y={tick.y + 3}
                  fill="#7a8a99"
                  fontSize={10}
                  textAnchor="start"
                >
                  {tick.value.toFixed(rightDecimals)}
                </text>
              </g>
            ))}
            {geometry.xTicks.map((tick, index) => (
              <text
                key={`x-${index}`}
                x={tick.x}
                y={height - 8}
                fill="#7a8a99"
                fontSize={10}
                textAnchor={index === 0 ? 'start' : index === geometry.xTicks.length - 1 ? 'end' : 'middle'}
              >
                {timeLabel(tick.ts, span)}
              </text>
            ))}
            <g clipPath={`url(#${clipId})`}>
              {geometry.paths.map((entry) => (
                <g key={entry.label}>
                  <path
                    d={entry.d}
                    fill="none"
                    stroke={entry.color}
                    strokeWidth={2}
                    strokeLinejoin="round"
                    strokeLinecap="round"
                  />
                  {entry.points.length === 1 ? (
                    <circle
                      cx={geometry.xFor(entry.points[0].ts)}
                      cy={geometry.yForValue(entry.points[0].value, entry.axis)}
                      r={3.5}
                      fill={entry.color}
                    />
                  ) : null}
                </g>
              ))}
            </g>
            {hover ? (
              <g>
                <line
                  x1={geometry.xFor(hover.ts)}
                  y1={W_PAD.top}
                  x2={geometry.xFor(hover.ts)}
                  y2={height - W_PAD.bottom}
                  stroke="#3a4b5a"
                  strokeDasharray="3 4"
                />
                {hover.entries.map((entry) => (
                  <circle
                    key={entry.label}
                    cx={geometry.xFor(entry.point.ts)}
                    cy={geometry.yForValue(entry.point.value, entry.axis)}
                    r={4}
                    fill={entry.color}
                    stroke="#0f151c"
                    strokeWidth={2}
                  />
                ))}
              </g>
            ) : null}
            {dragSel && geometry ? (
              (() => {
                const a = geometry.xFor(dragSel.from);
                const b = geometry.xFor(dragSel.to);
                const left = Math.min(a, b);
                const width = Math.abs(b - a);
                if (width < 2) return null;
                return (
                  <rect
                    x={left}
                    y={W_PAD.top}
                    width={width}
                    height={height - W_PAD.top - W_PAD.bottom}
                    fill="rgba(53, 211, 153, 0.16)"
                    stroke="rgba(53, 211, 153, 0.55)"
                    strokeWidth={1}
                    pointerEvents="none"
                  />
                );
              })()
            ) : null}
          </svg>
        ) : null}
      </div>
      {brush}
      <div className="chart-foot">
        <Legend items={legendItems} time={hover ? fullTime(hover.ts) : null} />
        {zoom ? (
          <button type="button" className="zoom-reset" onClick={() => setZoom(null)}>
            Tüm aralık
          </button>
        ) : null}
      </div>
    </div>
  );
}
