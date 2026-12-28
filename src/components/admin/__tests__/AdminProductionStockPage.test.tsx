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
// jsdom does not lay out the Combobox popup; a native select stands in for it.
vi.mock('@/components/ui/combobox', () => ({
  Combobox: ({ items, onValueChange }: { items: AdminProductionStockRow[]; onValueChange: (r: AdminProductionStockRow | null) => void }) => (
    <select data-testid="product" onChange={(e) => onValueChange(items.find((i) => i.productId === e.target.value) ?? null)}>
      <option value="" />
      {items.map((i) => <option key={i.productId} value={i.productId}>{i.productName}</option>)}
    </select>
  ),
  ComboboxContent: () => null, ComboboxEmpty: () => null, ComboboxInput: () => null, ComboboxItem: () => null, ComboboxList: () => null,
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
  save.mockReset().mockResolvedValue({ changedCount: 1, saved: [{ productId: 'p1', productName: 'Bun', applied: true }], failed: [] });
  vi.mocked(useAdminProductionStock).mockReturnValue({
    data: [row({}), row({ productId: 'p2', stockCode: 'STK-000002', productName: 'Cake', categoryId: 'c2', categoryName: 'Cakes', openingStock: 0, preparedToday: 0, demandFulfilled: 0, soldToday: 0, balance: 0, status: 'out' })],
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

  const value = (label: string) => (screen.getAllByLabelText(label)[0] as HTMLInputElement).value;
  const typeCell = (label: string, v: string) => fireEvent.change(screen.getAllByLabelText(label)[0]!, { target: { value: v } });

  test('figures are typed in the table: Balance follows, and a typed Balance moves Adjustment', () => {
    render(<AdminProductionStockPage />);
    typeCell('Bun New', '25');
    expect(value('Bun Balance')).toBe('25');
    typeCell('Bun Balance', '22');
    expect(value('Bun Adjustment')).toBe('-3');
    expect(screen.getByRole('tab', { name: 'Edited 1' })).toBeTruthy();
    click('Undo Bun');
    expect(value('Bun New')).toBe('20');
    expect(screen.getByRole('tab', { name: 'Edited 0' })).toBeTruthy();
  });

  test('one Save sends only the changed figures of every edited row, with a reason', async () => {
    render(<AdminProductionStockPage />);
    typeCell('Bun New', '25');
    typeCell('Cake Opening', '4');
    type('Search', 'bun'); // a filter must not drop the other edit
    click('Save');
    click('Save');
    expect(save).not.toHaveBeenCalled(); // no reason yet
    type('Reason (required)', 'Recount');
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
    expect(save.mock.calls[0]![0]).toMatchObject({ reason: 'Recount' });
    expect(save.mock.calls[0]![0].rows).toEqual([{ productId: 'p1', preparedToday: 25 }, { productId: 'p2', openingStock: 4 }]);
    // Bun was accepted; Cake was not, so it keeps what was typed.
    await waitFor(() => expect(screen.getByRole('tab', { name: 'Edited 1' })).toBeTruthy());
  });

  test('a balance below zero cannot be saved; Delete sets to zero with an adjustment', async () => {
    render(<AdminProductionStockPage />);
    typeCell('Bun Sold', '99');
    click('Save');
    expect(screen.queryByRole('dialog')).toBeNull();
    click('Undo Bun');
    click('Delete Bun stock');
    type('Reason (required)', 'Not stocked');
    click('Set to zero');
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
    expect(save.mock.calls[0]![0].rows).toEqual([{ productId: 'p1', adjustment: -20 }]);
  });

  test('a decrease is sent as a negative adjustment, and a retry reuses its id', async () => {
    add.mockRejectedValueOnce(new Error('network'));
    render(<AdminProductionStockPage />);
    click('Add Stock');
    fireEvent.change(screen.getByTestId('product'), { target: { value: 'p1' } });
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
