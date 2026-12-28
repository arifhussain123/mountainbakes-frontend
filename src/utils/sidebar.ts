import {
  CalendarRange,
  Home,
  LayoutDashboard,
  ShoppingCart,
  Package,
  Tag,
  Users,
  Store,
  BarChart3,
  Settings,
  Factory,
  ClipboardList,
  Receipt,
  Boxes,
  Undo2,
  BadgePercent,
  FileSpreadsheet,
  History,
  LifeBuoy,
  Headset,
  Send,
  CalendarDays,
  MapPin,
  BookOpenCheck,
  Wallet,
  UserCog,
  HandCoins,
  Landmark,
  Table2,
  ListTree,
  CalendarCheck,
  ShieldCheck,
  ShieldAlert,
  Scale,
  DatabaseBackup,
  Banknote,
  MessageCircle,
  Truck,
  ScrollText,
  ClipboardCheck,
  Sparkles,
  PiggyBank,
  Warehouse,
  PackagePlus,
  PackageCheck,
  Wheat,
  PackageOpen,
} from 'lucide-react';
import type { UserRole } from '@mb/shared';
import { ROUTES, normalizePath } from './routes';
import { canOpenStorePage } from './storeAccess';

export type NavItem = {
  label: string;
  href: string;
  icon: React.ElementType;
  /** Pages listed under this one; the drawer shows it as an opening sub-list. */
  children?: NavItem[];
  /** Any path starting with this keeps the sub-list open, listed there or not. */
  childPrefix?: string;
  /** Heading this item sits under; shown once, above the first item that names it. */
  section?: string;
  /** A shorter label for the phone's bottom bar. */
  short?: string;
};

const DAILY = 'Daily work';
const RECORDS = 'Records';

/** Dry Items Store keeper: the day's work first, then the records. */
export const STORE_NAV: NavItem[] = [
  { label: 'Today',           href: ROUTES.STORE_DASHBOARD, icon: Home,           section: DAILY },
  { label: 'Stock',           href: ROUTES.STORE_STOCK,     icon: Boxes,          section: DAILY },
  { label: 'Receive stock',   href: ROUTES.STORE_RECEIVING, icon: PackagePlus,    section: DAILY, short: 'Receive' },
  { label: 'Approve & issue', href: ROUTES.STORE_APPROVAL,  icon: PackageCheck,   section: DAILY, short: 'Approve' },
  { label: 'Reorder',         href: ROUTES.STORE_REORDER,   icon: ShoppingCart,   section: DAILY },
  { label: 'Purchase orders', href: ROUTES.STORE_PURCHASE_ORDERS, icon: ClipboardList, section: DAILY, short: 'Orders' },
  { label: 'Stock count',     href: ROUTES.STORE_COUNT,     icon: ClipboardCheck, section: DAILY, short: 'Count' },
  { label: 'Items',           href: ROUTES.STORE_ITEMS,     icon: Package,        section: RECORDS },
  { label: 'Price Control',   href: ROUTES.STORE_PRICES,    icon: Tag,            section: RECORDS },
  { label: 'Suppliers',       href: ROUTES.STORE_SUPPLIERS, icon: Truck,          section: RECORDS },
  { label: 'Stock Ledger',    href: ROUTES.STORE_LEDGER,    icon: ScrollText,     section: RECORDS },
  { label: 'Reports',         href: ROUTES.STORE_REPORTS,   icon: BarChart3,      section: RECORDS },
  { label: 'Queries',         href: ROUTES.STORE_QUERIES,   icon: Headset,        section: RECORDS },
];

