'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { toast } from 'sonner';
import { Check, ClipboardList, PackagePlus, Plus, Printer, Send, Trash2 } from 'lucide-react';
import type { StorePlanItem, StorePoAction, StorePoStatus, StorePurchaseOrder } from '@mb/shared';
import { STORE_PO_OPEN, STORE_PO_STATUSES, STORE_PO_STATUS_LABELS, StorePoInputSchema, poMissing } from '@mb/shared';
import { EmptyState } from '@/components/shared/EmptyState';
import { PrintPortal } from '@/components/shared/PrintPortal';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import { useDocumentPrint } from '@/hooks/useDocumentPrint';
import {
  newSubmissionKey, useCreateStorePurchaseOrder, useStoreLookups, useStorePlan, useStorePurchaseOrder, useStorePurchaseOrders, useStoreSuppliers, useTransitionStorePurchaseOrder,
} from '@/lib/store';
import { cn } from '@/lib/utils';
import { ROUTES } from '@/utils/routes';
import {
  Card, ErrorBlock, Field, Meter, Pill, Segmented, StorePage, errorMessage, fd, heroBg, inputCls, linkBtn, num, packs, plural, qty, rs, titleCase, useStoreSession,
  type StoreSession, type Tone,
} from './parts';
import { allowsFraction } from './plan-model';
import { StorePrintSheet } from './StorePrintSheet';

/**
 * Purchase orders: what was ordered from each supplier, what came and what is
 * still missing. They are made from an approved Reorder, or written here and
 * approved by Admin. An order never moves stock; receiving against it does.
 */

const TONE: Record<StorePoStatus, Tone> = {
  draft: 'muted', pending_approval: 'amber', approved: 'blue', sent: 'blue', partially_received: 'amber', received: 'green', closed: 'muted', cancelled: 'red',
};

type TabKey = 'open' | 'done' | 'cancelled' | 'all';
const TABS: Array<{ key: TabKey; label: string; statuses: StorePoStatus[] }> = [
  { key: 'open', label: 'Open', statuses: ['draft', 'pending_approval', 'approved', 'sent', 'partially_received'] },
  { key: 'done', label: 'Finished', statuses: ['received', 'closed'] },
  { key: 'cancelled', label: 'Cancelled', statuses: ['cancelled'] },
  { key: 'all', label: 'All', statuses: [...STORE_PO_STATUSES] },
];
const PAGE = 30;

/** The status inside a sentence. */
const statusText = (x: StorePoStatus) => STORE_PO_STATUS_LABELS[x].toLowerCase().replace('admin', 'Admin');
/** An order whose items have no price has no total to show. */
const totalText = (o: StorePurchaseOrder) => (o.totalAmount > 0 ? rs(o.totalAmount) : 'No price yet');

const share = (o: StorePurchaseOrder) => {
  const all = o.lines.reduce((a, l) => a + l.qtyPackages * l.packageQty, 0);
  return all ? 1 - o.lines.reduce((a, l) => a + poMissing(l), 0) / all : 0;
};
const late = (o: StorePurchaseOrder, today: string) => STORE_PO_OPEN.includes(o.status) && !!o.expectedDate && !!today && o.expectedDate < today;

