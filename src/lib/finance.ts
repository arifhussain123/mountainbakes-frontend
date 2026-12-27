'use client';

import { normalizeCashTransfer, normalizeCashTransferList } from '@/lib/cashTransferCompat';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/hooks/useAuth';
import { apiCall } from '@/utils/api';
import { FINANCE_QK_ROOT, qk } from '@/lib/queryKeys';
import type {
  FinanceMonthEvent,
  FinanceMonthLedger,
  FinanceMonthRecord,
  FinanceMonthStatement,
  FinanceMonthStatementType,
  AiCaptureResult,
  Attachment,
  BranchAccountAdjustment,
  BranchShareBalance,
  CashTransfer,
  DemandRecordDetail,
  DemandRecordResult,
  MonthStatement,
  DailySaleRecordDetail,
  EmployeeAdvance,
  EmployeeAdvanceSummary,
  EmployeeProfile,
  PartnerLedger,
  PartnerLedgerTransactions,
  SalaryLedger,
  SalaryLedgerPayments,
  FinanceAuditLog,
  FinanceDashboard,
  FinancePendingApproval,
  FinanceDashboardMetric,
  FinanceDashboardRecordsPage,
  FinanceDailySaleList,
  FinanceDayClosing,
  FinanceMonthlyDashboard,
  FinanceEmployee,
  FinancePartner,
  FinanceReport,
  FinanceSettings,
  FinanceTicket,
  FinanceTicketPage,
  FinanceTicketReferenceLookup,
  FinanceTicketStats,
  FinanceTicketVersion,
  FinanceDocumentEvent,
  FinanceDocumentType,
  FinanceTransaction,
  LedgerEntry,
  LedgerHead,
  LedgerPage,
  LoanClientDetail,
  LoanClientWithBalance,
  LoanLedgerPage,
  LedgerSummary,
  PartnerExpense,
  PartnerShareSummary,
  SalaryPayment,
  SalaryRevision,
} from '@mb/shared';
import { saveBlob } from '@/utils/saveBlob';

/**
 * Finance Ledger data layer.
 *
 * Its own module rather than more lines in lib/queries.ts, which is already ~1000
 * lines of operations hooks: the finance module is a separate product surface
 * with its own roles, and mixing its hooks in would mean every branch screen
 * importing a file that also knows about payroll.
 *
 * Every key comes from `qk` (queryKeys.ts) — never hand-rolled. A key that
 * differs from the canonical one by even a shape detail creates a second cache
 * entry that invalidations silently miss, and in this module that shows up as an
 * approval that appears not to have happened.
 *
 * Mutations invalidate the WHOLE finance subtree (`FINANCE_QK_ROOT`) rather than
 * naming the affected keys. That is deliberate: approving one voucher moves the
 * dashboard, the ledger, the day's closing, the pending counts and the audit
 * trail at once, and enumerating them is a list that goes stale the moment a
 * screen is added. The subtree is a handful of cheap queries.
 */

// ---------------------------------------------------------------------------
// Query-string helper
// ---------------------------------------------------------------------------

/** Drop empty values so `?branchId=&status=` never reaches the API as a filter. */
export function toQuery(params: Record<string, unknown>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === '') continue;
    search.set(key, String(value));
  }
  const qs = search.toString();
  return qs ? `?${qs}` : '';
}

/** Shared by every hook below: no token means no request, not a 401. */
function useToken() {
  const { token } = useAuth();
  return token;
}

// ---------------------------------------------------------------------------
// Dashboard, ledger, heads
// ---------------------------------------------------------------------------

// A `type`, not an `interface` — see the note on LedgerFilters below: only a
// type alias gets the implicit index signature `qk.financeDashboard` needs.
export type FinanceDashboardFilters = {
  from?: string;
  to?: string;
  branchId?: string;
};

export function useFinanceDashboard(filters: FinanceDashboardFilters = {}) {
  const token = useToken();
  return useQuery({
    queryKey: qk.financeDashboard(filters),
    enabled: Boolean(token),
    // 15s, matching the app's LIVE_STALE_TIME convention for intraday figures:
    // the dashboard is what a finance user leaves open while approving, and a
    // 60s default would show pending counts that are already dealt with.
    staleTime: 15_000,
    queryFn: () => apiCall<FinanceDashboard>(`/api/finance/dashboard${toQuery(filters)}`, {}, token),
  });
}

/**
 * Every document waiting for approval — the rows behind the dashboard's
 * "pending approval" figure. Under the finance root key, so approving or
 * rejecting any document refreshes it.
 */
/**
 * Every document waiting for approval — all kinds. With a From–To range, only
 * those dated in it (by each document's own business date), and branch income
 * approvals are included too.
 */
export function useFinancePendingApprovals(
  range: { from?: string; to?: string } = {},
  opts: { enabled?: boolean; everyKind?: boolean } = {},
) {
  const token = useToken();
  return useQuery({
    queryKey: [...qk.financePendingApprovals(range.from, range.to), opts.everyKind ? 'every-kind' : 'listed-kinds'],
    enabled: Boolean(token) && (opts.enabled ?? true),
    staleTime: 15_000,
    queryFn: async () =>
      (await apiCall<{ items: FinancePendingApproval[] }>(
        `/api/finance/pending-approvals${toQuery({ from: range.from, to: range.to, all: opts.everyKind ? '1' : undefined })}`,
        {},
        token,
      )).items,
  });
}

