'use client';

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { createColumnHelper } from '@tanstack/react-table';
import { toast } from 'sonner';
import { BookOpen, Download, Package, Printer, SlidersHorizontal } from 'lucide-react';
import type { StoreAdjustInput, StoreAdjustment, StoreItem, StorePlanItem, StoreStockRow } from '@mb/shared';
import { storePlanState, STORE_OPENING_REASON, STORE_RETURN_REASON, StoreAdjustInputSchema } from '@mb/shared';
import { DataTable } from '@/components/shared/DataTable';
import { EmptyState } from '@/components/shared/EmptyState';
import { BarButton, FloatingBar } from '@/components/shared/FloatingBar';
import { PrintPortal } from '@/components/shared/PrintPortal';
import { downloadCsv, toCsv } from '@/components/finance/dashboard/dashboard-model';
import { useDocumentPrint } from '@/hooks/useDocumentPrint';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import {
  downloadStoreReport, newSubmissionKey, useAdjustStock, useStoreAdjustments, useStoreItems, useStoreLookups, useStorePlan, useStoreStock,
} from '@/lib/store';
import { cn } from '@/lib/utils';
import { ROUTES } from '@/utils/routes';
import {
  Card, CardHead, DateRange, ErrorBlock, Field, FilterSelect, Meter, Pill, PlanPill, Segmented, StorePage, daysText,
  errorMessage, fd, inputCls, num, plural, presetRange, qty, rs, stockTone, titleCase, useStoreSession, type RangePreset,
} from './parts';
import { StoreItemDetail, StoreItemPanel } from './StoreItemPanel';
import { StoreStockPrintSheet } from './StoreStockPrintSheet';
import { fullStock } from './plan-model';
import { EXPORT_HEADERS, exportRow, stockTab } from './stock-model';

/**
 * Store Stock Management (design: "Store Stock Management"). Per-item stock
 * over a date range — Available = Opening + Received + Returned − Issued ±
 * Adjustments — with what approved demand has already committed. Balances come
 * from stock transactions; the only way to change one here is an adjustment.
 *
 * Layout (Figma: "Stock"): what is in the store, how long it lasts and what to do
 * about it, with the item beside the table. The period's own figures (opening,
 * received, issued) are in the Columns menu and in the item. Ticked rows are exported, printed or
 * adjusted together; adjusting is still one saved adjustment per item.
 */

const col = createColumnHelper<StoreStockRow>();
const adjCol = createColumnHelper<StoreAdjustment>();

/** Figures that live in the side panel; the Columns menu can bring them back. */
type Show = 'all' | 'now' | 'soon' | 'expiring' | 'inactive';
const HIDDEN_AT_FIRST = { itemNo: false, category: false, opening: false, received: false, issued: false, adjusted: false, free: false, returned: false, committed: false, activeBatches: false, lastReceived: false, closing: false, baseUnit: false };
const label = (r: StoreStockRow) => stockTone(r.status, r.availableQty, r.minStock).label;
// Zero reads as a muted 0 everywhere, never a dash (§10 / problem 2).
const signed = (v: number) => (v ? `${v > 0 ? '+' : '−'}${num(Math.abs(v))}` : '0');
const figure = (v: number) => <span className={cn('tabular-nums', !v && 'text-muted-foreground')}>{num(v)}</span>;

const WIDE = '(min-width: 1280px)';
const watchWide = (cb: () => void) => {
  const m = window.matchMedia(WIDE);
  m.addEventListener('change', cb);
  return () => m.removeEventListener('change', cb);
};

/** Order of the table: finished, then the fewest days left, then items not used lately. */
const urgency = (p: StorePlanItem | undefined) => (!p ? 1e9 : p.availableQty <= 0 ? -1 : p.daysLeft ?? 1e6);

