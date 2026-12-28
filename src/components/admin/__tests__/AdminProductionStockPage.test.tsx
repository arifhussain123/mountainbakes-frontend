import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { AdminProductionStockRow } from '@mb/shared';
import { useAddAdminProductionStock, useAdminProductionStock, useSaveAdminProductionStock } from '@/lib/queries';
import { AdminProductionStockPage } from '../AdminProductionStockPage';

vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ token: 't' }) }));
vi.mock('@/lib/queries', () => ({
  useAdminProductionStock: vi.fn(),
  useAddAdminProductionStock: vi.fn(),
  useSaveAdminProductionStock: vi.fn(),
  useProductionStockDetail: () => ({ data: undefined, isLoading: false }),
}));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));

const row = (over: Partial<AdminProductionStockRow>): AdminProductionStockRow => ({
  productId: 'p1', stockCode: 'STK-000001', productName: 'Bun', categoryId: 'c1', categoryName: 'Bread',
  previousMonthBalance: 0, previousMonthDemand: 0, opening: 10, openingStock: 10, preparedToday: 20, totalStock: 22,
  branchDemand: 0, demandFulfilled: 8, soldToday: 2, issued: 10, returnTransferIn: 0, returned: 0, returnedIn: 0,
  adjustment: 0, balance: 20, available: 20, status: 'healthy', updatedAt: null, isActive: true, ...over,
});
const add = vi.fn();
const save = vi.fn();

beforeEach(() => {
  add.mockReset().mockResolvedValue({});
  save.mockReset().mockResolvedValue({ applied: true, before: { balance: 20 }, after: { balance: 25 } });
  vi.mocked(useAdminProductionStock).mockReturnValue({
    data: [row({}), row({ productId: 'p2', stockCode: 'STK-000002', productName: 'Cake', categoryId: 'c2', categoryName: 'Cakes', balance: 0, status: 'out' })],
    isPending: false, isError: false, refetch: vi.fn(),
  } as never);
  vi.mocked(useAddAdminProductionStock).mockReturnValue({ mutateAsync: add, isPending: false } as never);
  vi.mocked(useSaveAdminProductionStock).mockReturnValue({ mutateAsync: save, isPending: false } as never);
});
afterEach(cleanup);

const names = () => within(screen.getByRole('table')).getAllByRole('row').slice(1).map((r) => r.textContent);
const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
/** A real click starts with a press; the Select ignores one that does not. */
async function pick(label: string, option: string) {
  fireEvent.click(screen.getByLabelText(label));
  const item = await screen.findByRole('option', { name: option });
  fireEvent.pointerDown(item);
  fireEvent.click(item);
}
const click = (name: string) => fireEvent.click(screen.getAllByRole('button', { name })[0]!);

describe('Admin → Production Stock', () => {
  test('one table; search by name or ID, and filter by status', async () => {
    render(<AdminProductionStockPage />);
    expect(screen.getAllByRole('table')).toHaveLength(1);
    expect(names()).toHaveLength(2);
    type('Search', '000002');
    expect(names()).toHaveLength(1);
    expect(names()[0]).toContain('Cake');
    type('Search', '');
    await pick('Stock status', 'In stock');
    await waitFor(() => expect(names()).toHaveLength(1));
    expect(names()[0]).toContain('Bun');
  });

  test('Edit sends only the changed figure, after a reason and a confirmation', async () => {
    render(<AdminProductionStockPage />);
    click('Edit Bun');
    type('Received (prepared)', '25');
    expect((screen.getByRole('button', { name: 'Continue' }) as HTMLButtonElement).disabled).toBe(true);
    type('Reason (required)', 'Batch missed');
    click('Continue');
    expect(save).not.toHaveBeenCalled();
    expect(screen.getByText('Closing: 20 → 25')).toBeTruthy();
    click('Confirm and save');
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
    const body = save.mock.calls[0]![0];
    expect(body).toMatchObject({ productId: 'p1', preparedToday: 25, reason: 'Batch missed' });
    expect(body).not.toHaveProperty('soldToday');
    expect(body).not.toHaveProperty('adjustment');
  });

  test('a decrease is sent as a negative adjustment, and a retry reuses its id', async () => {
    add.mockRejectedValueOnce(new Error('network'));
    render(<AdminProductionStockPage />);
    click('Adjust Bun');
    await pick('Transaction type', 'Adjustment: decrease');
    type('Quantity', '3');
    type('Reason (required)', 'Dropped');
    click('Continue');
    click('Confirm adjustment');
    await waitFor(() => expect(add).toHaveBeenCalledTimes(1));
    await waitFor(() => click('Continue'));
    click('Confirm adjustment');
    await waitFor(() => expect(add).toHaveBeenCalledTimes(2));
    expect(add.mock.calls[0]![0]).toMatchObject({ kind: 'adjustment', productId: 'p1', qty: -3, reason: 'Dropped' });
    expect(add.mock.calls[1]![0].requestId).toBe(add.mock.calls[0]![0].requestId);
  });
});