/** The monthly Finance Dashboard's filters. `month` is 'YYYY-MM'; `from`/`to` narrow it. */
export type FinanceMonthlyDashboardFilters = {
  month: string;
  from?: string;
  to?: string;
  branchId?: string;
};

/**
 * The monthly dashboard (migration 128). One request per filter change — every
 * card, chart and table on the page reads this one response, so they cannot show
 * different months or branches. The previous response stays on screen while the
 * next loads (`placeholderData`), so changing a filter never blanks the page.
 */
export function useFinanceMonthlyDashboard(filters: FinanceMonthlyDashboardFilters) {
  const token = useToken();
  return useQuery({
    queryKey: qk.financeMonthlyDashboard(filters),
    enabled: Boolean(token),
    staleTime: 60_000,
    placeholderData: (previous) => previous,
    queryFn: () => apiCall<FinanceMonthlyDashboard>(`/api/finance/dashboard/monthly${toQuery(filters)}`, {}, token),
  });
}

export type FinanceDashboardRecordsFilters = {
  metric: FinanceDashboardMetric;
  from: string;
  to: string;
  branchId?: string;
  noBranch?: boolean;
  ledgerHeadId?: string;
  search?: string;
  page: number;
  pageSize: number;
};

/** The source records behind one dashboard figure, paged on the server. */
export function useFinanceDashboardRecords(filters: FinanceDashboardRecordsFilters | null) {
  const token = useToken();
  return useQuery({
    queryKey: qk.financeDashboardRecords(filters ?? {}),
    enabled: Boolean(token) && filters !== null,
    staleTime: 60_000,
    placeholderData: (previous) => previous,
    queryFn: () =>
      apiCall<FinanceDashboardRecordsPage>(
        `/api/finance/dashboard/records${toQuery({ ...filters, noBranch: filters?.noBranch ? 'true' : undefined })}`,
        {},
        token,
      ),
  });
}

/**
 * A `type`, not an `interface`, and that is load-bearing: TypeScript gives an
 * object type alias an implicit index signature but never gives one to an
 * interface, so only this form is assignable to the `Record<string, unknown>`
 * that `qk.financeLedger` takes. Declared as an interface it fails to compile at
 * the call site below.
 */
export type LedgerFilters = {
  from?: string;
  to?: string;
  branchId?: string;
  ledgerHeadId?: string;
  type?: string;
  account?: string;
  status?: string;
  sourceType?: string;
  voucherNo?: string;
  search?: string;
  minAmount?: number;
  maxAmount?: number;
  limit?: number;
  offset?: number;
};

export function useLedger(filters: LedgerFilters) {
  const token = useToken();
  return useQuery({
    queryKey: qk.financeLedger(filters as Record<string, unknown>),
    enabled: Boolean(token),
    staleTime: 15_000,
    queryFn: () => apiCall<LedgerPage>(`/api/finance/ledger${toQuery(filters)}`, {}, token),
  });
}

// ---------------------------------------------------------------------------
// Refundable & Receivable Loans — the loan register, beside the finance ledger
// ---------------------------------------------------------------------------

/** Loan ledger filters. A `type`, for the index-signature reason `LedgerFilters` gives. */
export type LoanLedgerFilters = {
  from: string;
  to: string;
  clientId?: string;
  branchId?: string;
  entryType?: string;
  ledgerHeadId?: string;
  paymentMethod?: string;
  status?: string;
  search?: string;
  limit?: number;
  offset?: number;
};

export function useLoanLedger(filters: LoanLedgerFilters, enabled = true) {
  const token = useToken();
  return useQuery({
    queryKey: qk.financeLoanLedger(filters as Record<string, unknown>),
    enabled: Boolean(token) && enabled,
    staleTime: 15_000,
    queryFn: () => apiCall<LoanLedgerPage>(`/api/finance/loans/ledger${toQuery(filters)}`, {}, token),
  });
}

/** Every client with its posted totals — the dropdowns and the Detail of Clients table. */
export function useLoanClients() {
  const token = useToken();
  return useQuery({
    queryKey: qk.financeLoanClients(),
    enabled: Boolean(token),
    staleTime: 30_000,
    queryFn: async () =>
      (await apiCall<{ clients: LoanClientWithBalance[] }>('/api/finance/loans/clients', {}, token)).clients,
  });
}

export function useLoanClient(id: string | null) {
  const token = useToken();
  return useQuery({
    queryKey: qk.financeLoanClient(id ?? ''),
    enabled: Boolean(token) && Boolean(id),
    queryFn: () => apiCall<LoanClientDetail>(`/api/finance/loans/clients/${id}`, {}, token),
  });
}

/**
 * Cash transfers — Finance's review board (migration 118). A `type`, for the
 * index-signature reason `LedgerFilters` gives.
 */
export type CashTransferFilters = {
  from?: string;
  to?: string;
  branchId?: string;
  status?: string;
  paymentMethod?: string;
  search?: string;
  sortBy?: string;
  sortDir?: 'asc' | 'desc';
  limit?: number;
  offset?: number;
};

