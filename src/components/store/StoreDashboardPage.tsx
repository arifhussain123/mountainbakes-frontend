'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Check, ClipboardCheck, Clock, PackageCheck, PackagePlus, ShoppingCart, Tag, Truck, type LucideIcon } from 'lucide-react';
import type { StoreDashboard, StorePlan } from '@mb/shared';
import { STORE_ORDER_NOW_DAYS, STORE_ORDER_SOON_DAYS, storePlanState } from '@mb/shared';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { useStoreDashboard, useStorePlan } from '@/lib/store';
import { cn } from '@/lib/utils';
import { ROUTES } from '@/utils/routes';
import { canOpenStorePage } from '@/utils/storeAccess';
import {
  Card, ErrorBlock, HeroStrip, StorePage, addDays, daysText, fd, linkBtn, num, plural, qty, rs, titleCase, useStoreSession,
} from './parts';
import { changePct, needsOrder } from './plan-model';
import { StoreOverTime } from './StoreOverTime';

/**
 * Today (Figma: "Today" / "Phone · Today"). The day's figures, how long each
 * item will last, what to do first, the week's receipts and issues, and what
 * expires soon. The older range tables open below. Values are batch cost and
 * never reach Finance.
 */

/** Days the longest bar stands for; an item that lasts longer fills it. */
const FULL_DAYS = 15;
/** Items shown before "Show all". */
const FEW = 8;
/** A count older than this is due again. */
const COUNT_EVERY = 7;

export function StoreDashboardPage() {
  const session = useStoreSession();
  const { token, can, today, role } = session;
  const weekFrom = today ? addDays(today, -6) : '';
  const dayQ = useStoreDashboard(token, weekFrom, today, 'day');
  const planQ = useStorePlan(token);
  const [more, setMore] = useState(false);
  const d = dayQ.data;
  const plan = planQ.data;

  return (
    <StorePage
      session={session}
      title={greeting()}
      subtitle={longDate(today)}
      needs="reports"
      actions={
        <>
          {can('receive') && <Link href={ROUTES.STORE_RECEIVING} className={linkBtn()}><PackagePlus className="mr-1.5 size-4" />Receive stock</Link>}
          {can('plan') && <Link href={ROUTES.STORE_COUNT} className={linkBtn('outline')}><ClipboardCheck className="mr-1.5 size-4" />Count stock</Link>}
        </>
      }
    >
      {dayQ.isError ? (
        <ErrorBlock error={dayQ.error} onRetry={() => void dayQ.refetch()} />
      ) : d ? (
        <HeroStrip figures={[
          { value: rs(d.stockValue), label: 'Stock value' },
          { value: `${d.itemsInStock} of ${d.itemsActive}`, label: 'Items in stock' },
          { value: rs(d.receivedToday.amount), label: 'Received today' },
          { value: rs(d.issuedToday.value), label: 'Issued today' },
        ]} />
      ) : <Skeleton className="h-24 rounded-3xl" />}

      {planQ.isError && <ErrorBlock error={planQ.error} onRetry={() => void planQ.refetch()} />}
      <div className="grid items-start gap-5 min-[1100px]:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        {plan ? <HowLong plan={plan} className="max-[1099px]:order-2" /> : !planQ.isError && <Skeleton className="h-96 rounded-2xl" />}
        {d && plan ? <DoFirst d={d} plan={plan} role={role} canPlan={can('plan')} canDecide={can('plan.approve')} /> : !planQ.isError && !dayQ.isError && <Skeleton className="h-96 rounded-2xl" />}
        {d ? <Week rows={d.movement} from={weekFrom} className="max-[1099px]:order-3" /> : null}
        {plan ? <Expiring plan={plan} className="max-[1099px]:order-4" /> : null}
      </div>

      <Button variant="outline" className="self-start" aria-expanded={more} onClick={() => setMore(!more)}>
        {more ? 'Hide stock over time' : 'Show stock over time'}
      </Button>
      {more && <StoreOverTime token={token} today={today} />}
    </StorePage>
  );
}

function greeting(): string {
  const h = Number(new Date().toLocaleString('en-GB', { hour: '2-digit', hour12: false, timeZone: 'Asia/Karachi' }));
  return h >= 4 && h < 12 ? 'Good morning' : h >= 12 && h < 17 ? 'Good afternoon' : 'Good evening';
}