export function StorePurchaseOrdersPage() {
  const session = useStoreSession();
  const { token, can, today } = session;
  const [tab, setTab] = useState<TabKey>('open');
  const [limit, setLimit] = useState(PAGE);
  const [chosen, setChosen] = useState<string | null>(null);
  const [creating, setCreating] = useState<{ supplierId: string } | null>(null);
  const { printing, print } = useDocumentPrint();

  // ?id=<order> opens one; ?supplier=<id> starts a new order for that supplier.
  useEffect(() => {
    const p = new URLSearchParams(window.location.search);
    const start = () => {
      if (p.get('id')) { setChosen(p.get('id')); setTab('all'); }
      if (p.get('supplier')) setCreating({ supplierId: p.get('supplier')! });
    };
    start();
  }, []);

  const listQ = useStorePurchaseOrders(token, { status: TABS.find((t) => t.key === tab)!.statuses, limit });
  const rows = listQ.data?.rows ?? [];
  const inList = rows.find((o) => o.id === chosen);
  // A linked order may be older than the page shown.
  const oneQ = useStorePurchaseOrder(token, chosen && listQ.data && !inList ? chosen : null);
  const o = inList ?? (chosen ? oneQ.data : undefined) ?? (oneQ.isLoading ? null : rows[0]) ?? null;
  const counts = listQ.data?.counts;
  const total = (k: TabKey) => TABS.find((t) => t.key === k)!.statuses.reduce((a, s) => a + (counts?.[s] ?? 0), 0);
  const waiting = counts?.pending_approval ?? 0;

  return (
    <StorePage
      session={session}
      subtitle={!counts ? 'What was ordered and what came' : total('open') ? `${plural(total('open'), 'order')} open${waiting ? `, ${waiting} waiting for Admin` : ''}` : 'No order is open'}
      needs="receive"
      actions={
        <>
          <Button onClick={() => setCreating({ supplierId: '' })}><Plus className="mr-1.5 h-4 w-4" />New order</Button>
          <Button variant="outline" disabled={!o} onClick={() => print()}><Printer className="mr-1.5 h-4 w-4" />Print order</Button>
        </>
      }
    >
      <Segmented<TabKey> value={tab} onChange={(t) => { setTab(t); setLimit(PAGE); setChosen(null); }}
        options={TABS.map((t) => ({ value: t.key, label: counts ? `${t.label} ${total(t.key)}` : t.label }))} />

      {listQ.isError ? (
        <ErrorBlock error={listQ.error} onRetry={() => void listQ.refetch()} />
      ) : !listQ.data ? (
        <Skeleton className="h-80 w-full rounded-2xl" />
      ) : !o && !oneQ.isLoading ? (
        <EmptyState icon={ClipboardList} title={tab === 'open' ? 'No order is open' : 'Nothing here'} description="Make one from an approved Reorder, or press New order." className="bg-card" />
      ) : (
        <div className="grid items-start gap-5 min-[1000px]:grid-cols-[320px_minmax(0,1fr)]">
          <ul className="flex min-w-0 flex-col gap-3 max-[999px]:max-h-64 max-[999px]:overflow-y-auto">
            {rows.map((x) => {
              const on = x.id === o?.id;
              return (
                <li key={x.id}>
                  <button type="button" aria-pressed={on} onClick={() => setChosen(x.id)}
                    className={cn('w-full rounded-2xl border px-4 py-3.5 text-left', on ? cn('border-transparent', heroBg) : 'border-border bg-card text-foreground hover:border-primary/50')}>
                    <span className="flex items-baseline justify-between gap-2 font-bold"><span className="truncate">{x.supplierName}</span><span className="whitespace-nowrap text-sm tabular-nums">{totalText(x)}</span></span>
                    <span className={cn('block text-[15px]', on ? 'text-white/90' : 'text-muted-foreground')}>{x.poNo}, {statusText(x.status)}</span>
                    {late(x, today) && <span className={cn('block text-sm font-bold', on ? 'text-[#f8b92b]' : 'text-red-700 dark:text-red-400')}>Late, expected {fd(x.expectedDate)}</span>}
                  </button>
                </li>
              );
            })}
            {rows.length < listQ.data.total && (
              <li><Button variant="outline" className="w-full" onClick={() => setLimit((n) => n + PAGE)}>Load more ({listQ.data.total - rows.length} left)</Button></li>
            )}
          </ul>
          {o ? <OrderDetail key={o.id} o={o} token={token} isAdmin={can('plan.approve')} today={today} /> : <Skeleton className="h-80 rounded-2xl" />}
        </div>
      )}

      {creating && <NewOrder session={session} supplierId={creating.supplierId} onClose={() => setCreating(null)}
        onSaved={(p) => { setCreating(null); setTab('open'); setChosen(p.id); }} />}

      {o && (
        <PrintPortal active={printing}>
          <StorePrintSheet title={`Purchase order ${o.poNo}`} sub={fd(o.orderDate)} storeCode={session.me.data?.store.storeCode ?? ''}
            lead={[
              `To: ${[o.supplierName, o.supplierAddress, o.supplierPhone ?? o.supplierWhatsapp].filter(Boolean).join(', ')}`,
              ...(o.expectedDate ? [`Please deliver by ${fd(o.expectedDate)}.`] : []),
              ...(o.notes ? [`Note: ${o.notes}`] : []),
              ...(['draft', 'pending_approval'].includes(o.status) ? ['NOT APPROVED YET. Do not deliver on this paper.'] : o.status === 'cancelled' ? ['CANCELLED'] : []),
            ]}
            headers={['Item', 'Order', 'Price', 'Cost']} right={[2, 3]}
            rows={o.lines.map((l) => [titleCase(l.itemName), packs(l.qtyPackages, l.packageName, l.packageQty, l.unit), l.expectedPrice ? rs(l.expectedPrice) : '', l.expectedPrice ? rs(l.lineTotal) : ''])}
            footer={o.totalAmount > 0 ? `Total ${rs(o.totalAmount)}` : undefined} sign={[`Approved by: ${o.approvedByName ?? ''}`, 'Supplier signature']} />
        </PrintPortal>
      )}
    </StorePage>
  );
}

