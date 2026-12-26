'use client';

import { useId, useState } from 'react';

import { cn } from '@/lib/utils';
import { TEAL_FILL } from './parts';
import { axisMax, barPct, compact, smoothPath } from './model';

/**
 * Branch graphs, as drawn in Figma (2026-12-26): one teal, pale champagne only
 * for what is taken away. Drawn by hand rather than with recharts — the
 * dashboard is the first screen a shop opens, and these need no library.
 */

export interface TrendPoint {
  key: string;
  /** Under the graph. */
  label: string;
  /** Read out, and shown in the line under the graph. */
  title: string;
  value: number;
  /** Extra words after the amount, e.g. "12 sales". */
  detail?: string;
  /** Marked as the running day, week or month. */
  current?: boolean;
}

/**
 * One series over time. `line` for days, `bars` for weeks and months. The
 * highest point carries its amount in a dark label; hover, focus or tap moves
 * the label to any other point.
 */
export function TrendGraph({
  points,
  kind,
  format,
  average,
  label,
}: {
  points: TrendPoint[];
  kind: 'line' | 'bars';
  format: (n: number) => string;
  /** Drawn as a dashed line across the graph. */
  average?: number;
  label: string;
}) {
  const gradient = useId();
  const [picked, setPicked] = useState<string | null>(null);
  const max = axisMax(Math.max(average ?? 0, ...points.map((p) => p.value)));
  const ticks = [4, 3, 2, 1, 0].map((i) => (max / 4) * i);
  const top = points.reduce<TrendPoint | null>((best, p) => (p.value > (best?.value ?? 0) ? p : best), null);
  const marked = points.find((p) => p.key === picked) ?? top;
  const at = marked ? points.indexOf(marked) : -1;
  const x = (i: number) => ((i + 0.5) / points.length) * 100;
  const xy = points.map((p, i) => ({ x: x(i), y: 100 - barPct(p.value, max) }));
  const line = smoothPath(xy);
  // Every label fits up to 12; past that only every nth is printed.
  const every = Math.ceil(points.length / 12);
  const columns = { gridTemplateColumns: `repeat(${points.length}, minmax(0, 1fr))` };

  return (
    <div>
      <div className="grid grid-cols-[34px_1fr] gap-x-2 gap-y-2">
        <div aria-hidden className="flex h-[224px] flex-col justify-between pt-8 text-right text-[11px] text-muted-foreground tabular-nums">
          {ticks.map((t) => (
            <span key={t} className="-my-2 leading-4">{compact(t)}</span>
          ))}
        </div>
        <div role="group" aria-label={label} className="relative h-[224px] pt-8">
          <div
            className="relative h-full border-b"
            style={{ backgroundImage: 'repeating-linear-gradient(to bottom, var(--border) 0 1px, transparent 1px 25%)' }}
          >
            {kind === 'line' && (
              <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden className="absolute inset-0 size-full overflow-visible">
                <defs>
                  <linearGradient id={gradient} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0" stopColor="var(--chart-3)" stopOpacity="0.32" />
                    <stop offset="1" stopColor="var(--chart-3)" stopOpacity="0.02" />
                  </linearGradient>
                </defs>
                {points.length > 1 && (
                  <path d={`${line} L${xy[xy.length - 1]!.x},100 L${xy[0]!.x},100 Z`} fill={`url(#${gradient})`} />
                )}
                <path
                  d={line}
                  fill="none"
                  stroke="var(--chart-1)"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  vectorEffect="non-scaling-stroke"
                />
              </svg>
            )}
            {average != null && average > 0 && (
              <div
                aria-hidden
                className="pointer-events-none absolute inset-x-0 border-t border-dashed border-[#a8bab8]"
                style={{ bottom: `${barPct(average, max)}%` }}
              />
            )}
            <div className="absolute inset-0 grid" style={columns}>
              {points.map((p) => (
                <button
                  key={p.key}
                  type="button"
                  aria-label={[p.title, format(p.value), p.detail].filter(Boolean).join(', ')}
                  onMouseEnter={() => setPicked(p.key)}
                  onMouseLeave={() => setPicked(null)}
                  onFocus={() => setPicked(p.key)}
                  onBlur={() => setPicked(null)}
                  onClick={() => setPicked(p.key)}
                  className="group relative flex h-full min-w-0 items-end justify-center rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {kind === 'bars' && (
                    <span className="relative block h-full w-full max-w-6 overflow-hidden rounded-t-md bg-muted">
                      <span
                        className={cn(
                          'absolute inset-x-0 bottom-0 rounded-t-md transition-colors',
                          p === marked ? TEAL_FILL : 'bg-linear-to-b from-[#b9deda] to-[#a0d0ca] dark:from-[#3a7f79] dark:to-[#2b625e]',
                        )}
                        // An amount that exists is never drawn as nothing.
                        style={{ height: `${barPct(p.value, max)}%`, minHeight: p.value > 0 ? 3 : 0 }}
                      />
                    </span>
                  )}
                </button>
              ))}
            </div>
            {marked && (
              <>
                {kind === 'line' && (
                  <span
                    aria-hidden
                    className="pointer-events-none absolute size-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-[2.5px] border-card bg-primary shadow-[0_0_0_1.5px_var(--primary)]"
                    style={{ left: `${xy[at]!.x}%`, top: `${xy[at]!.y}%` }}
                  />
                )}
                <span
                  aria-hidden
                  className={cn(
                    'pointer-events-none absolute z-10 rounded-md bg-[#11211f] px-2 py-1 text-[11px] leading-4 font-semibold whitespace-nowrap text-white tabular-nums dark:bg-[#e3efed] dark:text-[#11211f]',
                    // Kept inside the graph at both ends.
                    at === 0 && points.length > 2 ? '-translate-x-3' : at === points.length - 1 && points.length > 2 ? '-translate-x-[calc(100%-12px)]' : '-translate-x-1/2',
                  )}
                  style={{ left: `${xy[at]!.x}%`, top: `calc(${xy[at]!.y}% - 34px)` }}
                >
                  {format(marked.value)}
                </span>
              </>
            )}
          </div>
        </div>
        <div />
        <div aria-hidden className="grid text-center text-[11px] text-muted-foreground" style={columns}>
          {points.map((p, i) => (
            <span key={p.key} className={cn('truncate', every > 1 && 'overflow-visible whitespace-nowrap', p.current && 'font-semibold text-foreground')}>
              {i % every === 0 ? p.label : ''}
            </span>
          ))}
        </div>
      </div>
      <p className="mt-2 min-h-5 text-[13px] text-muted-foreground tabular-nums" aria-live="polite">
        {marked && (
          <>
            {picked ? '' : 'Highest: '}
            <span className="font-medium text-foreground">{marked.title}</span> · {format(marked.value)}
            {marked.detail && ` · ${marked.detail}`}
          </>
        )}
      </p>
    </div>
  );
}