/** Friday, 25 December 2026 */
function longDate(d: string): string {
  if (!d) return '';
  return new Date(`${d}T00:00:00Z`).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
}

function HowLong({ plan, className }: { plan: StorePlan; className?: string }) {
  const [all, setAll] = useState(false);
  // The API sends the shortest first and unused items last; an empty shelf leads.
  const rows = [...plan.items].sort((a, b) => Number(b.availableQty <= 0) - Number(a.availableQty <= 0));
  const shown = all ? rows : rows.slice(0, FEW);
  const now = plan.items.some((p) => p.daysLeft !== null);
  return (
    <Card className={cn('p-5 sm:p-6', className)}>
      <h2 className="text-xl font-bold">How long will stock last?</h2>
      <p className="text-[15px] text-muted-foreground">
        {now ? `From the last 14 days of use. Order before the bar reaches the dark line (${STORE_ORDER_NOW_DAYS} days).` : 'This fills in once stock is issued to Production.'}
      </p>
      <ul className="mt-4 flex flex-col gap-4">
        {shown.map((p) => {
          const st = storePlanState(p);
          const share = p.availableQty <= 0 ? 0 : p.daysLeft === null ? 1 : Math.min(1, p.daysLeft / FULL_DAYS);
          return (
            <li key={p.itemId} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1.5 text-[15px] sm:grid-cols-[150px_minmax(0,1fr)_110px]">
              <Link href={`${ROUTES.STORE_LEDGER}?item=${p.itemId}`} className="truncate font-bold hover:underline">{titleCase(p.name)}</Link>
              <span className="relative h-5 max-sm:order-3 max-sm:col-span-2" aria-hidden>
                <span className="absolute inset-0 overflow-hidden rounded-md bg-[#fbe7db] dark:bg-white/10">
                  <span className={cn('block h-full rounded-md', st === 'out' || st === 'now' ? 'bg-[#c8102e]' : st === 'soon' ? 'bg-[#f8b92b]' : 'bg-[#d9b7a4]')} style={{ width: `${share * 100}%` }} />
                </span>
                <span className="absolute -inset-y-1 w-0.5 bg-foreground" style={{ left: `${(STORE_ORDER_NOW_DAYS / FULL_DAYS) * 100}%` }} />
              </span>
              <b className="text-right tabular-nums">{daysText(p)}</b>
            </li>
          );
        })}
      </ul>
      {rows.length === 0 && <p className="text-[15px] text-muted-foreground">No dry items yet.</p>}
      {rows.length > FEW && (
        <button type="button" onClick={() => setAll(!all)} className="mt-3 min-h-11 text-[15px] font-bold text-primary hover:underline">
          {all ? 'Show fewer' : `Show all ${rows.length}`}
        </button>
      )}
    </Card>
  );
}

interface Job { icon: LucideIcon; title: string; sub: string; action: string; href: string; main?: boolean }

const names = (list: Array<{ name: string }>) => list.slice(0, 3).map((x) => titleCase(x.name)).join(', ') + (list.length > 3 ? ` and ${list.length - 3} more` : '');

