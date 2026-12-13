'use client';

import { useMemo, useState } from 'react';
import { Download, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { businessDateStr } from '@mb/shared';
import { useAuth } from '@/hooks/useAuth';
import { useBranches, useProducts, useReturnStock, useReturnStockMovements } from '@/lib/queries';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Pagination } from '@/components/data-engine/Pagination';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { cn } from '@/lib/utils';
import { apiCall } from '@/utils/api';
import { saveBlob } from '@/utils/saveBlob';
import { formatDate } from '@/utils/date';
import { BranchReturnStockPanel } from './BranchReturnStockPanel';
import { BranchReturnSummary } from './BranchReturnSummary';

/**
 * Production → Return Stock.
 *
 * Everything branches have sent back, in its own inventory. An accepted return
 * lands here and nowhere else: it is NOT added to the Production Stock balance
 * and NOT added back to the branch's stock. This page only reads; nothing on it
 * moves stock.
 *
 * The totals sit above the tabs and are the same whichever tab is open. Tabs:
 * per product (the same panel the Production Stock page shows), per branch (a
 * breakdown of that total, never added to it), and every return item.
 */

const ALL = 'all';

function StatCard({ label, value, hint }: { label: string; value: number | string; hint?: string }) {
  return (
    <div className="rounded-lg border bg-card p-3">
      <p className="text-xs uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className="mt-1 text-xl font-semibold tabular-nums">{value}</p>
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

export function ProductionReturnStockPage() {
  const { token } = useAuth();
  const today = businessDateStr();
  const [date, setDate] = useState(today);
  const isToday = date === today;

  const stockQ = useReturnStock(token, date);
  const stockRows = stockQ.data ?? [];
  const onHand = stockRows.reduce((s, r) => s + r.balance, 0);
  const returnedOnDay = stockRows.reduce((s, r) => s + r.returnedToday, 0);
  const productsHeld = stockRows.filter((r) => r.balance !== 0).length;

  // ── All return items (the ledger) ──────────────────────────────────────────
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [productId, setProductId] = useState(ALL);
  const [branchId, setBranchId] = useState(ALL);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);
  const [tab, setTab] = useState<'stock' | 'branches' | 'items'>('stock');

  const productsQ = useProducts(token);
  const branchesQ = useBranches(token);

  const productItems = useMemo(
    () => [
      { value: ALL, label: 'All products' },
      ...(productsQ.data ?? [])
        .map((p) => ({ value: p.id, label: p.name }))
        .sort((a, b) => a.label.localeCompare(b.label)),
    ],
    [productsQ.data],
  );
  const branchItems = useMemo(
    () => [
      { value: ALL, label: 'All branches' },
      ...(branchesQ.data ?? []).map((b) => ({ value: b.id, label: b.name })),
    ],
    [branchesQ.data],
  );

  const movesQ = useReturnStockMovements(token, {
    from: from || undefined,
    to: to || undefined,
    productId: productId === ALL ? undefined : productId,
    branchId: branchId === ALL ? undefined : branchId,
    limit: pageSize,
    offset: (page - 1) * pageSize,
  });
  const moves = movesQ.data?.rows ?? [];
  const total = movesQ.data?.total ?? 0;
  const filtered = !!from || !!to || productId !== ALL || branchId !== ALL;

  /** The whole filtered list as Excel — every matching item, not just this page. */
  const [exporting, setExporting] = useState(false);
  async function exportItems() {
    setExporting(true);
    try {
      const qs = new URLSearchParams();
      if (from) qs.set('from', from);
      if (to) qs.set('to', to);
      if (productId !== ALL) qs.set('productId', productId);
      if (branchId !== ALL) qs.set('branchId', branchId);
      const query = qs.toString();
      const blob = await apiCall<Blob>(`/api/return-stock/movements/export${query ? `?${query}` : ''}`, {}, token);
      const scope = from || to ? `${from || 'start'}_to_${to || today}` : `all-time-${today}`;
      saveBlob(blob, `mountain-bakes-return-items-${scope}.xlsx`);
      toast.success('Excel exported');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Export failed');
    } finally {
      setExporting(false);
    }
  }

  /** Any filter change goes back to page 1, so a narrower result never opens on an empty page. */
  function onFilter<T>(set: (v: T) => void) {
    return (v: T) => { set(v); setPage(1); };
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold">Return Stock</h2>
          <p className="max-w-2xl text-sm text-muted-foreground">
            Every item branches have returned. Return Stock is kept separate: it is not added to
            the Production Stock balance and not added back to branch stock.
          </p>
        </div>
        <div className="flex items-end gap-2">
          <div className="space-y-1">
            <label className="text-xs text-muted-foreground">Day</label>
            <Input type="date" value={date} max={today} className="h-9"
              onChange={(e) => setDate(e.target.value || today)} />
          </div>
          {!isToday && (
            <Button variant="outline" className="h-9" onClick={() => setDate(today)}>Back to today</Button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <StatCard
          label="Return Stock on hand"
          value={stockQ.isLoading ? '…' : onHand}
          hint={isToday ? 'All returns, right now' : `End of ${formatDate(date)}`}
        />
        <StatCard label="Products held" value={stockQ.isLoading ? '…' : productsHeld} />
        <StatCard
          label={isToday ? 'Returned today' : 'Returned that day'}
          value={stockQ.isLoading ? '…' : returnedOnDay}
        />
      </div>

      <Tabs value={tab} onValueChange={(v) => setTab(v as typeof tab)}>
        <TabsList>
          <TabsTrigger value="stock">By Product</TabsTrigger>
          <TabsTrigger value="branches">By Branch</TabsTrigger>
          <TabsTrigger value="items">All Return Items</TabsTrigger>
        </TabsList>

        <TabsContent value="stock" className="mt-4">
          <BranchReturnStockPanel date={date} isToday={isToday} hideTotal />
        </TabsContent>

        <TabsContent value="branches" className="mt-4">
          <BranchReturnSummary
            onViewItems={(id) => {
              setFrom(''); setTo(''); setProductId(ALL); setBranchId(id); setPage(1);
              setTab('items');
            }}
          />
        </TabsContent>

        <TabsContent value="items" className="mt-4">
          <section className="space-y-3 rounded-xl border bg-card p-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h3 className="text-base font-semibold">All Return Items</h3>
                <p className="text-xs text-muted-foreground">
                  One row for each return accepted into Return Stock, newest first.
                  {!filtered && total > 0 && ` ${total} in total.`}
                </p>
              </div>
              <Button variant="outline" className="h-9" onClick={exportItems} disabled={exporting || total === 0}>
                {exporting ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <Download className="mr-1.5 h-4 w-4" />}
                Export Excel
              </Button>
            </div>

            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <div className="space-y-1">
                <label className="text-xs text-muted-foreground">From</label>
                <Input type="date" value={from} max={to || undefined} className="h-9"
                  onChange={(e) => onFilter(setFrom)(e.target.value)} />
              </div>
              <div className="space-y-1">
                <label className="text-xs text-muted-foreground">To</label>
                <Input type="date" value={to} min={from || undefined} className="h-9"
                  onChange={(e) => onFilter(setTo)(e.target.value)} />
              </div>
              <div className="space-y-1">
                <label className="text-xs text-muted-foreground">Product</label>
                <Select items={productItems} value={productId} onValueChange={(v) => v && onFilter(setProductId)(v)}>
                  <SelectTrigger className="h-9 w-full"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {productItems.map((p) => <SelectItem key={p.value} value={p.value}>{p.label}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <label className="text-xs text-muted-foreground">Branch</label>
                <Select items={branchItems} value={branchId} onValueChange={(v) => v && onFilter(setBranchId)(v)}>
                  <SelectTrigger className="h-9 w-full"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {branchItems.map((b) => <SelectItem key={b.value} value={b.value}>{b.label}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
            </div>
            {filtered && (
              <Button variant="ghost" size="sm" className="h-8 px-2"
                onClick={() => { setFrom(''); setTo(''); setProductId(ALL); setBranchId(ALL); setPage(1); }}>
                Clear filters
              </Button>
            )}

            <div className="overflow-x-auto rounded-lg border">
              <table className="w-full min-w-[760px] text-sm">
                <thead className="bg-muted text-left text-xs">
                  <tr>
                    <th className="px-3 py-2 font-medium">Date</th>
                    <th className="px-3 py-2 font-medium">Product</th>
                    <th className="px-3 py-2 font-medium">Branch</th>
                    <th className="px-3 py-2 text-right font-medium">Qty</th>
                    <th className="px-3 py-2 font-medium">Reason</th>
                    <th className="px-3 py-2 font-medium">Accepted by</th>
                    <th className="px-3 py-2 text-right font-medium">Return Stock after</th>
                  </tr>
                </thead>
                <tbody>
                  {movesQ.isLoading && moves.length === 0 &&
                    Array.from({ length: 6 }).map((_, i) => (
                      <tr key={i} className="border-t"><td colSpan={7} className="px-3 py-2"><Skeleton className="h-5 w-full" /></td></tr>
                    ))}
                  {movesQ.isError && (
                    <tr className="border-t"><td colSpan={7} className="px-3 py-10 text-center text-muted-foreground">Return items could not be loaded.</td></tr>
                  )}
                  {!movesQ.isLoading && !movesQ.isError && moves.length === 0 && (
                    <tr className="border-t">
                      <td colSpan={7} className="px-3 py-10 text-center text-muted-foreground">
                        {filtered ? 'No return items match these filters.' : 'No returns yet.'}
                      </td>
                    </tr>
                  )}
                  {moves.map((m) => (
                    <tr key={m.id} className="border-t hover:bg-muted/40">
                      <td className="whitespace-nowrap px-3 py-2 text-xs tabular-nums text-muted-foreground">
                        {formatDate(m.businessDate)}
                      </td>
                      <td className="px-3 py-2 font-medium">{m.productName}</td>
                      <td className="px-3 py-2 text-muted-foreground">{m.branchName ?? '—'}</td>
                      <td className={cn(
                        'px-3 py-2 text-right font-medium tabular-nums',
                        m.qty > 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400',
                      )}>
                        {m.qty > 0 ? `+${m.qty}` : m.qty}
                        {m.type === 'transfer_out' && <p className="text-xs font-normal text-muted-foreground">transferred out</p>}
                      </td>
                      <td className="max-w-[240px] px-3 py-2 text-xs text-muted-foreground">{m.reason || '—'}</td>
                      <td className="px-3 py-2 text-xs text-muted-foreground">
                        {m.createdByName === 'migration 139' ? 'Moved from Production Stock (3 Oct 2026)' : (m.createdByName ?? '—')}
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums text-muted-foreground">{m.balanceAfter}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <Pagination
              page={page}
              pageSize={pageSize}
              total={total}
              onPageChange={setPage}
              onPageSizeChange={(n) => { setPageSize(n); setPage(1); }}
              loading={movesQ.isLoading}
            />
          </section>
        </TabsContent>
      </Tabs>
    </div>
  );
}