export function StoreStockPage() {
  const session = useStoreSession();
  const { token, can, today } = session;
  const canAdjust = can('adjust');

  const [q, setQ] = useState('');
  const [cat, setCat] = useState('');
  const [tab, setTab] = useState<Show>('all');
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  const [openId, setOpenId] = useState<string | null>(null);
  const [range, setRange] = useState<{ from: string; to: string; preset: RangePreset } | null>(null);
  const r = range ?? { ...(presetRange('month', today) ?? { from: '', to: '' }), preset: 'month' as RangePreset };
  const [adjusting, setAdjusting] = useState<string[] | null>(null);
  const [printRows, setPrintRows] = useState<StoreStockRow[]>([]);
  const { printing, print } = useDocumentPrint();
  const [exporting, setExporting] = useState(false);
  const wide = useSyncExternalStore(watchWide, () => window.matchMedia(WIDE).matches, () => false);

  const stockQ = useStoreStock(token, r.from, r.to);
  const planQ = useStorePlan(token);
  const lookupsQ = useStoreLookups(token);
  // Held until the business date is known, so the first call is already the range shown.
  const adjQ = useStoreAdjustments(r.from ? token : '', { from: r.from, to: r.to, limit: 20 });
  const categories = (lookupsQ.data ?? []).filter((l) => l.kind === 'category' && l.isActive).map((l) => l.value);

  const all = useMemo(() => stockQ.data?.rows ?? [], [stockQ.data]);
  const planById = useMemo(() => new Map((planQ.data?.items ?? []).map((p) => [p.itemId, p])), [planQ.data]);
  const expiring = useMemo(() => new Set((planQ.data?.expiring ?? []).map((b) => b.itemId)), [planQ.data]);
  /** Which chips an item belongs under. */
  const under = useCallback((x: StoreStockRow, t: Show): boolean => {
    if (t === 'all') return true;
    if (t === 'inactive') return x.status !== 'active';
    if (t === 'expiring') return expiring.has(x.id);
    const p = planById.get(x.id);
    const st = p ? storePlanState(p) : 'ok';
    return t === 'now' ? st === 'now' || st === 'out' : st === 'soon';
  }, [expiring, planById]);
  const n = (t: Show) => all.filter((x) => under(x, t)).length;
  const chosen = useMemo(() => all.filter((x) => picked.has(x.id)), [all, picked]);
  const open = all.find((x) => x.id === openId) ?? null;
  const rows = useMemo(() => {
    const term = q.trim().toLowerCase();
    return all.filter((x) =>
      (!term || `${x.name} ${x.itemNo} ${x.itemCode}`.toLowerCase().includes(term)) &&
      (!cat || x.category === cat) && under(x, tab)).sort((a, b) => urgency(planById.get(a.id)) - urgency(planById.get(b.id)) || a.name.localeCompare(b.name));
  }, [all, q, cat, tab, under, planById]);
  /** Beside the table on a wide screen; the first item until one is chosen. */
  const side = open ?? rows[0] ?? null;

  // Today's "See" opens the expiring ones: ?show=expiring.
  useEffect(() => {
    const pick = () => { if (new URLSearchParams(window.location.search).get('show') === 'expiring') setTab('expiring'); };
    pick();
  }, []);
  const value = rows.reduce((a, x) => a + Number(x.stockValue || 0), 0);

  const allPicked = rows.length > 0 && rows.every((x) => picked.has(x.id));
  const pick = (ids: string[], on: boolean) => setPicked((prev) => {
    const next = new Set(prev);
    for (const id of ids) if (on) next.add(id); else next.delete(id);
    return next;
  });
  const printThese = (list: StoreStockRow[]) => { setPrintRows(list); print(); };
  const exportPicked = () => {
    downloadCsv(`store-stock-${r.from}-to-${r.to}.csv`, toCsv(EXPORT_HEADERS, chosen.map((x) => exportRow(x, label(x)))));
    toast.success(`${plural(chosen.length, 'item')} exported.`);
  };

  const columns = useMemo(() => [
    col.display({
      id: 'pick',
      header: () => (
        <input type="checkbox" aria-label="Select all items shown" className="h-4 w-4 align-middle accent-primary"
          checked={allPicked} onChange={(e) => pick(rows.map((x) => x.id), e.target.checked)} />
      ),
      meta: { mobile: 'badge' },
      cell: (c) => (
        <input type="checkbox" aria-label={`Select ${c.row.original.name}`} className="h-4 w-4 align-middle accent-primary max-md:h-6 max-md:w-6"
          checked={picked.has(c.row.original.id)} onChange={(e) => pick([c.row.original.id], e.target.checked)} />
      ),
    }),
    col.accessor('name', {
      header: 'Item',
      meta: { mobile: 'title' },
      cell: (c) => (
        <span className={cn('block', c.row.original.status !== 'active' && 'opacity-60')}>
          <button type="button" onClick={() => setOpenId(c.row.original.id)} className="text-left text-[15px] font-bold hover:underline max-md:min-h-8">
            {titleCase(c.getValue())}
          </button>
          <span className="block text-sm text-muted-foreground max-md:hidden">{c.row.original.itemCode}</span>
        </span>
      ),
    }),
    col.accessor('availableQty', {
      header: 'In store',
      meta: { mobile: 'figure' },
      cell: (c) => {
        const p = planById.get(c.row.original.id);
        return (
          <span className="block md:w-32">
            <b className="whitespace-nowrap text-[15px] tabular-nums">{qty(c.getValue(), c.row.original.baseUnit)}</b>
            {p && <Meter share={c.getValue() / (fullStock(p) || 1)} className="mt-1 max-md:hidden" />}
          </span>
        );
      },
    }),
    col.accessor((x) => urgency(planById.get(x.id)), {
      id: 'lasts',
      header: 'Will last',
      meta: { mobile: 'figure' },
      cell: (c) => { const p = planById.get(c.row.original.id); return <span className="whitespace-nowrap">{p ? daysText(p) : '—'}</span>; },
    }),
    col.accessor('stockValue', { header: 'Value', meta: { align: 'right', mobile: 'figure' }, cell: (c) => <span className="whitespace-nowrap tabular-nums">{rs(c.getValue())}</span> }),
    col.accessor('itemNo', { header: 'Item ID', meta: { mobile: 'subtitle' }, cell: (c) => <span className="whitespace-nowrap font-mono text-xs">{c.getValue()}</span> }),
    col.accessor('category', { header: 'Category', meta: { mobile: 'hidden' } }),
    col.accessor('opening', { header: 'Opening', meta: { align: 'center', mobile: 'figure' }, cell: (c) => figure(c.getValue()) }),
    col.accessor('received', {
      header: 'Received',
      meta: { align: 'center', mobile: 'figure' },
      cell: (c) => <span className="tabular-nums text-emerald-700 dark:text-emerald-400">{num(c.getValue())}</span>,
    }),
    col.accessor('issued', { header: 'Issued', meta: { align: 'center', mobile: 'figure' }, cell: (c) => figure(c.getValue()) }),
    col.accessor('returned', { header: 'Returned', meta: { align: 'center', mobile: 'figure' }, cell: (c) => figure(c.getValue()) }),
    col.accessor('adjusted', { header: 'Adjusted', meta: { align: 'center', mobile: 'figure' }, cell: (c) => <span className={cn('tabular-nums', !c.getValue() && 'text-muted-foreground')}>{signed(c.getValue())}</span> }),
    col.accessor('closing', {
      header: 'Available',
      meta: { align: 'center', mobile: 'figure' },
      cell: (c) => <span className={cn('font-extrabold tabular-nums', ['low', 'out'].includes(stockTab(c.row.original)) && 'text-red-700 dark:text-red-400')}>{num(c.getValue())}</span>,
    }),
    col.accessor('committed', {
      header: 'Committed',
      meta: { align: 'center', mobile: 'figure' },
      cell: (c) => <span className={cn('tabular-nums', c.getValue() ? 'text-blue-800 dark:text-blue-300' : 'text-muted-foreground')}>{num(c.getValue())}</span>,
    }),
    col.accessor((x) => x.availableQty - x.committed, {
      id: 'free',
      header: 'Free now',
      meta: { align: 'center', mobile: 'figure' },
      cell: (c) => <span className="font-semibold tabular-nums">{num(c.getValue())}</span>,
    }),
    col.accessor('baseUnit', { header: 'Unit' }),
    col.accessor('activeBatches', { header: 'Batches', meta: { align: 'center' }, cell: (c) => <span className="tabular-nums">{c.getValue()}</span> }),
    col.accessor('lastReceived', { header: 'Last Received', cell: (c) => <span className="whitespace-nowrap">{fd(c.getValue())}</span> }),
    col.accessor((x) => urgency(planById.get(x.id)), {
      id: 'todo',
      header: 'What to do',
      meta: { mobile: 'badge' },
      cell: (c) => {
        const p = planById.get(c.row.original.id);
        if (c.row.original.status !== 'active') return <Pill tone="muted">Inactive</Pill>;
        return p ? <PlanPill state={storePlanState(p)} /> : null;
      },
    }),
  ], [rows, picked, allPicked, planById]);

  const adjColumns = useMemo(() => [
    adjCol.accessor('businessDate', { header: 'Date', meta: { mobile: 'subtitle' }, cell: (c) => <span className="whitespace-nowrap">{fd(c.getValue())}</span> }),
    adjCol.accessor('adjNo', { header: 'Adjustment', cell: (c) => <span className="whitespace-nowrap font-mono text-xs">{c.getValue()}</span> }),
    adjCol.accessor((a) => a.itemName ?? '', {
      id: 'item',
      header: 'Item',
      meta: { mobile: 'title' },
      cell: (c) => (
        <Link href={`${ROUTES.STORE_LEDGER}?item=${c.row.original.itemId}`} className="font-semibold text-foreground hover:text-primary hover:underline">
          {c.getValue() || c.row.original.itemNo || 'Item'}
        </Link>
      ),
    }),
    adjCol.accessor((a) => (a.direction === 'out' ? -a.qty : a.qty), {
      id: 'qty',
      header: 'Quantity',
      meta: { align: 'center', mobile: 'figure' },
      cell: (c) => {
        const v = c.getValue();
        return (
          <span className={cn('whitespace-nowrap font-semibold tabular-nums', v < 0 ? 'text-red-700 dark:text-red-400' : 'text-emerald-700 dark:text-emerald-400')}>
            {signed(v)} {c.row.original.baseUnit ?? ''}
          </span>
        );
      },
    }),
    adjCol.accessor('reason', {
      header: 'Reason',
      meta: { mobileFull: true },
      cell: (c) => (
        <span className="min-w-[160px]">
          {c.getValue()}
          {c.row.original.note ? <span className="text-muted-foreground"> · {c.row.original.note}</span> : null}
        </span>
      ),
    }),
    adjCol.accessor('value', { header: 'Value', meta: { align: 'center', mobile: 'figure' }, cell: (c) => <span className="whitespace-nowrap tabular-nums">{rs(c.getValue())}</span> }),
    adjCol.accessor((a) => a.createdByName ?? '', { id: 'by', header: 'By', cell: (c) => <span className="whitespace-nowrap text-muted-foreground">{c.getValue() || '—'}</span> }),
  ], []);

  const panel = {
    plan: side ? planById.get((wide ? side : open ?? side).id) : undefined,
    token, from: r.from, to: r.to, canAdjust, canOrder: can('plan'), canReceive: can('receive'),
    onAdjust: (id: string) => { setOpenId(null); setAdjusting([id]); },
    onPrint: (x: StoreStockRow) => printThese([x]),
  };

  const exportX = async () => {
    setExporting(true);
    try {
      await downloadStoreReport(token, 'item_stock', r.from, r.to, null);
    } catch (e) {
      toast.error(errorMessage(e, 'Could not export the stock report.'));
    } finally {
      setExporting(false);
    }
  };

  return (
    <StorePage
      session={session}
      subtitle={stockQ.data ? `${plural(all.length, 'item')}, worth ${rs(all.reduce((a, x) => a + Number(x.stockValue || 0), 0))}` : 'What is in the store'}
      needs="view"
      actions={
        <>
          <Button variant="outline" disabled={!rows.length} onClick={() => printThese(rows)}><Printer className="mr-1.5 h-4 w-4" />Print list</Button>
          {canAdjust && (
            <Button variant="outline" onClick={() => setAdjusting([''])}><SlidersHorizontal className="mr-1.5 h-4 w-4" />Stock Adjustment</Button>
          )}
          <Button variant="outline" onClick={() => void exportX()} disabled={exporting || !r.from}>
            <Download className="mr-1.5 h-4 w-4" />{exporting ? 'Exporting…' : 'Export'}
          </Button>
        </>
      }
    >
      <div className="flex flex-wrap items-center gap-2">
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find an item by name or code" aria-label="Find an item" className={cn(inputCls(), 'sm:max-w-sm')} />
        <Segmented<Show>
          value={tab}
          onChange={setTab}
          options={[
            { value: 'all', label: `All ${all.length}` },
            { value: 'now', label: `Order today ${n('now')}` },
            { value: 'soon', label: `Order this week ${n('soon')}` },
            { value: 'expiring', label: `Expiring soon ${n('expiring')}` },
            ...(n('inactive') ? [{ value: 'inactive' as const, label: `Inactive ${n('inactive')}` }] : []),
          ]}
        />
        <FilterSelect label="Category" value={cat} onChange={setCat}>
          <option value="">All categories</option>
          {categories.map((c) => <option key={c} value={c}>{c}</option>)}
        </FilterSelect>
        <DateRange today={today} from={r.from} to={r.to} preset={r.preset} onChange={setRange} />
      </div>

      {stockQ.isError ? (
        <ErrorBlock error={stockQ.error} onRetry={() => void stockQ.refetch()} />
      ) : (
        <div className="grid items-start gap-5 min-[1280px]:grid-cols-[minmax(0,1fr)_370px]">
        <div className="flex min-w-0 flex-col gap-2">
          <DataTable
            columns={columns}
            data={rows}
            loading={stockQ.isLoading}
            sortable
            dense
            toolbar={false}
            columnChooser
            columnVisibility={HIDDEN_AT_FIRST}
            onRowClick={(x) => setOpenId(x.id)}
            isRowSelected={(x) => picked.has(x.id) || (wide && x.id === side?.id)}
            pageSize={50}
            empty={
              <EmptyState
                icon={Package}
                title={all.length ? 'No items match these filters.' : 'No dry items yet'}
                description={all.length ? 'Clear a filter to see more.' : 'Add items in Store Items, then receive stock.'}
                className="border-0"
              />
            }
          />
          {!stockQ.isLoading && (
            <div className="flex flex-wrap items-baseline justify-between gap-2 rounded-xl bg-muted/60 px-4 py-2.5 text-sm">
              <span className="text-[12px] font-bold text-muted-foreground">{plural(rows.length, 'item')} · stock value at cost</span>
              <span className="font-extrabold tabular-nums">{rs(value)}</span>
            </div>
          )}
          <span className="text-sm text-muted-foreground">The bar is full at 14 days of use plus the low-stock level. The dates change the opening, received and issued figures only.</span>
        </div>
        {wide && side && (
          <Card className="sticky top-4 max-h-[calc(100dvh-6rem)] overflow-y-auto">
            <StoreItemDetail key={side.id} row={side} {...panel} />
          </Card>
        )}
        </div>
      )}

      <Card>
        <CardHead
          title="Recent adjustments"
          right={adjQ.data && adjQ.data.total > adjQ.data.rows.length ? (
            <span className="text-xs text-muted-foreground">Latest {adjQ.data.rows.length} of {adjQ.data.total} · full list in Reports</span>
          ) : null}
        />
        <div className="p-3">
          {adjQ.isError ? (
            <ErrorBlock error={adjQ.error} onRetry={() => void adjQ.refetch()} />
          ) : (
            <DataTable
              columns={adjColumns}
              data={adjQ.data?.rows ?? []}
              loading={adjQ.isLoading}
              sortable
              toolbar={false}
              pager={false}
              pageSize={20}
              empty={<EmptyState icon={BookOpen} title="No adjustments in this date range." className="border-0" />}
            />
          )}
        </div>
      </Card>

      {adjusting && (
        <AdjustDialog
          key={adjusting[0]}
          token={token}
          today={today}
          initialItemId={adjusting[0]!}
          left={adjusting.length - 1}
          canOpening={can('opening')}
          onSaved={() => setAdjusting(adjusting.length > 1 ? adjusting.slice(1) : null)}
          onClose={() => setAdjusting(null)}
        />
      )}

      {!wide && <StoreItemPanel row={open} {...panel} onClose={() => setOpenId(null)} />}

      <PrintPortal active={printing}>
        <StoreStockPrintSheet rows={printRows} from={r.from} to={r.to} storeCode={session.me.data?.store.storeCode ?? ''} />
      </PrintPortal>

      {chosen.length > 0 && (
        <FloatingBar label={`${chosen.length} selected`} onClear={() => setPicked(new Set())} clearLabel="Clear selection">
          <BarButton onClick={exportPicked}><Download className="h-4 w-4" />Export</BarButton>
          <BarButton onClick={() => printThese(chosen)}><Printer className="h-4 w-4" />Print</BarButton>
          {canAdjust && (
            <BarButton onClick={() => setAdjusting(chosen.map((x) => x.id))}><SlidersHorizontal className="h-4 w-4" />Adjust</BarButton>
          )}
        </FloatingBar>
      )}
    </StorePage>
  );
}

