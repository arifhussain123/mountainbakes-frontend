'use client';

// Centralised TanStack Query hooks for server state. These wrap the Express API
// (`apiCall`) so every consumer gets caching, request de-duplication and background
// revalidation for free, and mutations invalidate the right caches on success.
//
// The QueryClient (see providers/QueryProvider.tsx) defaults to staleTime 60s, so
// repeat reads within a minute are served from cache with no network round-trip.

import { normalizeCashTransferList } from '@/lib/cashTransferCompat';
import { printTrace } from '@/lib/print/diagnostics';
import { keepPreviousData, useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { apiCall } from '@/utils/api';
import { qk } from './queryKeys';
// businessDayBounds is a VALUE, not a type — Branch Closing turns a business
// date into the UTC instants /api/orders filters created_at on.
import { businessDayBounds, businessDateStr } from '@mb/shared';
import type {
  AggregateResponse,
  BackupDownloadUrlResponse,
  BackupHistoryResponse,
  BackupRestoreTest,
  BackupRunResponse,
  BackupStatusResponse,
  BackupType,
  BackupVerifyResult,
  ActiveSessionsResponse,
  Branch,
  BranchStockHistoryRow,
  StockReconciliation,
  BranchStockSummaryResult,
  BranchProductionOrder,
  SpecialOrder,
  Expense,
  Order,
  Category,
  Product,
  ProductionBalanceDoc,
  ProductionReturn,
  ProductionReturnStatus,
  MonthlyReturnsSummary,
  ProductionReturnMonthSummary,
  MonthlyCashTransferSummary,
  BranchDiscount,
  BranchDiscountStatus,
  CashTransfer,
  CashTransferMethod,
  CashTransferSortKey,
  CashTransferStatus,
  CreateCashTransferInput,
  ResubmitCashTransferInput,
  PaymentReceivedItem,
  LoginSession,
  LoginAttemptReason,
  LoginAttemptsPage,
  LoginDeviceType,
  LoginHistoryPage,
  LoginSessionState,
  RevokeSessionResult,
  ProductionStockRow,
  AdminProductionStockRow,
  AdminProductionStockSaveInput,
  ReturnStockRow,
  ReturnStockMovementRow,
  ReturnStockByBranch,
  ProductionStockLedgerRow,
  ProductionStockFigures,
  PriceHistoryDoc,
  PackingMaterial,
  PackingMaterialUsageRow,
  CreatePackingMaterialInput,
  UpdatePackingMaterialInput,
  BranchLocation,
  BranchLocationRow,
  BranchLocationStats,
  UpsertBranchLocationInput,
  ReportSummary,
  SalesAnalytics,
  AmendDailySaleRecordInput,
  DailySaleAudit,
  DailySaleRecordDetail,
  DailySaleRecordList,
  PaymentMethodLock,
  SetPaymentMethodLockInput,
  StockRow,
  StockFigures,
  ConsolidatedDemandRow,
  EventBranchDemand,
  EventDashboardSummary,
  EventDispatchResult,
  EventNotificationRow,
  EventProductionStatusRow,
  EventScheduleResult,
  SpecialEventView,
  ReceivedDemandSection,
  BranchSummarySection,
  RepairedStockSection,
  ReturnStockSection,
  CurrentStockSection,
  ProductionReturnDisposition,
} from '@mb/shared';

// Query keys live in ./queryKeys so non-React code (@/utils/productPrice) can reuse
// them without importing these hooks. Re-exported here for existing call sites.
export { qk };

// `remarks` was removed from the New Production Order form; the API's Zod schema
// defaults it to '' server-side, so it is simply not sent.
type ProductionOrderItem = { productId: string; qty: number };

/** Optional packing-material line submitted with the same demand. */
type ProductionOrderPackingItem = { packingMaterialId: string; qty: number };

// Live/intraday queries: kept fresh by notification-driven invalidation
// (useProductionRealtime / usePriceRealtime) rather than by constant refetching.
// A short staleTime avoids re-hitting the API on every remount/navigation while
// genuine changes still invalidate immediately. Window-focus refetch is disabled
// globally in QueryProvider, so this is now the only refetch trigger on remount.
const LIVE_STALE_TIME = 15_000;

export function useProducts(
  token: string,
  opts?: {
    isActive?: boolean;
    enabled?: boolean;
    /**
     * The till's list: the catalogue PLUS the Special Order items the caller's
     * own branch currently holds in stock. Only the Sales screen asks for it —
     * a one-off item must not turn up in an order form or a price list.
     */
    sellable?: boolean;
  },
) {
  const isActive = opts?.isActive;
  const sellable = opts?.sellable ?? false;
  const params = [
    ...(isActive !== undefined ? [`isActive=${isActive}`] : []),
    ...(sellable ? ['sellable=true'] : []),
  ].join('&');
  return useQuery({
    queryKey: qk.products(isActive, sellable),
    queryFn: () =>
      apiCall<{ products: Product[] }>(`/api/products${params ? `?${params}` : ''}`, {}, token),
    select: (r) => r.products ?? [],
    enabled: !!token && (opts?.enabled ?? true),
  });
}

export function useCategories(token: string, opts?: { enabled?: boolean }) {
  return useQuery({
    queryKey: qk.categories(),
    queryFn: () => apiCall<{ categories: Category[] }>('/api/products/categories', {}, token),
    select: (r) => r.categories ?? [],
    enabled: !!token && (opts?.enabled ?? true),
  });
}

// Price history. The write side of the price facade (add / remove / update /
// import) had React bindings here too; nothing ever called them — every screen
// goes through @/utils/productPrice directly — so they were removed rather than
// left as a second, untested way to change a price.

export function usePriceHistory(
  token: string,
  opts?: {
    productId?: string;
    limit?: number;
    offset?: number;
    search?: string;
    enabled?: boolean;
    sortBy?: 'priceNumber' | 'productName' | 'oldPrice' | 'newPrice' | 'effectiveDate' | 'changedByName' | 'changedOn' | 'status';
    sortDir?: 'asc' | 'desc';
  },
) {
  const offset = opts?.offset ?? 0;
  const params = new URLSearchParams();
  if (opts?.productId) params.set('productId', opts.productId);
  if (opts?.limit) params.set('limit', String(opts.limit));
  if (offset) params.set('offset', String(offset));
  if (opts?.search) params.set('search', opts.search);
  if (opts?.sortBy) params.set('sortBy', opts.sortBy);
  if (opts?.sortDir) params.set('sortDir', opts.sortDir);
  const qs = params.toString();

  return useQuery({
    queryKey: qk.priceHistory(opts?.productId, offset, opts?.search, opts?.sortBy, opts?.sortDir),
    queryFn: () =>
      apiCall<{ history: PriceHistoryDoc[]; total: number }>(
        `/api/products/price/history${qs ? `?${qs}` : ''}`,
        {},
        token,
      ),
    enabled: !!token && (opts?.enabled ?? true),
  });
}

// ─────────────────────────────────────────────────────────────────────────────
// Branch locations — the geofence catalogue (migration 48).
//
// The listing deliberately returns EVERY branch, configured or not: the admin
// module's "Missing GPS" tile counts the ones without a location, so they have to
// be in the same payload rather than filtered out of it.
// ─────────────────────────────────────────────────────────────────────────────

interface BranchLocationsResponse {
  branches: BranchLocationRow[];
  stats: BranchLocationStats;
  geofencingEnabled: boolean;
}

export function useBranchLocations(token: string, opts?: { enabled?: boolean }) {
  return useQuery({
    queryKey: qk.branchLocations(),
    queryFn: () => apiCall<BranchLocationsResponse>('/api/branch-locations', {}, token),
    enabled: !!token && (opts?.enabled ?? true),
  });
}

/**
 * Prefix invalidation, so both the listing and the log views refresh. A location
 * change moves the "GPS Configured" / "Missing GPS" tiles as well as the row.
 */
function invalidateBranchLocations(qc: ReturnType<typeof useQueryClient>) {
  qc.invalidateQueries({ queryKey: ['branchLocations'] });
  qc.invalidateQueries({ queryKey: ['geofenceLogs'] });
}

export function useUpsertBranchLocation(token: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { branchId: string; input: UpsertBranchLocationInput }) =>
      apiCall<{ location: BranchLocation }>(
        `/api/branch-locations/${v.branchId}`,
        { method: 'PUT', body: JSON.stringify(v.input) },
        token,
      ),
    onSuccess: () => invalidateBranchLocations(qc),
  });
}

export function useSetBranchLocationStatus(token: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { branchId: string; isActive: boolean }) =>
      apiCall(
        `/api/branch-locations/${v.branchId}/status`,
        { method: 'PATCH', body: JSON.stringify({ isActive: v.isActive }) },
        token,
      ),
    onSuccess: () => invalidateBranchLocations(qc),
  });
}

export function useDeleteBranchLocation(token: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (branchId: string) =>
      apiCall(`/api/branch-locations/${branchId}`, { method: 'DELETE' }, token),
    onSuccess: () => invalidateBranchLocations(qc),
  });
}

// ─────────────────────────────────────────────────────────────────────────────
// Packing materials — company service items with no price, requested alongside a
// branch demand. Kept in their own table and their own endpoint (see migration 38).
// ─────────────────────────────────────────────────────────────────────────────

/**
 * `includeInactive` is the admin catalogue view. The server only honours it for a
 * super admin, so a branch or production user always gets active rows — which is
 * what stops a disabled material appearing in the demand dropdown.
 */
export function usePackingMaterials(token: string, opts?: { includeInactive?: boolean; enabled?: boolean }) {
  const includeInactive = opts?.includeInactive ?? false;
  return useQuery({
    queryKey: qk.packingMaterials(includeInactive),
    queryFn: () =>
      apiCall<{ packingMaterials: PackingMaterial[] }>(
        `/api/packing-materials${includeInactive ? '?includeInactive=true' : ''}`,
        {},
        token,
      ),
    select: (r) => r.packingMaterials ?? [],
    enabled: !!token && (opts?.enabled ?? true),
  });
}

function invalidatePackingMaterials(qc: ReturnType<typeof useQueryClient>) {
  // Prefix match: both the active-only and include-inactive cache entries.
  qc.invalidateQueries({ queryKey: ['packingMaterials'] });
}

export function useCreatePackingMaterial(token: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: CreatePackingMaterialInput) =>
      apiCall('/api/packing-materials', { method: 'POST', body: JSON.stringify(input) }, token),
    onSuccess: () => invalidatePackingMaterials(qc),
  });
}

export function useUpdatePackingMaterial(token: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { id: string; input: UpdatePackingMaterialInput }) =>
      apiCall(`/api/packing-materials/${v.id}`, { method: 'PUT', body: JSON.stringify(v.input) }, token),
    onSuccess: () => invalidatePackingMaterials(qc),
  });
}

export function useDeletePackingMaterial(token: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => apiCall(`/api/packing-materials/${id}`, { method: 'DELETE' }, token),
    onSuccess: () => invalidatePackingMaterials(qc),
  });
}

export interface PackingUsageTotals {
  requested: number;
  approved: number;
  delivered: number;
}

export interface PackingUsagePagination {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
  hasNext: boolean;
  hasPrevious: boolean;
}

export interface PackingUsageResponse {
  usage: PackingMaterialUsageRow[];
  totals: PackingUsageTotals;
  pagination: PackingUsagePagination;
}

/**
 * Daily Packing Material Usage report. `deliveredQty` is derived from approval.
 *
 * Server-paginated: `usage` is only the current page, `totals` are summed over
 * the whole filtered range (never just the page), and `pagination` drives the
 * pager — a wide date range across every branch/material can produce far more
 * rows than one screen should render at once.
 */
export type PackingUsageSortKey = 'date' | 'branchName' | 'materialName' | 'requestedQty' | 'approvedQty' | 'deliveredQty';

export function usePackingUsage(
  token: string,
  filters: {
    from?: string | null;
    to?: string | null;
    branchId?: string | null;
    packingMaterialId?: string | null;
    page?: number;
    pageSize?: number;
    sortBy?: PackingUsageSortKey;
    sortDir?: 'asc' | 'desc';
  },
  opts?: { enabled?: boolean },
) {
  return useQuery({
    queryKey: qk.packingUsage(filters),
    queryFn: () => {
      const qs = new URLSearchParams();
      if (filters.from) qs.set('from', filters.from);
      if (filters.to) qs.set('to', filters.to);
      if (filters.branchId) qs.set('branchId', filters.branchId);
      if (filters.packingMaterialId) qs.set('packingMaterialId', filters.packingMaterialId);
      if (filters.page) qs.set('page', String(filters.page));
      if (filters.pageSize) qs.set('pageSize', String(filters.pageSize));
      if (filters.sortBy) qs.set('sortBy', filters.sortBy);
      if (filters.sortDir) qs.set('sortDir', filters.sortDir);
      const query = qs.toString();
      return apiCall<PackingUsageResponse>(`/api/reports/packing-usage${query ? `?${query}` : ''}`, {}, token);
    },
    enabled: !!token && (opts?.enabled ?? true),
  });
}

export function useBranches(token: string, opts?: { enabled?: boolean }) {
  return useQuery({
    queryKey: qk.branches(),
    queryFn: () => apiCall<{ branches: Branch[] }>('/api/branches', {}, token),
    select: (r) => r.branches ?? [],
    enabled: !!token && (opts?.enabled ?? true),
  });
}

/**
 * `range` narrows the summary to an explicit window instead of a named period.
 *
 * The API only reads `from`/`to` when `period` is NOT one of its four named
 * periods — those are recomputed server-side and would silently ignore the
 * window — so passing a range sends `period=custom`. See getDateRange in
 * reports.routes.ts.
 */
