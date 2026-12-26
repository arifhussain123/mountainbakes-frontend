'use client';

import { useState } from 'react';
import Link from 'next/link';
import { toast } from 'sonner';
import { ClipboardList } from 'lucide-react';
import type { StoreReorder } from '@mb/shared';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useReorderToPurchaseOrders, useStoreSuppliers } from '@/lib/store';
import { ROUTES } from '@/utils/routes';
import { Field, errorMessage, inputCls, packs, titleCase, type StoreSession } from './parts';

/** An approved Reorder: its purchase orders, or the way to make them (one per supplier). */
export function ReorderOrders({ order, session }: { order: StoreReorder; session: StoreSession }) {
  const [open, setOpen] = useState(false);
  if (order.purchaseOrders.length) {
    return (
      <p className="mt-3 flex flex-wrap gap-x-4 text-[15px]">
        {order.purchaseOrders.map((p) => (
          <Link key={p.id} href={`${ROUTES.STORE_PURCHASE_ORDERS}?id=${p.id}`} className="flex min-h-9 items-center font-bold text-primary hover:underline">{p.poNo}</Link>
        ))}
      </p>
    );
  }
  return (
    <>
      <Button size="sm" className="mt-4" onClick={() => setOpen(true)}><ClipboardList className="mr-1.5 h-4 w-4" />Make purchase orders</Button>
      {open && <MakeDialog order={order} session={session} onClose={() => setOpen(false)} />}
    </>
  );
}

function MakeDialog({ order, session: { token, today }, onClose }: { order: StoreReorder; session: StoreSession; onClose: () => void }) {
  const suppliersQ = useStoreSuppliers(token);
  const makeM = useReorderToPurchaseOrders(token);
  const [picked, setPicked] = useState<Record<string, string>>({});
  const [expected, setExpected] = useState('');
  const [tried, setTried] = useState(false);
  const suppliers = suppliersQ.data ?? [];
  const same = (name: string | null) => suppliers.find((s) => s.name.trim().toLowerCase() === name?.trim().toLowerCase())?.id ?? '';
  const lines = order.lines.map((l) => ({ l, supplierId: picked[l.itemId] ?? same(l.supplierName) }));
  const missing = lines.some((x) => !x.supplierId);
  const orders = new Set(lines.map((x) => x.supplierId).filter(Boolean)).size;

  const make = () => {
    if (missing) { setTried(true); return; }
    // The promise, not mutate's callbacks: the refreshed list takes this dialog away before they would run.
    makeM.mutateAsync({ id: order.id, input: { expectedDate: expected || null, lines: lines.map((x) => ({ itemId: x.l.itemId, supplierId: x.supplierId })) } }).then(
      (o) => { toast.success(`${o.purchaseOrders.map((p) => p.poNo).join(', ')} made. Print and send to the supplier.`); onClose(); },
      (e) => { toast.error(errorMessage(e)); },
    );
  };

  return (
    <Dialog open onOpenChange={(o) => !o && !makeM.isPending && onClose()}>
      <DialogContent className="md:max-w-[620px]">
        <DialogHeader>
          <DialogTitle>Purchase orders from {order.orderNo}</DialogTitle>
          <DialogDescription>Each supplier gets one order. Admin has already approved these items.</DialogDescription>
        </DialogHeader>
        <div className="flex max-h-[55vh] flex-col gap-4 overflow-y-auto">
          {suppliersQ.isError && <p className="text-sm font-semibold text-red-700">{errorMessage(suppliersQ.error)}</p>}
          {lines.map(({ l, supplierId }) => (
            <Field key={l.id} label={`${titleCase(l.itemName)}, ${packs(l.packages, l.packageName, l.packageQty, l.unit)}`} required error={tried && !supplierId ? 'Select the supplier.' : null}>
              <select className={inputCls(tried && !supplierId)} value={supplierId} onChange={(e) => { const v = e.target.value; setPicked((p) => ({ ...p, [l.itemId]: v })); }}>
                <option value="">{suppliersQ.isLoading ? 'Loading suppliers…' : 'Select supplier'}</option>
                {suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </Field>
          ))}
          <Field label="Delivery expected on" optional>
            <input type="date" className={inputCls()} min={today} value={expected} onChange={(e) => setExpected(e.target.value)} />
          </Field>
        </div>
        <DialogFooter>
          <Button variant="outline" disabled={makeM.isPending} onClick={onClose}>Go back</Button>
          <Button disabled={makeM.isPending || suppliersQ.isLoading} onClick={make}>{makeM.isPending ? 'Making…' : orders > 1 ? `Make ${orders} orders` : 'Make the order'}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
