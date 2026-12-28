'use client';

import { useState, type ReactNode } from 'react';
import type { BranchProductionOrder } from '@mb/shared';
import { PHONE_CELL, PHONE_FIGURE, PHONE_SMALL, PhoneTable } from '@/components/shared/PhoneTable';
import { cn } from '@/lib/utils';
import { effectiveQty, fulfilledTotals, isVerified, livePackingItems, requestedTotals } from '@/utils/demandLines';

/** Products shown before "+N more". */
const MAX_ITEMS = 4;

export interface DemandPhoneTableProps {
  order: BranchProductionOrder;
  status: ReactNode;
  /** The row's own buttons (View, Demand, Edit, Delete). */
  actions: ReactNode;
  onView: () => void;
}

/** One demand as a single table, in the Sales list's phone layout (see SalePhoneTable). */
export function DemandPhoneTable({ order, status, actions, onView }: DemandPhoneTableProps) {
  const [open, setOpen] = useState(false);
  // Asked for or sent: a line cut to 0 stays, so Qty adds up to its total.
  const all = (order.items ?? []).filter((it) => Number(it.qty) > 0 || effectiveQty(it) > 0);
  const items = open ? all : all.slice(0, MAX_ITEMS);
  const lines = items.length ? items : [null];
  const last = lines.length - 1;
  const verified = isVerified(order);
  const asked = requestedTotals(order);
  const counted = fulfilledTotals(order);
  const packing = livePackingItems(order.packingItems).length;
  const tone = (got: number, want: number) =>
    got < want ? 'text-amber-600 dark:text-amber-400' : got > want ? 'text-emerald-600 dark:text-emerald-400' : undefined;

  return (
    <PhoneTable
      label={`Demand ${order.demandNumber}`}
      onOpen={onView}
      header={
        <>
          <div className="min-w-0">
            <p className="font-mono text-[15px] leading-5 font-semibold">{order.demandNumber}</p>
            <p className={PHONE_SMALL}>{[order.date, order.time].filter(Boolean).join(' · ')}</p>
            <p className={PHONE_SMALL}>Required {order.requiredDate ?? '—'}</p>
          </div>
          <div className="shrink-0">{status}</div>
        </>
      }
      columns={[
        { label: 'Products', width: 190 },
        { label: 'Qty', width: 50, right: true },
        { label: 'Verified', width: 60, right: true },
      ]}
    >
      {lines.map((item, i) => {
        const pad = cn(i > 0 && 'pt-0', i < last && 'pb-1.5');
        // A line Production added was never asked for: no Qty of its own.
        const want = item && !item.addedByProduction ? Number(item.qty) || 0 : 0;
        const got = item ? effectiveQty(item) : 0;
        return (
          <tr key={i}>
            <td className={cn(PHONE_CELL, pad)}>
              {item?.productName ?? '—'}
              {i === last && all.length > MAX_ITEMS && (
                <button type="button" onClick={() => setOpen((v) => !v)} className="block min-h-9 text-left text-[12px] font-semibold text-primary">
                  {open ? 'Show less' : `+${all.length - MAX_ITEMS} more`}
                </button>
              )}
            </td>
            <td className={cn(PHONE_CELL, 'text-right tabular-nums', pad)}>{want || '—'}</td>
            <td className={cn(PHONE_CELL, 'text-right tabular-nums', pad, verified && item && tone(got, want))}>{verified && item ? got : '—'}</td>
          </tr>
        );
      })}
      <tr className="border-t">
        <td className={cn(PHONE_CELL, 'font-semibold')}>
          Total
          <span className={cn(PHONE_SMALL, 'font-normal')}>
            {verified && counted.products !== asked.products ? `${counted.products} of ${asked.products}` : asked.products} products
            {packing > 0 && ` · ${packing} packing`}
          </span>
        </td>
        <td className={cn(PHONE_CELL, PHONE_FIGURE)}>{asked.qty.toLocaleString()}</td>
        <td className={cn(PHONE_CELL, PHONE_FIGURE, verified && tone(counted.qty, asked.qty))}>{verified ? counted.qty.toLocaleString() : '—'}</td>
      </tr>
      {order.cancelReason && (
        <tr className="border-t">
          <td colSpan={3} className={PHONE_CELL}><span className="font-semibold">Reason:</span> {order.cancelReason}</td>
        </tr>
      )}
      <tr className="border-t">
        <td colSpan={3} className="px-1 py-1">{actions}</td>
      </tr>
    </PhoneTable>
  );
}
