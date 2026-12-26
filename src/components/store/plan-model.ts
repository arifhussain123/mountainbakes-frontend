import type { StorePlanItem } from '@mb/shared';
import { storePlanState } from '@mb/shared';

/** Base units that may be fractional: the API's rule (app.store_unit_allows_fraction). */
export const allowsFraction = (unit: string): boolean => ['kg', 'litre', 'liter'].includes(unit.trim().toLowerCase());

/** Items to offer on the order: low, and not covered by an order already sent. */
export const needsOrder = (p: StorePlanItem): boolean => storePlanState(p) !== 'ok' && p.onOrderQty <= 0;

/** Never less than one package: an item with no recent use has nothing to work an amount out from. */
export const orderPackages = (p: StorePlanItem): number => Math.max(1, p.suggestedPackages);

/** Stock for 14 days on top of the low-stock level. An item that is not used has only what it holds. */
export const fullStock = (p: Pick<StorePlanItem, 'dailyUse' | 'minStock' | 'availableQty'>): number =>
  p.dailyUse * 14 + p.minStock || p.availableQty;

/** Price of one unit against the last delivery, in percent. Null when there is nothing to compare. */
export function changePct(now: { price: number; holds: number }, before: { price: number | null; holds: number } | null): number | null {
  if (!before?.price || !(before.holds > 0) || !(now.price > 0) || !(now.holds > 0)) return null;
  const pct = (now.price / now.holds / (before.price / before.holds) - 1) * 100;
  return Math.round(pct * 10) / 10 || 0;
}

/** Order lines under their supplier, the largest order first. */
export function bySupplier<T extends { supplierName: string | null; amount: number }>(lines: T[]): Array<{ supplier: string; amount: number; lines: T[] }> {
  const m = new Map<string, { supplier: string; amount: number; lines: T[] }>();
  for (const l of lines) {
    const supplier = l.supplierName ?? 'No supplier yet';
    const g = m.get(supplier) ?? { supplier, amount: 0, lines: [] };
    g.amount += l.amount;
    g.lines.push(l);
    m.set(supplier, g);
  }
  return [...m.values()].sort((a, b) => b.amount - a.amount || a.supplier.localeCompare(b.supplier));
}

export type CountResult = { state: 'none' | 'bad' | 'match' | 'missing' | 'extra'; diff: number };

/** What a typed count says against the system. */
export function countResult(typed: string, system: number, whole: boolean): CountResult {
  const t = typed.trim();
  if (!t) return { state: 'none', diff: 0 };
  const n = Number(t);
  if (!Number.isFinite(n) || n < 0 || n > 1_000_000 || (whole ? !Number.isInteger(n) : Math.round(n * 1000) !== Number((n * 1000).toFixed(6)))) return { state: 'bad', diff: 0 };
  const diff = Math.round((n - system) * 1000) / 1000;
  return { state: diff === 0 ? 'match' : diff < 0 ? 'missing' : 'extra', diff };
}
