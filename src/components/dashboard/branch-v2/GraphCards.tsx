'use client';

import { useState } from 'react';
import Link from 'next/link';
import { LOW_STOCK_THRESHOLD, type SalesAnalyticsPaymentMethod, type SalesAnalyticsProduct } from '@mb/shared';

import { Skeleton } from '@/components/ui/skeleton';
import { useStockRows } from '@/lib/queries';
import { PAYMENT_METHOD_LABELS } from '@/utils/constants';
import { ROUTES } from '@/utils/routes';
import { cn } from '@/lib/utils';

import { Panel, PanelEmpty, SectionError, Swatch } from './parts';
import { barPct, compactShort, dayLabel, pctText, share } from './model';
import { monthCalendar, salesAndExpenses, squares, sumOfDays, type DaySales, type ExpenseLine } from './graph-model';

/** Figma page "New Graphs" (2026-12-27), rows 2 to 4. */

/** Light to dark; in dark mode dark to light, so "more" always stands out from the card. */
const STEPS = [
  'bg-[#e4f1ef] text-[#11211f] dark:bg-[#17322f] dark:text-[#e9f3f1]',
  'bg-[#b9deda] text-[#11211f] dark:bg-[#1d4a46] dark:text-[#e9f3f1]',
  'bg-[#84c4bd] text-[#11211f] dark:bg-[#1f6963] dark:text-white',
  'bg-[#2f8a83] text-white dark:bg-[#4fada5] dark:text-[#081110]',
  'bg-[#0b5d5a] text-white dark:bg-[#a3d3cd] dark:text-[#081110]',
] as const;
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const monthName = (date: string) => new Date(`${date}T00:00:00Z`).toLocaleDateString('en-GB', { month: 'long', timeZone: 'UTC' });

/** The month as a calendar: the darker the day, the more it sold. */
export function MonthCalendar({ days, today, money, loading }: { days: DaySales[]; today: string; money: (n: number) => string; loading: boolean }) {
  const [picked, setPicked] = useState<string | null>(null);
  const c = monthCalendar(days, today);
  const sold = c.cells.filter((d) => (d.sales ?? 0) > 0);
  const best = sold.reduce<(typeof sold)[number] | null>((b, d) => (d.sales! > (b?.sales ?? 0) ? d : b), null);
  const shown = c.cells.find((d) => d.date === picked) ?? best;

  return (
    <Panel
      title={`${monthName(today)}, day by day`}
      note={loading ? 'Loading' : `${money(sumOfDays(days, today))} in ${sold.length} ${sold.length === 1 ? 'day' : 'days'}`}
    >
      {loading ? (
        <Skeleton className="h-[290px] w-full" />
      ) : (
        <>
          <div aria-hidden className="grid grid-cols-7 gap-1 pb-1 text-center text-[11px] text-muted-foreground">
            {WEEKDAYS.map((d) => <span key={d}>{d}</span>)}
          </div>
          <div className="grid grid-cols-7 gap-1">
            {Array.from({ length: c.blanks }, (_, i) => <span key={`b${i}`} />)}
            {c.cells.map((d) =>
              d.sales === null ? (
                <span key={d.date} aria-hidden className="grid h-11 place-items-center rounded-lg border border-dashed text-xs text-muted-foreground">
                  {d.day}
                </span>
              ) : (
                <button
                  key={d.date}
                  type="button"
                  aria-label={`${dayLabel(d.date)}, ${d.sales > 0 ? money(d.sales) : 'no sales'}${d.date === today ? ', today' : ''}`}
                  onMouseEnter={() => setPicked(d.date)}
                  onMouseLeave={() => setPicked(null)}
                  onFocus={() => setPicked(d.date)}
                  onBlur={() => setPicked(null)}
                  onClick={() => setPicked(d.date)}
                  className={cn(
                    'flex h-11 flex-col items-center justify-center rounded-lg text-xs leading-4 font-semibold tabular-nums outline-none focus-visible:ring-2 focus-visible:ring-ring',
                    d.level === null ? 'border bg-card text-muted-foreground' : STEPS[d.level],
                    d.date === today && 'shadow-[inset_0_0_0_3px_#d8b26a]',
                  )}
                >
                  {d.day}
                  {d.sales > 0 && <span className="text-[10px] leading-3 font-normal max-sm:hidden">{compactShort(d.sales)}</span>}
                </button>
              ),
            )}
          </div>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
            <p aria-live="polite" className="min-h-4">
              {shown ? (
                <>
                  {picked ? '' : 'Best day: '}
                  <span className="font-medium text-foreground">{dayLabel(shown.date)}</span> · {shown.sales ? money(shown.sales) : 'no sales'}
                </>
              ) : (
                'No sales yet this month.'
              )}
            </p>
            {sold.length > 1 && (
              <p className="flex items-center gap-1.5 tabular-nums">
                {compactShort(c.low)}
                <span aria-hidden className="flex gap-0.5">
                  {STEPS.map((s) => <span key={s} className={cn('h-2.5 w-4 rounded-[3px]', s)} />)}
                </span>
                {compactShort(c.high)}
              </p>
            )}
          </div>
        </>
      )}
    </Panel>
  );
}

