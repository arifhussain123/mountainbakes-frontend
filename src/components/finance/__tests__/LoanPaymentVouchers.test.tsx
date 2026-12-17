import { afterEach, describe, expect, test, vi } from 'vitest';
import type { ReactElement } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render as rtlRender, screen, waitFor } from '@testing-library/react';
import { toast } from 'sonner';
import { loanClientSettles, loanEntryHeadType, type LoanClientWithBalance, type LoanEntry } from '@mb/shared';
import { LoanEntryDetailsDialog } from '../loans/LoanEntryDetailsDialog';
import { LoanEntryDialog } from '../loans/LoanEntryDialog';

/**
 * Loan payments: against a Refundable Loan they become a PV, against a
 * Receivable Loan an RV — after approval.
 */

const mutateAsync = vi.fn();
let clients: LoanClientWithBalance[] = [];
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ token: 't', user: { id: 'u', role: 'finance_admin' } }) }));
// Reads the session straight from the provider; the photo is not what is tested here.
vi.mock('@/components/shared/AttachmentGallery', () => ({ AttachmentGallery: () => null }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn() } }));
vi.mock('@/lib/queries', async (orig) => ({
  ...(await orig<typeof import('@/lib/queries')>()),
  useBranches: () => ({ data: [] }),
}));
vi.mock('@/lib/finance', async (orig) => ({
  ...(await orig<typeof import('@/lib/finance')>()),
  useFinanceMutation: () => ({ mutateAsync, isPending: false }),
  useLedgerHeads: () => ({ data: [], isLoading: false }),
  useLoanClients: () => ({ data: clients, isLoading: false, isSuccess: true }),
}));

const render = (ui: ReactElement) =>
  rtlRender(<QueryClientProvider client={new QueryClient()}>{ui}</QueryClientProvider>);

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const client = (totalRefundable: number, totalReceivable: number) =>
  ({ id: 'c1', clientCode: 'LC-000010', clientName: 'Tariq', isActive: true, totalRefundable, totalReceivable }) as unknown as LoanClientWithBalance;

function openPayment(c: LoanClientWithBalance) {
  clients = [c];
  render(<LoanEntryDialog open onOpenChange={vi.fn()} defaultClientId="c1" />);
  fireEvent.click(screen.getByRole('button', { name: /Paid Payment/ }));
}

describe('a new loan payment', () => {
  test('the client’s loans decide PV or RV, and the ledger head list', () => {
    expect(loanClientSettles(client(100, 0))).toBe('refundable_loan');
    expect(loanClientSettles(client(0, 100))).toBe('receivable_loan');
    expect(loanClientSettles(client(100, 100))).toBeNull();
    expect(loanClientSettles(client(0, 0))).toBeNull();
    expect(loanEntryHeadType('paid_payment', 'refundable_loan')).toBe('expense');
    expect(loanEntryHeadType('paid_payment', 'receivable_loan')).toBe('income');
    expect(loanEntryHeadType('refundable_loan')).toBe('expense');
    expect(loanEntryHeadType('receivable_loan')).toBe('income');
  });

  test('a refundable-loan client: PV, expense heads, sent for approval', () => {
    openPayment(client(100, 0));
    expect(screen.getByText(/PV — money paid out/)).toBeTruthy();
    expect(screen.getByText('(Expense heads)')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Send for approval' })).toBeTruthy();
    expect(screen.queryByRole('radio')).toBeNull();
  });

  test('a receivable-loan client: RV, income heads', () => {
    openPayment(client(0, 100));
    expect(screen.getByText(/RV — money received/)).toBeTruthy();
    expect(screen.getByText('(Income heads)')).toBeTruthy();
  });

  test('a client with both kinds is asked, and the choice switches the heads', () => {
    openPayment(client(100, 100));
    const rv = screen.getByRole('radio', { name: /Receivable Loan/ });
    expect(rv.getAttribute('aria-checked')).toBe('false');
    expect(screen.queryByText(/(Income|Expense) heads/)).toBeNull();
    fireEvent.click(rv);
    expect(rv.getAttribute('aria-checked')).toBe('true');
    expect(screen.getByText('(Income heads)')).toBeTruthy();
    fireEvent.click(screen.getByRole('radio', { name: /Refundable Loan/ }));
    expect(screen.getByText('(Expense heads)')).toBeTruthy();
  });
});

const payment = {
  id: 'p1', voucherNo: 'LN-000030', entryType: 'paid_payment', settles: 'receivable_loan', status: 'pending_approval',
  clientName: 'Mohsin', clientCode: 'LC-000006', ledgerHeadName: 'Refundable loan Received', businessDate: '2026-12-17',
  amount: 500, debit: 0, credit: 500, balance: 1000, paymentMethod: 'cash', description: 'Part', ledgerVoucherNo: null,
  createdAt: '2026-12-17T10:00:00Z', attachments: [],
} as unknown as LoanEntry;

describe('deciding a pending payment', () => {
  test('approving posts the voucher and names it', async () => {
    mutateAsync.mockResolvedValue({ entry: { ...payment, status: 'posted', ledgerVoucherNo: 'RV-000618' } });
    const onClose = vi.fn();
    render(<LoanEntryDetailsDialog entry={payment} onClose={onClose} canCancel canApprove />);
    fireEvent.click(screen.getByRole('button', { name: 'Approve & post RV' }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(mutateAsync).toHaveBeenCalledWith({ path: '/api/finance/loans/entries/p1/approve', body: {} });
    expect(toast.success).toHaveBeenCalledWith('LN-000030 approved — RV-000618 posted to the Daily Ledger');
  });

  test('rejecting needs a reason', async () => {
    mutateAsync.mockResolvedValue({ entry: payment });
    render(<LoanEntryDetailsDialog entry={payment} onClose={vi.fn()} canCancel canApprove />);
    fireEvent.click(screen.getByRole('button', { name: 'Reject' }));
    const send = screen.getByRole('button', { name: 'Reject payment' }) as HTMLButtonElement;
    expect(send.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText('Why is this payment being rejected?'), { target: { value: 'wrong amount' } });
    fireEvent.click(send);
    await waitFor(() => expect(mutateAsync).toHaveBeenCalledWith({ path: '/api/finance/loans/entries/p1/reject', body: { reason: 'wrong amount' } }));
  });

  test('an accountant sees it but cannot decide it', () => {
    render(<LoanEntryDetailsDialog entry={payment} onClose={vi.fn()} canCancel={false} canApprove={false} />);
    expect(screen.getByText(/RV — money received, given on approval/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Approve|Reject|Cancel this entry/ })).toBeNull();
  });
});
