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
