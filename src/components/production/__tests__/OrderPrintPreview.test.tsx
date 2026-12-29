import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { BranchProductionOrder } from '@mb/shared';
import { useStock } from '@/lib/queries';
import { printProductionOrder } from '@/lib/print/systemPrinter';
import { OrderPrintPreview } from '../OrderPrintPreview';

/**
 * Production's incoming-demand dialog: Held Qty and Demand Received are shown
 * on screen, from the demand's own branch, and reach neither print document,
 * no total and no review payload.
 */

const printing = vi.hoisted(() => ({ value: false }));

vi.mock('@/lib/queries', () => {
  const q = () => ({ data: [], isLoading: false });
  const m = () => ({ mutateAsync: vi.fn(), isPending: false });
  return {
    useProducts: q, useBranches: q, usePackingMaterials: q,
    usePreviousOrderBalance: () => ({ data: undefined, isLoading: false }),
    useAddProductionOrderItem: m, useAddProductionOrderPackingItem: m, useCreateReturn: m,
    useStock: vi.fn(),
  };
});
vi.mock('@/hooks/useDocumentPrint', () => ({ useDocumentPrint: () => ({ printing: printing.value, print: vi.fn() }) }));
vi.mock('@/lib/print/logoCache', () => ({ useCachedLogo: () => undefined }));
vi.mock('@/lib/print/systemPrinter', () => ({ printProductionOrder: vi.fn() }));
vi.mock('@/components/print/PopPrintButton', () => ({
  PopPrintButton: ({ print }: { print: (h: object) => void }) => <button onClick={() => print({})}>POP Print</button>,
}));
vi.mock('@/components/shared/PrintPortal', () => ({
  PrintPortal: ({ active, children }: { active: boolean; children: React.ReactNode }) =>
    active ? <div data-testid="a4">{children}</div> : null,
}));

// Distinctive figures: 7331 can only come from the held stock.
const held: Record<string, Record<string, number>> = { sadar: { p1: 7331, p2: 9 }, gulberg: { p1: 12 } };

const order = (over: Partial<BranchProductionOrder> = {}) => ({
  id: 'o1', demandNumber: 'DMD-000001', branchId: 'sadar', branchName: 'Sadar Stall',
  date: '2026-12-29', time: '23:38', requiredDate: '2026-12-30', status: 'pending',
  createdByName: 'branch user', submittedAt: '2026-12-29T18:38:20.000Z',
  items: [
    { productId: 'p1', productName: 'German Fudge Cake Bento', qty: 1, unitPrice: 500, remarks: '' },
    { productId: 'p2', productName: 'HITME Cake Bento', qty: 2, unitPrice: 500, remarks: '' },
    { productId: 'p3', productName: 'Lotus Cake Bento', qty: 4, unitPrice: 500, remarks: '' },
  ],
  ...over,
}) as BranchProductionOrder;

const review = vi.fn();
const ui = (o: BranchProductionOrder) => (
  <OrderPrintPreview
    open onOpenChange={vi.fn()} order={o} settings={null} token="t" review={review} reviewing={false}
    markPrinted={vi.fn().mockResolvedValue(undefined)} finalApprove={vi.fn()} finalApproving={false}
  />
);
const table = () => screen.getAllByRole('table')[0]!;
const cells = (name: string) =>
  within(within(table()).getByText(name).closest('tr')!).getAllByRole('cell').map((c) => c.textContent);

beforeEach(() => {
  printing.value = false;
  review.mockReset().mockResolvedValue(undefined);
  vi.mocked(printProductionOrder).mockReset().mockResolvedValue({} as never);
  vi.mocked(useStock).mockImplementation(((_t: string, o: { branchId: string }) => ({ data: held[o.branchId] })) as never);
});
afterEach(cleanup);

describe('Held Qty on the incoming demand', () => {
  test('sits immediately before Demand, per product, 0 when there is no record', () => {
    render(ui(order()));
    expect(within(table()).getAllByRole('columnheader').map((h) => h.textContent))
      .toEqual(['Product', 'Held Qty', 'Demand', 'Approved', 'Unit Price', 'Amount']);
    expect(cells('German Fudge Cake Bento').slice(1)).toEqual(['7,331', '1', '1', 'Rs.500', 'Rs.500']);
    expect(cells('HITME Cake Bento')[1]).toBe('9');
    expect(cells('Lotus Cake Bento')[1]).toBe('0');
    // The phone card carries it too.
    expect(screen.getByText('Held Qty 7,331 · Demand 1')).toBeTruthy();
  });

  test('is read for the branch that raised the demand', () => {
    const { rerender } = render(ui(order()));
    rerender(ui(order({ id: 'o2', branchId: 'gulberg', branchName: 'Gulberg' })));
    expect(vi.mocked(useStock).mock.lastCall?.[1]).toMatchObject({ branchId: 'gulberg' });
    expect(cells('German Fudge Cake Bento')[1]).toBe('12');
  });

  test('is a dash, not 0, while the stock is unknown', () => {
    vi.mocked(useStock).mockReturnValue({ data: undefined } as never);
    render(ui(order()));
    expect(cells('German Fudge Cake Bento')[1]).toBe('—');
    expect(cells('Totals')[1]).toBe('—');
  });

  test('has its own total, and is left out of the other totals and the review payload', async () => {
    render(ui(order()));
    expect(cells('Totals')).toEqual(['Totals', '7,340', '7', '7', '', 'Rs.3,500']);
    expect(screen.getByText('Total Held Qty').parentElement!.textContent).toBe('Total Held Qty7,340');
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Submit for Verification' })); });
    expect(review).toHaveBeenCalledWith({
      id: 'o1', status: 'awaiting_verification', reason: undefined, approvedPackingItems: [],
      approvedItems: [{ productId: 'p1', approvedQty: 1 }, { productId: 'p2', approvedQty: 2 }, { productId: 'p3', approvedQty: 4 }],
    });
  });
});

describe('Demand Received', () => {
  test('is the server timestamp in Karachi, even past midnight', () => {
    const { rerender } = render(ui(order()));
    expect(screen.getByText('Demand Received:').parentElement!.textContent).toBe('Demand Received: 2026-12-29 23:38');
    rerender(ui(order({ id: 'o2', submittedAt: '2026-12-29T19:30:00.000Z' })));
    expect(screen.getByText('Demand Received:').parentElement!.textContent).toBe('Demand Received: 2026-12-30 00:30');
  });
});

describe('print documents', () => {
  test('the A4 Challan carries neither figure', () => {
    printing.value = true;
    render(ui(order()));
    const text = screen.getByTestId('a4').textContent!;
    expect(text).toContain('German Fudge Cake Bento');
    expect(text).not.toMatch(/held|received:|7,?3[34][01]/i);
  });

  test('the POP receipt carries neither figure', async () => {
    render(ui(order()));
    fireEvent.click(screen.getByRole('button', { name: 'POP Print' }));
    await waitFor(() => expect(printProductionOrder).toHaveBeenCalled());
    const doc = vi.mocked(printProductionOrder).mock.calls[0]![0];
    expect(Object.keys(doc.items[0]!)).toEqual(['productName', 'qty', 'unitPrice', 'amount']);
    expect(JSON.stringify(doc)).not.toMatch(/held|receivedAt|demandReceived|73[34][01]/i);
  });
});
