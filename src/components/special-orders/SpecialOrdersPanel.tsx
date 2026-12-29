'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import { CheckCircle2, History, Loader2, Pencil, Send, Sparkles } from 'lucide-react';
import {
  SPECIAL_ORDER_STATUS_LABELS,
  type Attachment,
  type PaymentMethod,
  type SpecialOrder,
  type SpecialOrderItem,
  type SpecialOrderStatus,
} from '@mb/shared';
import {
  usePrepareSpecialOrder,
  useSpecialOrders,
  useVerifySpecialOrder,
} from '@/lib/queries';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { AttachmentGallery } from '@/components/shared/AttachmentGallery';
import { PhotoCapture } from '@/components/shared/PhotoCapture';
import { PAYMENT_METHODS, PAYMENT_METHOD_LABELS } from '@/utils/constants';
import { formatCurrency as money } from '@/utils/currency';
import { EditSpecialOrderDialog } from './EditSpecialOrderDialog';
import { cn } from '@/lib/utils';

/**
 * Special Orders, for whichever side is looking.
 *
 *   branch      raises it, may edit it while it is with Production, then VERIFIES
 *               it: the quantity received, a photo and how it was paid. That saves
 *               one sale in the branch's own Sale Records.
 *   production  sees what every branch asked for and SENDS IT FOR VERIFICATION,
 *               entering how many it made.
 *
 * It is deliberately separate from the demand table on both pages, and no step
 * touches Admin items, Production Stock or branch stock.
 */

const STATUS_STYLES: Record<SpecialOrderStatus, string> = {
  pending: 'bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-400',
  awaiting_verification: 'bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-400',
  verified: 'bg-violet-100 text-violet-700 dark:bg-violet-950 dark:text-violet-400',
  approved: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-400',
};

/** Which status each side has to act on. */
const NEEDS_ACTION: Record<'branch' | 'production', SpecialOrderStatus[]> = {
  branch: ['awaiting_verification'],
  production: ['pending'],
};

const when = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString('en-PK', { dateStyle: 'medium', timeStyle: 'short' }) : '';

/** Digits only — a whole, non-negative quantity as typed. */
const sanitizeQty = (raw: string) => raw.replace(/\D/g, '').replace(/^0+(?=\d)/, '');
/** The typed quantity, or null while the box is empty. 0 is a real answer. */
const parseQty = (raw: string | undefined): number | null => {
  if (raw === undefined || raw.trim() === '') return null;
  const n = parseInt(raw, 10);
  return Number.isFinite(n) && n >= 0 ? n : null;
};

/** What Production made, falling back to the request for an order prepared before quantities were recorded. */
const preparedOf = (item: SpecialOrderItem) => item.preparedQty ?? item.qty;

function Detail({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-[11px] uppercase tracking-wide text-muted-foreground">{label}</dt>
      <dd className="truncate text-sm font-medium">{children}</dd>
    </div>
  );
}

function Figure({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <span className="whitespace-nowrap">
      <span className="text-muted-foreground">{label} </span>
      <span className="font-semibold tabular-nums">{value}</span>
    </span>
  );
}

function QtyBox({
  label,
  value,
  onChange,
  invalid,
  disabled,
}: {
  label: string;
  value: string;
  onChange: (next: string) => void;
  invalid?: boolean;
  disabled?: boolean;
}) {
  return (
    <label className="flex items-center gap-2 text-sm">
      <span className="text-muted-foreground">{label}</span>
      <Input
        type="text"
        inputMode="numeric"
        pattern="[0-9]*"
        autoComplete="off"
        aria-label={label}
        aria-invalid={invalid}
        disabled={disabled}
        value={value}
        onChange={(e) => onChange(sanitizeQty(e.target.value))}
        onFocus={(e) => e.currentTarget.select()}
        className={cn('h-10 w-24 text-center text-base tabular-nums', invalid && 'border-destructive')}
      />
    </label>
  );
}

