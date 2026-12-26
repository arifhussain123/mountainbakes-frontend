'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import { Check, Minus, PackageCheck, Plus, Printer } from 'lucide-react';
import type { StorePlanItem } from '@mb/shared';
import { EmptyState } from '@/components/shared/EmptyState';
import { PrintPortal } from '@/components/shared/PrintPortal';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { useDocumentPrint } from '@/hooks/useDocumentPrint';
import { newSubmissionKey, useDecideStoreReorder, useSendStoreReorder, useStorePlan, useStoreReorders } from '@/lib/store';
import {
  Card, ErrorBlock, Field, FilterSelect, StorePage, daysText, errorMessage, fd, inputCls, packs, plural, rs, titleCase, useStoreSession,
} from './parts';
import { bySupplier, needsOrder, orderPackages } from './plan-model';
import { StorePrintSheet } from './StorePrintSheet';
import { ReorderOrders } from './StoreReorderOrders';
import { RequestList } from './StoreRequests';

/**
 * Reorder (Figma: "Reorder"). The items that will run out soon, ticked with an
 * amount that lasts about 14 days. Supplier and price are those of the last
 * delivery. Sending it asks Admin; stock goes up only when it is received.
 */
export function StoreReorderPage() {
  const session = useStoreSession();
  const { token, can, today } = session;
  const planQ = useStorePlan(token);
  const sentQ = useStoreReorders(token);
  const sendM = useSendStoreReorder(token);
  const decideM = useDecideStoreReorder(token);
  const { printing, print } = useDocumentPrint();

  /** Packages typed per item, and items the keeper added or unticked. Untouched ones follow the suggestion. */
  const [amount, setAmount] = useState<Record<string, number>>({});
  const [ticked, setTicked] = useState<Record<string, boolean>>({});
  const [added, setAdded] = useState<string[]>([]);
  const [note, setNote] = useState('');
  const keyRef = useRef<{ key: string; sig: string } | null>(null);

  const items = useMemo(() => planQ.data?.items ?? [], [planQ.data]);
  const low = items.filter(needsOrder);
  const shown = [...low, ...items.filter((p) => added.includes(p.itemId) && !needsOrder(p))];
  const others = items.filter((p) => !shown.includes(p));
  const on = (p: StorePlanItem) => ticked[p.itemId] ?? true;
  const count = (p: StorePlanItem) => amount[p.itemId] ?? orderPackages(p);
  const lines = shown.filter(on).map((p) => ({ ...p, packages: count(p), amount: Math.round(count(p) * (p.price ?? 0) * 100) / 100 }));
  const total = lines.reduce((a, l) => a + l.amount, 0);
  const noPrice = lines.filter((l) => l.price === null);
  const groups = bySupplier(lines);

  // "Order" on another Store page names the item: ?item=<id>.
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get('item');
    const add = () => { if (id) setAdded((x) => (x.includes(id) ? x : [...x, id])); };
    add();
  }, []);

  const send = () => {
    const input = { lines: lines.map((l) => ({ itemId: l.itemId, packages: l.packages })), note: note.trim() || null };
    const sig = JSON.stringify(input);
    if (!keyRef.current || keyRef.current.sig !== sig) keyRef.current = { key: newSubmissionKey(), sig };
    sendM.mutate({ input, key: keyRef.current.key }, {
      onSuccess: (o) => {
        keyRef.current = null;
        setAmount({}); setTicked({}); setAdded([]); setNote('');
        toast.success(can('plan.approve') ? `${o.orderNo} saved. Approve it below.` : `${o.orderNo} sent to Admin.`);
      },
      onError: (e) => toast.error(errorMessage(e)),
    });
  };

  return (
    <StorePage
      session={session}
      subtitle={planQ.data ? (low.length ? `${plural(low.length, 'item')} will run out soon` : 'Nothing needs ordering now') : 'What will run out soon'}
      needs="plan"
      actions={<Button variant="outline" disabled={!lines.length} onClick={() => print()}><Printer className="mr-1.5 h-4 w-4" />Print order</Button>}
    >
      {planQ.isError ? (
        <ErrorBlock error={planQ.error} onRetry={() => void planQ.refetch()} />
      ) : !planQ.data ? (
        <Skeleton className="h-80 rounded-2xl" />
      ) : (
        <div className="grid items-start gap-5 min-[1100px]:grid-cols-[minmax(0,1fr)_360px]">
          <div className="flex min-w-0 flex-col gap-4">
            {shown.length === 0 ? (
              <EmptyState icon={PackageCheck} title="Every item has enough stock" description="You can still add an item below." className="bg-card" />
            ) : (
              <Card className="overflow-hidden">
                <table className="w-full border-collapse text-[15px] max-md:block">
                  <thead className="max-md:hidden">
                    <tr>{['Order', 'Item', 'Amount', 'Supplier', 'Cost'].map((h) => <th key={h} className={`px-4 py-3 ${h === 'Cost' ? 'text-right' : 'text-left'}`}>{h}</th>)}</tr>
                  </thead>
                  <tbody className="max-md:block">
                    {shown.map((p) => {
                      const n = count(p);
                      const set = (v: number) => setAmount((a) => ({ ...a, [p.itemId]: Math.min(100_000, Math.max(1, v)) }));
                      return (
                        <tr key={p.itemId} className="border-t border-border max-md:grid max-md:grid-cols-[auto_minmax(0,1fr)_auto] max-md:items-center max-md:gap-x-3 max-md:gap-y-2 max-md:p-4">
                          <td className="md:px-4 md:py-3">
                            <input type="checkbox" aria-label={`Order ${p.name}`} className="block size-6 accent-[#c8102e]" checked={on(p)}
                              onChange={(e) => { const v = e.target.checked; setTicked((t) => ({ ...t, [p.itemId]: v })); }} />
                          </td>
                          <td className="md:px-4 md:py-3">
                            <b className="block">{titleCase(p.name)}</b>
                            <span className="text-sm font-semibold text-red-700 dark:text-red-400">{daysText(p)}{p.daysLeft !== null && p.availableQty > 0 ? ' left' : ''}</span>
                          </td>
                          <td className="max-md:order-5 max-md:col-span-3 md:px-4 md:py-3">
                            <div className="flex items-center gap-2">
                              <Button size="icon" variant="outline" aria-label={`One less of ${p.name}`} disabled={n <= 1} onClick={() => set(n - 1)}><Minus className="size-4" /></Button>
                              <input inputMode="numeric" aria-label={`Packages of ${p.name}`} className={`${inputCls()} max-w-16 text-center font-bold tabular-nums`} value={n}
                                onChange={(e) => set(Number(e.target.value.replace(/\D/g, '')) || 1)} />
                              <Button size="icon" variant="outline" aria-label={`One more of ${p.name}`} onClick={() => set(n + 1)}><Plus className="size-4" /></Button>
                              <span className="text-sm text-muted-foreground">{packs(n, p.packageName, p.packageQty, p.baseUnit).replace(/^\S+ /, '')}</span>
                            </div>
                          </td>
                          <td className="max-md:order-4 max-md:col-span-3 max-md:text-sm md:px-4 md:py-3">{p.supplierName ?? 'No supplier yet'}</td>
                          <td className="whitespace-nowrap text-right font-semibold tabular-nums md:px-4 md:py-3">{p.price === null ? 'No price yet' : rs(n * p.price)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
                <p className="border-t border-border px-4 py-3 text-sm text-muted-foreground">
                  The suggested amount lasts about 14 days at the present rate of use. Supplier and price are from the last delivery.
                </p>
              </Card>
            )}
            {others.length > 0 && (
              <FilterSelect label="Add another item" value="" onChange={(id) => id && setAdded((x) => [...x, id])} className="w-full sm:w-80">
                <option value="">+ Add another item</option>
                {others.map((p) => <option key={p.itemId} value={p.itemId}>{titleCase(p.name)}{p.onOrderQty > 0 ? ' (already on order)' : ''}</option>)}
              </FilterSelect>
            )}
          </div>

          <Card className="p-5 min-[1100px]:sticky min-[1100px]:top-4">
            <h2 className="text-xl font-bold">Your order</h2>
            <p className="mt-1 text-[34px] font-extrabold leading-tight tabular-nums text-[#a00d25] dark:text-red-300">{rs(total)}</p>
            <p className="text-[15px] text-muted-foreground">{plural(lines.length, 'item')}</p>
            {groups.map((g) => (
              <div key={g.supplier} className="mt-3 border-t border-border pt-3 text-[15px]">
                <p className="flex justify-between gap-3 font-bold"><span>{g.supplier}</span><span className="whitespace-nowrap tabular-nums">{rs(g.amount)}</span></p>
                {g.lines.map((l) => <p key={l.itemId}>{titleCase(l.name)}, {packs(l.packages, l.packageName, l.packageQty, l.baseUnit)}</p>)}
              </div>
            ))}
            {noPrice.length > 0 && (
              <p className="mt-3 rounded-xl bg-[#fcebbf] px-4 py-3 text-sm font-semibold text-[#4a2c00]">
                No price is known for {noPrice.map((l) => titleCase(l.name)).join(', ')}, so the total is lower than the real cost.
              </p>
            )}
            <Field label="Note for Admin" optional className="mt-4">
              <input className={inputCls()} maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} />
            </Field>
            <Button size="lg" className="mt-4 w-full" disabled={!lines.length || sendM.isPending} onClick={send}>
              <Check className="mr-1.5 h-4 w-4" />{sendM.isPending ? 'Sending…' : can('plan.approve') ? 'Save order' : 'Send for approval'}
            </Button>
          </Card>
        </div>
      )}

      {sentQ.isError ? <ErrorBlock error={sentQ.error} onRetry={() => void sentQ.refetch()} /> : (
        <RequestList title="Orders sent" empty={sentQ.isLoading ? 'Loading…' : 'No order has been sent yet.'} rows={sentQ.data?.rows ?? []}
          isAdmin={can('plan.approve')} pending={decideM.isPending} onDecide={(id, input, done) => decideM.mutate({ id, input }, done)}
          after={(r) => ('orderNo' in r && r.status === 'approved' ? <ReorderOrders order={r} session={session} /> : null)} />
      )}

      <PrintPortal active={printing}>
        <StorePrintSheet title="Order list" sub={fd(today)} storeCode={session.me.data?.store.storeCode ?? ''}
          headers={['Supplier', 'Item', 'Amount', 'Cost']} right={[3]}
          rows={groups.flatMap((g) => g.lines.map((l) => [g.supplier, titleCase(l.name), packs(l.packages, l.packageName, l.packageQty, l.baseUnit), l.price === null ? 'No price yet' : rs(l.amount)]))}
          footer={`Total ${rs(total)}`} />
      </PrintPortal>
    </StorePage>
  );
}
