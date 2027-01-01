'use client';

import { Fragment, useState } from 'react';
import { ChevronDown, ChevronRight, Download, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { businessDateStr } from '@mb/shared';
import { apiCall } from '@/utils/api';
import { saveBlob } from '@/utils/saveBlob';
import { useAuth } from '@/hooks/useAuth';
import { useReturnStockByBranch } from '@/lib/queries';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { formatDate } from '@/utils/date';

/**
 * Return Stock → By Branch.
 *
 * Which branch each return came from. This is a BREAKDOWN of the Return Stock
 * total, never a second balance: the branch rows add up to everything returned
 * in, and returned in − transferred out = Return Stock on hand. Transfers carry
 * no branch, so they are shown once below the table, never charged to a branch.
 */
export function BranchReturnSummary({ onViewItems }: { onViewItems: (branchId: string) => void }) {
  const { token } = useAuth();
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);

  const q = useReturnStockByBranch(token, from || undefined, to || undefined);
  const rows = q.data?.rows ?? [];
  const returnedIn = q.data?.returnedIn ?? 0;
  const transferredOut = q.data?.transferredOut ?? 0;
  const totalReturns = rows.reduce((s, r) => s + r.returns, 0);
  const filtered = !!from || !!to;

  /** The same summary as Excel, for the dates picked on this tab. */
  async function exportExcel() {
    setExporting(true);
    try {
      const qs = new URLSearchParams();
      if (from) qs.set('from', from);
      if (to) qs.set('to', to);
      const query = qs.toString();
      const blob = await apiCall<Blob>(`/api/return-stock/by-branch/export${query ? `?${query}` : ''}`, {}, token);
      const scope = filtered ? `${from || 'start'}_to_${to || businessDateStr()}` : `all-time-${businessDateStr()}`;
      saveBlob(blob, `mountain-bakes-return-stock-by-branch-${scope}.xlsx`);
      toast.success('Excel exported');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Export failed');
    } finally {
      setExporting(false);
    }
  }

  return (
    <section className="space-y-3 rounded-xl border bg-card p-4">
      <div>
        <h3 className="text-base font-semibold">Returns by Branch</h3>
        <p className="text-xs text-muted-foreground">
          Where the Return Stock came from. This splits the same total by branch; it does not add
          anything to it.
        </p>
      </div>

      <div className="flex flex-wrap items-end gap-2">
        <div className="space-y-1">
          <label className="text-xs text-muted-foreground">From</label>
          <Input type="date" value={from} max={to || undefined} className="h-9"
            onChange={(e) => setFrom(e.target.value)} />
        </div>
        <div className="space-y-1">
          <label className="text-xs text-muted-foreground">To</label>
          <Input type="date" value={to} min={from || undefined} className="h-9"
            onChange={(e) => setTo(e.target.value)} />
        </div>
        {filtered && (
          <Button variant="ghost" size="sm" className="h-9 px-2" onClick={() => { setFrom(''); setTo(''); }}>
            All time
          </Button>
        )}
        <Button variant="outline" className="ml-auto h-9" onClick={exportExcel}
          disabled={exporting || rows.length === 0}>
          {exporting ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <Download className="mr-1.5 h-4 w-4" />}
          Export Excel
        </Button>
      </div>

      <div className="overflow-x-auto rounded-lg border bg-card">
        <table className="w-full min-w-[640px] text-sm">
          <thead className="bg-muted text-left text-xs">
            <tr>
              <th className="px-3 py-2 font-medium">Branch</th>
              <th className="px-3 py-2 text-right font-medium">Returns</th>
              <th className="px-3 py-2 text-right font-medium">Units</th>
              <th className="px-3 py-2 text-right font-medium">Share</th>
              <th className="px-3 py-2 text-right font-medium">Products</th>
              <th className="px-3 py-2 font-medium">Last return</th>
              <th className="px-3 py-2" />
            </tr>
          </thead>
          <tbody>
            {q.isLoading && rows.length === 0 &&
              Array.from({ length: 5 }).map((_, i) => (
                <tr key={i} className="border-t"><td colSpan={7} className="px-3 py-2"><Skeleton className="h-5 w-full" /></td></tr>
              ))}
            {q.isError && (
              <tr className="border-t"><td colSpan={7} className="px-3 py-10 text-center text-muted-foreground">The branch summary could not be loaded.</td></tr>
            )}
            {!q.isLoading && !q.isError && rows.length === 0 && (
              <tr className="border-t">
                <td colSpan={7} className="px-3 py-10 text-center text-muted-foreground">
                  {filtered ? 'No returns in this period.' : 'No returns yet.'}
                </td>
              </tr>
            )}
            {rows.map((r) => {
              const key = r.branchId ?? 'none';
              const isOpen = open === key;
              return (
                <Fragment key={key}>
                  <tr className="cursor-pointer border-t hover:bg-muted/40" onClick={() => setOpen(isOpen ? null : key)}>
                    <td className="px-3 py-2 font-medium">
                      <span className="inline-flex items-center gap-1">
                        {isOpen ? <ChevronDown className="size-4" /> : <ChevronRight className="size-4" />}
                        {r.branchName}
                      </span>
                      {r.movedUnits > 0 && (
                        <p className="pl-5 text-xs font-normal text-muted-foreground">
                          incl. {r.movedUnits} moved from Production Stock (3 Oct 2026)
                        </p>
                      )}
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums">{r.returns}</td>
                    <td className="px-3 py-2 text-right font-semibold tabular-nums">{r.units}</td>
                    <td className="px-3 py-2 text-right tabular-nums text-muted-foreground">
                      {returnedIn > 0 ? `${Math.round((r.units / returnedIn) * 100)}%` : '—'}
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums">{r.products.length}</td>
                    <td className="whitespace-nowrap px-3 py-2 text-xs text-muted-foreground">
                      {r.lastReturnDate ? formatDate(r.lastReturnDate) : '—'}
                    </td>
                    <td className="px-3 py-2 text-right">
                      {r.branchId && (
                        <Button variant="outline" size="sm" className="h-7 px-2 text-xs"
                          onClick={(e) => { e.stopPropagation(); onViewItems(r.branchId!); }}>
                          View items
                        </Button>
                      )}
                    </td>
                  </tr>
                  {isOpen && (
                    <tr className="border-t bg-muted/20">
                      <td colSpan={7} className="px-3 py-2">
                        <table className="w-full text-xs">
                          <thead className="text-left text-muted-foreground">
                            <tr>
                              <th className="py-1 pl-5 font-medium">Product</th>
                              <th className="py-1 text-right font-medium">Returns</th>
                              <th className="py-1 pr-2 text-right font-medium">Units</th>
                            </tr>
                          </thead>
                          <tbody>
                            {r.products.map((p) => (
                              <tr key={p.productId} className="border-t border-border/50">
                                <td className="py-1 pl-5">{p.productName}</td>
                                <td className="py-1 text-right tabular-nums">{p.returns}</td>
                                <td className="py-1 pr-2 text-right font-medium tabular-nums">{p.units}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
          </tbody>
          {rows.length > 0 && (
            <tfoot className="border-t bg-muted/50 text-sm font-semibold">
              <tr>
                <td className="px-3 py-2">All branches</td>
                <td className="px-3 py-2 text-right tabular-nums">{totalReturns}</td>
                <td className="px-3 py-2 text-right tabular-nums">{returnedIn}</td>
                <td className="px-3 py-2 text-right tabular-nums text-muted-foreground">100%</td>
                <td colSpan={3} />
              </tr>
            </tfoot>
          )}
        </table>
      </div>

      {rows.length > 0 && (
        <p className="text-xs text-muted-foreground">
          {filtered ? (
            <>In this period: {returnedIn} returned from branches, {transferredOut} transferred to Production. The on-hand figure above is the all-time total.</>
          ) : (
            <>
              {returnedIn} returned from branches − {transferredOut} transferred to Production ={' '}
              <span className="font-semibold text-foreground">{returnedIn - transferredOut}</span> in Return Stock on hand.
            </>
          )}
        </p>
      )}
    </section>
  );
}
