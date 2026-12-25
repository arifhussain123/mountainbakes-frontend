'use client';

import type { ReactNode } from 'react';
import Link from 'next/link';
import { X } from 'lucide-react';
import type { StoreItem } from '@mb/shared';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Skeleton } from '@/components/ui/skeleton';
import { useStoreItemLedger } from '@/lib/store';
import { cn } from '@/lib/utils';
import { ROUTES } from '@/utils/routes';
import { ErrorBlock, Pill, fd, linkBtn, qty, rs, stockTone, titleCase } from './parts';
import { usageByDay } from './stock-model';

/** Before the Store existed, so the ledger always starts at the first movement. */
const START = '2000-01-01';

interface Props {
  token: string;
  item: StoreItem;
  today: string;
  canReceive: boolean;
  /** More buttons for this item (Admin's). */
  actions?: ReactNode;
  onClose: () => void;
}

const codes = (i: StoreItem) => `${i.itemCode} · ${i.itemNo} · ${i.category}`;
const tone = (i: StoreItem) => {
  const t = stockTone(i.status, i.availableQty, i.minStock);
  return t.tone === 'green' ? { ...t, label: 'In stock' } : t;
};

/** Store Items: the chosen item beside the list. */
export function StoreItemDetailPanel(p: Props) {
  const t = tone(p.item);
  return (
    <section aria-label={`Detail of ${p.item.name}`} className="mb-card flex min-w-0 flex-col gap-4 rounded-2xl border border-border bg-card p-5">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <h2 className="text-2xl font-extrabold leading-tight">{titleCase(p.item.name)}</h2>
          <p className="text-sm text-muted-foreground">{codes(p.item)}</p>
        </div>
        <Pill tone={t.tone} className="mt-1">{t.label}</Pill>
        <button type="button" onClick={p.onClose} aria-label="Close detail" className="-mr-2 -mt-1 flex size-10 items-center justify-center rounded-xl text-muted-foreground hover:bg-muted">
          <X className="size-5" />
        </button>
      </div>
      <DetailBody {...p} />
    </section>
  );
}

/** The same detail over the page, where there is no room beside the list. */
export function StoreItemDetailDialog(p: Props) {
  const t = tone(p.item);
  return (
    <Dialog open onOpenChange={(o) => !o && p.onClose()}>
      <DialogContent className="md:max-w-[640px]">
        <DialogHeader>
          <DialogTitle className="flex flex-wrap items-center gap-2.5 pr-8 text-2xl font-extrabold">
            {titleCase(p.item.name)} <Pill tone={t.tone}>{t.label}</Pill>
          </DialogTitle>
          <DialogDescription>{codes(p.item)}</DialogDescription>
        </DialogHeader>
        <DetailBody {...p} />
      </DialogContent>
    </Dialog>
  );
}

/**
 * One item's total, usage and balance (quantity and amount) in boxes, then the
 * same three date by date. Amounts are what the stock actually cost, from the
 * stock ledger.
 */
function DetailBody({ token, item, today, canReceive, actions }: Props) {
  const q = useStoreItemLedger(token, item.id, START, today);
  const u = item.baseUnit;
  if (q.isError) return <ErrorBlock error={q.error} onRetry={() => void q.refetch()} />;
  if (!q.data) return <div className="grid gap-3"><Skeleton className="h-24 w-full" /><Skeleton className="h-48 w-full" /></div>;

  const { days, sum: s, adjustedQty, adjustedAmount } = usageByDay(q.data.rows);
  const th = 'px-2 py-2.5 text-[13px] font-semibold text-muted-foreground';
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
        <Box label="Total" q={qty(s.totalQty, u)} amount={rs(s.totalAmount)} className="bg-muted" />
        <Box label="Usage" q={qty(s.usageQty, u)} amount={rs(s.usageAmount)}
          className="bg-[#fff4d9] text-[#744e00] dark:bg-amber-500/15 dark:text-amber-200" />
        <Box label="Balance" q={qty(s.balanceQty, u)} amount={rs(s.balanceAmount)}
          className="bg-[#e4f3ea] text-[#1c7449] max-sm:order-first max-sm:col-span-2 dark:bg-emerald-500/15 dark:text-emerald-200" />
      </div>
      {adjustedQty !== 0 || adjustedAmount !== 0 ? (
        <p className="text-sm text-muted-foreground">Total includes stock adjustments of {qty(adjustedQty, u)} ({rs(adjustedAmount)}).</p>
      ) : null}
      <div className="max-h-[46vh] overflow-auto">
        <table className="w-full border-collapse text-[15px]">
          <thead className="sticky top-0">
            <tr>
              <th className={cn(th, 'text-left')}>Date</th>
              <th className={cn(th, 'text-right')}>Total</th>
              <th className={cn(th, 'text-right')}>Usage</th>
              <th className={cn(th, 'text-right')}>Balance</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {days.map((d) => (
              <tr key={d.date}>
                <td className="whitespace-nowrap px-2 py-2.5 text-sm font-semibold">{fd(d.date)}</td>
                <Cell q={qty(d.totalQty, u)} amount={rs(d.totalAmount)} />
                {d.usageQty ? <Cell q={qty(d.usageQty, u)} amount={rs(d.usageAmount)} /> : <td className="px-2 py-2.5 text-right text-sm text-muted-foreground">None</td>}
                <Cell q={qty(d.balanceQty, u)} amount={rs(d.balanceAmount)} />
              </tr>
            ))}
            {!days.length && (
              <tr><td colSpan={4} className="px-2 py-8 text-center text-muted-foreground">No stock received or used yet.</td></tr>
            )}
          </tbody>
        </table>
      </div>
      <div className="flex flex-wrap gap-2">
        {canReceive && item.status === 'active' && (
          <Link href={`${ROUTES.STORE_RECEIVING}?item=${item.id}`} className={linkBtn()}>Receive more</Link>
        )}
        <Link href={`${ROUTES.STORE_LEDGER}?item=${item.id}`} className={linkBtn('outline')}>Full ledger</Link>
      </div>
      {actions && <div className="border-t border-border pt-4">{actions}</div>}
    </div>
  );
}

function Cell({ q, amount }: { q: string; amount: string }) {
  return (
    <td className="whitespace-nowrap px-2 py-2.5 text-right tabular-nums">
      <b className="block leading-tight">{q}</b>
      <span className="text-[13px] text-muted-foreground">{amount}</span>
    </td>
  );
}

function Box({ label, q, amount, className }: { label: string; q: string; amount: string; className: string }) {
  return (
    <div className={cn('min-w-0 rounded-[14px] px-4 py-3', className)}>
      <div className="text-sm font-semibold">{label}</div>
      <div className="text-[22px] font-extrabold leading-tight tabular-nums">{q}</div>
      <div className="text-[15px] font-semibold tabular-nums">{amount}</div>
    </div>
  );
}
