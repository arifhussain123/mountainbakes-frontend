'use client';

import { useMemo, useState } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { apiCall } from '@/utils/api';
import { useBranches } from '@/lib/queries';
import { GenericDataTable } from '@/components/data-engine';
import { useInvalidateResource, useResourceAggregate } from '@/lib/data-engine/useResource';
import { useListQueryState } from '@/lib/data-engine/useListQueryState';
import { KeyFigures, Segmented } from '@/components/dashboard/branch-v2/parts';
import { ORDER_STATUS_OPTIONS, OrderStatusBadge } from './OrderStatusBadge';
import { Button } from '@/components/ui/button';
import { BANNER_MAIN_BUTTON, PageBanner } from '@/components/shared/PageBanner';
import type { FilterConfig, Order, OrderStatus } from '@mb/shared';
import { businessDateStr } from '@mb/shared';
import { createColumnHelper } from '@tanstack/react-table';
import { formatDistanceToNow } from 'date-fns';
import { toast } from 'sonner';
import { useRouter } from 'next/navigation';
import { FileSpreadsheet, Plus } from 'lucide-react';
import { PAYMENT_METHOD_LABELS } from '@/utils/constants';
import { saveBlob } from '@/utils/saveBlob';

const col = createColumnHelper<Order>();

const FILTER_KEYS = ['status', 'createdAt', 'paymentMethod', 'branchId', 'grandTotal'] as const;

const PAYMENT_OPTIONS = ['cash', 'easypaisa', 'foodpanda', 'bank_account', 'staff'].map((value) => ({
  value,
  label: PAYMENT_METHOD_LABELS[value] ?? value,
}));

/**
 * Orders — every branch's orders for an admin, the shop's own for a branch,
 * the kitchen queue for production.
 *
 * Reads through the Data Engine (`resource="orders"`): filtering, search, sort
 * and paging happen in the database, so the page downloads twenty rows, not
 * fourteen hundred. Who sees which rows is decided by the API from the JWT —
 * the Branch filter below only appears for an admin, and a branch account that
 * typed one into the URL would still get its own shop back.
 */
