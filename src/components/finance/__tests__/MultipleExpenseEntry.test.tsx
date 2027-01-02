import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render as rtlRender, screen, waitFor } from '@testing-library/react';
import { toast } from 'sonner';
import { ApiError } from '@/utils/api';
import { NewFinanceEntry } from '../NewFinanceEntry';

/**
 * New income or expense entry: Single Entry is the ordinary form, Multiple
 * Entry keys several expenses that share everything but ledger head,
 * description and amount
 * and sends them as one all-or-nothing request.
 */

const HEAD = '70000000-0000-4000-8000-000000000001';
const HEAD2 = '70000000-0000-4000-8000-000000000002';
const PHOTO = '80000000-0000-4000-8000-000000000001';
const h = vi.hoisted(() => ({ mutateAsync: vi.fn(), check: { allowed: true, restriction: null as unknown } }));

vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ token: 't', user: { id: 'u', role: 'accountant' } }) }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock('@/lib/queries', () => ({ useBranches: () => ({ data: [{ id: 'b1', name: 'Production' }, { id: 'b2', name: 'Saddar' }] }) }));
vi.mock('@/lib/finance', async (orig) => ({
  ...(await orig<typeof import('@/lib/finance')>()),
  useLedgerHeads: () => ({ data: [{ id: HEAD, name: 'Office & Admin', type: 'expense' }, { id: HEAD2, name: 'Utilities', type: 'expense' }, { id: 'inc', name: 'Other Income', type: 'income' }] }),
  useFinanceMutation: () => ({ mutateAsync: h.mutateAsync, isPending: false }),
}));
vi.mock('@/lib/restrictions', async (orig) => ({
  ...(await orig<typeof import('@/lib/restrictions')>()),
  useRestrictionCheck: () => ({ ...h.check, check: null, unverified: false, isLoading: false, refetch: vi.fn() }),
}));
vi.mock('@/components/shared/PhotoCapture', () => ({
  PhotoCapture: ({ onChange, error }: { onChange: (a: unknown[]) => void; error?: string }) => (
    <div>
      <button type="button" onClick={() => onChange([{ id: PHOTO }])}>add receipt</button>
      {error && <p>{error}</p>}
    </div>
  ),
}));
// A plain <select>: what is under test is the form, not the popup.
vi.mock('@/components/ui/select', () => ({
  Select: ({ value, onValueChange, children }: { value: string; onValueChange: (v: string) => void; children: React.ReactNode }) => (
    <select value={value} onChange={(e) => onValueChange(e.target.value)}><option value="" />{children}</select>
  ),
  SelectTrigger: () => null,
  SelectValue: () => null,
  SelectContent: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  SelectItem: ({ value, children }: { value: string; children: React.ReactNode }) => <option value={value}>{children}</option>,
}));

const render = (ui: React.ReactElement) =>
  rtlRender(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { enabled: false } } })}>{ui}</QueryClientProvider>);
const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
const mode = (name: string) => fireEvent.click(screen.getByRole('radio', { name }));
const total = () => screen.getByTestId('multi-total').textContent;

function openMultiple() {
  const onSuccess = vi.fn();
  render(<NewFinanceEntry onSuccess={onSuccess} />);
  mode('Multiple Entry');
  return onSuccess;
}
/** The ledger head of each item row. */
const rowHeads = () =>
  [...screen.getByText('Save All Expenses').closest('form')!.querySelectorAll<HTMLSelectElement>('li select')];
function fillThree() {
  type('Business date', '2027-02-01');
  [['Office Rent', '15000'], ['Electricity Bill', '5000'], ['Internet Bill', '3000']].forEach(([d, a], i) => {
    if (i > 0) click('Add Items');
    fireEvent.change(rowHeads()[i]!, { target: { value: i === 1 ? HEAD2 : HEAD } });
    type(`Description, item ${i + 1}`, d!);
    type(`Amount, item ${i + 1}`, a!);
  });
}

beforeEach(() => { h.check = { allowed: true, restriction: null }; });
afterEach(() => { cleanup(); vi.clearAllMocks(); });

