'use client';

import { useMemo, useState } from 'react';
import { toast } from 'sonner';
import { History, Plus, RotateCcw, Save, Search, Trash2 } from 'lucide-react';
import {
  ADMIN_PRODUCTION_FIGURES,
  businessDateStr,
  type AdminProductionFigure,
  type AdminProductionStockRow,
  type AdminProductionStockRowInput,
  type ProductionStockStatus,
} from '@mb/shared';
import { useAuth } from '@/hooks/useAuth';
import { useRequestId } from '@/hooks/useRequestId';
import { useAdminProductionStock, useSaveAdminProductionStock } from '@/lib/queries';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import { EmptyState } from '@/components/shared/EmptyState';
import { BarButton, FloatingBar } from '@/components/shared/FloatingBar';
import { ProductStockDetail } from '@/components/production/ProductStockDetail';
import { ConfirmDialog, Kpi, Segmented } from '@/components/store/parts';
import { cn } from '@/lib/utils';
import { formatDateTime } from '@/utils/date';
import { num, sanitize } from './AdminBranchStockPage';
import { AddProductionStockModal } from './AddProductionStockModal';

/**
 * Admin → Production Stock. Branch Stock Control's table and way of working, over
 * the central production pool: type the figures as they should read, then save.
 *
 * Balance and Adjustment drive each other exactly as they do there. What differs is
 * the pool's own: an Issued column (deliveries branches verified), Returned that is
 * read-only (it belongs to Return Stock), a reason that is required, and Delete that
 * only sets to zero, because wiping this ledger would erase every branch's deliveries.
 */

type FigureKey = AdminProductionFigure | 'balance';
type Draft = Record<FigureKey, string>;
type RowTab = 'all' | 'in' | 'zero' | 'edited';

const COLUMNS: { key: FigureKey | 'returnedIn'; label: string }[] = [
  { key: 'openingStock', label: 'Opening' },
  { key: 'preparedToday', label: 'New' },
  { key: 'demandFulfilled', label: 'Issued' },
  { key: 'soldToday', label: 'Sold' },
  { key: 'returnedIn', label: 'Returned' },
  { key: 'adjustment', label: 'Adjustment' },
  { key: 'balance', label: 'Balance' },
];
const labelOf = (key: FigureKey) => COLUMNS.find((c) => c.key === key)!.label;
/** Adjustment is signed, and a pool balance can already be below zero. */
const isSigned = (key: FigureKey) => key === 'adjustment' || key === 'balance';

const ALL = 'all';
const STATUS: Record<ProductionStockStatus, { label: string; className: string }> = {
  healthy: { label: 'In stock', className: 'text-emerald-700 dark:text-emerald-400' },
  low: { label: 'Low', className: 'text-amber-700 dark:text-amber-400' },
  out: { label: 'Out of stock', className: 'text-muted-foreground' },
  shortage: { label: 'Shortage', className: 'font-semibold text-red-700 dark:text-red-400' },
};
const STATUS_ITEMS = [
  { value: ALL, label: 'All statuses' },
  ...(Object.keys(STATUS) as ProductionStockStatus[]).map((k) => ({ value: k as string, label: STATUS[k].label })),
];

const draftFromRow = (r: AdminProductionStockRow): Draft => ({
  openingStock: String(r.openingStock),
  preparedToday: String(r.preparedToday),
  demandFulfilled: String(r.demandFulfilled),
  soldToday: String(r.soldToday),
  adjustment: String(r.adjustment),
  balance: String(r.balance),
});

/** Typing a Balance moves Adjustment; typing anything else moves Balance. */
function reflow(d: Draft, changed: FigureKey, returnedIn: number): Draft {
  const base = num(d.openingStock) + num(d.preparedToday) - num(d.demandFulfilled) - num(d.soldToday) + returnedIn;
  return changed === 'balance'
    ? { ...d, adjustment: String(num(d.balance) - base) }
    : { ...d, balance: String(base + num(d.adjustment)) };
}

const changedKeys = (d: Draft, r: AdminProductionStockRow) => ADMIN_PRODUCTION_FIGURES.filter((k) => num(d[k]) !== r[k]);

/** Below zero is refused, as for a branch, unless the pool was already lower. */
function rowError(d: Draft, r: AdminProductionStockRow): string | null {
  return num(d.balance) < 0 && num(d.balance) < r.balance ? 'Balance cannot be negative' : null;
}

