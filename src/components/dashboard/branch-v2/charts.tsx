'use client';

import { cn } from '@/lib/utils';
import { barPct } from './model';

/**
 * Branch graphs, as drawn in Figma (2026-12-26): one teal, pale champagne only
 * for what is taken away. Drawn by hand rather than with recharts — the
 * dashboard is the first screen a shop opens, and these need no library.
 */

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
