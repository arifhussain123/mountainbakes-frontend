/**
 * Stable query keys — the single source of truth for every TanStack Query key in
 * the app. Used by the hooks in ./queries and by mutations to target invalidations.
 *
 * These live in their own module (rather than inside ./queries) so non-React code
 * — notably @/utils/productPrice — can reuse the exact same keys without importing
 * the hooks, which would create an import cycle. Anything that reads or writes a
 * cache entry MUST build its key from here; a hand-rolled key that differs by even
 * a shape detail creates a second cache entry that invalidations silently miss.
 *
 * Re-exported from ./queries, so existing `import { qk } from '@/lib/queries'`
 * call sites keep working.
 */
export const qk = {
  settings: () => ['settings'] as const,
  // `sellable` is the till's variant (catalogue + the Special Order items this
  // branch holds in stock). Its own cache entry, under the same 'products'
  // prefix so every existing invalidation still reaches it.
  products: (isActive?: boolean, sellable?: boolean) =>
    (sellable
      ? ['products', { isActive: isActive ?? null, sellable: true }]
      : ['products', { isActive: isActive ?? null }]) as readonly unknown[],
  packingMaterials: (includeInactive?: boolean) =>
    ['packingMaterials', { includeInactive: includeInactive ?? false }] as const,
  packingUsage: (filters: {
    from?: string | null;
    to?: string | null;
    branchId?: string | null;
    packingMaterialId?: string | null;
    page?: number;
    pageSize?: number;
    sortBy?: string;
    sortDir?: string;
  }) =>
    [
      'packingUsage',
      filters.from ?? null,
      filters.to ?? null,
      filters.branchId ?? null,
      filters.packingMaterialId ?? null,
      filters.page ?? 1,
      filters.pageSize ?? 50,
      filters.sortBy ?? null,
      filters.sortDir ?? null,
    ] as const,
  categories: () => ['categories'] as const,
  branches: () => ['branches'] as const,
  branchLocations: () => ['branchLocations'] as const,
  geofenceLogs: (filters: { branchId?: string | null; blockedOnly?: boolean }) =>
    ['geofenceLogs', filters.branchId ?? null, filters.blockedOnly ?? false] as const,
  priceHistory: (productId?: string | null, offset?: number, search?: string | null, sortBy?: string | null, sortDir?: string | null) =>
    ['priceHistory', productId ?? 'all', offset ?? 0, search ?? '', sortBy ?? '', sortDir ?? ''] as const,
  reportSummary: (period: string, branchId?: string | null, from?: string | null, to?: string | null, fields?: string | null) =>
    ['reportSummary', period, branchId ?? null, from ?? null, to ?? null, fields ?? 'full'] as const,
  // Daily Sales analytics. Keyed by every parameter that changes the ANSWER —
  // window, branch, ranking depth and whether the comparison window was asked
  // for. Dropping any of them from the key serves one range's figures under
  // another's heading, which is the one bug an analytics card must not have.
  //
  // NOT under the ['reportSummary'] prefix: it is a different endpoint with a
  // different aggregation, and sharing a prefix would make one invalidation
  // refetch both — twice the traffic for one screen's worth of data.
  salesAnalytics: (filters: {
    from: string;
    to: string;
    branchId?: string | null;
    topLimit?: number;
    compare?: boolean;
  }) =>
    [
      'salesAnalytics',
      filters.from,
      filters.to,
      filters.branchId ?? null,
      filters.topLimit ?? 5,
      filters.compare ?? false,
    ] as const,
  stock: (branchId?: string | null) => ['stock', branchId ?? 'me'] as const,
  // Admin → Branch Stock. A SEPARATE key from `stock` above because it is
  // date-scoped: the admin page reads any branch on any past business day, and
  // serving one date's figures for another is a reconciliation bug. It still
  // sits under the ['stock'] prefix, so `useStockRealtime`'s prefix
  // invalidation reaches it exactly as it reaches the branch's own page.
  adminStock: (branchId?: string | null, date?: string | null) =>
    ['stock', 'admin', branchId ?? 'none', date ?? 'today'] as const,
  // Branch Dashboard → Branch Stock History. Under the ['stock'] prefix for the
  // same reason `adminStock` is: a sale or a Production approval invalidates the
  // whole prefix, and this card is reading the ledger those movements land in.
  // Keyed by window length as well as branch — 7 days and 30 days are different
  // answers, not the same one at a different zoom.
  stockHistory: (branchId?: string | null, days?: number | null) =>
    ['stock', 'history', branchId ?? 'me', days ?? 7] as const,
  // Branch Stock on a PAST business day. A separate key from `stock` above,
  // which today's read deliberately shares with `useStock`'s balance map — a
  // historical row set served to that map would hand the Return Items modal
  // last week's balances to validate against. Today's read keeps the shared key;
  // only a back-dated one lands here.
  stockOn: (branchId?: string | null, date?: string | null) =>
    ['stock', 'on', branchId ?? 'me', date ?? 'today'] as const,
  // Admin → Branch Stock, "All branches". Same ['stock'] prefix as its siblings
  // so one invalidation refreshes every stock view; keyed by window length only,
  // because the row set is every branch by definition.
  stockSummary: (days?: number | null) => ['stock', 'summary', days ?? 7] as const,
  // Branch Daily Stock — ONE business day, keyed by that date. Under the
  // ['stock'] prefix with the rest, so a movement invalidates it too.
  stockDay: (branchId?: string | null, date?: string | null) =>
    ['stock', 'day', branchId ?? 'me', date ?? 'today'] as const,
  // Branch → Return Stock. Under the ['stock'] prefix like every key above, and
  // that placement is what keeps the page live: a return moves branch stock, so
  // `useStockRealtime`'s prefix invalidation already refreshes this list — and
  // conversely, correcting a return here invalidates ['stock'] and the Stock
  // page, the history card and the dashboard's Stock Detail all follow.
  // Keyed by the whole filter object, same convention as `loginHistoryPage` /
  // `productionStockLedger`: product, status, search and date range each select
  // a different set of rows, and a key that ignored any of them would serve one
  // filter's answer to another.
  branchReturns: (params: Record<string, unknown>) => ['stock', 'returns', params] as const,
  // The branch's month-to-date returns summary. Under the same ['stock'] prefix
  // as the list, so every return write and `useStockRealtime` refresh it with no
  // wiring of their own. Keyed by today's business date: the window is
  // 1st-of-month → today, so a new day (and with it a new month) is a new key
  // rather than yesterday's figures served as today's.
  branchReturnsSummary: (businessDate: string, from: string | null = null, to: string | null = null) =>
    ['stock', 'returns', 'summary', businessDate, from, to] as const,
  // Login History. Keyed by the window and by the scope the caller asked for —
  // 'all' and one user's id are different answers, and an admin's dashboard can
  // show either. NOT under any existing prefix: nothing else invalidates it, and
  // it is refetched by the ordinary active-query refresh tick.
  loginHistory: (scope?: string | null, days?: number | null) =>
    ['loginHistory', scope ?? 'all', days ?? 90] as const,
  // Admin → Security. All three live under the 'loginHistory' prefix so ONE
  // invalidation after a revoke refreshes the table, the live roster and any
  // open detail dialog together — they are three views of one set of rows, and a
  // revoke that repainted only the button it was clicked on would leave the
  // other two showing a session it had just ended.
  //
  // The paged list is keyed by the whole filter object rather than by a scope
  // string: page, page size, search, state, country and date range each select a
  // different set of rows, and a key that ignored any of them would serve one
  // filter's answer to another.
  loginHistoryPage: (params: Record<string, unknown>) =>
    ['loginHistory', 'page', params] as const,
  activeSessions: () => ['loginHistory', 'active'] as const,
  loginSession: (id: string) => ['loginHistory', 'session', id] as const,
  // The country / city / browser dropdown values. Under the same prefix so a
  // revoke refreshes them too — a revocation cannot add a country, but the
  // prefix is what keeps this screen's caches from having to be reasoned about
  // one at a time.
  loginFilters: () => ['loginHistory', 'filters'] as const,
  // Failed sign-ins. Under 'loginHistory' as well, because the Security screen
  // shows it as a third tab beside the other two and an admin switching tabs
  // after a revoke should not find one of them stale. Keyed by the whole filter
  // object for the reason the paged history list is.
  loginAttempts: (params: Record<string, unknown>) =>
    ['loginHistory', 'attempts', params] as const,
  productionOrders: (branchId?: string | null) => ['productionOrders', branchId ?? 'me'] as const,
  // One demand by id — what a Finance Income drill-down opens from a demand number.
  productionOrder: (id: string) => ['productionOrders', 'detail', id] as const,
  // Special Orders are their own document, not demand — hence their own key
  // rather than a sub-key of 'productionOrders'.
  specialOrders: (history = false) => ['specialOrders', history ? 'history' : 'open'] as const,
  productionBalances: (branchId?: string | null) => ['productionBalances', branchId ?? 'me'] as const,
  previousOrderBalance: (orderId: string) => ['previousOrderBalance', orderId] as const,
  // Invalidated by the bare ['productionOverview'] prefix everywhere, which
  // covers every branch filter and period at once.
  productionOverview: (branchId?: string | null, period: string = 'week') =>
    ['productionOverview', branchId ?? 'all', period] as const,
  // The dashboard's sections, one query each. Under the 'productionOverview'
  // prefix on purpose: every mutation and live notification that already
  // invalidates the overview refreshes the sections with it.
  productionDashboardSection: (section: string, period: string, branchId?: string | null) =>
    ['productionOverview', 'section', section, period, branchId ?? 'all'] as const,
  productionQueue: () => ['productionQueue'] as const,
  productionStock: (date?: string | null) => ['productionStock', date ?? 'today'] as const,
  adminProductionStock: (date: string) => ['productionStock', 'admin', date] as const,
  // Prefixed 'productionStock' so one invalidateQueries({ queryKey: ['productionStock'] })
  // after a prepare or an adjustment refreshes the table, the ledger and any open
  // product detail together — they are three views of one thing and must never
  // repaint out of step.
  // Branch Return Stock is a separate inventory, but it changes on the same
  // events (a return reviewed, a transfer), so it shares the invalidation prefix.
  returnStock: (date?: string | null) => ['productionStock', 'returnStock', date ?? 'today'] as const,
  returnStockMovements: (params: Record<string, unknown>) =>
    ['productionStock', 'returnStock', 'movements', params] as const,
  returnStockByBranch: (from?: string | null, to?: string | null) =>
    ['productionStock', 'returnStock', 'byBranch', from ?? '', to ?? ''] as const,
  productionStockLedger: (params: Record<string, unknown>) =>
    ['productionStock', 'ledger', params] as const,
  productionStockDetail: (productId: string, date: string) =>
    ['productionStock', 'detail', productId, date] as const,
  productionBranchStock: () => ['productionBranchStock'] as const,
  // Keyed by the whole filter object — branch, product, status, search and date
  // range each select a different set of rows, same convention as `branchReturns`.
  productionReturns: (params: Record<string, unknown>) => ['productionReturns', params] as const,
  // Production's month-to-date returns summary, per branch. Under
  // ['productionReturns'] so review/create and the realtime hook refresh it too;
  // keyed by branch filter and today's business date for the same reason as
  // `branchReturnsSummary`.
  productionReturnsSummary: (branchId: string | null, businessDate: string) =>
    ['productionReturns', 'summary', branchId, businessDate] as const,
  // Return Summary: one whole month. Under ['productionReturns'] for the same
  // refresh-on-review reason; keyed by today's business date too, so "current
  // month" is asked again once the month rolls over.
  productionReturnMonthSummary: (month: string | null, businessDate: string) =>
    ['productionReturns', 'month-summary', month, businessDate] as const,
  // Discounts, keyed as their own family rather than under ['stock'] the way
  // `branchReturns` is — and the difference is not cosmetic. A return moves units,
  // so it belongs under the prefix `useStockRealtime` invalidates; a discount
  // moves none, so hanging it there would refetch this list on every unrelated
  // stock movement and, worse, imply the two are views of one thing.
  //
  // Both lists are keyed by their whole filter object for the reason
  // `branchReturns` is.
  productionDiscounts: (params: Record<string, unknown>) => ['discounts', 'production', params] as const,
  branchDiscounts: (params: Record<string, unknown>) => ['discounts', 'branch', params] as const,
  // Cash transfers (migration 118) — the branch's own list. Its own family for
  // the reason discounts are: nothing here moves stock. The Finance side is
  // `financeCashTransfers` below, under the finance root so a decision
  // invalidates it with everything else finance.
  branchCashTransfers: (params: Record<string, unknown>) => ['cashTransfers', 'branch', params] as const,
  // Under the same ['cashTransfers'] prefix as the list, so a new deposit (and
  // anything else that refreshes the list) refreshes the monthly summary too.
  // Keyed by today's business date: a new day, and with it a new month, is a new key.
  branchCashTransferSummary: (businessDate: string, from: string | null = null, to: string | null = null) =>
    ['cashTransfers', 'summary', businessDate, from, to] as const,
  // Special Events. The list key carries its filters so switching year/category
  // does not serve a stale page; everything else is keyed by event id so a single
  // event's detail can be invalidated without dropping the list.
  specialEvents: (filters?: { year?: number | null; category?: string | null; status?: string | null }) =>
    ['specialEvents', filters?.year ?? null, filters?.category ?? null, filters?.status ?? null] as const,
  specialEvent: (id: string) => ['specialEvent', id] as const,
  eventCalendar: (year: number, month: number) => ['eventCalendar', year, month] as const,
  eventSummary: () => ['eventSummary'] as const,
  eventDemands: (eventId: string) => ['eventDemands', eventId] as const,
  eventMyDemand: (eventId: string) => ['eventMyDemand', eventId] as const,
  eventConsolidatedDemand: (eventId: string) => ['eventConsolidatedDemand', eventId] as const,
  eventProductionStatus: (eventId: string) => ['eventProductionStatus', eventId] as const,
  eventNotifications: (eventId?: string | null, status?: string | null) =>
    ['eventNotifications', eventId ?? 'all', status ?? null] as const,

  // Branch Closing. One key for the whole sheet rather than three: the orders,
  // expenses and stock behind it are read together, for one business date, and
  // are only meaningful together — a cache that could serve one date's sales
  // beside another's stock is a reconciliation bug waiting to be filed.
  // Under the ['stock'] prefix like `stockDay` and `stockHistory`, for the same
  // reason: a return, a Production approval or an admin correction moves the
  // Closing Stock rows, and every one of those already invalidates ['stock'].
  // A sheet left open would otherwise keep a product that has since moved, or
  // miss one that has.
  branchClosing: (businessDate: string) => ['stock', 'closing', businessDate] as const,

  // ── Daily Sale Record ──
  // Every key starts with the literal 'dailySale' so one mutation can drop the
  // whole module with a single prefix invalidation: a manual feed changes the
  // list, the record and (for an override) the audit trail, and the three are
  // never usefully invalidated apart.
  //
  // The list key carries its full window AND branch, for the same reason
  // `salesAnalytics` does: serving one range's figures under another's heading is
  // the one bug a reconciliation board must not have. 'me' rather than null for
  // the absent branch, so a branch account's own key never collides with the
  // admin's consolidated one.
  dailySaleRecords: (filters: { from: string; to: string; branchId?: string | null }) =>
    ['dailySale', 'records', filters.from, filters.to, filters.branchId ?? 'me'] as const,
  // Its own key rather than reading the row out of the list's cache: the list
  // deliberately does not carry the audit history or the branch address the View
  // popup and the print sheet need, so serving them from it would show an empty
  // history on every record until the list happened to refetch.
  dailySaleRecord: (id: string) => ['dailySale', 'record', id] as const,
  dailySaleLocks: (branchId?: string | null) => ['dailySale', 'locks', branchId ?? 'me'] as const,
  dailySaleAudit: (branchId?: string | null, days?: number | null) =>
    ['dailySale', 'audit', branchId ?? 'me', days ?? 30] as const,

  // ── Finance Ledger ──
  // Every finance key starts with the literal 'finance' so a sign-out or a
  // settings change can drop the whole module with one
  // `invalidateQueries({ queryKey: ['finance'] })` prefix match, without also
  // clearing the operations caches sitting next to it.
  financeDashboard: (filters: Record<string, unknown>) => ['finance', 'dashboard', filters] as const,
  financePendingApprovals: (from?: string, to?: string) =>
    (from || to ? ['finance', 'pendingApprovals', from ?? '', to ?? ''] : ['finance', 'pendingApprovals']) as readonly string[],
  financeMonthlyDashboard: (filters: Record<string, unknown>) => ['finance', 'dashboard', 'monthly', filters] as const,
  financeDashboardRecords: (filters: Record<string, unknown>) => ['finance', 'dashboard', 'records', filters] as const,
  // The ledger key carries its full filter object: the Daily Ledger page changes
  // date, branch and head independently, and a key that dropped any of them
  // would serve one filter's rows under another's heading.
  financeLedger: (filters: Record<string, unknown>) => ['finance', 'ledger', filters] as const,
  financeLedgerEntry: (id: string) => ['finance', 'ledgerEntry', id] as const,
  // The top summary cards — a different query from `financeLedger` above (its
  // own month-to-date scope, not the table's arbitrary from/to), so it needs
  // its own key even though both read `ledger_entries`.
  financeLedgerSummary: (filters: Record<string, unknown>) => ['finance', 'ledgerSummary', filters] as const,
  financeHeads: (includeInactive?: boolean) =>
    ['finance', 'heads', { includeInactive: includeInactive ?? false }] as const,
  // Refundable & Receivable Loans — under the finance root, so posting a loan
  // entry refreshes the clients table and every open ledger view at once.
  financeLoanLedger: (filters: Record<string, unknown>) => ['finance', 'loanLedger', filters] as const,
  financeLoanClients: () => ['finance', 'loanClients'] as const,
  financeLoanClient: (id: string) => ['finance', 'loanClient', id] as const,
  financeCashTransfers: (filters: Record<string, unknown>) => ['finance', 'cashTransfers', filters] as const,
  financeCashTransfer: (id: string) => ['finance', 'cashTransfer', id] as const,
  financeEntries: (filters: Record<string, unknown>) => ['finance', 'entries', filters] as const,
  financeEntry: (id: string) => ['finance', 'entry', id] as const,
  financeEntrySubmitters: () => ['finance', 'entrySubmitters'] as const,
  // Under the finance root, so any finance write refreshes an open history.
  financeDocumentHistory: (type: string, id: string) => ['finance', 'history', type, id] as const,
  financeSalaries: (filters: Record<string, unknown>) => ['finance', 'salaries', filters] as const,
  financeEmployees: (includeInactive?: boolean) =>
    ['finance', 'employees', { includeInactive: includeInactive ?? false }] as const,
  financeSalaryRevisions: (employeeId: string) => ['finance', 'salaryRevisions', employeeId] as const,
  // The read-only year ledgers. Under the 'finance' root like everything else,
  // so approving a payslip on Payroll refreshes the ledger it now belongs to.
  financeSalaryLedger: (filters: Record<string, unknown>) => ['finance', 'salaryLedger', filters] as const,
  financeSalaryLedgerPayments: (filters: Record<string, unknown>) =>
    ['finance', 'salaryLedgerPayments', filters] as const,
  financeEmployeeProfile: (employeeId: string) => ['finance', 'employeeProfile', employeeId] as const,
  financeEmployeeSearch: (term: string) => ['finance', 'employeeSearch', term] as const,
  financePartnerLedger: (filters: Record<string, unknown>) => ['finance', 'partnerLedger', filters] as const,
  financePartnerLedgerTransactions: (filters: Record<string, unknown>) =>
    ['finance', 'partnerLedgerTransactions', filters] as const,
  financeAdvances: (filters: Record<string, unknown>) => ['finance', 'advances', filters] as const,
  financeAdvanceSummary: (employeeId: string) => ['finance', 'advanceSummary', employeeId] as const,
  financePartnerExpenses: (filters: Record<string, unknown>) =>
    ['finance', 'partnerExpenses', filters] as const,
  financePartners: (includeInactive?: boolean) =>
    ['finance', 'partners', { includeInactive: includeInactive ?? false }] as const,
  financePartnerShareSummary: (from?: string, to?: string) =>
    ['finance', 'partnerShareSummary', { from: from ?? null, to: to ?? null }] as const,
  financeBranchShare: (filters: Record<string, unknown>) => ['finance', 'branchShare', filters] as const,
  /** What each branch is still owed, derived from the ledger rather than stored. */
  financeBranchShareBalances: (branchId?: string) =>
    ['finance', 'branchShareBalances', branchId ?? 'all'] as const,
  // Demand Record. Under the finance root, so approving a cash transfer (Share
  // Received) or posting an adjustment refreshes it with everything else.
  financeDemandRecord: (filters: Record<string, unknown>) => ['finance', 'demandRecord', filters] as const,
  financeDemandRecordDetail: (branchId: string, orderId: string | null) =>
    ['finance', 'demandRecordDetail', branchId, orderId ?? 'opening'] as const,
  financeDemandRecordSettings: () => ['finance', 'demandRecordSettings'] as const,
  financeMonthStatement: (month: string) => ['finance', 'monthStatement', month] as const,
  financeDemandRecordAdjustments: (branchId?: string) =>
    ['finance', 'demandRecordAdjustments', branchId ?? 'all'] as const,
  // A branch's own Demand Record (/api/branch-account): the same rows, read by
  // a branch account, so kept apart from Finance's cache.
  branchDemandRecord: (filters: Record<string, unknown>) => ['branchDemandRecord', 'rows', filters] as const,
  branchDemandRecordDetail: (orderId: string | null) => ['branchDemandRecord', 'detail', orderId ?? 'opening'] as const,
  branchDemandRecordSettings: () => ['branchDemandRecord', 'settings'] as const,
  branchMonthStatement: (month: string) => ['branchDemandRecord', 'monthStatement', month] as const,
  financeClosing: (businessDate?: string | null) =>
    ['finance', 'closing', businessDate ?? 'today'] as const,
  financeClosingHistory: (days?: number) => ['finance', 'closingHistory', days ?? 30] as const,
  // Monthly Ledger Management — under the finance root, so every finance write
  // (a posting, a freeze) refreshes the month's figures with everything else.
  financeMonthLedger: (month: string) => ['finance', 'monthLedger', month] as const,
  financeMonthHistory: () => ['finance', 'monthLedger', 'history'] as const,
  financeMonthEvents: (month: string) => ['finance', 'monthLedger', 'events', month] as const,
  financeMonthLedgerStatement: (month: string, type: string, sort: string) =>
    ['finance', 'monthLedger', 'statement', month, type, sort] as const,
  // Daily Closing's Branch Sales tab. Under the finance root, so approving or
  // rejecting a deposit refreshes it with everything else; `financeDailySalesRoot`
  // is what a Daily Sale Record mutation drops, so a super admin who feeds a day
  // and then opens Finance does not read the figures from before the feed.
  financeDailySalesRoot: () => ['finance', 'dailySales'] as const,
  financeDailySales: (filters: { from: string; to: string; branchId?: string | null }) =>
    ['finance', 'dailySales', 'list', filters.from, filters.to, filters.branchId ?? 'all'] as const,
  financeDailySaleDay: (branchId: string, businessDate: string) =>
    ['finance', 'dailySales', 'day', branchId, businessDate] as const,
  financeSettings: () => ['finance', 'settings'] as const,
  financeAudit: (filters: Record<string, unknown>) => ['finance', 'audit', filters] as const,
  // Supplier Payments (WhatsApp Purchasing). Under the finance root, so an
  // approval refreshes the ledger and dashboard it just posted into.
  financeSupplierPayments: (filters: Record<string, unknown>) =>
    ['finance', 'supplierPayments', 'list', filters] as const,
  financeSupplierCredits: (filters: Record<string, unknown>) =>
    ['finance', 'supplierPayments', 'credits', filters] as const,
  financeSupplierBalances: (supplierId?: string) =>
    ['finance', 'supplierPayments', 'balances', supplierId ?? 'all'] as const,
  financeSupplierPaymentHeads: () => ['finance', 'supplierPayments', 'heads'] as const,
  financeReport: (query: Record<string, unknown>) => ['finance', 'report', query] as const,
  // Help Desk. The queue key carries its filters for the same reason the ledger's
  // does; the lookup is keyed by the reference number so typing a second one does
  // not serve the first one's figures under the new heading.
  financeTickets: (filters: Record<string, unknown>) => ['finance', 'tickets', filters] as const,
  financeTicketLookup: (referenceNo: string) => ['finance', 'ticketLookup', referenceNo] as const,
  /**
   * One query in full — its conversation, its amendments, its photos and (for an
   * admin) the live record behind it.
   *
   * Its own key rather than reading the row out of the queue's cached list: the
   * list endpoint deliberately does not carry any of those, so serving the View
   * popup from it would show an empty thread on every query until the queue
   * happened to refetch.
   */
  financeTicket: (id: string) => ['finance', 'ticket', id] as const,
  financeTicketHistory: (id: string) => ['finance', 'ticket', id, 'history'] as const,
  financeTicketStats: () => ['finance', 'ticketStats'] as const,
  /** Under 'users', not 'finance': a finance mutation must not refetch the user list. */
  financeHelpDeskUsers: () => ['users', 'finance-help-desk'] as const,

  // Data Engine — the generic list endpoint (`/api/data/:resource`).
  //
  // Keyed by the resource name and the COMPLETE query string sent to the API,
  // so two views with different filters are two cache entries and a stale
  // response for one can never land under the other's heading. The prefix
  // ['data', resource] is what a mutation invalidates: `qk.dataResource('orders')`
  // refetches every page, sort and filter of that resource at once.
  dataResource: (resource: string) => ['data', resource] as const,
  data: (resource: string, query: string) => ['data', resource, 'list', query] as const,
  dataAggregate: (resource: string, query: string) => ['data', resource, 'aggregate', query] as const,
  dataMeta: (resource: string) => ['data', resource, 'meta'] as const,

  // Database backups. One family so a verify or a manual run refreshes the
  // status cards and the history table together — they are two views of the
  // same backup_jobs rows.
  backupStatus: () => ['backups', 'status'] as const,
  backupHistory: (params: Record<string, unknown>) => ['backups', 'history', params] as const,
  backupRestoreTest: () => ['backups', 'restore-test'] as const,

  // Restriction Rules (migration 136). Two roots, deliberately:
  //   ['restrictions', …]     the Admin Settings screen — rules, requests,
  //                           monitor, audit. One prefix refreshes all four.
  //   ['restrictionCheck', …] a popup's preflight. Its own root so it is never
  //                           persisted offline (see queryPersist.ts) and so an
  //                           admin-side invalidation does not refetch it.
  restrictionRules: () => ['restrictions', 'rules'] as const,
  restrictionRequests: (filters: Record<string, unknown>) => ['restrictions', 'requests', filters] as const,
  restrictionMonitor: () => ['restrictions', 'monitor'] as const,
  restrictionEvents: (ruleCode: string | null) => ['restrictions', 'events', ruleCode] as const,
  restrictionCheck: (kind: string, params: Record<string, unknown>) => ['restrictionCheck', kind, params] as const,

  // Production → WhatsApp Purchasing. One root for the whole page: every write
  // there (a decision, a receipt, a reply) can move a demand between tabs,
  // change the summary counts and add a message to a conversation, so the
  // mutations invalidate ['purchasing'] rather than reasoning about which of
  // the views below one write touched. Finance's Supplier Payments keys live
  // under ['finance'] on purpose — see financeSupplierPayments above.
  purchasingStatus: () => ['purchasing', 'status'] as const,
  purchasingSummary: () => ['purchasing', 'summary'] as const,
  purchaseDemands: (params: Record<string, unknown>) => ['purchasing', 'demands', params] as const,
  purchaseDemand: (id: string) => ['purchasing', 'demand', id] as const,
  purchaseSuppliers: (search: string | null) => ['purchasing', 'suppliers', search ?? ''] as const,
  purchaseSupplierBalance: (supplierId: string) => ['purchasing', 'supplierBalance', supplierId] as const,
  purchaseItems: () => ['purchasing', 'items'] as const,
  purchaseConversations: (search: string | null) => ['purchasing', 'conversations', search ?? ''] as const,
  purchaseMessages: (params: Record<string, unknown>) => ['purchasing', 'messages', params] as const,

  // Dry Items Store. One root, like purchasing: a receipt changes stock, the
  // ledger, the dashboard and what a demand can be approved for, so every
  // write invalidates ['store'] (lib/store.ts) rather than guessing which of
  // these views it touched.
  storeMe: () => ['store', 'me'] as const,
  storeLookups: (all: boolean) => ['store', 'lookups', all] as const,
  storeAccounts: () => ['store', 'accounts'] as const,
  storeItems: (includeInactive: boolean) => ['store', 'items', includeInactive] as const,
  storeItemHistory: (id: string) => ['store', 'itemHistory', id] as const,
  storeItemPackages: (id: string) => ['store', 'itemPackages', id] as const,
  storeItemBarcodes: (id: string) => ['store', 'itemBarcodes', id] as const,
  storeItemLedger: (id: string, from: string, to: string) => ['store', 'ledger', id, from, to] as const,
  storePrices: (params: Record<string, unknown>) => ['store', 'prices', params] as const,
  storeSuppliers: (includeInactive: boolean) => ['store', 'suppliers', includeInactive] as const,
  storeReceipts: (params: Record<string, unknown>) => ['store', 'receipts', params] as const,
  storeReceipt: (id: string) => ['store', 'receipt', id] as const,
  storeStock: (from: string, to: string) => ['store', 'stock', from, to] as const,
  storeAdjustments: (params: Record<string, unknown>) => ['store', 'adjustments', params] as const,
  storeDemands: (params: Record<string, unknown>) => ['store', 'demands', params] as const,
  storeDemandCounts: () => ['store', 'demandCounts'] as const,
  storeIssues: (params: Record<string, unknown>) => ['store', 'issues', params] as const,
  storeQueries: (params: Record<string, unknown>) => ['store', 'queries', params] as const,
  storeQuery: (id: string) => ['store', 'query', id] as const,
  storeDashboard: (from: string, to: string, period: string) => ['store', 'dashboard', from, to, period] as const,
  storeReport: (type: string, from: string, to: string, itemId: string | null) => ['store', 'report', type, from, to, itemId ?? ''] as const,
  storePlan: () => ['store', 'plan'] as const,
  storeReorders: (limit: number) => ['store', 'reorders', limit] as const,
  storeCounts: (limit: number) => ['store', 'counts', limit] as const,
  storeAudit: (params: Record<string, unknown>) => ['store', 'audit', params] as const,
  storeFeatures: () => ['store', 'features'] as const,
  storePriceRequests: (status: string) => ['store', 'priceRequests', status] as const,
  storeSupplierHistory: (id: string) => ['store', 'supplierHistory', id] as const,
  storePurchaseOrders: (params: Record<string, unknown>) => ['store', 'purchaseOrders', params] as const,
  storePurchaseOrder: (id: string) => ['store', 'purchaseOrder', id] as const,
};

/** Prefix that matches every finance cache entry. See the note above. */
export const FINANCE_QK_ROOT = ['finance'] as const;

/**
 * The monthly Branch Discount summary. Under ['discounts'], so every claim write
 * (raise, correct, withdraw, review) refreshes it with no wiring of its own.
 * Keyed by today's business date: the window is 1st-of-month → today, so a new
 * day (and with it a new month) is a new key rather than yesterday's figures.
 */
export const discountSummaryKeys = {
  production: (branchId: string | null, businessDate: string) => ['discounts', 'summary', 'production', branchId, businessDate] as const,
  branch: (businessDate: string, from: string | null = null, to: string | null = null) =>
    ['discounts', 'summary', 'branch', businessDate, from, to] as const,
};
