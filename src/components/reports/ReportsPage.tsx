'use client';

import { useEffect, useState } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { apiCall } from '@/utils/api';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import dynamic from 'next/dynamic';
import { KeyFigures, Panel, PanelEmpty, Segmented } from '@/components/dashboard/branch-v2/parts';
import { PART_COLORS, Ring } from '@/components/dashboard/branch-v2/charts';
import { compact, pctText, share } from '@/components/dashboard/branch-v2/model';
import { Skeleton } from '@/components/ui/skeleton';
import { PackingUsageReport } from './PackingUsageReport';
import { PrintButton } from '@/components/shared/PrintButton';
import type { ReportSummary } from '@mb/shared';
import { toast } from 'sonner';
import { PAYMENT_METHOD_LABELS } from '@/utils/constants';
import { saveBlob } from '@/utils/saveBlob';

const PERIODS = [
  { value: 'daily', label: 'Today' },
  { value: 'weekly', label: 'This Week' },
  { value: 'monthly', label: 'This Month' },
  { value: 'yearly', label: 'This Year' },
];

// Charts pull in recharts; load lazily on the client to keep the initial bundle lean.
const SalesChart = dynamic(() => import('@/components/dashboard/SalesChart').then((m) => m.SalesChart), { ssr: false });
const BranchComparisonChart = dynamic(() => import('@/components/dashboard/BranchComparisonChart').then((m) => m.BranchComparisonChart), { ssr: false });
const TopProductsChart = dynamic(() => import('@/components/dashboard/TopProductsChart').then((m) => m.TopProductsChart), { ssr: false });

const rs = (n = 0) => `Rs. ${Math.round(n).toLocaleString()}`;

