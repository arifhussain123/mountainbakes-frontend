'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { useSettings } from '@/hooks/useSettings';
import { apiCall } from '@/utils/api';
import { useQueryClient } from '@tanstack/react-query';
import { useProducts, useProductionStock } from '@/lib/queries';
import {
  CreateProductionSaleSchema,
  type FilterConfig,
  type Order,
  type Branch,
  type StockRow,
  businessDateStr,
  businessDayBounds,
  karachiDateStr,
  karachiTimeStr,
} from '@mb/shared';
import { useSearchParams } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { BANNER_MAIN_BUTTON, PageBanner } from '@/components/shared/PageBanner';
import { KeyFigures, Panel } from '@/components/dashboard/branch-v2/parts';
import { barPct, share } from '@/components/dashboard/branch-v2/model';
import { Skeleton } from '@/components/ui/skeleton';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Separator } from '@/components/ui/separator';
import { GenericDataTable } from '@/components/data-engine';
import { useInvalidateResource } from '@/lib/data-engine/useResource';
import { useListQueryState } from '@/lib/data-engine/useListQueryState';
import { ExpandableText } from '@/components/shared/ExpandableText';
import { Fab } from '@/components/shared/Fab';
import { PrintButton } from '@/components/shared/PrintButton';
import { PopPrintButton } from '@/components/print/PopPrintButton';
import { printSaleReceipt } from '@/lib/print/systemPrinter';
import { useCachedLogo } from '@/lib/print/logoCache';
import { useDocumentPrint } from '@/hooks/useDocumentPrint';
import { cn } from '@/lib/utils';
import { SaleForm } from './SaleForm';
import { SalePhoneTable } from './SalePhoneTable';
import { GeofenceGate } from '@/components/geofence/GeofenceGate';
import { InvoiceView, type InvoiceData } from './InvoiceView';
import { PrintPortal } from '@/components/shared/PrintPortal';
import { Eye, Plus } from 'lucide-react';
import { createColumnHelper } from '@tanstack/react-table';
import {
  PAYMENT_METHODS,
  PAYMENT_METHOD_LABELS,
  PRODUCTION_SALE_PAYMENT_METHODS,
  UNPAID_PAYMENT_METHOD,
} from '@/utils/constants';

import type { SaleReceiptDoc } from '@/lib/print/receipt/types';

const col = createColumnHelper<Order>();
// Matches `paymentFilters` below — the only filter the sales table offers.
const PAYMENT_FILTER_KEYS = ['paymentMethod'] as const;

/**
 * An invoice as the thermal receipt document.
 *
 * Every figure is taken from the saved sale and none is recomputed: `subtotal` on
 * `InvoiceData` is already the GROSS (see `orderToInvoice`), `discountTotal` and
 * `grandTotal` are the stored ones, and the receipt formatter refuses to print if
 * they do not reconcile. Doing the arithmetic again here is how a printed total
 * comes to differ from the record by a rupee, which is an argument at the counter
 * that nobody can settle.
 *
 * The payment method is humanised here rather than in the formatter, because
 * `PAYMENT_METHOD_LABELS` is where this app's method vocabulary lives — including
 * the legacy values still sitting on old orders — and the printing layer should
 * not grow a second copy of it.
 */
function invoiceToReceipt(
  inv: InvoiceData,
  opts: { branchName?: string | null; companyName?: string | null; currencySymbol: string; logo?: string | null },
): SaleReceiptDoc {
  const created = new Date(inv.createdAt);
  return {
    saleId: inv.orderNumber,
    logo: opts.logo ?? null,
    dateText: karachiDateStr(created),
    timeText: karachiTimeStr(created),
    customerName: inv.customerName,
    customerPhone: inv.customerPhone,
    branchName: opts.branchName ?? null,
    companyName: opts.companyName ?? null,
    currencySymbol: opts.currencySymbol,
    items: inv.items.map((it) => ({
      productName: it.productName,
      qty: it.qty,
      unitPrice: it.unitPrice,
      lineTotal: it.lineTotal,
    })),
    grossTotal: inv.subtotal,
    discountTotal: inv.discountTotal,
    taxAmount: inv.taxAmount,
    grandTotal: inv.grandTotal,
    paymentMethodLabel: PAYMENT_METHOD_LABELS[inv.paymentMethod] ?? inv.paymentMethod,
    ...(inv.paymentMethod === 'cash' && inv.receivedCash != null
      ? { receivedCash: inv.receivedCash, cashReturned: inv.cashReturned ?? 0 }
      : {}),
  };
}

/** Map a stored order to the invoice shape. `subtotal` is the gross (Σ qty×rate). */
function orderToInvoice(o: Order): InvoiceData {
  return {
    orderNumber: o.orderNumber,
    customerName: o.customerName,
    customerPhone: o.customerPhone,
    items: o.items.map((it) => ({
      productName: it.productName,
      qty: it.qty,
      unitPrice: it.unitPrice,
      discount: it.discount,
      lineTotal: it.lineTotal,
    })),
    subtotal: o.subtotal + o.discountTotal,
    discountTotal: o.discountTotal,
    taxAmount: o.taxAmount,
    grandTotal: o.grandTotal,
    paymentMethod: o.paymentMethod,
    createdAt: o.createdAt,
    ...(o.paymentMethod === 'cash' && o.receivedCash != null
      ? { receivedCash: o.receivedCash, cashReturned: o.cashReturned ?? 0 }
      : {}),
  };
}