// ── Stock Adjustment dialog ──────────────────────────────────────────────────

const SPECIAL_IN = new Set([STORE_RETURN_REASON, STORE_OPENING_REASON]);

function AdjustDialog({ token, today, initialItemId, left, canOpening, onSaved, onClose }: {
  token: string;
  today: string;
  initialItemId: string;
  /** Ticked items still to come after this one; the page opens the next on save. */
  left: number;
  canOpening: boolean;
  onSaved: () => void;
  onClose: () => void;
}) {
  const itemsQ = useStoreItems(token, true);
  const lookupsQ = useStoreLookups(token);
  const adjustM = useAdjustStock(token);
  /** One key per submission; kept while the SAME submission is retried. */
  const last = useRef<{ body: string; key: string } | null>(null);

  const reasons = useMemo(() => {
    const base = (lookupsQ.data ?? []).filter((l) => l.kind === 'adjust_reason' && l.isActive).map((l) => l.value).filter((v) => !SPECIAL_IN.has(v));
    return [...base, STORE_RETURN_REASON, ...(canOpening ? [STORE_OPENING_REASON] : [])];
  }, [lookupsQ.data, canOpening]);

  const [itemId, setItemId] = useState(initialItemId);
  const [dir, setDir] = useState<'in' | 'out'>('out');
  const [qtyS, setQtyS] = useState('');
  const [reasonPick, setReason] = useState('');
  const [note, setNote] = useState('');
  const [tried, setTried] = useState(false);

  const reason = reasonPick || reasons[0] || '';
  const forcedIn = SPECIAL_IN.has(reason);
  const direction: 'in' | 'out' = forcedIn ? 'in' : dir;
  const items: StoreItem[] = itemsQ.data ?? [];
  const it = items.find((i) => i.id === itemId) ?? null;
  const unit = it?.baseUnit ?? 'base unit';
  const avail = it?.availableQty ?? 0;
  const committed = it?.committedQty ?? 0;
  const n = Number(qtyS) > 0 ? Number(qtyS) : 0;
  const after = avail + (direction === 'out' ? -n : n);

  const input: StoreAdjustInput = { itemId, direction, qty: qtyS === '' ? NaN : Number(qtyS), reason, note: note.trim() || null };
  const parsed = StoreAdjustInputSchema.safeParse(input);
  const errs: Record<string, string> = {};
  if (!itemId) errs.itemId = 'Select an item.';
  if (!parsed.success) for (const i of parsed.error.issues) errs[String(i.path[0])] ??= i.message;
  if (!errs.qty && it && direction === 'out' && n > avail) errs.qty = `Only ${qty(avail, unit)} in store. Stock can't go below zero.`;
  if (reason === 'Other' && !note.trim()) errs.note = 'Describe the reason.';
  const e = (k: string) => (tried ? errs[k] ?? null : null);
  // Over-removal is shown at once, not only after Save: it is the one mistake the hint can't hide.
  const qtyErr = e('qty') ?? (it && direction === 'out' && n > avail ? errs.qty : null);
  const warn = !!(it && n && direction === 'out' && after >= 0 && after < committed);

  const save = () => {
    if (Object.keys(errs).length || !parsed.success) { setTried(true); return; }
    const body = JSON.stringify(parsed.data);
    if (!last.current || last.current.body !== body) last.current = { body, key: newSubmissionKey() };
    adjustM.mutate({ input: parsed.data, key: last.current.key }, {
      onSuccess: (adj) => {
        last.current = null;
        const sign = adj.direction === 'out' ? '−' : '+';
        toast.success(`${adj.adjNo} saved. ${adj.itemName ?? it?.name ?? 'Item'} ${sign}${qty(adj.qty, adj.baseUnit ?? unit)}.`);
        onSaved();
      },
      onError: (err) => toast.error(errorMessage(err)),
    });
  };

  return (
    <Dialog open onOpenChange={(o) => !o && !adjustM.isPending && onClose()}>
      <DialogContent className="md:max-w-[560px]">
        <DialogHeader>
          <DialogTitle>Stock Adjustment</DialogTitle>
          <DialogDescription>Dated {fd(today)} · adjustment ID assigned on save{left > 0 ? ` · ${plural(left, 'more item')} after this` : ''}</DialogDescription>
        </DialogHeader>
        {itemsQ.isError ? (
          <ErrorBlock error={itemsQ.error} onRetry={() => void itemsQ.refetch()} />
        ) : (
          <div className="flex flex-col gap-3">
            <Field
              label="Item"
              required
              error={e('itemId')}
              hint={it ? `${qty(avail, unit)} in store · ${qty(committed, unit)} committed` : itemsQ.isLoading ? 'Loading items…' : undefined}
            >
              <select className={inputCls(!!e('itemId'))} value={itemId} onChange={(x) => setItemId(x.target.value)}>
                <option value="">Select item</option>
                {items.map((i) => (
                  <option key={i.id} value={i.id}>{i.name} · {i.itemNo}{i.status === 'active' ? '' : ' (inactive)'}</option>
                ))}
              </select>
            </Field>

            <div role="radiogroup" aria-label="Direction" className="grid grid-cols-2 gap-0.5 rounded-lg bg-muted p-0.5">
              {([['out', '− Remove stock'], ['in', '+ Add stock']] as const).map(([k, label]) => {
                const on = direction === k;
                const off = k === 'out' && forcedIn;
                return (
                  <button
                    key={k}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    disabled={off}
                    title={off ? `${reason} always adds stock` : undefined}
                    onClick={() => setDir(k)}
                    className={cn(
                      'h-9 rounded-md text-[13px] font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-40',
                      on ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground',
                    )}
                  >
                    {label}
                  </button>
                );
              })}
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <Field
                label={`Quantity (${unit})`}
                required
                error={qtyErr}
                hint={it && n ? `New balance ${qty(after, unit)}` : 'In the item base unit'}
              >
                <input
                  inputMode="decimal"
                  className={inputCls(!!qtyErr)}
                  value={qtyS}
                  onChange={(x) => setQtyS(x.target.value.replace(/[^\d.]/g, ''))}
                  placeholder="0"
                />
              </Field>
              <Field label="Reason" required error={e('reason')} hint={forcedIn ? 'Adds stock back into the store.' : undefined}>
                <select className={inputCls(!!e('reason'))} value={reason} onChange={(x) => setReason(x.target.value)}>
                  {reasons.map((v) => <option key={v} value={v}>{v}</option>)}
                </select>
              </Field>
            </div>

            <Field label="Note" required={reason === 'Other'} optional={reason !== 'Other'} error={e('note')}>
              <input className={inputCls(!!e('note'))} value={note} onChange={(x) => setNote(x.target.value)} placeholder="What happened" maxLength={300} />
            </Field>

            {warn && (
              <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-[13px] text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
                This leaves {qty(after, unit)}, less than the {qty(committed, unit)} already approved for Production. Store will need to undo an approval.
              </div>
            )}
          </div>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={adjustM.isPending}>{left > 0 ? 'Stop' : 'Cancel'}</Button>
          <Button onClick={save} disabled={adjustM.isPending || itemsQ.isLoading}>{adjustM.isPending ? 'Saving…' : left > 0 ? 'Save and next' : 'Save Adjustment'}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