export function AdminProductionStockPage() {
  const token = useAuth().token ?? '';
  const today = businessDateStr();

  const [date, setDate] = useState(today);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState(ALL);
  const [status, setStatus] = useState(ALL);
  const [tab, setTab] = useState<RowTab>('all');
  const [reason, setReason] = useState('');
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [adding, setAdding] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const [history, setHistory] = useState<AdminProductionStockRow | null>(null);
  /** What is waiting for a yes: edited rows to save, or one product to zero. */
  const [confirm, setConfirm] = useState<{ kind: 'save'; ids: string[] } | { kind: 'zero'; row: AdminProductionStockRow } | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const stockQ = useAdminProductionStock(token, date);
  const save = useSaveAdminProductionStock(token);
  const request = useRequestId();
  const busy = save.isPending;
  const rows = useMemo(() => stockQ.data ?? [], [stockQ.data]);

  const categories = useMemo(() => {
    const byId = new Map<string, string>();
    for (const r of rows) if (r.categoryId) byId.set(r.categoryId, r.categoryName ?? 'Unnamed');
    return [
      { value: ALL, label: 'All categories' },
      ...[...byId].map(([value, label]) => ({ value, label })).sort((a, b) => a.label.localeCompare(b.label)),
    ];
  }, [rows]);

  const draftFor = (r: AdminProductionStockRow): Draft => drafts[r.productId] ?? draftFromRow(r);
  // Across ALL rows, not only the listed ones: a filter must not drop an edit.
  const dirtyRows = useMemo(
    () => rows.filter((r) => drafts[r.productId] && changedKeys(drafts[r.productId]!, r).length > 0),
    [rows, drafts],
  );
  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter(
      (r) =>
        (!q || r.productName.toLowerCase().includes(q) || r.stockCode.toLowerCase().includes(q)) &&
        (category === ALL || r.categoryId === category) &&
        (status === ALL || r.status === status) &&
        (tab === 'all' || (tab === 'in' && r.balance > 0) || (tab === 'zero' && r.balance <= 0) || (tab === 'edited' && dirtyRows.includes(r))),
    );
  }, [rows, search, category, status, tab, dirtyRows]);

  const zeroCount = rows.filter((r) => r.balance <= 0).length;
  const shortages = rows.filter((r) => r.status === 'shortage').length;
  const openRow = rows.find((r) => r.productId === openId) ?? null;

  function setField(r: AdminProductionStockRow, key: FigureKey, raw: string) {
    setDrafts((prev) => ({
      ...prev,
      [r.productId]: reflow({ ...(prev[r.productId] ?? draftFromRow(r)), [key]: sanitize(raw, isSigned(key)) }, key, r.returnedIn),
    }));
  }
  const dropDrafts = (ids: string[]) =>
    setDrafts((prev) => Object.fromEntries(Object.entries(prev).filter(([id]) => !ids.includes(id))));

  async function refresh() {
    setRefreshing(true);
    try { await stockQ.refetch(); } finally { setRefreshing(false); }
  }

  function askSave(targets: AdminProductionStockRow[]) {
    const bad = targets.find((r) => rowError(draftFor(r), r));
    if (bad) { toast.error(`${bad.productName}: ${rowError(draftFor(bad), bad)}`); return; }
    if (targets.length > 0) setConfirm({ kind: 'save', ids: targets.map((r) => r.productId) });
  }

  async function onConfirm() {
    if (!confirm) return;
    if (!reason.trim()) { toast.error('Enter a reason for this change'); return; }
    // Only the figures that were changed are sent, so a save cannot undo a sale or
    // delivery that landed while the page was open.
    const payload: AdminProductionStockRowInput[] = confirm.kind === 'zero'
      ? [{ productId: confirm.row.productId, adjustment: confirm.row.adjustment - confirm.row.balance }]
      : confirmRows.map((r) => ({
          productId: r.productId,
          ...Object.fromEntries(changedKeys(draftFor(r), r).map((k) => [k, num(draftFor(r)[k])])),
        }));
    if (payload.length === 0) { setConfirm(null); return; }
    const body = { date, reason: reason.trim(), rows: payload };
    try {
      const res = await save.mutateAsync({ ...body, requestId: request.idFor(body) });
      request.done();
      if (res.failed.length > 0) toast.error(`${res.failed.length} not saved. ${res.failed[0]!.productName}: ${res.failed[0]!.error}`);
      if (res.changedCount > 0) toast.success(`Saved ${res.changedCount} product${res.changedCount === 1 ? '' : 's'}`);
      else if (res.failed.length === 0) toast.info('Nothing to change. Those figures already match.');
      // A refused row keeps what was typed.
      const accepted = res.saved.map((s) => s.productId);
      dropDrafts(accepted);
      if (dirtyRows.every((r) => accepted.includes(r.productId))) setReason('');
      setConfirm(null);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to save stock');
    }
  }

  const confirmRows = confirm?.kind === 'save' ? dirtyRows.filter((r) => confirm.ids.includes(r.productId)) : [];
  const figure = (n: number) => (stockQ.isPending ? '…' : n.toLocaleString());

  const cell = (r: AdminProductionStockRow, key: FigureKey | 'returnedIn', className: string, idPrefix?: string) => {
    if (key === 'returnedIn') {
      return <span className="block text-center tabular-nums text-muted-foreground" title="From Return Stock">{r.returnedIn}</span>;
    }
    const value = draftFor(r)[key];
    return (
      <Input
        id={idPrefix && `${idPrefix}-${key}`}
        aria-label={idPrefix ? undefined : `${r.productName} ${labelOf(key)}`}
        type="text"
        inputMode={isSigned(key) ? 'text' : 'numeric'}
        value={value}
        onChange={(e) => setField(r, key, e.target.value)}
        disabled={busy}
        className={cn('tabular-nums', className, key === 'balance' && 'font-semibold', num(value) !== r[key] && 'border-primary')}
      />
    );
  };
  const rowButtons = (r: AdminProductionStockRow, dirty: boolean) => (
    <div className="flex shrink-0 items-center justify-center gap-0.5">
      <Button variant="ghost" size="sm" className="px-2" onClick={() => dropDrafts([r.productId])} disabled={!dirty || busy} aria-label={`Undo ${r.productName}`} title="Undo edits to this row">
        <RotateCcw className="h-3.5 w-3.5" />
      </Button>
      <Button variant="ghost" size="sm" className="px-2" onClick={() => setHistory(r)} aria-label={`History of ${r.productName}`} title="Movement history">
        <History className="h-3.5 w-3.5" />
      </Button>
      <Button variant="ghost" size="sm" className="px-2" onClick={() => setConfirm({ kind: 'zero', row: r })} disabled={busy || r.balance === 0} aria-label={`Delete ${r.productName} stock`} title="Set this product's stock to zero">
        <Trash2 className="h-3.5 w-3.5 text-destructive" />
      </Button>
    </div>
  );
  const productCell = (r: AdminProductionStockRow, error: string | null) => (
    <div className="min-w-32">
      <button type="button" onClick={() => setOpenId(r.productId)} className="text-left font-semibold hover:text-primary hover:underline">{r.productName}</button>
      <div className="text-xs text-muted-foreground">
        <span className="font-mono">{r.stockCode}</span>{r.categoryName ? ` · ${r.categoryName}` : ''}{!r.isActive && ' · discontinued'}
      </div>
      <div className={cn('text-xs', STATUS[r.status].className)}>{STATUS[r.status].label}</div>
      {error && <div className="text-xs text-destructive">{error}</div>}
    </div>
  );

  return (
    <div className="space-y-4">
      <div className="mb-card grid grid-cols-1 gap-3 rounded-lg border bg-card p-3 sm:grid-cols-2 lg:grid-cols-5 max-md:p-4">
        <div className="space-y-1">
          <Label htmlFor="pool-date">Business date</Label>
          <Input id="pool-date" type="date" value={date} max={today} onChange={(e) => { setDate(e.target.value || today); setDrafts({}); }} />
        </div>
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
          <Label htmlFor="pool-reason">Reason</Label>
          <Input id="pool-reason" placeholder="Needed to save" value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Pieces in stock" value={figure(rows.reduce((a, r) => a + r.balance, 0))} />
        <Kpi label="Products" value={figure(rows.length)} />
        <Kpi label="Products at zero" value={figure(zeroCount)} tone={zeroCount ? 'bad' : undefined} />
        <Kpi label="Shortages" value={figure(shortages)} sub="Less than branches asked for" tone={shortages ? 'bad' : undefined} />
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Segmented<RowTab>
          value={tab}
          onChange={setTab}
          options={[
            { value: 'all', label: `All ${rows.length}` },
            { value: 'in', label: `In stock ${rows.length - zeroCount}` },
            { value: 'zero', label: `At zero ${zeroCount}` },
            { value: 'edited', label: `Edited ${dirtyRows.length}` },
          ]}
        />
        <Button onClick={() => setAdding(true)} disabled={busy || stockQ.isPending || stockQ.isError}>
          <Plus className="mr-1.5 h-4 w-4" /> Add Stock
        </Button>
        <Button variant="ghost" onClick={() => void refresh()} disabled={refreshing}>
          <RotateCcw className={cn('mr-1.5 h-4 w-4', refreshing && 'animate-spin')} /> Refresh
        </Button>
        <p className="ml-auto text-sm text-muted-foreground">Production · {date}</p>
      </div>

      {stockQ.isError ? (
        <EmptyState
          title="Production stock could not be loaded"
          description={stockQ.error instanceof Error ? stockQ.error.message : 'Please try again.'}
          action={<Button onClick={() => void refresh()}>Try again</Button>}
        />
      ) : stockQ.isPending ? (
        <Skeleton className="h-96 w-full" />
      ) : visible.length === 0 ? (
        <EmptyState title="No products found" description={tab === 'edited' ? 'You have not changed any figures.' : 'Try a different search, filter or tab.'} />
      ) : (
        <>
          <div className="hidden overflow-x-auto rounded-lg border bg-card md:block">
            <table className="w-full text-sm">
              <thead>
                <tr data-table-head className="text-left">
                  <th className="px-3 py-2 text-xs uppercase tracking-wide text-muted-foreground">Product</th>
                  {COLUMNS.map((c) => <th key={c.key} className="px-1 py-2 text-center text-xs uppercase tracking-wide text-muted-foreground">{c.label}</th>)}
                  <th className="hidden px-2 py-2 text-xs uppercase tracking-wide text-muted-foreground lg:table-cell">Last updated</th>
                  <th className="px-2 py-2 text-center text-xs uppercase tracking-wide text-muted-foreground">Actions</th>
                </tr>
              </thead>
              <tbody>
                {visible.map((r) => {
                  const dirty = changedKeys(draftFor(r), r).length > 0;
                  const error = dirty ? rowError(draftFor(r), r) : null;
                  return (
                    <tr key={r.productId} className={cn('border-t', dirty && 'bg-amber-50/60 dark:bg-amber-500/5', error && 'bg-destructive/10')}>
                      <td className="px-3 py-1.5">{productCell(r, error)}</td>
                      {COLUMNS.map((c) => <td key={c.key} className="px-1 py-1.5">{cell(r, c.key, 'mx-auto h-8 w-16 px-1 text-center lg:w-20')}</td>)}
                      <td className="hidden px-2 py-1.5 text-xs text-muted-foreground lg:table-cell">{r.updatedAt ? formatDateTime(r.updatedAt) : '—'}</td>
                      <td className="px-1 py-1.5">{rowButtons(r, dirty)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="space-y-3 md:hidden">
            {visible.map((r) => {
              const dirty = changedKeys(draftFor(r), r).length > 0;
              const error = dirty ? rowError(draftFor(r), r) : null;
              return (
                <div key={r.productId} className={cn('mb-card rounded-lg border bg-card p-4', dirty && 'ring-2 ring-primary/30', error && 'ring-destructive/50')}>
                  <div className="flex items-start justify-between gap-2">{productCell(r, error)}{rowButtons(r, dirty)}</div>
                  <div className="mt-2 grid grid-cols-2 gap-2">
                    {COLUMNS.map((c) => (
                      <div key={c.key} className="space-y-1">
                        <span className="text-xs text-muted-foreground">{c.label}</span>
                        {cell(r, c.key, 'h-10 text-base')}
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}
      <p className="text-xs text-muted-foreground">Balance = Opening + New − Issued − Sold + Returned + Adjustment</p>

      {/* Mounted per opening, so it can never show the last product's entries. */}
      {adding && <AddProductionStockModal rows={rows} pageDate={date} onClose={() => setAdding(false)} />}
      <ProductStockDetail open={!!history} onOpenChange={(o) => { if (!o) setHistory(null); }} row={history} date={date} />

      <Sheet open={!!openRow} onOpenChange={(o) => { if (!o) setOpenId(null); }}>
        <SheetContent className="gap-0 overflow-y-auto data-[side=right]:w-full data-[side=right]:sm:max-w-[430px]">
          {openRow && (
            <>
              <SheetHeader className="gap-3 p-5 pr-14">
                <SheetTitle className="text-2xl font-bold leading-tight">{openRow.productName}</SheetTitle>
                <SheetDescription><span className="font-mono text-xs">{openRow.stockCode}</span> · Production · {date}</SheetDescription>
                <div className="flex flex-wrap gap-2">
                  <Button size="sm" onClick={() => askSave([openRow])} disabled={busy || !dirtyRows.includes(openRow)}><Save className="mr-1.5 h-3.5 w-3.5" />Save</Button>
                  <Button size="sm" variant="outline" onClick={() => dropDrafts([openRow.productId])} disabled={busy || !dirtyRows.includes(openRow)}><RotateCcw className="mr-1.5 h-3.5 w-3.5" />Undo</Button>
                  <Button size="sm" variant="outline" onClick={() => { setOpenId(null); setHistory(openRow); }}><History className="mr-1.5 h-3.5 w-3.5" />History</Button>
                </div>
              </SheetHeader>
              <section className="space-y-3 border-t px-5 py-4">
                <h3 className="text-[15px] font-bold">Stock figures</h3>
                <div className="grid grid-cols-2 gap-3">
                  {COLUMNS.map((c) => (
                    <div key={c.key} className="space-y-1">
                      <Label htmlFor={`pool-panel-${c.key}`}>{c.label}</Label>
                      {cell(openRow, c.key, 'text-base md:text-sm', 'pool-panel')}
                    </div>
                  ))}
                </div>
                {rowError(draftFor(openRow), openRow) && <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-[13px] font-medium text-destructive">{rowError(draftFor(openRow), openRow)}</p>}
              </section>
            </>
          )}
        </SheetContent>
      </Sheet>

      <ConfirmDialog
        open={!!confirm}
        onOpenChange={(o) => { if (!o) setConfirm(null); }}
        title={confirm?.kind === 'zero' ? `Set ${confirm.row.productName} to zero?` : 'Save these changes?'}
        description={
          confirm?.kind === 'zero'
            ? `The balance goes from ${confirm.row.balance} to 0 on ${date}. The movement history is kept.`
            : `Production stock on ${date}. An Opening change is booked on the day before.`
        }
        confirmLabel={confirm?.kind === 'zero' ? 'Set to zero' : 'Save'}
        destructive={confirm?.kind === 'zero'}
        pending={busy}
        onConfirm={() => void onConfirm()}
      >
        {confirmRows.length > 0 && (
          <ul className="max-h-[40dvh] space-y-1.5 overflow-y-auto rounded-lg border bg-muted/30 p-2.5 text-sm tabular-nums">
            {confirmRows.map((r) => (
              <li key={r.productId}>
                <span className="font-semibold">{r.productName}</span>: {changedKeys(draftFor(r), r).map((k) => `${labelOf(k)} ${r[k]} → ${num(draftFor(r)[k])}`).join(', ')}
                {num(draftFor(r).balance) !== r.balance && `, Balance ${r.balance} → ${num(draftFor(r).balance)}`}
              </li>
            ))}
          </ul>
        )}
        <div className="space-y-1">
          <Label htmlFor="pool-confirm-reason">Reason (required)</Label>
          <Textarea id="pool-confirm-reason" rows={2} value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} placeholder="Why is this changing?" />
        </div>
      </ConfirmDialog>

      {dirtyRows.length > 0 && (
        <FloatingBar label={`${dirtyRows.length} ${dirtyRows.length === 1 ? 'product' : 'products'} edited`}>
          <BarButton onClick={() => setDrafts({})} disabled={busy}><RotateCcw className="h-4 w-4" />Discard</BarButton>
          <BarButton main onClick={() => askSave(dirtyRows)} disabled={busy}><Save className="h-4 w-4" />Save</BarButton>
        </FloatingBar>
      )}
    </div>
  );
}
