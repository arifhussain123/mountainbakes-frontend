'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { toast } from 'sonner';
import { ClipboardList, Pencil, Plus, Search, Truck } from 'lucide-react';
import type { StoreSupplier, StoreSupplierHistory } from '@mb/shared';
import { StoreSupplierInputSchema } from '@mb/shared';
import { EmptyState } from '@/components/shared/EmptyState';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import { useSaveStoreSupplier, useStoreSupplierHistory, useStoreSuppliers } from '@/lib/store';
import { cn } from '@/lib/utils';
import { ROUTES } from '@/utils/routes';
import {
  Card, ErrorBlock, Fact, Field, HeroStrip, Pill, Segmented, StorePage, errorMessage, fd, heroBg, inputCls, linkBtn, num, plural, qty, rs, titleCase, useStoreSession,
} from './parts';
import { changePct } from './plan-model';

/**
 * Suppliers: who they are, what they brought, how their prices moved and what
 * was paid them in all. The list is shared with WhatsApp Purchasing. Every
 * figure comes from saved receipts and purchase orders.
 */

type Show = 'active' | 'inactive';

export function StoreSuppliersPage() {
  const session = useStoreSession();
  const { token } = session;
  const q = useStoreSuppliers(token, true);
  const [show, setShow] = useState<Show>('active');
  const [find, setFind] = useState('');
  const [chosen, setChosen] = useState<string | null>(null);
  const [editing, setEditing] = useState<StoreSupplier | 'new' | null>(null);

  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get('id');
    const pick = () => { if (id) setChosen(id); };
    pick();
  }, []);

  const all = q.data ?? [];
  const active = all.filter((s) => s.isActive);
  const term = find.trim().toLowerCase();
  const rows = all
    .filter((s) => s.isActive === (show === 'active') && [s.name, s.phone, s.whatsappNumber, s.contactPerson, s.supplierCode].some((v) => v?.toLowerCase().includes(term)))
    .sort((a, b) => (b.totalAmount ?? 0) - (a.totalAmount ?? 0) || a.name.localeCompare(b.name));
  const s = rows.find((x) => x.id === chosen) ?? rows[0] ?? null;
  const last = all.map((x) => x.lastDelivery ?? '').sort().pop();

  return (
    <StorePage
      session={session}
      subtitle="Who delivers to the Store, their prices, and what was bought from them"
      needs="receive"
      actions={<Button onClick={() => setEditing('new')}><Plus className="mr-1.5 h-4 w-4" />Add supplier</Button>}
    >
      {q.isError ? (
        <ErrorBlock error={q.error} onRetry={() => void q.refetch()} />
      ) : !q.data ? (
        <Skeleton className="h-80 w-full rounded-2xl" />
      ) : (
        <>
          <HeroStrip figures={[
            { value: String(active.length), label: 'Suppliers' },
            { value: rs(all.reduce((a, x) => a + (x.totalAmount ?? 0), 0)), label: 'Bought in all' },
            { value: String(all.reduce((a, x) => a + (x.openOrders ?? 0), 0)), label: 'Orders open' },
            { value: last ? fd(last) : 'None yet', label: 'Last delivery' },
          ]} />
          <div className="flex flex-wrap items-center gap-3">
            <label className="relative w-full sm:w-80">
              <Search aria-hidden className="absolute left-3.5 top-1/2 size-4.5 -translate-y-1/2 text-muted-foreground" />
              <input type="search" aria-label="Find a supplier" placeholder="Find by name or phone" className={cn(inputCls(), 'store:pl-11')} value={find} onChange={(e) => setFind(e.target.value)} />
            </label>
            <Segmented<Show> value={show} onChange={(v) => { setShow(v); setChosen(null); }}
              options={[{ value: 'active', label: `Active ${active.length}` }, { value: 'inactive', label: `Inactive ${all.length - active.length}` }]} />
          </div>
          {!s ? (
            <EmptyState icon={Truck} title={term ? 'No supplier matches' : show === 'active' ? 'No suppliers yet' : 'No inactive suppliers'} className="bg-card" />
          ) : (
            <div className="grid items-start gap-5 min-[1000px]:grid-cols-[320px_minmax(0,1fr)]">
              <ul className="flex min-w-0 flex-col gap-3 max-[999px]:max-h-64 max-[999px]:overflow-y-auto">
                {rows.map((x) => {
                  const on = x.id === s.id;
                  return (
                    <li key={x.id}>
                      <button type="button" aria-pressed={on} onClick={() => setChosen(x.id)}
                        className={cn('w-full rounded-2xl border px-4 py-3.5 text-left', on ? cn('border-transparent', heroBg) : 'border-border bg-card text-foreground hover:border-primary/50')}>
                        <span className="flex items-baseline justify-between gap-2 font-bold"><span className="truncate">{x.name}</span><span className="whitespace-nowrap text-sm tabular-nums">{rs(x.totalAmount)}</span></span>
                        <span className={cn('block text-[15px]', on ? 'text-white/90' : 'text-muted-foreground')}>
                          {x.deliveries ? `${x.deliveries === 1 ? '1 delivery' : `${x.deliveries} deliveries`}, last ${fd(x.lastDelivery)}` : 'No delivery yet'}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
              <SupplierDetail key={s.id} s={s} token={token} onEdit={() => setEditing(s)} />
            </div>
          )}
        </>
      )}
      {editing && <SupplierDialog token={token} s={editing === 'new' ? null : editing} onClose={() => setEditing(null)}
        onSaved={(x) => { setEditing(null); setShow(x.isActive ? 'active' : 'inactive'); setFind(''); setChosen(x.id); }} />}
    </StorePage>
  );
}

function SupplierDetail({ s, token, onEdit }: { s: StoreSupplier; token: string; onEdit: () => void }) {
  const q = useStoreSupplierHistory(token, s.id);
  const h = q.data;
  const phone = s.phone ?? s.whatsappNumber;
  const facts: Array<[string, string | null]> = [
    ['Address', s.address], ['WhatsApp', s.phone ? s.whatsappNumber : null], ['Email', s.email], ['Payment', s.paymentTerms],
    ['Delivers in', s.leadTimeDays === null ? null : plural(s.leadTimeDays, 'day')], ['NTN', s.ntn], ['STRN', s.strn],
  ];
  const known = facts.filter((f): f is [string, string] => !!f[1]);
  return (
    <div className="flex min-w-0 flex-col gap-5">
      <Card className="overflow-hidden">
        <div className={cn('flex flex-wrap items-start justify-between gap-3 px-5 py-5 sm:px-6', heroBg)}>
          <div className="min-w-0">
            <h2 className="text-2xl font-extrabold">{s.name}</h2>
            <p className="text-[15px] text-white/90">{[s.supplierCode, s.contactPerson].filter(Boolean).join(', ')}</p>
            {phone ? <a href={`tel:${phone.replace(/[^+\d]/g, '')}`} className="text-lg font-bold text-white underline underline-offset-2">{phone}</a> : <p className="text-[15px] text-white/90">No phone number saved</p>}
          </div>
          <div className="sm:text-right">
            {!s.isActive && <Pill tone="muted">Inactive</Pill>}
            <p className="text-[28px] font-extrabold leading-tight tabular-nums">{rs(s.totalAmount)}</p>
            <p className="text-[15px] text-white/90">bought in all</p>
          </div>
        </div>
        <div className="flex flex-col gap-4 p-5 sm:p-6">
          {known.length > 0 && <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">{known.map(([k, v]) => <Fact key={k} k={k} v={<span title={v} className="whitespace-normal">{v}</span>} />)}</div>}
          {s.notes && <p className="text-[15px] text-muted-foreground">{s.notes}</p>}
          {h?.averageDays != null && <p className="text-[15px]">Orders arrive after <b>{num(h.averageDays)} {h.averageDays === 1 ? 'day' : 'days'}</b> on average.</p>}
          <div className="flex flex-wrap gap-2.5">
            {s.isActive && <Link href={`${ROUTES.STORE_PURCHASE_ORDERS}?supplier=${s.id}`} className={linkBtn()}><ClipboardList className="mr-1.5 size-4" />New order</Link>}
            <Button variant="outline" onClick={onEdit}><Pencil className="mr-1.5 h-4 w-4" />Change details</Button>
          </div>
        </div>
      </Card>

      {q.isError ? <ErrorBlock error={q.error} onRetry={() => void q.refetch()} /> : !h ? <Skeleton className="h-64 rounded-2xl" /> : h.receipts.length === 0 ? (
        <Card className="p-5 text-[15px] text-muted-foreground sm:p-6">Nothing has been received from {s.name} yet. Prices and deliveries show here after the first one.</Card>
      ) : (
        <>
          <Prices items={h.items} />
          <div className="grid items-start gap-5 lg:grid-cols-2">
            <Months months={h.months} />
            <Card className="p-5 sm:p-6">
              <h3 className="text-xl font-bold">Last deliveries</h3>
              <ul className="mt-2 divide-y divide-border">
                {h.receipts.map((r) => (
                  <li key={r.id} className="flex justify-between gap-3 py-2.5 text-[15px]">
                    <span className="min-w-0"><b className="block">{fd(r.receiptDate)}</b><span className="block truncate text-sm text-muted-foreground" title={r.items ?? ''}>{r.receiptNo}, {titleCase(r.items ?? '')}</span></span>
                    <span className="whitespace-nowrap font-semibold tabular-nums">{rs(r.totalAmount)}</span>
                  </li>
                ))}
              </ul>
            </Card>
          </div>
        </>
      )}
    </div>
  );
}

function Prices({ items }: { items: StoreSupplierHistory['items'] }) {
  const [open, setOpen] = useState<string | null>(null);
  const of = items.find((i) => i.itemId === open) ?? [...items].sort((a, b) => b.history.length - a.history.length)[0];
  // The same package size throughout, so a smaller bag does not look like a cheaper price.
  const bars = of ? of.history.map((x) => ({ ...x, price: (x.price / x.packageQty) * of.packageQty })) : [];
  const max = Math.max(1, ...bars.map((b) => b.price));
  return (
    <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
      <Card className="p-5 sm:p-6">
        <h3 className="text-xl font-bold">Prices</h3>
        <ul className="mt-2 divide-y divide-border">
          {items.map((i) => {
            const pct = changePct({ price: i.price, holds: i.packageQty }, i.previousPrice === null ? null : { price: i.previousPrice, holds: i.previousPackageQty ?? i.packageQty });
            const other = i.otherUnitPrice === null ? null : i.otherUnitPrice * i.packageQty;
            return (
              <li key={i.itemId}>
                <button type="button" aria-pressed={i === of} onClick={() => setOpen(i.itemId)} className="flex w-full items-start justify-between gap-3 py-3 text-left text-[15px] hover:text-primary">
                  <span className="min-w-0">
                    <b className={cn('block', i === of && 'text-primary')}>{titleCase(i.itemName)}</b>
                    <span className="block text-sm text-muted-foreground">{i.packageName} of {qty(i.packageQty, i.baseUnit)}, {fd(i.lastDay)}</span>
                    {other !== null && other < i.price && <span className="block text-sm font-semibold text-amber-800 dark:text-amber-300">{i.otherSupplier} was cheaper: {rs(other)}</span>}
                  </span>
                  <span className="whitespace-nowrap text-right">
                    <b className="block tabular-nums">{rs(i.price)}</b>
                    {pct ? <span className={cn('text-sm font-semibold', pct > 0 ? 'text-red-700 dark:text-red-400' : 'text-emerald-700 dark:text-emerald-400')}>{num(Math.abs(pct))}% {pct > 0 ? 'higher' : 'lower'}</span> : <span className="text-sm text-muted-foreground">{pct === 0 ? 'Same as before' : 'First price'}</span>}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </Card>
      {of && (
        <Card className="p-5 sm:p-6">
          <h3 className="text-xl font-bold">{titleCase(of.itemName)} over time</h3>
          <p className="text-[15px] text-muted-foreground">Rupees for {of.packageName} of {qty(of.packageQty, of.baseUnit)}</p>
          <Bars rows={bars.map((b, i) => ({ key: `${b.day}-${i}`, label: fd(b.day).replace(/ \d{4}$/, ''), value: b.price, share: b.price / max }))} />
        </Card>
      )}
    </div>
  );
}

function Months({ months }: { months: StoreSupplierHistory['months'] }) {
  const max = Math.max(1, ...months.map((m) => m.amount));
  return (
    <Card className="p-5 sm:p-6">
      <h3 className="text-xl font-bold">Bought each month</h3>
      <p className="text-[15px] text-muted-foreground">Rupees, last 6 months</p>
      <Bars rows={months.map((m) => ({ key: m.month, label: new Date(`${m.month}-01T00:00:00Z`).toLocaleDateString('en-GB', { month: 'short', timeZone: 'UTC' }), value: m.amount, share: m.amount / max }))} />
    </Card>
  );
}

/** A few bars with their figures; the newest is crimson. */
function Bars({ rows }: { rows: Array<{ key: string; label: string; value: number; share: number }> }) {
  return (
    <ul className="mt-5 flex justify-around gap-1">
      {rows.map((r, i) => (
        <li key={r.key} className="flex min-w-0 flex-1 flex-col items-center gap-1.5 text-center">
          <span className="flex h-32 flex-col items-center justify-end gap-1">
            <b className="text-xs tabular-nums">{r.value ? num(Math.round(r.value)) : ''}</b>
            <i aria-hidden className={cn('w-7 rounded-t-md', i === rows.length - 1 ? 'bg-[#c8102e]' : 'bg-[#e8c4b0]')} style={{ height: `${r.share * 100}px` }} />
          </span>
          <span className="text-xs text-muted-foreground">{r.label}</span>
        </li>
      ))}
    </ul>
  );
}

const TEXT = ['name', 'contactPerson', 'phone', 'whatsappNumber', 'email', 'address', 'category', 'paymentTerms', 'ntn', 'strn', 'notes'] as const;
type TextKey = (typeof TEXT)[number];

function SupplierDialog({ token, s, onClose, onSaved }: { token: string; s: StoreSupplier | null; onClose: () => void; onSaved: (s: StoreSupplier) => void }) {
  const saveM = useSaveStoreSupplier(token);
  const [f, setF] = useState(() => Object.fromEntries(TEXT.map((k) => [k, s?.[k] ?? ''])) as Record<TextKey, string>);
  const [days, setDays] = useState(s?.leadTimeDays == null ? '' : String(s.leadTimeDays));
  const [active, setActive] = useState(s?.isActive ?? true);
  const [errs, setErrs] = useState<Record<string, string>>({});

  const save = () => {
    const parsed = StoreSupplierInputSchema.safeParse({
      ...Object.fromEntries(TEXT.map((k) => [k, f[k].trim() || (k === 'name' ? '' : null)])),
      whatsappNumber: f.whatsappNumber.replace(/[\s-]/g, '') || null,
      leadTimeDays: days === '' ? null : Number(days),
      isActive: active,
    });
    if (!parsed.success) { setErrs(Object.fromEntries(parsed.error.issues.map((i) => [String(i.path[0]), i.message]))); return; }
    setErrs({});
    saveM.mutate({ id: s?.id, input: parsed.data }, {
      onSuccess: (x) => { toast.success(`${x.name} saved.`); onSaved(x); },
      onError: (e) => toast.error(errorMessage(e)),
    });
  };
  const input = (k: TextKey, label: string, max: number, extra?: { placeholder?: string; type?: string; required?: boolean }) => (
    <Field label={label} required={extra?.required} error={errs[k]}>
      <input className={inputCls(!!errs[k])} type={extra?.type ?? 'text'} placeholder={extra?.placeholder} maxLength={max} value={f[k]} onChange={(e) => { const v = e.target.value; setF((x) => ({ ...x, [k]: v })); }} />
    </Field>
  );

  return (
    <Dialog open onOpenChange={(o) => !o && !saveM.isPending && onClose()}>
      <DialogContent className="md:max-w-[680px]">
        <DialogHeader>
          <DialogTitle>{s ? `Change ${s.name}` : 'Add supplier'}</DialogTitle>
          <DialogDescription>Only the name is needed. You can add the rest later.</DialogDescription>
        </DialogHeader>
        <div className="grid max-h-[60vh] gap-4 overflow-y-auto pr-1 sm:grid-cols-2">
          {input('name', 'Supplier name', 120, { required: true })}
          {input('contactPerson', 'Person to ask for', 120)}
          {input('phone', 'Phone', 30, { type: 'tel' })}
          {input('whatsappNumber', 'WhatsApp', 30, { type: 'tel', placeholder: '+923001234567' })}
          <div className="sm:col-span-2">{input('address', 'Address', 300)}</div>
          {input('paymentTerms', 'How we pay', 120, { placeholder: 'e.g. Cash on delivery' })}
          <Field label="Days to deliver" error={errs['leadTimeDays']}>
            <input inputMode="numeric" className={inputCls(!!errs['leadTimeDays'])} value={days} onChange={(e) => setDays(e.target.value.replace(/\D/g, '').slice(0, 4))} />
          </Field>
          {input('email', 'Email', 120, { type: 'email' })}
          {input('category', 'What they sell', 60)}
          {input('ntn', 'NTN', 30)}
          {input('strn', 'STRN', 30)}
          <Field label="Notes" className="sm:col-span-2">
            <Textarea rows={2} maxLength={500} value={f.notes} onChange={(e) => { const v = e.target.value; setF((x) => ({ ...x, notes: v })); }} />
          </Field>
          {s && (
            <label className="flex items-start gap-3 text-[15px] sm:col-span-2">
              <input type="checkbox" className="mt-0.5 size-6 accent-[#c8102e]" checked={active} onChange={(e) => setActive(e.target.checked)} />
              <span><b>We buy from this supplier</b><span className="block text-sm text-muted-foreground">Untick to hide them when receiving and ordering, here and in WhatsApp Purchasing. Their history stays.</span></span>
            </label>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" disabled={saveM.isPending} onClick={onClose}>Go back</Button>
          <Button disabled={saveM.isPending} onClick={save}>{saveM.isPending ? 'Saving…' : 'Save'}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