/** Seven days: sales up from the line, expenses down, both on one scale. */
export function SalesAndExpenses({
  days,
  expenses,
  today,
  money,
  loading,
  failed,
  retrying,
  onRetry,
}: {
  days: DaySales[];
  expenses: ExpenseLine[];
  today: string;
  money: (n: number) => string;
  loading: boolean;
  failed: boolean;
  retrying: boolean;
  onRetry: () => void;
}) {
  const [picked, setPicked] = useState<string | null>(null);
  if (failed) return <SectionError what="sales and expenses" onRetry={onRetry} retrying={retrying} />;
  const rows = salesAndExpenses(days, expenses, today);
  const up = Math.max(0, ...rows.map((r) => r.sales));
  const down = Math.max(0, ...rows.map((r) => r.expenses));
  const all = up + down;
  const sales = rows.reduce((n, r) => n + r.sales, 0);
  const spent = rows.reduce((n, r) => n + r.expenses, 0);
  const shown = rows.find((r) => r.date === picked) ?? null;

  return (
    <Panel
      title="Sales and expenses"
      note="Last 7 days"
      aside={
        <ul className="flex gap-4 pt-1 text-xs text-muted-foreground">
          <li className="flex items-center gap-1.5"><Swatch className="bg-[#3a9a92]" />Sales</li>
          <li className="flex items-center gap-1.5"><Swatch className="bg-[#b98a2f]" />Expenses</li>
        </ul>
      }
    >
      {loading ? (
        <Skeleton className="h-[290px] w-full" />
      ) : all === 0 ? (
        <PanelEmpty>No sales or expenses in the last 7 days.</PanelEmpty>
      ) : (
        <>
          <div role="group" aria-label="Sales and expenses, last 7 days" className="grid h-[270px] grid-cols-7">
            {rows.map((r) => (
              <button
                key={r.date}
                type="button"
                aria-label={`${r.title}, sales ${money(r.sales)}, expenses ${money(r.expenses)}`}
                onMouseEnter={() => setPicked(r.date)}
                onMouseLeave={() => setPicked(null)}
                onFocus={() => setPicked(r.date)}
                onBlur={() => setPicked(null)}
                onClick={() => setPicked(r.date)}
                className={cn(
                  'flex min-w-0 flex-col rounded-lg pt-5 pb-1 outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring',
                  r.date === today && 'bg-[#e4f1ef] dark:bg-[#17322f]',
                )}
              >
                <span className="relative min-h-0 w-full flex-1">
                  {/* The line both stand on, at the same height in every column. */}
                  <span aria-hidden className="absolute inset-x-0 h-px bg-[#8fa09e]" style={{ top: `calc(18px + (100% - 36px) * ${up / all})` }} />
                  <span
                    aria-hidden
                    className={cn('absolute left-1/2 w-6 max-w-[70%] -translate-x-1/2 rounded-t-md', r.date === today ? 'bg-linear-to-b from-[#12807a] to-[#084f4c] dark:from-[#a3d3cd] dark:to-[#5db9b0]' : 'bg-[#3a9a92]')}
                    style={{ bottom: `calc(18px + (100% - 36px) * ${down / all})`, height: `calc((100% - 36px) * ${r.sales / all})`, minHeight: r.sales > 0 ? 2 : 0 }}
                  />
                  <span
                    aria-hidden
                    className="absolute left-1/2 w-6 max-w-[70%] -translate-x-1/2 rounded-b-md bg-[#b98a2f]"
                    style={{ top: `calc(20px + (100% - 36px) * ${up / all})`, height: `calc((100% - 36px) * ${r.expenses / all})`, minHeight: r.expenses > 0 ? 2 : 0 }}
                  />
                  {r.sales > 0 && (
                    <span aria-hidden className="absolute inset-x-0 text-center text-[11px] leading-4 font-semibold tabular-nums" style={{ bottom: `calc(20px + (100% - 36px) * ${(down + r.sales) / all})` }}>
                      {compactShort(r.sales)}
                    </span>
                  )}
                  {r.expenses > 0 && (
                    <span aria-hidden className="absolute inset-x-0 text-center text-[11px] leading-4 text-muted-foreground tabular-nums" style={{ top: `calc(22px + (100% - 36px) * ${(up + r.expenses) / all})` }}>
                      {compactShort(r.expenses)}
                    </span>
                  )}
                </span>
                <span aria-hidden className={cn('mt-1 text-center text-[11px]', r.date === today ? 'font-semibold' : 'text-muted-foreground')}>
                  {r.date === today ? 'Today' : r.label}
                </span>
              </button>
            ))}
          </div>
          <p aria-live="polite" className="mt-2 min-h-5 text-[13px] text-muted-foreground tabular-nums">
            {shown ? <span className="font-medium text-foreground">{shown.title}</span> : 'All 7 days'} · sales {money(shown?.sales ?? sales)} · expenses {money(shown?.expenses ?? spent)}
          </p>
        </>
      )}
    </Panel>
  );
}