/** Every Store page, in the order the owner listed them for the drawer's sub-list (2026-12-25). */
const STORE_PAGES: NavItem[] = [
  { label: 'Dashboard',           href: ROUTES.STORE_DASHBOARD, icon: LayoutDashboard },
  { label: 'Store Items',         href: ROUTES.STORE_ITEMS,     icon: Package },
  { label: 'Price Control',       href: ROUTES.STORE_PRICES,    icon: Tag },
  { label: 'New Stock Receiving', href: ROUTES.STORE_RECEIVING, icon: PackagePlus },
  { label: 'Store Stock',         href: ROUTES.STORE_STOCK,     icon: Boxes },
  { label: 'Reorder',             href: ROUTES.STORE_REORDER,   icon: ShoppingCart },
  { label: 'Purchase Orders',     href: ROUTES.STORE_PURCHASE_ORDERS, icon: ClipboardList },
  { label: 'Suppliers',           href: ROUTES.STORE_SUPPLIERS, icon: Truck },
  { label: 'Stock Count',         href: ROUTES.STORE_COUNT,     icon: ClipboardCheck },
  { label: 'Approval & Issue',    href: ROUTES.STORE_APPROVAL,  icon: PackageCheck },
  { label: 'Stock Ledger',        href: ROUTES.STORE_LEDGER,    icon: ScrollText },
  { label: 'Reports',             href: ROUTES.STORE_REPORTS,   icon: BarChart3 },
  { label: 'Queries',             href: ROUTES.STORE_QUERIES,   icon: Headset },
  { label: 'Accounts',            href: ROUTES.STORE_ACCOUNTS,  icon: Users },
  { label: 'Settings',            href: ROUTES.STORE_SETTINGS,  icon: Settings },
];

/** Is this one of the Dry Items Store's pages? (Production's demand page is not.) */
export const isStorePath = (pathname: string): boolean => normalizePath(pathname).startsWith('/store-');

/** "Dry Items Store" for a role that has other work too: only the pages it may open. */
const storeGroup = (role: UserRole): NavItem => ({
  label: 'Dry Items Store',
  href: ROUTES.STORE_DASHBOARD,
  icon: Warehouse,
  childPrefix: '/store-',
  children: STORE_PAGES.filter((p) => canOpenStorePage(role, p.href)),
});

export const ADMIN_NAV: NavItem[] = [
  { label: 'Dashboard',       href: ROUTES.DASHBOARD,        icon: LayoutDashboard },
  { label: 'Orders',          href: ROUTES.ORDERS,           icon: ShoppingCart },
  { label: 'Products',        href: ROUTES.PRODUCTS,         icon: Package },
  { label: 'Categories',      href: ROUTES.CATEGORIES,       icon: Tag },
  { label: 'Price List',      href: ROUTES.PRICE_LIST,       icon: FileSpreadsheet },
  { label: 'Price History',   href: ROUTES.PRICE_HISTORY,    icon: History },
  { label: 'Customers',       href: ROUTES.CUSTOMERS,        icon: Users },
  { label: 'Branches',        href: ROUTES.BRANCHES,         icon: Store },
  { label: 'Branch Locations', href: ROUTES.BRANCH_LOCATIONS, icon: MapPin },
  { label: 'Branch Stock',    href: ROUTES.STOCK_CONTROL,   icon: Boxes },
  { label: 'Production Stock', href: ROUTES.ADMIN_PRODUCTION_STOCK, icon: Factory },
  { label: 'Special Events',  href: ROUTES.SPECIAL_EVENTS,   icon: CalendarDays },
  { label: 'Reports',         href: ROUTES.REPORTS,          icon: BarChart3 },
  // Next to Reports rather than beside Branches: it is opened while looking at
  // the money, and it is where a branch's disputed day gets unlocked or amended.
  { label: 'Daily Sale Records', href: ROUTES.DAILY_SALE_RECORDS, icon: Scale },
  { label: 'Support Center',  href: ROUTES.SUPPORT_CENTER,   icon: LifeBuoy },
  { label: 'Recipients',      href: ROUTES.NOTIFICATION_RECIPIENTS, icon: Send },
  // Straight to the book: the Finance Dashboard's figures are the Admin
  // Dashboard's Finance section, so the old Finance Dashboard entry would be a
  // second copy of them.
  { label: 'Finance Ledger',  href: ROUTES.FINANCE_LEDGER,   icon: BookOpenCheck },
  // Freeze & close each finance month, and set its opening (Admin + Finance Admin).
  { label: 'Monthly Ledger',  href: ROUTES.FINANCE_MONTHLY_LEDGER, icon: CalendarRange },
  { label: 'Users',           href: ROUTES.USERS,            icon: Users },
  // Next to Users rather than beside Settings: it is read while thinking about
  // an account, not while configuring the app.
  { label: 'Security',        href: ROUTES.SECURITY,         icon: ShieldAlert },
  // Beside Security rather than under Settings: it is an operations check
  // ("do we have last night's backup?"), not a preference.
  { label: 'Database Backup', href: ROUTES.DATABASE_BACKUP,  icon: DatabaseBackup },
  storeGroup('super_admin'),
  { label: 'Settings',        href: ROUTES.SETTINGS,         icon: Settings },
];

