'use client';

import type { TopProduct } from '@mb/shared';

import { Skeleton } from '@/components/ui/skeleton';
import { BarList } from './branch-v2/charts';
import { Panel, PanelEmpty } from './branch-v2/parts';

/** The best sellers as bars on one scale: a rank is read faster from lengths than from slices. */
export function TopProductsChart({ data, loading }: { data: TopProduct[]; loading?: boolean }) {
  return (
    <Panel title="Top products" note="By sales" className="h-full">
      {loading ? (
        <Skeleton className="h-64 w-full" />
      ) : data.length === 0 ? (
        <PanelEmpty>No data yet</PanelEmpty>
      ) : (
        <BarList
          rows={data.slice(0, 6).map((p) => ({
            key: p.productId,
            label: p.productName,
            value: p.totalRevenue,
            text: `Rs. ${p.totalRevenue.toLocaleString()}`,
            note: `${p.totalQty.toLocaleString()} sold`,
          }))}
        />
      )}
    </Panel>
  );
}
