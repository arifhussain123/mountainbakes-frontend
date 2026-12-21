import { afterEach, describe, expect, test, vi } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen } from '@testing-library/react';
import { PendingApprovalsPanel } from '../PendingApprovalsPanel';

/**
 * Pending Approvals lists everything waiting, every kind, with no date chosen
 * (owner, 2026-12-21) — branch income approvals included, which the plain
 * undated list leaves out for older readers.
 */

const apiCall = vi.fn();
vi.mock('@/utils/api', async (orig) => ({ ...(await orig<typeof import('@/utils/api')>()), apiCall: (...a: unknown[]) => apiCall(...a) }));
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ token: 't', user: { id: 'u', role: 'finance_admin' } }) }));
vi.mock('@/lib/finance', async (orig) => ({ ...(await orig<typeof import('@/lib/finance')>()), useFinanceMutation: () => ({ mutateAsync: vi.fn(), isPending: false }) }));

afterEach(() => {
  cleanup();
  apiCall.mockReset();
});

const item = (kind: string, refNo: string, date: string) => ({ kind, id: refNo, refNo, date, description: '', amount: 100, status: 'pending_approval', raisedBy: null });

describe('Pending Approvals — every kind', () => {
  test('asks for all=1 with no date and lists each kind', async () => {
    apiCall.mockResolvedValue({ items: [item('transaction', 'FTX-1', '2026-08-01'), item('branch_income', 'INC-1', '2026-09-02'), item('loan_payment', 'LN-1', '2026-12-01')] });
    render(
      <QueryClientProvider client={new QueryClient()}>
        <PendingApprovalsPanel title="Everything waiting for approval — all kinds" showEmpty everyKind />
      </QueryClientProvider>,
    );
    expect(await screen.findByText('INC-1')).toBeTruthy();
    expect(screen.getByText('FTX-1')).toBeTruthy();
    expect(screen.getByText('LN-1')).toBeTruthy();
    const url = String(apiCall.mock.calls[0][0]);
    expect(url).toContain('all=1');
    expect(url).not.toContain('from=');
  });

  test('hideDrafts leaves drafts out (Pending Approvals)', async () => {
    apiCall.mockResolvedValue({ items: [{ ...item('transaction', 'FTX-9', '2026-08-01'), status: 'draft' }, item('salary', 'SAL-1', '2026-09-01')] });
    render(
      <QueryClientProvider client={new QueryClient()}>
        <PendingApprovalsPanel title="All" showEmpty everyKind hideDrafts />
      </QueryClientProvider>,
    );
    expect(await screen.findByText('SAL-1')).toBeTruthy();
    expect(screen.queryByText('FTX-9')).toBeNull();
  });

  test('without everyKind the request is unchanged', async () => {
    apiCall.mockResolvedValue({ items: [] });
    render(
      <QueryClientProvider client={new QueryClient()}>
        <PendingApprovalsPanel showEmpty />
      </QueryClientProvider>,
    );
    expect(await screen.findByText(/Nothing is waiting for approval —/)).toBeTruthy();
    expect(String(apiCall.mock.calls[0][0])).toBe('/api/finance/pending-approvals');
  });
});