/**
 * Finance Ledger navigation.
 *
 * ONE list for the finance roles (an Accountant's drops the Daily Ledger — see
 * ACCOUNTANT_NAV). They see the same screens and differ only
 * in which actions are offered once inside — hiding Reports from an Accountant
 * or Settings from an Auditor would leave them staring at a nav that changes
 * shape depending on who is logged in, with no way to tell whether a screen is
 * missing or they simply lack the grant. financeCan() disables the buttons; the
 * nav stays honest.
 *
 * Ordered the way the work flows: see the position, read the book, deal with
 * what is waiting, then the periodic and administrative screens.
 */
export const FINANCE_NAV: NavItem[] = [
  { label: 'Dashboard',        href: ROUTES.FINANCE_DASHBOARD,         icon: LayoutDashboard },
  { label: 'Daily Ledger',     href: ROUTES.FINANCE_LEDGER,            icon: BookOpenCheck },
  { label: 'Cash Transfers',   href: ROUTES.FINANCE_CASH_TRANSFERS,    icon: Banknote },
  { label: 'Income & Expense', href: ROUTES.FINANCE_ENTRIES,           icon: Wallet },
  // Receipts read by the AI into entries for Income & Expense — beside it, as its quick way in.
  { label: 'AI Expense Capture', href: ROUTES.FINANCE_AI_CAPTURE,      icon: Sparkles },
  // The accountants' entries waiting for a decision — what Income & Expense
  // raises, an approver works through here.
  { label: 'Pending Approvals', href: ROUTES.FINANCE_APPROVALS,        icon: ClipboardCheck },
  // Each subject has two screens: the one where its records are raised and
  // approved, and the read-only year ledger those approvals add up to.
  { label: 'Payroll',          href: ROUTES.FINANCE_PAYROLL,           icon: UserCog },
  { label: 'Salary Ledger',    href: ROUTES.FINANCE_SALARIES,          icon: Table2 },
  { label: 'Partner Transactions', href: ROUTES.FINANCE_PARTNER_TRANSACTIONS, icon: HandCoins },
  { label: 'Company Transaction Details', href: ROUTES.FINANCE_PARTNER_EXPENSES,  icon: Landmark },
  { label: 'Ledger Heads',     href: ROUTES.FINANCE_HEADS,             icon: ListTree },
  // Beside Cash Transfers in spirit — another queue of money waiting for a
  // Finance decision — but after the books themselves, since it is opened when
  // Production has paid a supplier, not every day.
  { label: 'Supplier Payments', href: ROUTES.FINANCE_SUPPLIER_PAYMENTS, icon: Truck },
  // A separate register of loans and payments per client — not in the books above.
  { label: 'Refundable & Receivable Loans', href: ROUTES.FINANCE_LOANS, icon: PiggyBank },
  { label: 'Daily Closing',    href: ROUTES.FINANCE_CLOSING,           icon: CalendarCheck },
  // Each month's opening, income, expense and frozen closing — after the day's own close.
  { label: 'Monthly Ledger',   href: ROUTES.FINANCE_MONTHLY_LEDGER,    icon: CalendarRange },
  // What each branch owes (its Share Received is the Cash Transfers). After
  // Daily Closing by the owner's order, 2026-10-25.
  { label: 'Demand Record',    href: ROUTES.FINANCE_DEMAND_RECORD,     icon: ScrollText },
  { label: 'Reports',          href: ROUTES.FINANCE_REPORTS,           icon: BarChart3 },
  { label: 'Audit Trail',      href: ROUTES.FINANCE_AUDIT,             icon: ShieldCheck },
  { label: 'Help Desk',        href: ROUTES.FINANCE_HELP_DESK,         icon: Headset },
  // Read-only, apart from Price Control for Finance Admin / Manager (storeCan).
  storeGroup('finance_admin'),
  { label: 'Settings',         href: ROUTES.FINANCE_SETTINGS,          icon: Settings },
];

