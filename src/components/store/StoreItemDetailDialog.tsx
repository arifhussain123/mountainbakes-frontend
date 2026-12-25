'use client';

import type { StoreItem } from '@mb/shared';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Skeleton } from '@/components/ui/skeleton';
import { useStoreItemLedger } from '@/lib/store';
import { cn } from '@/lib/utils';
import { ErrorBlock, fd, num, qty, rs, titleCase } from './parts';
import { usageByDay } from './stock-model';

/** Before the Store existed, so the ledger always starts at the first movement. */
const START = '2000-01-01';

/**
 * Store Items → Detail: one item's total, usage and balance (quantity and
 * amount) in boxes, then the same three date by date. Amounts are what the
 * stock actually cost, from the stock ledger.
 */
export function StoreItemDetailDialog({ token, item, today, onClose }: {
  token: string;
  item: StoreItem;
  today: string;
  onClose: () => void;
}) {
  const q = useStoreItemLedger(token, item.id, START, today);
  const u = item.baseUnit;
  const data = q.data ? usageByDay(q.data.rows) : null;
  const s = data?.sum;

  const th = 'border border-border px-3 py-2 text-xs font-semibold whitespace-nowrap';
  const td = 'border border-border px-3 py-2 whitespace-nowrap text-right tabular-nums';
  const left = 'text-left';

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="md:max-w-[860px]">
        <DialogHeader>
          <DialogTitle>{titleCase(item.name)}</DialogTitle>
          <DialogDescription>{item.itemNo} · {item.itemCode} · {item.category}</DialogDescription>
        </DialogHeader>
        {q.isError ? (
          <ErrorBlock error={q.error} onRetry={() => void q.refetch()} />
        ) : !data || !s ? (
          <div className="grid gap-3"><Skeleton className="h-24 w-full" /><Skeleton className="h-48 w-full" /></div>
        ) : (
          <div className="flex min-w-0 flex-col gap-4">
            <div className="grid gap-2.5 sm:grid-cols-3">
              <Box label="Total" q={qty(s.totalQty, u)} amount={rs(s.totalAmount)} />
              <Box label="Usage" q={qty(s.usageQty, u)} amount={rs(s.usageAmount)} />
              <Box label="Balance" q={qty(s.balanceQty, u)} amount={rs(s.balanceAmount)} />
            </div>
            {data.adjustedQty !== 0 || data.adjustedAmount !== 0 ? (
              <p className="text-[13px] text-muted-foreground">
                Total includes stock adjustments of {qty(data.adjustedQty, u)} ({rs(data.adjustedAmount)}).
              </p>
            ) : null}
            <div className="max-h-[45vh] overflow-auto rounded-lg border border-border">
              <table className="w-full min-w-[720px] border-collapse text-[13.5px]">
                <thead className="sticky top-0 bg-muted">
                  <tr>
                    <th className={cn(th, left)}>Sr</th>
                    <th className={cn(th, left)}>Date</th>
                    <th className={cn(th, 'text-right')}>Total Qty</th>
                    <th className={cn(th, 'text-right')}>Total Amount</th>
                    <th className={cn(th, 'text-right')}>Usage Qty</th>
                    <th className={cn(th, 'text-right')}>Usage Amount</th>
                    <th className={cn(th, 'text-right')}>Balance Qty</th>
                    <th className={cn(th, 'text-right')}>Balance Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {data.days.map((d, i) => (
                    <tr key={d.date}>
                      <td className={cn(td, left)}>{i + 1}</td>
                      <td className={cn(td, left)}>{fd(d.date)}</td>
                      <td className={td}>{num(d.totalQty)}</td>
                      <td className={td}>{rs(d.totalAmount)}</td>
                      <td className={td}>{d.usageQty ? num(d.usageQty) : '—'}</td>
                      <td className={td}>{d.usageQty ? rs(d.usageAmount) : '—'}</td>
                      <td className={cn(td, 'font-semibold')}>{num(d.balanceQty)}</td>
                      <td className={cn(td, 'font-semibold')}>{rs(d.balanceAmount)}</td>
                    </tr>
                  ))}
                  {!data.days.length && (
                    <tr><td colSpan={8} className="px-3 py-7 text-center text-muted-foreground">No stock received or used yet.</td></tr>
                  )}
                </tbody>
                {data.days.length > 0 && (
                  <tfoot className="bg-muted font-bold">
                    <tr>
                      <td colSpan={2} className={cn(td, left)}>Total ({u})</td>
                      <td className={td}>{num(s.totalQty)}</td>
                      <td className={td}>{rs(s.totalAmount)}</td>
                      <td className={td}>{num(s.usageQty)}</td>
                      <td className={td}>{rs(s.usageAmount)}</td>
                      <td className={td}>{num(s.balanceQty)}</td>
                      <td className={td}>{rs(s.balanceAmount)}</td>
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
          </div>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Close</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function Box({ label, q, amount }: { label: string; q: string; amount: string }) {
  return (
    <div className="min-w-0 rounded-xl border border-border bg-muted/50 px-3.5 py-3">
      <div className="text-[13px] font-semibold text-muted-foreground">{label}</div>
      <div className="mt-1 flex flex-wrap items-baseline justify-between gap-x-3">
        <span className="text-lg font-bold tabular-nums">{q}</span>
        <span className="text-[15px] font-semibold tabular-nums">{amount}</span>
      </div>
    </div>
  );
}