export function OrdersPage({
  refreshKey,
  title = 'Orders',
  onNew,
}: {
  refreshKey?: number;
  title?: string;
  /** Opens the page's own order form; without it New Order goes to that page. */
  onNew?: () => void;
}) {
  const { token, user } = useAuth();
  const router = useRouter();
  const invalidate = useInvalidateResource();
  const [total, setTotal] = useState<number | null>(null);
  const [localRefresh, setLocalRefresh] = useState(0);

  const isAdmin = user?.role === 'super_admin';
  const branchesQ = useBranches(token, { enabled: isAdmin });

  const filters = useMemo<FilterConfig[]>(
    () => [
      { key: 'status', label: 'Status', type: 'select', placeholder: 'All Statuses', placement: 'bar' },
      { key: 'createdAt', label: 'Date', type: 'date-range', placement: 'bar' },
      { key: 'paymentMethod', label: 'Payment', type: 'select', options: PAYMENT_OPTIONS, placeholder: 'All Payments' },
      ...(isAdmin ? [{ key: 'branchId', label: 'Branch', type: 'select', placeholder: 'All Branches' } as FilterConfig] : []),
      { key: 'grandTotal', label: 'Total (Rs.)', type: 'number-range' },
    ],
    [isAdmin],
  );

  const filterOptions = useMemo(
    () => ({
      status: ORDER_STATUS_OPTIONS,
      branchId: (branchesQ.data ?? []).map((b) => ({ value: b.id, label: b.name })),
    }),
    [branchesQ.data],
  );

  // One list state for the table, the status tabs and the figures above it.
  const list = useListQueryState({ syncUrl: true, filterKeys: FILTER_KEYS, defaults: { sort: null } });
  // Counted in the database over the same filters, the status itself aside, so
  // every tab says how many rows it would show.
  const withoutStatus = { ...list.state, filters: list.state.filters.filter((f) => f.key !== 'status') };
  const countsQ = useResourceAggregate('orders', withoutStatus, { metrics: ['count', 'sum:grandTotal'], groupBy: ['status'] });
  const byStatus = new Map(
    (countsQ.data?.rows ?? []).map((r) => [
      String(r.group?.status),
      { count: Number(r.values.count ?? 0), total: Number(r.values['sum:grandTotal'] ?? 0) },
    ]),
  );
  const countOf = (s: string) => byStatus.get(s)?.count ?? 0;
  const all = [...byStatus.values()].reduce((n, r) => n + r.count, 0);
  const worth = [...byStatus].reduce((n, [s, r]) => (s === 'cancelled' ? n : n + r.total), 0);
  const counted = countsQ.data !== undefined;
  const chosen = String(list.getFilter('status', 'eq')?.value ?? 'all');

  async function handleStatusChange(id: string, status: OrderStatus) {
    try {
      await apiCall(`/api/orders/${id}/status`, { method: 'PUT', body: JSON.stringify({ status }) }, token);
      toast.success(`Order marked as ${status}`);
      void invalidate('orders');
      void invalidate('sales');
      setLocalRefresh((k) => k + 1);
    } catch {
      toast.error('Failed to update status');
    }
  }

  /** The legacy full-report workbook (`/api/reports/export`), kept as it was. */
  async function handleReport() {
    try {
      const blob = await apiCall<Blob>('/api/reports/export?type=excel', {}, token);
      saveBlob(blob, 'orders-report.xlsx');
    } catch {
      toast.error('Export failed');
    }
  }

  const columns = [
    col.accessor('orderNumber', {
      header: 'Order #',
      meta: { mobile: 'subtitle' },
      cell: (info) => <span className="font-mono text-xs font-medium">{info.getValue()}</span>,
    }),
    col.accessor('customerName', {
      // Card heading: who the order is for reads better than its number, which
      // stays available as the subtitle.
      header: 'Customer',
      meta: { mobile: 'title' },
      cell: (info) => (
        <div>
          <p className="font-medium">{info.getValue()}</p>
          <p className="text-xs text-muted-foreground">{info.row.original.customerPhone}</p>
        </div>
      ),
    }),
    col.accessor('branchName', { header: 'Branch' }),
    col.accessor('items', {
      header: 'Items',
      enableSorting: false,
      cell: (info) => <span>{(info.getValue() ?? []).length} item(s)</span>,
    }),
    col.accessor('grandTotal', {
      header: 'Total',
      cell: (info) => <span className="font-semibold">Rs.{info.getValue()?.toLocaleString()}</span>,
    }),
    col.accessor('paymentMethod', {
      header: 'Payment',
      enableSorting: false,
      cell: (info) => <span>{PAYMENT_METHOD_LABELS[info.getValue()] ?? info.getValue()}</span>,
    }),
    col.accessor('status', {
      header: 'Status',
      meta: { mobile: 'badge' },
      cell: (info) => <OrderStatusBadge status={info.getValue()} />,
    }),
    col.accessor('createdAt', {
      header: 'Time',
      cell: (info) => (
        <span className="text-xs text-muted-foreground">
          {info.getValue() ? formatDistanceToNow(new Date(info.getValue()), { addSuffix: true }) : ''}
        </span>
      ),
    }),
    col.display({
      id: 'actions',
      header: 'Actions',
      cell: ({ row }) => {
        const o = row.original;
        const nextStatus: Record<OrderStatus, OrderStatus | null> = {
          pending: 'preparing', preparing: 'ready', ready: 'delivered', delivered: null, cancelled: null,
        };
        const next = nextStatus[o.status];
        return (
          <div className="flex items-center gap-1">
            {next && user?.role !== 'production_user' && (
              <Button
                size="sm"
                variant="outline"
                className="h-7 text-xs capitalize"
                onClick={() => handleStatusChange(o.id, next)}
              >
                → {next}
              </Button>
            )}
            {o.status !== 'cancelled' && o.status !== 'delivered' && (
              <Button
                size="sm"
                variant="ghost"
                className="h-7 text-xs text-destructive hover:text-destructive"
                onClick={() => handleStatusChange(o.id, 'cancelled')}
              >
                Cancel
              </Button>
            )}
          </div>
        );
      },
    }),
  ];

  return (
    <div className="space-y-4">
      <PageBanner
        title={title}
        note={
          total === null
            ? 'Loading…'
            : `${total.toLocaleString()} ${total === 1 ? 'order' : 'orders'} shown${counted ? ` · ${countOf('pending').toLocaleString()} waiting` : ''}`
        }
        actions={(user?.role === 'branch_manager' || user?.role === 'super_admin') && (
          <Button className={BANNER_MAIN_BUTTON} onClick={onNew ?? (() => router.push(user.role === 'branch_manager' ? '/branch-orders?new=1' : '/orders/new'))}>
            <Plus aria-hidden /> New Order
          </Button>
        )}
      />

      {!countsQ.isError && (
        <>
          <KeyFigures
            label="Order figures"
            loading={!counted}
            items={[
              { label: 'Orders', value: all.toLocaleString(), note: `Rs. ${Math.round(worth).toLocaleString()} without cancelled` },
              { label: 'Waiting', value: countOf('pending').toLocaleString(), note: 'Not started yet' },
              { label: 'In progress', value: (countOf('preparing') + countOf('ready')).toLocaleString(), note: `${countOf('ready').toLocaleString()} ready` },
              { label: 'Delivered', value: countOf('delivered').toLocaleString(), note: `${countOf('cancelled').toLocaleString()} cancelled` },
            ]}
          />
          <Segmented
            label="Order status"
            className="w-fit"
            value={chosen}
            onChange={(v) => (v === 'all' ? list.clearFilter('status') : list.setFilter('status', 'eq', v))}
            options={[
              { value: 'all', label: 'All', count: counted ? all : null },
              ...ORDER_STATUS_OPTIONS.map((o) => ({ ...o, count: counted ? countOf(o.value) : null })),
            ]}
          />
        </>
      )}

      <GenericDataTable<Order>
        resource="orders"
        list={list}
        columns={columns}
        filters={filters}
        filterOptions={filterOptions}
        searchPlaceholder="Search orders, customers, phone…"
        maxDate={businessDateStr()}
        exportFileName="mountain-bakes-orders"
        refreshKey={(refreshKey ?? 0) + localRefresh}
        onPage={(page) => setTotal(page.total)}
        emptyTitle="No orders found"
        actions={
          <Button variant="outline" size="sm" className="h-11 md:h-9" onClick={handleReport} title="Full orders report">
            <FileSpreadsheet className="h-3.5 w-3.5 md:mr-1.5" />
            <span className="ml-1.5 md:ml-0">Report</span>
          </Button>
        }
      />
    </div>
  );
}