/**
 * The counter/POS screen, shared by two dashboards.
 *
 * - `mode="branch"` (default) — a branch manager sells their own branch's stock.
 *   `branchId` comes from their session claim.
 * - `mode="production"` — the production counter sells out of the **central pool**.
 *   There is no branch to choose: availability is read from Production Stock, the
 *   sale posts to /api/orders/production-sale (which moves the pool and leaves
 *   every branch's stock alone), and the server pins the order to the Production
 *   sentinel branch. This mode also offers the unpaid 'staff' payment method.
 */
export function SalesPage({ mode = 'branch' }: { mode?: 'branch' | 'production' }) {
  const { token, user } = useAuth();
  const { settings } = useSettings();
  const qc = useQueryClient();
  const invalidateResource = useInvalidateResource();
  const isProduction = mode === 'production';
  const [branch, setBranch] = useState<Branch | null>(null);
  const [sales, setSales] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  // `?new=1`: the Dashboard's New sale button opens the form straight away.
  const searchParams = useSearchParams();
  const [showForm, setShowForm] = useState(searchParams.get('new') === '1');
  const [invoice, setInvoice] = useState<InvoiceData | null>(null);
  const [invoiceOpen, setInvoiceOpen] = useState(false);
  const [viewOrder, setViewOrder] = useState<Order | null>(null);
  const [stockById, setStockById] = useState<Record<string, number>>({});
  const [stockLoaded, setStockLoaded] = useState(false);
  const [stockError, setStockError] = useState(false);
  // Which business day the records below show. Defaults to the one in progress;
  // this is a *business* date, so a sale rung at 00:30 stays on the previous day
  // rather than jumping to the calendar date the clock says.
  const [date, setDate] = useState(businessDateStr());

  const today = businessDateStr();
  const isToday = date === today;

  const cur = settings?.currencySymbol || 'Rs.';

  // The A4 invoice DOM exists only while the browser dialog is open.
  const { printing: documentPrinting, print: printViaBrowser } = useDocumentPrint();
  // Inlined once per session so the receipt can carry it without a fetch.
  const logo = useCachedLogo(settings?.logoUrl);

  // A price change — from this browser or another device — refreshes the product
  // list backing the New Sale form, so the cashier never quotes a stale rate.
  // isActive:true → qk.products(true). Must NOT be the unfiltered key, or inactive
  // products would appear in the POS picker. `?? []` preserves the previous
  // behaviour of rendering an empty combobox rather than crashing on a load failure.
  // `sellable`: the catalogue plus any Special Order items this branch holds in
  // stock — the only screen that lists them.
  const productsQ = useProducts(token, { isActive: true, sellable: true });
  const products = productsQ.data ?? [];

  // Only the branch flavour has a branch. Production sales carry no branch the user
  // can see or choose — the server pins them to its own sentinel row.
  const branchId = user?.branchId ?? '';
  const canSell = isProduction || !!branchId;

  // Production availability comes from the central pool, which is what a
  // production sale actually deducts — reading /api/stock here would show branch
  // balances the sale never touches, and the two would disagree on every 409.
  // Keyed without a date so it shares a cache entry with the Production Stock page.
  const poolQ = useProductionStock(token, null, { enabled: isProduction });

  // Current available balance per product (derived stock). Refreshed on open, on a
  // short poll while the form is open, and after every sale — so validation stays live.
  const loadBranchStock = useCallback(() => {
    if (!token) return;
    apiCall<{ rows: StockRow[] }>('/api/stock', {}, token)
      .then((r) => {
        const m: Record<string, number> = {};
        for (const row of r.rows ?? []) m[row.productId] = row.balance;
        setStockById(m);
        setStockLoaded(true);
        setStockError(false);
      })
      .catch(() => {
        // Couldn't verify stock — fall back to server-side enforcement (don't block the UI).
        setStockLoaded(true);
        setStockError(true);
      });
  }, [token]);

  // refetch (not poolQ) is the dependency: React Query keeps it stable, whereas the
  // query object is a new identity every render and would make this callback churn.
  const refetchPool = poolQ.refetch;
  const loadStock = useCallback(() => {
    if (isProduction) void refetchPool();
    else loadBranchStock();
  }, [isProduction, refetchPool, loadBranchStock]);

  /**
   * One shape for SaleForm regardless of which ledger backs it.
   *
   * `available`, NOT the raw `balance`. What the counter may sell is what the pool
   * holds LESS what branches have already been promised: goods sitting on the
   * shelf against an unverified demand are spoken for, and selling them leaves a
   * branch short with nothing having said so at the till.
   *
   * This is the same figure the server blocks on (migration 90 —
   * `balance − outstanding demand`), so the form and a 409 cannot disagree. A
   * product missing from the response has no movement and no claim, and correctly
   * reads 0.
   */
  const poolStockById = useMemo(() => {
    const m: Record<string, number> = {};
    for (const row of poolQ.data ?? []) m[row.productId] = row.available;
    return m;
  }, [poolQ.data]);

  const effectiveStock = isProduction
    ? { stockById: poolStockById, stockLoaded: !poolQ.isLoading, stockError: poolQ.isError }
    : { stockById, stockLoaded, stockError };

  // Branch mode only: the branch record supplies the invoice header. Production
  // receipts fall back to the company details in settings, since the sentinel
  // branch is an accounting device rather than a place with an address.
  useEffect(() => {
    if (!token || isProduction || !branchId) return;
    let cancelled = false;
    apiCall<{ branch: Branch }>(`/api/branches/${branchId}`, {}, token)
      .then((r) => { if (!cancelled) setBranch(r.branch); })
      .catch(() => { if (!cancelled) setBranch(null); });
    loadBranchStock();
    return () => { cancelled = true; };
  }, [token, branchId, isProduction, loadBranchStock]);

  function loadSales() {
    if (!token) return;
    setLoading(true);
    // Both ends of the window, not just `from` — a past date must not drag in
    // every sale since. The bounds run 02:00 → next-day 01:59:59.999 Karachi,
    // which is what makes a late-night sale count against the right day.
    const { fromISO, toISO } = businessDayBounds(date);
    const range = `from=${encodeURIComponent(fromISO)}&to=${encodeURIComponent(toISO)}`;
    // The production counter has its own list endpoint. The generic one is no use
    // here: it caps production users to active statuses (a delivered sale would
    // 403), and the scoping is a sentinel branch the client never learns.
    const url = isProduction
      ? `/api/orders/production-sales?${range}`
      : `/api/orders?status=delivered&${range}`;
    apiCall<{ orders: Order[] }>(url, {}, token)
      .then((r) => setSales(r.orders ?? []))
      .catch(() => setSales([]))
      .finally(() => setLoading(false));
  }
  useEffect(loadSales, [token, date, isProduction]);

  /*
   * "Save & Print" used to call `window.print()` on a timer here, which is what
   * put Chrome's preview — and, on a device pinned to an 80mm roll, its "Print
   * preview failed" — in front of the counter after every sale.
   *
   * It now goes straight to the POS printer instead. The receipt dialog opens
   * with `autoPrint` on its Print button (see below), so the press the cashier
   * already made on the sale form is the only press there is, and the state,
   * duplicate guards and failure panel are the same ones a manual press gets.
   *
   * `autoPrintInvoice` distinguishes a fresh sale from a reprint: reopening an
   * old receipt from the table must show it, not fire a copy at the printer.
   */
  const [autoPrintInvoice, setAutoPrintInvoice] = useState(false);

  function handleSaved(inv: InvoiceData, shouldPrint: boolean) {
    setShowForm(false);
    /*
     * The Daily Sales section on both dashboards is a cached read of an aggregate
     * this sale just changed. Dropping the whole 'salesAnalytics' prefix — every
     * branch, window, ranking depth and comparison setting — is right rather than
     * lazy: the sale lands in today's column, and today is inside the 7-day,
     * 30-day, month AND custom windows a manager may have left open, so
     * invalidating one key would leave the rest showing a figure quietly short by
     * this sale.
     *
     * The 1-second refresh tick would reach it on its own; this makes the graph
     * agree with the table the sale was just added to in the same frame rather
     * than up to two seconds later.
     */
    qc.invalidateQueries({ queryKey: ['salesAnalytics'] });
    // The table below is on the Data Engine now — its own cache, separate from
    // the full-day fetch that feeds the Daily Summary — so a fresh sale needs
    // its own invalidation to show up without a manual refresh.
    void invalidateResource('sales');
    // A new sale always books against the business day in progress, so snap the
    // filter back to it — otherwise the cashier rings up a sale while browsing an
    // older date and the table appears not to have recorded it. Re-read the date
    // rather than using the render-time value: a page left open across 02:00 has
    // a stale one. Changing it reloads via the effect; only reload directly when
    // the view is already on today, or the fetch would fire twice.
    const current = businessDateStr();
    if (date === current) loadSales();
    else setDate(current);
    loadStock(); // reflect the just-deducted balances
    if (shouldPrint) {
      setInvoice(inv);
      // POP Print is always available — the receipt goes to this computer's
      // default printer — so Save & Print fires it as soon as the invoice opens.
      setAutoPrintInvoice(true);
      setInvoiceOpen(true);
    }
  }

  // Re-open the original invoice for printing. Read-only — no new sale, no stock change.
  function handleReprint(o: Order) {
    setInvoice(orderToInvoice(o));
    // A reprint is a deliberate act with its own press. Firing automatically here
    // would put a receipt on the roll every time someone opened one to look at it.
    setAutoPrintInvoice(false);
    setInvoiceOpen(true);
  }

  // Which methods this flavour of the page can produce. Production adds the unpaid
  // 'staff' method; the branch list is unchanged.
  const methods = isProduction ? PRODUCTION_SALE_PAYMENT_METHODS : PAYMENT_METHODS;

  // Daily summary by payment method.
  //
  // `total` is money actually taken, so staff sales are summed separately and left
  // out of it — they moved goods but collected nothing. Same rule the server applies
  // to reports and the daily closing, so the two never disagree.
  const summary = useMemo(() => {
    const totals: Record<string, number> = {};
    // Gross is listed BEFORE any discount — the plain qty x rate of what was
    // rung up. Net (`totals`) is what was actually charged. They differ by the
    // discount given, and both are worth seeing: the gap is the giveaway.
    const grossTotals: Record<string, number> = {};
    for (const m of methods) { totals[m] = 0; grossTotals[m] = 0; }
    let total = 0;
    let staff = 0;
    let gross = 0;
    let discount = 0;
    for (const s of sales) {
      // Summed off the line items rather than from subtotal, because subtotal is
      // already net of the discount — it cannot answer "at list price, what did
      // this ring up to".
      const saleGross = (s.items ?? []).reduce(
        (sum, i) => sum + (Number(i.unitPrice) || 0) * (Number(i.qty) || 0),
        0,
      );
      totals[s.paymentMethod] = (totals[s.paymentMethod] ?? 0) + s.grandTotal;
      grossTotals[s.paymentMethod] = (grossTotals[s.paymentMethod] ?? 0) + saleGross;
      if (s.paymentMethod === UNPAID_PAYMENT_METHOD) {
        staff += s.grandTotal;
      } else {
        // Staff is excluded from all three headline figures for one reason: no
        // money was taken. Keeping gross and discount on the same footing as
        // `total` is what lets the three be read against each other.
        total += s.grandTotal;
        gross += saleGross;
        discount += Number(s.discountTotal) || 0;
      }
    }
    return { totals, grossTotals, total, staff, gross, discount };
  }, [sales, methods]);

  // Units that left the counter today, folded per product across every sale.
  //
  // UNLIKE the money above, this counts staff sales too. Their value is kept out
  // of takings because nothing was collected, but the goods still went out the
  // door — and "how much of each item did we move" is the question this answers.
  // Folding by productId rather than by name also merges the case where one sale
  // carries the same product on two lines.
  // A busy day runs to 30+ distinct products; at two columns on a phone that
  // would bury the sales table under the summary. Collapsed past this many, with
  // the count on the toggle so nothing is hidden silently.
  const ITEMS_COLLAPSED = 12;
  // Left alone when the date changes: an expanded list is a preference, and
  // re-collapsing it under someone stepping through days is the wrong default.
  const [showAllItems, setShowAllItems] = useState(false);

  const itemsSold = useMemo(() => {
    const byProduct = new Map<string, { productId: string; name: string; qty: number }>();
    let totalQty = 0;
    for (const sale of sales) {
      for (const item of sale.items ?? []) {
        const qty = Number(item.qty) || 0;
        if (!qty) continue;
        // A Special Order line has the branch's Product ID instead of a catalogue one.
        const key = item.productId || item.branchProductCode || item.productName;
        const cur = byProduct.get(key) ?? { productId: key, name: item.productName, qty: 0 };
        cur.qty += qty;
        byProduct.set(key, cur);
        totalQty += qty;
      }
    }
    // In the order the sales arrived — no automatic sort (tables sort only when
    // a header is clicked).
    const rows = [...byProduct.values()];
    return { rows, totalQty };
  }, [sales]);

  // Payment options mirror `methods` — production adds the unpaid 'staff'
  // method, so the filter must not offer a value the resource can't have.
  const paymentFilters = useMemo<FilterConfig[]>(
    () => [
      {
        key: 'paymentMethod',
        label: 'Payment',
        type: 'select',
        placeholder: 'All methods',
        options: methods.map((m) => ({ value: m, label: PAYMENT_METHOD_LABELS[m] ?? m })),
      },
    ],
    [methods],
  );

  // The table's list state lives here rather than inside the table, so the
  // Daily Summary tiles can drive the same Payment filter the filter bar does.
  const list = useListQueryState({
    syncUrl: true,
    namespace: isProduction ? 'production-sales' : 'branch-sales',
    filterKeys: PAYMENT_FILTER_KEYS,
  });
  const activeMethod = list.getFilter('paymentMethod', 'eq')?.value;
  // Pressing the tile that is already active clears it again, like choosing
  // "All methods" in the filter.
  const toggleMethodFilter = (m: string) => {
    if (activeMethod === m) list.clearFilter('paymentMethod', 'eq');
    else list.setFilter('paymentMethod', 'eq', m);
  };

  // A page number belongs to one day's result set. `key={date}` used to reset
  // it by remounting the table; with the state owned here, reset it directly.
  const setPage = list.setPage;
  const prevDate = useRef(date);
  useEffect(() => {
    if (prevDate.current === date) return;
    prevDate.current = date;
    setPage(1);
  }, [date, setPage]);

  const columns = [
    col.accessor('orderNumber', { header: 'ID', cell: (i) => (
      <span className="font-mono text-xs text-muted-foreground">
        {i.getValue()}
        {i.row.original.specialOrder && <span className="block font-sans text-[11px] font-medium text-primary">Special Order · Verified</span>}
      </span>
    ) }),
    col.accessor('createdAt', { header: 'Time', cell: (i) => <span className="text-sm">{i.getValue() ? karachiTimeStr(new Date(i.getValue())) : ''}</span> }),
    col.accessor('customerName', {
      header: 'Customer',
      cell: (i) => (
        <div>
          <p className="font-medium">{i.getValue()}</p>
          {i.row.original.customerPhone && <p className="text-xs text-muted-foreground">{i.row.original.customerPhone}</p>}
        </div>
      ),
    }),
    // Accessed as the joined NAMES, not as `items`. The search box is a global
    // filter, and TanStack's default `getColumnCanGlobalFilter` admits a column
    // only if its value is a string or a number — an array of item objects is
    // neither, so this column was silently skipped and typing a product name
    // matched nothing, with the Products column visible the whole time. Returning
    // the string both fixes the search and is what the cell wanted anyway.
    col.accessor((o) => o.items.map((it) => it.productName).join(', '), {
      id: 'items',
      header: 'Products',
      // A client-side join of item names, not a registered/sortable field.
      enableSorting: false,
      cell: (i) => {
        const names = i.getValue();
        return (
          // Full list on hover: the cell truncates at 40 characters and a sale of
          // six products is past that, so the tooltip is the only complete copy.
          <span className="text-sm" title={names}>
            {names.length > 40 ? names.slice(0, 40) + '…' : names}
          </span>
        );
      },
    }),
    col.display({ id: 'qty', header: 'Qty', cell: ({ row }) => <span>{row.original.items.reduce((s, it) => s + it.qty, 0)}</span> }),
    // Amount is branch-only. The production counter's rows mix paid and unpaid
    // sales, so a per-row figure invites reading the column as takings; the money
    // lives in the Daily Summary below, which keeps staff out of the total.
    ...(isProduction
      ? []
      : [col.accessor('grandTotal', { header: 'Amount', cell: (i) => <span className="font-semibold">{cur}{i.getValue()?.toLocaleString()}</span> })]),
    // Matches OrdersPage: not a sortable field for this resource.
    col.accessor('paymentMethod', { header: 'Payment', enableSorting: false, cell: (i) => <span>{PAYMENT_METHOD_LABELS[i.getValue()] ?? i.getValue()}</span> }),
    // Shown on both surfaces. For a production staff sale the comment is unpaid
    // goods' whole audit trail; on a branch row it is the only record of why a
    // sale looks the way it does — leaving either to the View dialog hides it.
    col.accessor('notes', {
      header: 'Comment',
      cell: (i) => {
        const isUnpaidSale = i.row.original.paymentMethod === UNPAID_PAYMENT_METHOD;
        return (
          <ExpandableText
            text={i.getValue()}
            lines={2}
            className={cn('text-sm', isUnpaidSale ? 'font-medium' : 'text-muted-foreground')}
          />
        );
      },
    }),
    col.display({
      id: 'actions',
      header: 'Actions',
      cell: ({ row }) => (
        <Button variant="ghost" size="sm" className="h-8" title="View" aria-label="View sale" onClick={() => setViewOrder(row.original)}>
          <Eye className="h-4 w-4 mr-1.5" /> View
        </Button>
      ),
    }),
  ];

  return (
    <div className="space-y-6">
      <PageBanner
        title="Sales"
        note={`${isToday ? 'Today’s sales' : `Sales on ${date}`} · ${sales.length} recorded`}
        actions={
          // Mobile takes this as the FAB below instead.
          <Button className={cn('hidden md:inline-flex', BANNER_MAIN_BUTTON)} disabled={!canSell} onClick={() => setShowForm(true)}>
            <Plus aria-hidden /> New Sale
          </Button>
        }
      />

      <div className="flex items-end gap-2">
          <div className="flex-1 space-y-1 sm:flex-none">
            <label htmlFor="sales-date" className="block text-xs font-medium text-muted-foreground">Date</label>
            {/* Capped at the current business day — there are no sales in the future,
                and an accidental typo there would silently show an empty table. */}
            <Input
              id="sales-date"
              type="date"
              value={date}
              max={today}
              onChange={(e) => setDate(e.target.value || today)}
              className="h-9 w-full sm:w-40"
            />
          </div>
          {!isToday && (
            <Button variant="outline" className="h-9" onClick={() => setDate(today)}>Today</Button>
          )}
      </div>

      {/* The day's money. Total sales leads: it is the figure that has to
          reconcile with the drawer, the daily closing and the finance ledger.
          Gross and Discount explain it, they do not compete with it. */}
      <KeyFigures
        label={`Daily summary, ${date}`}
        loading={loading}
        items={[
          { label: 'Total sales', value: `${cur}${summary.total.toLocaleString()}`, note: 'Charged, after discount' },
          { label: 'Gross (qty × rate)', value: `${cur}${summary.gross.toLocaleString()}`, note: 'Before discount' },
          // NOT labelled "Gross − Total". That identity holds only while delivery
          // charges and tax are zero, which is true of every order today but is
          // a settings change away from being false. This is summed from each
          // sale's own discountTotal, so it stays right either way.
          { label: 'Discount', value: `${summary.discount > 0 ? '−' : ''}${cur}${summary.discount.toLocaleString()}`, note: 'Off list price' },
          // Staff is not money taken: it is the value of what left the counter unpaid.
          isProduction
            ? { label: 'Staff (unpaid)', value: `${cur}${summary.staff.toLocaleString()}`, note: 'Not in the total' }
            : { label: 'Number of sales', value: sales.length.toLocaleString(), note: isToday ? 'Today' : date },
        ]}
      />

      {/* Each one filters the table below, like the Payment filter does. */}
      <Panel title="How customers paid" note="Press one to see only those sales">
        <div className="grid gap-2.5 sm:grid-cols-2 xl:grid-cols-4">
          {methods.filter((m) => m !== UNPAID_PAYMENT_METHOD).map((m) => (
            <button
              key={m}
              type="button"
              aria-pressed={activeMethod === m}
              title={activeMethod === m ? 'Show all payment methods' : `Show only ${PAYMENT_METHOD_LABELS[m] ?? m} sales`}
              onClick={() => toggleMethodFilter(m)}
              className={cn(
                'rounded-xl border p-3 text-left transition-colors hover:bg-accent/60 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
                activeMethod === m && 'border-primary bg-accent ring-1 ring-primary',
              )}
            >
              <span className="flex items-baseline justify-between gap-2">
                <span className="text-[13px] font-medium text-muted-foreground">{PAYMENT_METHOD_LABELS[m]}</span>
                <span className="text-xs text-muted-foreground tabular-nums">{Math.round(share(summary.totals[m]!, summary.total) ?? 0)}%</span>
              </span>
              <span className="mt-0.5 block text-lg font-semibold tabular-nums">{cur}{summary.totals[m]!.toLocaleString()}</span>
              <span aria-hidden className="mt-2 block h-1.5 overflow-hidden rounded-full bg-muted">
                <span className="block h-full rounded-full bg-chart-1" style={{ width: `${barPct(summary.totals[m]!, summary.total)}%` }} />
              </span>
              {/* The gross behind the charged figure, only when the two differ, so
                  a method that gave no discount stays a single number. */}
              {summary.grossTotals[m] !== summary.totals[m] && (
                <span className="mt-1.5 block text-xs text-muted-foreground">
                  Gross {cur}{summary.grossTotals[m]!.toLocaleString()}
                </span>
              )}
            </button>
          ))}
        </div>
      </Panel>

          {/* Items sold — the goods side of the same day, under the money side.
              Production counter only: the branch page leaves it out.
              Quantities only, deliberately: the production counter hides the
              per-sale Amount column so a figure is not misread as takings, and
              pricing this breakdown would put that number straight back. */}
          {isProduction && (
          <Panel
            title="Items sold"
            aside={
              <p className="text-[13px] text-muted-foreground">
                <span className="text-sm font-bold tabular-nums text-foreground">{itemsSold.totalQty.toLocaleString()}</span>
                {' '}units · {itemsSold.rows.length} {itemsSold.rows.length === 1 ? 'product' : 'products'}
              </p>
            }
          >
            {loading ? (
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
                {Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-14 w-full" />)}
              </div>
            ) : itemsSold.rows.length === 0 ? (
              <p className="py-2 text-sm text-muted-foreground">No items sold on this day.</p>
            ) : (
              <>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
                  {(showAllItems ? itemsSold.rows : itemsSold.rows.slice(0, ITEMS_COLLAPSED)).map((r) => (
                    <div key={r.productId} className="flex items-center justify-between gap-2 rounded-lg border bg-muted/30 p-3">
                      {/* Full name on hover: the tile truncates, so the tooltip is
                          the only complete copy on a narrow column. */}
                      <p className="min-w-0 truncate text-xs text-muted-foreground" title={r.name}>{r.name}</p>
                      <p className="shrink-0 text-lg font-bold tabular-nums">{r.qty.toLocaleString()}</p>
                    </div>
                  ))}
                </div>
                {itemsSold.rows.length > ITEMS_COLLAPSED && (
                  <Button
                    variant="ghost"
                    size="sm"
                    className="mt-2 h-8 text-xs"
                    onClick={() => setShowAllItems((v) => !v)}
                  >
                    {showAllItems
                      ? 'Show less'
                      : `Show all ${itemsSold.rows.length} products (+${itemsSold.rows.length - ITEMS_COLLAPSED} more)`}
                  </Button>
                )}
              </>
            )}
          </Panel>
          )}

      {canSell && (
        <Fab onClick={() => setShowForm(true)} icon={Plus} label="New sale" />
      )}

      {/* Reads through the Data Engine (resource="sales", same rows as
          "orders") — the browser downloads one page of this business day's
          sales, not the whole thing, unlike the Daily Summary above which
          deliberately still fetches every sale of the day so it reconciles
          with the drawer and the closing report. The list state is the page's
          own (see `list` above), shared with the Daily Summary tiles.
          Search covers customer, phone and order # — not product name, which
          the generic engine has no join for; the old client-side table could
          match a product because everything was already downloaded. */}
      <GenericDataTable<Order>
        resource="sales"
        list={list}
        columns={columns}
        mobileCard={(row) => (
          <SalePhoneTable order={row.original} currency={cur} showAmount={!isProduction} onView={() => setViewOrder(row.original)} />
        )}
        fixedFilters={[
          { key: 'status', op: 'eq', value: 'delivered' },
          { key: 'businessDate', op: 'eq', value: date },
        ]}
        filters={paymentFilters}
        searchPlaceholder="Search customer, phone, order #…"
        emptyTitle="No sales recorded"
      />

      {/* New Sale dialog */}
      <Dialog open={showForm} onOpenChange={setShowForm}>
        <DialogContent
          mobile="fullscreen"
          className="flex flex-col gap-0 overflow-hidden p-0 md:w-[95vw] md:max-w-[1100px] md:rounded-2xl lg:w-[90vw] lg:max-w-[1400px]"
        >
          <DialogHeader className="shrink-0 border-b px-4 py-3 pr-12 sm:px-5">
            <DialogTitle>New Sale</DialogTitle>
          </DialogHeader>
          {/* Wraps only the FORM, never the page: the sales list, invoice reprints
              and the dashboard behind it stay readable from anywhere. Being out of
              area stops new transactions, not access to history. */}
          {canSell ? (
            <GeofenceGate action="Sales">
            <SaleForm
              products={products}
              settings={settings}
              // Production sales carry no branch: the server pins them to its own
              // sentinel row and ignores whatever is sent here.
              branchId={branchId}
              stockById={effectiveStock.stockById}
              stockLoaded={effectiveStock.stockLoaded}
              stockError={effectiveStock.stockError}
              onRefreshStock={loadStock}
              onSaved={handleSaved}
              endpoint={isProduction ? '/api/orders/production-sale' : '/api/orders/pos'}
              paymentMethods={methods}
              schema={isProduction ? CreateProductionSaleSchema : undefined}
            />
            </GeofenceGate>
          ) : (
            <p className="px-4 py-4 text-sm text-destructive">No branch assigned to your account.</p>
          )}
        </DialogContent>
      </Dialog>

      {/* Invoice preview / print */}
      <Dialog open={invoiceOpen} onOpenChange={setInvoiceOpen}>
        {/* Full screen on a phone: the receipt is a fixed 384px column, so inside
            a 90dvh sheet the Print button below it falls off the bottom. */}
        <DialogContent mobile="fullscreen" className="md:max-w-md">
          <DialogHeader>
            <DialogTitle className="no-print">Invoice</DialogTitle>
          </DialogHeader>
          {invoice && (
            <>
              {/* On screen only — the printed copy is the portalled one below,
                  because print CSS crops anything laid out inside the dialog. */}
              <div className="no-print">
                <InvoiceView invoice={invoice} settings={settings} branch={branch} />
              </div>
              <PrintPortal active={documentPrinting}>
                <InvoiceView invoice={invoice} settings={settings} branch={branch} />
              </PrintPortal>
            </>
          )}
          {/* POP Print sends the canonical receipt document to the printer this
              computer has installed — no printer to pick, no setup. The A4
              invoice below is the portalled InvoiceView, for a device that wants
              a sheet or a PDF of the full invoice instead. Neither falls back to
              the other on its own. */}
          {invoice && (
            <div className="grid gap-2">
              <PopPrintButton
                className="w-full"
                label="POP Print"
                autoPrint={autoPrintInvoice}
                print={(hooks) =>
                  printSaleReceipt(
                    invoiceToReceipt(invoice, {
                      branchName: branch?.name ?? (isProduction ? 'Production' : null),
                      companyName: settings?.companyName,
                      currencySymbol: cur,
                      logo,
                    }),
                    { paper: hooks.paper, onJobUpdate: hooks.onJobUpdate },
                  )
                }
              />
              <PrintButton
                className="w-full"
                variant="outline"
                onPrint={() => printViaBrowser()}
                printLabel="A4 Invoice"
                saveLabel="Save A4 PDF"
              />
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* View sale details */}
      <Dialog open={!!viewOrder} onOpenChange={(o) => !o && setViewOrder(null)}>
        <DialogContent className="md:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Sale {viewOrder?.orderNumber}</DialogTitle>
          </DialogHeader>
          {viewOrder && (
            <div className="space-y-4 text-sm">
              {/* Meta */}
              <div className="grid grid-cols-2 gap-x-4 gap-y-2">
                <div><p className="text-xs text-muted-foreground">Invoice #</p><p className="font-mono font-medium">{viewOrder.orderNumber}</p></div>
                <div><p className="text-xs text-muted-foreground">Date &amp; Time</p><p className="font-medium">{karachiDateStr(new Date(viewOrder.createdAt))} · {karachiTimeStr(new Date(viewOrder.createdAt))}</p></div>
                <div><p className="text-xs text-muted-foreground">Customer</p><p className="font-medium">{viewOrder.customerName}</p></div>
                <div><p className="text-xs text-muted-foreground">Mobile</p><p className="font-medium">{viewOrder.customerPhone || '—'}</p></div>
                <div><p className="text-xs text-muted-foreground">Payment Method</p><p className="font-medium">{PAYMENT_METHOD_LABELS[viewOrder.paymentMethod] ?? viewOrder.paymentMethod}</p></div>
                {viewOrder.specialOrder && (
                  <>
                    <div><p className="text-xs text-muted-foreground">Special Order ID</p><p className="font-mono font-medium">{viewOrder.specialOrder.orderNumber}</p></div>
                    <div><p className="text-xs text-muted-foreground">Verification</p><p className="font-medium">Verified by {viewOrder.specialOrder.verifiedByName || '—'}</p></div>
                  </>
                )}
                {/* Only when there is one, so a sale without a note looks exactly as
                    it did before. Spans the grid because a comment is free text. */}
                {viewOrder.notes?.trim() && (
                  <div className="col-span-2">
                    <p className="text-xs text-muted-foreground">Comment</p>
                    <p className="font-medium whitespace-pre-wrap break-words">{viewOrder.notes.trim()}</p>
                  </div>
                )}
              </div>

              {/* Items — five columns cannot hold their shape inside a sheet on a
                  360px screen, so a phone gets four compact ones, with any
                  discount under the product name. */}
              <div className="overflow-hidden rounded-lg border md:hidden">
                <table aria-label="Sale items" className="w-full border-collapse text-[13px] leading-[17px]">
                  <thead data-table-head className="text-left text-[11px] leading-[14px]">
                    <tr>
                      <th scope="col" className="px-2 py-1.5 font-semibold">Product</th>
                      <th scope="col" className="px-1.5 py-1.5 text-right font-semibold">Qty</th>
                      <th scope="col" className="px-1.5 py-1.5 text-right font-semibold">Rate</th>
                      <th scope="col" className="px-2 py-1.5 text-right font-semibold">Amount</th>
                    </tr>
                  </thead>
                  <tbody>
                    {viewOrder.items.map((it, idx) => (
                      <tr key={idx} className="border-t align-top">
                        <td className="px-2 py-1.5 [overflow-wrap:anywhere]">
                          {it.productName}
                          {it.branchProductCode && <span className="block font-mono text-[11px] text-muted-foreground">{it.branchProductCode}</span>}
                          {it.discount ? (
                            <span className="block text-[11px] leading-[15px] text-muted-foreground tabular-nums">
                              Discount -{cur}{it.discount.toLocaleString()}
                            </span>
                          ) : null}
                        </td>
                        <td className="px-1.5 py-1.5 text-right tabular-nums">{it.qty}</td>
                        <td className="px-1.5 py-1.5 text-right whitespace-nowrap tabular-nums">{it.unitPrice.toLocaleString()}</td>
                        <td className="px-2 py-1.5 text-right font-semibold whitespace-nowrap tabular-nums">{cur}{it.lineTotal.toLocaleString()}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="hidden overflow-x-auto rounded-lg border md:block">
                <table className="w-full text-sm">
                  <thead data-table-head className="text-left">
                    <tr>
                      <th className="p-2 font-semibold">Product</th>
                      <th className="p-2 text-center font-semibold">Qty</th>
                      <th className="p-2 text-right font-semibold">Rate</th>
                      <th className="p-2 text-right font-semibold">Discount</th>
                      <th className="p-2 text-right font-semibold">Amount</th>
                    </tr>
                  </thead>
                  <tbody>
                    {viewOrder.items.map((it, idx) => (
                      <tr key={idx} className="border-t">
                        <td className="p-2">
                          {it.productName}
                          {it.branchProductCode && <span className="block font-mono text-[11px] text-muted-foreground">{it.branchProductCode}</span>}
                        </td>
                        <td className="p-2 text-center tabular-nums">{it.qty}</td>
                        <td className="p-2 text-right tabular-nums">{cur}{it.unitPrice.toLocaleString()}</td>
                        <td className="p-2 text-right tabular-nums">{it.discount ? `-${cur}${it.discount.toLocaleString()}` : '—'}</td>
                        <td className="p-2 text-right font-medium tabular-nums">{cur}{it.lineTotal.toLocaleString()}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Totals */}
              <div className="ml-auto w-full max-w-xs space-y-1.5">
                <div className="flex justify-between"><span className="text-muted-foreground">Subtotal</span><span className="tabular-nums">{cur}{(viewOrder.subtotal + viewOrder.discountTotal).toLocaleString()}</span></div>
                <div className="flex justify-between"><span className="text-muted-foreground">Discount</span><span className="tabular-nums">-{cur}{viewOrder.discountTotal.toLocaleString()}</span></div>
                <div className="flex justify-between"><span className="text-muted-foreground">Government Tax</span><span className="tabular-nums">{cur}{viewOrder.taxAmount.toLocaleString()}</span></div>
                <Separator />
                <div className="flex justify-between font-bold text-base"><span>Grand Total</span><span className="text-primary tabular-nums">{cur}{viewOrder.grandTotal.toLocaleString()}</span></div>
                {viewOrder.paymentMethod === 'cash' && viewOrder.receivedCash != null && (
                  <>
                    <div className="flex justify-between"><span className="text-muted-foreground">Received Cash</span><span className="tabular-nums">{cur}{viewOrder.receivedCash.toLocaleString()}</span></div>
                    <div className="flex justify-between"><span className="text-muted-foreground">Cash Returned</span><span className="tabular-nums">{cur}{(viewOrder.cashReturned ?? 0).toLocaleString()}</span></div>
                  </>
                )}
              </div>

              <p className="text-xs text-muted-foreground">Sold by {viewOrder.createdByName} · {viewOrder.branchName}</p>

              <div className="grid grid-cols-2 gap-3">
                <Button variant="outline" onClick={() => setViewOrder(null)}>Close</Button>
                {/* No menu here — the invoice preview this opens carries one. */}
                <PrintButton
                  className="w-full"
                  showMenu={false}
                  printLabel="Print Invoice"
                  saveLabel="Save Invoice PDF"
                  onPrint={() => { const o = viewOrder; setViewOrder(null); handleReprint(o); }}
                />
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