export function useFinanceCashTransfers(filters: CashTransferFilters, opts?: { enabled?: boolean }) {
  const token = useToken();
  return useQuery({
    queryKey: qk.financeCashTransfers(filters as Record<string, unknown>),
    enabled: Boolean(token) && (opts?.enabled ?? true),
    staleTime: 15_000,
    placeholderData: (previous) => previous,
    queryFn: () =>
      apiCall<{ transfers: CashTransfer[]; total: number }>(
        `/api/finance/cash-transfers${toQuery(filters)}`,
        {},
        token,
      ).then(normalizeCashTransferList),
  });
}

/** One transfer by id — what a Daily Ledger row opens from its `sourceId`. */
export function useFinanceCashTransfer(id: string | null) {
  const token = useToken();
  return useQuery({
    queryKey: qk.financeCashTransfer(id ?? ''),
    enabled: Boolean(token) && Boolean(id),
    staleTime: 15_000,
    queryFn: () => apiCall<CashTransfer>(`/api/finance/cash-transfers/${id}`, {}, token).then(normalizeCashTransfer),
  });
}

/** One entry by id — what a PV/RV voucher number opens from a Finance Income drill-down. */
export function useLedgerEntry(id: string | null) {
  const token = useToken();
  return useQuery({
    queryKey: qk.financeLedgerEntry(id ?? ''),
    enabled: Boolean(token) && Boolean(id),
    staleTime: 15_000,
    queryFn: () => apiCall<{ entry: LedgerEntry }>(`/api/finance/ledger/${id}`, {}, token).then((r) => r.entry),
  });
}

// A `type`, for the same index-signature reason as `LedgerFilters` above.
export type LedgerSummaryFilters = {
  date: string;
  branchId?: string;
};

/**
 * The Daily Ledger's top summary — month-to-date as of `date`, and NOT
 * derived from `useLedger()`'s page-scoped `openingBalance`/`closingBalance`.
 * Deliberately excludes the table's other filters (ledgerHeadId, type,
 * account, status, search, amount range) — the summary's scope is fixed to
 * date + branch, per the feature's own spec.
 */
export function useLedgerSummary(filters: LedgerSummaryFilters) {
  const token = useToken();
  return useQuery({
    queryKey: qk.financeLedgerSummary(filters as Record<string, unknown>),
    enabled: Boolean(token),
    staleTime: 15_000,
    queryFn: () => apiCall<LedgerSummary>(`/api/finance/ledger/summary${toQuery(filters)}`, {}, token),
  });
}

export function useLedgerHeads(includeInactive = false) {
  const token = useToken();
  return useQuery({
    queryKey: qk.financeHeads(includeInactive),
    enabled: Boolean(token),
    // The chart of accounts changes a few times a year. Five minutes keeps every
    // form's head dropdown off the network without going stale in practice.
    staleTime: 5 * 60_000,
    queryFn: async () =>
      (await apiCall<{ heads: LedgerHead[] }>(
        `/api/finance/heads${toQuery({ includeInactive: includeInactive || undefined })}`,
        {},
        token,
      )).heads,
  });
}

// ---------------------------------------------------------------------------
// Manual entries, salaries, partner expenses
// ---------------------------------------------------------------------------

export function useFinanceEntries(filters: Record<string, unknown>) {
  const token = useToken();
  return useQuery({
    queryKey: qk.financeEntries(filters),
    enabled: Boolean(token),
    queryFn: () =>
      apiCall<{ entries: FinanceTransaction[]; total: number }>(
        `/api/finance/income/entries${toQuery(filters)}`,
        {},
        token,
      ),
  });
}

/** One entry, fresh — what the details popup shows, voucher number included once posted. */
export function useFinanceEntry(id: string | null) {
  const token = useToken();
  return useQuery({
    queryKey: qk.financeEntry(id ?? ''),
    enabled: Boolean(token && id),
    queryFn: () => apiCall<{ entry: FinanceTransaction }>(`/api/finance/income/entries/${id}`, {}, token),
    select: (r) => r.entry,
  });
}

/** Everyone who has sent an entry for approval — the queue's "Submitted by" filter. */
export function useFinanceEntrySubmitters() {
  const token = useToken();
  return useQuery({
    queryKey: qk.financeEntrySubmitters(),
    enabled: Boolean(token),
    staleTime: 5 * 60_000,
    queryFn: () => apiCall<{ submitters: { id: string; name: string }[] }>(`/api/finance/income/entries/submitters`, {}, token),
    select: (r) => r.submitters,
  });
}

/**
 * An entry's or a deposit's workflow history (create, edit, submit, reject,
 * resubmit, approve), oldest first. `path` is the document's own URL — the
 * finance or the branch one — and `/history` is appended.
 */
export function useDocumentHistory(type: FinanceDocumentType, id: string | null, path: string) {
  const token = useToken();
  return useQuery({
    queryKey: qk.financeDocumentHistory(type, id ?? ''),
    enabled: Boolean(token && id),
    queryFn: () => apiCall<{ events: FinanceDocumentEvent[] }>(`${path}/history`, {}, token),
    select: (r) => r.events,
  });
}

export function useSalaryPayments(filters: Record<string, unknown>) {
  const token = useToken();
  return useQuery({
    queryKey: qk.financeSalaries(filters),
    enabled: Boolean(token),
    queryFn: () =>
      apiCall<{ salaries: SalaryPayment[]; total: number }>(
        `/api/finance/payroll/salaries${toQuery(filters)}`,
        {},
        token,
      ),
  });
}