const ASK: Record<Exclude<StorePoAction, 'send'>, { title: string; text: string; button: string; reason: boolean }> = {
  approve: { title: 'Approve', text: 'The Store can send it to the supplier. Stock goes up when the delivery is received.', button: 'Approve', reason: false },
  cancel: { title: 'Cancel', text: 'The order stays in the list as cancelled. Stock does not change.', button: 'Cancel the order', reason: true },
  short_close: { title: 'Close', text: 'What has not come will no longer count as on the way. What came stays in stock.', button: 'Close the order', reason: true },
};

function OrderDetail({ o, token, isAdmin, today }: { o: StorePurchaseOrder; token: string; isAdmin: boolean; today: string }) {
  const actM = useTransitionStorePurchaseOrder(token);
  const [ask, setAsk] = useState<keyof typeof ASK | null>(null);
  const [reason, setReason] = useState('');
  const [tried, setTried] = useState(false);
  const waiting = o.status === 'pending_approval' || o.status === 'draft';
  const open = STORE_PO_OPEN.includes(o.status);
  const noPrice = o.lines.filter((l) => !l.expectedPrice);

  // The promise, not mutate's callbacks: a cancelled order leaves the open list, and this panel with it.
  const act = (action: StorePoAction) => {
    actM.mutateAsync({ id: o.id, input: { action, reason: reason.trim() || null } }).then(
      (x) => { toast.success(`${x.poNo}: ${statusText(x.status)}.`); setAsk(null); setReason(''); setTried(false); },
      (e) => { toast.error(errorMessage(e)); },
    );
  };
  const confirm = () => {
    if (!ask) return;
    if (ASK[ask].reason && !reason.trim()) { setTried(true); return; }
    act(ask);
  };
  const step = (label: string, who: string | null, when: string | null) => when ? <li><b>{label}</b> {[who, fd(when)].filter(Boolean).join(', ')}</li> : null;

  return (
    <Card className="overflow-hidden">
      <div className={cn('flex flex-wrap items-start justify-between gap-3 px-5 py-5 sm:px-6', heroBg)}>
        <div className="min-w-0">
          <h2 className="text-2xl font-extrabold">{o.supplierName}</h2>
          <p className="text-[15px] text-white/90">{o.poNo}, ordered {fd(o.orderDate)}{o.reorderNo ? `, from ${o.reorderNo}` : ''}</p>
          {(o.supplierPhone || o.supplierWhatsapp) && <a href={`tel:${(o.supplierPhone ?? o.supplierWhatsapp)!.replace(/[^+\d]/g, '')}`} className="text-[15px] font-bold text-white underline underline-offset-2">{o.supplierPhone ?? o.supplierWhatsapp}</a>}
        </div>
        <div className="sm:text-right">
          <Pill tone={TONE[o.status]}>{STORE_PO_STATUS_LABELS[o.status]}</Pill>
          <p className="mt-1.5 text-[28px] font-extrabold leading-tight tabular-nums">{totalText(o)}</p>
        </div>
      </div>

      <div className="flex flex-col gap-5 p-5 sm:p-6">
        {o.expectedDate && open && (
          <p className={cn('rounded-xl px-4 py-3 text-[15px] font-semibold', late(o, today) ? 'bg-red-50 text-red-800 dark:bg-red-500/10 dark:text-red-300' : 'bg-[#fcebbf] text-[#4a2c00]')}>
            {late(o, today) ? `This is late. It was expected ${fd(o.expectedDate)}.` : `Expected ${o.expectedDate === today ? 'today' : fd(o.expectedDate)}.`}
          </p>
        )}
        {(o.cancelReason || o.shortCloseReason) && <p className="rounded-xl bg-muted px-4 py-3 text-[15px]"><b>{o.cancelReason ? 'Cancelled' : 'Closed'}:</b> {o.cancelReason ?? o.shortCloseReason}</p>}

        {!waiting && o.status !== 'cancelled' && (
          <div>
            <p className="mb-2 flex justify-between text-[15px] font-bold"><span>Arrived so far</span><span className="tabular-nums">{Math.floor(share(o) * 100)}%</span></p>
            <Meter share={share(o)} />
          </div>
        )}

        <ul className="divide-y divide-border border-y border-border">
          {o.lines.map((l) => {
            const missing = poMissing(l);
            const came = l.receivedQtyBase;
            return (
              <li key={l.id} className="flex items-start justify-between gap-4 py-3.5 text-[15px]">
                <span className="min-w-0">
                  <b className="block text-base">{titleCase(l.itemName)}</b>
                  <span className="block text-muted-foreground">{packs(l.qtyPackages, l.packageName, l.packageQty, l.unit)}{l.expectedPrice ? ` at ${rs(l.expectedPrice)}` : ''}</span>
                  {!waiting && o.status !== 'cancelled' && (
                    missing <= 0 ? <span className="flex items-center gap-1 font-semibold text-emerald-700 dark:text-emerald-400"><Check aria-hidden className="size-4" />{qty(came, l.unit)} arrived</span>
                      : <span className="block font-semibold text-red-700 dark:text-red-400">{came ? `${qty(came, l.unit)} arrived, ` : ''}{qty(missing, l.unit)} {o.status === 'closed' ? 'did not come' : 'missing'}</span>
                  )}
                </span>
                <b className="whitespace-nowrap tabular-nums">{l.expectedPrice ? rs(l.lineTotal) : 'No price yet'}</b>
              </li>
            );
          })}
        </ul>
        {noPrice.length > 0 && <p className="text-sm text-muted-foreground">The total leaves out items with no price. The price is entered when the delivery is received.</p>}

        <div className="flex flex-wrap gap-2.5">
          {waiting && isAdmin && <Button disabled={actM.isPending} onClick={() => setAsk('approve')}><Check className="mr-1.5 h-4 w-4" />Approve</Button>}
          {open && <Link href={`${ROUTES.STORE_RECEIVING}?po=${o.id}`} className={linkBtn()}><PackagePlus className="mr-1.5 size-4" />Receive delivery</Link>}
          {o.status === 'approved' && <Button variant="outline" disabled={actM.isPending} onClick={() => act('send')}><Send className="mr-1.5 h-4 w-4" />Mark as sent</Button>}
          {o.status === 'partially_received' && <Button variant="outline" disabled={actM.isPending} onClick={() => setAsk('short_close')}>The rest is not coming</Button>}
          {(waiting || o.status === 'approved' || o.status === 'sent') && <Button variant="outline" disabled={actM.isPending} onClick={() => setAsk('cancel')}>Cancel order</Button>}
        </div>

        {o.receipts.length > 0 && (
          <div>
            <h3 className="text-lg font-bold">Deliveries</h3>
            <ul className="mt-1 divide-y divide-border">
              {o.receipts.map((r) => (
                <li key={r.id} className="flex justify-between gap-3 py-2.5 text-[15px]">
                  <span><b>{r.receiptNo}</b>, {fd(r.receiptDate)}{r.receivedByName ? <span className="text-muted-foreground">, {r.receivedByName}</span> : null}</span>
                  <span className="whitespace-nowrap font-semibold tabular-nums">{rs(r.totalAmount)}</span>
                </li>
              ))}
            </ul>
          </div>
        )}

        <ul className="flex flex-col gap-0.5 text-sm text-muted-foreground">
          {step('Written by', o.createdByName, o.createdAt)}
          {step('Approved by', o.approvedByName, o.approvedAt)}
          {step('Sent by', o.sentByName, o.sentAt)}
          {o.notes && <li><b>Note:</b> {o.notes}</li>}
        </ul>
      </div>

      {ask && (
        <Dialog open onOpenChange={(x) => !x && !actM.isPending && setAsk(null)}>
          <DialogContent className="md:max-w-[520px]">
            <DialogHeader>
              <DialogTitle>{ASK[ask].title} {o.poNo}?</DialogTitle>
              <DialogDescription>{ASK[ask].text}</DialogDescription>
            </DialogHeader>
            {ASK[ask].reason && (
              <Field label="Reason" required error={tried && !reason.trim() ? 'Give a reason.' : null}>
                <Textarea rows={2} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />
              </Field>
            )}
            <DialogFooter>
              <Button variant="outline" disabled={actM.isPending} onClick={() => setAsk(null)}>Go back</Button>
              <Button disabled={actM.isPending} onClick={confirm}>{actM.isPending ? 'Saving…' : ASK[ask].button}</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </Card>
  );
}

// ── New order ────────────────────────────────────────────────────────────────

interface Draft { key: number; itemId: string; pkg: string; holds: string; n: string; price: string }
let seq = 0;
const blank = (): Draft => ({ key: ++seq, itemId: '', pkg: '', holds: '', n: '1', price: '' });
const fromPlan = (p: StorePlanItem): Draft => ({
  key: ++seq, itemId: p.itemId, pkg: p.packageName, holds: String(p.packageQty), n: String(Math.max(1, p.suggestedPackages)), price: p.price ? String(p.price) : '',
});

function NewOrder({ session, supplierId, onClose, onSaved }: { session: StoreSession; supplierId: string; onClose: () => void; onSaved: (o: StorePurchaseOrder) => void }) {
  const { token, today, can } = session;
  const suppliersQ = useStoreSuppliers(token);
  const planQ = useStorePlan(token);
  const lookupsQ = useStoreLookups(token);
  const createM = useCreateStorePurchaseOrder(token);
  const [supplier, setSupplier] = useState(supplierId);
  const [expected, setExpected] = useState('');
  const [notes, setNotes] = useState('');
  const [lines, setLines] = useState<Draft[]>(() => [blank()]);
  const [tried, setTried] = useState(false);
  const keyRef = useRef<{ key: string; sig: string } | null>(null);

  const items = planQ.data?.items ?? [];
  const byId = new Map(items.map((p) => [p.itemId, p]));
  const units = (lookupsQ.data ?? []).filter((x) => x.kind === 'purchase_unit' && x.isActive).map((x) => x.value);
  const set = (key: number, patch: Partial<Draft>) => setLines((x) => x.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  const bad = (l: Draft) => {
    const p = byId.get(l.itemId);
    if (!p) return 'Select an item.';
    if (!l.pkg) return 'Select the package.';
    if (!(Number(l.holds) > 0)) return `Enter how much one ${l.pkg} holds.`;
    if (!allowsFraction(p.baseUnit) && !Number.isInteger(Number(l.holds))) return `Whole ${p.baseUnit.toLowerCase()} only.`;
    if (!(Number(l.n) >= 1)) return 'Enter how many.';
    if (lines.some((x) => x !== l && x.itemId === l.itemId)) return `${titleCase(p.name)} is here twice.`;
    return null;
  };
  const total = lines.reduce((a, l) => a + Number(l.n || 0) * Number(l.price || 0), 0);
  const name = suppliersQ.data?.find((s) => s.id === supplier)?.name;
  // What this supplier brought last time and is running out.
  const usual = items.filter((p) => name && p.supplierName?.trim().toLowerCase() === name.trim().toLowerCase() && !lines.some((l) => l.itemId === p.itemId));

  const save = () => {
    if (!supplier || lines.some(bad)) { setTried(true); return; }
    const parsed = StorePoInputSchema.safeParse({
      supplierId: supplier, expectedDate: expected || null, notes: notes.trim() || null,
      lines: lines.map((l) => ({ itemId: l.itemId, packageName: l.pkg, packageQty: Number(l.holds), qtyPackages: Number(l.n), expectedPrice: Number(l.price || 0) })),
    });
    if (!parsed.success) { toast.error(parsed.error.issues[0]?.message ?? 'Check the order.'); return; }
    const sig = JSON.stringify(parsed.data);
    if (!keyRef.current || keyRef.current.sig !== sig) keyRef.current = { key: newSubmissionKey(), sig };
    createM.mutate({ input: parsed.data, key: keyRef.current.key }, {
      onSuccess: (o) => { toast.success(o.status === 'approved' ? `${o.poNo} saved and approved.` : `${o.poNo} sent to Admin for approval.`); onSaved(o); },
      onError: (e) => toast.error(errorMessage(e)),
    });
  };

  return (
    <Dialog open onOpenChange={(x) => !x && !createM.isPending && onClose()}>
      <DialogContent className="md:max-w-[820px]">
        <DialogHeader>
          <DialogTitle>New purchase order</DialogTitle>
          <DialogDescription>{can('plan.approve') ? 'It is approved as soon as you save it.' : 'Admin approves it before it goes to the supplier.'}</DialogDescription>
        </DialogHeader>
        <div className="flex max-h-[60vh] flex-col gap-4 overflow-y-auto pr-1">
          {(suppliersQ.isError || planQ.isError || lookupsQ.isError) && <ErrorBlock error={suppliersQ.error ?? planQ.error ?? lookupsQ.error} />}
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Supplier" required error={tried && !supplier ? 'Select the supplier.' : null}>
              <select className={inputCls(tried && !supplier)} value={supplier} onChange={(e) => setSupplier(e.target.value)}>
                <option value="">{suppliersQ.isLoading ? 'Loading suppliers…' : 'Select supplier'}</option>
                {suppliersQ.data?.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </Field>
            <Field label="Delivery expected on" optional>
              <input type="date" className={inputCls()} min={today} value={expected} onChange={(e) => setExpected(e.target.value)} />
            </Field>
          </div>
          {usual.length > 0 && (
            <div>
              <p className="mb-2 text-sm font-semibold">Usually from {name}</p>
              <div className="flex flex-wrap gap-2">
                {usual.slice(0, 12).map((p) => (
                  <Button key={p.itemId} size="sm" variant="outline" onClick={() => setLines((x) => [...x.filter((l) => l.itemId), fromPlan(p)])}><Plus className="mr-1 h-3.5 w-3.5" />{titleCase(p.name)}</Button>
                ))}
              </div>
            </div>
          )}
          {lines.map((l, i) => {
            const p = byId.get(l.itemId);
            const e = tried ? bad(l) : null;
            const names = l.pkg && !units.includes(l.pkg) ? [l.pkg, ...units] : units;
            return (
              <div key={l.key} className={cn('flex flex-col gap-3 rounded-xl border p-4', e ? 'border-red-400' : 'border-border')}>
                <div className="flex items-end gap-2">
                  <Field label={`Item ${i + 1}`} required className="flex-1" hint={p ? `${qty(p.availableQty, p.baseUnit)} in store${p.onOrderQty > 0 ? `, ${num(p.onOrderQty)} already on the way` : ''}` : undefined}>
                    <select className={inputCls()} value={l.itemId} onChange={(ev) => { const x = byId.get(ev.target.value); set(l.key, x ? { ...fromPlan(x), key: l.key } : { ...blank(), key: l.key }); }}>
                      <option value="">{planQ.isLoading ? 'Loading items…' : 'Select item'}</option>
                      {[...items].sort((a, b) => a.name.localeCompare(b.name)).map((x) => <option key={x.itemId} value={x.itemId}>{titleCase(x.name)}</option>)}
                    </select>
                  </Field>
                  {lines.length > 1 && <Button variant="ghost" aria-label={`Remove item ${i + 1}`} className="text-red-700 dark:text-red-400" onClick={() => setLines((x) => x.filter((y) => y.key !== l.key))}><Trash2 className="h-4 w-4" /></Button>}
                </div>
                {p && (
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                    <Field label="Package">
                      <select className={inputCls()} value={l.pkg} onChange={(ev) => set(l.key, { pkg: ev.target.value })}>{names.map((u) => <option key={u} value={u}>{u}</option>)}</select>
                    </Field>
                    <Field label={`${p.baseUnit} in one`}><input inputMode="decimal" className={inputCls()} value={l.holds} onChange={(ev) => /^\d*\.?\d{0,3}$/.test(ev.target.value) && set(l.key, { holds: ev.target.value })} /></Field>
                    <Field label="How many"><input inputMode="numeric" className={inputCls()} value={l.n} onChange={(ev) => set(l.key, { n: ev.target.value.replace(/\D/g, '').slice(0, 5) })} /></Field>
                    <Field label="Price of one (Rs.)"><input inputMode="decimal" className={inputCls()} placeholder="Not known" value={l.price} onChange={(ev) => /^\d*\.?\d{0,2}$/.test(ev.target.value) && set(l.key, { price: ev.target.value })} /></Field>
                  </div>
                )}
                {e && <p role="alert" className="text-sm font-semibold text-red-700 dark:text-red-400">{e}</p>}
              </div>
            );
          })}
          <Button variant="outline" className="self-start" onClick={() => setLines((x) => [...x, blank()])}><Plus className="mr-1.5 h-4 w-4" />Add another item</Button>
          <Field label="Note for the supplier" optional><Textarea rows={2} maxLength={500} value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
        </div>
        <DialogFooter className="sm:items-center">
          <b className="mr-auto text-xl tabular-nums">Total {rs(total)}</b>
          <Button variant="outline" disabled={createM.isPending} onClick={onClose}>Go back</Button>
          <Button disabled={createM.isPending} onClick={save}>{createM.isPending ? 'Saving…' : can('plan.approve') ? 'Save order' : 'Send for approval'}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
