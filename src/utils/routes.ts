// Centralised route definitions — import from here, never hardcode paths
export const ROUTES = {
  // Auth
  LOGIN: '/login',

  // Admin
  DASHBOARD: '/dashboard',
  ORDERS: '/orders',
  PRODUCTS: '/products',
  CATEGORIES: '/categories',
  PRICE_LIST: '/price-list',
  PRICE_HISTORY: '/price-history',
  CUSTOMERS: '/customers',
  BRANCHES: '/branches',
  /**
   * Admin → Branch Locations. The path is '/geofencing', NOT '/branch-locations':
   * RouteGuard maps every '/branch-*' prefix to the branch_manager role, so an
   * admin route under that prefix would bounce a super admin to their own home
   * page — silently, and only once deployed. The API path is still
   * /api/branch-locations; only this app's own URL had to move.
   */
  BRANCH_LOCATIONS: '/geofencing',
  /**
   * Admin → Branch Stock. Direct control over any branch's stock ledger.
   *
   * The path is '/stock-control', NOT '/branch-stock-admin' or anything else
   * beginning '/branch-': RouteGuard maps every '/branch-' prefix to the branch
   * roles, so an admin screen under it would bounce a super admin to their own
   * home page — the exact trap BRANCH_LOCATIONS documents above. '/branch-stock'
   * itself is taken by the branch's own read-only page.
   */
  STOCK_CONTROL: '/stock-control',
  /**
   * Admin → Production Stock. Not '/production-stock': RouteGuard keeps every
   * '/production-' path for production_user. In ADMIN_PREFIXES.
   */
  ADMIN_PRODUCTION_STOCK: '/admin-production-stock',
  PRODUCTION_QUEUE: '/production-queue',
  REPORTS: '/reports',
  SUPPORT_CENTER: '/support',
  /**
   * Admin → Security. Login History and Active Sessions in one screen.
   *
   * A plain '/security' rather than '/login-history' or '/sessions': the page
   * holds two related boards and grew a third concern (revoking a session), and
   * naming it after any one of them would date the moment the next is added.
   * Added to RouteGuard's ADMIN_PREFIXES in the same change — an admin route
   * that matches no '/branch-' or '/production-' prefix is unguarded until it is
   * named there explicitly.
   */
  SECURITY: '/security',
  /**
   * Admin → Database Backup. Status of the pg_dump → S3 backups (daily /
   * weekly / monthly), the run history, verify and download. Named
   * '/database-backup' — no '/branch-' or '/production-' prefix — and added to
   * RouteGuard's ADMIN_PREFIXES in the same change.
   */
  DATABASE_BACKUP: '/database-backup',
  /**
   * Admin → Daily Sale Records. Every branch's daily reconciliation, and the only
   * place a locked record can be unlocked or an amended figure entered.
   *
   * The path is '/daily-sale-records', NOT '/branch-daily-sale-admin' or anything
   * else beginning '/branch-': RouteGuard maps every '/branch-' prefix to the
   * branch roles, so an admin screen under it would bounce a super admin off its
   * own page — the trap ROUTES.BRANCH_LOCATIONS and ROUTES.STOCK_CONTROL each
   * document from the other direction. Added to ADMIN_PREFIXES in the same
   * change, because an admin route matching neither prefix rule is unguarded
   * until it is named there.
   */
  DAILY_SALE_RECORDS: '/daily-sale-records',
  NOTIFICATION_RECIPIENTS: '/notification-recipients',
  SPECIAL_EVENTS: '/special-events',

  // Production module
  PRODUCTION_DASHBOARD: '/production-dashboard',
  PRODUCTION_ORDERS: '/production-orders',
  PRODUCTION_SALES: '/production-sales',
  PRODUCTION_STOCK: '/production-stock',
  PRODUCTION_BRANCH_STOCK: '/production-branch-stock',
  PRODUCTION_RETURNS: '/production-returns',
  /**
   * Production → Return Stock: everything branches have sent back, kept as its
   * own inventory — never part of Production Stock or branch stock.
   */
  PRODUCTION_RETURN_STOCK: '/production-return-stock',
  /** Product Returns → Return Summary: one month consolidated per branch, item and reason. */
  PRODUCTION_RETURNS_SUMMARY: '/production-returns/summary',
  /**
   * Production → Discounts. The board of money branches are claiming back
   * against demands, reviewed exactly as returns are.
   *
   * The '/production-' prefix is doing real work here, not naming: RouteGuard
   * maps it to production_user, so this screen is guarded by being called this
   * and would be open to every role under any other name — the same rule
   * ROUTES.BRANCH_LOCATIONS documents from the other direction. There is no
   * branch sibling to confuse it with; a branch raises and corrects its claims
   * inside the New Orders page rather than on a page of their own.
   */
  PRODUCTION_DISCOUNTS: '/production-discounts',
  PRODUCTION_REPORTS: '/production-reports',
  PRODUCTION_HELP_DESK: '/production-help-desk',
  PRODUCTION_EVENTS: '/production-events',
  /**
   * Production → WhatsApp Purchasing. Demands sent to suppliers over WhatsApp,
   * their quotations, bills, deliveries, receipts and payments, and the
   * conversations behind them.
   *
   * The '/production-' prefix is load-bearing: RouteGuard maps it to
   * production_user, which is the only thing keeping the page off other roles
   * (the API enforces the same roles independently). The push-notification map
   * already links here, so the path must not move.
   */
  PRODUCTION_WHATSAPP: '/production-whatsapp',
  // Dry Items Demand: Production asks the Dry Items Store for the day's dry items.
  PRODUCTION_DRY_DEMAND: '/production-dry-demand',
  USERS: '/users',
  SETTINGS: '/settings',
  /**
   * Admin → Settings → Restriction Rules (migration 136). Nested under
   * '/settings' on purpose: RouteGuard's ADMIN_PREFIXES matches by prefix, so
   * this route is admin-only without a new entry there, and the Settings nav
   * item stays lit while it is open.
   */
  RESTRICTION_RULES: '/settings/restriction-rules',

  // Branch
  BRANCH_DASHBOARD: '/branch-dashboard',
  BRANCH_NEW_ORDERS: '/branch-new-orders',
  BRANCH_SALES: '/branch-sales',
  BRANCH_STOCK: '/branch-stock',
  /**
   * Branch → Return Stock. The branch's own log of stock it has sent back to
   * production, and the only place it can correct one.
   *
   * The path deliberately starts '/branch-' so RouteGuard's prefix rule covers
   * it. Note the sibling it is NOT: '/production-returns' is Production's board
   * of every branch's returns, behind a production-only router — these two read
   * the same table and are not interchangeable.
   */
  BRANCH_RETURN_STOCK: '/branch-return-stock',
  /**
   * Branch → Discounts. This branch's own claims for money back against a
   * demand, and the only place it can correct one.
   *
   * The '/branch-' prefix is load-bearing, not naming: RouteGuard's prefix rule
   * is what guards this screen, exactly as it does BRANCH_RETURN_STOCK above.
   * Note the sibling it is NOT — '/production-discounts' is Production's board of
   * every branch's claims, behind a production-only router. The two read the same
   * table and are not interchangeable.
   */
  BRANCH_DISCOUNTS: '/branch-discounts',
  /**
   * Branch → Cash Deposits (migration 118): money the branch handed to the
   * company, with the photo of the slip, and what Finance decided about each.
   * Same '/branch-' prefix rule as BRANCH_DISCOUNTS; Finance's review board is
   * FINANCE_CASH_TRANSFERS below and reads the same table.
   */
  BRANCH_CASH_TRANSFERS: '/branch-cash-transfers',
  /**
   * Branch → Demand Record: the branch's own running balance with the company,
   * read-only (/api/branch-account). Finance's view of every branch is
   * FINANCE_DEMAND_RECORD below; same '/branch-' prefix rule as above.
   */
  BRANCH_DEMAND_RECORD: '/branch-demand-record',
  BRANCH_EXPENSES: '/branch-expenses',
  BRANCH_ORDERS: '/branch-orders',
  BRANCH_CUSTOMERS: '/branch-customers',
  BRANCH_REPORTS: '/branch-reports',
  BRANCH_HELP_DESK: '/branch-help-desk',
  BRANCH_EVENTS: '/branch-events',
  // Read-only end-of-day summary for the branch. Composed on the client from the
  // sales / expenses / stock a branch account can already read — it is a view of
  // the day, not the business-day *closure*, which stays admin-only.
  BRANCH_CLOSING: '/branch-closing',
  /**
   * Branch → Daily Sale Record. The day's takings reconciled against what was
   * physically counted, signed off and locked.
   *
   * The '/branch-' prefix is load-bearing rather than descriptive: RouteGuard's
   * prefix rule is the only thing guarding this screen, exactly as it is for
   * BRANCH_RETURN_STOCK and BRANCH_DISCOUNTS above.
   *
   * Note the sibling it is NOT. BRANCH_CLOSING is a read of the day that writes
   * nothing; this one writes a record with a status machine, an audit trail and a
   * lock behind it. And DAILY_SALE_RECORDS below is the ADMIN board over every
   * branch's copy of the same table — a separate path because a '/branch-' route
   * bounces a super admin to their own home page (see BRANCH_LOCATIONS).
   */
  BRANCH_DAILY_SALE: '/branch-daily-sale',

  /**
   * Finance Ledger.
   *
   * Every path is under the '/finance-' prefix, which RouteGuard maps to the
   * finance roles the same way '/branch-' and '/production-' work. That is the
   * reason there is no '/ledger' or '/salaries' here: an unprefixed finance
   * route would fall through to the admin allowlist and be unguarded, exactly
   * the trap ROUTES.BRANCH_LOCATIONS documents from the other direction.
   */
  FINANCE_LOGIN: '/finance-login',
  FINANCE_DASHBOARD: '/finance-dashboard',
  FINANCE_LEDGER: '/finance-ledger',
  FINANCE_CASH_TRANSFERS: '/finance-cash-transfers',
  /** Each branch's running balance with the company, demand by demand. */
  FINANCE_DEMAND_RECORD: '/finance-demand-record',
  FINANCE_ENTRIES: '/finance-entries',
  /** Receipts photographed or uploaded, read by the AI into expense entries to review and save. */
  FINANCE_AI_CAPTURE: '/finance-ai-capture',
  /** Income & Expense entries waiting for a Finance Admin decision. */
  FINANCE_APPROVALS: '/finance-approvals',
  /** Read-only year ledger. Payslips are raised and approved on FINANCE_PAYROLL. */
  FINANCE_SALARIES: '/finance-salaries',
  FINANCE_PAYROLL: '/finance-payroll',
  /** Read-only year ledger. Advances and draws are raised on FINANCE_PARTNER_TRANSACTIONS. */
  FINANCE_PARTNER_EXPENSES: '/finance-partner-expenses',
  FINANCE_PARTNER_TRANSACTIONS: '/finance-partner-transactions',
  FINANCE_HEADS: '/finance-heads',
  FINANCE_CLOSING: '/finance-closing',
  FINANCE_MONTHLY_LEDGER: '/finance-monthly-ledger',
  FINANCE_REPORTS: '/finance-reports',
  FINANCE_AUDIT: '/finance-audit',
  FINANCE_HELP_DESK: '/finance-help-desk',
  FINANCE_SETTINGS: '/finance-settings',
  /**
   * Finance → Supplier Payments. The approval queue for payments Production
   * records against WhatsApp purchase demands; nothing is posted to the ledger
   * until Finance approves it here. Same '/finance-' prefix rule as above.
   */
  FINANCE_SUPPLIER_PAYMENTS: '/finance-supplier-payments',
  /** Refundable & Receivable Loans — the client-wise loan register, kept outside the General Ledger. */
  FINANCE_LOANS: '/finance-loans',

  /**
   * Supplier Portal. The page a supplier reaches from the tokenised WhatsApp
   * link to quote, bill and confirm. Suppliers have no account, so the token in
   * the link is the credential and the page sits outside the dashboard and its
   * role guard — never put it under a role prefix.
   */
  SUPPLIER_PORTAL: '/supplier-portal',

  // Dry Items Store (store_user; Admin too, Finance roles read part of it —
  // see canOpenStorePage in utils/storeAccess.ts). One '/store-' prefix rule
  // in RouteGuard covers them all.
  STORE_DASHBOARD: '/store-dashboard',
  STORE_ITEMS: '/store-items',
  STORE_PRICES: '/store-prices',
  STORE_RECEIVING: '/store-receiving',
  STORE_SUPPLIERS: '/store-suppliers',
  STORE_PURCHASE_ORDERS: '/store-purchase-orders',
  STORE_STOCK: '/store-stock',
  STORE_REORDER: '/store-reorder',
  STORE_COUNT: '/store-count',
  STORE_APPROVAL: '/store-approval',
  STORE_LEDGER: '/store-ledger',
  STORE_QUERIES: '/store-queries',
  STORE_REPORTS: '/store-reports',
  // Admin only, inside the Store's own prefix.
  STORE_ACCOUNTS: '/store-accounts',
  STORE_SETTINGS: '/store-settings',
} as const;