/**
 * Distinct department names for a filter dropdown, case/whitespace-insensitive.
 *
 * `department` on `finance_employees` is free text (an `<Input>`, not a
 * `<Select>`), so "Production" and "production" are different strings to a
 * plain `Set`. Employee create/edit now normalizes on save, but existing rows
 * (and anything written outside the app) can still disagree — dedupe here too
 * so the dropdown never shows the same department twice.
 */
export function uniqueDepartments(employees: { department: string }[] | undefined): string[] {
  const byKey = new Map<string, string>();
  for (const e of employees ?? []) {
    const trimmed = e.department.trim();
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (!byKey.has(key)) byKey.set(key, trimmed);
  }
  return [...byKey.values()].sort();
}

export function useFinanceEmployees(includeInactive = false) {
  const token = useToken();
  return useQuery({
    queryKey: qk.financeEmployees(includeInactive),
    enabled: Boolean(token),
    staleTime: 5 * 60_000,
    queryFn: async () =>
      (await apiCall<{ employees: FinanceEmployee[] }>(
        `/api/finance/payroll/employees${toQuery({ includeInactive: includeInactive || undefined })}`,
        {},
        token,
      )).employees,
  });
}

// ---------------------------------------------------------------------------
// Read-only year ledgers
//
// `placeholderData` keeps the previous year's grid on screen while the next one
// loads, so changing the year or typing in the search box swaps the figures in
// place instead of flashing a skeleton.
// ---------------------------------------------------------------------------

export function useSalaryLedger(filters: Record<string, unknown>) {
  const token = useToken();
  return useQuery({
    queryKey: qk.financeSalaryLedger(filters),
    enabled: Boolean(token),
    placeholderData: (previous) => previous,
    queryFn: async () =>
      (await apiCall<{ ledger: SalaryLedger }>(`/api/finance/payroll/ledger${toQuery(filters)}`, {}, token)).ledger,
  });
}

/** The payslips behind a cell, an employee or a year. `null` keeps it idle. */
export function useSalaryLedgerPayments(filters: Record<string, unknown> | null) {
  const token = useToken();
  return useQuery({
    queryKey: qk.financeSalaryLedgerPayments(filters ?? {}),
    enabled: Boolean(token && filters),
    queryFn: () =>
      apiCall<SalaryLedgerPayments>(`/api/finance/payroll/ledger/payments${toQuery(filters ?? {})}`, {}, token),
  });
}

/** Biodata, resignation history and last approved salary for one employee. */
export function useEmployeeProfile(employeeId: string | null) {
  const token = useToken();
  return useQuery({
    queryKey: qk.financeEmployeeProfile(employeeId ?? ''),
    enabled: Boolean(token && employeeId),
    queryFn: async () =>
      (await apiCall<{ profile: EmployeeProfile }>(`/api/finance/payroll/employees/${employeeId}`, {}, token)).profile,
  });
}

/** Employees matching a code or a name, resigned and inactive ones included. */
export function useEmployeeSearch(term: string, enabled: boolean) {
  const token = useToken();
  return useQuery({
    queryKey: qk.financeEmployeeSearch(term),
    enabled: Boolean(token) && enabled,
    placeholderData: (previous) => previous,
    queryFn: async () =>
      (await apiCall<{ employees: FinanceEmployee[] }>(
        `/api/finance/payroll/employees${toQuery({ includeInactive: true, search: term || undefined })}`,
        {},
        token,
      )).employees,
  });
}

export function usePartnerLedger(filters: Record<string, unknown>) {
  const token = useToken();
  return useQuery({
    queryKey: qk.financePartnerLedger(filters),
    enabled: Boolean(token),
    placeholderData: (previous) => previous,
    queryFn: async () =>
      (await apiCall<{ ledger: PartnerLedger }>(`/api/finance/partner-expenses/ledger${toQuery(filters)}`, {}, token))
        .ledger,
  });
}

export function usePartnerLedgerTransactions(filters: Record<string, unknown> | null) {
  const token = useToken();
  return useQuery({
    queryKey: qk.financePartnerLedgerTransactions(filters ?? {}),
    enabled: Boolean(token && filters),
    queryFn: () =>
      apiCall<PartnerLedgerTransactions>(
        `/api/finance/partner-expenses/ledger/transactions${toQuery(filters ?? {})}`,
        {},
        token,
      ),
  });
}

/** Only fetches once a dialog actually opens with an employee — no point warming this on every payroll page load. */
export function useSalaryRevisions(employeeId: string | null) {
  const token = useToken();
  return useQuery({
    queryKey: qk.financeSalaryRevisions(employeeId ?? ''),
    enabled: Boolean(token) && Boolean(employeeId),
    queryFn: async () =>
      (await apiCall<{ revisions: SalaryRevision[] }>(
        `/api/finance/payroll/employees/${employeeId}/salary-revisions`,
        {},
        token,
      )).revisions,
  });
}

export function useEmployeeAdvances(filters: Record<string, unknown>) {
  const token = useToken();
  return useQuery({
    queryKey: qk.financeAdvances(filters),
    enabled: Boolean(token),
    queryFn: () =>
      apiCall<{ advances: EmployeeAdvance[]; total: number }>(
        `/api/finance/payroll/advances${toQuery(filters)}`,
        {},
        token,
      ),
  });
}

