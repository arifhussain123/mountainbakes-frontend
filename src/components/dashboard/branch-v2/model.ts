/**
 * Branch Dashboard v2 — the pure half.
 *
 * Nothing here is a financial calculation. Every headline figure on the screen
 * is printed as the API returned it; this file only names days and turns two
 * server figures into a bar width or a percentage caption. What the graphs need
 * is in `graph-model.ts`.
 */

export type DashboardPeriod = 'daily' | 'weekly' | 'monthly';

export const PERIODS: { value: DashboardPeriod; label: string }[] = [
  { value: 'daily', label: 'Daily' },
  { value: 'weekly', label: 'Weekly' },
  { value: 'monthly', label: 'Monthly' },
];

/** Names the days a period covers: today, or from Monday or the 1st until today. */
export const PERIOD_LABEL: Record<DashboardPeriod, string> = { daily: 'Today', weekly: 'This week', monthly: 'This month' };

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function parts(date: string): { y: number; m: number; d: number } | null {
  const [y, m, d] = date.split('-').map(Number);
  return y && m && d ? { y, m, d } : null;
}

/** 'Tue' */
export function weekday(date: string): string {
  const p = parts(date);
  return p ? DAYS[new Date(Date.UTC(p.y, p.m - 1, p.d)).getUTCDay()]! : date;
}

/** '06 Oct' */
export function shortDate(date: string): string {
  const p = parts(date);
  return p ? `${String(p.d).padStart(2, '0')} ${MONTHS[p.m - 1]}` : date;
}

/** 'Tue 06 Oct' */
export function dayLabel(date: string): string {
  return `${weekday(date)} ${shortDate(date)}`;
}

/** '06 Oct 2026' */
export function fullDate(date: string): string {
  const p = parts(date);
  return p ? `${shortDate(date)} ${p.y}` : date;
}

/** '30 Sep – 06 Oct 2026' */
export function rangeLabel(from: string, to: string): string {
  return from === to ? fullDate(to) : `${shortDate(from)} – ${fullDate(to)}`;
}

/**
 * A round axis maximum at or above `value`, with four equal steps under it.
 * 51,650 → 60,000 (ticks every 15,000), which is what the design draws.
 */
export function axisMax(value: number): number {
  if (!(value > 0)) return 4;
  const step = value / 4;
  const magnitude = 10 ** Math.floor(Math.log10(step));
  const nice = [1, 1.5, 2, 2.5, 3, 4, 5, 7.5, 10].find((n) => n * magnitude >= step) ?? 10;
  return nice * magnitude * 4;
}

/** 15000 → '15k', 1250000 → '1.3M'. Axis and bar captions only — never a headline figure. */
export function compact(n: number): string {
  const abs = Math.abs(n);
  if (abs >= 1_000_000) return `${trim(n / 1_000_000)}M`;
  if (abs >= 1_000) return `${trim(n / 1_000)}k`;
  return String(Math.round(n));
}

/** 187110 → '187k'. For a caption with no room for a decimal. */
export function compactShort(n: number): string {
  return compact(Math.abs(n) >= 1_000 && Math.abs(n) < 1_000_000 ? Math.round(n / 1_000) * 1_000 : n);
}

function trim(n: number): string {
  return n.toFixed(1).replace(/\.0$/, '');
}

/** `part` as a share of `whole`, 0–100. Null when there is no whole to take a share of. */
export function share(part: number, whole: number): number | null {
  return whole > 0 ? (part / whole) * 100 : null;
}

/** Bar width in percent of the scale, clamped — a negative figure draws no bar rather than a backwards one. */
export function barPct(value: number, max: number): number {
  if (!(max > 0) || !(value > 0)) return 0;
  return Math.min(100, (value / max) * 100);
}

/** '1.8%' — one decimal, as the design prints its captions. */
export function pctText(pct: number): string {
  return `${pct.toFixed(1)}%`;
}

/**
 * A smooth line through the points that never swings past them (monotone
 * cubic), so a quiet day between two busy ones is not drawn below zero.
 */
export function smoothPath(pts: readonly { x: number; y: number }[]): string {
  const n = pts.length;
  if (n === 0) return '';
  const p = (i: number) => pts[i]!;
  if (n === 1) return `M${p(0).x},${p(0).y}`;
  const slope = Array.from({ length: n - 1 }, (_, i) => (p(i + 1).y - p(i).y) / (p(i + 1).x - p(i).x));
  const tangent = pts.map((_, i) => {
    if (i === 0) return slope[0]!;
    if (i === n - 1) return slope[n - 2]!;
    const a = slope[i - 1]!;
    const b = slope[i]!;
    return a * b <= 0 ? 0 : (2 * a * b) / (a + b);
  });
  let d = `M${p(0).x},${p(0).y}`;
  for (let i = 0; i < n - 1; i += 1) {
    const h = (p(i + 1).x - p(i).x) / 3;
    d += ` C${r2(p(i).x + h)},${r2(p(i).y + tangent[i]! * h)} ${r2(p(i + 1).x - h)},${r2(p(i + 1).y - tangent[i + 1]! * h)} ${p(i + 1).x},${p(i + 1).y}`;
  }
  return d;
}

function r2(n: number): number {
  return Math.round(n * 100) / 100;
}
