import { afterEach, describe, expect, test, vi } from 'vitest';
import type { ReactElement } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render as rtlRender, screen, waitFor } from '@testing-library/react';
import { toast } from 'sonner';
import type { SalaryPayment } from '@mb/shared';
import { canConvertSalary, ConvertSalaryToAdvanceDialog } from '../ConvertSalaryToAdvanceDialog';

/**
 * Payroll → Salaries → "Convert to Advance": the dialog asks for a reason,
 * posts it to the payslip's convert endpoint and reports what happened.
 */

const mutateAsync = vi.fn();
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ token: 't', user: { id: 'u', role: 'finance_admin' } }) }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn() } }));
vi.mock('@/lib/finance', async (orig) => ({
  ...(await orig<typeof import('@/lib/finance')>()),
  useFinanceMutation: () => ({ mutateAsync, isPending: false }),
}));

const render = (ui: ReactElement) =>
  rtlRender(<QueryClientProvider client={new QueryClient()}>{ui}</QueryClientProvider>);

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const salary = {
  id: 'sal-42',
  salaryNo: 'SAL-000042',
  employeeId: 'emp-1',
  employeeName: 'Ali Raza',
  department: 'Production',
  designation: 'Baker',
  salaryMonth: '2026-12',
  grossSalary: 30000,
  bonus: 0,
  deductions: 0,
  netSalary: 30000,
  paymentDate: '2026-12-10',
  paymentMethod: 'cash',
  account: 'cash',
  status: 'posted',
  attachments: [],
} as unknown as SalaryPayment;

describe('ConvertSalaryToAdvanceDialog', () => {
  test('needs a reason, then converts and names the new advance', async () => {
    mutateAsync.mockResolvedValue({
      salaryNo: 'SAL-000042',
      advance: { advanceNo: 'ADV-000077' },
      ledgerEntry: { voucherNo: 'PV-000900' },
      ledgerRemoved: 'PV-000812',
      ledgerReversed: null,
      releasedAdvanceNos: [],
      postingError: null,
    });
    const onOpenChange = vi.fn();
    render(<ConvertSalaryToAdvanceDialog salary={salary} onOpenChange={onOpenChange} />);

    expect(screen.getByText('Convert SAL-000042 into an advance')).toBeTruthy();
    expect(screen.getByText(/replaced by the advance's own voucher/)).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Convert to Advance' }));
    expect(mutateAsync).not.toHaveBeenCalled();
    expect(toast.error).toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText('Reason'), { target: { value: 'It was an advance' } });
    fireEvent.click(screen.getByRole('button', { name: 'Convert to Advance' }));

    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
    expect(mutateAsync).toHaveBeenCalledWith({
      path: '/api/finance/payroll/salaries/sal-42/convert-to-advance',
      body: { reason: 'It was an advance' },
    });
    expect(toast.success).toHaveBeenCalledWith('SAL-000042 converted to ADV-000077', {
      description: 'Posted as PV-000900 · PV-000812 removed',
    });
  });

  test('a stuck approved-not-posted payslip cannot be converted', () => {
    expect(canConvertSalary({ ...salary, status: 'approved' })).toBe(false);
    expect(canConvertSalary({ ...salary, status: 'pending_approval' })).toBe(true);
    expect(canConvertSalary(salary)).toBe(true);
  });
});