/** An Accountant does not get the Daily Ledger, by the owner's order, 2026-10-28. RouteGuard keeps them off it too. */
export const ACCOUNTANT_NAV: NavItem[] = FINANCE_NAV.filter((item) => item.href !== ROUTES.FINANCE_LEDGER);

/** Branch: grouped as in the Figma "Branch …" pages. */
const OVERVIEW = 'Overview';
const SELLING = 'Orders and sales';
const BRANCH_RECORDS = 'Branch records';

export const BRANCH_NAV: NavItem[] = [
  { label: 'Dashboard',     href: ROUTES.BRANCH_DASHBOARD,   icon: LayoutDashboard, section: OVERVIEW },
  { label: 'Reports',       href: ROUTES.BRANCH_REPORTS,     icon: BarChart3,       section: OVERVIEW },
  { label: 'New Orders',    href: ROUTES.BRANCH_NEW_ORDERS,  icon: ClipboardList,   section: SELLING },
  { label: 'Sales',         href: ROUTES.BRANCH_SALES,       icon: ShoppingCart,    section: SELLING },
  { label: 'Stock',         href: ROUTES.BRANCH_STOCK,       icon: Boxes,           section: SELLING },
  { label: 'Return Stock',  href: ROUTES.BRANCH_RETURN_STOCK, icon: Undo2,          section: SELLING },
  { label: 'Discounts',     href: ROUTES.BRANCH_DISCOUNTS,    icon: BadgePercent,   section: SELLING },
  { label: 'Events',        href: ROUTES.BRANCH_EVENTS,      icon: CalendarDays,    section: SELLING },
  { label: 'Cash Deposits', href: ROUTES.BRANCH_CASH_TRANSFERS, icon: Banknote,     section: BRANCH_RECORDS },
  { label: 'Shop Expenses', href: ROUTES.BRANCH_EXPENSES,    icon: Receipt,         section: BRANCH_RECORDS },
  { label: 'Branch Closing',href: ROUTES.BRANCH_CLOSING,     icon: CalendarCheck,   section: BRANCH_RECORDS },
  // Straight after Branch Closing, because that is the order the work happens
  // in: read the day, then count the money against it and sign it off.
  { label: 'Daily Sale Record', href: ROUTES.BRANCH_DAILY_SALE, icon: Scale,        section: BRANCH_RECORDS },
  // What the branch owes, demand by demand, after the day's own record.
  { label: 'Demand Record', href: ROUTES.BRANCH_DEMAND_RECORD, icon: ScrollText,    section: BRANCH_RECORDS },
  { label: 'Help Desk',     href: ROUTES.BRANCH_HELP_DESK,   icon: Headset,         section: BRANCH_RECORDS },
];

export const PRODUCTION_NAV: NavItem[] = [
  { label: 'Dashboard',         href: ROUTES.PRODUCTION_DASHBOARD,     icon: LayoutDashboard },
  { label: 'Orders',            href: ROUTES.PRODUCTION_ORDERS,        icon: ClipboardList },
  { label: 'Sales',             href: ROUTES.PRODUCTION_SALES,         icon: ShoppingCart },
  { label: 'Production Stock',  href: ROUTES.PRODUCTION_STOCK,         icon: Factory },
  { label: 'Branch Stock',      href: ROUTES.PRODUCTION_BRANCH_STOCK,  icon: Boxes },
  { label: 'Returns',           href: ROUTES.PRODUCTION_RETURNS,       icon: Undo2 },
  { label: 'Return Stock',      href: ROUTES.PRODUCTION_RETURN_STOCK,  icon: PackageOpen },
  { label: 'Discounts',         href: ROUTES.PRODUCTION_DISCOUNTS,     icon: BadgePercent },
  { label: 'WhatsApp Purchasing', href: ROUTES.PRODUCTION_WHATSAPP,    icon: MessageCircle },
  { label: 'Dry Items Demand',  href: ROUTES.PRODUCTION_DRY_DEMAND,    icon: Wheat },
  { label: 'Events',            href: ROUTES.PRODUCTION_EVENTS,        icon: CalendarDays },
  { label: 'Reports',           href: ROUTES.PRODUCTION_REPORTS,       icon: BarChart3 },
  { label: 'Help Desk',         href: ROUTES.PRODUCTION_HELP_DESK,     icon: Headset },
];