/**
 * One employee's advance position — what they have been paid, what a payslip has
 * already recovered, and what the next one still has to.
 *
 * Only fetches once an employee is actually chosen, and never goes stale on its
 * own: creating a payslip or an advance invalidates the whole finance subtree,
 * which is the only thing that can move these figures.
 */
export function useEmployeeAdvanceSummary(employeeId: string | null) {
  const token = useToken();
  return useQuery({
    queryKey: qk.financeAdvanceSummary(employeeId ?? ''),
    enabled: Boolean(token) && Boolean(employeeId),
    queryFn: async () =>
      (await apiCall<{ summary: EmployeeAdvanceSummary }>(
        `/api/finance/payroll/employees/${employeeId}/advance-summary`,
        {},
        token,
      )).summary,
  });
}

export function usePartnerExpenses(filters: Record<string, unknown>) {
  const token = useToken();
  return useQuery({
    queryKey: qk.financePartnerExpenses(filters),
    enabled: Boolean(token),
    queryFn: () =>
      apiCall<{ expenses: PartnerExpense[]; total: number }>(
        `/api/finance/partner-expenses${toQuery(filters)}`,
        {},
        token,
      ),
  });
}

export function useFinancePartners(includeInactive = false) {
  const token = useToken();
  return useQuery({
    queryKey: qk.financePartners(includeInactive),
    enabled: Boolean(token),
    staleTime: 5 * 60_000,
    queryFn: async () =>
      (await apiCall<{ partners: FinancePartner[] }>(
        `/api/finance/partner-expenses/partners${toQuery({ includeInactive: includeInactive || undefined })}`,
        {},
        token,
      )).partners,
  });
}

export function usePartnerShareSummary(from?: string, to?: string) {
  const token = useToken();
  return useQuery({
    queryKey: qk.financePartnerShareSummary(from, to),
    enabled: Boolean(token),
    queryFn: async () =>
      (await apiCall<{ summary: PartnerShareSummary }>(
        `/api/finance/partner-expenses/share-summary${toQuery({ from, to })}`,
        {},
        token,
      )).summary,
  });
}

/**
 * What each branch is still owed — recorded share minus what has been paid out,
 * plus the split the branch is currently on.
 *
 * Read by the payout form so the amount is not keyed from memory. Since each
 * branch may sit on its own percentage, "what do we owe Gilgit" stopped being a
 * number anyone can hold in their head.
 */
export function useBranchShareBalances(branchId?: string) {
  const token = useToken();
  return useQuery({
    queryKey: qk.financeBranchShareBalances(branchId),
    enabled: Boolean(token),
    queryFn: async () =>
      (await apiCall<{ balances: BranchShareBalance[] }>(
        `/api/finance/branch-share/balances${toQuery({ branchId })}`,
        {},
        token,
      )).balances,
  });
}

// ---------------------------------------------------------------------------
// Demand Record — each branch's running balance with the company
// ---------------------------------------------------------------------------

export type DemandRecordFilters = {
  branchId?: string;
  from?: string;
  to?: string;
  search?: string;
  sortDir?: 'asc' | 'desc';
  page?: number;
  pageSize?: number;
};

/**
 * Whose Demand Record a screen reads. Finance reads every branch's; a branch
 * account reads its own at /api/branch-account, where the API takes the branch
 * from the token and ignores any `branchId` sent.
 */
export type DemandRecordScope = 'finance' | 'branch';

const demandRecordPath = (scope: DemandRecordScope) =>
  scope === 'branch' ? '/api/branch-account' : '/api/finance/branch-account';

/**
 * The Demand Record's go-live date. `null` until Finance switches it on, which
 * is the one state the page has to explain rather than show.
 */
export function useDemandRecordSettings(scope: DemandRecordScope = 'finance') {
  const token = useToken();
  return useQuery({
    queryKey: scope === 'branch' ? qk.branchDemandRecordSettings() : qk.financeDemandRecordSettings(),
    enabled: Boolean(token),
    queryFn: () => apiCall<{ startDate: string | null }>(`${demandRecordPath(scope)}/settings`, {}, token),
  });
}

export function useDemandRecord(filters: DemandRecordFilters, opts?: { enabled?: boolean; scope?: DemandRecordScope }) {
  const token = useToken();
  const scope = opts?.scope ?? 'finance';
  return useQuery({
    queryKey: scope === 'branch'
      ? qk.branchDemandRecord(filters as Record<string, unknown>)
      : qk.financeDemandRecord(filters as Record<string, unknown>),
    enabled: Boolean(token) && (opts?.enabled ?? true),
    staleTime: 15_000,
    placeholderData: (previous) => previous,
    queryFn: () => apiCall<DemandRecordResult>(`${demandRecordPath(scope)}${toQuery(filters)}`, {}, token),
  });
}

/** One row with every record behind it. `orderId` null: the branch's opening row. */
export function useDemandRecordDetail(branchId: string | null, orderId: string | null, scope: DemandRecordScope = 'finance') {
  const token = useToken();
  return useQuery({
    queryKey: scope === 'branch' ? qk.branchDemandRecordDetail(orderId) : qk.financeDemandRecordDetail(branchId ?? '', orderId),
    enabled: Boolean(token) && Boolean(branchId),
    queryFn: () =>
      apiCall<DemandRecordDetail>(
        `${demandRecordPath(scope)}/detail${toQuery(scope === 'branch' ? { orderId } : { branchId, orderId })}`,
        {},
        token,
      ),
  });
}

