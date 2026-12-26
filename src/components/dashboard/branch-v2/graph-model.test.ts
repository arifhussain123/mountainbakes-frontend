import { describe, expect, it } from 'vitest';
import {
  DEFAULT_GRAPH, beforeSoFar, changeText, expenseGroups, historyStart, hourPoints, hourSlot, hourTotals, mondayOf, monthCalendar,
  monthPoints, readSettings, salesAndExpenses, salesUntil, spanStart, squares, sumOf, sumOfDays, topPoint, weekPoints, withSpan,
} from './graph-model';

const at = (karachi: string) => new Date(`${karachi}+05:00`).toISOString();
const sale = (time: string, grandTotal: number | string, extra = {}) => ({ createdAt: at(time), status: 'delivered', paymentMethod: 'cash', grandTotal, ...extra });

describe('sales by hour', () => {
  it('starts the day at 2 AM in Karachi and ends it at 1 AM', () => {
    expect(hourSlot(Date.parse(at('2026-12-27T02:00:00')))).toBe(0);
    expect(hourSlot(Date.parse(at('2026-12-28T01:59:00')))).toBe(23);
  });

  it('leaves out cancelled orders and staff sales, and reads amounts sent as text', () => {
    const t = hourTotals([
      sale('2026-12-27T09:10:00', '100.50'),
      sale('2026-12-27T09:50:00', 50),
      sale('2026-12-27T09:55:00', 900, { status: 'cancelled' }),
      sale('2026-12-27T09:56:00', 900, { paymentMethod: 'staff' }),
    ]);
    expect(t[7]).toBe(150.5);
    expect(t.reduce((a, b) => a + b, 0)).toBe(150.5);
  });

  it('runs from the first busy hour of either day to the last, with hours to come left empty', () => {
    const today = hourTotals([sale('2026-12-27T10:00:00', 10), sale('2026-12-27T12:30:00', 30)]);
    const other = hourTotals([sale('2026-12-26T09:00:00', 5), sale('2026-12-26T15:00:00', 7)]);
    const p = hourPoints(today, other, Date.parse(at('2026-12-27T13:20:00')));
    expect(p.map((x) => x.label)).toEqual(['9 AM', '10 AM', '11 AM', '12 PM', '1 PM', '2 PM', '3 PM']);
    expect(p.map((x) => x.value)).toEqual([0, 10, 0, 30, 0, null, null]);
    expect(p.map((x) => x.before)).toEqual([5, 0, 0, 0, 0, 0, 7]);
    expect(topPoint(p)?.title).toBe('12 PM to 1 PM');
  });

  it('draws nothing when neither day sold', () => {
    expect(hourPoints(hourTotals([]), hourTotals([]), Date.now())).toEqual([]);
  });

  it('measures half a day against half a day', () => {
    const y = [sale('2026-12-26T10:00:00', 40), sale('2026-12-26T18:00:00', 60)];
    expect(salesUntil(y, Date.parse(at('2026-12-26T13:00:00')))).toBe(40);
  });
});

