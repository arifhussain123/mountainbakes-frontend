'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { createColumnHelper } from '@tanstack/react-table';
import { useRouter } from 'next/navigation';
import { ArrowRight, BarChart3, Boxes, PackageCheck, PackagePlus, ScrollText, Search, TrendingDown, type LucideIcon } from 'lucide-react';
import type { StoreDashboard, StoreStockRow } from '@mb/shared';
import { DataTable } from '@/components/shared/DataTable';
import { EmptyState } from '@/components/shared/EmptyState';
import { Skeleton } from '@/components/ui/skeleton';
import { useStoreDashboard, useStoreReceipts, useStoreStock } from '@/lib/store';
import { cn } from '@/lib/utils';
import { ROUTES } from '@/utils/routes';
import { canOpenStorePage } from '@/utils/storeAccess';
import {
  Card, DateRange, ErrorBlock, FilterSelect, Pill, Segmented, StorePage,
  fd, linkBtn, num, plural, presetRange, qty, rs, titleCase, useStoreSession, type RangePreset, type Tone,
} from './parts';

/**
 * Store Dashboard (Figma: "1 · Dashboard" / "4 · Phone Home"). The day's main
 * jobs as large buttons, what needs attention, today's figures and the latest
 * receipts; below them a range section with stock movement, consumption by item
 * and item-wise balance. Values are batch cost and never reach Finance.
 */

type Tab = 'move' | 'cons' | 'bal';
type Period = 'day' | 'week' | 'month';
type Consumption = StoreDashboard['consumption'][number];

const ledgerHref = (id: string) => `${ROUTES.STORE_LEDGER}?item=${id}`;
const signedRs = (v: number) => (v ? `${v > 0 ? '+' : ''}${rs(v)}` : '—');
const signedNum = (v: number) => (v ? `${v > 0 ? '+' : '−'}${num(Math.abs(v))}` : '—');

function periodLabel(k: string, period: Period): string {
  if (period === 'month') {
    const d = new Date(`${k.slice(0, 7)}-01T00:00:00Z`);
    return Number.isNaN(d.getTime()) ? k : d.toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });
  }
  return period === 'week' ? `Week of ${fd(k)}` : fd(k);
}

const consCol = createColumnHelper<Consumption>();
const balCol = createColumnHelper<StoreStockRow>();

function ItemLink({ id, name, sub }: { id: string; name: string; sub: string }) {
  return (
    <div className="min-w-[140px]">
      <Link href={ledgerHref(id)} className="font-semibold text-foreground hover:text-primary hover:underline">{name}</Link>
      <div className="font-mono text-[11.5px] text-muted-foreground">{sub}</div>
    </div>
  );
}

