import { describe, expect, it } from 'vitest';
import type { StoreLedger, StoreStockRow } from '@mb/shared';
import { balancePoints, tabCounts, usageByDay } from './stock-model';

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

describe('usageByDay', () => {
  const mv = (businessDate: string, type: string, qtyDelta: number, value: number) =>
    ({ businessDate, type, qtyDelta, value }) as StoreLedger['rows'][number];

  it('joins a day into one line and carries the balance to the next', () => {
    const u = usageByDay([
      mv('2026-12-01', 'receipt', 100, 1000), mv('2026-12-02', 'issue', -10, -100), mv('2026-12-02', 'issue', -5.5, -55),
      mv('2026-12-04', 'receipt', 50, 600), mv('2026-12-04', 'issue', -20, -200),
    ]);
    expect(u.days).toEqual([
      { date: '2026-12-01', totalQty: 100, totalAmount: 1000, usageQty: 0, usageAmount: 0, balanceQty: 100, balanceAmount: 1000 },
      { date: '2026-12-02', totalQty: 100, totalAmount: 1000, usageQty: 15.5, usageAmount: 155, balanceQty: 84.5, balanceAmount: 845 },
      { date: '2026-12-04', totalQty: 134.5, totalAmount: 1445, usageQty: 20, usageAmount: 200, balanceQty: 114.5, balanceAmount: 1245 },
    ]);
    expect(u.sum).toEqual({ totalQty: 150, totalAmount: 1600, usageQty: 35.5, usageAmount: 355, balanceQty: 114.5, balanceAmount: 1245 });
  });

  it('counts an adjustment in the total, never as usage', () => {
    const u = usageByDay([mv('2026-12-01', 'opening', 10, 100), mv('2026-12-02', 'adjustment', -2, -20), mv('2026-12-03', 'issue', -3, -30)]);
    expect(u.sum).toEqual({ totalQty: 8, totalAmount: 80, usageQty: 3, usageAmount: 30, balanceQty: 5, balanceAmount: 50 });
    expect([u.adjustedQty, u.adjustedAmount]).toEqual([-2, -20]);
  });

  it('is empty for an item that never moved', () => {
    expect(usageByDay([])).toMatchObject({ days: [], sum: { totalQty: 0, balanceAmount: 0 } });
  });
});
