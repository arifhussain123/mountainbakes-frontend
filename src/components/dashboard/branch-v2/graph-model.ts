import { addDays } from '../daily-sales/ranges';
import { dayLabel, weekday, type DashboardPeriod } from './model';

/**
 * The pure half of the dashboard's graphs (Figma page "New Graphs", 2026-12-27).
 *
 * The mobile app carries the same rules in
 * `src/features/dashboard/graphModel.ts`: change both together.
 */

export type GraphKind = 'columns' | 'line';
/** The page's own period, so the graph and the key figures always speak of the same days. */
export type GraphSpan = DashboardPeriod;
/** `before` is the day, week or month just before; `lastWeek` is the same weekday a week ago (Day only). */
export type GraphCompare = 'before' | 'lastWeek' | 'none';

export interface GraphSettings {
  kind: GraphKind;
  span: GraphSpan;
  compare: GraphCompare;
  /** Champagne on the highest hour or day. */
  markTop: boolean;
  grid: boolean;
  values: boolean;
}

export const DEFAULT_GRAPH: GraphSettings = { kind: 'columns', span: 'daily', compare: 'before', markTop: true, grid: true, values: false };

export const KIND_OPTIONS: { value: GraphKind; label: string }[] = [
  { value: 'columns', label: 'Columns' },
  { value: 'line', label: 'Line' },
];
export const SPAN_OPTIONS: { value: GraphSpan; label: string }[] = [
  { value: 'daily', label: 'Day' },
  { value: 'weekly', label: 'Week' },
  { value: 'monthly', label: 'Month' },
];
const COMPARE_OPTIONS: Record<GraphSpan, { value: GraphCompare; label: string }[]> = {
  daily: [
    { value: 'before', label: 'Yesterday' },
    { value: 'lastWeek', label: 'Last week' },
    { value: 'none', label: 'Nothing' },
  ],
  weekly: [
    { value: 'before', label: 'Last week' },
    { value: 'none', label: 'Nothing' },
  ],
  monthly: [
    { value: 'before', label: 'Last month' },
    { value: 'none', label: 'Nothing' },
  ],
};
export const compareOptions = (span: GraphSpan) => COMPARE_OPTIONS[span];

/** Another span may not have the comparison that was chosen. */
export function withSpan(s: GraphSettings, span: GraphSpan): GraphSettings {
  const offered = COMPARE_OPTIONS[span].map((o) => o.value);
  return { ...s, span, compare: offered.includes(s.compare) ? s.compare : offered[0]! };
}

/** Settings read back from the device: anything unknown falls back to the default. */
export function readSettings(raw: string | null): GraphSettings {
  try {
    const v = JSON.parse(raw ?? '') as Partial<GraphSettings>;
    const span = SPAN_OPTIONS.some((o) => o.value === v.span) ? v.span! : DEFAULT_GRAPH.span;
    return withSpan(
      {
        kind: v.kind === 'line' ? 'line' : 'columns',
        span,
        compare: v.compare === 'lastWeek' || v.compare === 'none' ? v.compare : 'before',
        markTop: v.markTop !== false,
        grid: v.grid !== false,
        values: v.values === true,
      },
      span,
    );
  } catch {
    return DEFAULT_GRAPH;
  }
}

export interface GraphPoint {
  key: string;
  /** Under the graph. */
  label: string;
  /** Read out, and shown when the point is picked. */
  title: string;
  /** Null for an hour that has not come yet. */
  value: number | null;
  /** The compared hour or day. Null when there is none. */
  before: number | null;
}

/** What the hour graph needs from a sale. */
export interface SaleTime {
  createdAt: string;
  status: string;
  paymentMethod: string;
  grandTotal: number | string;
}

/** The day starts at 2 AM in Karachi (UTC+5, no summer time), so 1 AM is its last hour. */
const DAY_STARTS = 2;
const karachiHour = (ms: number) => new Date(ms + 5 * 3_600_000).getUTCHours();
/** 0 is 2 AM, 23 is 1 AM the next morning. */
export const hourSlot = (ms: number) => (karachiHour(ms) - DAY_STARTS + 24) % 24;
const hourLabel = (slot: number) => {
  const h = (slot + DAY_STARTS) % 24;
  return `${h % 12 || 12} ${h < 12 ? 'AM' : 'PM'}`;
};

/** The server's money rule: cancelled orders and unpaid staff sales are not sales. */
const paid = (o: SaleTime) => o.status !== 'cancelled' && o.paymentMethod !== 'staff';