export function StoreDashboardPage() {
  const session = useStoreSession();
  const { token, can, today, role } = session;

  const [tab, setTab] = useState<Tab>('move');
  const [period, setPeriod] = useState<Period>('day');
  const [q, setQ] = useState('');
  const [range, setRange] = useState<{ from: string; to: string; preset: RangePreset } | null>(null);
  const r = range ?? { ...(presetRange('month', today) ?? { from: '', to: '' }), preset: 'month' as RangePreset };

  // The KPI tiles and the two attention cards are "today" and must not blink
  // while the range below changes, so they read their own (today-only) call.
  const todayQ = useStoreDashboard(token, today, today, 'day');
  const rangeQ = useStoreDashboard(token, r.from, r.to, period);
  const stockQ = useStoreStock(token, tab === 'bal' ? r.from : '', r.to);

  const open = (href: string) => (canOpenStorePage(role, href) ? href : undefined);
  const d = todayQ.data;

  const term = q.trim().toLowerCase();
  const consumption = useMemo(
    () => (rangeQ.data?.consumption ?? []).filter((c) => !term || `${c.name} ${c.itemNo}`.toLowerCase().includes(term)),
    [rangeQ.data, term],
  );
  const balance = useMemo(
    () => (stockQ.data?.rows ?? []).filter((s) => !term || `${s.name} ${s.itemNo} ${s.itemCode}`.toLowerCase().includes(term)),
    [stockQ.data, term],
  );

  const consColumns = useMemo(() => [
    consCol.accessor('name', {
      header: 'Item',
      meta: { mobile: 'title' },
      cell: (c) => <ItemLink id={c.row.original.id} name={c.getValue()} sub={c.row.original.itemNo} />,
    }),
    consCol.accessor('qty', {
      header: 'Issued',
      meta: { align: 'center', mobile: 'figure' },
      cell: (c) => <span className="whitespace-nowrap font-bold tabular-nums">{qty(c.getValue(), c.row.original.baseUnit)}</span>,
    }),
    consCol.accessor('days', { header: 'Issue days', meta: { align: 'center', mobile: 'figure' }, cell: (c) => <span className="tabular-nums">{c.getValue()}</span> }),
    consCol.accessor((x) => (x.days ? x.qty / x.days : 0), {
      id: 'avg',
      header: 'Avg per issue day',
      meta: { align: 'center', mobile: 'figure' },
      cell: (c) => <span className="whitespace-nowrap tabular-nums">{qty(c.getValue(), c.row.original.baseUnit)}</span>,
    }),
    consCol.accessor('lastIssued', { header: 'Last issued', cell: (c) => <span className="whitespace-nowrap">{fd(c.getValue())}</span> }),
    consCol.accessor('value', { header: 'Value', meta: { align: 'center', mobile: 'figure' }, cell: (c) => <span className="whitespace-nowrap tabular-nums">{rs(c.getValue())}</span> }),
  ], []);

  const balColumns = useMemo(() => [
    balCol.accessor('name', {
      header: 'Item',
      meta: { mobile: 'title' },
      cell: (c) => <ItemLink id={c.row.original.id} name={c.getValue()} sub={`${c.row.original.itemNo} · ${c.row.original.baseUnit}`} />,
    }),
    balCol.accessor('opening', { header: 'Opening', meta: { align: 'center', mobile: 'figure' }, cell: (c) => <span className="tabular-nums">{num(c.getValue())}</span> }),
    balCol.accessor('received', {
      header: 'Received',
      meta: { align: 'center', mobile: 'figure' },
      cell: (c) => <span className="tabular-nums text-emerald-700 dark:text-emerald-400">{num(c.getValue())}</span>,
    }),
    balCol.accessor('issued', { header: 'Issued', meta: { align: 'center', mobile: 'figure' }, cell: (c) => <span className="tabular-nums">{num(c.getValue())}</span> }),
    balCol.accessor((x) => x.adjusted + x.returned, {
      id: 'adjusted',
      header: 'Adjusted',
      meta: { align: 'center', mobile: 'figure' },
      cell: (c) => <span className="tabular-nums">{signedNum(c.getValue())}</span>,
    }),
    balCol.accessor('closing', {
      header: 'Closing',
      meta: { align: 'center', mobile: 'figure' },
      cell: (c) => {
        const x = c.row.original;
        const low = x.status === 'active' && x.closing <= x.minStock;
        return <span className={cn('font-extrabold tabular-nums', low && 'text-red-700 dark:text-red-400')}>{num(c.getValue())}</span>;
      },
    }),
    balCol.accessor('stockValue', { header: 'Value', meta: { align: 'center', mobile: 'figure' }, cell: (c) => <span className="whitespace-nowrap tabular-nums">{rs(c.getValue())}</span> }),
  ], []);

  const rangeText = r.from === r.to ? fd(r.from) : `${fd(r.from)} – ${fd(r.to)}`;

  const jobs: Job[] = [
    ...(can('receive') ? [{ icon: PackagePlus, title: 'Receive stock', sub: 'A delivery has arrived', href: ROUTES.STORE_RECEIVING }] : []),
    ...(can('demand.review') ? [{
      icon: PackageCheck, title: 'Approve & issue', href: ROUTES.STORE_APPROVAL,
      sub: d ? (d.pending.demands ? `${plural(d.pending.demands, 'demand')} waiting` : 'No demand is waiting') : 'Production demand',
    }] : []),
    { icon: Boxes, title: 'Check stock', sub: 'See what is in the store', href: ROUTES.STORE_STOCK },
    { icon: ScrollText, title: 'Stock ledger', sub: 'What came in and went out', href: ROUTES.STORE_LEDGER },
    { icon: BarChart3, title: 'Reports', sub: 'Print or download', href: ROUTES.STORE_REPORTS },
  ].slice(0, 3);

  return (
    <StorePage
      session={session}
      title="What do you want to do?"
      subtitle={longDate(today)}
      needs="reports"
      actions={<ItemSearch />}
    >
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 md:gap-4">
        {jobs.map((j, i) => <JobTile key={j.href} job={j} main={i === 0} />)}
        <JobTile className="md:hidden" job={{ icon: Search, title: 'Find an item', sub: 'Name or code', href: ROUTES.STORE_ITEMS }} />
      </div>

      {todayQ.isError ? (
        <ErrorBlock error={todayQ.error} onRetry={() => void todayQ.refetch()} />
      ) : (
        <div className="grid items-start gap-4 min-[1100px]:grid-cols-[minmax(0,1fr)_340px] min-[1100px]:gap-5">
          {d ? <Attention d={d} today={today} open={open} canReceive={can('receive')} /> : <Skeleton className="h-80 rounded-2xl" />}
          <div className="grid gap-4 min-[700px]:grid-cols-2 min-[1100px]:grid-cols-1 min-[1100px]:gap-5">
            {d ? <Today d={d} /> : <Skeleton className="h-52 rounded-2xl" />}
            <LatestReceipts token={token} href={can('receive') ? ROUTES.STORE_RECEIVING : undefined} />
          </div>
        </div>
      )}

      {/* ── Range section ─────────────────────────────────────────────── */}
      <Card className="overflow-hidden">
        <div className="px-5 pt-5">
          <h2 className="text-xl font-bold">Stock over time</h2>
          <p className="text-sm text-muted-foreground">
            {rangeText}
            {rangeQ.data ? ` · ${rangeQ.data.rejected.lines ? `${plural(rangeQ.data.rejected.lines, 'demand line')} rejected` : 'no demand rejected'}` : ''}
          </p>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-border px-5 py-4">
          <Segmented<Tab>
            value={tab}
            onChange={setTab}
            options={[
              { value: 'move', label: 'Stock movement' },
              { value: 'cons', label: 'Consumption by item' },
              { value: 'bal', label: 'Item-wise balance' },
            ]}
          />
          <div className="flex flex-wrap items-center gap-2">
            <DateRange today={today} from={r.from} to={r.to} preset={r.preset} onChange={setRange} />
            {tab === 'move' ? (
              <FilterSelect label="Group by" value={period} onChange={(v) => setPeriod(v as Period)}>
                <option value="day">Daily</option>
                <option value="week">Weekly</option>
                <option value="month">Monthly</option>
              </FilterSelect>
            ) : (
              <input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Search item…"
                aria-label="Search item"
                className="h-11 w-full min-w-0 rounded-xl border border-border bg-card px-3.5 text-sm text-foreground sm:w-[180px]"
              />
            )}
          </div>
        </div>

        {tab === 'move' ? (
          rangeQ.isError ? (
            <div className="p-3"><ErrorBlock error={rangeQ.error} onRetry={() => void rangeQ.refetch()} /></div>
          ) : (
            <MovementTable rows={rangeQ.data?.movement} period={period} />
          )
        ) : tab === 'cons' ? (
          rangeQ.isError ? (
            <div className="p-3"><ErrorBlock error={rangeQ.error} onRetry={() => void rangeQ.refetch()} /></div>
          ) : (
            <div className="p-3">
              <DataTable
                columns={consColumns}
                data={consumption}
                loading={rangeQ.isLoading}
                sortable
                toolbar={false}
                pageSize={25}
                empty={
                  <EmptyState
                    icon={TrendingDown}
                    title={term && rangeQ.data?.consumption.length ? 'No item matches this search' : 'Nothing was issued to Production in this range.'}
                    className="border-0"
                  />
                }
              />
            </div>
          )
        ) : stockQ.isError ? (
          <div className="p-3"><ErrorBlock error={stockQ.error} onRetry={() => void stockQ.refetch()} /></div>
        ) : (
          <div className="p-3">
            <DataTable
              columns={balColumns}
              data={balance}
              loading={stockQ.isLoading}
              sortable
              toolbar={false}
              pageSize={25}
              empty={<EmptyState title={term ? 'No item matches this search' : 'No store items yet'} className="border-0" />}
            />
          </div>
        )}
      </Card>
    </StorePage>
  );
}