/** A method keeps its colour whatever its place in the list. */
const PAY_COLOR: Record<string, string> = {
  cash: 'bg-[#0b5d5a] dark:bg-[#4fada5]',
  easypaisa: 'bg-[#3a9a92] dark:bg-[#cfe9e6]',
  bank_account: 'bg-[#a3d3cd] dark:bg-[#257a73]',
  foodpanda: 'bg-[#d8b26a]',
};
const payColor = (method: string) => PAY_COLOR[method] ?? 'bg-chart-5';

/** 100 squares, each one per cent of the money taken. */
export function PaymentSquares({ methods, note, money, loading }: { methods: SalesAnalyticsPaymentMethod[]; note: string; money: (n: number) => string; loading: boolean }) {
  const taken = methods.filter((m) => m.total > 0);
  const total = taken.reduce((n, m) => n + m.total, 0);
  const counts = squares(taken.map((m) => m.total));
  const cells = taken.flatMap((m, i) => Array.from({ length: counts[i]! }, () => m.method));
  const name = (m: string) => PAYMENT_METHOD_LABELS[m] ?? m;

  return (
    <Panel title="Payment methods" note={loading || total === 0 ? note : `${note} · each square is 1%`}>
      {loading ? (
        <Skeleton className="h-44 w-full" />
      ) : total === 0 ? (
        <PanelEmpty>No payments yet.</PanelEmpty>
      ) : (
        <>
          <div role="img" aria-label={taken.map((m) => `${name(m.method)} ${pctText((m.total / total) * 100)}`).join(', ')} className="grid grid-cols-20 gap-[3px]">
            {cells.map((m, i) => <span key={i} className={cn('aspect-square rounded-[3px]', payColor(m))} />)}
          </div>
          <ul className="mt-3 divide-y">
            {taken.map((m) => (
              <li key={m.method} className="flex items-center gap-2.5 py-2 text-[13px] last:pb-0">
                <span aria-hidden className={cn('size-2.5 shrink-0 rounded-[3px]', payColor(m.method))} />
                <span className="min-w-0 flex-1 truncate font-medium">{name(m.method)}</span>
                <span className="text-muted-foreground tabular-nums">{pctText((m.total / total) * 100)}</span>
                <span className="min-w-20 text-right font-semibold tabular-nums">{money(m.total)}</span>
              </li>
            ))}
          </ul>
        </>
      )}
    </Panel>
  );
}

