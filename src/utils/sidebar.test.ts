import { describe, expect, it } from 'vitest';
import { getNavItems, isNavGroupActive } from './sidebar';

const group = (role: Parameters<typeof getNavItems>[0]) => getNavItems(role).find((i) => i.label === 'Dry Items Store');
const labels = (role: Parameters<typeof getNavItems>[0]) => group(role)?.children?.map((c) => c.label);

describe('Dry Items Store sub-list', () => {
  it('lists every Store page for Admin', () => {
    expect(labels('super_admin')).toEqual(['Dashboard', 'Store Items', 'Price Control', 'New Stock Receiving', 'Store Stock',
      'Approval & Issue', 'Stock Ledger', 'Reports', 'Queries', 'Accounts', 'Settings']);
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
  it('is open on a Store page and closed elsewhere', () => {
    const g = group('super_admin')!;
    expect(isNavGroupActive('/store-items/', g)).toBe(true);
    expect(isNavGroupActive('/store-suppliers', g)).toBe(true);
    expect(isNavGroupActive('/orders', g)).toBe(false);
  });
});
