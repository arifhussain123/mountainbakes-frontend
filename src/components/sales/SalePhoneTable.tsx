'use client';

import { useState } from 'react';
import { Eye } from 'lucide-react';
import { karachiTimeStr, type Order } from '@mb/shared';
import { ExpandableText } from '@/components/shared/ExpandableText';
import { PHONE_CELL, PHONE_FIGURE, PHONE_SMALL, PhoneTable } from '@/components/shared/PhoneTable';
import { cn } from '@/lib/utils';
import { PAYMENT_METHOD_LABELS, UNPAID_PAYMENT_METHOD } from '@/utils/constants';

/** Products shown before "+N more". */
const MAX_ITEMS = 4;

export interface SalePhoneTableProps {
  order: Order;
  currency: string;
  /** Off for the production counter, which shows no amount per sale (see SalesPage). */
  showAmount: boolean;
  onView: () => void;
}

/** One sale as a single table: the phone view of the Sales list. */
export function SalePhoneTable({ order, currency, showAmount, onView }: SalePhoneTableProps) {
  const [open, setOpen] = useState(false);
  const items = open ? order.items : order.items.slice(0, MAX_ITEMS);
  const lines = items.length ? items : [null];
  const customer = order.customerName || 'Walking Customer';
  const span = lines.length;
  const last = span - 1;

  return (
    <PhoneTable
      label={`Sale ${order.orderNumber}`}
      onOpen={onView}
      columns={[
        { label: 'Customer / Sale ID', width: 88 },
        { label: 'Products', width: 88 },
        { label: 'Quantity', width: 56, right: true },
        ...(showAmount ? [{ label: 'Amount', width: 68, right: true }] : []),
        { label: 'Payment Method', width: 84 },
        { label: 'Comment', width: 130 },
      ]}
    >
      {lines.map((item, i) => (
        <tr key={i}>
          {i === 0 && (
            <td rowSpan={span} className={PHONE_CELL}>
              <span className="block font-semibold">{customer}</span>
              <span className={PHONE_SMALL}>{order.orderNumber}</span>
              {order.createdAt && <span className={PHONE_SMALL}>{karachiTimeStr(new Date(order.createdAt))}</span>}
              {order.customerPhone && <span className={PHONE_SMALL}>{order.customerPhone}</span>}
              <button
                type="button"
                onClick={onView}
                aria-label={`View sale ${order.orderNumber}`}
                className="-mx-1.5 -mb-2.5 flex min-h-11 items-center gap-1 rounded px-1.5 text-[12px] font-semibold text-primary focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
              >
                <Eye className="size-3.5" aria-hidden /> View
              </button>
            </td>
          )}
          <td className={cn(PHONE_CELL, i > 0 && 'pt-0', i < last && 'pb-1.5')}>
            {item?.productName ?? '—'}
            {i === last && order.items.length > MAX_ITEMS && (
              <button type="button" onClick={() => setOpen((v) => !v)} className="block min-h-9 text-left text-[12px] font-semibold text-primary">
                {open ? 'Show less' : `+${order.items.length - MAX_ITEMS} more`}
              </button>
            )}
          </td>
          {/* The last cell of the 2nd row on, but not of the table: it keeps its divider. */}
          <td className={cn(PHONE_CELL, 'text-right tabular-nums last:border-r', i > 0 && 'pt-0', i < last && 'pb-1.5')}>{item?.qty ?? '—'}</td>
          {i === 0 && (
            <>
              {showAmount && (
                <td rowSpan={span} className={cn(PHONE_CELL, PHONE_FIGURE)}>{currency.trim()} {(order.grandTotal ?? 0).toLocaleString()}</td>
              )}
              <td rowSpan={span} className={PHONE_CELL}>{PAYMENT_METHOD_LABELS[order.paymentMethod] ?? order.paymentMethod}</td>
              <td rowSpan={span} className={PHONE_CELL}>
                <ExpandableText text={order.notes} lines={2} className={order.paymentMethod === UNPAID_PAYMENT_METHOD ? 'font-medium' : undefined} />
              </td>
            </>
          )}
        </tr>
      ))}
    </PhoneTable>
  );
}
