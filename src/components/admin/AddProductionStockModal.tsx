'use client';

import { useMemo, useState } from 'react';
import { toast } from 'sonner';
import {
  PRODUCTION_ADJUSTMENT_LABELS,
  PRODUCTION_ADJUSTMENT_TYPES,
  businessDateStr,
  type AdminProductionStockRow,
  type ProductionAdjustmentType,
} from '@mb/shared';
import { useAuth } from '@/hooks/useAuth';
import { useRequestId } from '@/hooks/useRequestId';
import { useAddAdminProductionStock } from '@/lib/queries';
import { Button } from '@/components/ui/button';
import { Combobox, ComboboxContent, ComboboxEmpty, ComboboxInput, ComboboxItem, ComboboxList } from '@/components/ui/combobox';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';

type Kind = 'prepare' | 'in' | 'out';

const KINDS: { value: Kind; label: string; hint: string }[] = [
  { value: 'prepare', label: 'Stock received (prepared)', hint: 'Adds to Received, the same column Production fills with its prepared products.' },
  { value: 'in', label: 'Adjustment: increase', hint: 'Adds to Adjustments. Use when a count came up over.' },
  { value: 'out', label: 'Adjustment: decrease', hint: 'Takes from Adjustments. Use for damage, expiry or a short count.' },
];
const CAUSES = PRODUCTION_ADJUSTMENT_TYPES.map((value) => ({ value, label: PRODUCTION_ADJUSTMENT_LABELS[value] }));

const matches = (r: AdminProductionStockRow | null, query: string): boolean => {
  const q = query.trim().toLowerCase();
  return !!r && (!q || r.stockCode.toLowerCase().includes(q) || r.productName.toLowerCase().includes(q));
};

/**
 * Admin → Production Stock → Add Stock, and Adjust when opened from a row.
 * Books ONE movement through the endpoints Production itself uses. An adjustment
 * needs a reason and is confirmed before it is saved.
 */
