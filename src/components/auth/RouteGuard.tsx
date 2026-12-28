'use client';

import { useEffect } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { Loader2 } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { canAccessFinance, getRoleHome } from '@/utils/roleHome';
import { canOpenStorePage } from '@/utils/storeAccess';
import { normalizePath, ROUTES } from '@/utils/routes';
import { isBranchRole } from '@mb/shared';

/**
 * Client-side replacement for the old `src/proxy.ts` middleware.
 *
 * The app is a static export now (next.config.ts, `output: 'export'`), so there is
 * no server in front of a navigation and no first-party `mb_session` cookie to read
 * — the session lib/auth/session.ts keeps in Web Storage is the only identity the
 * app has. This component reproduces the middleware's decisions against that
 * session and runs on every route change.
 *
 * SECURITY: this is navigation UX, not an authorisation boundary. Anyone can fetch
 * the static HTML for /dashboard directly; what they cannot do is read any data,
 * because every request goes to the Express API which authorises the access token
 * on its own. That was already the case under the middleware — the `mb_session`
 * cookie only ever decided which screen to show. Nothing secret is in the bundle.
 */

/** Paths reachable without a session. Matched by prefix, exactly as the proxy did. */
const PUBLIC_PATHS = [
  '/login',
  // The Finance Ledger's own sign-in. A separate screen because it asks for a
  // Finance User ID rather than an email and refuses any non-finance account —
  // see FinanceLoginPage. It must be public for the same reason /login is.
  '/finance-login',
  // Password-reset landing page. Must be public: the reset token arrives in the
  // link (`?token=…`) and is posted to the API along with the new password — no
  // session is involved, so the visitor is legitimately signed out when they arrive.
  '/reset-password',
  // WhatsApp Purchasing's supplier page. The visitor is an outside supplier
  // with no Mountain Bakes account: the link's own token (in the URL fragment,
  // sent to the API as X-Supplier-Token) is the only authorization, and the API
  // re-decides it on every request. See SUPPLIER_PORTAL_PATH below for why a
  // signed-in visitor is let through as well.
  ROUTES.SUPPLIER_PORTAL,
];

/**
 * The supplier portal is reachable whoever is signed in — and whether or not
 * that account still owes a password change. A staff member who opens a
 * supplier's link on their own phone (to check what the supplier sees, or
 * because the supplier forwarded it) must land on the portal, not be bounced to
 * their dashboard: the page never uses the staff session (lib/supplierPortal.ts
 * sends no Authorization header), so the account in this browser is irrelevant
 * to it.
 */
const SUPPLIER_PORTAL_PATH = ROUTES.SUPPLIER_PORTAL;

/**
 * Admin-only routes.
 *
 * An explicit allowlist, NOT derived from the (admin) route group — so a new admin
 * route that matches neither the '/branch-' nor the '/production-' prefix below is
 * unguarded until it is added here. '/special-events' is exactly that case; its
 * branch and production siblings (/branch-events, /production-events) are already
 * covered by the two prefix rules.
 */
const ADMIN_PREFIXES = [
  '/dashboard',
  '/users',
  '/branches',
  '/products',
  '/categories',
  '/customers',
  '/orders',
  '/reports',
  '/support',
  '/notification-recipients',
  '/special-events',
  '/settings',
  '/price-list',
  '/price-history',
  // Admin → Branch Stock. Same reason '/geofencing' is spelled out below: the
  // screen edits branch data but is admin-only, and naming it '/branch-…' would
  // have handed it to the '/branch-' rule and locked admins out of it.
  '/stock-control',
  // Admin → Production Stock. See ROUTES.ADMIN_PRODUCTION_STOCK.
  '/admin-production-stock',
  // Admin → Branch Locations. Named '/geofencing' rather than '/branch-locations'
  // precisely so it does not collide with the '/branch-' rule below, which would
  // have bounced super admins off their own screen. See ROUTES.BRANCH_LOCATIONS.
  '/geofencing',
  // Admin → Security. Login History for every account, the live session roster,
  // and the buttons that sign somebody else out. Guarded here as well as in the
  // API, which re-decides every one of those calls against the JWT — this line
  // only keeps a non-admin from loading a screen whose every request would 403.
  '/security',
  // Admin → Daily Sale Records. Named '/daily-sale-records' rather than anything
  // beginning '/branch-' precisely so it does not fall to the '/branch-' rule
  // below, which would bounce super admins off their own board. See
  // ROUTES.DAILY_SALE_RECORDS.
  '/daily-sale-records',
  // Admin → Database Backup. Backup status, history, verify and short-lived
  // download links; the API refuses anyone but a super admin on every one of
  // those calls, this line only keeps the screen from 403-ing at a non-admin.
  '/database-backup',
];