/** Expenses as a share of the same days' sales, and what they went on. */
export function ExpenseHalfRing({
  groups,
  sales,
  note,
  money,
  loading,
  failed,
  retrying,
  onRetry,
}: {
  groups: { name: string; amount: number }[];
  sales: number;
  note: string;
  money: (n: number) => string;
  loading: boolean;
  failed: boolean;
  retrying: boolean;
  onRetry: () => void;
}) {
  if (failed) return <SectionError what="expenses" onRetry={onRetry} retrying={retrying} />;
  const total = groups.reduce((n, g) => n + g.amount, 0);
  const pct = share(total, sales);
  const arc = 'M12,84 A72,72 0 0 1 156,84';
  return (
    <Panel title="Expenses" note={note}>
      {loading ? (
        <Skeleton className="h-44 w-full" />
      ) : total === 0 ? (
        <PanelEmpty>No expenses yet.</PanelEmpty>
      ) : (
        <>
          <div className="relative mx-auto w-[190px]">
            <svg viewBox="0 0 168 92" role="img" aria-label={pct === null ? `Expenses ${money(total)}, no sales to compare with` : `Expenses are ${pctText(pct)} of sales`} className="w-full">
              <path d={arc} fill="none" strokeWidth="14" strokeLinecap="round" pathLength="100" className="stroke-[#e4f1ef] dark:stroke-[#17322f]" />
              {pct !== null && <path d={arc} fill="none" stroke="#b98a2f" strokeWidth="14" strokeLinecap="round" pathLength="100" strokeDasharray={`${Math.min(100, pct)} 200`} />}
            </svg>
            <div className="absolute inset-x-0 bottom-0 text-center">
              <p className="text-2xl leading-7 font-semibold tracking-[-0.02em] tabular-nums">{pct === null ? '—' : pctText(pct)}</p>
              <p className="text-xs text-muted-foreground">of sales</p>
            </div>
          </div>
          <ul className="mt-3 divide-y">
            <li className="flex justify-between gap-3 py-2 text-[13px] font-semibold tabular-nums"><span>All expenses</span><span>{money(total)}</span></li>
            {groups.map((g) => (
              <li key={g.name} className="flex justify-between gap-3 py-2 text-[13px] last:pb-0">
                <span className="min-w-0 truncate">{g.name}</span>
                <span className="font-medium tabular-nums">{money(g.amount)}</span>
              </li>
            ))}
          </ul>
        </>
      )}
    </Panel>
  );
}