describe('sales by day', () => {
  const days = [
    { date: '2026-11-30', sales: 9 },
    { date: '2026-12-01', sales: 100 },
    { date: '2026-12-22', sales: 20 },
    { date: '2026-12-23', sales: 25 },
    { date: '2026-12-29', sales: 40 },
    { date: '2026-12-30', sales: 60 },
  ];

  it('starts the week on Monday, also from a Sunday', () => {
    expect(mondayOf('2026-12-27')).toBe('2026-12-21');
    expect(mondayOf('2026-12-28')).toBe('2026-12-28');
    expect(spanStart('weekly', '2026-12-30')).toBe('2026-12-28');
    expect(spanStart('monthly', '2026-12-30')).toBe('2026-12-01');
  });

  it('sets each day of the week beside last week, and compares only the days that have come', () => {
    const p = weekPoints([...days, { date: '2026-12-26', sales: 1000 }], '2026-12-30', true);
    expect(p.map((x) => x.value)).toEqual([0, 40, 60, null, null, null, null]);
    expect(p[5]!.before).toBe(1000);
    expect(sumOf(p)).toBe(100);
    expect(beforeSoFar(p)).toBe(45);
  });

  it('gives the 31st no partner after a month of 30 days', () => {
    const p = monthPoints(days, '2026-12-31', true);
    expect(p).toHaveLength(31);
    expect(p[29]!.before).toBe(9);
    expect(p[30]!.before).toBeNull();
  });

  it('reads back far enough for every graph, over a new year too', () => {
    expect(historyStart('2027-01-01')).toBe('2026-12-01');
    expect(mondayOf('2027-01-01') >= historyStart('2027-01-01')).toBe(true);
  });

  it('lays the month out from Sunday, with days to come empty', () => {
    const c = monthCalendar(days, '2026-12-30');
    expect(c.blanks).toBe(2);
    expect(c.cells).toHaveLength(31);
    expect(c.cells[0]).toMatchObject({ day: 1, sales: 100, level: 4 });
    expect(c.cells[21]!.level).toBe(0);
    expect(c.cells[1]!.level).toBeNull();
    expect(c.cells[30]!.sales).toBeNull();
    expect(sumOfDays(days, '2026-12-30')).toBe(245);
  });
});

describe('money', () => {
  const lines = [
    { date: '2026-12-26', category: 'Gas', amount: 30 },
    { date: '2026-12-27', category: 'Gas', amount: '20' },
    { date: '2026-12-27', category: '', amount: 5 },
    { date: '2026-12-01', category: 'Rent', amount: 900 },
  ];

  it('adds expenses by category from the first day of the period', () => {
    expect(expenseGroups(lines, '2026-12-27')).toEqual([{ name: 'Gas', amount: 20 }, { name: 'Other', amount: 5 }]);
    expect(expenseGroups(lines, '2026-12-01', 2)).toEqual([{ name: 'Rent', amount: 900 }, { name: 'All others', amount: 55 }]);
  });

  it('puts seven days of sales and expenses side by side', () => {
    const r = salesAndExpenses([{ date: '2026-12-27', sales: 70 }], lines, '2026-12-27');
    expect(r).toHaveLength(7);
    expect(r[6]).toMatchObject({ sales: 70, expenses: 25 });
    expect(r[5]).toMatchObject({ sales: 0, expenses: 30 });
  });

  it('always shares out exactly 100 squares', () => {
    for (const v of [[1, 1, 1], [58, 21, 12, 9], [999, 1], [0.1, 0.2, 0.7, 0.33]]) expect(squares(v).reduce((a, b) => a + b, 0)).toBe(100);
    expect(squares([0, 0])).toEqual([0, 0]);
  });

  it('says how much more or less, and nothing against zero', () => {
    expect(changeText(95.4, 100, 'yesterday')).toBe('4.6% less than yesterday');
    expect(changeText(110, 100, 'yesterday')).toBe('10.0% more than yesterday');
    expect(changeText(5, 0, 'yesterday')).toBeNull();
  });
});

describe('settings', () => {
  it('drops a comparison the new period does not offer', () => {
    expect(withSpan({ ...DEFAULT_GRAPH, compare: 'lastWeek' }, 'monthly').compare).toBe('before');
    expect(withSpan({ ...DEFAULT_GRAPH, compare: 'none' }, 'monthly').compare).toBe('none');
  });

  it('reads back what was saved and shrugs off anything broken', () => {
    const s = { ...DEFAULT_GRAPH, kind: 'line' as const, values: true, markTop: false };
    expect(readSettings(JSON.stringify(s))).toEqual(s);
    for (const bad of [null, '', '{', 'null', '{"span":"sixty","kind":7}']) expect(readSettings(bad)).toEqual(DEFAULT_GRAPH);
  });
});