export function useReportSummary(
  token: string,
  period: string,
  branchId?: string | null,
  range?: { fromISO: string; toISO: string } | null,
  // 'basic' skips the server-side branchData/topProducts/categoryBreakdown/
  // paymentMethodBreakdown group-bys (and the order_items embed they read) —
  // for a caller like the Branch Dashboard that only renders the top-level
  // totals + dailyData. Omit for callers (Reports, Admin Dashboard) that do.
  fields?: 'basic' | 'full',
  // Opt-in: keep the last answer on screen while a new period loads, instead of
  // dropping to a skeleton. The caller must mark it as stale (`isPlaceholderData`).
  // `enabled: false` holds the request until the screen showing it is open.
  opts?: { keepPrevious?: boolean; enabled?: boolean },
) {
  const effectivePeriod = range ? 'custom' : period;
  const rangeParams = range
    ? `&from=${encodeURIComponent(range.fromISO)}&to=${encodeURIComponent(range.toISO)}`
    : '';
  const fieldsParam = fields === 'basic' ? '&fields=basic' : '';
  return useQuery({
    queryKey: qk.reportSummary(effectivePeriod, branchId, range?.fromISO, range?.toISO, fields),
    queryFn: () =>
      apiCall<ReportSummary>(
        `/api/reports/summary?period=${effectivePeriod}${branchId ? `&branchId=${branchId}` : ''}${rangeParams}${fieldsParam}`,
        {},
        token,
      ),
    enabled: !!token && (opts?.enabled ?? true),
    placeholderData: opts?.keepPrevious ? keepPreviousData : undefined,
  });
}

/**
 * Paid sales per branch over business dates `from`–`to`, summed in Postgres by
 * the Data Engine's orders aggregate (migration 108): `sum:grandTotal` and
 * `count`, grouped by branch, over the Sales Analytics definition of a sale —
 * stored `business_date` in range, not cancelled, not a staff sale. One small
 * request whatever the period; no order rows come to the browser.
 *
 * The API scopes `orders` from the JWT (branchScope), so only a super admin
 * gets every branch back. Keyed under the orders resource, so anything that
 * invalidates `orders` (a sale saved on this device) refreshes it too.
 */
export function useBranchSales(token: string, range: { from: string; to: string }, opts?: { enabled?: boolean }) {
  const params = new URLSearchParams();
  params.set('metrics', 'sum:grandTotal,count');
  params.set('groupBy', 'branchId,branchName');
  params.append('businessDate.between', range.from);
  params.append('businessDate.between', range.to);
  params.set('status.neq', 'cancelled');
  params.set('paymentMethod.neq', 'staff');
  const query = params.toString();
  return useQuery({
    queryKey: qk.dataAggregate('orders', query),
    queryFn: ({ signal }) => apiCall<AggregateResponse>(`/api/data/orders/aggregate?${query}`, { signal }, token),
    enabled: !!token && (opts?.enabled ?? true),
    // No placeholder: a new period must not show the last one's figures under its label.
    staleTime: LIVE_STALE_TIME,
  });
}

/** The most rows the server's database layer returns to one read. */
const ORDERS_PER_READ = 1000;

/**
 * Every order of one business day of the caller's branch, for the sales-by-hour
 * graph: the only figure on the dashboard the API has no total for. Read on
 * from the oldest order until a short answer comes back, because one read stops
 * at `ORDERS_PER_READ` without saying so.
 */
export function useDayOrders(token: string, date: string | null, live: boolean) {
  return useQuery({
    queryKey: [...qk.dataResource('orders'), 'day', date],
    queryFn: async ({ signal }) => {
      const { fromISO, toISO } = businessDayBounds(date!);
      const seen = new Map<string, Order>();
      let to = toISO;
      for (;;) {
        const { orders } = await apiCall<{ orders: Order[] }>(
          `/api/orders?from=${encodeURIComponent(fromISO)}&to=${encodeURIComponent(to)}`,
          { signal },
          token,
        );
        const before = seen.size;
        for (const o of orders) seen.set(o.id, o);
        if (orders.length < ORDERS_PER_READ || seen.size === before) break;
        to = orders[orders.length - 1]!.createdAt;
      }
      // Only what the graph reads: a day of whole orders is a lot to keep.
      return [...seen.values()].map(({ createdAt, status, paymentMethod, grandTotal }) => ({ createdAt, status, paymentMethod, grandTotal }));
    },
    enabled: !!token && !!date,
    staleTime: live ? LIVE_STALE_TIME : 5 * 60_000,
  });
}

/** The caller's branch expenses from a business date on, summed in the database by day and category. */
export function useExpensesByDay(token: string, from: string) {
  const params = new URLSearchParams({ metrics: 'sum:amount', groupBy: 'businessDate,category', 'businessDate.gte': from });
  const query = params.toString();
  return useQuery({
    queryKey: qk.dataAggregate('expenses', query),
    queryFn: ({ signal }) => apiCall<AggregateResponse>(`/api/data/expenses/aggregate?${query}`, { signal }, token),
    select: (r) =>
      r.rows.map((row) => ({
        date: String(row.group?.businessDate ?? '').slice(0, 10),
        category: String(row.group?.category ?? ''),
        amount: Number(row.values['sum:amount'] ?? 0) || 0,
      })),
    enabled: !!token,
    staleTime: LIVE_STALE_TIME,
  });
}

/**
 * Daily Sales analytics for the dashboard card.
 *
 * Aggregated in Postgres and returned as one small document — the whole point
 * of the endpoint is that changing the date range does not pull a month of
 * orders into the browser to re-total them here. Nothing in this file
 * post-processes the payload; the figures arrive ready to render.
 *
 * `branchId` is a HINT for the cache key and for an admin's branch picker. The
 * API resolves the real scope from the JWT and ignores this parameter entirely
 * for a branch account, so a hand-edited request cannot widen what comes back.
 *
 * `LIVE_STALE_TIME`, like the other intraday-money queries: a sale rung up at
 * the counter should show on the dashboard without a reload, and the 1-second
 * refresh tick (useAppRefresh) refetches this while it is on screen.
 */
export function useSalesAnalytics(
  token: string,
  params: {
    from: string;
    to: string;
    branchId?: string | null;
    topLimit?: number;
    compare?: boolean;
  },
  // `keepPrevious` is opt-in for the same reason the key carries the range:
  // one window's figures under another's heading is a wrong number, so a caller
  // that asks for it has to mark the result stale while `isPlaceholderData`.
  opts?: { enabled?: boolean; keepPrevious?: boolean },
) {
  const { from, to, branchId, topLimit = 5, compare = false } = params;
  return useQuery({
    queryKey: qk.salesAnalytics({ from, to, branchId, topLimit, compare }),
    queryFn: () => {
      const query = new URLSearchParams({
        from,
        to,
        topLimit: String(topLimit),
        compare: String(compare),
      });
      if (branchId) query.set('branchId', branchId);
      return apiCall<SalesAnalytics>(`/api/sales-analytics?${query.toString()}`, {}, token);
    },
    staleTime: LIVE_STALE_TIME,
    enabled: !!token && (opts?.enabled ?? true),
    placeholderData: opts?.keepPrevious ? keepPreviousData : undefined,
  });
}


/**
 * The full derived stock rows (Opening / New / Sold / Returned / Adjustment /
 * Balance) for the Stock page.
 *
 * Deliberately shares `qk.stock(branchId)` with `useStock` below: `select` runs per
 * observer, not per cache entry, so both hooks read one cached response and ONE
 * invalidation refreshes the table and every balance map at once. Do not give this
 * its own key — that would let the two drift apart.
 */
export function useStockRows(
  token: string,
  opts?: { branchId?: string | null; enabled?: boolean; date?: string | null },
) {
  const branchId = opts?.branchId;
  const date = opts?.date ?? null;
  // The shared key is kept for TODAY and only for today. The docstring above is
  // emphatic that this hook must not get a key of its own, and the reason is
  // `useStock`'s balance map reading the same cache entry — but that reason is
  // exactly why a BACK-DATED read must not land there: it would serve the Return
  // Items modal a past day's balances to validate a return against. So a past
  // date gets `qk.stockOn` and today's behaviour is unchanged.
  const historical = !!date && date !== businessDateStr();

  return useQuery({
    queryKey: historical ? qk.stockOn(branchId, date) : qk.stock(branchId),
    queryFn: () => {
      const params = new URLSearchParams();
      if (branchId) params.set('branchId', branchId);
      if (historical && date) params.set('date', date);
      const qs = params.toString();
      return apiCall<{ rows: StockRow[] }>(`/api/stock${qs ? `?${qs}` : ''}`, {}, token);
    },
    select: (r) => r.rows ?? [],
    enabled: !!token && (opts?.enabled ?? true),
    staleTime: LIVE_STALE_TIME,
  });
}

/** Current-stock balances keyed by productId. Always revalidates (intraday changes). */
export function useStock(token: string, opts?: { branchId?: string | null; enabled?: boolean }) {
  const branchId = opts?.branchId;
  return useQuery({
    queryKey: qk.stock(branchId),
    queryFn: () =>
      apiCall<{ rows: StockRow[] }>(`/api/stock${branchId ? `?branchId=${branchId}` : ''}`, {}, token),
    select: (r) => {
      const map: Record<string, number> = {};
      for (const row of r.rows ?? []) map[row.productId] = row.balance;
      return map;
    },
    enabled: !!token && (opts?.enabled ?? true),
    staleTime: LIVE_STALE_TIME,
  });
}

/**
 * Branch Dashboard → Branch Stock History: one row per business day rather than
 * one per product — Previous / New / Sold / Remaining in units and money.
 *
 * Its own key (not `qk.stock`) because the shape is different and the window
 * length is part of the answer, but under the same ['stock'] prefix so the
 * realtime invalidation that refreshes the Stock page refreshes this too.
 * `branchId` is omitted for a branch account — the API takes the branch off the
 * JWT and refuses any other.
 */
export function useBranchStockHistory(
  token: string,
  opts?: { branchId?: string | null; days?: number; enabled?: boolean },
) {
  const branchId = opts?.branchId;
  const days = opts?.days ?? 7;
  return useQuery({
    queryKey: qk.stockHistory(branchId, days),
    queryFn: () => {
      const params = new URLSearchParams({ days: String(days) });
      if (branchId) params.set('branchId', branchId);
      return apiCall<{ rows: BranchStockHistoryRow[]; from: string; to: string; capped: boolean }>(
        `/api/stock/history?${params.toString()}`,
        {},
        token,
      );
    },
    enabled: !!token && (opts?.enabled ?? true),
    staleTime: LIVE_STALE_TIME,
  });
}

/**
 * Branch Daily Stock: the single-day statement — Previous balance, New Stock,
 * Sale, Remaining — for one business date.
 *
 * `retry: false` unlike the defaults. The API answers a date it cannot derive
 * (in the future, or past the 365-day reach of the backwards walk) with a 400
 * carrying the reason, and that is a final answer — retrying it three times just
 * delays showing the user why their date did not work.
 */
export function useBranchStockDay(
  token: string,
  opts: { branchId?: string | null; date: string; enabled?: boolean },
) {
  const { branchId, date } = opts;
  return useQuery({
    queryKey: qk.stockDay(branchId, date),
    queryFn: () => {
      const params = new URLSearchParams({ date });
      if (branchId) params.set('branchId', branchId);
      return apiCall<{ row: BranchStockHistoryRow; date: string; reconciliation?: StockReconciliation }>(
        `/api/stock/history?${params.toString()}`,
        {},
        token,
      );
    },
    // The reconciliation rides along with the row rather than being fetched
    // separately — it is the statement's own cross-check against the Stock page,
    // and a check the caller has to remember to ask for is a check nobody runs.
    select: (r) => ({ row: r.row, reconciliation: r.reconciliation ?? null }),
    enabled: !!token && !!date && (opts.enabled ?? true),
    staleTime: LIVE_STALE_TIME,
    retry: false,
  });
}

/**
 * Admin → Branch Stock, "All branches": one row per branch, totalled over the
 * window, rather than one row per day for a single branch.
 *
 * Super-admin only server-side, so `enabled` matters — a branch account mounting
 * this would take a 403 for a screen it cannot reach anyway.
 */
export function useAllBranchesStockSummary(
  token: string,
  opts?: { days?: number; enabled?: boolean },
) {
  const days = opts?.days ?? 7;
  return useQuery({
    queryKey: qk.stockSummary(days),
    queryFn: () =>
      apiCall<BranchStockSummaryResult>(`/api/stock/history/branches?days=${days}`, {}, token),
    enabled: !!token && (opts?.enabled ?? true),
    staleTime: LIVE_STALE_TIME,
  });
}

/**
 * Admin → Branch Stock: the same derived rows as `useStockRows`, for ANY branch on
 * ANY business date.
 *
 * A separate hook rather than a `date` option on `useStockRows`, because the two
 * want opposite cache behaviour. `useStockRows` is today's live figures for the
 * signed-in branch and is shared with `useStock`'s balance map under one key; this
 * one is keyed by (branch, date) so switching either does not serve the previous
 * pair's numbers while the new ones load. `staleTime: 0` for the same reason the
 * page exists — an admin about to overwrite a figure must be looking at the
 * current one, not a cached one from before someone else's sale.
 */
export function useAdminStockRows(
  token: string,
  opts: { branchId?: string | null; date?: string | null; enabled?: boolean },
) {
  const { branchId, date } = opts;
  return useQuery({
    queryKey: qk.adminStock(branchId, date),
    queryFn: () => {
      const params = new URLSearchParams();
      if (branchId) params.set('branchId', branchId);
      if (date) params.set('date', date);
      return apiCall<{ rows: StockRow[]; date: string }>(`/api/stock?${params.toString()}`, {}, token);
    },
    select: (r) => r.rows ?? [],
    enabled: !!token && !!branchId && (opts.enabled ?? true),
    staleTime: 0,
  });
}

/** One product's target figures in an admin save. Mirrors AdminStockRowInput. */
export interface AdminStockRowEdit {
  productId: string;
  opening?: number;
  newQty?: number;
  sold?: number;
  returned?: number;
  adjustment?: number;
  balance?: number;
}

/**
 * What PATCH /api/stock/admin reports back. Partial saves are possible and named:
 * `saved` is what the correction engine accepted (with `applied: false` for a row
 * whose figures already matched — a no-op, not a failure), `failed` is every row
 * it refused and why.
 */
export interface AdminStockSaveResult {
  branchId: string;
  date: string;
  changedCount: number;
  saved: { productId: string; productName: string; applied: boolean; before: StockFigures; after: StockFigures }[];
  failed: { productId: string; productName: string; error: string }[];
}