/** Friday, 25 December 2026 */
function longDate(d: string): string {
  if (!d) return '';
  return new Date(`${d}T00:00:00Z`).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
}

/** Search that opens Store Items already filtered. */
function ItemSearch() {
  const router = useRouter();
  const [q, setQ] = useState('');
  return (
    <form
      role="search"
      className="relative hidden w-[340px] max-w-full md:block"
      onSubmit={(e) => { e.preventDefault(); router.push(`${ROUTES.STORE_ITEMS}${q.trim() ? `?q=${encodeURIComponent(q.trim())}` : ''}`); }}
    >
      <Search aria-hidden className="pointer-events-none absolute left-4 top-1/2 size-5 -translate-y-1/2 text-muted-foreground" />
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find an item by name or code" aria-label="Find an item"
        className="h-12 w-full rounded-xl border border-border bg-card pl-12 pr-4 text-[15px] text-foreground" />
    </form>
  );
}

interface Job { icon: LucideIcon; title: string; sub: string; href: string }

function JobTile({ job, main, className }: { job: Job; main?: boolean; className?: string }) {
  const Icon = job.icon;
  return (
    <Link
      href={job.href}
      className={cn(
        'flex h-32 min-w-0 flex-col justify-between rounded-[18px] border p-4 transition-colors md:h-40 md:p-5',
        main ? 'border-primary bg-primary text-primary-foreground hover:bg-primary/90' : 'border-border bg-card text-foreground hover:border-primary/50',
        className,
      )}
    >
      <span className="flex items-start justify-between">
        <Icon aria-hidden className={cn('size-7 md:size-8', !main && 'text-primary')} />
        <ArrowRight aria-hidden className={cn('hidden size-5 md:block', !main && 'text-muted-foreground')} />
      </span>
      <span className="min-w-0">
        <b className="block truncate text-[17px] leading-tight md:text-xl">{job.title}</b>
        <span className={cn('mt-0.5 block truncate text-[13px] md:text-sm', main ? 'opacity-90' : 'text-muted-foreground')}>{job.sub}</span>
      </span>
    </Link>
  );
}