function SpecialOrderCard({ order, mode, token }: { order: SpecialOrder; mode: 'branch' | 'production'; token: string }) {
  const prepareMut = usePrepareSpecialOrder(token);
  const verifyMut = useVerifySpecialOrder(token);
  // The verification photo, staged here until the branch presses Verify & Approve.
  const [photos, setPhotos] = useState<Attachment[]>([]);
  // Quantities being entered, by item id. Absent = not touched yet, which reads
  // as the default: the full requested (prepare) or prepared (verify) quantity.
  const [qtyById, setQtyById] = useState<Record<string, string>>({});
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [payment, setPayment] = useState<PaymentMethod | null>(null);
  const [editing, setEditing] = useState(false);

  const canPrepare = mode === 'production' && order.status === 'pending';
  const canVerify = mode === 'branch' && order.status === 'awaiting_verification';

  const typed = (item: SpecialOrderItem, fallback: number) => qtyById[item.id] ?? String(fallback);
  const setQty = (id: string, next: string) => setQtyById((prev) => ({ ...prev, [id]: next }));

  const preparing = order.items.map((item) => ({ item, qty: parseQty(typed(item, item.qty)) }));
  const prepareProblem = preparing.some((p) => p.qty === null)
    ? 'Enter the quantity prepared for every item.'
    : preparing.every((p) => p.qty === 0)
      ? 'Enter the quantity prepared for at least one item.'
      : null;

  const receiving = order.items.map((item) => ({ item, qty: parseQty(typed(item, preparedOf(item))) }));
  const overReceived = receiving.find((r) => r.qty !== null && r.qty > preparedOf(r.item));
  const verifyProblem = receiving.some((r) => r.qty === null)
    ? 'Enter the quantity received for every item.'
    : overReceived
      ? `Received quantity for ${overReceived.item.itemName} cannot be more than the ${preparedOf(overReceived.item)} prepared.`
      : photos.length === 0
        ? 'Add a photo of what you received.'
        : payment === null
          ? 'Choose the payment method.'
          : null;
  // `amount` is agreed for the row as ordered; fewer received is that share of it. The server computes the sale.
  const saleAmount = receiving.reduce((sum, r) => sum + Math.round((r.item.amount * (r.qty ?? 0) * 100) / r.item.qty) / 100, 0);

  const run = async (action: () => Promise<string>, failed: string) => {
    try {
      toast.success(await action());
    } catch (err) {
      toast.error(err instanceof Error ? err.message : failed);
    }
  };

  const submitVerification = () =>
    run(
      async () => {
        const res = await verifyMut.mutateAsync({
          id: order.id,
          attachmentIds: photos.map((p) => p.id),
          paymentMethod: payment!,
          items: receiving.map((r) => ({ itemId: r.item.id, receivedQty: r.qty ?? 0 })),
        });
        setPhotos([]);
        setQtyById({});
        setConfirmOpen(false);
        return res.sale ? `Verified — saved in your Sale Records as ${res.sale.orderNumber}` : 'Verified — nothing was received, so no sale was recorded';
      },
      'Could not verify this Special Order',
    );

  return (
    <div className="space-y-3 rounded-lg border bg-background p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1 rounded bg-primary px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-primary-foreground">
            <Sparkles className="h-3 w-3" /> Special Order
          </span>
          <span className="font-semibold tabular-nums">{order.orderNumber}</span>
        </div>
        <span className={cn('rounded-full px-2 py-0.5 text-xs font-semibold', STATUS_STYLES[order.status])}>
          {SPECIAL_ORDER_STATUS_LABELS[order.status]}
        </span>
      </div>

      <dl className="grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-4">
        <Detail label="Special Order ID">{order.orderNumber}</Detail>
        <Detail label="Branch">{order.branchName || '—'}</Detail>
        <Detail label="Raised">{order.date}</Detail>
        <Detail label="Required by">{order.requiredDate || '—'}</Detail>
      </dl>

      <ul className="divide-y rounded-lg border">
        {order.items.map((item) => (
          <li key={item.id} className="space-y-1.5 px-3 py-2">
            <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
              <div className="min-w-0">
                <p className="font-medium leading-tight">{item.itemName}</p>
                <p className="font-mono text-[11px] text-muted-foreground">{item.productCode}</p>
              </div>
              {/* Requested, prepared and received are three figures, each shown
                  once it exists — never folded into one. */}
              <div className="flex flex-wrap justify-end gap-x-4 gap-y-0.5 text-sm">
                <Figure label="Requested" value={item.qty} />
                {item.preparedQty !== null && <Figure label="Prepared" value={item.preparedQty} />}
                {item.verifiedQty !== null && <Figure label="Received" value={item.verifiedQty} />}
                <Figure label="Amount" value={money(item.amount)} />
              </div>
            </div>
            {item.description && <p className="text-xs text-muted-foreground">{item.description}</p>}
            {item.requestPhotos.length > 0 && (
              <AttachmentGallery attachments={item.requestPhotos} size="xs" title="Requested photo" />
            )}

            {canPrepare && (
              <QtyBox
                label="Prepared Qty"
                value={typed(item, item.qty)}
                onChange={(next) => setQty(item.id, next)}
                invalid={parseQty(typed(item, item.qty)) === null}
                disabled={prepareMut.isPending}
              />
            )}
            {canVerify && (
              <QtyBox
                label="Received Qty"
                value={typed(item, preparedOf(item))}
                onChange={(next) => setQty(item.id, next)}
                invalid={(() => {
                  const q = parseQty(typed(item, preparedOf(item)));
                  return q === null || q > preparedOf(item);
                })()}
                disabled={verifyMut.isPending}
              />
            )}

          </li>
        ))}
      </ul>

      {order.items.length > 1 && (
        <p className="text-right text-sm">
          <span className="text-muted-foreground">Special Order total </span>
          <span className="font-semibold tabular-nums">{money(order.totalAmount)}</span>
        </p>
      )}

      {/* The trail, one line per step that has happened. */}
      <ul className="space-y-0.5 text-xs text-muted-foreground">
        <li>Raised by {order.createdByName || '—'} · {when(order.submittedAt)}</li>
        {order.preparedAt && <li>Prepared by {order.preparedByName || '—'} · {when(order.preparedAt)}</li>}
        {order.verifiedAt && <li>Verified by {order.verifiedByName || '—'} · {when(order.verifiedAt)}</li>}
      </ul>

      {order.sales.length > 0 && (
        <p className="flex items-center gap-1 text-xs text-emerald-700 dark:text-emerald-400">
          <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
          In Sale Records: {order.sales.map((s) => `${s.orderNumber} · ${s.businessDate} · ${PAYMENT_METHOD_LABELS[s.paymentMethod] ?? s.paymentMethod}`).join(' | ')}
        </p>
      )}

      {order.verificationPhotos.length > 0 && (
        <div className="space-y-1">
          <p className="text-xs font-medium">Received item photo</p>
          <AttachmentGallery attachments={order.verificationPhotos} title="Received item photo" />
        </div>
      )}

      {/* ── What this side can do now ─────────────────────────────────────── */}
      {canPrepare && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs text-muted-foreground">
            {prepareProblem ?? 'The branch verifies it next. Production Stock is not changed.'}
          </p>
          <Button
            size="sm"
            disabled={prepareMut.isPending || prepareProblem !== null}
            onClick={() =>
              run(
                async () => {
                  await prepareMut.mutateAsync({
                    id: order.id,
                    items: preparing.map((p) => ({ itemId: p.item.id, preparedQty: p.qty ?? 0 })),
                  });
                  setQtyById({});
                  return 'Sent to the branch to verify';
                },
                'Could not send it for verification',
              )
            }
          >
            {prepareMut.isPending ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <Send className="mr-1.5 h-4 w-4" />}
            Send for Verification
          </Button>
        </div>
      )}

      {canVerify && (
        <div className="space-y-2 rounded-lg border border-blue-200 bg-blue-50/60 p-3 dark:border-blue-900 dark:bg-blue-950/30">
          <PhotoCapture
            entity="special_order_verification"
            value={photos}
            onChange={setPhotos}
            label="Received item photo"
            required
            disabled={verifyMut.isPending}
            hint="Photograph what you received. It is kept alongside the photo you ordered it with — it does not replace it."
          />
          <p className="text-sm font-medium">Payment method<span className="ml-1.5 text-destructive">*</span></p>
          <div role="radiogroup" aria-label="Payment method" className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {PAYMENT_METHODS.map((m) => (
              <button
                key={m}
                type="button"
                role="radio"
                aria-checked={payment === m}
                disabled={verifyMut.isPending}
                onClick={() => setPayment(m)}
                className={cn(
                  'min-h-10 rounded-lg border bg-background px-3 text-sm font-medium transition-colors',
                  payment === m ? 'border-primary bg-primary text-primary-foreground' : 'hover:bg-muted',
                )}
              >
                {PAYMENT_METHOD_LABELS[m]}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-muted-foreground">{verifyProblem ?? 'Check the Received Qty above, then verify. It is saved in your Sale Records.'}</p>
            <Button size="sm" disabled={verifyProblem !== null || verifyMut.isPending} onClick={() => setConfirmOpen(true)}>
              Verify &amp; Save Sale
            </Button>
          </div>
        </div>
      )}

      {mode === 'branch' && order.status === 'pending' && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs text-muted-foreground">With Production — you will be asked to verify it when they send it back.</p>
          <Button variant="outline" size="sm" onClick={() => setEditing(true)}>
            <Pencil className="mr-1.5 h-4 w-4" /> Edit
          </Button>
        </div>
      )}
      {mode === 'production' && order.status === 'awaiting_verification' && (
        <p className="text-xs text-muted-foreground">
          Waiting for the branch to verify it with a photo.
        </p>
      )}

      <Dialog open={confirmOpen} onOpenChange={(o) => !verifyMut.isPending && setConfirmOpen(o)}>
        <DialogContent className="md:max-w-md">
          <DialogHeader>
            <DialogTitle>Verify {order.orderNumber}?</DialogTitle>
            <DialogDescription>
              This saves one sale in your Sale Records{payment ? `, paid by ${PAYMENT_METHOD_LABELS[payment]}` : ''}. It cannot be verified twice.
            </DialogDescription>
          </DialogHeader>
          <ul className="divide-y rounded-lg border text-sm">
            {receiving.map(({ item, qty }) => (
              <li key={item.id} className="flex items-center justify-between gap-3 px-3 py-2">
                <span className="min-w-0 truncate font-medium">{item.itemName}</span>
                <span className="shrink-0 tabular-nums">
                  {qty ?? 0} received <span className="text-muted-foreground">of {preparedOf(item)} prepared</span>
                </span>
              </li>
            ))}
          </ul>
          <p className="flex justify-between text-sm font-semibold"><span>Sale amount</span><span className="tabular-nums">{money(saleAmount)}</span></p>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirmOpen(false)} disabled={verifyMut.isPending}>
              Cancel
            </Button>
            <Button onClick={submitVerification} disabled={verifyMut.isPending || verifyProblem !== null}>
              {verifyMut.isPending && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}
              Verify &amp; Save Sale
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {editing && <EditSpecialOrderDialog order={order} token={token} onClose={() => setEditing(false)} />}
    </div>
  );
}