describe('New entry modes', () => {
  test('opens on Single Entry, and switching modes keeps what was typed in both', () => {
    render(<NewFinanceEntry />);
    expect((screen.getByRole('radio', { name: 'Single Entry' }) as HTMLInputElement).checked).toBe(true);
    expect(screen.queryByText('Save All Expenses')).toBeNull();
    fireEvent.change(screen.getByPlaceholderText('e.g. October office rent'), { target: { value: 'Van fuel' } });
    mode('Multiple Entry');
    type('Description, item 1', 'Office Rent');
    mode('Single Entry');
    expect((screen.getByPlaceholderText('e.g. October office rent') as HTMLInputElement).value).toBe('Van fuel');
    mode('Multiple Entry');
    expect((screen.getByLabelText('Description, item 1') as HTMLInputElement).value).toBe('Office Rent');
  });

  test('only an expense offers the two modes; income is the ordinary form, and coming back keeps the rows', () => {
    openMultiple();
    type('Description, item 1', 'Office Rent');
    click('income');
    expect(screen.queryByRole('radio')).toBeNull();
    expect(screen.getByText('Save All Expenses').closest('[hidden]')).toBeTruthy();
    expect(screen.getByText('Save').closest('[hidden]')).toBeNull();
    expect(screen.getAllByRole('option', { name: 'Other Income' }).length).toBe(1);
    click('expense');
    expect(screen.getByText('Save All Expenses').closest('[hidden]')).toBeNull();
    expect((screen.getByLabelText('Description, item 1') as HTMLInputElement).value).toBe('Office Rent');
  });

  test('rows add up, and deleting one leaves the others as they were', () => {
    openMultiple();
    fillThree();
    expect(total()).toMatch(/23,000/);
    click('Delete item 2');
    expect((screen.getByLabelText('Description, item 1') as HTMLInputElement).value).toBe('Office Rent');
    expect((screen.getByLabelText('Description, item 2') as HTMLInputElement).value).toBe('Internet Bill');
    expect((screen.getByLabelText('Amount, item 2') as HTMLInputElement).value).toBe('3000');
    expect(rowHeads().map((s) => s.value)).toEqual([HEAD, HEAD]);
    expect(total()).toMatch(/18,000/);
  });

  test('sends every item with the shared fields in one request and reports how many were saved', async () => {
    h.mutateAsync.mockResolvedValue({ entries: [{}, {}, {}] });
    const onSuccess = openMultiple();
    fillThree();
    click('add receipt');
    click('Save All Expenses');
    await waitFor(() => expect(onSuccess).toHaveBeenCalledTimes(1));
    const call = h.mutateAsync.mock.calls[0]![0];
    expect(call.path).toBe('/api/finance/income/entries/batch');
    expect(call.headers['Idempotency-Key']).toMatch(/^expense-batch-/);
    expect(call.body).toMatchObject({
      businessDate: '2027-02-01', account: 'cash', paymentMethod: 'cash', attachmentIds: [PHOTO],
      items: [
        { ledgerHeadId: HEAD, description: 'Office Rent', amount: 15000 },
        { ledgerHeadId: HEAD2, description: 'Electricity Bill', amount: 5000 },
        { ledgerHeadId: HEAD, description: 'Internet Bill', amount: 3000 },
      ],
    });
    expect(vi.mocked(toast.success).mock.calls[0]![0]).toMatch(/^3 separate expenses saved/);
  });

  test('a bad row shows its own errors, a missing receipt is named, and nothing is sent', async () => {
    openMultiple();
    fillThree();
    type('Description, item 2', '');
    fireEvent.change(rowHeads()[0]!, { target: { value: '' } });
    type('Amount, item 3', '0');
    click('Save All Expenses');
    await screen.findByText('Description is required');
    expect(screen.getByText('Amount must be greater than 0')).toBeTruthy();
    expect(rowHeads()[0]!.closest('li')!.textContent).toMatch(/Select a ledger head/);
    expect(screen.getByText('A photo is required')).toBeTruthy();
    expect(h.mutateAsync).not.toHaveBeenCalled();
  });

  test('a retry reuses the key; an edited batch gets a new one; a used receipt says to check the list', async () => {
    h.mutateAsync.mockRejectedValue(new Error('Network down'));
    const onSuccess = openMultiple();
    fillThree();
    click('add receipt');
    const attempt = async (n: number) => {
      click('Save All Expenses');
      await waitFor(() => expect(toast.error).toHaveBeenCalledTimes(n));
      return h.mutateAsync.mock.calls[n - 1]![0].headers['Idempotency-Key'];
    };
    const first = await attempt(1);
    expect(await attempt(2)).toBe(first);
    type('Amount, item 3', '3500');
    h.mutateAsync.mockRejectedValue(new ApiError('gone', 409, { code: 'attachment_unavailable' }));
    expect(await attempt(3)).not.toBe(first);
    expect(vi.mocked(toast.error).mock.calls[2]![0]).toMatch(/may already be saved/);
    expect(onSuccess).not.toHaveBeenCalled();
  });

  test('a restricted date holds the save back', () => {
    h.check = { allowed: false, restriction: { code: 'LEDGER_BACKDATE', severity: 'blocking', title: 'Back-dated', messages: ['Too old'], requiresAdminApproval: true } };
    openMultiple();
    fillThree();
    expect(screen.getByText('Save All Expenses').closest('button')!.disabled).toBe(true);
    expect(screen.getAllByText(/Use Single Entry/).length).toBe(1);
  });
});
