'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { createColumnHelper } from '@tanstack/react-table';
import { TrendingDown } from 'lucide-react';
import type { StoreDashboard, StoreStockRow } from '@mb/shared';
import { DataTable } from '@/components/shared/DataTable';
import { EmptyState } from '@/components/shared/EmptyState';
import { Skeleton } from '@/components/ui/skeleton';
import { useStoreDashboard, useStoreStock } from '@/lib/store';
import { cn } from '@/lib/utils';
import { ROUTES } from '@/utils/routes';
import {
  Card, DateRange, ErrorBlock, FilterSelect, Segmented, fd, num, plural, presetRange, qty, rs, type RangePreset,
} from './parts';

/** Stock movement, consumption by item and item-wise balance over a date range. */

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

export function StoreOverTime({ token, today }: { token: string; today: string }) {
  const [tab, setTab] = useState<Tab>('move');
  const [period, setPeriod] = useState<Period>('day');
  const [q, setQ] = useState('');
  const [range, setRange] = useState<{ from: string; to: string; preset: RangePreset } | null>(null);
  const r = range ?? { ...(presetRange('month', today) ?? { from: '', to: '' }), preset: 'month' as RangePreset };
  const rangeQ = useStoreDashboard(token, r.from, r.to, period);
  const stockQ = useStoreStock(token, tab === 'bal' ? r.from : '', r.to);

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

  return (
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
