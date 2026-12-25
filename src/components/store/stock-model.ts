import type { StoreLedger, StoreStockRow } from '@mb/shared';
import { storeStockStatus } from '@mb/shared';

/** The status tabs above the Store Stock table. */
export type StockTab = 'all' | 'ok' | 'low' | 'out' | 'inactive';

export const stockTab = (r: Pick<StoreStockRow, 'status' | 'availableQty' | 'minStock'>): Exclude<StockTab, 'all'> =>
  storeStockStatus({ status: r.status, availableQty: r.availableQty, minStock: r.minStock });

export function tabCounts(rows: StoreStockRow[]): Record<StockTab, number> {
  const n: Record<StockTab, number> = { all: rows.length, ok: 0, low: 0, out: 0, inactive: 0 };
  for (const r of rows) n[stockTab(r)] += 1;
  return n;
}

/**
 * The item's balance at the end of each day it moved, from the opening of the
 * range to its last day. A day with several movements keeps only its last one,
 * and the ends are always there, so an item that never moved is a flat line
 * rather than an empty chart.
 */
export function balancePoints(ledger: StoreLedger, from: string, to: string): Array<{ t: number; balance: number }> {
  const byDay = new Map<string, number>([[from, ledger.opening]]);
  for (const r of ledger.rows) byDay.set(r.businessDate.slice(0, 10), r.balance);
  byDay.set(to, ledger.closing);
  return [...byDay].sort(([a], [b]) => a.localeCompare(b)).map(([d, balance]) => ({ t: Date.parse(`${d}T00:00:00Z`), balance }));
}

export const EXPORT_HEADERS = [
  'Item ID', 'Item', 'Category', 'Unit', 'Opening', 'Received', 'Issued', 'Returned', 'Adjusted', 'Available',
  'Committed', 'Free now', 'Batches', 'Last received', 'Status', 'Stock value',
];

export const exportRow = (r: StoreStockRow, status: string): (string | number | null)[] => [
  r.itemNo, r.name, r.category, r.baseUnit, r.opening, r.received, r.issued, r.returned, r.adjusted, r.closing,
  r.committed, r.availableQty - r.committed, r.activeBatches, r.lastReceived, status, r.stockValue,
];

export interface UsageDay {
  date: string;
  totalQty: number;
  totalAmount: number;
  usageQty: number;
  usageAmount: number;
  balanceQty: number;
  balanceAmount: number;
}

const r3 = (n: number) => Math.round(n * 1000) / 1000;
const r2 = (n: number) => Math.round(n * 100) / 100;

/**
 * An item's ledger as one line per day: what the store had (the balance brought
 * forward plus whatever came in), what was issued to Production, and what was
 * left, so Total − Usage = Balance on every line and in `sum`. Stock adjustments
 * are not usage: they change the total, and `adjusted*` says by how much.
 * The ledger must start at the item's first movement, because it carries an
 * opening quantity but no opening amount.
 */
export function usageByDay(rows: StoreLedger['rows']): { days: UsageDay[]; sum: Omit<UsageDay, 'date'>; adjustedQty: number; adjustedAmount: number } {
  const byDay = new Map<string, { inQty: number; inAmount: number; outQty: number; outAmount: number }>();
  let adjustedQty = 0;
  let adjustedAmount = 0;
  for (const r of rows) {
    const key = r.businessDate.slice(0, 10);
    const d = byDay.get(key) ?? { inQty: 0, inAmount: 0, outQty: 0, outAmount: 0 };
    const q = Number(r.qtyDelta);
    const v = Number(r.value);
    if (r.type === 'issue') {
      d.outQty -= q;
      d.outAmount -= v;
    } else {
      d.inQty += q;
      d.inAmount += v;
      if (r.type === 'adjustment') { adjustedQty += q; adjustedAmount += v; }
    }
    byDay.set(key, d);
  }
  const sum = { totalQty: 0, totalAmount: 0, usageQty: 0, usageAmount: 0, balanceQty: 0, balanceAmount: 0 };
  const days = [...byDay].sort(([a], [b]) => a.localeCompare(b)).map(([date, d]): UsageDay => {
    const totalQty = r3(sum.balanceQty + d.inQty);
    const totalAmount = r2(sum.balanceAmount + d.inAmount);
    sum.totalQty = r3(sum.totalQty + d.inQty);
    sum.totalAmount = r2(sum.totalAmount + d.inAmount);
    sum.usageQty = r3(sum.usageQty + d.outQty);
    sum.usageAmount = r2(sum.usageAmount + d.outAmount);
    sum.balanceQty = r3(totalQty - d.outQty);
    sum.balanceAmount = r2(totalAmount - d.outAmount);
    return {
      date, totalQty, totalAmount, usageQty: r3(d.outQty), usageAmount: r2(d.outAmount),
      balanceQty: sum.balanceQty, balanceAmount: sum.balanceAmount,
    };
  });
  return { days, sum, adjustedQty: r3(adjustedQty), adjustedAmount: r2(adjustedAmount) };
}
