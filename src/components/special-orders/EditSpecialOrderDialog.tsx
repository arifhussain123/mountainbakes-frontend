'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import { Loader2, Plus, X } from 'lucide-react';
import { UpdateSpecialOrderSchema, type SpecialOrder } from '@mb/shared';
import { useUpdateSpecialOrder } from '@/lib/queries';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

interface Row {
  key: string;
  itemId?: string;
  productCode?: string;
  name: string;
  qty: string;
  amount: string;
  description: string;
}

/** The branch's correction of its own order, open until Production has acted on it. */
export function EditSpecialOrderDialog({ order, token, onClose }: { order: SpecialOrder; token: string; onClose: () => void }) {
  const update = useUpdateSpecialOrder(token);
  const [rows, setRows] = useState<Row[]>(() =>
    order.items.map((i) => ({
      key: i.id, itemId: i.id, productCode: i.productCode, name: i.itemName, qty: String(i.qty), amount: String(i.amount), description: i.description,
    })),
  );
  const [requiredDate, setRequiredDate] = useState(order.requiredDate ?? '');
  const [added, setAdded] = useState(0);

  const patch = (key: string, next: Partial<Row>) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...next } : r)));

  async function save() {
    // The server's own rules, so the message is the one it would give.
    const parsed = UpdateSpecialOrderSchema.safeParse({
      items: rows.map((r) => ({
        ...(r.itemId ? { itemId: r.itemId } : {}),
        name: r.name,
        qty: r.qty.trim() === '' ? undefined : Number(r.qty),
        amount: r.amount.trim() === '' ? undefined : Number(r.amount),
        description: r.description,
      })),
      ...(requiredDate ? { requiredDate } : {}),
    });
    if (!parsed.success) { toast.error(parsed.error.issues[0]!.message); return; }
    try {
      await update.mutateAsync({ id: order.id, ...parsed.data });
      toast.success('Special Order updated');
      onClose();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not update this Special Order');
    }
  }

  return (
    <Dialog open onOpenChange={(o) => !o && !update.isPending && onClose()}>
      <DialogContent className="md:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Edit {order.orderNumber}</DialogTitle>
          <DialogDescription>You can change it until Production sends it back for verification.</DialogDescription>
        </DialogHeader>
        <div className="max-h-[60dvh] space-y-3 overflow-y-auto pr-1">
          {rows.map((r, i) => (
            <div key={r.key} className="space-y-2 rounded-lg border p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-xs text-muted-foreground">{r.productCode ?? 'New item'}</span>
                <Button
                  variant="ghost" size="icon" className="h-8 w-8 text-destructive"
                  aria-label={`Remove item ${i + 1}`} disabled={rows.length === 1}
                  onClick={() => setRows((rs) => rs.filter((x) => x.key !== r.key))}
                >
                  <X className="h-4 w-4" />
                </Button>
              </div>
              <div className="grid gap-2 sm:grid-cols-[1fr_5rem_7rem]">
                <Input aria-label="Item name" placeholder="Item name" value={r.name} onChange={(e) => patch(r.key, { name: e.target.value })} />
                <Input aria-label="Qty" placeholder="Qty" inputMode="numeric" className="text-right" value={r.qty}
                  onChange={(e) => patch(r.key, { qty: e.target.value.replace(/\D/g, '') })} />
                <Input aria-label="Amount" placeholder="Amount" inputMode="decimal" className="text-right" value={r.amount}
                  onChange={(e) => patch(r.key, { amount: e.target.value.replace(/[^\d.]/g, '') })} />
              </div>
              <Input aria-label="Details" placeholder="Details (optional)" value={r.description} onChange={(e) => patch(r.key, { description: e.target.value })} />
            </div>
          ))}
          <Button
            variant="outline" size="sm"
            onClick={() => { setAdded((n) => n + 1); setRows((rs) => [...rs, { key: `new-${added}`, name: '', qty: '', amount: '', description: '' }]); }}
          >
            <Plus className="mr-1 h-4 w-4" /> Add item
          </Button>
          <div className="space-y-1.5">
            <Label htmlFor="so-required">Required by</Label>
            <Input id="so-required" type="date" className="w-44" value={requiredDate} onChange={(e) => setRequiredDate(e.target.value)} />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={update.isPending}>Cancel</Button>
          <Button onClick={save} disabled={update.isPending}>
            {update.isPending && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />} Save changes
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
