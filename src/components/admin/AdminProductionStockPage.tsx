'use client';

import { useMemo, useState } from 'react';
import { createColumnHelper } from '@tanstack/react-table';
import { History, Pencil, Plus, RotateCcw, Search, SlidersHorizontal } from 'lucide-react';
import { businessDateStr, type AdminProductionStockRow, type ProductionStockStatus } from '@mb/shared';
import { useAuth } from '@/hooks/useAuth';
import { useAdminProductionStock } from '@/lib/queries';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { DataTable } from '@/components/shared/DataTable';
import { EmptyState } from '@/components/shared/EmptyState';
import { ProductStockDetail } from '@/components/production/ProductStockDetail';
import { Kpi } from '@/components/store/parts';
import { cn } from '@/lib/utils';
import { formatDateTime } from '@/utils/date';
import { AddProductionStockModal } from './AddProductionStockModal';
import { EditProductionStockModal } from './EditProductionStockModal';

/**
 * Admin → Production Stock. Branch Stock Control's job, over the central
 * production pool: every product in one table, for one business day.
 *
 * Every figure comes from the server, which folds it out of the same stock ledger
 * the production page reads. Nothing here writes a balance: Add, Adjust and Edit
 * each book a movement, and the table is then read again.
 */

const ALL = 'all';

