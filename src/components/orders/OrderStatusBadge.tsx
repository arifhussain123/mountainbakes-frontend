import type { OrderStatus } from '@mb/shared';

const CONFIGS: Record<OrderStatus, { label: string; className: string }> = {
  pending: { label: 'Pending', className: 'bg-[#fff6e0] text-[#8a5200] dark:bg-[#3a2f19] dark:text-[#f5e3bd]' },
  preparing: { label: 'Preparing', className: 'bg-[#eef5fb] text-[#1d5687] dark:bg-[#16304f] dark:text-[#a9c6f0]' },
  ready: { label: 'Ready', className: 'bg-[#eef3fa] text-[#1f56a3] dark:bg-[#1c3358] dark:text-[#b9cdea]' },
  delivered: { label: 'Delivered', className: 'bg-[#edf7f0] text-[#1b6e3c] dark:bg-[#123a2c] dark:text-[#9fe0c3]' },
  cancelled: { label: 'Cancelled', className: 'bg-[#fff1ed] text-[#b3260e] dark:bg-[#43191e] dark:text-[#f7b8be]' },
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
