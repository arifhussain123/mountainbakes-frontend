'use client';

import { useMemo, useState } from 'react';
import { createColumnHelper } from '@tanstack/react-table';
import { Package } from 'lucide-react';
import type { StoreStockRow } from '@mb/shared';
import { DataTable } from '@/components/shared/DataTable';
import { EmptyState } from '@/components/shared/EmptyState';
import { useStoreStock } from '@/lib/store';
import { cn } from '@/lib/utils';
import { DateRange, ErrorBlock, FilterSelect, Pill, inputCls, num, plural, qty, stockTone, titleCase, type RangePreset } from './parts';

/**
 * Stock Ledger, all items: one line per item with what it opened at, what came
 * in, what went out and what was left at the end of the range. Opening one
 * shows its every movement.
 */

type Range = { from: string; to: string; preset: RangePreset };

const col = createColumnHelper<StoreStockRow>();
const signed = (n: number) => (n > 0 ? `+${num(n)}` : num(n));
const figure = (n: number, tone?: string) => <span className={cn('tabular-nums', n ? tone : 'text-muted-foreground')}>{num(n)}</span>;

export function StoreLedgerAllItems({ token, today, range, onRange, onOpen }: {
  token: string;
  today: string;
  range: Range;
  onRange: (r: Range) => void;
  onOpen: (id: string) => void;
}) {
  const stockQ = useStoreStock(token, range.from, range.to);
  const [q, setQ] = useState('');
  const [cat, setCat] = useState('');

  const all = useMemo(() => stockQ.data?.rows ?? [], [stockQ.data]);
  const categories = useMemo(() => [...new Set(all.map((x) => x.category))].sort((a, b) => a.localeCompare(b)), [all]);
  const rows = useMemo(() => {
    const term = q.trim().toLowerCase();
    return all.filter((x) => (!term || `${x.name} ${x.itemNo} ${x.itemCode}`.toLowerCase().includes(term)) && (!cat || x.category === cat));
  }, [all, q, cat]);

  const columns = useMemo(() => [
    col.accessor('name', {
      header: 'Item',
      meta: { mobile: 'title' },
      cell: (c) => (
        <button type="button" onClick={() => onOpen(c.row.original.id)}
          className="text-left font-semibold hover:text-primary hover:underline max-md:min-h-8">
          {titleCase(c.getValue())}
        </button>
      ),
    }),
    col.accessor('itemNo', { header: 'Item ID', meta: { mobile: 'subtitle' }, cell: (c) => <span className="whitespace-nowrap font-mono text-xs">{c.getValue()}</span> }),
    col.accessor('category', { header: 'Category' }),
    col.accessor('opening', { header: 'Opening', meta: { align: 'center', mobile: 'figure' }, cell: (c) => figure(c.getValue()) }),
    col.accessor('received', { header: 'Received', meta: { align: 'center', mobile: 'figure' }, cell: (c) => figure(c.getValue(), 'text-emerald-700 dark:text-emerald-400') }),
    col.accessor('issued', { header: 'Issued', meta: { align: 'center', mobile: 'figure' }, cell: (c) => figure(c.getValue(), 'text-red-700 dark:text-red-400') }),
    col.accessor('returned', { header: 'Returned', meta: { align: 'center' }, cell: (c) => figure(c.getValue()) }),
    col.accessor('adjusted', { header: 'Adjusted', meta: { align: 'center' }, cell: (c) => <span className={cn('tabular-nums', !c.getValue() && 'text-muted-foreground')}>{signed(c.getValue())}</span> }),
    col.accessor('closing', {
      header: 'Balance',
      meta: { align: 'center', mobile: 'figure' },
      cell: (c) => <span className="whitespace-nowrap font-extrabold tabular-nums">{qty(c.getValue(), c.row.original.baseUnit)}</span>,
    }),
    col.accessor((x) => stockTone(x.status, x.availableQty, x.minStock).label, {
      id: 'status',
      header: 'Status now',
      meta: { mobile: 'badge' },
      cell: (c) => {
        const t = stockTone(c.row.original.status, c.row.original.availableQty, c.row.original.minStock);
        return <Pill tone={t.tone}>{t.label}</Pill>;
      },
    }),
  ], [onOpen]);

  return (
    <div className="flex min-w-0 flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search item, code or ID…" aria-label="Search" className={cn(inputCls(), 'sm:max-w-xs')} />
        <FilterSelect label="Category" value={cat} onChange={setCat}>
          <option value="">All categories</option>
          {categories.map((c) => <option key={c} value={c}>{c}</option>)}
        </FilterSelect>
        <DateRange today={today} from={range.from} to={range.to} preset={range.preset} onChange={onRange} />
        {stockQ.data ? <span className="ml-auto text-[13px] text-muted-foreground">{plural(rows.length, 'item')}</span> : null}
      </div>
      {stockQ.isError ? (
        <ErrorBlock error={stockQ.error} onRetry={() => void stockQ.refetch()} />
      ) : (
        <DataTable
          columns={columns}
          data={rows}
          loading={stockQ.isLoading || !range.from}
          sortable
          toolbar={false}
          onRowClick={(x) => onOpen(x.id)}
          pageSize={50}
          empty={
            <EmptyState
              icon={Package}
              title={all.length ? 'No items match these filters' : 'No dry items yet'}
              description={all.length ? 'Clear a filter to see more.' : 'Add items in Store Items, then receive stock.'}
            />
          }
        />
      )}
      <span className="text-[12.5px] text-muted-foreground">Balance = Opening + Received + Returned − Issued ± Adjusted. Open an item to see its every movement.</span>
    </div>
  );
}