export function AddProductionStockModal({ row, rows, pageDate, onClose }: {
  /** The product, when opened from its row. Null lets the admin choose one. */
  row: AdminProductionStockRow | null;
  rows: AdminProductionStockRow[];
  pageDate: string;
  onClose: () => void;
}) {
  const add = useAddAdminProductionStock(useAuth().token ?? '');
  const request = useRequestId();
  const today = businessDateStr();
  // A discontinued product can still be adjusted from its row, but not stocked up.
  const choices = useMemo(() => rows.filter((r) => r.isActive), [rows]);

  const [product, setProduct] = useState<AdminProductionStockRow | null>(row);
  const [kind, setKind] = useState<Kind>(row ? 'in' : 'prepare');
  const [qty, setQty] = useState('');
  const [date, setDate] = useState(pageDate);
  const [cause, setCause] = useState<ProductionAdjustmentType>('count_correction');
  const [reason, setReason] = useState('');
  const [remarks, setRemarks] = useState('');
  const [confirming, setConfirming] = useState(false);

  const amount = parseInt(qty, 10) || 0;
  const delta = kind === 'out' ? -amount : amount;
  const adjusting = kind !== 'prepare';
  const valid = !!product && amount > 0 && !!date && date <= today && (!adjusting || !!reason.trim());

  async function save() {
    if (!valid || !product) return;
    const note = remarks.trim() ? { remarks: remarks.trim() } : {};
    const entry = adjusting
      ? { kind: 'adjustment' as const, productId: product.productId, qty: delta, date, adjustmentType: cause, reason: reason.trim(), ...note }
      : { kind: 'prepare' as const, productId: product.productId, qty: amount, date, ...note };
    try {
      await add.mutateAsync({ ...entry, requestId: request.idFor(entry) });
      request.done();
      toast.success(`${product.productName}: ${delta > 0 ? '+' : ''}${delta} saved`);
      onClose();
    } catch (err) {
      setConfirming(false);
      toast.error(err instanceof Error ? err.message : 'Failed to save stock');
    }
  }

  // The figures on screen belong to the page's date, so only that date can say
  // what the balance will become. The table shows the server's answer after saving.
  const preview = product && amount > 0
    ? `${product.productName}: ${delta > 0 ? '+' : ''}${delta} on ${date}` +
      (date === pageDate ? `, closing ${product.balance} → ${product.balance + delta}` : '')
    : null;
  const goesNegative = !!product && date === pageDate && amount > 0 && product.balance + delta < 0;

  return (
    <Dialog open onOpenChange={(o) => { if (!o && !add.isPending) onClose(); }}>
      <DialogContent mobile="fullscreen" className="md:max-w-lg">
        <DialogHeader>
          <DialogTitle>{confirming ? 'Confirm stock adjustment' : row ? `Adjust Stock: ${row.productName}` : 'Add Stock'}</DialogTitle>
        </DialogHeader>

        {confirming ? (
          <div className="space-y-2 text-sm">
            <p className="rounded-lg border bg-muted/30 p-2.5 font-medium tabular-nums">{preview}</p>
            <p><span className="text-muted-foreground">Reason:</span> {CAUSES.find((c) => c.value === cause)!.label}, {reason.trim()}</p>
            {goesNegative && <p className="text-amber-700 dark:text-amber-400">This leaves the stock below zero.</p>}
          </div>
        ) : (
          <div className="max-h-[65dvh] space-y-4 overflow-y-auto pr-1">
            {!row && (
              <div className="space-y-1">
                <Label>Product</Label>
                <Combobox
                  items={choices}
                  filter={matches}
                  value={product}
                  onValueChange={(r: AdminProductionStockRow | null) => setProduct(r)}
                  itemToStringLabel={(r: AdminProductionStockRow) => r.productName}
                  itemToStringValue={(r: AdminProductionStockRow) => r.productId}
                  isItemEqualToValue={(a: AdminProductionStockRow, b: AdminProductionStockRow) => a?.productId === b?.productId}
                >
                  <ComboboxInput aria-label="Product" placeholder="Search product…" className="text-base sm:text-sm" />
                  <ComboboxContent>
                    <ComboboxEmpty>No products found.</ComboboxEmpty>
                    <ComboboxList>
                      {(r: AdminProductionStockRow) => (
                        <ComboboxItem key={r.productId} value={r}>
                          <div className="flex flex-1 flex-col">
                            <span className="font-medium">{r.productName}</span>
                            <span className="text-xs text-muted-foreground">{r.stockCode} · {r.balance} in stock</span>
                          </div>
                        </ComboboxItem>
                      )}
                    </ComboboxList>
                  </ComboboxContent>
                </Combobox>
              </div>
            )}

            <div className="space-y-1">
              <Label htmlFor="pool-add-kind">Transaction type</Label>
              <Select items={KINDS} value={kind} onValueChange={(v) => v && setKind(v as Kind)}>
                <SelectTrigger id="pool-add-kind" className="w-full"><SelectValue /></SelectTrigger>
                <SelectContent>{KINDS.map((k) => <SelectItem key={k.value} value={k.value}>{k.label}</SelectItem>)}</SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">{KINDS.find((k) => k.value === kind)!.hint}</p>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label htmlFor="pool-add-qty">Quantity</Label>
                <Input id="pool-add-qty" inputMode="numeric" placeholder="0" value={qty} onChange={(e) => setQty(e.target.value.replace(/\D/g, '').replace(/^0+(?=\d)/, ''))} className="text-base tabular-nums sm:text-sm" />
              </div>
              <div className="space-y-1">
                <Label htmlFor="pool-add-date">Business date</Label>
                <Input id="pool-add-date" type="date" value={date} max={today} onChange={(e) => setDate(e.target.value)} />
              </div>
            </div>

            {adjusting && (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <Label htmlFor="pool-add-cause">Adjustment for</Label>
                  <Select items={CAUSES} value={cause} onValueChange={(v) => v && setCause(v as ProductionAdjustmentType)}>
                    <SelectTrigger id="pool-add-cause" className="w-full"><SelectValue /></SelectTrigger>
                    <SelectContent>{CAUSES.map((c) => <SelectItem key={c.value} value={c.value}>{c.label}</SelectItem>)}</SelectContent>
                  </Select>
                </div>
                <div className="space-y-1">
                  <Label htmlFor="pool-add-reason">Reason (required)</Label>
                  <Input id="pool-add-reason" value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} placeholder="Why is this changing?" />
                </div>
              </div>
            )}

            <div className="space-y-1">
              <Label htmlFor="pool-add-remarks">Remarks (optional)</Label>
              <Textarea id="pool-add-remarks" rows={2} value={remarks} maxLength={500} onChange={(e) => setRemarks(e.target.value)} />
            </div>

            {preview && <div className="rounded-lg border bg-muted/30 p-2.5 text-sm tabular-nums">{preview}</div>}
          </div>
        )}

        <div className="flex justify-end gap-2 pt-2">
          <Button variant="outline" onClick={confirming ? () => setConfirming(false) : onClose} disabled={add.isPending}>
            {confirming ? 'Back' : 'Cancel'}
          </Button>
          <Button onClick={adjusting && !confirming ? () => setConfirming(true) : () => void save()} disabled={!valid || add.isPending}>
            {add.isPending ? 'Saving…' : confirming ? 'Confirm adjustment' : adjusting ? 'Continue' : 'Add Stock'}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