/** Best sellers: a thin bar ending in a dot, the first one darkest. */
export function BestSellers({ products, note, money, loading, className }: { products: SalesAnalyticsProduct[]; note: string; money: (n: number) => string; loading: boolean; className?: string }) {
  const max = Math.max(0, ...products.map((p) => p.sales));
  return (
    <Panel title="Top selling products" note={note} className={className}>
      {loading ? (
        <Skeleton className="h-44 w-full" />
      ) : products.length === 0 ? (
        <PanelEmpty>Nothing sold yet.</PanelEmpty>
      ) : (
        <ul className="space-y-3">
          {products.map((p, i) => (
            <li key={p.productId || p.productName}>
              <div className="flex items-baseline justify-between gap-3 text-[13px]">
                <span className="min-w-0 truncate font-medium" title={p.productName}>{p.productName}</span>
                <span className="shrink-0 font-semibold tabular-nums">{money(p.sales)}</span>
              </div>
              <div aria-hidden className="relative mt-2 h-3">
                <div className={cn('absolute top-[5px] left-0 h-0.5 rounded-full', i === 0 ? 'bg-chart-1' : 'bg-chart-3')} style={{ width: `calc((100% - 12px) * ${barPct(p.sales, max) / 100})` }} />
                <div className={cn('absolute top-0 size-3 rounded-full', i === 0 ? 'bg-chart-1' : 'bg-chart-3')} style={{ left: `calc((100% - 12px) * ${barPct(p.sales, max) / 100})` }} />
              </div>
              <p className="mt-0.5 text-xs text-muted-foreground tabular-nums">{p.qty.toLocaleString()} sold</p>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

const LOW_SHOWN = 8;

/**
 * Products under the limit the server itself warns at (`LOW_STOCK_THRESHOLD`),
 * fewest first. A product the shop neither held nor received today is not low.
 */
export function LowStock({ token }: { token: string }) {
  const q = useStockRows(token);
  const low = (q.data ?? [])
    .filter((r) => r.isActive && (r.opening > 0 || r.newQty > 0 || r.balance > 0) && r.balance < LOW_STOCK_THRESHOLD)
    .sort((a, b) => a.balance - b.balance);

  if (q.isError && !q.data) return <SectionError what="stock" onRetry={() => q.refetch()} retrying={q.isFetching} />;
  return (
    <Panel
      title="Low stock"
      note={q.isPending ? 'Pieces left today' : low.length === 0 ? `Every product has ${LOW_STOCK_THRESHOLD} or more left` : `${low.length} ${low.length === 1 ? 'product has' : 'products have'} fewer than ${LOW_STOCK_THRESHOLD} left`}
      aside={
        <Link href={ROUTES.BRANCH_STOCK} className="rounded text-[13px] font-semibold text-primary hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none max-md:py-2">
          {low.length > LOW_SHOWN ? `All ${low.length}` : 'All stock'}
        </Link>
      }
      bodyClassName={!q.isPending && low.length === 0 ? 'p-0 pb-4' : undefined}
    >
      {q.isPending ? (
        <Skeleton className="h-16 w-full" />
      ) : (
        <ul className="grid gap-x-6 gap-y-4 sm:grid-cols-2 xl:grid-cols-4">
          {low.slice(0, LOW_SHOWN).map((r) => (
            <li key={r.productId} className="min-w-0">
              <div className="flex items-baseline justify-between gap-3 text-[13px]">
                <span className="min-w-0 truncate font-medium" title={r.productName}>{r.productName}</span>
                <span className="shrink-0 font-semibold tabular-nums">{r.balance <= 0 ? 'None left' : `${r.balance.toLocaleString()} left`}</span>
              </div>
              <div aria-hidden className="mt-1.5 h-2.5 overflow-hidden rounded-full bg-muted">
                <div className={cn('h-full rounded-full', r.balance <= LOW_STOCK_THRESHOLD / 2 ? 'bg-[#b98a2f]' : 'bg-chart-3')} style={{ width: `${barPct(r.balance, LOW_STOCK_THRESHOLD)}%` }} />
              </div>
              <p className="mt-1 text-xs text-muted-foreground tabular-nums">
                {(LOW_STOCK_THRESHOLD - Math.max(0, r.balance)).toLocaleString()} below the limit of {LOW_STOCK_THRESHOLD}
              </p>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}