export function ReportsPage() {
  const { token, user } = useAuth();
  const [period, setPeriod] = useState('monthly');
  const [summary, setSummary] = useState<ReportSummary | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!token) return;
    const branchParam = user?.role === 'branch_manager' && user.branchId ? `&branchId=${user.branchId}` : '';
    apiCall<ReportSummary>(`/api/reports/summary?period=${period}${branchParam}`, {}, token)
      .then((r) => { setSummary(r); setLoading(false); })
      .catch(console.error);
  }, [token, period, user?.branchId, user?.role]);

  async function handleExport(type: 'pdf' | 'excel' | 'csv') {
    try {
      const blob = await apiCall<Blob>(`/api/reports/export?type=${type}&period=${period}`, {}, token);
      const ext = type === 'excel' ? 'xlsx' : type;
      saveBlob(blob, `mountain-bakes-report-${period}.${ext}`);
      toast.success(`${type.toUpperCase()} exported`);
    } catch {
      toast.error('Export failed');
    }
  }

  return (
    <div className="space-y-6 print-area">
      {/* Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl leading-8 font-semibold tracking-[-0.02em]">Reports &amp; Analytics</h2>
          <p className="text-sm text-muted-foreground">
            {summary ? `${summary.from?.slice(0, 10)} – ${summary.to?.slice(0, 10)}` : 'Loading…'}
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap no-print">
          <Button variant="outline" size="sm" className="h-9" onClick={() => handleExport('pdf')}>PDF</Button>
          <Button variant="outline" size="sm" className="h-9" onClick={() => handleExport('excel')}>Excel</Button>
          <Button variant="outline" size="sm" className="h-9" onClick={() => handleExport('csv')}>CSV</Button>
          <PrintButton variant="outline" size="sm" buttonClassName="h-9" />
        </div>
      </div>

      <Segmented
        label="Period"
        className="no-print w-fit"
        options={PERIODS}
        value={period}
        onChange={(v) => { if (v !== period) { setLoading(true); setPeriod(v); } }}
      />

      <KeyFigures
        label="Report figures"
        loading={loading}
        items={[
          { label: 'Sales', value: rs(summary?.totalRevenue), note: 'After discount' },
          { label: 'Orders', value: (summary?.totalOrders ?? 0).toLocaleString(), note: `${(summary?.totalCancelled ?? 0).toLocaleString()} cancelled` },
          { label: 'Average order', value: rs(summary?.averageOrderValue) },
          { label: 'Expenses', value: rs(summary?.totalExpenses) },
          {
            label: 'Profit',
            value: rs(summary?.totalProfit),
            note: 'Sales − Expenses',
            valueClassName: (summary?.totalProfit ?? 0) < 0 ? 'text-destructive' : undefined,
          },
        ]}
      />

      {/* Charts */}
      <Tabs defaultValue="sales">
        <TabsList>
          <TabsTrigger value="sales">Sales</TabsTrigger>
          {user?.role === 'super_admin' && <TabsTrigger value="branches">Branches</TabsTrigger>}
          <TabsTrigger value="products">Top products</TabsTrigger>
          <TabsTrigger value="packing">Packing materials</TabsTrigger>
        </TabsList>

        <TabsContent value="sales" className="mt-4">
          <div className="grid gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
            <SalesChart data={summary?.dailyData ?? []} loading={loading} />
            <PaymentRing rows={summary?.paymentMethodBreakdown ?? []} loading={loading} />
          </div>
        </TabsContent>

        {user?.role === 'super_admin' && (
          <TabsContent value="branches" className="mt-4">
            <BranchComparisonChart data={summary?.branchData ?? []} loading={loading} />
          </TabsContent>
        )}

        <TabsContent value="products" className="mt-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <TopProductsChart data={summary?.topProducts ?? []} loading={loading} />
            <Card>
              <CardHeader className="pb-2"><CardTitle className="text-base">Top 10 products</CardTitle></CardHeader>
              <CardContent className="p-0">
                {/* Phone list — a ranked leaderboard rather than a four-column
                    table, which cannot hold its shape at 360px. */}
                <ul className="divide-y divide-border md:hidden no-print">
                  {(summary?.topProducts ?? []).slice(0, 10).map((p, i) => (
                    <li key={p.productId} className="flex items-center gap-3 px-4 py-2.5">
                      <span className="w-5 shrink-0 text-xs tabular-nums text-muted-foreground">{i + 1}</span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-medium">{p.productName}</p>
                        <p className="truncate text-xs text-muted-foreground">{p.categoryName}</p>
                      </div>
                      <div className="shrink-0 text-right">
                        <p className="text-sm font-semibold tabular-nums">Rs.{p.totalRevenue.toLocaleString()}</p>
                        <p className="text-xs tabular-nums text-muted-foreground">{p.totalQty} sold</p>
                      </div>
                    </li>
                  ))}
                </ul>

                {/* `print-doc-table` (display:table) rather than the block-level
                    `print-table-wrap` — this element is the table itself. */}
                <table className="hidden w-full text-sm md:table print-doc-table">
                  <thead data-table-head>
                    <tr>
                      <th className="text-left px-4 py-2 text-xs font-semibold text-muted-foreground">#</th>
                      <th className="text-left px-4 py-2 text-xs font-semibold text-muted-foreground">Product</th>
                      <th className="text-right px-4 py-2 text-xs font-semibold text-muted-foreground">Qty</th>
                      <th className="text-right px-4 py-2 text-xs font-semibold text-muted-foreground">Revenue</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {(summary?.topProducts ?? []).slice(0, 10).map((p, i) => (
                      <tr key={p.productId} className="hover:bg-muted/30">
                        <td className="px-4 py-2.5 text-muted-foreground">{i + 1}</td>
                        <td className="px-4 py-2.5">
                          <p className="font-medium">{p.productName}</p>
                          <p className="text-xs text-muted-foreground">{p.categoryName}</p>
                        </td>
                        <td className="px-4 py-2.5 text-right">{p.totalQty}</td>
                        <td className="px-4 py-2.5 text-right font-semibold">Rs.{p.totalRevenue.toLocaleString()}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        {/* Its own date range and filters — packing usage is asked about per day and
            per material, independently of the sales period selected above. */}
        <TabsContent value="packing" className="mt-4">
          <PackingUsageReport />
        </TabsContent>
      </Tabs>
    </div>
  );
}

/** Which way the money came in, with the total in the middle of the ring. */
function PaymentRing({ rows, loading }: { rows: ReportSummary['paymentMethodBreakdown']; loading: boolean }) {
  const all = [...(rows ?? [])].sort((a, b) => b.total - a.total);
  const total = all.reduce((n, r) => n + r.total, 0);
  const parts = all.map((r, i) => ({
    key: r.method,
    name: PAYMENT_METHOD_LABELS[r.method] ?? r.method,
    total: r.total,
    count: r.count,
    pct: share(r.total, total) ?? 0,
    color: PART_COLORS[i % PART_COLORS.length]!,
  }));
  return (
    <Panel title="Payment methods">
      {loading ? (
        <Skeleton className="h-64 w-full" />
      ) : parts.length === 0 ? (
        <PanelEmpty>No sales in this period.</PanelEmpty>
      ) : (
        <div className="flex flex-col items-center gap-4">
          <Ring size={168} parts={parts} label={parts.map((p) => `${p.name} ${pctText(p.pct)}`).join(', ')}>
            <div className="text-xl leading-6 font-semibold tracking-[-0.02em]">Rs. {compact(total)}</div>
            <div className="text-xs text-muted-foreground">total</div>
          </Ring>
          <ul className="w-full divide-y">
            {parts.map((p) => (
              <li key={p.key} className="flex items-center gap-2.5 py-2 text-[13px]">
                <span aria-hidden className="size-2 shrink-0 rounded-full" style={{ background: p.color }} />
                <span className="min-w-0 flex-1 truncate font-medium">{p.name}</span>
                <span className="text-xs text-muted-foreground tabular-nums">{p.count.toLocaleString()} · {pctText(p.pct)}</span>
                <span className="font-semibold tabular-nums">{rs(p.total)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Panel>
  );
}