const STATUS: Record<ProductionStockStatus, { label: string; className: string }> = {
  healthy: { label: 'In stock', className: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-400' },
  low: { label: 'Low', className: 'bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-400' },
  out: { label: 'Out of stock', className: 'bg-muted text-muted-foreground' },
  shortage: { label: 'Shortage', className: 'bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-400' },
};
const STATUS_ITEMS = [
  { value: ALL, label: 'All statuses' },
  ...(Object.keys(STATUS) as ProductionStockStatus[]).map((k) => ({ value: k as string, label: STATUS[k].label })),
];

const col = createColumnHelper<AdminProductionStockRow>();
const dash = <span className="text-muted-foreground">—</span>;

export function AdminProductionStockPage() {
  const token = useAuth().token ?? '';
  const today = businessDateStr();

  const [date, setDate] = useState(today);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState(ALL);
  const [status, setStatus] = useState(ALL);
  /** The Add popup: open with no product from the top button, or for one row. */
  const [adding, setAdding] = useState<{ row: AdminProductionStockRow | null } | null>(null);
  const [editing, setEditing] = useState<AdminProductionStockRow | null>(null);
  const [history, setHistory] = useState<AdminProductionStockRow | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const stockQ = useAdminProductionStock(token, date);
  const rows = useMemo(() => stockQ.data ?? [], [stockQ.data]);

  const categories = useMemo(() => {
    const byId = new Map<string, string>();
    for (const r of rows) if (r.categoryId) byId.set(r.categoryId, r.categoryName ?? 'Unnamed');
    return [
      { value: ALL, label: 'All categories' },
      ...[...byId].map(([value, label]) => ({ value, label })).sort((a, b) => a.label.localeCompare(b.label)),
    ];
  }, [rows]);

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter(
      (r) =>
        (!q || r.productName.toLowerCase().includes(q) || r.stockCode.toLowerCase().includes(q)) &&
        (category === ALL || r.categoryId === category) &&
        (status === ALL || r.status === status),
    );
  }, [rows, search, category, status]);

  async function refresh() {
    setRefreshing(true);
    try { await stockQ.refetch(); } finally { setRefreshing(false); }
  }

  const columns = [
    // The ID sits under the name and the name opens the record, as on Branch Stock
    // Control. The column stays put while the figures scroll on a tablet.
    col.accessor('productName', {
      header: 'Product',
      meta: { mobile: 'title' },
      cell: ({ row, getValue }) => (
        <div className="min-w-36 whitespace-normal">
          <button type="button" onClick={() => setEditing(row.original)} className="text-left font-semibold hover:text-primary hover:underline">{getValue()}</button>
          <div className="font-mono text-xs font-normal text-muted-foreground">{row.original.stockCode}{!row.original.isActive && ' · discontinued'}</div>
        </div>
      ),
    }),
    col.accessor((r) => r.categoryName ?? '', { id: 'category', header: 'Category', cell: (i) => (i.getValue() ? <span className="block min-w-20 whitespace-normal">{i.getValue()}</span> : dash) }),
    col.accessor('openingStock', { header: 'Opening', meta: { align: 'center' }, cell: (i) => <span className="tabular-nums">{i.getValue()}</span> }),
    col.accessor('preparedToday', {
      header: 'Received',
      meta: { align: 'center', mobileLabel: 'Received (prepared)' },
      cell: (i) => (i.getValue() ? <span className="tabular-nums text-emerald-700 dark:text-emerald-400">{i.getValue()}</span> : dash),
    }),
    col.accessor('issued', {
      header: 'Issued',
      meta: { align: 'center', mobileLabel: 'Issued (demand + sale)' },
      cell: ({ row, getValue }) =>
        row.original.demandFulfilled || row.original.soldToday ? (
          <span className="tabular-nums">
            {getValue()}
            {row.original.soldToday !== 0 && (
              <span className="block text-xs text-muted-foreground">
                {row.original.demandFulfilled} demand<br />{row.original.soldToday} sale
              </span>
            )}
          </span>
        ) : dash,
    }),
    col.accessor('returnedIn', { header: 'Returned', meta: { align: 'center', mobileLabel: 'Returned (from Return Stock)' }, cell: (i) => (i.getValue() ? <span className="tabular-nums">{i.getValue()}</span> : dash) }),
    col.accessor('adjustment', {
      header: 'Adjustments',
      meta: { align: 'center' },
      cell: (i) => (i.getValue() ? <span className="tabular-nums text-sky-700 dark:text-sky-400">{i.getValue() > 0 ? `+${i.getValue()}` : i.getValue()}</span> : dash),
    }),
    col.accessor('balance', {
      header: 'Closing',
      meta: { align: 'center' },
      cell: (i) => <span className={cn('font-bold tabular-nums', i.getValue() < 0 && 'text-red-600 dark:text-red-400')}>{i.getValue()}</span>,
    }),
    col.accessor('status', {
      header: 'Status',
      meta: { align: 'center', mobile: 'badge' },
      cell: (i) => <span className={cn('whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium', STATUS[i.getValue()].className)}>{STATUS[i.getValue()].label}</span>,
    }),
    col.accessor((r) => r.updatedAt ?? '', {
      id: 'updatedAt',
      header: 'Last updated',
      cell: (i) => (i.getValue() ? <span className="block min-w-20 whitespace-normal text-xs text-muted-foreground">{formatDateTime(i.getValue())}</span> : dash),
    }),
    col.display({
      id: 'actions',
      header: 'Action',
      cell: ({ row }) => (
        <div className="flex justify-end gap-1">
          <Button variant="ghost" size="sm" className="px-2" aria-label={`Edit ${row.original.productName}`} onClick={() => setEditing(row.original)}>
            <Pencil className="h-3.5 w-3.5" /> Edit
          </Button>
          <Button variant="ghost" size="sm" className="px-2" aria-label={`Adjust ${row.original.productName}`} title="Add or remove stock" onClick={() => setAdding({ row: row.original })}>
            <SlidersHorizontal className="h-3.5 w-3.5" /><span className="md:hidden">Adjust</span>
          </Button>
          <Button variant="ghost" size="sm" className="px-2" aria-label={`History of ${row.original.productName}`} title="Movement history" onClick={() => setHistory(row.original)}>
            <History className="h-3.5 w-3.5" /><span className="md:hidden">History</span>
          </Button>
        </div>
      ),
    }),
  ];

  const figure = (n: number) => (stockQ.isPending ? '…' : n.toLocaleString());
  const shortages = rows.filter((r) => r.status === 'shortage').length;
  const out = rows.filter((r) => r.status === 'out').length;

  return (
    <div className="space-y-4">
      <div className="mb-card grid grid-cols-1 gap-3 rounded-lg border bg-card p-3 sm:grid-cols-2 lg:grid-cols-4 max-md:p-4">
        <div className="space-y-1">
          <Label htmlFor="pool-search">Search</Label>
          <div className="relative">
            <Search className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input id="pool-search" placeholder="Product or ID…" value={search} onChange={(e) => setSearch(e.target.value)} className="pl-9" />
          </div>
        </div>
        <div className="space-y-1">
          <Label htmlFor="pool-category">Category</Label>
          <Select items={categories} value={category} onValueChange={(v) => v && setCategory(v)}>
            <SelectTrigger id="pool-category" className="w-full"><SelectValue /></SelectTrigger>
            <SelectContent>{categories.map((c) => <SelectItem key={c.value} value={c.value}>{c.label}</SelectItem>)}</SelectContent>
          </Select>
        </div>
        <div className="space-y-1">
          <Label htmlFor="pool-status">Stock status</Label>
          <Select items={STATUS_ITEMS} value={status} onValueChange={(v) => v && setStatus(v)}>
            <SelectTrigger id="pool-status" className="w-full"><SelectValue /></SelectTrigger>
            <SelectContent>{STATUS_ITEMS.map((s) => <SelectItem key={s.value} value={s.value}>{s.label}</SelectItem>)}</SelectContent>
          </Select>
        </div>
        <div className="space-y-1">
          <Label htmlFor="pool-date">Business date</Label>
          <Input id="pool-date" type="date" value={date} max={today} onChange={(e) => setDate(e.target.value || today)} />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Closing stock" value={figure(rows.reduce((a, r) => a + r.balance, 0))} />
        <Kpi label="Products" value={figure(rows.length)} />
        <Kpi label="Out of stock" value={figure(out)} tone={out ? 'warn' : undefined} />
        <Kpi label="Shortages" value={figure(shortages)} sub="Less than branches have asked for" tone={shortages ? 'bad' : undefined} />
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Button onClick={() => setAdding({ row: null })} disabled={stockQ.isPending || stockQ.isError}>
          <Plus className="mr-1.5 h-4 w-4" /> Add Stock
        </Button>
        <Button variant="ghost" onClick={() => void refresh()} disabled={refreshing}>
          <RotateCcw className={cn('mr-1.5 h-4 w-4', refreshing && 'animate-spin')} /> Refresh
        </Button>
        <p className="ml-auto text-sm text-muted-foreground">{visible.length} of {rows.length} products · {date}</p>
      </div>

      {stockQ.isError ? (
        <EmptyState
          title="Production stock could not be loaded"
          description={stockQ.error instanceof Error ? stockQ.error.message : 'Please try again.'}
          action={<Button onClick={() => void refresh()}>Try again</Button>}
        />
      ) : (
        <DataTable
          columns={columns}
          data={visible}
          loading={stockQ.isPending}
          toolbar={false}
          dense
          stickyFirstColumn
          pageSize={50}
          empty={<EmptyState title="No products found" description="Try a different search or filter." />}
        />
      )}
      <p className="text-xs text-muted-foreground">Closing = Opening + Received − Issued + Returned + Adjustments</p>

      {/* Mounted per opening, so a popup can never show the last product's entries. */}
      {adding && <AddProductionStockModal row={adding.row} rows={rows} pageDate={date} onClose={() => setAdding(null)} />}
      {editing && <EditProductionStockModal row={editing} date={date} onClose={() => setEditing(null)} />}
      <ProductStockDetail open={!!history} onOpenChange={(o) => { if (!o) setHistory(null); }} row={history} date={date} />
    </div>
  );
}