/**
 * Save edited stock figures for one or many products in one branch.
 *
 * Invalidates the bare ['stock'] prefix rather than this page's key alone: the
 * branch's own Stock page, the production Branch Stock matrix and every balance
 * map read from the same prefix, and all of them are now wrong.
 */
export function useSaveAdminStock(token: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { branchId: string; date?: string; reason?: string; rows: AdminStockRowEdit[] }) =>
      apiCall<AdminStockSaveResult>(
        '/api/stock/admin',
        { method: 'PATCH', body: JSON.stringify(v) },
        token,
      ),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['stock'] });
      qc.invalidateQueries({ queryKey: ['productionBranchStock'] });
    },
  });
}

/**
 * Remove a product's stock from a branch.
 *
 * `mode: 'zero'` corrects the balance to 0 and keeps the ledger — the reversible
 * one, and the default. `mode: 'purge'` DELETES the stock row and its entire
 * movement history for that branch; it cannot be undone and it restates any past
 * figure derived from those movements. The caller is expected to have confirmed.
 */
export function useDeleteAdminStock(token: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { branchId: string; productId: string; mode: 'zero' | 'purge'; date?: string; reason?: string }) =>
      apiCall<{ mode: 'zero' | 'purge'; productId: string; productName: string }>(
        '/api/stock/admin/delete',
        { method: 'POST', body: JSON.stringify(v) },
        token,
      ),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['stock'] });
      qc.invalidateQueries({ queryKey: ['productionBranchStock'] });
    },
  });
}

export function useProductionOrders(token: string, opts?: { branchId?: string | null; enabled?: boolean }) {
  const branchId = opts?.branchId;
  return useQuery({
    queryKey: qk.productionOrders(branchId),
    queryFn: () =>
      apiCall<{ orders: BranchProductionOrder[] }>(
        `/api/production-orders${branchId ? `?branchId=${branchId}` : ''}`,
        {},
        token,
      ),
    select: (r) => r.orders ?? [],
    enabled: !!token && (opts?.enabled ?? true),
  });
}

/** One demand by id — what Finance Income opens when a demand number is clicked. */
export function useProductionOrder(token: string, id: string | null) {
  return useQuery({
    queryKey: qk.productionOrder(id ?? ''),
    queryFn: () => apiCall<{ order: BranchProductionOrder }>(`/api/production-orders/${id}`, {}, token),
    select: (r) => r.order,
    enabled: !!token && !!id,
  });
}

/**
 * Live outstanding pending balances per product for a branch, keyed by productId.
 *
 * @deprecated UNUSED as of server migration 74, which removed the pending-balance
 * carry-forward: a demand is now the fresh demand only, so there is no Previous
 * Balance / Total Required pair for this to feed. `production_balances` is no
 * longer written and every row was zeroed by that migration, so this now resolves
 * to an empty map for every branch. Kept only because the API route still exists.
 * Do NOT wire it back into the review screen — that is the bug migration 74 fixed.
 */
export function useProductionBalances(token: string, opts?: { branchId?: string | null; enabled?: boolean }) {
  const branchId = opts?.branchId;
  return useQuery({
    queryKey: qk.productionBalances(branchId),
    queryFn: () =>
      apiCall<{ balances: ProductionBalanceDoc[] }>(
        `/api/production-orders/balances${branchId ? `?branchId=${branchId}` : ''}`,
        {},
        token,
      ),
    select: (r): Record<string, number> =>
      Object.fromEntries((r.balances ?? []).map((b) => [b.productId, Number(b.pendingQty ?? 0)])),
    enabled: !!token && (opts?.enabled ?? true),
    staleTime: LIVE_STALE_TIME,
  });
}

export interface PreviousOrderBalance {
  previous: { demandNumber: string; date: string; requiredDate?: string | null } | null;
  /** The previous demand's lines at REQUESTED quantity — context for deliveredValue. */
  orderedValue: number;
  deliveredValue: number;
  companySharePct: number;
  companyShareValue: number;
  returnsValue: number;
  /** The exact accepted returns that returnsValue was built from. */
  returnItems: { productName: string; qty: number; amount: number }[];
  /**
   * Approved discount claims in the same billing window as the returns above.
   *
   * A second deduction from the company share, netted the same way — the only
   * difference is that a return is goods coming back and a discount is money
   * agreed off, so this carries no quantity. Absent on a server older than the
   * release that added it, hence the `?? 0` at every read site.
   */
  discountsValue: number;
  /** The exact approved claims that discountsValue was built from. */
  discountItems: { demandNumber: string; amount: number }[];
  amountToCollect: number;
  /**
   * Approved cash transfers (migration 118) in the same window — DISPLAYED
   * beside the figures above, never deducted from `amountToCollect`. The
   * transfer was already booked as an RV- receipt when Finance approved it;
   * netting it here as well would count the same money twice. Absent on a
   * server older than the release that added it, hence the `?? 0` at every
   * read site.
   */
  paymentsReceivedValue?: number;
  paymentItems?: PaymentReceivedItem[];
  /** `amountToCollect − paymentsReceivedValue`, floored at zero. Display only. */
  remainingBalance?: number;
}

/**
 * What the branch owes for its PREVIOUS delivery, for this order's company copy.
 *
 * Server-computed: company_share_pct lives in finance_settings, which production
 * users cannot read at any layer. Not related to `useProductionBalances` — that
 * one is unmet demand (goods owed TO the branch), not a receivable.
 */
export function usePreviousOrderBalance(token: string, orderId: string | null, opts?: { enabled?: boolean }) {
  return useQuery({
    queryKey: qk.previousOrderBalance(orderId ?? ''),
    queryFn: () =>
      apiCall<PreviousOrderBalance>(`/api/production-orders/${orderId}/previous-balance`, {}, token),
    enabled: !!token && !!orderId && (opts?.enabled ?? true),
    staleTime: LIVE_STALE_TIME,
  });
}

/** Mark a production slip printed. Idempotent server-side; never mutates stock. */
export function useMarkPrinted(token: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      apiCall(`/api/production-orders/${id}/printed`, { method: 'PUT' }, token),
    // Patch the one order in place rather than invalidating the list. The
    // server sets exactly two fields, both known here, and a refetch of every
    // production order — items included — on the heels of a print was the single
    // largest thing the Production page did after pressing Print. The 1-second
    // refresh tick reconciles anything else soon enough.
    onSuccess: (_result, id) => {
      printTrace('markPrinted done: patching one order in cache');
      const printedAt = new Date().toISOString();
      qc.setQueriesData<{ orders: BranchProductionOrder[] }>({ queryKey: ['productionOrders'] }, (old) => {
        if (!old?.orders?.some((o) => o.id === id && !o.printed)) return old;
        return { ...old, orders: old.orders.map((o) => (o.id === id ? { ...o, printed: true, printedAt } : o)) };
      });
    },
  });
}

// ---------------------------------------------------------------------------
// Special Orders
//
// A branch's one-off, sent straight to Production. Its own endpoint and its own
// query key: it is not a demand and is never listed, counted or invalidated as
// one. Stock moves at two steps, written by the server: into Production Stock
// when Production prepares it, and on to the branch's stock when the branch
// verifies it — which is why those two hooks invalidate the stock keys.
// ---------------------------------------------------------------------------

/** Open Special Orders plus the last week's finished ones. Branch users get their own branch only. */
export function useSpecialOrders(token: string, opts?: { enabled?: boolean }) {
  return useQuery({
    queryKey: qk.specialOrders(),
    queryFn: () => apiCall<{ orders: SpecialOrder[] }>('/api/special-orders', {}, token),
    select: (r) => r.orders ?? [],
    enabled: !!token && (opts?.enabled ?? true),
  });
}

/**
 * Raise a Special Order. `clientOperationId` travels as the Idempotency-Key, so
 * re-sending the same rows after a lost response replays the first answer
 * instead of raising the order twice.
 */
export function useSubmitSpecialOrder(token: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      clientOperationId,
      ...body
    }: {
      items: { name: string; qty: number; amount: number; description: string; attachmentIds: string[] }[];
      requiredDate?: string;
      clientOperationId: string;
    }) =>
      apiCall<{ id: string; orderNumber: string }>(
        '/api/special-orders',
        { method: 'POST', headers: { 'Idempotency-Key': clientOperationId }, body: JSON.stringify(body) },
        token,
      ),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['specialOrders'] }),
  });
}

/**
 * Production marks a Special Order prepared. The prepared quantities go into
 * Production Stock as part of the same request — there is no separate stock
 * entry to make. An item left out of `items` is prepared in full.
 */
export function usePrepareSpecialOrder(token: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, items }: { id: string; items: { itemId: string; preparedQty: number }[] }) =>
      apiCall(`/api/special-orders/${id}/prepare`, { method: 'PUT', body: JSON.stringify({ items }) }, token),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['specialOrders'] });
      qc.invalidateQueries({ queryKey: ['productionStock'] });
      qc.invalidateQueries({ queryKey: ['productionOverview'] });
    },
  });
}

/**
 * The branch's Verify & Approve. At least one photo — the API refuses without.
 * The received quantities go into the branch's stock as part of the same
 * request, and the item becomes sellable at the till.
 */
export function useVerifySpecialOrder(token: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      id,
      ...body
    }: {
      id: string;
      attachmentIds: string[];
      items: { itemId: string; receivedQty: number }[];
    }) => apiCall(`/api/special-orders/${id}/verify`, { method: 'PUT', body: JSON.stringify(body) }, token),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['specialOrders'] });
      qc.invalidateQueries({ queryKey: ['stock'] });
      qc.invalidateQueries({ queryKey: ['products'] });
      qc.invalidateQueries({ queryKey: ['productionStock'] });
      qc.invalidateQueries({ queryKey: ['productionBranchStock'] });
    },
  });
}

/** LEGACY: finish an order the branch verified before the workflow changed. New orders never need it. */
export function useApproveSpecialOrder(token: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => apiCall(`/api/special-orders/${id}/approve`, { method: 'PUT' }, token),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['specialOrders'] });
      qc.invalidateQueries({ queryKey: ['productionStock'] });
      qc.invalidateQueries({ queryKey: ['productionBranchStock'] });
      qc.invalidateQueries({ queryKey: ['stock'] });
      qc.invalidateQueries({ queryKey: ['productionOverview'] });
    },
  });
}

/** Submit a branch production order; refreshes history + stock on success. */
export function useSubmitProductionOrder(token: string) {
  const qc = useQueryClient();
  return useMutation({
    // Packing items are optional; an omitted/empty array posts exactly the payload
    // this endpoint accepted before that module existed. Special Order rows are
    // NOT sent here — see useSubmitSpecialOrder.
    mutationFn: (v: {
      items: ProductionOrderItem[];
      packingItems?: ProductionOrderPackingItem[];
      /**
       * 'YYYY-MM-DD' the branch needs this delivered by. REQUIRED, unlike the
       * two above — the API rejects a demand without one.
       */
      requiredDate: string;
    }) =>
      apiCall(
        '/api/production-orders',
        {
          method: 'POST',
          body: JSON.stringify({
            items: v.items,
            packingItems: v.packingItems ?? [],
            requiredDate: v.requiredDate,
          }),
        },
        token,
      ),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['productionOrders'] });
      qc.invalidateQueries({ queryKey: ['stock'] });
      // A special item creates a product, so the catalogue the order form reads
      // is now stale. Cheap to refetch and confusing if it is not.
      qc.invalidateQueries({ queryKey: ['products'] });
    },
  });
}

/**
 * Branch deletes a demand it has just sent, with a mandatory reason.
 *
 * A soft delete server-side — the row stays, flips to 'cancelled' and carries
 * the reason — so this only has to invalidate the order list for both sides to
 * repaint. The overview is invalidated too: a withdrawn demand leaves
 * Production's waiting count and demand charts.
 */
export function useCancelProductionOrder(token: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { id: string; reason: string }) =>
      apiCall(
        `/api/production-orders/${v.id}/cancel`,
        { method: 'PUT', body: JSON.stringify({ reason: v.reason }) },
        token,
      ),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['productionOrders'] });
      qc.invalidateQueries({ queryKey: ['productionOverview'] });
    },
  });
}

/**
 * The branch editing its own still-'pending' demand. Sends the whole of the
 * branch's side as it now wants it — a line left out is removed.
 */
export function useEditProductionOrder(token: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: {
      id: string;
      items: { productId: string; qty: number }[];
      packingItems: { packingMaterialId: string; qty: number }[];
    }) =>
      apiCall(
        `/api/production-orders/${v.id}/items`,
        { method: 'PUT', body: JSON.stringify({ items: v.items, packingItems: v.packingItems }) },
        token,
      ),
    // Settled, not only success: a 409 means Production reviewed it meanwhile,
    // and the list should repaint out of 'pending' straight away.
    onSettled: () => {
      qc.invalidateQueries({ queryKey: ['productionOrders'] });
      qc.invalidateQueries({ queryKey: ['productionOverview'] });
    },
  });
}

// ─────────────────────────────────────────────────────────────────────────────
// Production module
// ─────────────────────────────────────────────────────────────────────────────

export interface ProductionOverviewCards {
  waitingOrders: number;
  approvedOrders: number;
  deliveredOrders: number;
  changedOrders: number;
  returnedProducts: number;
  todayProduction: number;
  weeklyProduction: number;
  monthlyProduction: number;
  totalBranches: number;
  totalProducts: number;
  totalDemandQty: number;
  availableProductionStock: number;
  /** Branch Return Stock on hand. A separate inventory — never part of the figure above. */
  branchReturnStock: number;
}

export interface ProductionOverview {
  cards: ProductionOverviewCards;
  demandByDay: { date: string; qty: number; orders: number }[];
  demandByMonth: { month: string; qty: number }[];
  branchDemand: { branchId: string; branchName: string; qty: number }[];
  topProducts: { productId: string; productName: string; qty: number }[];
  /** Active branches, for the dashboard's branch filter. */
  branches: { branchId: string; branchName: string }[];
  week: ProductionWeek;
}

/** A week-to-date figure beside the same weekdays of last week. */
export interface WeekPair { cur: number; prev: number }

export type ProductionPeriod = 'today' | 'week' | 'month';