/** The month-end statement: each branch's month of payment and stock. `month` is 'YYYY-MM'. */
export function useMonthStatement(month: string, scope: DemandRecordScope = 'finance', opts?: { enabled?: boolean }) {
  const token = useToken();
  return useQuery({
    queryKey: scope === 'branch' ? qk.branchMonthStatement(month) : qk.financeMonthStatement(month),
    enabled: Boolean(token) && Boolean(month) && (opts?.enabled ?? true),
    staleTime: 15_000,
    queryFn: () => apiCall<MonthStatement>(`${demandRecordPath(scope)}/statement${toQuery({ month })}`, {}, token),
  });
}

export function useDemandRecordAdjustments(branchId?: string, opts?: { enabled?: boolean }) {
  const token = useToken();
  return useQuery({
    queryKey: qk.financeDemandRecordAdjustments(branchId),
    enabled: Boolean(token) && (opts?.enabled ?? true),
    queryFn: async () =>
      (await apiCall<{ adjustments: BranchAccountAdjustment[] }>(
        `/api/finance/branch-account/adjustments${toQuery({ branchId })}`,
        {},
        token,
      )).adjustments,
  });
}

/**
 * The Demand Record as an Excel file: every row of the current filter, built
 * by the API (GET <path>/export) from the same figures the page shows.
 */
export async function downloadDemandRecordExcel(
  filters: Omit<DemandRecordFilters, 'page' | 'pageSize'>,
  token: Parameters<typeof apiCall>[2],
  scope: DemandRecordScope = 'finance',
  fileName = 'demand-record.xlsx',
): Promise<void> {
  const blob = await apiCall<Blob>(`${demandRecordPath(scope)}/export${toQuery(filters)}`, {}, token);
  saveBlob(blob, fileName);
}

// ---------------------------------------------------------------------------
// Closing, settings, audit
// ---------------------------------------------------------------------------

export function useDayClosing(businessDate?: string) {
  const token = useToken();
  return useQuery({
    queryKey: qk.financeClosing(businessDate),
    enabled: Boolean(token),
    staleTime: 15_000,
    queryFn: async () =>
      (await apiCall<{ closing: FinanceDayClosing }>(
        `/api/finance/closing${toQuery({ date: businessDate })}`,
        {},
        token,
      )).closing,
  });
}

export function useClosingHistory(days = 30) {
  const token = useToken();
  return useQuery({
    queryKey: qk.financeClosingHistory(days),
    enabled: Boolean(token),
    queryFn: async () =>
      (await apiCall<{ closings: FinanceDayClosing[] }>(
        `/api/finance/closing/history?days=${days}`,
        {},
        token,
      )).closings,
  });
}

/**
 * Daily Closing → Branch Sales: every branch's Daily Sale Record for a window,
 * each with the day's deposits beside it.
 *
 * No `placeholderData`. Keeping the previous window on screen while the next one
 * loads is the usual way to stop a table flickering, and here it would show one
 * date's sales under another date's heading for as long as the request takes.
 * A new window starts from a skeleton; a refetch of the same window updates in
 * place, because the key has not changed.
 */
export function useFinanceDailySales(opts: {
  from: string;
  to: string;
  branchId?: string | null;
  enabled?: boolean;
}) {
  const token = useToken();
  return useQuery({
    queryKey: qk.financeDailySales(opts),
    enabled: Boolean(token) && (opts.enabled ?? true),
    staleTime: 15_000,
    queryFn: () =>
      apiCall<FinanceDailySaleList>(
        `/api/finance/daily-sales${toQuery({ from: opts.from, to: opts.to, branchId: opts.branchId ?? undefined })}`,
        {},
        token,
      ),
  });
}

/** One branch day in full — the View popup and the print sheet. Null until a row is opened. */
export function useFinanceDailySaleDay(day: { branchId: string; businessDate: string } | null) {
  const token = useToken();
  return useQuery({
    queryKey: qk.financeDailySaleDay(day?.branchId ?? '', day?.businessDate ?? ''),
    enabled: Boolean(token) && day !== null,
    staleTime: 15_000,
    queryFn: () =>
      apiCall<DailySaleRecordDetail>(
        `/api/finance/daily-sales/day${toQuery({ branchId: day!.branchId, date: day!.businessDate })}`,
        {},
        token,
      ),
  });
}

export function useFinanceSettings() {
  const token = useToken();
  return useQuery({
    queryKey: qk.financeSettings(),
    enabled: Boolean(token),
    staleTime: 5 * 60_000,
    queryFn: async () =>
      (await apiCall<{ settings: FinanceSettings }>('/api/finance/settings', {}, token)).settings,
  });
}

export function useFinanceAudit(filters: Record<string, unknown>) {
  const token = useToken();
  return useQuery({
    queryKey: qk.financeAudit(filters),
    enabled: Boolean(token),
    queryFn: async () =>
      (await apiCall<{ logs: FinanceAuditLog[]; total: number }>(
        `/api/finance/audit${toQuery(filters)}`,
        {},
        token,
      )),
  });
}

export function useFinanceReport(query: Record<string, unknown>, enabled = true) {
  const token = useToken();
  return useQuery({
    queryKey: qk.financeReport(query),
    enabled: Boolean(token) && enabled && Boolean(query['type']),
    // A report is a point-in-time document. Re-running it behind the user's back
    // while they read it — or worse, between reading and exporting — would let
    // the screen and the PDF disagree.
    staleTime: Infinity,
    queryFn: async () =>
      (await apiCall<{ report: FinanceReport }>(`/api/finance/reports${toQuery(query)}`, {}, token)).report,
  });
}