/** The sales of each hour of a business day. */
export function hourTotals(orders: readonly SaleTime[]): number[] {
  const out = Array<number>(24).fill(0);
  for (const o of orders) if (paid(o)) out[hourSlot(Date.parse(o.createdAt))]! += Number(o.grandTotal) || 0;
  return out;
}

/** Sales up to a moment, so half a day is compared with half a day. */
export function salesUntil(orders: readonly SaleTime[], until: number): number {
  return orders.reduce((n, o) => n + (paid(o) && Date.parse(o.createdAt) <= until ? Number(o.grandTotal) || 0 : 0), 0);
}

/** From the first hour with a sale to the last one, or to now. Empty when neither day sold. */
export function hourPoints(today: readonly number[], other: readonly number[] | null, now: number): GraphPoint[] {
  const busy = today.map((v, i) => (v > 0 || (other?.[i] ?? 0) > 0 ? i : -1)).filter((i) => i >= 0);
  if (busy.length === 0) return [];
  const slotNow = hourSlot(now);
  const first = busy[0]!;
  const last = Math.max(busy[busy.length - 1]!, today.some((v) => v > 0) ? slotNow : 0);
  const out: GraphPoint[] = [];
  for (let i = first; i <= last; i += 1) {
    out.push({
      key: String(i),
      label: hourLabel(i),
      title: `${hourLabel(i)} to ${hourLabel(i + 1)}`,
      value: i <= slotNow || today[i]! > 0 ? today[i]! : null,
      before: other ? other[i]! : null,
    });
  }
  return out;
}

export interface DaySales {
  date: string;
  sales: number;
}

const byDate = (days: readonly DaySales[]) => new Map(days.map((d) => [d.date, d.sales]));

/** Monday of the week a date falls in, as the server's own week starts. */
export function mondayOf(date: string): string {
  const [y, mo, d] = date.split('-').map(Number) as [number, number, number];
  return addDays(date, -((new Date(Date.UTC(y, mo - 1, d)).getUTCDay() + 6) % 7));
}

/** Monday to Sunday, each beside the same day of last week. Days to come are empty. */
export function weekPoints(days: readonly DaySales[], today: string, compare: boolean): GraphPoint[] {
  const m = byDate(days);
  const monday = mondayOf(today);
  return [0, 1, 2, 3, 4, 5, 6].map((n) => {
    const date = addDays(monday, n);
    return {
      key: date,
      label: weekday(date),
      title: dayLabel(date),
      value: date <= today ? m.get(date) ?? 0 : null,
      before: compare ? m.get(addDays(date, -7)) ?? 0 : null,
    };
  });
}

/** Day 1 to today, each beside the same day of last month. */
export function monthPoints(days: readonly DaySales[], today: string, compare: boolean): GraphPoint[] {
  const m = byDate(days);
  const lastMonth = addDays(`${today.slice(0, 7)}-01`, -1);
  const lastDays = Number(lastMonth.slice(8));
  return Array.from({ length: Number(today.slice(8)) }, (_, i) => {
    const dd = String(i + 1).padStart(2, '0');
    const date = `${today.slice(0, 7)}-${dd}`;
    const other = `${lastMonth.slice(0, 7)}-${dd}`;
    // The 31st has no partner in a month of 30.
    return { key: date, label: String(i + 1), title: dayLabel(date), value: m.get(date) ?? 0, before: compare && i < lastDays ? m.get(other) ?? 0 : null };
  });
}

export const sumOf = (points: readonly GraphPoint[]) => points.reduce((n, p) => n + (p.value ?? 0), 0);

/** The compared days up to the last one that has come, so three days are not measured against seven. */
export const beforeSoFar = (points: readonly GraphPoint[]) => points.reduce((n, p) => n + (p.value === null ? 0 : p.before ?? 0), 0);

/** Where each span's sales, payments and best sellers start. */
export function spanStart(span: GraphSpan, today: string): string {
  if (span === 'daily') return today;
  return span === 'weekly' ? mondayOf(today) : `${today.slice(0, 7)}-01`;
}

/** The first of last month: the earliest day any graph here needs. */
export const historyStart = (today: string) => `${addDays(`${today.slice(0, 7)}-01`, -1).slice(0, 7)}-01`;

/** The highest point, or null when nothing sold. */
export function topPoint(points: readonly GraphPoint[]): GraphPoint | null {
  return points.reduce<GraphPoint | null>((best, p) => ((p.value ?? 0) > (best?.value ?? 0) ? p : best), null);
}

