'use client';

import Link from 'next/link';
import { formatDistanceToNow } from 'date-fns';
import type { Order } from '@mb/shared';

import { OrderStatusBadge } from '@/components/orders/OrderStatusBadge';
import { Skeleton } from '@/components/ui/skeleton';
import { useNotifications } from '@/hooks/useNotifications';
import { useResourceList } from '@/lib/data-engine/useResource';
import { defaultListState } from '@/lib/data-engine/listState';
import { useStockRows } from '@/lib/queries';
import { ROUTES } from '@/utils/routes';
import { cn } from '@/lib/utils';

import { Panel, PanelEmpty, SectionError } from './parts';
import { barPct } from './model';

const LOWEST = 6;
const RECENT = 6;

const LINK =
  'rounded text-[13px] font-semibold text-primary hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none max-md:py-2';

/**
 * The products with the fewest pieces left. There is no "low" mark in the
 * records to compare against, so this ranks what is there and says how much of
 * today's stock remains; it does not claim that a product is low.
 */
export function LowestStock({ token }: { token: string }) {
  const q = useStockRows(token);
  const rows = (q.data ?? [])
    // On sale, and held or moved today: a product the shop does not keep is not "nearly out".
    .filter((r) => r.isActive && (r.opening > 0 || r.newQty > 0 || r.balance > 0))
    .sort((a, b) => a.balance - b.balance)
    .slice(0, LOWEST);

  if (q.isError && !q.data) {
    return <SectionError what="stock" onRetry={() => q.refetch()} retrying={q.isFetching} />;
  }
  return (
    <Panel title="Lowest stock" note="Fewest pieces left today" aside={<Link className={LINK} href={ROUTES.BRANCH_STOCK}>All stock</Link>}>
      {q.isPending ? (
        <Rows n={LOWEST} />
      ) : rows.length === 0 ? (
        <PanelEmpty>No stock in the shop yet today.</PanelEmpty>
      ) : (
        <ul className="divide-y">
          {rows.map((r) => {
            const had = r.opening + r.newQty;
            return (
              <li key={r.productId} className="py-2.5 first:pt-0 last:pb-0">
                <div className="flex items-baseline justify-between gap-3 text-[13px]">
                  <span className="min-w-0 truncate font-medium" title={r.productName}>{r.productName}</span>
                  <span className={cn('shrink-0 font-semibold tabular-nums', r.balance <= 0 && 'text-destructive')}>
                    {r.balance <= 0 ? 'None left' : `${r.balance.toLocaleString()} left`}
                  </span>
                </div>
                <div className="mt-1.5 flex items-center gap-3">
                  <div aria-hidden className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted">
                    <div className="h-full rounded-full bg-chart-3" style={{ width: `${barPct(r.balance, had)}%`, minWidth: r.balance > 0 ? 4 : 0 }} />
                  </div>
                  <span className="shrink-0 text-xs text-muted-foreground tabular-nums">of {had.toLocaleString()}</span>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </Panel>
  );
}

const NEWEST = defaultListState({ sort: { key: 'createdAt', direction: 'desc' } });

export function RecentOrders({ money }: { money: (n: number) => string }) {
  const q = useResourceList<Order>('orders', NEWEST);
  const rows = (q.data?.data ?? []).slice(0, RECENT);

  if (q.isError && !q.data) {
    return <SectionError what="recent orders" onRetry={() => q.refetch()} retrying={q.isFetching} />;
  }
  return (
    <Panel
      title="Recent orders"
      note="The newest first"
      aside={<Link className={LINK} href={ROUTES.BRANCH_ORDERS}>All orders</Link>}
      bodyClassName="px-0 pb-0"
    >
      {q.isPending ? (
        <div className="px-4 pb-4"><Rows n={RECENT} /></div>
      ) : rows.length === 0 ? (
        <PanelEmpty>No orders yet.</PanelEmpty>
      ) : (
        <ul className="divide-y border-t">
          {rows.map((o) => (
            <li key={o.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 px-4 py-3 text-[13px] md:grid-cols-[minmax(0,1.3fr)_minmax(0,0.8fr)_100px_110px]">
              <div className="min-w-0">
                <p className="truncate font-medium">{o.customerName}</p>
                <p className="truncate text-xs text-muted-foreground">{o.orderNumber}</p>
              </div>
              <span className="text-xs text-muted-foreground max-md:hidden">
                {o.createdAt ? formatDistanceToNow(new Date(o.createdAt), { addSuffix: true }) : ''}
              </span>
              <span className="max-md:order-last max-md:col-start-2 max-md:justify-self-end"><OrderStatusBadge status={o.status} /></span>
              <span className="text-right font-semibold tabular-nums">{money(o.grandTotal ?? 0)}</span>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

export function LatestNotes() {
  const { notifications, markAsRead } = useNotifications();
  const rows = notifications.slice(0, 4);
  return (
    <Panel title="Notifications" bodyClassName="px-2 pt-2 pb-2">
      {rows.length === 0 ? (
        <PanelEmpty>Nothing new.</PanelEmpty>
      ) : (
        <ul>
          {rows.map((n) => (
            <li key={n.id}>
              <button
                type="button"
                onClick={() => markAsRead(n.id)}
                className="flex w-full items-start gap-2.5 rounded-lg px-2 py-2 text-left hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
              >
                <span aria-hidden className={cn('mt-1.5 size-2 shrink-0 rounded-full', n.isRead ? 'bg-border' : 'bg-primary')} />
                <span className="min-w-0">
                  <span className={cn('block truncate text-[13px]', n.isRead ? 'text-muted-foreground' : 'font-medium')}>
                    {n.title}
                    {!n.isRead && <span className="sr-only"> (not read)</span>}
                  </span>
                  <span className="block text-xs text-muted-foreground">
                    {n.createdAt ? formatDistanceToNow(new Date(n.createdAt), { addSuffix: true }) : ''}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

function Rows({ n }: { n: number }) {
  return (
    <div className="space-y-3">
      {Array.from({ length: n }).map((_, i) => <Skeleton key={i} className="h-9 w-full" />)}
    </div>
  );
}