// ---------------------------------------------------------------------------
// Mutations
// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// Monthly Ledger Management
// ---------------------------------------------------------------------------

/** One month's ledger: opening, income, expense, closing, status — all from the API. */
export function useFinanceMonthLedger(month: string) {
  const token = useToken();
  return useQuery({
    queryKey: qk.financeMonthLedger(month),
    enabled: Boolean(token) && /^\d{4}-\d{2}$/.test(month),
    staleTime: 15_000,
    queryFn: async () =>
      (await apiCall<{ ledger: FinanceMonthLedger }>(`/api/finance/monthly-ledger${toQuery({ month })}`, {}, token)).ledger,
  });
}

/** Every month with a record — the Monthly Closing History. */
export function useFinanceMonthHistory() {
  const token = useToken();
  return useQuery({
    queryKey: qk.financeMonthHistory(),
    enabled: Boolean(token),
    queryFn: async () =>
      (await apiCall<{ months: FinanceMonthRecord[] }>('/api/finance/monthly-ledger/history', {}, token)).months,
  });
}

/** The month's audit events — Admin / Finance Admin only (the API refuses everyone else). */
export function useFinanceMonthEvents(month: string, enabled: boolean) {
  const token = useToken();
  return useQuery({
    queryKey: qk.financeMonthEvents(month),
    enabled: Boolean(token) && enabled,
    queryFn: async () =>
      (await apiCall<{ events: FinanceMonthEvent[] }>(`/api/finance/monthly-ledger/events${toQuery({ month })}`, {}, token)).events,
  });
}

/** The month's RV (income) or PV (expense) vouchers, date ascending or descending. */
export function useFinanceMonthStatement(month: string, type: FinanceMonthStatementType, sort: 'asc' | 'desc') {
  const token = useToken();
  return useQuery({
    queryKey: qk.financeMonthLedgerStatement(month, type, sort),
    enabled: Boolean(token),
    queryFn: async () =>
      (await apiCall<{ statement: FinanceMonthStatement }>(
        `/api/finance/monthly-ledger/entries${toQuery({ month, type, sort })}`,
        {},
        token,
      )).statement,
  });
}

/**
 * One mutation hook for the whole module.
 *
 * Finance actions are overwhelmingly "POST/PUT to a path, then refresh
 * everything" — approve, reject, submit, create, close the day. Twenty
 * near-identical hooks would be twenty places to forget the invalidation; this
 * is one, and every call site gets the same guarantee.
 */
export function useFinanceMutation<TResult = unknown, TBody = unknown>() {
  const token = useToken();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ path, method = 'POST', body, headers }: { path: string; method?: string; body?: TBody; headers?: Record<string, string> }) =>
      apiCall<TResult>(
        path,
        { method, ...(body !== undefined ? { body: JSON.stringify(body) } : {}), ...(headers ? { headers } : {}) },
        token,
      ),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: FINANCE_QK_ROOT });
    },
  });
}

// ---------------------------------------------------------------------------
// AI Expense Capture
// ---------------------------------------------------------------------------

/**
 * Read staged receipt photos with the AI. Writes nothing to the books — the
 * proposals are saved one by one through the ordinary entry create — so there
 * is nothing to invalidate.
 */
export function useAnalyzeReceipts() {
  const token = useToken();
  return useMutation({
    mutationFn: (attachmentIds: string[]) =>
      apiCall<AiCaptureResult>(
        '/api/finance/ai-capture/analyze',
        { method: 'POST', body: JSON.stringify({ attachmentIds }) },
        token,
      ),
  });
}

/** A staged copy of one of the caller's receipt photos, for a bill split into several entries. */
export async function copyReceiptPhoto(id: string, token: string): Promise<Attachment> {
  const { attachment } = await apiCall<{ attachment: Attachment }>(
    `/api/finance/ai-capture/photos/${id}/copy`,
    { method: 'POST' },
    token,
  );
  return attachment;
}

// ---------------------------------------------------------------------------
// Help Desk
// ---------------------------------------------------------------------------

/**
 * The query queue.
 *
 * What comes back is decided by the API from the JWT role, not by anything sent
 * from here: a Finance Admin or Auditor gets the whole queue, everyone else gets
 * only the queries they raised. The filters below narrow that set; they cannot
 * widen it.
 */
export function useFinanceTickets(filters: Record<string, unknown> = {}) {
  const token = useToken();
  return useQuery({
    queryKey: qk.financeTickets(filters),
    enabled: Boolean(token),
    // Server-side pagination (§19): the previous page stays on screen while the
    // next one loads, so paging does not flash an empty table.
    placeholderData: (previous) => previous,
    queryFn: () =>
      apiCall<FinanceTicketPage>(`/api/finance/tickets${toQuery(filters)}`, {}, token),
  });
}

/**
 * The dashboard cards, counted in SQL over the WHOLE queue this caller may
 * see — not over the page that happens to be loaded. Invalidated with every
 * other finance query by `useFinanceMutation`.
 */