/**
 * Period block of the Production Dashboard (migrations 140/141) — today, Monday
 * to today, or the 1st to today, each beside the same stretch of the one before. Everything
 * order-based follows the branch filter; `produced` and `stock` describe the
 * central pool, which has no branch, and `branchCompare` always lists them all.
 */
export interface ProductionWeek {
  /** Absent on an API older than the period switch, which only ever served the week. */
  period?: ProductionPeriod;
  /** Last 12 months, the current one to date. Demand follows the branch filter; output never does. */
  monthly?: { month: string; demand: number; produced: number }[];
  /** Today by Karachi clock hour (`YYYY-MM-DDTHH:00`), first to last hour with activity. */
  hourly?: { hour: string; demand: number; produced: number }[];
  from: string;
  to: string;
  prevFrom: string;
  prevTo: string;
  branchId: string | null;
  kpis: Record<'demand' | 'produced' | 'delivered' | 'openOrders' | 'deliveredOrders' | 'returns', WeekPair>;
  trend: { date: string; demand: number; produced: number }[];
  /** `changed` overlaps the other counts — never add it to them. */
  orderStatus: Record<'pending' | 'awaitingVerification' | 'verified' | 'approved' | 'rejected' | 'changed', number>;
  branchCompare: { branchId: string; branchName: string; demand: number; delivered: number }[];
  plan: { productId: string | null; productName: string; demand: number; produced: number; stock: number }[];
  heat: {
    products: { productId: string | null; productName: string }[];
    rows: { branchId: string; branchName: string; values: number[] }[];
  };
  recent: {
    id: string; submittedAt: string; branchName: string;
    products: number; units: number; status: string; wasChanged: boolean;
  }[];
}

export interface BranchStockMatrix {
  branches: { branchId: string; branchName: string }[];
  rows: { productId: string; productName: string; byBranch: Record<string, number> }[];
}


/** Dashboard cards + chart series. Always revalidates (live demand). */
export function useProductionOverview(token: string, branchId?: string | null, period: ProductionPeriod = 'week') {
  return useQuery({
    queryKey: qk.productionOverview(branchId, period),
    queryFn: () => apiCall<ProductionOverview>(
      `/api/production/overview?period=${period}${branchId ? `&branchId=${encodeURIComponent(branchId)}` : ''}`, {}, token,
    ),
    enabled: !!token,
    staleTime: LIVE_STALE_TIME,
    // Switching the branch filter or period keeps the last figures on screen until the
    // new ones land, instead of dropping the whole dashboard back to skeletons.
    placeholderData: keepPreviousData,
  });
}

/** The Production Dashboard's sections and what each one answers (shared/utils/production-dashboard.ts). */
export interface ProductionDashboardSections {
  'received-demand': ReceivedDemandSection;
  'branch-summary': BranchSummarySection;
  'repaired-stock': RepairedStockSection;
  'return-stock': ReturnStockSection;
  'current-stock': CurrentStockSection;
}
export type ProductionDashboardSectionName = keyof ProductionDashboardSections;

/**
 * One section of the Production Dashboard. Each is its own query, so each
 * loads, fails and retries on its own. `current-stock` is stock right now: it
 * takes no period, and its key does not change with one.
 */
export function useProductionDashboardSection<S extends ProductionDashboardSectionName>(
  section: S,
  token: string,
  period: ProductionPeriod,
  branchId: string | null,
) {
  const p = section === 'current-stock' ? 'live' : period;
  // The branch list is every branch by definition, so it never takes the filter.
  const b = section === 'branch-summary' ? null : branchId;
  const qs = [section === 'current-stock' ? null : `period=${period}`, b ? `branchId=${encodeURIComponent(b)}` : null]
    .filter(Boolean)
    .join('&');
  return useQuery({
    queryKey: qk.productionDashboardSection(section, p, b),
    queryFn: () => apiCall<ProductionDashboardSections[S]>(`/api/production/dashboard/${section}${qs ? `?${qs}` : ''}`, {}, token),
    enabled: !!token,
    staleTime: LIVE_STALE_TIME,
    placeholderData: keepPreviousData,
  });
}

export type ProductionQueueOrder = Order;

export interface ProductionQueueStats {
  waitingCount: number;
  preparingCount: number;
  readyCount: number;
  totalActive: number;
}

/**
 * The pending/preparing/ready board every branch is feeding. `staleTime`
 * matches the other live screens — freshness comes from the app's 2-second
 * refetch tick (`AppRefreshProvider`), not a subscription or a bespoke
 * interval opened by this hook.
 */
export function useProductionQueue(token: string) {
  return useQuery({
    queryKey: qk.productionQueue(),
    queryFn: () =>
      apiCall<{ queue: Record<string, ProductionQueueOrder[]>; stats: ProductionQueueStats }>(
        '/api/production/queue',
        {},
        token,
      ),
    enabled: !!token,
    staleTime: LIVE_STALE_TIME,
  });
}

/**
 * Central production-pool table for a Karachi day (defaults to today).
 *
 * Every figure on a row is scoped to the requested business date, with ONE
 * carry-forward: `opening` is the previous day's closing balance, so `balance` is
 * the ledger's running position rather than the day's net.
 *
 * `branchDemand` is what branches are still owed and is NOT subtracted from
 * `balance` — compare them via `status`, or read `available` for the difference.
 *
 * A product with no opening balance and no movement on the day is ABSENT rather
 * than present with zeroes. Callers keying a map off this (the Demand Summary,
 * the counter sale form) read a missing product as 0, which is what an omitted
 * row means.
 *
 * `enabled` matters here: /api/production-stock is requireRole('super_admin',
 * 'production_user'), so a branch manager mounting a component that calls this
 * unconditionally would just collect 403s.
 */
export function useProductionStock(token: string, date?: string | null, opts?: { enabled?: boolean }) {
  return useQuery({
    queryKey: qk.productionStock(date),
    queryFn: () =>
      apiCall<{ rows: ProductionStockRow[]; date: string }>(
        `/api/production-stock${date ? `?date=${date}` : ''}`,
        {},
        token,
      ),
    select: (r) => r.rows ?? [],
    enabled: !!token && (opts?.enabled ?? true),
    staleTime: LIVE_STALE_TIME,
  });
}

/**
 * Branch Return Stock for a Karachi day (defaults to today) — goods branches sent
 * back. A SEPARATE inventory from `useProductionStock`: the two are shown side by
 * side and never added together on the client.
 */
export function useReturnStock(token: string, date?: string | null, opts?: { enabled?: boolean }) {
  return useQuery({
    queryKey: qk.returnStock(date),
    queryFn: () =>
      apiCall<{ rows: ReturnStockRow[]; date: string }>(
        `/api/return-stock${date ? `?date=${date}` : ''}`,
        {},
        token,
      ),
    select: (r) => r.rows ?? [],
    enabled: !!token && (opts?.enabled ?? true),
    staleTime: LIVE_STALE_TIME,
  });
}

/**
 * Every Branch Return Stock movement, newest first, server-filtered and paged:
 * one row per return accepted from a branch (and per transfer out, if any).
 */
export function useReturnStockMovements(
  token: string,
  params: {
    from?: string; to?: string; productId?: string; branchId?: string;
    type?: 'return_in' | 'transfer_out'; limit?: number; offset?: number;
  },
  opts?: { enabled?: boolean },
) {
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && v !== '') qs.set(k, String(v));
  }
  const query = qs.toString();
  return useQuery({
    queryKey: qk.returnStockMovements(params),
    queryFn: () =>
      apiCall<{ rows: ReturnStockMovementRow[]; total: number }>(
        `/api/return-stock/movements${query ? `?${query}` : ''}`,
        {},
        token,
      ),
    enabled: !!token && (opts?.enabled ?? true),
    placeholderData: (prev) => prev,
    staleTime: LIVE_STALE_TIME,
  });
}

/** Return Stock broken down by the branch each return came from (a breakdown of the total, not a second balance). */
export function useReturnStockByBranch(token: string, from?: string, to?: string) {
  const qs = new URLSearchParams();
  if (from) qs.set('from', from);
  if (to) qs.set('to', to);
  const query = qs.toString();
  return useQuery({
    queryKey: qk.returnStockByBranch(from, to),
    queryFn: () =>
      apiCall<ReturnStockByBranch>(`/api/return-stock/by-branch${query ? `?${query}` : ''}`, {}, token),
    enabled: !!token,
    placeholderData: (prev) => prev,
    staleTime: LIVE_STALE_TIME,
  });
}

/**
 * The Stock Ledger (§13), server-filtered and paged.
 *
 * The whole filter object is in the key, so changing any one of them is a new
 * cache entry rather than a refetch that briefly shows the previous filter's rows
 * under the new heading. `placeholderData` keeps the old page visible while the
 * next one loads — a table that empties on every keystroke of a search box reads
 * as "no results" when it means "still asking".
 */
export type ProductionLedgerSortKey =
  | 'businessDate'
  | 'createdAt'
  | 'productName'
  | 'type'
  | 'delta'
  | 'balanceAfter'
  | 'transactionNo'
  | 'createdByName';

export function useProductionLedger(
  token: string,
  params: {
    from?: string; to?: string; productId?: string; categoryId?: string;
    branchId?: string; movementType?: string; search?: string;
    limit?: number; offset?: number;
    sortBy?: ProductionLedgerSortKey; sortDir?: 'asc' | 'desc';
  },
  opts?: { enabled?: boolean },
) {
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && v !== '') qs.set(k, String(v));
  }
  const query = qs.toString();
  return useQuery({
    queryKey: qk.productionStockLedger(params),
    queryFn: () =>
      apiCall<{ rows: ProductionStockLedgerRow[]; total: number; limit: number; offset: number }>(
        `/api/production-stock/movements${query ? `?${query}` : ''}`,
        {},
        token,
      ),
    enabled: !!token && (opts?.enabled ?? true),
    placeholderData: (prev) => prev,
    staleTime: LIVE_STALE_TIME,
  });
}

/** One product on one business day: its nine figures and its full movement trail (§14). */
export function useProductionStockDetail(
  token: string,
  productId: string | null,
  date: string,
  opts?: { enabled?: boolean },
) {
  return useQuery({
    queryKey: qk.productionStockDetail(productId ?? '', date),
    queryFn: () =>
      apiCall<{
        productId: string;
        date: string;
        figures: ProductionStockFigures;
        movements: ProductionStockLedgerRow[];
      }>(`/api/production-stock/movements/${productId}?date=${date}`, {}, token),
    enabled: !!token && !!productId && (opts?.enabled ?? true),
    staleTime: LIVE_STALE_TIME,
  });
}

/**
 * Book an authorised stock adjustment (§11).
 *
 * Invalidates the whole `productionStock` prefix, not just the table: an
 * adjustment moves the balance, so the ledger, any open product detail and the
 * summary cards are all stale the moment it lands.
 */
export function useProductionAdjustment(token: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: {
      productId: string;
      adjustmentType: string;
      qty: number;
      reason: string;
      remarks?: string;
      approvedBy?: string;
    }) =>
      apiCall<{ before: number; after: number; delta: number; duplicate: boolean }>(
        '/api/production-stock/adjustment',
        { method: 'POST', body: JSON.stringify(body) },
        token,
      ),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['productionStock'] });
      qc.invalidateQueries({ queryKey: ['productionOverview'] });
    },
  });
}

/**
 * Admin → Production Stock: every active product on one business date. Never
 * served stale, like `useAdminStockRows`: the reader is about to change a figure.
 */
export function useAdminProductionStock(token: string, date: string) {
  return useQuery({
    queryKey: qk.adminProductionStock(date),
    queryFn: () =>
      apiCall<{ rows: AdminProductionStockRow[]; date: string }>(`/api/production-stock/admin?date=${date}`, {}, token),
    select: (r) => r.rows ?? [],
    enabled: !!token,
    staleTime: 0,
  });
}

/** Stock added or adjusted by an admin, through the endpoints Production uses. */
export type AdminProductionStockEntry =
  | { kind: 'prepare'; productId: string; qty: number; date: string; remarks?: string; requestId: string }
  | {
      kind: 'adjustment'; productId: string; qty: number; date: string; adjustmentType: string;
      reason: string; remarks?: string; requestId: string;
    };

export function useAddAdminProductionStock(token: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (entry: AdminProductionStockEntry) => {
      if (entry.kind === 'prepare') {
        const { productId, qty, date, remarks, requestId } = entry;
        return apiCall<unknown>(
          '/api/production-stock/prepare',
          { method: 'POST', body: JSON.stringify({ items: [{ productId, qty }], date, remarks, requestId }) },
          token,
        );
      }
      const { kind: _kind, ...body } = entry;
      return apiCall<unknown>('/api/production-stock/adjustment', { method: 'POST', body: JSON.stringify(body) }, token);
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['productionStock'] });
      qc.invalidateQueries({ queryKey: ['productionOverview'] });
    },
  });
}

/** Save edited figures for one or many products (PATCH /api/production-stock/admin). */
export function useSaveAdminProductionStock(token: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: AdminProductionStockSaveInput) =>
      apiCall<{
        changedCount: number;
        saved: { productId: string; productName: string; applied: boolean }[];
        failed: { productId: string; productName: string; error: string }[];
      }>('/api/production-stock/admin', { method: 'PATCH', body: JSON.stringify(body) }, token),
    // Settled, not success: a save that failed half way may still have moved stock.
    onSettled: () => {
      qc.invalidateQueries({ queryKey: ['productionStock'] });
      qc.invalidateQueries({ queryKey: ['productionOverview'] });
    },
  });
}

export function usePrepareProducts(token: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (items: { productId: string; qty: number }[]) =>
      apiCall('/api/production-stock/prepare', { method: 'POST', body: JSON.stringify({ items }) }, token),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['productionStock'] });
      qc.invalidateQueries({ queryKey: ['productionOverview'] });
    },
  });
}

export interface ReviewOrderPayload {
  id: string;
  status: 'awaiting_verification' | 'rejected';
  approvedItems?: { productId: string; approvedQty: number }[];
  /** Packing-material overrides. Omitted on an order with no packing lines. */
  approvedPackingItems?: { packingMaterialId: string; approvedQty: number }[];
  reason?: string;
}