/** Every finished order of this branch, newest first, with the sale each became. */
function SpecialOrderHistory({ token }: { token: string }) {
  const historyQ = useSpecialOrders(token, { history: true });
  const [openId, setOpenId] = useState<string | null>(null);
  if (historyQ.isPending) return <p className="text-sm text-muted-foreground">Loading history…</p>;
  if (historyQ.isError) return <p className="text-sm text-destructive">Could not load the history. Try again.</p>;
  if (historyQ.data.length === 0) return <p className="text-sm text-muted-foreground">No verified Special Orders yet.</p>;
  return (
    <ul className="divide-y rounded-lg border bg-background">
      {historyQ.data.map((o) => (
        <li key={o.id} className="px-3 py-2">
          <button
            type="button"
            aria-expanded={openId === o.id}
            onClick={() => setOpenId((id) => (id === o.id ? null : o.id))}
            className="flex min-h-10 w-full flex-wrap items-center justify-between gap-x-4 gap-y-1 text-left text-sm"
          >
            <span className="min-w-0">
              <span className="font-semibold tabular-nums">{o.orderNumber}</span>
              <span className="text-muted-foreground"> · {o.date} · {o.items.map((i) => `${i.itemName} × ${i.verifiedQty ?? i.qty}`).join(', ')}</span>
            </span>
            <span className="font-medium tabular-nums">
              {o.sales.length > 0 ? `Sale ${o.sales.map((s) => s.orderNumber).join(', ')}` : 'No sale recorded'} · {money(o.totalAmount)}
            </span>
          </button>
          {openId === o.id && <div className="pt-2"><SpecialOrderCard order={o} mode="branch" token={token} /></div>}
        </li>
      ))}
    </ul>
  );
}