export interface BarRow {
  key: string;
  label: string;
  note?: React.ReactNode;
  value: number;
  text: string;
  /** Champagne instead of teal: money taken away. */
  soft?: boolean;
}

/** Slim horizontal bars on one scale, longest = full width. */
export function BarList({ rows, max: given, loading }: { rows: BarRow[]; max?: number; loading?: boolean }) {
  const max = given ?? Math.max(0, ...rows.map((r) => r.value));
  return (
    <ul className="space-y-3.5">
      {rows.map((r) => (
        <li key={r.key}>
          <div className="flex items-baseline justify-between gap-3">
            <span className="min-w-0 truncate text-[13px] font-medium" title={r.label}>{r.label}</span>
            <span className="shrink-0 text-[13px] font-semibold tabular-nums">{loading ? '…' : r.text}</span>
          </div>
          <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-muted" aria-hidden>
            <div
              className={cn(
                'h-full rounded-full',
                r.soft ? 'bg-linear-to-r from-[#e2c382] to-[#d8b26a]' : 'bg-linear-to-r from-[#0e6b66] to-[#4aa9a1]',
              )}
              style={{ width: loading ? 0 : `${barPct(r.value, max)}%`, minWidth: !loading && r.value > 0 ? 6 : 0 }}
            />
          </div>
          {r.note && <p className="mt-1 text-xs text-muted-foreground">{r.note}</p>}
        </li>
      ))}
    </ul>
  );
}

/** A ring with a figure in the middle. Parts are drawn in order. */
export function Ring({
  parts,
  children,
  label,
  size = 136,
}: {
  parts: { key: string; pct: number; color: string }[];
  children: React.ReactNode;
  label: string;
  size?: number;
}) {
  const drawn = parts.filter((p) => p.pct > 0);
  // A hairline of the card's own colour keeps neighbouring shades apart.
  const gap = drawn.length > 1 ? 0.7 : 0;
  const upTo = (i: number) => drawn.slice(0, i).reduce((n, p) => n + p.pct, 0);
  const stops = drawn.map((p, i) => {
    const start = upTo(i);
    const end = start + p.pct;
    const edge = Math.max(start, end - gap);
    return `${p.color} ${start}% ${edge}%, var(--card) ${edge}% ${end}%`;
  });
  stops.push(`var(--muted) ${upTo(drawn.length)}% 100%`);
  return (
    <div
      role="img"
      aria-label={label}
      className="grid flex-none place-items-center rounded-full"
      style={{ width: size, height: size, background: `conic-gradient(${stops.join(', ')})` }}
    >
      <div className="grid place-items-center rounded-full bg-card px-1 text-center" style={{ width: size - 30, height: size - 30 }}>
        <div>{children}</div>
      </div>
    </div>
  );
}

/** Shades for the parts of a whole, strongest first. One hue, then champagne. */
export const PART_COLORS = ['var(--chart-1)', 'var(--chart-4)', 'var(--chart-2)', 'var(--chart-3)', 'var(--chart-5)'] as const;