/** Submit a production demand for branch verification, or reject it (with optional qty overrides). */
export function useReviewProductionOrder(token: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...body }: ReviewOrderPayload) =>
      apiCall(`/api/production-orders/${id}/review`, { method: 'PUT', body: JSON.stringify(body) }, token),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['productionOrders'] });
      qc.invalidateQueries({ queryKey: ['productionBalances'] });
      qc.invalidateQueries({ queryKey: ['productionStock'] });
      qc.invalidateQueries({ queryKey: ['productionBranchStock'] });
      qc.invalidateQueries({ queryKey: ['productionOverview'] });
    },
  });
}

/** Production adding an extra line to a still-'pending' order before submitting it. */
export function useAddProductionOrderItem(token: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, productId, qty, remarks }: { id: string; productId: string; qty: number; remarks?: string }) =>
      apiCall(
        `/api/production-orders/${id}/items`,
        { method: 'POST', body: JSON.stringify({ productId, qty, remarks: remarks ?? '' }) },
        token,
      ),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['productionOrders'] });
    },
  });
}

/** Production adding a packing material line to a still-'pending' demand. */
export function useAddProductionOrderPackingItem(token: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, packingMaterialId, qty }: { id: string; packingMaterialId: string; qty: number }) =>
      apiCall(
        `/api/production-orders/${id}/packing-items`,
        { method: 'POST', body: JSON.stringify({ packingMaterialId, qty }) },
        token,
      ),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['productionOrders'] });
    },
  });
}

export interface VerifyOrderPayload {
  id: string;
  verifiedItems: { productId: string; verifiedQty: number }[];
  newItems: { productId: string; qty: number }[];
  /** Photos of what actually arrived. At least one — the API refuses a verification without. */
  attachmentIds: string[];
}

/**
 * Production's closing sign-off on a branch-verified demand ('verified' →
 * 'approved'). Status only — stock moved at verification.
 */
export function useFinalApproveProductionOrder(token: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      apiCall(`/api/production-orders/${id}/final-approve`, { method: 'PUT' }, token),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['productionOrders'] });
      qc.invalidateQueries({ queryKey: ['productionOverview'] });
    },
  });
}

/** Branch confirms physical receipt of an 'awaiting_verification' demand — moves it to 'verified'. */
export function useVerifyProductionOrder(token: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...body }: VerifyOrderPayload) =>
      apiCall(`/api/production-orders/${id}/verify`, { method: 'PUT', body: JSON.stringify(body) }, token),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['productionOrders'] });
      qc.invalidateQueries({ queryKey: ['stock'] });
      qc.invalidateQueries({ queryKey: ['productionStock'] });
      qc.invalidateQueries({ queryKey: ['productionBranchStock'] });
      qc.invalidateQueries({ queryKey: ['productionOverview'] });
    },
  });
}

export function useProductionBranchStock(token: string) {
  return useQuery({
    queryKey: qk.productionBranchStock(),
    queryFn: () => apiCall<BranchStockMatrix>('/api/production/branch-stock', {}, token),
    enabled: !!token,
    staleTime: LIVE_STALE_TIME,
  });
}

// ───────────────────────────────────────────────────────────────────────────
// Login History
//
// The API decides the scope, not this hook: a super admin gets every user's
// sessions, and every other role is pinned to its own whatever it asks for. The
// `scope` argument only picks the cache key, so an admin toggling between "all"
// and "mine" does not serve one from the other's entry.
//
// LIVE_STALE_TIME because a session's duration grows while you watch it — the
// row for the tab you are reading this in is still open.
// ───────────────────────────────────────────────────────────────────────────

export function useLoginHistory(token: string, opts?: { userId?: string | null; pageSize?: number }) {
  // The dashboard card is a GLANCE, not the Security screen. It asks for one
  // page and shows it — the full history, with its filters and its pager, lives
  // at /security. Before the endpoint was paged this fetched a capped 500 rows
  // and filtered them in the browser, which meant the cap silently truncated the
  // card the moment the table outgrew it.
  const pageSize = opts?.pageSize ?? 50;
  return useQuery({
    queryKey: qk.loginHistory(opts?.userId ?? 'all', pageSize),
    queryFn: () => {
      const params = new URLSearchParams({ pageSize: String(pageSize) });
      if (opts?.userId) params.set('userId', opts.userId);
      return apiCall<LoginHistoryPage>(`/api/login-history?${params.toString()}`, {}, token);
    },
    select: (r) => r.sessions ?? [],
    enabled: !!token,
    staleTime: LIVE_STALE_TIME,
  });
}

// ───────────────────────────────────────────────────────────────────────────
// Admin → Security
//
// The paged history, the live session roster, the country filter's options, one
// session in full, and the two revoke actions.
//
// EVERY ONE OF THESE IS SCOPED BY THE API, not by the hook. A super admin gets
// every account; every other role is pinned to its own uid whatever it asks for,
// and the two revoke endpoints 403 outright. The hooks below therefore never
// check a role — a check here would be a second, drifting copy of a decision the
// server has already made, and hiding a button is not what makes an action safe.
//
// LIVE_STALE_TIME throughout: a session's duration grows while you watch it, and
// the roster is a picture of right now. The app's own 1-second refresh tick
// refetches whatever is on screen, so these stay current without polling of
// their own.
// ───────────────────────────────────────────────────────────────────────────

/**
 * One page of login history.
 *
 * `filters` is passed straight into the query key, so every distinct filter
 * combination caches separately and paging back to a page already seen is
 * instant. Undefined values are dropped before the request rather than sent as
 * the string 'undefined', which the API would then reject as a bad UUID.
 */
export type LoginSessionSortKey =
  | 'loginAt'
  | 'userName'
  | 'browserEmail'
  | 'city'
  | 'country'
  | 'browser'
  | 'browserVersion'
  | 'os'
  | 'deviceType'
  | 'ipAddress';

export function useLoginHistoryPage(
  token: string,
  filters: {
    userId?: string | null;
    search?: string | null;
    state?: LoginSessionState | null;
    country?: string | null;
    from?: string | null;
    to?: string | null;
    suspiciousOnly?: boolean;
    branchId?: string | null;
    role?: string | null;
    city?: string | null;
    browser?: string | null;
    deviceType?: LoginDeviceType | null;
    page?: number;
    pageSize?: number;
    sortBy?: LoginSessionSortKey;
    sortDir?: 'asc' | 'desc';
  },
  // `enabled: false` is how a collapsed Login History card costs no request.
  opts?: { enabled?: boolean },
) {
  return useQuery({
    queryKey: qk.loginHistoryPage(filters as Record<string, unknown>),
    queryFn: () => {
      const params = new URLSearchParams();
      const put = (k: string, v: unknown) => {
        if (v !== undefined && v !== null && v !== '' && v !== false) params.set(k, String(v));
      };
      put('userId', filters.userId);
      put('search', filters.search);
      put('state', filters.state);
      put('country', filters.country);
      put('from', filters.from);
      put('to', filters.to);
      put('suspiciousOnly', filters.suspiciousOnly);
      put('branchId', filters.branchId);
      put('role', filters.role);
      put('city', filters.city);
      put('browser', filters.browser);
      put('deviceType', filters.deviceType);
      put('page', filters.page ?? 1);
      put('pageSize', filters.pageSize ?? 25);
      put('sortBy', filters.sortBy);
      put('sortDir', filters.sortDir);
      return apiCall<LoginHistoryPage>(`/api/login-history?${params.toString()}`, {}, token);
    },
    enabled: !!token && (opts?.enabled ?? true),
    staleTime: LIVE_STALE_TIME,
    // The pager would otherwise blank the table on every page change. Holding
    // the previous page while the next loads keeps the rows in place and greys
    // them instead, which is the difference between paging and reloading.
    placeholderData: (prev) => prev,
  });
}

/** Everything signed in right now, grouped by account. Admin only; 403s otherwise. */
export function useActiveSessions(token: string, enabled = true) {
  return useQuery({
    queryKey: qk.activeSessions(),
    queryFn: () => apiCall<ActiveSessionsResponse>('/api/login-history/active', {}, token),
    enabled: !!token && enabled,
    staleTime: LIVE_STALE_TIME,
  });
}

/**
 * The values the country, city and browser dropdowns offer.
 *
 * ONE QUERY FOR THREE DROPDOWNS, matching the endpoint — three would be three
 * round-trips to reduce the same rows three ways.
 *
 * A slow-moving query: an hour's staleTime, against the 15 seconds everything
 * else here uses. The set of places and browsers staff have ever signed in from
 * does not change between two clicks of a pager, and refetching it on the
 * 1-second refresh tick alongside the list would multiply this screen's traffic to
 * re-derive the same few dozen strings.
 */
export function useLoginFilterOptions(token: string, enabled = true) {
  return useQuery({
    queryKey: qk.loginFilters(),
    queryFn: () =>
      apiCall<{ countries: string[]; cities: string[]; browsers: string[] }>(
        '/api/login-history/filters',
        {},
        token,
      ),
    enabled: !!token && enabled,
    staleTime: 60 * 60 * 1000,
  });
}

/**
 * One page of failed sign-in attempts. Super admin only; 403s otherwise.
 *
 * A SEPARATE ENDPOINT AND A SEPARATE HOOK, not a filter on the history — a
 * failed attempt has no session and no account behind it, so it shares no
 * columns with a `LoginSession` beyond the device and the address that was
 * typed. See the type's own note on why those rows are client-reported.
 */
export type LoginAttemptSortKey = 'attemptedAt' | 'email' | 'country' | 'city' | 'ipAddress' | 'reason';

export function useLoginAttempts(
  token: string,
  filters: {
    search?: string | null;
    reason?: LoginAttemptReason | null;
    country?: string | null;
    from?: string | null;
    to?: string | null;
    page?: number;
    pageSize?: number;
    sortBy?: LoginAttemptSortKey;
    sortDir?: 'asc' | 'desc';
  },
  enabled = true,
) {
  return useQuery({
    queryKey: qk.loginAttempts(filters as Record<string, unknown>),
    queryFn: () => {
      const params = new URLSearchParams();
      const put = (k: string, v: unknown) => {
        if (v !== undefined && v !== null && v !== '') params.set(k, String(v));
      };
      put('search', filters.search);
      put('reason', filters.reason);
      put('country', filters.country);
      put('from', filters.from);
      put('to', filters.to);
      put('page', filters.page ?? 1);
      put('pageSize', filters.pageSize ?? 25);
      put('sortBy', filters.sortBy);
      put('sortDir', filters.sortDir);
      return apiCall<LoginAttemptsPage>(`/api/login-attempts?${params.toString()}`, {}, token);
    },
    enabled: !!token && enabled,
    staleTime: LIVE_STALE_TIME,
    // Same reasoning as the history pager: holding the previous page while the
    // next loads greys the rows instead of blanking the table.
    placeholderData: (prev) => prev,
  });
}

/**
 * One session in full, for the detail dialog.
 *
 * Fetched rather than passed down from the row the admin clicked, because the
 * row carries a MASKED email and this is the view that may reveal it — the API
 * decides that per request, and reusing the list row would mean the dialog could
 * only ever show what the list already had.
 */
export function useLoginSession(token: string, sessionId: string | null) {
  return useQuery({
    queryKey: qk.loginSession(sessionId ?? ''),
    queryFn: () => apiCall<LoginSession>(`/api/login-history/${sessionId}`, {}, token),
    enabled: !!token && !!sessionId,
    staleTime: LIVE_STALE_TIME,
  });
}

/**
 * Sign out one session.
 *
 * Invalidates the whole ['loginHistory'] prefix, not just the list it was
 * clicked from: the revoked session appears in the history table, in the active
 * roster and possibly in an open detail dialog, and repainting one of the three
 * would leave the other two showing a session that no longer exists.
 */
export function useRevokeSession(token: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { sessionId: string; reason?: string }) =>
      apiCall<RevokeSessionResult>(
        `/api/login-history/${v.sessionId}/revoke`,
        { method: 'POST', body: JSON.stringify(v.reason ? { reason: v.reason } : {}) },
        token,
      ),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['loginHistory'] }),
  });
}

/** Sign out every session for one account, optionally sparing one. */
export function useRevokeAllSessions(token: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { userId: string; keepSessionId?: string; reason?: string }) =>
      apiCall<RevokeSessionResult>(
        '/api/login-history/revoke-all',
        { method: 'POST', body: JSON.stringify(v) },
        token,
      ),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['loginHistory'] }),
  });
}

// ───────────────────────────────────────────────────────────────────────────
// Branch → Return Stock
//
// A branch reads its OWN returns from /api/stock/returns, not from
// /api/production-returns — that endpoint is Production's board of every
// branch's returns and 403s a branch role outright.
//
// The two mutations both invalidate ['stock'], not just the returns key: a
// revision or a withdrawal moves real units, so the Stock page, the history
// card and the dashboard's Stock Detail are all stale the moment one lands.
// The ['stock'] prefix reaches every one of them, this list included — see
// `qk.branchReturns`. ['productionStock'] and ['productionBranchStock'] go too,
// because the units move on the Production side of the ledger as well.
// ───────────────────────────────────────────────────────────────────────────

export function useBranchReturns(
  token: string,
  opts?: {
    branchId?: string | null;
    days?: number;
    limit?: number;
    offset?: number;
    productId?: string | null;
    status?: string | null;
    search?: string | null;
    from?: string | null;
    to?: string | null;
    sortBy?: 'date' | 'createdAt' | 'reviewedAt' | 'productName' | 'qty' | 'status' | null;
    sortDir?: 'asc' | 'desc' | null;
  },
) {
  const days = opts?.days ?? 90;
  const offset = opts?.offset ?? 0;
  const key = {
    branchId: opts?.branchId ?? null,
    days,
    offset,
    limit: opts?.limit ?? null,
    productId: opts?.productId ?? null,
    status: opts?.status ?? null,
    search: opts?.search ?? null,
    from: opts?.from ?? null,
    to: opts?.to ?? null,
    sortBy: opts?.sortBy ?? null,
    sortDir: opts?.sortDir ?? null,
  };
  return useQuery({
    queryKey: qk.branchReturns(key),
    queryFn: () => {
      const params = new URLSearchParams({ days: String(days) });
      // Only an admin may name a branch; the API ignores it for a branch role and
      // reads the JWT instead, so sending it is harmless either way.
      if (opts?.branchId) params.set('branchId', opts.branchId);
      if (opts?.from) params.set('from', opts.from);
      if (opts?.to) params.set('to', opts.to);
      if (opts?.limit) params.set('limit', String(opts.limit));
      if (offset) params.set('offset', String(offset));
      if (opts?.productId) params.set('productId', opts.productId);
      if (opts?.status) params.set('status', opts.status);
      if (opts?.search) params.set('search', opts.search);
      if (opts?.sortBy) params.set('sortBy', opts.sortBy);
      if (opts?.sortDir) params.set('sortDir', opts.sortDir);
      return apiCall<{ returns: ProductionReturn[]; total: number }>(`/api/stock/returns?${params.toString()}`, {}, token);
    },
    enabled: !!token,
    staleTime: LIVE_STALE_TIME,
  });
}

