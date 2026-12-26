'use client';

import { Fragment, useEffect, useId, useRef, useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { usePathname } from 'next/navigation';
import { useAuth } from '@/hooks/useAuth';
import { useSettings } from '@/hooks/useSettings';
import { useAppStore } from '@/stores/useAppStore';
import { cn } from '@/lib/utils';
import { ChevronLeft, ChevronRight, LogOut } from '@/utils/icons';
import { getNavItems, isNavGroupActive, isNavItemActive, type NavItem } from '@/utils/sidebar';
import { ROUTES } from '@/utils/routes';
import { needsOrder } from '@/components/store/plan-model';
import { useStoreDemandCounts, useStorePlan } from '@/lib/store';
import { COMPANY_NAME } from '@/utils/constants';
import { IMAGES } from '@/utils/images';
import { Button } from '@/components/ui/button';
import { Sheet, SheetContent, SheetTitle } from '@/components/ui/sheet';
import { dayLabel } from '@/components/dashboard/branch-v2/model';
import { businessDateStr } from '@mb/shared';
import { CalendarDays, Store } from 'lucide-react';
import { toast } from 'sonner';
import { useRouter } from 'next/navigation';

/**
 * Role navigation.
 *
 * Rendered twice from one definition: as a static `<aside>` at md+, and inside a
 * left Sheet below md. The mobile drawer used to be hand-rolled here — a fixed
 * overlay plus a translate-x transition — which meant no focus trap, no Esc, no
 * scroll lock, and an `aria-hidden`-less panel that screen readers walked into
 * while it was off-screen. The Sheet primitive (already in the codebase, just
 * unused) provides all of that.
 */
export function Sidebar() {
  const { sidebarOpen, setSidebarOpen } = useAppStore();

  return (
    <>
      {/* Desktop / tablet: always visible, part of the flex row. */}
      <aside className="rg-sidebar no-print hidden md:flex w-64 flex-shrink-0 flex-col bg-sidebar text-sidebar-foreground">
        <SidebarBody />
      </aside>

      {/* Mobile: drawer. */}
      <Sheet open={sidebarOpen} onOpenChange={setSidebarOpen}>
        <SheetContent
          side="left"
          showCloseButton={false}
          className="rg-sidebar md:hidden w-64 max-w-[85vw] gap-0 bg-sidebar p-0 text-sidebar-foreground sm:max-w-[85vw]"
        >
          <SheetTitle className="sr-only">Navigation</SheetTitle>
          <SidebarBody onNavigate={() => setSidebarOpen(false)} />
        </SheetContent>
      </Sheet>
    </>
  );
}

/**
 * The sidebar's contents, independent of how it is presented.
 *
 * `onNavigate` fires after a link tap and is how the mobile drawer closes itself.
 * The desktop aside passes nothing, so the previous `window.innerWidth < 768`
 * check inside the click handler is gone — presentation decides the behaviour
 * rather than each link re-measuring the viewport.
 */
function SidebarBody({ onNavigate }: { onNavigate?: () => void }) {
  const { user, logout } = useAuth();
  const { settings, isPending: settingsPending } = useSettings();
  const pathname = usePathname();
  const router = useRouter();

  if (!user) return null;
  const navItems = getNavItems(user.role);
  // Only the phone drawer passes onNavigate. It lists screens as full-width
  // rows with dividers and a chevron; the desktop aside keeps its rounded pills.
  const drawer = Boolean(onNavigate);

  async function handleLogout() {
    await logout();
    toast.success('Signed out');
    router.push('/login');
  }

  return (
    <>
      {/* Brand */}
      <div className="flex items-center gap-3 px-5 pb-3 pt-5 [&_.mb-logo]:size-11">
        {settingsPending ? (
          // Settings haven't resolved yet — hold a neutral, same-sized
          // placeholder rather than committing to the generic fallback logo,
          // which would otherwise flash and get replaced once a custom
          // `logoUrl` (if any) arrives.
          <div
            aria-hidden
            className="size-11 flex-shrink-0 animate-pulse rounded-full bg-sidebar-accent"
          />
        ) : settings?.logoUrl ? (
          <Image
            src={settings.logoUrl}
            alt={settings.companyName || 'Logo'}
            width={64}
            height={64}
            className="mb-logo h-16 w-16 flex-shrink-0 rounded-full object-cover"
            priority
            unoptimized
          />
        ) : (
          // `mb-logo`: a white ring and soft shadow in the phone drawer (globals.css).
          <div className="mb-logo flex h-16 w-16 flex-shrink-0 items-center justify-center overflow-hidden rounded-full bg-primary">
            <Image
              src={IMAGES.logo}
              alt={settings?.companyName || COMPANY_NAME}
              width={64}
              height={64}
              className="h-full w-full object-cover"
              priority
              unoptimized
            />
          </div>
        )}
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-bold leading-tight text-sidebar-foreground">
            {settings?.companyName || COMPANY_NAME}
          </p>
          <p className="text-xs capitalize opacity-60">{user.role === 'store_user' ? 'Dry Items Store' : user.role.replace('_', ' ')}</p>
        </div>

        {/* Drawer-only: collapse the sheet. Sheet also closes on backdrop tap and
            Esc, but a visible affordance is what people reach for on a phone. */}
        {onNavigate && (
          <Button
            variant="ghost"
            size="icon"
            aria-label="Close navigation"
            className="h-7 w-7 flex-shrink-0 text-sidebar-foreground hover:bg-sidebar-accent"
            onClick={onNavigate}
          >
            <ChevronLeft className="h-4 w-4" />
          </Button>
        )}
      </div>

      {/* Branch name for branch managers */}
      {user.branchName && (
        <div className="mx-3 mb-1 flex items-center gap-2.5 rounded-xl border border-sidebar-border bg-sidebar-accent/50 px-3 py-2.5">
          <span aria-hidden className="grid size-8 shrink-0 place-items-center rounded-lg bg-sidebar-accent text-primary">
            <Store className="size-4" />
          </span>
          <div className="min-w-0">
            <p className="text-xs text-muted-foreground">Your branch</p>
            <p className="truncate text-[13px] font-semibold">{user.branchName}</p>
          </div>
        </div>
      )}

      {/* Navigation */}
      <nav className={cn('flex-1 overflow-y-auto', drawer ? 'py-2' : 'px-3 py-4')}>
        <div className={drawer ? 'divide-y divide-sidebar-border' : 'space-y-0.5'}>
          {navItems.map((item, i) => {
            const heading = item.section && item.section !== navItems[i - 1]?.section ? item.section : null;
            return (
              <Fragment key={item.children?.length ? item.label : item.href}>
                {heading && <p className={cn('text-xs font-medium text-muted-foreground', drawer ? 'px-6 pb-2 pt-4' : 'px-3 pb-1.5 pt-4 first:pt-0')}>{heading}</p>}
                {item.children?.length
                  ? <NavGroup item={item} pathname={pathname} drawer={drawer} onNavigate={onNavigate} />
                  : <NavLink item={item} pathname={pathname} drawer={drawer} onNavigate={onNavigate} />}
              </Fragment>
            );
          })}
        </div>
      </nav>

      {/* Branch: which business day the shop is working in. */}
      {user.branchName && <BusinessDay />}

      {/* Footer */}
      <div className="border-t border-sidebar-border p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        <div className="px-3 pb-1">
          <p className="truncate text-xs font-medium text-sidebar-foreground">{user.displayName}</p>
          <p className="truncate text-xs opacity-50">{user.email}</p>
        </div>
        <button
          onClick={handleLogout}
          className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium text-sidebar-foreground transition-colors hover:bg-sidebar-accent"
        >
          <LogOut className="h-4 w-4" />
          Sign Out
        </button>
      </div>
    </>
  );
}

/** The day every figure is filed under: it changes at 2 AM, not at midnight. */
function BusinessDay() {
  return (
    <div className="mx-3 mb-3 rounded-xl bg-sidebar-accent px-3 py-2.5 text-sidebar-accent-foreground">
      <p className="flex items-center gap-1.5 text-[13px] font-semibold">
        <CalendarDays aria-hidden className="size-4" /> {dayLabel(businessDateStr())}
      </p>
      <p className="mt-0.5 text-xs opacity-80">Business day, until 2:00 AM</p>
    </div>
  );
}

interface NavRowProps {
  item: NavItem;
  pathname: string;
  drawer: boolean;
  onNavigate?: () => void;
}

const rowClass = (drawer: boolean, active: boolean, nested: boolean) =>
  cn(
    'flex w-full items-center gap-3 text-left text-sm font-medium transition-colors',
    drawer ? 'px-6 py-3' : 'rounded-lg px-3 py-2',
    nested && (drawer ? 'pl-12' : 'py-2 pl-9'),
    active
      ? 'rg-nav-active bg-primary text-white'
      : 'text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground'
  );

function NavLink({ item, pathname, drawer, onNavigate, nested = false }: NavRowProps & { nested?: boolean }) {
  const Icon = item.icon;
  const active = isNavItemActive(pathname, item.href);
  return (
    <Link href={item.href} onClick={onNavigate} aria-current={active ? 'page' : undefined} className="block">
      <div className={rowClass(drawer, active, nested)}>
        <Icon className="h-4 w-4 flex-shrink-0" />
        <span className="min-w-0 flex-1 truncate">{item.label}</span>
        {item.href === ROUTES.STORE_APPROVAL && <StoreWaiting />}
        {item.href === ROUTES.STORE_REORDER && <StoreWaiting kind="order" />}
        {drawer && <ChevronRight aria-hidden className="h-4 w-4 flex-shrink-0 opacity-60" />}
      </div>
    </Link>
  );
}

/** The waiting count, for the Store keeper only. */
function StoreWaiting({ kind }: { kind?: 'order' }) {
  const { user } = useAuth();
  if (user?.role !== 'store_user') return null;
  return kind === 'order' ? <ToOrder /> : <WaitingDemand />;
}

/** How many items should be ordered today or this week and are not on order yet. */
function ToOrder() {
  const { token } = useAuth();
  const items = useStorePlan(token ?? '').data?.items ?? [];
  return <Count n={items.filter(needsOrder).length} what="to order" />;
}

/** How many Production demands wait for the Store's decision. Nothing at zero. */
function WaitingDemand() {
  const { token } = useAuth();
  // To approve or to issue, as the page itself counts them.
  const c = useStoreDemandCounts(token ?? '').data;
  const n = (c?.pending_review ?? 0) + (c?.ready_to_issue ?? 0);
  return <Count n={n} what="waiting" />;
}

function Count({ n, what }: { n: number; what: string }) {
  if (!n) return null;
  return (
    <span className="ml-auto flex h-[22px] min-w-[26px] items-center justify-center rounded-full bg-[#d8b26a] px-1.5 text-xs font-bold tabular-nums text-[#11211f] [.rg-nav-active_&]:bg-[#084744] [.rg-nav-active_&]:text-white">
      {n}<span className="sr-only"> {what}</span>
    </span>
  );
}

/**
 * A heading that opens its pages underneath it. It starts open on one of those
 * pages; after a tap, the person's choice wins.
 */
function NavGroup({ item, pathname, drawer, onNavigate }: NavRowProps) {
  const [choice, setChoice] = useState<boolean | null>(null);
  const listId = useId();
  const Icon = item.icon;
  const open = choice ?? isNavGroupActive(pathname, item);
  const box = useRef<HTMLDivElement>(null);
  // The menu is long and starts at the top on every page, so an open sub-list
  // would otherwise sit below the fold.
  useEffect(() => {
    if (open) box.current?.scrollIntoView({ block: 'nearest' });
  }, [open]);
  return (
    <div ref={box}>
      <button type="button" aria-expanded={open} aria-controls={listId} onClick={() => setChoice(!open)} className={rowClass(drawer, false, false)}>
        <Icon className="h-4 w-4 flex-shrink-0" />
        <span className="min-w-0 flex-1 truncate">{item.label}</span>
        <ChevronRight aria-hidden className={cn('h-4 w-4 flex-shrink-0 opacity-60 transition-transform', open && 'rotate-90')} />
      </button>
      <div id={listId} hidden={!open} className={drawer ? 'divide-y divide-sidebar-border border-t border-sidebar-border' : 'mt-1 space-y-1'}>
        {item.children?.map((c) => (
          <NavLink key={c.href} item={c} pathname={pathname} drawer={drawer} onNavigate={onNavigate} nested />
        ))}
      </div>
    </div>
  );
}