function DoFirst({ d, plan, role, canPlan, canDecide }: { d: StoreDashboard; plan: StorePlan; role: string; canPlan: boolean; canDecide: boolean }) {
  const today = plan.day;
  const toOrder = plan.items.filter(needsOrder);
  const urgent = toOrder.filter((p) => storePlanState(p) !== 'soon');
  const oldest = d.waiting.filter((w) => w.status === 'pending_review').map((w) => w.requiredDate).sort()[0];
  const first = plan.expiring[0];
  const dearer = plan.items
    .map((p) => ({ p, pct: p.lastReceivedOn && p.price && p.lastReceivedOn > addDays(today, -7) ? changePct({ price: p.price, holds: p.packageQty }, { price: p.previousPrice, holds: p.packageQty }) : null }))
    .filter((x): x is { p: typeof x.p; pct: number } => x.pct !== null && x.pct > 0)
    .sort((a, b) => b.pct - a.pct)[0];
  const countDue = !plan.lastCountDate || plan.lastCountDate <= addDays(today, -COUNT_EVERY);

  const jobs: Job[] = [
    ...(canDecide && plan.pendingReorders ? [{ icon: Check, title: `${plural(plan.pendingReorders, 'order')} to approve`, sub: 'Sent by the Store', action: 'Review', href: ROUTES.STORE_REORDER, main: true }] : []),
    ...(canDecide && plan.pendingPurchaseOrders ? [{ icon: Check, title: `${plural(plan.pendingPurchaseOrders, 'purchase order')} to approve`, sub: 'Written by the Store', action: 'Review', href: ROUTES.STORE_PURCHASE_ORDERS, main: true }] : []),
    ...(canDecide && plan.pendingCounts ? [{ icon: Check, title: `${plural(plan.pendingCounts, 'stock count')} to approve`, sub: 'Stock changes only when you approve', action: 'Review', href: ROUTES.STORE_COUNT, main: true }] : []),
    ...(plan.dueOrders[0] ? [{
      icon: Truck, title: plan.dueOrders.length === 1 ? `${plan.dueOrders[0].supplierName} should deliver` : `${plan.dueOrders.length} deliveries are due`,
      sub: plan.dueOrders[0].expectedDate < today ? `${plan.dueOrders[0].poNo} was expected ${fd(plan.dueOrders[0].expectedDate)}` : `${plan.dueOrders[0].poNo} is expected today`,
      action: 'See', href: `${ROUTES.STORE_PURCHASE_ORDERS}?id=${plan.dueOrders[0].id}`,
    }] : []),
    ...(toOrder.length ? [{
      icon: ShoppingCart, title: urgent.length ? `Order ${plural(urgent.length, 'item')} today` : `Order ${plural(toOrder.length, 'item')} this week`,
      sub: names(urgent.length ? urgent : toOrder), action: canPlan ? 'Order' : 'See', href: canPlan ? ROUTES.STORE_REORDER : ROUTES.STORE_STOCK, main: canPlan && !canDecide,
    }] : []),
    ...(d.pending.demands ? [{
      icon: PackageCheck, title: `${plural(d.pending.demands, 'demand')} waiting`,
      sub: oldest ? (oldest < today ? `Oldest was needed by ${fd(oldest)}` : `First is needed by ${fd(oldest)}`) : `${plural(d.pending.lines, 'line')} to decide`,
      action: 'Review', href: ROUTES.STORE_APPROVAL,
    }] : []),
    ...(d.approved.demands ? [{ icon: PackageCheck, title: `${plural(d.approved.demands, 'demand')} ready to issue`, sub: `Worth ${rs(d.committedValue)}`, action: 'Issue', href: ROUTES.STORE_APPROVAL }] : []),
    ...(first ? [{
      icon: Clock, title: first.daysLeft < 0 ? `${titleCase(first.itemName)} has expired` : `Use ${titleCase(first.itemName)} before ${fd(first.expiryDate)}`,
      sub: `${qty(first.remainingQty, first.baseUnit)} in batch ${first.batchNo}`, action: 'See', href: `${ROUTES.STORE_STOCK}?show=expiring`,
    }] : []),
    ...(canPlan && countDue && !plan.pendingCounts && plan.items.length ? [{
      icon: ClipboardCheck, title: 'Weekly stock count', sub: plan.lastCountDate ? `Last counted ${fd(plan.lastCountDate)}` : 'Not counted yet', action: 'Start', href: ROUTES.STORE_COUNT,
    }] : []),
    ...(dearer ? [{ icon: Tag, title: `${titleCase(dearer.p.name)} price went up`, sub: `${num(dearer.pct)}% more than the time before`, action: 'Check', href: `${ROUTES.STORE_PRICES}?item=${dearer.p.itemId}` }] : []),
  ].filter((j) => canOpenStorePage(role, j.href.split('?')[0]!));

  return (
    <Card className="p-5 max-[1099px]:order-1 sm:p-6">
      <h2 className="text-xl font-bold">Do these first</h2>
      {jobs.length === 0 && <p className="pt-3 text-[15px] text-muted-foreground">Nothing is waiting. No item is low.</p>}
      <ul className="mt-3 divide-y divide-border border-t border-border">
        {jobs.map((j) => (
          <li key={j.title} className="flex items-center gap-3 py-3.5">
            <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-[#fcebbf] text-[#7c0a20]"><j.icon aria-hidden className="size-5" /></span>
            <span className="min-w-0 flex-1">
              <b className="block text-[15px] leading-snug">{j.title}</b>
              <span className="block text-sm text-muted-foreground">{j.sub}</span>
            </span>
            <Link href={j.href} aria-label={`${j.action}: ${j.title}`} className={linkBtn(j.main ? 'default' : 'outline', 'shrink-0')}>{j.action}</Link>
          </li>
        ))}
      </ul>
    </Card>
  );
}

/** Received and issued value for each of the last seven days. */
function Week({ rows, from, className }: { rows: StoreDashboard['movement']; from: string; className?: string }) {
  const days = Array.from({ length: 7 }, (_, i) => {
    const k = addDays(from, i);
    const m = rows.find((x) => x.k.slice(0, 10) === k);
    return { k, received: m?.received ?? 0, issued: m?.issued ?? 0 };
  });
  const max = Math.max(1, ...days.flatMap((x) => [x.received, x.issued]));
  const day = (k: string) => new Date(`${k}T00:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', timeZone: 'UTC' });
  const quiet = days.every((x) => !x.received && !x.issued);
  return (
    <Card className={cn('p-5 sm:p-6', className)}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-xl font-bold">In and out this week</h2>
          <p className="text-[15px] text-muted-foreground">{quiet ? 'Nothing came in or went out.' : `Value in rupees. The tallest bar is ${rs(max)}.`}</p>
        </div>
        <div className="flex gap-4 text-sm font-semibold">
          <span className="flex items-center gap-1.5"><i className="size-3 rounded-sm bg-[#f8b92b]" />Received</span>
          <span className="flex items-center gap-1.5"><i className="size-3 rounded-sm bg-[#c8102e]" />Issued</span>
        </div>
      </div>
      <ul className="mt-5 grid grid-cols-7 gap-1">
        {days.map((x) => (
          <li key={x.k} title={`${fd(x.k)}: received ${rs(x.received)}, issued ${rs(x.issued)}`} className="flex flex-col items-center gap-2">
            <span className="flex h-28 items-end gap-1" aria-hidden>
              <i className="w-3.5 rounded-t bg-[#f8b92b] sm:w-4" style={{ height: `${(x.received / max) * 100}%` }} />
              <i className="w-3.5 rounded-t bg-[#c8102e] sm:w-4" style={{ height: `${(x.issued / max) * 100}%` }} />
            </span>
            <span className="text-sm text-muted-foreground">{day(x.k)}</span>
            <span className="sr-only">Received {rs(x.received)}, issued {rs(x.issued)}</span>
          </li>
        ))}
      </ul>
    </Card>
  );
}

function Expiring({ plan, className }: { plan: StorePlan; className?: string }) {
  const rows = plan.expiring.slice(0, 5);
  return (
    <Card className={cn('p-5 sm:p-6', className)}>
      <h2 className="text-xl font-bold">Expiring soon</h2>
      {rows.length === 0 && <p className="pt-2 text-[15px] text-muted-foreground">No batch expires in the next 30 days. Batches without an expiry date are not checked.</p>}
      <ul className="mt-3 divide-y divide-border border-t border-border">
        {rows.map((b) => (
          <li key={b.id} className="flex items-center justify-between gap-3 py-3">
            <span className="min-w-0">
              <b className="block truncate text-[15px]">{titleCase(b.itemName)}</b>
              <span className="text-sm text-muted-foreground">{qty(b.remainingQty, b.baseUnit)}, batch {b.batchNo}</span>
            </span>
            <span className="whitespace-nowrap text-right">
              <b className={cn('block text-[15px]', b.daysLeft <= STORE_ORDER_SOON_DAYS ? 'text-[#a00d25] dark:text-red-300' : '')}>{b.daysLeft < 0 ? 'Expired' : b.daysLeft === 0 ? 'Today' : plural(b.daysLeft, 'day')}</b>
              <span className="text-sm text-muted-foreground">{fd(b.expiryDate)}</span>
            </span>
          </li>
        ))}
      </ul>
      {plan.expiring.length > rows.length && <p className="pt-2 text-sm text-muted-foreground">{plan.expiring.length - rows.length} more in Stock.</p>}
    </Card>
  );
}