export function SpecialOrdersPanel({ mode, token }: { mode: 'branch' | 'production'; token: string }) {
  const ordersQ = useSpecialOrders(token);
  const [showHistory, setShowHistory] = useState(false);

  // An order leaves this list once the branch verifies it: from then on it is in
  // the branch's Sale Records, and under History here.
  const orders = (ordersQ.data ?? []).filter((o) => o.status !== 'approved');
  // Production has nothing to do with a finished order, so its panel goes away.
  if (orders.length === 0 && mode === 'production') return null;

  const needsAction = orders.filter((o) => NEEDS_ACTION[mode].includes(o.status)).length;

  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="flex flex-wrap items-center gap-2 text-base">
          <Sparkles className="h-4 w-4 text-primary" />
          Special Orders
          {needsAction > 0 && (
            <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-700 dark:bg-amber-950 dark:text-amber-400">
              {needsAction} {mode === 'branch' ? 'to verify' : 'need action'}
            </span>
          )}
          {mode === 'branch' && (
            <Button variant="outline" size="sm" className="ml-auto" aria-pressed={showHistory} onClick={() => setShowHistory((v) => !v)}>
              <History className="mr-1.5 h-4 w-4" /> {showHistory ? 'Hide history' : 'History'}
            </Button>
          )}
        </CardTitle>
        <p className="text-xs text-muted-foreground">
          {mode === 'branch'
            ? 'Yours from start to finish: Production sends it back, you verify it, and the sale is saved in your Sale Records.'
            : 'Separate from demand. Send each one to its branch to verify — no stock is changed.'}
        </p>
      </CardHeader>
      <CardContent className="space-y-3">
        {orders.length === 0 && !showHistory && (
          <p className="text-sm text-muted-foreground">None open. Add one from New Order.</p>
        )}
        {orders.map((o) => (
          <SpecialOrderCard key={o.id} order={o} mode={mode} token={token} />
        ))}
        {showHistory && <SpecialOrderHistory token={token} />}
      </CardContent>
    </Card>
  );
}
