import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { BranchProductionOrder } from '@mb/shared';
import { DemandPhoneTable } from '../DemandPhoneTable';

afterEach(cleanup);

const line = (productName: string, qty: number, over: object = {}) => ({ productId: productName, productName, qty, ...over });
const demand = (over: object = {}) =>
  ({ demandNumber: 'DMD-000539', date: '2026-12-28', time: '23:44', requiredDate: '2026-12-29', status: 'pending', items: [line('Basbusa', 3), line('Banana Bread', 10)], packingItems: [], ...over }) as unknown as BranchProductionOrder;
const onView = vi.fn();
const show = (order: BranchProductionOrder) => render(<DemandPhoneTable order={order} status="Pending" actions={<button type="button">Edit</button>} onView={onView} />);
const rows = () => screen.getAllByRole('row').map((r) => [...r.children].map((c) => c.textContent));

it('a new demand: Products and Qty, nothing verified yet', () => {
  show(demand());
  expect(rows().slice(0, 4)).toEqual([['Products', 'Qty', 'Verified'], ['Basbusa', '3', '—'], ['Banana Bread', '10', '—'], ['Total2 products', '13', '—']]);
  expect(screen.getByText('Required 2026-12-29')).toBeTruthy();
});

it('an approved demand: what was counted, a line cut to 0 and one Production added', () => {
  show(demand({ status: 'approved', verifiedAt: '2026-12-29T05:00:00Z', items: [line('Basbusa', 3, { approvedQty: 3 }), line('Banana Bread', 10, { approvedQty: 0 }), line('Cream Puff', 5, { approvedQty: 5, addedByProduction: true })] }));
  expect(rows().slice(1, 5)).toEqual([['Basbusa', '3', '3'], ['Banana Bread', '10', '0'], ['Cream Puff', '—', '5'], ['Total2 products', '13', '8']]);
});

it('folds a long demand, and only a tap off the buttons opens it', () => {
  show(demand({ items: ['A', 'B', 'C', 'D', 'E', 'F'].map((n) => line(n, 1)) }));
  expect(screen.queryByText('F')).toBeNull();
  fireEvent.click(screen.getByText('+2 more'));
  expect(screen.getByText('F')).toBeTruthy();
  fireEvent.click(screen.getByText('Edit'));
  expect(onView).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText('A'));
  expect(onView).toHaveBeenCalledTimes(1);
});
