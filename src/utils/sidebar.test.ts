import { describe, expect, it } from 'vitest';
import { getNavItems, isNavGroupActive, isStorePath } from './sidebar';

const group = (role: Parameters<typeof getNavItems>[0]) => getNavItems(role).find((i) => i.label === 'Dry Items Store');
const labels = (role: Parameters<typeof getNavItems>[0]) => group(role)?.children?.map((c) => c.label);

describe('Dry Items Store sub-list', () => {
  it('lists every Store page for Admin', () => {
    expect(labels('super_admin')).toEqual(['Dashboard', 'Store Items', 'Price Control', 'New Stock Receiving', 'Store Stock',
      'Reorder', 'Purchase Orders', 'Suppliers', 'Stock Count', 'Approval & Issue', 'Stock Ledger', 'Reports', 'Queries', 'Accounts', 'Settings']);
  });
  it('lists only the pages Finance may open', () => {
    for (const role of ['finance_admin', 'finance_manager', 'accountant', 'finance_auditor'] as const) {
      expect(labels(role)).toEqual(['Dashboard', 'Store Items', 'Price Control', 'Store Stock', 'Stock Ledger', 'Reports']);
    }
  });
  it('gives the Store keeper the pages directly, without Accounts and Settings', () => {
    expect(group('store_user')).toBeUndefined();
    expect(getNavItems('store_user').map((i) => i.label)).not.toContain('Accounts');
  });
  it('puts the keeper\'s daily work first, then the records, with every page once', () => {
    const nav = getNavItems('store_user');
    expect(nav.filter((i) => i.section === 'Daily work').map((i) => i.label)).toEqual(['Today', 'Stock', 'Receive stock', 'Approve & issue', 'Reorder', 'Purchase orders', 'Stock count']);
    expect(nav.slice(7).every((i) => i.section === 'Records')).toBe(true);
    expect(new Set(nav.map((i) => i.href)).size).toBe(13);
  });
  it('knows a Store page from Production\'s demand page', () => {
    expect(isStorePath('/store-items/')).toBe(true);
    expect(isStorePath('/production-dry-demand')).toBe(false);
  });
  it('is open on a Store page and closed elsewhere', () => {
    const g = group('super_admin')!;
    expect(isNavGroupActive('/store-items/', g)).toBe(true);
    expect(isNavGroupActive('/store-suppliers', g)).toBe(true);
    expect(isNavGroupActive('/orders', g)).toBe(false);
  });
});