export const NAV_MAP: Record<UserRole, NavItem[]> = {
  super_admin:     ADMIN_NAV,
  branch_manager:  BRANCH_NAV,
  production_user: PRODUCTION_NAV,
  finance_admin:   FINANCE_NAV,
  finance_manager: FINANCE_NAV,
  accountant:      ACCOUNTANT_NAV,
  finance_auditor: FINANCE_NAV,
  store_user:      STORE_NAV,
};

export function getNavItems(role: UserRole): NavItem[] {
  return NAV_MAP[role] ?? [];
}

/**
 * The four destinations that get a permanent tab in the mobile bottom nav.
 *
 * The full nav is 14 / 7 / 9 items depending on role, which does not fit a bottom
 * bar — four tabs plus a "More" tab is the most that stays tappable at 360px. So
 * these are the daily-driver screens per role; everything else is one tap further
 * away behind More, which shows the complete `NAV_MAP` list.
 *
 * Order matters: it is the left-to-right tab order. Hrefs must exist in that
 * role's NAV_MAP — `getPrimaryNavItems` drops any that don't rather than
 * rendering a tab that 404s or that RouteGuard would bounce.
 */
const FINANCE_PRIMARY: string[] = [
  ROUTES.FINANCE_DASHBOARD,
  ROUTES.FINANCE_LEDGER,
  ROUTES.FINANCE_CASH_TRANSFERS,
  ROUTES.FINANCE_ENTRIES,
];

export const PRIMARY_NAV: Record<UserRole, string[]> = {
  super_admin: [ROUTES.DASHBOARD, ROUTES.ORDERS, ROUTES.PRODUCTS, ROUTES.REPORTS],
  branch_manager: [
    ROUTES.BRANCH_DASHBOARD,
    ROUTES.BRANCH_SALES,
    ROUTES.BRANCH_NEW_ORDERS,
    ROUTES.BRANCH_STOCK,
  ],
  production_user: [
    ROUTES.PRODUCTION_DASHBOARD,
    ROUTES.PRODUCTION_ORDERS,
    ROUTES.PRODUCTION_STOCK,
    ROUTES.PRODUCTION_SALES,
  ],
  // The four screens a finance user opens every day. Everything else — heads,
  // audit, settings — is configuration or investigation and lives behind More.
  finance_admin:   FINANCE_PRIMARY,
  finance_manager: FINANCE_PRIMARY,
  accountant:      FINANCE_PRIMARY.filter((href) => href !== ROUTES.FINANCE_LEDGER),
  finance_auditor: FINANCE_PRIMARY,
  store_user: [ROUTES.STORE_DASHBOARD, ROUTES.STORE_STOCK, ROUTES.STORE_RECEIVING, ROUTES.STORE_APPROVAL, ROUTES.STORE_COUNT],
};

/**
 * Whether a nav item should render as the current page.
 *
 * Prefix matching is what makes a nested route keep its parent tab highlighted,
 * but the dashboards are excluded from it: their hrefs are prefixes of nothing
 * useful, and `/production-dashboard`.startsWith() would light up alongside the
 * real match. Shared by the sidebar and the bottom nav so the two can never
 * disagree about which item is active.
 */
export function isNavItemActive(pathname: string, href: string): boolean {
  const path = normalizePath(pathname);
  if (path === href) return true;
  if (href.endsWith('-dashboard') || href === ROUTES.DASHBOARD) return false;
  return path.startsWith(href);
}

/** Is the current page one of this item's sub-pages? */
export function isNavGroupActive(pathname: string, item: NavItem): boolean {
  if (item.childPrefix && normalizePath(pathname).startsWith(item.childPrefix)) return true;
  return (item.children ?? []).some((c) => isNavItemActive(pathname, c.href));
}

/** The bottom-nav tabs for a role, resolved against NAV_MAP and in PRIMARY_NAV order. */
export function getPrimaryNavItems(role: UserRole): NavItem[] {
  const items = getNavItems(role);
  return (PRIMARY_NAV[role] ?? [])
    .map((href) => items.find((item) => item.href === href))
    .filter((item): item is NavItem => item !== undefined);
}
