import { describe, expect, it } from 'vitest';
import type { StoreLedger, StoreStockRow } from '@mb/shared';
import { balancePoints, tabCounts } from './stock-model';

const row = (o: Partial<StoreStockRow>) => ({ status: 'active', availableQty: 10, minStock: 2, ...o }) as StoreStockRow;
const move = (businessDate: string, balance: number) => ({ businessDate, balance }) as StoreLedger['rows'][number];

describe('tabCounts', () => {
  it('puts every item in exactly one tab', () => {
    const n = tabCounts([row({}), row({ availableQty: 2 }), row({ availableQty: 0 }), row({ status: 'inactive', availableQty: 0 })]);
    expect(n).toEqual({ all: 4, ok: 1, low: 1, out: 1, inactive: 1 });
  });
});

describe('balancePoints', () => {
  const base = { opening: 40, closing: 25, totalIn: 0, totalOut: 15 };
  const at = (d: string) => Date.parse(`${d}T00:00:00Z`);
  it('keeps the last balance of a day and both ends of the range', () => {
    const pts = balancePoints({ ...base, rows: [move('2026-12-05', 35), move('2026-12-05', 30), move('2026-12-09', 25)] }, '2026-12-01', '2026-12-10');
    expect(pts).toEqual([
      { t: at('2026-12-01'), balance: 40 }, { t: at('2026-12-05'), balance: 30 },
      { t: at('2026-12-09'), balance: 25 }, { t: at('2026-12-10'), balance: 25 },
    ]);
  });
  it('is a flat line for an item that never moved', () => {
    expect(balancePoints({ ...base, closing: 40, rows: [] }, '2026-12-01', '2026-12-10').map((p) => p.balance)).toEqual([40, 40]);
  });
});