/** `?from=&to=` for a summary endpoint — empty when the page has no Date filter. */
function summaryRangeQuery(range?: { from?: string | null; to?: string | null }): string {
  const params = new URLSearchParams();
  if (range?.from) params.set('from', range.from);
  if (range?.to) params.set('to', range.to);
  const qs = params.toString();
  return qs ? `?${qs}` : '';
}

/**
 * The branch's own returns this business month (1st → today), by status — summed
 * on the server (GET /api/stock/returns/summary), which also decides the branch
 * from the JWT. With the page's Date filter (`from`/`to`) it covers those days
 * instead. See `shared/utils/returns-summary.ts` for what each figure means.
 */
export function useBranchReturnsSummary(token: string, range?: { from?: string | null; to?: string | null }) {
  const today = businessDateStr();
  return useQuery({
    queryKey: qk.branchReturnsSummary(today, range?.from || null, range?.to || null),
    queryFn: () => apiCall<MonthlyReturnsSummary>(`/api/stock/returns/summary${summaryRangeQuery(range)}`, {}, token),
    enabled: !!token,
    staleTime: LIVE_STALE_TIME,
    placeholderData: keepPreviousData,
  });
}

/**
 * Production → Product Returns → Return Summary: one business month, every
 * branch, consolidated per branch × item × reason. `month` null is the current
 * business month, decided by the server.
 */
export function useProductionReturnMonthSummary(token: string, month: string | null) {
  const today = businessDateStr();
  return useQuery({
    queryKey: qk.productionReturnMonthSummary(month, today),
    queryFn: () =>
      apiCall<ProductionReturnMonthSummary>(
        `/api/production-returns/month-summary${month ? `?month=${encodeURIComponent(month)}` : ''}`,
        {},
        token,
      ),
    enabled: !!token,
    staleTime: LIVE_STALE_TIME,
    placeholderData: keepPreviousData,
  });
}

/**
 * Production's month-to-date returns summary: every branch and an overall total,
 * or one branch when `branchId` is set (the same filter the returns table takes).
 */
export function useProductionReturnsSummary(token: string, branchId: string | null) {
  const today = businessDateStr();
  return useQuery({
    queryKey: qk.productionReturnsSummary(branchId, today),
    queryFn: () =>
      apiCall<MonthlyReturnsSummary>(
        `/api/production-returns/summary${branchId ? `?branchId=${encodeURIComponent(branchId)}` : ''}`,
        {},
        token,
      ),
    enabled: !!token,
    staleTime: LIVE_STALE_TIME,
    placeholderData: keepPreviousData,
  });
}

function invalidateAfterReturnChange(qc: ReturnType<typeof useQueryClient>) {
  qc.invalidateQueries({ queryKey: ['stock'] });
  qc.invalidateQueries({ queryKey: ['productionReturns'] });
  qc.invalidateQueries({ queryKey: ['productionStock'] });
  qc.invalidateQueries({ queryKey: ['productionBranchStock'] });
  qc.invalidateQueries({ queryKey: ['productionOverview'] });
}

export function useReviseBranchReturn(token: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, qty, reason }: { id: string; qty: number; reason?: string }) =>
      apiCall<ProductionReturn>(
        `/api/stock/returns/${id}`,
        { method: 'PUT', body: JSON.stringify({ qty, ...(reason !== undefined ? { reason } : {}) }) },
        token,
      ),
    onSuccess: () => invalidateAfterReturnChange(qc),
  });
}

export function useWithdrawBranchReturn(token: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      apiCall<{ success: boolean }>(`/api/stock/returns/${id}`, { method: 'DELETE' }, token),
    onSuccess: () => invalidateAfterReturnChange(qc),
  });
}

/**
 * Send a return Production handed back ('returned') to them again, unchanged.
 *
 * Shares `invalidateAfterReturnChange` with its neighbours even though it is the
 * one write here that moves NO stock — the units left the branch when the return
 * was raised and the pool has never held them. The extra invalidations are a few
 * refetches of already-correct figures, which is the cheaper mistake: this row
 * has just moved onto Production's queue, and their board and overview counts
 * are genuinely stale.
 */
export function useResubmitBranchReturn(token: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      apiCall<ProductionReturn>(`/api/stock/returns/${id}/resubmit`, { method: 'POST' }, token),
    onSuccess: () => invalidateAfterReturnChange(qc),
  });
}

export function useProductionReturns(
  token: string,
  opts?: {
    page?: number;
    limit?: number;
    from?: string | null;
    to?: string | null;
    branchId?: string | null;
    productId?: string | null;
    status?: string | null;
    search?: string | null;
    sortBy?: 'date' | 'createdAt' | 'branchName' | 'productName' | 'qty' | 'source' | 'reason' | 'status' | null;
    sortDir?: 'asc' | 'desc' | null;
  },
) {
  const limit = opts?.limit ?? 20;
  const offset = ((opts?.page ?? 1) - 1) * limit;
  const key = {
    offset,
    limit,
    from: opts?.from ?? null,
    to: opts?.to ?? null,
    branchId: opts?.branchId ?? null,
    productId: opts?.productId ?? null,
    status: opts?.status ?? null,
    search: opts?.search ?? null,
    sortBy: opts?.sortBy ?? null,
    sortDir: opts?.sortDir ?? null,
  };
  return useQuery({
    queryKey: qk.productionReturns(key),
    queryFn: () => {
      const params = new URLSearchParams({ limit: String(limit), offset: String(offset) });
      if (opts?.from) params.set('from', opts.from);
      if (opts?.to) params.set('to', opts.to);
      if (opts?.branchId) params.set('branchId', opts.branchId);
      if (opts?.productId) params.set('productId', opts.productId);
      if (opts?.status) params.set('status', opts.status);
      if (opts?.search) params.set('search', opts.search);
      if (opts?.sortBy) params.set('sortBy', opts.sortBy);
      if (opts?.sortDir) params.set('sortDir', opts.sortDir);
      return apiCall<{ returns: ProductionReturn[]; total: number }>(
        `/api/production-returns?${params.toString()}`,
        {},
        token,
      );
    },
    enabled: !!token,
    staleTime: LIVE_STALE_TIME,
  });
}

export function useCreateReturn(token: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { branchId: string; productId: string; qty: number; reason: string }) =>
      apiCall('/api/production-returns', { method: 'POST', body: JSON.stringify(body) }, token),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['productionReturns'] });
      qc.invalidateQueries({ queryKey: ['productionOverview'] });
    },
  });
}

export function useReviewReturn(token: string) {
  const qc = useQueryClient();
  return useMutation({
    // `disposition` only with an accept: the goods' condition, which the
    // Production Dashboard's Repaired Stock section reads. Left out, the API
    // records 'saleable', as every accept did before.
    mutationFn: ({ id, status, disposition, dispositionNote }: {
      id: string;
      status: ProductionReturnStatus;
      disposition?: ProductionReturnDisposition;
      dispositionNote?: string;
    }) =>
      apiCall(`/api/production-returns/${id}/review`, { method: 'PUT', body: JSON.stringify({ status, disposition, dispositionNote }) }, token),
    // ['stock'] as well as the Production keys, which the accept-only version did
    // not need. Every outcome now touches a branch balance: accepting a
    // Production-recorded return debits the branch, and rejecting a branch-raised
    // one credits it back. Leaving the branch's Stock page out meant a branch with
    // it open kept reading a figure the review had already changed.
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['stock'] });
      qc.invalidateQueries({ queryKey: ['productionReturns'] });
      qc.invalidateQueries({ queryKey: ['productionStock'] });
      qc.invalidateQueries({ queryKey: ['productionBranchStock'] });
      qc.invalidateQueries({ queryKey: ['productionOverview'] });
    },
  });
}

// ───────────────────────────────────────────────────────────────────────────
// Discounts
//
// Two endpoints, two audiences, exactly as returns are split: a branch reads and
// writes its OWN claims at /api/branch-discounts, and /api/production-discounts
// is Production's board of every branch's — it 403s a branch role outright, so
// the two are not interchangeable however similar the rows look.
//
// EVERY MUTATION HERE INVALIDATES ONLY ['discounts']. That is the whole list, and
// the restraint is deliberate: a discount moves no stock, credits no pool and
// changes no balance, so the sweeping invalidation `invalidateAfterReturnChange`
// performs would be several refetches of figures that cannot have changed. If a
// discount ever starts settling against a ledger, this is the comment that has to
// be revisited first.
// ───────────────────────────────────────────────────────────────────────────

export function useBranchDiscounts(
  token: string,
  opts?: {
    branchId?: string | null;
    days?: number;
    status?: string | null;
    limit?: number;
    offset?: number;
    search?: string | null;
    from?: string | null;
    to?: string | null;
    enabled?: boolean;
    sortBy?: 'date' | 'createdAt' | 'reviewedAt' | 'demandNumber' | 'amount' | 'reason' | 'status' | null;
    sortDir?: 'asc' | 'desc' | null;
  },
) {
  const days = opts?.days ?? 90;
  const offset = opts?.offset ?? 0;
  const key = {
    branchId: opts?.branchId ?? null,
    days,
    status: opts?.status ?? null,
    offset,
    limit: opts?.limit ?? null,
    search: opts?.search ?? null,
    from: opts?.from ?? null,
    to: opts?.to ?? null,
    sortBy: opts?.sortBy ?? null,
    sortDir: opts?.sortDir ?? null,
  };
  return useQuery({
    queryKey: qk.branchDiscounts(key),
    queryFn: () => {
      const params = new URLSearchParams({ days: String(days) });
      // Only an admin may name a branch; the API ignores it for a branch role and
      // reads the JWT instead, so sending it is harmless either way.
      if (opts?.branchId) params.set('branchId', opts.branchId);
      if (opts?.status) params.set('status', opts.status);
      if (opts?.limit) params.set('limit', String(opts.limit));
      if (offset) params.set('offset', String(offset));
      if (opts?.search) params.set('search', opts.search);
      if (opts?.from) params.set('from', opts.from);
      if (opts?.to) params.set('to', opts.to);
      if (opts?.sortBy) params.set('sortBy', opts.sortBy);
      if (opts?.sortDir) params.set('sortDir', opts.sortDir);
      return apiCall<{ discounts: BranchDiscount[]; total: number }>(`/api/branch-discounts?${params.toString()}`, {}, token);
    },
    // `enabled` exists for the New Orders popup, which is mounted on every visit
    // to that page and opened on few of them — an ungated query there would put a
    // request on the busiest branch screen for a popup nobody asked for. The
    // Discounts page passes nothing and fetches straight away, which is the point
    // of being that page.
    enabled: !!token && (opts?.enabled ?? true),
    staleTime: LIVE_STALE_TIME,
  });
}

// ───────────────────────────────────────────────────────────────────────────
// Cash transfers — the branch's side (migration 118).
//
// Same shape as the discount hooks above, and keyed as their own family for the
// same reason: nothing here moves stock. Finance's review hooks live in
// lib/finance.ts under the finance root, so an approval there refreshes the
// ledger, the dashboard and the finance list together.
// ───────────────────────────────────────────────────────────────────────────

export function useBranchCashTransfers(
  token: string,
  opts?: {
    branchId?: string | null;
    days?: number;
    status?: CashTransferStatus | null;
    paymentMethod?: CashTransferMethod | null;
    limit?: number;
    offset?: number;
    search?: string | null;
    from?: string | null;
    to?: string | null;
    enabled?: boolean;
    sortBy?: CashTransferSortKey | null;
    sortDir?: 'asc' | 'desc' | null;
  },
) {
  const days = opts?.days ?? 90;
  const offset = opts?.offset ?? 0;
  const key = {
    branchId: opts?.branchId ?? null,
    days,
    status: opts?.status ?? null,
    paymentMethod: opts?.paymentMethod ?? null,
    offset,
    limit: opts?.limit ?? null,
    search: opts?.search ?? null,
    from: opts?.from ?? null,
    to: opts?.to ?? null,
    sortBy: opts?.sortBy ?? null,
    sortDir: opts?.sortDir ?? null,
  };
  return useQuery({
    queryKey: qk.branchCashTransfers(key),
    queryFn: () => {
      const params = new URLSearchParams({ days: String(days) });
      if (opts?.branchId) params.set('branchId', opts.branchId);
      if (opts?.status) params.set('status', opts.status);
      if (opts?.paymentMethod) params.set('paymentMethod', opts.paymentMethod);
      if (opts?.limit) params.set('limit', String(opts.limit));
      if (offset) params.set('offset', String(offset));
      if (opts?.search) params.set('search', opts.search);
      if (opts?.from) params.set('from', opts.from);
      if (opts?.to) params.set('to', opts.to);
      if (opts?.sortBy) params.set('sortBy', opts.sortBy);
      if (opts?.sortDir) params.set('sortDir', opts.sortDir);
      return apiCall<{ transfers: CashTransfer[]; total: number }>(`/api/cash-transfers?${params.toString()}`, {}, token)
        .then(normalizeCashTransferList);
    },
    // `enabled` exists for the Cash Deposit popup on New Orders, which is
    // mounted on every visit and opened on few — see useBranchDiscounts.
    enabled: !!token && (opts?.enabled ?? true),
    staleTime: LIVE_STALE_TIME,
  });
}