/** Average over the hours or days that have come. */
export function averageOf(points: readonly GraphPoint[]): number {
  const come = points.filter((p) => p.value !== null).length;
  return come ? sumOf(points) / come : 0;
}

/** '4.6% less than yesterday by this time'. Null when there is nothing to compare with. */
export function changeText(now: number, before: number, than: string): string | null {
  if (!(before > 0)) return null;
  const pct = ((now - before) / before) * 100;
  if (Math.abs(pct) < 0.05) return `The same as ${than}`;
  return `${Math.abs(pct).toFixed(1)}% ${pct > 0 ? 'more' : 'less'} than ${than}`;
}

export interface CalendarDay {
  date: string;
  day: number;
  /** Null for a day still to come. */
  sales: number | null;
  /** 0 to 4, light to dark. Null when nothing sold. */
  level: number | null;
}

/** The month as a calendar starting on Sunday. `blanks` empty cells come before day 1. */
export function monthCalendar(days: readonly DaySales[], today: string): { blanks: number; cells: CalendarDay[]; low: number; high: number } {
  const m = byDate(days);
  const [y, mo] = today.split('-').map(Number) as [number, number];
  const length = new Date(Date.UTC(y, mo, 0)).getUTCDate();
  const cells = Array.from({ length }, (_, i) => {
    const date = `${today.slice(0, 7)}-${String(i + 1).padStart(2, '0')}`;
    return { date, day: i + 1, sales: date <= today ? m.get(date) ?? 0 : null };
  });
  const sold = cells.flatMap((c) => (c.sales && c.sales > 0 ? [c.sales] : []));
  const low = sold.length ? Math.min(...sold) : 0;
  const high = sold.length ? Math.max(...sold) : 0;
  return {
    blanks: new Date(Date.UTC(y, mo - 1, 1)).getUTCDay(),
    low,
    high,
    cells: cells.map((c) => ({
      ...c,
      level: !c.sales || c.sales <= 0 ? null : high === low ? 4 : Math.min(4, Math.floor(((c.sales - low) / (high - low)) * 5)),
    })),
  };
}

/** This month's sales up to today. */
export const sumOfDays = (days: readonly DaySales[], today: string) =>
  days.reduce((n, d) => n + (d.date.slice(0, 7) === today.slice(0, 7) && d.date <= today ? d.sales : 0), 0);

export interface ExpenseLine {
  date: string;
  category: string;
  amount: number | string;
}

/** The last seven days: sales up, expenses down. */
export function salesAndExpenses(days: readonly DaySales[], expenses: readonly ExpenseLine[], today: string) {
  const m = byDate(days);
  const spent = new Map<string, number>();
  for (const e of expenses) spent.set(e.date, (spent.get(e.date) ?? 0) + (Number(e.amount) || 0));
  return [6, 5, 4, 3, 2, 1, 0].map((n) => {
    const date = addDays(today, -n);
    return { date, label: weekday(date), title: dayLabel(date), sales: m.get(date) ?? 0, expenses: spent.get(date) ?? 0 };
  });
}

/** Expenses from a day on, by category, largest first; past `max` the rest are one line. */
export function expenseGroups(expenses: readonly ExpenseLine[], from: string, max = 5): { name: string; amount: number }[] {
  const m = new Map<string, number>();
  for (const e of expenses) if (e.date >= from) m.set(e.category || 'Other', (m.get(e.category || 'Other') ?? 0) + (Number(e.amount) || 0));
  const all = [...m].map(([name, amount]) => ({ name, amount })).sort((a, b) => b.amount - a.amount);
  if (all.length <= max) return all;
  return [...all.slice(0, max - 1), { name: 'All others', amount: all.slice(max - 1).reduce((n, g) => n + g.amount, 0) }];
}

/** 100 squares shared out so that they always add up to 100 (largest remainder). */
export function squares(values: readonly number[]): number[] {
  const total = values.reduce((n, v) => n + Math.max(0, v), 0);
  if (!(total > 0)) return values.map(() => 0);
  const exact = values.map((v) => (Math.max(0, v) / total) * 100);
  const out = exact.map(Math.floor);
  const order = exact.map((v, i) => ({ i, rest: v - Math.floor(v) })).sort((a, b) => b.rest - a.rest);
  for (let left = 100 - out.reduce((a, b) => a + b, 0), k = 0; left > 0; left -= 1, k += 1) out[order[k]!.i]! += 1;
  return out;
}