/**
 * Strip the trailing slash so a live pathname can be compared against ROUTES.
 *
 * next.config.ts sets `trailingSlash: true` (the static export emits directories,
 * not .html files), which means `usePathname()` can hand back '/dashboard/' while
 * every path in ROUTES is written without the slash. Left unnormalised, that is a
 * silent failure: nav items stop highlighting, page headings vanish, and RouteGuard
 * stops recognising '/login'. Normalise wherever a pathname meets a ROUTES value.
 *
 * '/' is preserved — it is the one route whose slash is the path.
 */
export function normalizePath(pathname: string): string {
  return pathname.length > 1 && pathname.endsWith('/') ? pathname.slice(0, -1) : pathname;
}

/**
 * The single id the /special-events/[id] shell is built at under `output: 'export'`.
 *
 * A static export must know every path it emits, and event ids are runtime data, so
 * one shell is emitted here and Firebase Hosting rewrites every real event URL onto
 * it (see `rewrites` in firebase.json); EventDetailRoute then reads the actual id
 * back out of the address bar.
 *
 * It lives in this module — not next to the component that consumes it — because
 * `generateStaticParams` runs on the server: importing it from a `'use client'`
 * file hands the build a client reference instead of the string, which fails with
 * "a required parameter (id) was not provided as a string".
 *
 * Underscores keep it from ever colliding with a real UUID.
 */
export const EVENT_ID_PLACEHOLDER = '__event__';
