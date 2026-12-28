import { afterEach, expect, test, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { ProductionStockPage } from '../ProductionStockPage';

/** Production Stock: a row's Adjustment button opens the popup on THAT row's product. */

const row = (productId: string, productName: string) => ({
  productId, productName, stockCode: `STK-${productId}`, categoryId: null, categoryName: null,
  previousMonthBalance: 0, previousMonthDemand: 0, opening: 0, preparedToday: 10, totalStock: 10, branchDemand: 0,
  demandFulfilled: 0, soldToday: 0, returnTransferIn: 0, returned: 0, adjustment: 0, balance: 10, available: 10, status: 'healthy',
});
const mocks = vi.hoisted(() => ({ adjust: vi.fn() }));
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ token: 't' }) }));
vi.mock('@/lib/queries', () => ({
  useProductionStock: () => ({ data: [row('p1', 'Bun'), row('p2', 'Cake')], isLoading: false }),
  useProducts: () => ({ data: [{ id: 'p1', name: 'Bun' }, { id: 'p2', name: 'Cake' }], isLoading: false }),
  usePrepareProducts: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useProductionAdjustment: () => ({ mutateAsync: mocks.adjust, isPending: false }),
}));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock('../BranchReturnStockPanel', () => ({ BranchReturnStockPanel: () => null }));
vi.mock('../StockLedgerPanel', () => ({ StockLedgerPanel: () => null }));
vi.mock('../ProductStockDetail', () => ({ ProductStockDetail: () => null }));
vi.mock('../PreparedDetailExportModal', () => ({ PreparedDetailExportModal: () => null }));
vi.mock('../PrepareProductsModal', () => ({ PrepareProductsModal: () => null }));
afterEach(cleanup);

const adjustRow = (name: string) => {
  const tr = within(screen.getByRole('table')).getAllByRole('row').find((r) => r.textContent!.includes(name))!;
  fireEvent.click(within(tr).getAllByRole('button').at(-1)!);
};
const box = (i: number) => within(screen.getByRole('dialog')).getAllByRole('combobox')[i]!.textContent!.replace('▼', '');
const productBox = () => box(0);
const cancel = async () => {
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
};

test('each row opens its own product, by name, and saves against it', async () => {
  mocks.adjust.mockResolvedValue({ before: 10, after: 7, delta: -3 });
  render(<ProductionStockPage />);
  adjustRow('Bun');
  expect(productBox()).toBe('Bun');
  expect(box(1)).toBe('Damage');
  await cancel();

  adjustRow('Cake');
  expect(productBox()).toBe('Cake');
  fireEvent.change(screen.getByPlaceholderText('0'), { target: { value: '3' } });
  fireEvent.change(screen.getByPlaceholderText('e.g. Dropped during transfer'), { target: { value: 'Dropped' } });
  fireEvent.click(screen.getByRole('button', { name: 'Post adjustment' }));
  await waitFor(() => expect(mocks.adjust).toHaveBeenCalledTimes(1));
  expect(mocks.adjust.mock.calls[0]![0]).toMatchObject({ productId: 'p2', qty: -3 });
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

  // The top button chooses no product for you.
  fireEvent.click(screen.getAllByRole('button', { name: 'Adjustment' })[0]!); // [1] is the column heading
  expect(productBox()).toBe('Choose a product');
});