/**
 * The branch's own cash transfers this business month (1st → today): Total
 * Amount per channel and status, and Fuel Charges — summed on the server
 * (GET /api/cash-transfers/monthly-summary), which also decides the branch from
 * the JWT. Follows the table's Date filter (`from`/`to`) and none of its other
 * filters. See `shared/utils/cash-transfer-summary.ts` for what each figure means.
 */
export function useBranchCashTransferSummary(token: string, range?: { from?: string | null; to?: string | null }) {
  const today = businessDateStr();
  return useQuery({
    queryKey: qk.branchCashTransferSummary(today, range?.from || null, range?.to || null),
    queryFn: () => apiCall<MonthlyCashTransferSummary>(`/api/cash-transfers/monthly-summary${summaryRangeQuery(range)}`, {}, token),
    enabled: !!token,
    staleTime: LIVE_STALE_TIME,
    placeholderData: keepPreviousData,
  });
}

/**
 * Record a handover. The photo is uploaded FIRST (PhotoCapture → POST
 * /api/attachments) and only its id travels here — see attachment.schemas.ts.
 * `clientOperationId` becomes the Idempotency-Key, so a double click or a retry
 * after a dropped connection replays the first response rather than booking
 * the same cash twice.
 */
export function useCreateCashTransfer(token: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ clientOperationId, ...body }: CreateCashTransferInput & { clientOperationId: string }) =>
      apiCall<CashTransfer>(
        '/api/cash-transfers',
        {
          method: 'POST',
          headers: { 'Idempotency-Key': clientOperationId },
          body: JSON.stringify(body),
        },
        token,
      ),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['cashTransfers'] }),
  });
}

/**
 * Correct a REJECTED deposit and send the same CT- back to Finance. The branch
 * and the business date are not sent — the server keeps the original ones.
 */
export function useResubmitCashTransfer(token: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, clientOperationId, ...body }: ResubmitCashTransferInput & { id: string; clientOperationId: string }) =>
      apiCall<CashTransfer>(
        `/api/cash-transfers/${id}/resubmit`,
        {
          method: 'POST',
          headers: { 'Idempotency-Key': clientOperationId },
          body: JSON.stringify(body),
        },
        token,
      ),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['cashTransfers'] });
      void qc.invalidateQueries({ queryKey: ['finance', 'history', 'cash_transfer'] });
    },
  });
}

export function useCreateBranchDiscount(token: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { productionOrderId: string; amount: number; reason: string }) =>
      apiCall<BranchDiscount>('/api/branch-discounts', { method: 'POST', body: JSON.stringify(body) }, token),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['discounts'] }),
  });
}

/**
 * Correct a claim that is still open — 'pending' or 'returned'.
 *
 * Both fields are required, unlike `useReviseBranchReturn`'s optional reason: a
 * corrected claim goes back to Production to be read again, and the amount is
 * only reviewable next to the reason for it.
 */
export function useReviseBranchDiscount(token: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, amount, reason }: { id: string; amount: number; reason: string }) =>
      apiCall<BranchDiscount>(
        `/api/branch-discounts/${id}`,
        { method: 'PUT', body: JSON.stringify({ amount, reason }) },
        token,
      ),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['discounts'] }),
  });
}

export function useWithdrawBranchDiscount(token: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      apiCall<{ success: boolean }>(`/api/branch-discounts/${id}`, { method: 'DELETE' }, token),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['discounts'] }),
  });
}

export function useProductionDiscounts(
  token: string,
  opts?: {
    page?: number;
    limit?: number;
    from?: string | null;
    to?: string | null;
    branchId?: string | null;
    status?: string | null;
    search?: string | null;
    sortBy?: 'date' | 'createdAt' | 'branchName' | 'demandNumber' | 'amount' | 'reason' | 'status' | null;
    sortDir?: 'asc' | 'desc' | null;
  },
) {
  const limit = opts?.limit ?? 20;
  const offset = ((opts?.page ?? 1) - 1) * limit;
  const key = {
    offset,
    limit,
    from: opts?.from ?? null,
    to: opts?.to ?? null,
    branchId: opts?.branchId ?? null,
    status: opts?.status ?? null,
    search: opts?.search ?? null,
    sortBy: opts?.sortBy ?? null,
    sortDir: opts?.sortDir ?? null,
  };
  return useQuery({
    queryKey: qk.productionDiscounts(key),
    queryFn: () => {
      const params = new URLSearchParams({ limit: String(limit), offset: String(offset) });
      if (opts?.from) params.set('from', opts.from);
      if (opts?.to) params.set('to', opts.to);
      if (opts?.branchId) params.set('branchId', opts.branchId);
      if (opts?.status) params.set('status', opts.status);
      if (opts?.search) params.set('search', opts.search);
      if (opts?.sortBy) params.set('sortBy', opts.sortBy);
      if (opts?.sortDir) params.set('sortDir', opts.sortDir);
      return apiCall<{ discounts: BranchDiscount[]; total: number }>(
        `/api/production-discounts?${params.toString()}`,
        {},
        token,
      );
    },
    enabled: !!token,
    staleTime: LIVE_STALE_TIME,
  });
}

export function useReviewDiscount(token: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, status, reviewNote }: { id: string; status: BranchDiscountStatus; reviewNote?: string }) =>
      apiCall<BranchDiscount>(
        `/api/production-discounts/${id}/review`,
        { method: 'PUT', body: JSON.stringify({ status, ...(reviewNote ? { reviewNote } : {}) }) },
        token,
      ),
    // Both lists, not just Production's: the branch that raised the claim is very
    // likely looking at it, and the ['discounts'] prefix reaches its copy too.
    onSuccess: () => qc.invalidateQueries({ queryKey: ['discounts'] }),
  });
}

/**
 * Production correcting a pending claim's amount from its Discount Detail popup.
 * The server keeps the branch's own figure (`originalAmount`) and tells the branch.
 */
export function useSetDiscountAmount(token: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, amount }: { id: string; amount: number }) =>
      apiCall<BranchDiscount>(
        `/api/production-discounts/${id}/amount`,
        { method: 'PUT', body: JSON.stringify({ amount }) },
        token,
      ),
    // Both lists and both summaries, as on a review.
    onSuccess: () => qc.invalidateQueries({ queryKey: ['discounts'] }),
  });
}

// ───────────────────────────────────────────────────────────────────────────
// Special Events
//
// Every screen in the module is driven from here. Note that the list, calendar
// and summary endpoints are role-scoped SERVER-side — a branch manager calling
// /api/special-events gets only the events its branch participates in — so these
// hooks are shared across the admin, branch and production pages rather than
// duplicated per role.
// ───────────────────────────────────────────────────────────────────────────

export function useSpecialEvents(
  token: string,
  filters?: { year?: number | null; category?: string | null; status?: string | null },
  opts?: { enabled?: boolean },
) {
  const params = new URLSearchParams();
  if (filters?.year) params.set('year', String(filters.year));
  if (filters?.category) params.set('category', filters.category);
  if (filters?.status) params.set('status', filters.status);
  const qs = params.toString();

  return useQuery({
    queryKey: qk.specialEvents(filters),
    queryFn: () =>
      apiCall<{ events: SpecialEventView[] }>(`/api/special-events${qs ? `?${qs}` : ''}`, {}, token),
    select: (r) => r.events ?? [],
    enabled: !!token && (opts?.enabled ?? true),
  });
}

export function useSpecialEvent(token: string, id: string, opts?: { enabled?: boolean }) {
  return useQuery({
    queryKey: qk.specialEvent(id),
    queryFn: () =>
      apiCall<{ event: SpecialEventView; stages: EventProductionStatusRow[] }>(
        `/api/special-events/${id}`,
        {},
        token,
      ),
    enabled: !!token && !!id && (opts?.enabled ?? true),
  });
}

export function useEventCalendar(token: string, year: number, month: number) {
  return useQuery({
    queryKey: qk.eventCalendar(year, month),
    queryFn: () =>
      apiCall<{ events: SpecialEventView[] }>(
        `/api/special-events/calendar?year=${year}&month=${month}`,
        {},
        token,
      ),
    select: (r) => r.events ?? [],
    enabled: !!token,
  });
}

export function useEventSummary(token: string) {
  return useQuery({
    queryKey: qk.eventSummary(),
    queryFn: () => apiCall<{ summary: EventDashboardSummary }>('/api/special-events/summary', {}, token),
    select: (r) => r.summary,
    enabled: !!token,
  });
}

/**
 * Invalidate everything an event mutation can touch. Broad on purpose: dates,
 * branch assignment and status all feed the list, the calendar, the summary cards
 * and the reminder schedule at once, and a missed invalidation here shows up as a
 * stale countdown rather than an error.
 */
function invalidateEvents(qc: ReturnType<typeof useQueryClient>) {
  qc.invalidateQueries({ queryKey: ['specialEvents'] });
  qc.invalidateQueries({ queryKey: ['specialEvent'] });
  qc.invalidateQueries({ queryKey: ['eventCalendar'] });
  qc.invalidateQueries({ queryKey: ['eventSummary'] });
  qc.invalidateQueries({ queryKey: ['eventNotifications'] });
}

export function useCreateEvent(token: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: Record<string, unknown>) =>
      apiCall<{ event: SpecialEventView }>('/api/special-events', { method: 'POST', body: JSON.stringify(body) }, token),
    onSuccess: () => invalidateEvents(qc),
  });
}

export function useUpdateEvent(token: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...body }: { id: string } & Record<string, unknown>) =>
      apiCall<{ event: SpecialEventView }>(`/api/special-events/${id}`, { method: 'PUT', body: JSON.stringify(body) }, token),
    onSuccess: () => invalidateEvents(qc),
  });
}

export function useConfirmEventDate(token: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, confirmedDate }: { id: string; confirmedDate: string | null }) =>
      apiCall<{ event: SpecialEventView }>(
        `/api/special-events/${id}/confirm-date`,
        { method: 'PATCH', body: JSON.stringify({ confirmedDate }) },
        token,
      ),
    onSuccess: () => invalidateEvents(qc),
  });
}

export function useUpdateEventStatus(token: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, status }: { id: string; status: string }) =>
      apiCall(`/api/special-events/${id}/status`, { method: 'PATCH', body: JSON.stringify({ status }) }, token),
    onSuccess: () => invalidateEvents(qc),
  });
}

export function useDeleteEvent(token: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => apiCall(`/api/special-events/${id}`, { method: 'DELETE' }, token),
    onSuccess: () => invalidateEvents(qc),
  });
}

export function useEventDemands(token: string, eventId: string, opts?: { enabled?: boolean }) {
  return useQuery({
    queryKey: qk.eventDemands(eventId),
    queryFn: () =>
      apiCall<{ demands: EventBranchDemand[] }>(`/api/special-events/${eventId}/demands`, {}, token),
    select: (r) => r.demands ?? [],
    enabled: !!token && !!eventId && (opts?.enabled ?? true),
  });
}

export function useEventConsolidatedDemand(token: string, eventId: string, opts?: { enabled?: boolean }) {
  return useQuery({
    queryKey: qk.eventConsolidatedDemand(eventId),
    queryFn: () =>
      apiCall<{ rows: ConsolidatedDemandRow[]; branchesIncluded: number }>(
        `/api/special-events/${eventId}/demands/consolidated`,
        {},
        token,
      ),
    enabled: !!token && !!eventId && (opts?.enabled ?? true),
  });
}

export function useMyEventDemand(token: string, eventId: string, opts?: { enabled?: boolean }) {
  return useQuery({
    queryKey: qk.eventMyDemand(eventId),
    queryFn: () =>
      apiCall<{ demand: EventBranchDemand | null }>(`/api/special-events/${eventId}/my-demand`, {}, token),
    select: (r) => r.demand,
    enabled: !!token && !!eventId && (opts?.enabled ?? true),
  });
}

function invalidateDemands(qc: ReturnType<typeof useQueryClient>) {
  qc.invalidateQueries({ queryKey: ['eventDemands'] });
  qc.invalidateQueries({ queryKey: ['eventMyDemand'] });
  qc.invalidateQueries({ queryKey: ['eventConsolidatedDemand'] });
  qc.invalidateQueries({ queryKey: ['specialEvents'] });
  qc.invalidateQueries({ queryKey: ['specialEvent'] });
  qc.invalidateQueries({ queryKey: ['eventSummary'] });
}

export function useSaveEventDemand(token: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ eventId, ...body }: { eventId: string } & Record<string, unknown>) =>
      apiCall<{ id: string }>(
        `/api/special-events/${eventId}/demands`,
        { method: 'POST', body: JSON.stringify(body) },
        token,
      ),
    onSuccess: () => invalidateDemands(qc),
  });
}

export function useSubmitEventDemand(token: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ eventId, demandId }: { eventId: string; demandId: string }) =>
      apiCall(`/api/special-events/${eventId}/demands/${demandId}/submit`, { method: 'POST' }, token),
    onSuccess: () => invalidateDemands(qc),
  });
}

export function useReviewEventDemand(token: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ demandId, ...body }: { demandId: string } & Record<string, unknown>) =>
      apiCall(
        `/api/special-events/demands/${demandId}/review`,
        { method: 'PUT', body: JSON.stringify(body) },
        token,
      ),
    onSuccess: () => invalidateDemands(qc),
  });
}

export function useEventProductionStatus(token: string, eventId: string, opts?: { enabled?: boolean }) {
  return useQuery({
    queryKey: qk.eventProductionStatus(eventId),
    queryFn: () =>
      apiCall<{ stages: EventProductionStatusRow[]; readinessPercentage: number }>(
        `/api/special-events/${eventId}/production-status`,
        {},
        token,
      ),
    enabled: !!token && !!eventId && (opts?.enabled ?? true),
  });
}

export function useUpdateEventStage(token: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      eventId,
      stage,
      ...body
    }: { eventId: string; stage: string } & Record<string, unknown>) =>
      apiCall(
        `/api/special-events/${eventId}/production-status/${stage}`,
        { method: 'PUT', body: JSON.stringify(body) },
        token,
      ),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['eventProductionStatus'] });
      qc.invalidateQueries({ queryKey: ['specialEvent'] });
      qc.invalidateQueries({ queryKey: ['specialEvents'] });
      qc.invalidateQueries({ queryKey: ['eventSummary'] });
    },
  });
}