/** Rows shown before "Show all". */
const FEW = 5;

/** One list of what is waiting: demand first, then finished and low items. */
function Attention({ d, today, open, canReceive }: {
  d: StoreDashboard;
  today: string;
  open: (href: string) => string | undefined;
  canReceive: boolean;
}) {
  const [all, setAll] = useState(false);
  const approval = open(ROUTES.STORE_APPROVAL);
  const oldest = d.waiting.filter((w) => w.status === 'pending_review').map((w) => w.requiredDate).sort()[0];
  const itemLink = (id: string) => (canReceive
    ? { href: `${ROUTES.STORE_RECEIVING}?item=${id}`, action: 'Receive' }
    : { href: ledgerHref(id), action: 'Open' });

  const rows: Array<{ key: string; tone: Tone; tag: string; title: string; sub: string; href?: string; action: string }> = [
    ...(d.pending.demands ? [{
      key: 'pending', tone: 'amber' as const, tag: 'Waiting', title: `${plural(d.pending.demands, 'demand')} from Production`,
      sub: oldest ? (oldest < today ? `Oldest one was needed by ${fd(oldest)}` : `First one is needed by ${fd(oldest)}`) : `${plural(d.pending.lines, 'line')} to decide`,
      href: approval, action: 'Review',
    }] : []),
    ...(d.approved.demands ? [{
      key: 'approved', tone: 'blue' as const, tag: 'Ready', title: `${plural(d.approved.demands, 'demand')} ready to issue`,
      sub: `${plural(d.approved.lines, 'approved line')}, ${rs(d.committedValue)}`, href: approval, action: 'Issue',
    }] : []),
    ...d.outOfStock.map((x) => ({
      key: x.id, tone: 'red' as const, tag: 'Out', title: `${titleCase(x.name)} has finished`, sub: `The low level is ${qty(x.minStock, x.baseUnit)}`, ...itemLink(x.id),
    })),
    ...d.low.map((x) => ({
      key: x.id, tone: 'amber' as const, tag: 'Low', title: `${titleCase(x.name)} is running low`,
      sub: `${qty(x.availableQty, x.baseUnit)} left. The low level is ${qty(x.minStock, x.baseUnit)}`, ...itemLink(x.id),
    })),
  ];
  const shown = all ? rows : rows.slice(0, FEW);

  return (
    <Card className="p-5">
      <h2 className="text-xl font-bold">Needs your attention</h2>
      {rows.length === 0 && <p className="pt-3 text-[15px] text-muted-foreground">Nothing is waiting, and no item is low.</p>}
      <ul className="divide-y divide-border">
        {shown.map((x) => (
          <li key={x.key} className="flex items-center gap-3 py-3.5 sm:gap-4">
            <span className="w-[74px] shrink-0 sm:w-[84px]"><Pill tone={x.tone}>{x.tag}</Pill></span>
            <span className="min-w-0 flex-1">
              <b className="block text-base leading-snug">{x.title}</b>
              <span className="block text-sm text-muted-foreground">{x.sub}</span>
            </span>
            {x.href && <Link href={x.href} aria-label={`${x.action}: ${x.title}`} className={linkBtn('outline', 'shrink-0 max-sm:px-3')}>{x.action}</Link>}
          </li>
        ))}
      </ul>
      {rows.length > FEW && (
        <button type="button" onClick={() => setAll(!all)} className="min-h-11 text-[15px] font-bold text-primary hover:underline">
          {all ? 'Show fewer' : `Show all ${rows.length}`}
        </button>
      )}
    </Card>
  );
}