function isPublic(pathname: string): boolean {
  return PUBLIC_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

/**
 * Where the current identity should be, or null if the current path is already fine.
 * Pure, so the routing rules can be read in one place without the effect around them.
 */
export function redirectFor(
  pathname: string,
  user: { role: string; mustChangePassword: boolean } | null
): string | null {
  if (!user) {
    // Not authenticated — everything except the public pages goes to /login.
    return isPublic(pathname) ? null : '/login';
  }

  // Before every signed-in rule, including the forced password change: see
  // SUPPLIER_PORTAL_PATH.
  if (pathname === SUPPLIER_PORTAL_PATH || pathname.startsWith(`${SUPPLIER_PORTAL_PATH}/`)) return null;

  const home = getRoleHome(user.role);

  // Forced password change gate — blocks all app routes until a new password is
  // set. Must come before normal role routing.
  if (user.mustChangePassword) {
    return pathname === '/change-password' ? null : '/change-password';
  }
  // Not required → keep users out of the change-password screen.
  if (pathname === '/change-password') return home;

  // Signed in: '/', '/login' and '/finance-login' all land on the role's home.
  // Bouncing an already-signed-in finance user off their own login screen is the
  // same courtesy /login gets, and it stops the "sign in, hit back, see the form
  // again" loop.
  if (pathname === '/' || pathname === '/login' || pathname === '/finance-login') return home;

  // /reset-password stays reachable while signed in: recovery establishes a real
  // session, so bouncing it to the role home would break the reset flow.
  if (pathname.startsWith('/reset-password')) return null;

  // An admin works finance queries inside the Support Center; the standalone
  // Finance Help Desk page is the Finance roles' own. Old links and bookmarks
  // land where the queue now is rather than on a page the menu no longer offers.
  if (user.role === 'super_admin' && pathname.startsWith(ROUTES.FINANCE_HELP_DESK)) {
    return `${ROUTES.SUPPORT_CENTER}?source=finance`;
  }

  // The Production and Finance Dashboards are sections of the Admin Dashboard for
  // a super admin. Old menu links and bookmarks scroll to the matching section.
  if (user.role === 'super_admin' && pathname === ROUTES.PRODUCTION_DASHBOARD) {
    return `${ROUTES.DASHBOARD}?section=production`;
  }
  if (user.role === 'super_admin' && pathname === ROUTES.FINANCE_DASHBOARD) {
    return `${ROUTES.DASHBOARD}?section=finance`;
  }

  // An Accountant has no Daily Ledger (see ACCOUNTANT_NAV); an old link or
  // bookmark lands on their dashboard.
  if (user.role === 'accountant' && pathname.startsWith(ROUTES.FINANCE_LEDGER)) return home;

  const wrongRole =
    (ADMIN_PREFIXES.some((p) => pathname.startsWith(p)) && user.role !== 'super_admin') ||
    (pathname.startsWith('/branch-') && !isBranchRole(user.role)) ||
    (pathname.startsWith('/production-') && user.role !== 'production_user') ||
    // Finance Ledger. The only prefix rule that admits MORE than one role: all
    // four finance roles plus Super Admin, who the brief grants report access.
    // What each may actually do on those screens is decided per action by
    // financeCan(), and independently re-decided by the API — the difference
    // between a Read Only Auditor and a Finance Admin is not a routing concern.
    (pathname.startsWith('/finance-') && !canAccessFinance(user.role)) ||
    // Dry Items Store. Store keeper and Admin; Finance reads part of it; the
    // two admin-only pages (Accounts, Settings) sit under the same prefix.
    (pathname.startsWith('/store-') && !canOpenStorePage(user.role, pathname));

  return wrongRole ? home : null;
}

function FullScreenLoader() {
  return (
    <div className="flex min-h-dvh items-center justify-center bg-background">
      <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
    </div>
  );
}

export function RouteGuard({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  // `trailingSlash: true` means this can arrive as '/login/'; every rule below is
  // written against the unslashed form used in ROUTES.
  const pathname = normalizePath(usePathname());
  const { user, loading } = useAuth();

  const target = loading
    ? null
    : redirectFor(pathname, user ? { role: user.role, mustChangePassword: user.mustChangePassword } : null);

  useEffect(() => {
    if (target) router.replace(target);
  }, [target, router]);

  // Hold the screen while the persisted session is being read, and while a
  // redirect is in flight — rendering the page underneath would flash a
  // dashboard the user is about to be bounced off.
  if (loading || target) return <FullScreenLoader />;

  return <>{children}</>;
}