export function useEventNotifications(
  token: string,
  eventId?: string | null,
  status?: string | null,
  opts?: { enabled?: boolean },
) {
  const params = new URLSearchParams();
  if (eventId) params.set('eventId', eventId);
  if (status) params.set('status', status);
  const qs = params.toString();

  return useQuery({
    queryKey: qk.eventNotifications(eventId, status),
    queryFn: () =>
      apiCall<{ notifications: EventNotificationRow[] }>(
        `/api/special-events/notifications${qs ? `?${qs}` : ''}`,
        {},
        token,
      ),
    select: (r) => r.notifications ?? [],
    enabled: !!token && (opts?.enabled ?? true),
  });
}

/**
 * Send every reminder due on or before today.
 *
 * This is the delivery mechanism, not a convenience button: the server's cron
 * schedulers are commented out, so nothing sends until an admin presses this.
 */
export function useDispatchEventNotifications(token: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { onDate?: string; dryRun?: boolean } = {}) =>
      apiCall<EventDispatchResult>(
        '/api/special-events/notifications/dispatch',
        { method: 'POST', body: JSON.stringify(body) },
        token,
      ),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['eventNotifications'] });
      qc.invalidateQueries({ queryKey: ['eventSummary'] });
    },
  });
}

export function useRegenerateEventSchedule(token: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (eventId: string) =>
      apiCall<EventScheduleResult>(`/api/special-events/${eventId}/notifications/regenerate`, { method: 'POST' }, token),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['eventNotifications'] }),
  });
}

/**
 * Recompute Hijri estimates. Must be run once after migration 41 — the seeded
 * catalogue ships with no resolved dates, so until this runs the calendar is empty.
 */
// ───────────────────────────────────────────────────────────────────────────
// Branch Closing
//
// The end-of-day sheet is COMPOSED, not fetched: there is no closing endpoint a
// branch account may call. /api/business-day/close is the admin's once-a-day
// lock, so it is out of reach of a branch manager by design.
//
// What is in reach is the day's own records — orders, expenses and stock, each
// already branch-scoped server-side from the JWT. Reading the three together
// under one key keeps them on one business date; see qk.branchClosing.
// ───────────────────────────────────────────────────────────────────────────

export interface BranchClosingData {
  orders: Order[];
  expenses: Expense[];
  stock: StockRow[];
}

export function useBranchClosing(token: string, businessDate: string) {
  return useQuery({
    queryKey: qk.branchClosing(businessDate),
    queryFn: async (): Promise<BranchClosingData> => {
      const { fromISO, toISO } = businessDayBounds(businessDate);
      const [orders, expenses, stock] = await Promise.all([
        apiCall<{ orders: Order[] }>(
          `/api/orders?from=${encodeURIComponent(fromISO)}&to=${encodeURIComponent(toISO)}`,
          {},
          token,
        ),
        // The expenses endpoint always returns the last 7 business days and takes
        // no date parameter, so the day is picked out here. A date older than
        // that window comes back empty — the page says so rather than showing a
        // confident zero.
        apiCall<{ expenses: Expense[] }>('/api/expenses', {}, token),
        // activityOnly: the sheet lists a product only when one of Opening /
        // Received / Sold / Returned / Balance is non-zero. The API applies the
        // rule, so the totals below, the printed sheet and the row count are all
        // read off the same filtered set and a large catalogue is never
        // downloaded just to be hidden.
        apiCall<{ rows: StockRow[] }>(`/api/stock?date=${businessDate}&activityOnly=1`, {}, token),
      ]);
      return {
        orders: orders.orders ?? [],
        expenses: (expenses.expenses ?? []).filter((e) => e.date === businessDate),
        stock: stock.rows ?? [],
      };
    },
    enabled: !!token && !!businessDate,
    staleTime: LIVE_STALE_TIME,
  });
}

// ───────────────────────────────────────────────────────────────────────────
// Daily Sale Record
//
// The one place in this file where NOTHING is composed on the client. Branch
// Closing above builds its sheet from three endpoints; this feature has its own
// API that aggregates in Postgres and returns the finished figures, so these
// hooks only pass a window along and hand the answer back.
//
// Every mutation invalidates the whole ['dailySale'] prefix. That is broader
// than the sweeping invalidation `useCreateBranchDiscount` deliberately avoids,
// and for the opposite reason: a manual feed moves the row, the record detail,
// the summary cards and the audit history at once, so anything narrower would
// leave one of the four showing the figure that was there before somebody
// counted the drawer.
// ───────────────────────────────────────────────────────────────────────────

export function useDailySaleRecords(
  token: string,
  opts: { from: string; to: string; branchId?: string | null; enabled?: boolean },
) {
  return useQuery({
    queryKey: qk.dailySaleRecords(opts),
    queryFn: () => {
      const params = new URLSearchParams({ from: opts.from, to: opts.to });
      // Only an admin may name a branch; the API discards it for a branch role
      // and reads the JWT instead, so sending it is harmless either way.
      if (opts.branchId) params.set('branchId', opts.branchId);
      return apiCall<DailySaleRecordList>(`/api/daily-sale-records?${params.toString()}`, {}, token);
    },
    // `enabled` is how the page declines to ask for a window the API will refuse:
    // the range cap is a 400, and firing it anyway would put a red toast under a
    // card that already explains what to do about it.
    enabled: !!token && !!opts.from && !!opts.to && (opts.enabled ?? true),
    // Intraday money, like the other reconciliation reads: a sale rung up while
    // somebody is counting has to be in the figure they are counting against.
    staleTime: LIVE_STALE_TIME,
  });
}

/**
 * One record in full — figures, history, locks and the branch's print header.
 *
 * `enabled` is gated on the id because the View, History, Amend and Print
 * surfaces are all mounted from the table and opened on few of its rows. An
 * ungated query would put a request on the page for every popup nobody asked
 * for — the same restraint `useBranchDiscounts` applies to its New Orders popup.
 */
export function useDailySaleRecord(token: string, id: string | null) {
  return useQuery({
    queryKey: qk.dailySaleRecord(id ?? 'none'),
    queryFn: () => apiCall<DailySaleRecordDetail>(`/api/daily-sale-records/${id}`, {}, token),
    enabled: !!token && !!id,
    staleTime: LIVE_STALE_TIME,
  });
}

/**
 * Which payment methods this branch may key by hand. Read by the Manual Feed form.
 *
 * A branch account sends no `branchId` — the API reads its JWT. An admin MUST
 * name one, because they have no branch of their own and the endpoint answers
 * 400 rather than handing back some arbitrary branch's configuration; that is
 * what `enabled` is for, and why it is a caller's decision rather than something
 * inferred from `branchId` being absent.
 */
export function useDailySaleLocks(
  token: string,
  branchId?: string | null,
  opts?: { enabled?: boolean },
) {
  return useQuery({
    queryKey: qk.dailySaleLocks(branchId ?? null),
    queryFn: () => {
      const params = new URLSearchParams();
      if (branchId) params.set('branchId', branchId);
      const qs = params.toString();
      return apiCall<{ locks: PaymentMethodLock[] }>(
        `/api/daily-sale-records/locks${qs ? `?${qs}` : ''}`,
        {},
        token,
      );
    },
    select: (r) => r.locks ?? [],
    enabled: !!token && (opts?.enabled ?? true),
    // Configuration, not money — the 60s default is right, and refetching a lock
    // state every 15 seconds would be traffic for a value that changes monthly.
  });
}

/**
 * A branch's whole audit trail, including the lock changes that belong to no one
 * record.
 *
 * Separate from `useDailySaleRecord`'s history because a `method_locked` entry
 * carries no `record_id` — without this hook, "Admin unlocked Cash" would be
 * written to the audit table and visible on no screen.
 */
export function useDailySaleAudit(
  token: string,
  opts?: { branchId?: string | null; days?: number; enabled?: boolean },
) {
  const days = opts?.days ?? 30;
  return useQuery({
    queryKey: qk.dailySaleAudit(opts?.branchId ?? null, days),
    queryFn: () => {
      const params = new URLSearchParams({ days: String(days) });
      if (opts?.branchId) params.set('branchId', opts.branchId);
      return apiCall<{ audits: DailySaleAudit[] }>(
        `/api/daily-sale-records/audit?${params.toString()}`,
        {},
        token,
      );
    },
    select: (r) => r.audits ?? [],
    enabled: !!token && (opts?.enabled ?? true),
  });
}

/**
 * Drop everything a Daily Sale Record write can have changed.
 *
 * The record's own keys, and Finance's Daily Closing view of the same records —
 * a second cache entry over the same rows, which a super admin can have open in
 * the same session. Without the second line it would go on showing the figures
 * from before the write until its own timer came round.
 */
function invalidateDailySale(qc: QueryClient) {
  void qc.invalidateQueries({ queryKey: qk.financeDailySalesRoot() });
  return qc.invalidateQueries({ queryKey: ['dailySale'] });
}

/**
 * Create or refresh one day's record.
 *
 * Safe to call repeatedly and safe to double-click: the unique key on
 * (branch_id, business_date) plus ON CONFLICT in `ensure_daily_sale_record` is
 * what makes concurrent callers converge on one record rather than race to
 * insert a second. No client-side guard is needed and none should be added — a
 * disabled button is not duplicate protection.
 */
export function useGenerateDailySaleRecord(token: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { businessDate: string; branchId?: string }) =>
      apiCall<DailySaleRecordDetail>(
        '/api/daily-sale-records/generate',
        { method: 'POST', body: JSON.stringify(body) },
        token,
      ),
    onSuccess: () => invalidateDailySale(qc),
  });
}

/**
 * Record what was physically counted.
 *
 * Addressed by branch + business date rather than by record id, because the
 * record may not exist yet — the API generates it, refreshes the auto figures,
 * checks the lock and writes the count in one transaction. An omitted method
 * leaves its stored count alone, so a partial count is one call per figure.
 */
export function useFeedDailySale(token: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: {
      businessDate: string;
      branchId?: string;
      cash?: number;
      easypaisa?: number;
      bank?: number;
    }) =>
      apiCall<DailySaleRecordDetail>(
        '/api/daily-sale-records/manual-feed',
        { method: 'PUT', body: JSON.stringify(body) },
        token,
      ),
    onSuccess: () => invalidateDailySale(qc),
  });
}

/**
 * Lock or unlock a record. (Verify is not here: fed records are verified
 * automatically at 12:30 AM by the API.)
 *
 * One hook for both because they are one endpoint family with one
 * invalidation; which of them the current user may actually call is decided by
 * the API (`requireRole` plus the SQL status machine), and the buttons that do
 * not apply simply do not render.
 */
export function useDecideDailySale(token: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, action, reason }: { id: string; action: 'lock' | 'unlock'; reason?: string }) =>
      apiCall<DailySaleRecordDetail>(
        `/api/daily-sale-records/${id}/${action}`,
        { method: 'PUT', body: JSON.stringify(reason ? { reason } : {}) },
        token,
      ),
    onSuccess: () => invalidateDailySale(qc),
  });
}

/** Admin corrects a signed-off figure. Only a counted figure is amendable (§16). */
export function useAmendDailySale(token: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, field, amount, reason }: { id: string } & AmendDailySaleRecordInput) =>
      apiCall<DailySaleRecordDetail>(
        `/api/daily-sale-records/${id}/amend`,
        { method: 'PUT', body: JSON.stringify({ field, amount, reason }) },
        token,
      ),
    onSuccess: () => invalidateDailySale(qc),
  });
}

/** Admin sets one payment method's lock for one branch (§11, §12). */
export function useSetPaymentMethodLock(token: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: SetPaymentMethodLockInput) =>
      apiCall<{ locks: PaymentMethodLock[] }>(
        '/api/daily-sale-records/locks',
        { method: 'PUT', body: JSON.stringify(body) },
        token,
      ),
    onSuccess: () => invalidateDailySale(qc),
  });
}

// ─── Database backups (Admin → Database Backup) ──────────────────────────────
// Super admin only; every endpoint 403s otherwise. Status is polled while a run
// is in progress so a manual backup started from the screen is seen finishing.

export function useBackupStatus(token: string) {
  return useQuery({
    queryKey: qk.backupStatus(),
    queryFn: () => apiCall<BackupStatusResponse>('/api/admin/backups/status', {}, token),
    enabled: !!token,
    staleTime: LIVE_STALE_TIME,
    refetchInterval: (q) => (q.state.data?.running.length ? 10_000 : false),
  });
}

export function useBackupHistory(token: string, params: { page: number; pageSize: number; type?: BackupType }) {
  const qs = new URLSearchParams({ page: String(params.page), pageSize: String(params.pageSize), ...(params.type ? { type: params.type } : {}) });
  return useQuery({
    queryKey: qk.backupHistory(params),
    queryFn: () => apiCall<BackupHistoryResponse>(`/api/admin/backups/history?${qs}`, {}, token),
    enabled: !!token,
    staleTime: LIVE_STALE_TIME,
    placeholderData: (prev) => prev,
  });
}

export function useLatestRestoreTest(token: string) {
  return useQuery({
    queryKey: qk.backupRestoreTest(),
    queryFn: () => apiCall<{ restoreTest: BackupRestoreTest | null }>('/api/admin/backups/restore-tests/latest', {}, token),
    enabled: !!token,
  });
}

export function useVerifyBackup(token: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => apiCall<BackupVerifyResult>(`/api/admin/backups/${id}/verify`, { method: 'POST' }, token),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['backups'] }),
  });
}

/** Starts a backup (202) — only ever CREATES; nothing on the screen can delete. */
export function useRunBackup(token: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { type: BackupType; force?: boolean }) =>
      apiCall<BackupRunResponse>('/api/admin/backups/run', { method: 'POST', body: JSON.stringify(v) }, token),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['backups'] }),
  });
}

/** A five-minute presigned link, issued on demand and logged by the API. Never cached. */
export function useBackupDownloadUrl(token: string) {
  return useMutation({
    mutationFn: (v: { id: string; file: 'main' | 'auth' }) =>
      apiCall<BackupDownloadUrlResponse>(`/api/admin/backups/${v.id}/download-url?file=${v.file}`, {}, token),
  });
}
