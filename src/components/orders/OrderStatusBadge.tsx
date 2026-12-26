import type { OrderStatus } from '@mb/shared';

const CONFIGS: Record<OrderStatus, { label: string; className: string }> = {
  pending: { label: 'Pending', className: 'bg-[#fbf0d6] text-[#7a4f00] dark:bg-[#3a2f19] dark:text-[#f5e3bd]' },
  preparing: { label: 'Preparing', className: 'bg-[#e0eef2] text-[#1f6470] dark:bg-[#16323a] dark:text-[#a9d6e0]' },
  ready: { label: 'Ready', className: 'bg-[#e4f1ef] text-[#0b5d5a] dark:bg-[#153b38] dark:text-[#a3d3cd]' },
  delivered: { label: 'Delivered', className: 'bg-[#e1f3ea] text-[#0a6b4a] dark:bg-[#123a2c] dark:text-[#9fe0c3]' },
  cancelled: { label: 'Cancelled', className: 'bg-[#fbe7e8] text-[#b42332] dark:bg-[#43191e] dark:text-[#f7b8be]' },
};

export function OrderStatusBadge({ status }: { status: OrderStatus }) {
  const { label, className } = CONFIGS[status] || { label: status, className: '' };
  return (
    <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium capitalize ${className}`}>
      <span aria-hidden className="size-1.5 rounded-full bg-current" />
      {label}
    </span>
  );
}

/**
 * The five statuses as filter options, derived from {@link CONFIGS} so a
 * filter's label can never drift from the label on the badge it filters for.
 */
export const ORDER_STATUS_OPTIONS = (Object.keys(CONFIGS) as OrderStatus[]).map((value) => ({
  value,
  label: CONFIGS[value].label,
}));
