import { describe, expect, it } from 'vitest';
import type { StorePlanItem } from '@mb/shared';
import { storePlanState } from '@mb/shared';
import { bySupplier, changePct, countResult, fullStock, needsOrder, orderPackages } from './plan-model';

const item = (p: Partial<StorePlanItem>) => ({ availableQty: 100, committed: 0, minStock: 10, daysLeft: 20, onOrderQty: 0, suggestedPackages: 0, dailyUse: 5, ...p }) as StorePlanItem;

describe('storePlanState', () => {
  it('goes by days left, then by the low-stock level', () => {
    expect(storePlanState(item({}))).toBe('ok');
    expect(storePlanState(item({ daysLeft: 7 }))).toBe('soon');
    expect(storePlanState(item({ daysLeft: 3 }))).toBe('now');
    expect(storePlanState(item({ availableQty: 0, daysLeft: null }))).toBe('out');
    expect(storePlanState(item({ availableQty: 8, daysLeft: null }))).toBe('soon');
    expect(storePlanState(item({ daysLeft: null }))).toBe('ok');
    // 95 of 100 is promised, so only 5 is free: under the level of 10.
    expect(storePlanState(item({ committed: 95, daysLeft: 6 }))).toBe('now');
  });
});

describe('ordering', () => {
  it('offers a low item once, and always at least one package', () => {
    expect(needsOrder(item({ daysLeft: 2 }))).toBe(true);
    expect(needsOrder(item({ daysLeft: 2, onOrderQty: 50 }))).toBe(false);
    expect(needsOrder(item({}))).toBe(false);
    expect(orderPackages(item({ suggestedPackages: 0 }))).toBe(1);
    expect(orderPackages(item({ suggestedPackages: 9 }))).toBe(9);
  });
  it('fills the bar at 14 days of use plus the low level', () => {
    expect(fullStock(item({}))).toBe(80);
    expect(fullStock(item({ dailyUse: 0, minStock: 0 }))).toBe(100);
  });
  it('groups lines under their supplier, largest first', () => {
    const g = bySupplier([{ supplierName: 'A', amount: 10 }, { supplierName: null, amount: 5 }, { supplierName: 'B', amount: 30 }, { supplierName: 'A', amount: 15 }]);
    expect(g.map((x) => [x.supplier, x.amount, x.lines.length])).toEqual([['B', 30, 1], ['A', 25, 2], ['No supplier yet', 5, 1]]);
  });
});

describe('changePct', () => {
  it('compares per unit, across package sizes', () => {
    expect(changePct({ price: 7600, holds: 50 }, { price: 7500, holds: 50 })).toBe(1.3);
    expect(changePct({ price: 2000, holds: 25 }, { price: 4000, holds: 50 })).toBe(0);
    expect(changePct({ price: 3900, holds: 50 }, { price: 4000, holds: 50 })).toBe(-2.5);
  });
  it('says nothing without an earlier price', () => {
    expect(changePct({ price: 5, holds: 1 }, null)).toBeNull();
    expect(changePct({ price: 5, holds: 1 }, { price: null, holds: 1 })).toBeNull();
    expect(changePct({ price: 0, holds: 1 }, { price: 5, holds: 1 })).toBeNull();
  });
});

describe('countResult', () => {
  it('reads a typed count against the system', () => {
    expect(countResult('', 5, false)).toEqual({ state: 'none', diff: 0 });
    expect(countResult('0', 0, true).state).toBe('match');
    expect(countResult('19', 21, false)).toEqual({ state: 'missing', diff: -2 });
    expect(countResult('4.7', 4.5, false)).toEqual({ state: 'extra', diff: 0.2 });
    expect(countResult('2.675', 2.675, false).state).toBe('match');
  });
  it('refuses what the server would refuse', () => {
    expect(countResult('1.5', 1, true).state).toBe('bad');
    expect(countResult('1.2345', 1, false).state).toBe('bad');
    expect(countResult('1.2.3', 1, false).state).toBe('bad');
    expect(countResult('.', 1, false).state).toBe('bad');
  });
});