export function useFinanceTicketStats() {
  const token = useToken();
  return useQuery({
    queryKey: qk.financeTicketStats(),
    enabled: Boolean(token),
    queryFn: async () =>
      (await apiCall<{ stats: FinanceTicketStats }>('/api/finance/tickets/stats', {}, token)).stats,
  });
}

/**
 * The people a query can be filtered by — every ACTIVE account that may raise
 * one, plus the admins who answer. A deactivated person's queries stay in the
 * list under their name; only the choice goes. Admin-only in practice (the filter is not offered to a
 * raiser, whose queue is already their own), cached for the session.
 */
export function useFinanceHelpDeskUsers(enabled: boolean) {
  const token = useToken();
  return useQuery({
    queryKey: qk.financeHelpDeskUsers(),
    enabled: Boolean(token) && enabled,
    staleTime: 5 * 60_000,
    queryFn: async () =>
      (await apiCall<{ users: { id: string; displayName?: string | null; email: string; role: string }[] }>(
        '/api/users?status=active',
        {},
        token,
      )).users ?? [],
  });
}

/**
 * §7's View History — every version of one query, newest first. Lazy: enabled
 * only while the history dialog is open, so opening a query never pays for a
 * history nobody asked to see.
 */
export function useFinanceTicketHistory(id: string | null, enabled: boolean) {
  const token = useToken();
  return useQuery({
    queryKey: qk.financeTicketHistory(id ?? ''),
    enabled: Boolean(token) && Boolean(id) && enabled,
    queryFn: async () =>
      (await apiCall<{ versions: FinanceTicketVersion[] }>(
        `/api/finance/tickets/${id}/history`,
        {},
        token,
      )).versions,
  });
}

/**
 * One query in full — the View popup (§5).
 *
 * A second endpoint rather than picking the row out of `useFinanceTickets`: the
 * list deliberately carries no conversation, no amendments and no photos,
 * because a queue of 500 queries does not need 500 threads. Reading the popup
 * from the list would show an empty thread on every query.
 *
 * `liveRecord` comes back only for an Admin, and it is what the Amend dialog
 * reads its current values from — the snapshot on the query is how the record
 * looked when it was raised, which is exactly the figure NOT to write back.
 */
export function useFinanceTicket(id: string | null) {
  const token = useToken();
  return useQuery({
    queryKey: qk.financeTicket(id ?? ''),
    enabled: Boolean(token) && Boolean(id),
    // The conversation is the one part of this module people watch in real time
    // — an admin asks a question and waits for the answer.
    staleTime: 15_000,
    queryFn: async () =>
      (
        await apiCall<{ ticket: FinanceTicket & { liveRecord?: Record<string, unknown> | null } }>(
          `/api/finance/tickets/${id}`,
          {},
          token,
        )
      ).ticket,
  });
}

/**
 * Resolve a reference number to the finance record it names.
 *
 * A plain function rather than a hook: the lookup fires when someone presses
 * Find, and a `useQuery` with `enabled` would either fire on every keystroke or
 * need a second piece of state to hold "have they pressed it yet". The result is
 * short-lived — it is shown once and then embedded in the ticket as a snapshot.
 */
export async function lookupFinanceReference(
  referenceNo: string,
  token: string | null | undefined,
): Promise<FinanceTicketReferenceLookup> {
  const { reference } = await apiCall<{ reference: FinanceTicketReferenceLookup }>(
    `/api/finance/tickets/lookup?ref=${encodeURIComponent(referenceNo.trim())}`,
    {},
    token ?? undefined,
  );
  return reference;
}

// ---------------------------------------------------------------------------
// Exports
// ---------------------------------------------------------------------------

/**
 * Download a report as PDF, Excel or CSV.
 *
 * A manual fetch rather than a plain `<a href>`: the export endpoint needs the
 * Bearer token, and a link element cannot carry one. `apiCall` already returns a
 * Blob for these content types (see the download branch in lib/api/client.ts),
 * so this only has to turn it into a click.
 *
 * The object URL is revoked on the next tick rather than immediately — Safari
 * aborts a download whose blob URL is revoked in the same frame as the click.
 */
export async function downloadFinanceReport(
  query: Record<string, unknown>,
  format: 'pdf' | 'excel' | 'csv',
  token: string,
): Promise<void> {
  const blob = await apiCall<Blob>(
    `/api/finance/reports/export${toQuery({ ...query, format })}`,
    {},
    token,
  );

  const extension = format === 'excel' ? 'xlsx' : format;
  const filename = `mountain-bakes-${String(query['type'] ?? 'report').replace(/_/g, '-')}.${extension}`;

  saveBlob(blob, filename);
}

/**
 * The Daily Ledger's Excel button: the Daily Cash Book sheet, then General
 * Entries, Ledger, Trial Balance, Income Statement and Balance Sheet, in one
 * workbook. Every figure is worked out on the server and lives only in the
 * file — nothing here reads it.
 */
export async function downloadLedgerWorkbook(
  query: { from?: string; to?: string; branchId?: string },
  token: string,
): Promise<void> {
  const blob = await apiCall<Blob>(`/api/finance/reports/accounting-workbook${toQuery(query)}`, {}, token);
  const from = query.from ?? query.to;
  const to = query.to ?? query.from;
  const range = from && to && from !== to ? `${from}_to_${to}` : (from ?? 'today');
  saveBlob(blob, `Mountain_Bakes_Daily_Ledger_${range}.xlsx`);
}
