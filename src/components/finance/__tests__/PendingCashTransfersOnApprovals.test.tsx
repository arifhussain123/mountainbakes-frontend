import { afterEach, describe, expect, test, vi } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen } from '@testing-library/react';
import { PendingCashTransfersPanel } from '@/components/cash-transfers/PendingCashTransfersPanel';

/**
 * Pending Approvals lists the branch cash transfers waiting for a decision too
 * (owner, 2026-12-21) — all of them, not the Daily Ledger's oldest 10.
 */

const hook = vi.fn();
vi.mock('@/lib/finance', async (orig) => ({
  ...(await orig<typeof import('@/lib/finance')>()),
  useFinanceCashTransfers: (q: unknown) => hook(q),
}));
vi.mock('@/components/shared/AttachmentGallery', () => ({ AttachmentGallery: () => null }));
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ token: 't', user: { id: 'u', role: 'finance_admin' } }) }));

afterEach(() => {
  cleanup();
  hook.mockReset();
});

const transfer = (n: number) => ({
  id: `t${n}`, transferNo: `CT-${n}`, branchName: 'Mountain Bakes Gulberg', amount: 1000 * n, fuelCharges: 0,
  date: '2026-12-20', paymentMethod: 'cash', attachments: [],
});

const wrap = (ui: React.ReactElement) => render(<QueryClientProvider client={new QueryClient()}>{ui}</QueryClientProvider>);

describe('Cash transfers waiting for approval', () => {
  test('Pending Approvals asks for all of them, oldest first, with Approve and Reject', () => {
    hook.mockReturnValue({ data: { transfers: [transfer(1), transfer(2)], total: 2 }, isLoading: false });
    wrap(<PendingCashTransfersPanel canDecide limit={200} />);
    expect(hook).toHaveBeenCalledWith({ status: 'awaiting_approval', limit: 200, sortBy: 'createdAt', sortDir: 'asc' });
    expect(screen.getByText('CT-1')).toBeTruthy();
    expect(screen.getByText('CT-2')).toBeTruthy();
    expect(screen.getAllByRole('button', { name: /Approve/ })).toHaveLength(2);
  });

  test('the Daily Ledger keeps its short list', () => {
    hook.mockReturnValue({ data: { transfers: [], total: 0 }, isLoading: false });
    wrap(<PendingCashTransfersPanel canDecide={false} />);
    expect(hook.mock.calls[0][0]).toMatchObject({ limit: 10 });
  });
});
