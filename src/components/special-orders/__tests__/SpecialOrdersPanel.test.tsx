import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { Attachment, SpecialOrder, SpecialOrderStatus } from '@mb/shared';
import { useSpecialOrders } from '@/lib/queries';
import { SpecialOrdersPanel } from '../SpecialOrdersPanel';

/**
 * Special Orders on the Orders page: an order is open until the branch verifies
 * it, which saves its sale; from then on it is under the branch's History.
 */

const verify = vi.fn();
const update = vi.fn();
const prepare = vi.fn();
vi.mock('@/lib/queries', () => ({
  useSpecialOrders: vi.fn(),
  useUpdateSpecialOrder: () => ({ mutateAsync: update, isPending: false }),
  usePrepareSpecialOrder: () => ({ mutateAsync: prepare, isPending: false }),
  useVerifySpecialOrder: () => ({ mutateAsync: verify, isPending: false }),
}));
vi.mock('@/components/shared/PhotoCapture', () => ({
  PhotoCapture: ({ onChange }: { onChange: (a: Attachment[]) => void }) => (
    <button type="button" onClick={() => onChange([{ id: 'photo-1' } as Attachment])}>take photo</button>
  ),
}));
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ token: 't' }) }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const order = (orderNumber: string, status: SpecialOrderStatus): SpecialOrder => ({
  id: orderNumber,
  orderNumber,
  branchId: 'b1',
  branchName: 'Gulberg',
  date: '2026-10-25',
  requiredDate: null,
  status,
  items: [{
    id: `${orderNumber}-i`, itemName: 'Birthday cake', qty: 1, preparedQty: status === 'pending' ? null : 1,
    verifiedQty: status === 'approved' ? 1 : null, amount: 2500, description: '', lineNo: 1, productCode: 'GULBERG-SP-0001',
    requestPhotos: [],
  }],
  totalAmount: 2500,
  verificationPhotos: [],
  createdBy: null, createdByName: null, submittedAt: '2026-10-25T05:00:00Z',
  preparedBy: null, preparedByName: null, preparedAt: null,
  verifiedBy: null, verifiedByName: null, verifiedAt: null,
  approvedBy: null, approvedByName: null, approvedAt: null,
  sales: status === 'approved' ? [{ id: 's1', orderNumber: 'MB-000900', businessDate: '2026-10-26', paymentMethod: 'cash' }] : [],
});

const setOrders = (orders: SpecialOrder[]) =>
  vi.mocked(useSpecialOrders).mockImplementation(((_t: string, o?: { history?: boolean }) => ({
    data: o?.history ? orders.filter((x) => x.status === 'approved') : orders,
  })) as never);

beforeEach(() => { vi.mocked(useSpecialOrders).mockReset(); verify.mockReset(); update.mockReset(); prepare.mockReset(); });
afterEach(cleanup);

describe('SpecialOrdersPanel', () => {
  test('the branch sees the order waiting for it, and not one it has already verified', () => {
    setOrders([order('SO-000002', 'awaiting_verification'), order('SO-000001', 'approved')]);
    render(<SpecialOrdersPanel mode="branch" token="t" />);
    expect(screen.getAllByText('SO-000002').length).toBeGreaterThan(0);
    expect(screen.queryByText('SO-000001')).toBeNull();
  });

  test('a verified order is under History, with the sale it became', () => {
    setOrders([order('SO-000001', 'approved')]);
    render(<SpecialOrdersPanel mode="branch" token="t" />);
    expect(screen.queryByText('SO-000001')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'History' }));
    expect(screen.getByText('SO-000001')).toBeTruthy();
    expect(screen.getByText(/Sale MB-000900/)).toBeTruthy();
  });

  test('verifying needs a photo and a payment method, and sends both', async () => {
    verify.mockResolvedValue({ sale: { orderNumber: 'MB-000901', grandTotal: 2500 } });
    setOrders([order('SO-000002', 'awaiting_verification')]);
    render(<SpecialOrdersPanel mode="branch" token="t" />);
    expect(screen.getByText('GULBERG-SP-0001')).toBeTruthy();
    const save = () => screen.getAllByRole('button', { name: 'Verify & Save Sale' }).at(-1) as HTMLButtonElement;
    expect(save().disabled).toBe(true);
    fireEvent.click(screen.getByText('take photo'));
    expect(screen.getByText('Choose the payment method.')).toBeTruthy();
    expect(save().disabled).toBe(true);
    fireEvent.click(screen.getByRole('radio', { name: 'Easypaisa' }));
    fireEvent.click(save());
    fireEvent.click(await screen.findByRole('button', { name: 'Verify & Save Sale' }));
    await waitFor(() => expect(verify).toHaveBeenCalledTimes(1));
    expect(verify).toHaveBeenCalledWith({
      id: 'SO-000002', attachmentIds: ['photo-1'], paymentMethod: 'easypaisa', items: [{ itemId: 'SO-000002-i', receivedQty: 1 }],
    });
  });

  test('the branch may edit an order only while it is with Production', async () => {
    update.mockResolvedValue({});
    const pending = { ...order('SO-000005', 'pending') };
    pending.items = pending.items.map((i) => ({ ...i, id: '00000000-0000-4000-8000-000000000001' }));
    setOrders([pending, order('SO-000006', 'awaiting_verification')]);
    render(<SpecialOrdersPanel mode="branch" token="t" />);
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.change(await screen.findByLabelText('Amount'), { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(update).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText('Amount'), { target: { value: '3000' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(update).toHaveBeenCalledTimes(1));
    expect(update.mock.calls[0]![0]).toMatchObject({ id: 'SO-000005', items: [{ itemId: pending.items[0]!.id, name: 'Birthday cake', qty: 1, amount: 3000 }] });
  });

  test('Production only sends it for verification: no edit, payment, sale or stock wording', () => {
    setOrders([order('SO-000004', 'pending'), order('SO-000006', 'awaiting_verification')]);
    const { container } = render(<SpecialOrdersPanel mode="production" token="t" />);
    expect(screen.getByRole('button', { name: /Send for Verification/ })).toBeTruthy();
    for (const name of ['Edit', 'History', 'Verify & Save Sale']) expect(screen.queryByRole('button', { name })).toBeNull();
    expect(container.textContent).not.toMatch(/in Production Stock|Production ID/);
  });

  test('Production stops seeing an order once the branch has verified it', () => {
    setOrders([order('SO-000004', 'pending'), order('SO-000001', 'approved')]);
    render(<SpecialOrdersPanel mode="production" token="t" />);
    expect(screen.getAllByText('SO-000004').length).toBeGreaterThan(0);
    expect(screen.queryByText('SO-000001')).toBeNull();
  });
});
