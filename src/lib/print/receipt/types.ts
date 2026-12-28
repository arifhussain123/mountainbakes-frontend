/**
 * The two documents this shop prints on a thermal roll, as inputs.
 *
 * A caller builds a `SaleReceiptDoc` from an `Order`, or a `ProductionOrderDoc`
 * from a production order, and hands it over. That indirection is what keeps a
 * printer concern out of the sales page and a sales concern out of the printer:
 * the builders in this folder never learn what a production sale is or which
 * endpoint an order came from, and the pages never learn what a page box is.
 *
 * Every figure here is the STORED figure. Nothing in this folder recomputes a
 * total — `validate.ts` checks the parts agree with the total and the document
 * prints the total it was given, so the receipt in a customer's hand is the one
 * the ledger has.
 */

/** Roll widths the shop uses. Chosen once per device — see `receiptPaper.ts`. */
export type PaperWidth = '58mm' | '80mm';

export interface ReceiptLine {
  productName: string;
  qty: number;
  unitPrice: number;
  /** What this line actually billed, net of any line discount. From the stored sale. */
  lineTotal: number;
}

export interface SaleReceiptDoc {
  /** The human sale reference, e.g. `MB-000786`. */
  saleId: string;
  /** Already formatted by the caller's own date helpers. */
  dateText: string;
  timeText: string;
  customerName?: string | null;
  customerPhone?: string | null;
  branchName?: string | null;
  companyName?: string | null;
  currencySymbol: string;
  items: ReceiptLine[];
  /** Σ qty × rate, before any discount. */
  grossTotal: number;
  discountTotal: number;
  taxAmount: number;
  /** What was charged. The stored figure, never recomputed here. */
  grandTotal: number;
  /** Already humanised by the caller — `Cash`, `Easypaisa`, `Bank Account`. */
  paymentMethodLabel: string;
  receivedCash?: number | null;
  cashReturned?: number | null;
  /** An inlined `data:` URL for the logo, when one is already in hand. Never fetched here. */
  logo?: string | null;
}

export interface ProductionOrderPackingLine {
  materialName: string;
  /** The approved quantity — what ships. Always > 0 on the document. */
  qty: number;
}

export interface ProductionOrderLine {
  productName: string;
  /** The APPROVED quantity — what actually ships. */
  qty: number;
  unitPrice: number;
  amount: number;
}

/**
 * What the rider collects against the PREVIOUS delivery, as the slip states it.
 *
 * Every figure is server-computed (`company_share_pct` lives in finance_settings,
 * which production users cannot read) and is printed exactly as supplied. Nothing
 * here re-derives them: a slip that recomputed the collection would be the one
 * document in the building disagreeing with the ledger.
 */
export interface PreviousCollection {
  /** The previous demand's number, and when it was raised. */
  reference: string;
  /** `'—'` where that demand has no required date. Never faked from its order date. */
  requiredDateText: string;
  /** What the previous demand ASKED for. Context only — nothing bills against it. */
  orderedValue: number;
  /** What that delivery was worth — the base the share is taken from. */
  deliveredValue: number;
  /** The company's share of that delivery — the VALUE, never the percentage. */
  companyShare: number;
  /** Accepted returns from that delivery, already netted server-side. */
  returnsAmount: number;
  /** Claims against that delivery. An amount, never a quantity. */
  discountsAmount: number;
  /** What the rider actually collects. The server's figure, printed as given. */
  amountToCollect: number;
  /**
   * Approved cash transfers in the same window (migration 118). Printed AFTER
   * the amount to collect as its own line, never subtracted from it — the
   * money is already an RV- receipt in the ledger. Optional: a preview built
   * from an older server has neither.
   */
  paymentsReceived?: number;
  /** amountToCollect less paymentsReceived, floored at zero. */
  remainingBalance?: number;
}

/** One row of the consolidated product-demand pivot — name and aggregated quantity only. */
export interface DemandSummaryProductLine {
  productName: string;
  qty: number;
}

/** One row of the packing-material pivot — same shape as the per-order one, aggregated across orders. */
export interface DemandSummaryPackingLine {
  materialName: string;
  qty: number;
}

/**
 * One branch's row in the branch-wise summary.
 *
 * `amount` is `null` when it could not be reliably priced — a line with no
 * price snapshot AND no matching catalogue product (e.g. the product was since
 * deleted). The document then prints "Amount unavailable" for that branch
 * rather than a total that silently excludes the unpriced line.
 */