function Today({ d }: { d: StoreDashboard }) {
  const facts: Array<[string, string]> = [
    ['Received', rs(d.receivedToday.amount)],
    ['Issued to Production', rs(d.issuedToday.value)],
    ['Stock value now', rs(d.stockValue)],
    ['Free after approved demand', rs(d.stockValue - d.committedValue)],
    ['Items in store', `${d.itemsInStock} of ${d.itemsActive}`],
  ];
  return (
    <Card className="p-5">
      <h2 className="text-xl font-bold">Today</h2>
      <dl className="divide-y divide-border">
        {facts.map(([k, v]) => (
          <div key={k} className="flex items-baseline justify-between gap-3 py-3 last:pb-0">
            <dt className="text-[15px] text-muted-foreground">{k}</dt>
            <dd className="whitespace-nowrap text-[17px] font-bold tabular-nums">{v}</dd>
          </div>
        ))}
      </dl>
    </Card>
  );
}

function LatestReceipts({ token, href }: { token: string; href?: string }) {
  const q = useStoreReceipts(token, { limit: 3 });
  const rows = q.data?.rows ?? [];
  return (
    <Card className="p-5">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="text-xl font-bold">Latest receipts</h2>
        {href && <Link href={href} className="text-sm font-bold text-primary hover:underline">Open</Link>}
      </div>
      {q.isError ? (
        <p className="pt-3 text-sm text-muted-foreground">Could not load the receipts.</p>
      ) : q.isLoading ? (
        <Skeleton className="mt-3 h-24" />
      ) : rows.length === 0 ? (
        <p className="pt-3 text-[15px] text-muted-foreground">No receipts yet.</p>
      ) : (
        <ul className="divide-y divide-border">
          {rows.map((r) => (
            <li key={r.id} className="flex items-center justify-between gap-3 py-3 last:pb-0">
              <span className="min-w-0">
                <b className="block truncate text-[15px]">{r.supplierName}</b>
                <span className="text-[13px] text-muted-foreground">{plural(r.lines.length, 'item')}, {fd(r.receiptDate)}</span>
              </span>
              <b className="whitespace-nowrap text-[15px] tabular-nums">{rs(r.totalAmount)}</b>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

function MovementTable({ rows, period }: { rows: StoreDashboard['movement'] | undefined; period: Period }) {
  if (!rows) {
    return (
      <div className="flex flex-col gap-2 p-3.5">
        {Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-10 w-full" />)}
      </div>
    );
  }
  const max = Math.max(1, ...rows.map((m) => Math.max(m.received, m.issued)));
  const tot = rows.reduce((a, m) => ({ rec: a.rec + m.received, iss: a.iss + m.issued, adj: a.adj + m.adjusted }), { rec: 0, iss: 0, adj: 0 });
  const th = 'px-3.5 py-2.5 text-[13px] font-semibold text-muted-foreground whitespace-nowrap';
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[640px] border-collapse text-[13.5px]">
        <thead>
          <tr>
            <th className={cn(th, 'text-left')}>Period</th>
            <th className={cn(th, 'text-left')}>Received</th>
            <th className={cn(th, 'text-left')}>Issued to Production</th>
            <th className={cn(th, 'text-center')}>Adjustments</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((m) => (
            <tr key={m.k} className="border-t border-border/70">
              <td className="whitespace-nowrap px-3.5 py-2.5 font-semibold">{periodLabel(m.k, period)}</td>
              <td className="min-w-[200px] px-3.5 py-2.5"><Bar v={m.received} n={m.receivedLines} max={max} color="bg-emerald-600" /></td>
              <td className="min-w-[200px] px-3.5 py-2.5"><Bar v={m.issued} n={m.issuedLines} max={max} color="bg-primary" /></td>
              <td className="whitespace-nowrap px-3.5 py-2.5 text-center tabular-nums">{signedRs(m.adjusted)}</td>
            </tr>
          ))}
          {!rows.length && (
            <tr>
              <td colSpan={4} className="px-3.5 py-7 text-center text-muted-foreground">No stock movement in this date range.</td>
            </tr>
          )}
          <tr className="border-t-2 border-border bg-muted/50">
            <td className="px-3.5 py-2.5 text-[13px] font-bold text-muted-foreground">Total</td>
            <td className="px-3.5 py-2.5 font-extrabold tabular-nums">{rs(tot.rec)}</td>
            <td className="px-3.5 py-2.5 font-extrabold tabular-nums">{rs(tot.iss)}</td>
            <td className="px-3.5 py-2.5 text-center font-extrabold tabular-nums">{signedRs(tot.adj)}</td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}

/** Amount + line count over a thin bar proportional to the busiest period. */
function Bar({ v, n, max, color }: { v: number; n: number; max: number; color: string }) {
  return (
    <>
      <div className="flex justify-between gap-2 tabular-nums">
        <b>{rs(v)}</b>
        <span className="text-xs text-muted-foreground">{plural(n, 'line')}</span>
      </div>
      <div className="mt-1 h-1.5 rounded-full bg-muted">
        <div className={cn('h-1.5 rounded-full', color)} style={{ width: `${(Math.max(0, v) / max) * 100}%` }} />
      </div>
    </>
  );
}