export interface DemandSummaryBranchLine {
  branchName: string;
  qty: number;
  amount: number | null;
}

export interface DemandSummaryTotals {
  distinctProducts: number;
  totalProductQty: number;
  distinctPacking: number;
  totalPackingQty: number;
  /** `null` when any branch's amount is unknown — see {@link DemandSummaryBranchLine.amount}. */
  grandAmount: number | null;
}

/**
 * The production-wide demand snapshot — every waiting order's demand, pivoted
 * three ways (product, packing material, branch) from ONE read of the same
 * order list, so the three sections and the totals can never disagree with
 * each other.
 */
export interface DemandSummaryDoc {
  businessDateText: string;
  printDateText: string;
  printTimeText: string;
  /** e.g. "12 to review · 3 sent, awaiting branch verification". Empty when there is nothing waiting. */
  statusText: string;
  companyName?: string | null;
  currencySymbol: string;
  items: DemandSummaryProductLine[];
  packingItems: DemandSummaryPackingLine[];
  branchItems: DemandSummaryBranchLine[];
  totals: DemandSummaryTotals;
  /** An inlined `data:` URL for the logo, when one is already in hand. Never fetched here. */
  logo?: string | null;
}

/** One row of the Balance Stock section — only products with balance > 0 reach this type; the caller filters, this file never recomputes. */
export interface BranchClosingStockLine {
  productName: string;
  balance: number;
}

/** One row of the Payment Details section — a payment method and what it took. */
export interface BranchClosingPaymentLine {
  label: string;
  amount: number;
}

/**
 * The Branch Closing end-of-day sheet, as a till receipt.
 *
 * Every figure here is the screen's own — `computeClosingTotals` and the
 * Closing Stock table the Branch Closing page already reads — never
 * recomputed. `stockLines` is PRE-FILTERED by the caller to balance > 0; this
 * document has no opinion on which products qualify, only on how to lay out
 * the ones it is handed.
 */
export interface BranchClosingDoc {
  branchName: string;
  businessDateText: string;
  printDateText: string;
  printTimeText: string;
  companyName?: string | null;
  currencySymbol: string;
  stockLines: BranchClosingStockLine[];
  paymentLines: BranchClosingPaymentLine[];
  totalSales: number;
  discounts: number;
  totalExpenses: number;
  cashInHand: number;
  orderCount: number;
  cancelled: number;
  /** An inlined `data:` URL for the logo, when one is already in hand. Never fetched here. */
  logo?: string | null;
}

export interface ProductionOrderDoc {
  orderNumber: string;
  dateText: string;
  timeText: string;
  /** `'—'` where the demand predates the required-date field. Never faked from `date`. */
  requiredDateText: string;
  branchName: string;
  companyName?: string | null;
  currencySymbol: string;
  items: ProductionOrderLine[];
  /**
   * Packing materials the branch requested, at the APPROVED quantity — what
   * actually goes out with the order, the same figures the A4 challan lists.
   *
   * Empty (or absent) when the branch requested none, and the receipt then
   * prints no packing section at all. Never a price: packing materials are
   * company service items and never fold into `grandTotal`.
   */
  packingItems?: ProductionOrderPackingLine[];
  grandTotal: number;
  /**
   * The previous delivery's collection, or `null` where there was no previous
   * delivery for this branch.
   *
   * `null` prints the same sentence the screen shows rather than a row of zeros.
   * Omitted entirely (rather than `null`) by a caller that has not loaded the
   * figures — the block is then left off the slip, which is honest, where
   * printing zeros would not be.
   */
  previousCollection?: PreviousCollection | null;
  /** An inlined `data:` URL for the logo, when one is already in hand. Never fetched here. */
  logo?: string | null;
}

/** One voucher line of a Monthly Ledger statement. */
export interface FinanceStatementLine {
  dateText: string;
  voucherNo: string;
  detail: string;
  amount: number;
}

/**
 * The Monthly Ledger's Income (RV) or Expense (PV) statement, as a POS roll.
 * `lines` and `total` are the API's statement as the screen shows it.
 */
export interface FinanceStatementDoc {
  type: 'income' | 'expense';
  monthText: string;
  yearText: string;
  printDateText: string;
  printTimeText: string;
  currencySymbol: string;
  lines: FinanceStatementLine[];
  total: number;
}
