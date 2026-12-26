'use client';

import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { createColumnHelper } from '@tanstack/react-table';
import { toast } from 'sonner';
import { ArrowLeft, Camera, Check, CheckCircle2, Copy, Eye, Minus, PackageOpen, Plus, Trash2 } from 'lucide-react';
import type { Attachment, StoreItem, StorePrice, StorePurchaseOrder, StoreReceipt, StoreReceiptInput } from '@mb/shared';
import { STORE_PO_OPEN, StoreReceiptInputSchema, poMissing } from '@mb/shared';
import { ApiError } from '@/lib/api/client';
import { AttachmentGallery } from '@/components/shared/AttachmentGallery';
import { DataTable } from '@/components/shared/DataTable';
import { EmptyState } from '@/components/shared/EmptyState';
import { PhotoCapture } from '@/components/shared/PhotoCapture';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/utils';
import {
  newSubmissionKey, useAddStoreSupplier, useReceiveStock, useStoreItems, useStoreLookups, useStorePlan, useStorePrices, useStorePurchaseOrder, useStorePurchaseOrders, useStoreReceipt, useStoreReceipts, useStoreSuppliers,
} from '@/lib/store';
import { ROUTES } from '@/utils/routes';
import {
  Card, ErrorBlock, Field, StorePage, addDays, errorMessage, fd, inputCls, num, plural, qty, rs, titleCase, useStoreSession,
} from './parts';
import { allowsFraction, changePct } from './plan-model';

/**
 * New Stock Receiving (Figma: "2 · New Stock Receiving" / "5 · Phone Receive").
 * Three steps: who delivered it, what came, check and save. A desktop shows them
 * together; a phone shows one at a time. One delivery from one supplier, any
 * number of items. Prices come from Price Control on the
 * receiving date and can be changed on the line: a changed price is saved on
 * this receipt only. Any other package on the Store's list can be received too,
 * with what it holds and its price typed here. Each line becomes its own costed batch.
 */

/** The dropdown choice that opens the new-supplier box; never a supplier id. */
const NEW = '__new__';

interface Line {
  key: string;
  itemId: string;
  priceId: string;
  /** A package picked from the full list ('' while priceId names one), and what one of it holds. */
  pkgName: string;
  pkgQty: string;
  pkgs: string;
  /** The price typed for this receipt; null until typed, so Price Control's applies if it has one. */
  override: string | null;
  reason: string;
  batch: string;
  expiry: string;
}

interface Form {
  /** null: not touched yet, so the business date applies. */
  date: string | null;
  vendor: string; // supplier id, NEW, or ''
  newName: string;
  invoiceNo: string;
  remarks: string;
  photos: Attachment[];
  lines: Line[];
  /** The purchase order this delivery is for. */
  po: { id: string; poNo: string } | null;
}

let lineSeq = 0;
const newLine = (): Line => ({ key: `l${++lineSeq}`, itemId: '', priceId: '', pkgName: '', pkgQty: '', pkgs: '', override: null, reason: '', batch: '', expiry: '' });
const emptyForm = (): Form => ({ date: null, vendor: '', newName: '', invoiceNo: '', remarks: '', photos: [], lines: [newLine()], po: null });

/**
 * The prices an item can be received at on `day`: the API's rule
 * (app.store_price_state) — not deactivated, started, and no newer live price
 * for the same package has started since. Worked out from the full history so
 * a back-dated receipt is offered the price that was in force on that day.
 */
function activePricesOn(prices: StorePrice[], itemId: string, day: string): StorePrice[] {
  const live = prices.filter((p) => p.status === 'active' && p.itemId === itemId && p.effectiveFrom <= day);
  return live
    .filter((p) => !live.some((o) => o !== p && o.packageName === p.packageName && Number(o.packageQty) === Number(p.packageQty)
      && (o.effectiveFrom > p.effectiveFrom || (o.effectiveFrom === p.effectiveFrom && o.createdAt > p.createdAt))))
    .sort((a, b) => a.packageName.localeCompare(b.packageName) || a.packageQty - b.packageQty);
}

/** Marks a choice from the full package list; every other value is a price id. */
const PKG = 'pkg:';

/** Bag → Bags, Box → Boxes. */
const many = (name: string) => (/(s|x|ch|sh)$/i.test(name) ? `${name}es` : `${name}s`);

type LineErr = Partial<Record<'item' | 'price' | 'pkgQty' | 'pkgs' | 'override' | 'expiry', string>>;

const duplicateOf = (err: unknown): string | null => {
  if (!(err instanceof ApiError) || err.status !== 409) return null;
  const d = err.details as { code?: string; duplicateOf?: string } | undefined;
  return d?.code === 'duplicate_receipt' ? d.duplicateOf ?? '' : null;
};

const col = createColumnHelper<StoreReceipt>();

export function StoreReceivingPage() {
  const session = useStoreSession();
  const { token, can, today, userName, me } = session;
  const store = me.data?.store;
  const canOverride = can('receive.override');

  const itemsQ = useStoreItems(token);
  const pricesQ = useStorePrices(token, { history: true });
  const lookupsQ = useStoreLookups(token);
  const suppliersQ = useStoreSuppliers(token);
  const recentQ = useStoreReceipts(token, { limit: 8 });
  // For "Copy last delivery": a supplier may not have delivered lately.
  const historyQ = useStoreReceipts(token, { limit: 100 });
  const planQ = useStorePlan(token);
  const planById = useMemo(() => new Map((planQ.data?.items ?? []).map((p) => [p.itemId, p])), [planQ.data]);
  const [askedPo, setAskedPo] = useState<string | null>(null);
  const askedPoQ = useStorePurchaseOrder(token, askedPo);
  const openPosQ = useStorePurchaseOrders(token, { status: [...STORE_PO_OPEN], limit: 200 });
  const receiveM = useReceiveStock(token);
  const addSupplierM = useAddStoreSupplier(token);
  /** Saved from this page; shown until the refetched list has them. */
  const [added, setAdded] = useState<{ id: string; name: string }[]>([]);

  const [f, setF] = useState<Form>(emptyForm);
  /** The item being filled in; finished ones close to one line. null: the last. */
  const [openKey, setOpenKey] = useState<string | null>(null);
  /** The step a phone shows. */
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [tried, setTried] = useState(false);
  const [dup, setDup] = useState<string | null>(null);
  const [confirmDup, setConfirmDup] = useState(false);
  const [last, setLast] = useState<StoreReceipt | null>(null);
  const [viewing, setViewing] = useState<string | null>(null);
  const keyRef = useRef<{ key: string; sig: string } | null>(null);

  const items = useMemo(() => (itemsQ.data ?? []).filter((i) => i.status === 'active'), [itemsQ.data]);
  const itemById = useMemo(() => new Map(items.map((i) => [i.id, i])), [items]);
  const prices = useMemo(() => pricesQ.data ?? [], [pricesQ.data]);
  const packages = useMemo(() => (lookupsQ.data ?? []).filter((x) => x.kind === 'purchase_unit' && x.isActive).map((x) => x.value), [lookupsQ.data]);
  const suppliers = useMemo(() => {
    const list: { id: string; name: string }[] = suppliersQ.data ?? [];
    const extra = added.filter((a) => !list.some((s) => s.id === a.id));
    return extra.length ? [...list, ...extra].sort((a, b) => a.name.localeCompare(b.name)) : list;
  }, [suppliersQ.data, added]);

  const date = f.date ?? today;

  // ── calc (the design's calc(), against live data) ─────────────────────────
  const seen = new Set<string>();
  const lines = f.lines.map((l) => {
    const it: StoreItem | null = l.itemId ? itemById.get(l.itemId) ?? null : null;
    const ps = it ? activePricesOn(prices, it.id, date || today) : [];
    const typedQty = Number(l.pkgQty);
    const qtyOk = l.pkgQty !== '' && typedQty > 0 && (allowsFraction(it?.baseUnit ?? '') || Number.isInteger(typedQty));
    // A typed package that Price Control prices is that price, as the API has it.
    const P = (l.pkgName
      ? ps.find((p) => qtyOk && p.packageName === l.pkgName && Number(p.packageQty) === typedQty)
      : ps.find((p) => p.id === l.priceId)) ?? null;
    const pk = P ? { name: P.packageName, holds: Number(P.packageQty) } : it && l.pkgName && qtyOk ? { name: l.pkgName, holds: typedQty } : null;
    const pkgs = Number(l.pkgs);
    const ok = l.pkgs !== '' && Number.isInteger(pkgs) && pkgs >= 1;
    const typed = canOverride && pk && l.override !== null ? Number(l.override) : null;
    const badPrice = typed != null ? !(typed > 0) : !!pk && !P;
    // Typing the Price Control price back in is not a change.
    const ovr = typed != null && !badPrice && typed !== (P ? Number(P.price) : null) ? typed : null;
    const ppp = badPrice ? 0 : ovr ?? (P ? Number(P.price) : 0);
    const received = pk && ok ? pkgs * pk.holds : 0;
    const amount = pk && ok ? pkgs * ppp : 0;
    const e: LineErr = {};
    if (!it) e.item = 'Select an item.';
    else if (!ps.length && !canOverride) e.item = 'No active price. Ask Finance to set one in Price Control.';
    else if (!l.pkgName && !P) e.price = 'Select the package delivered.';
    if (it && l.pkgName && !qtyOk) e.pkgQty = typedQty > 0 ? `Whole ${it.baseUnit.toLowerCase()} only.` : `Enter how much one ${l.pkgName} holds.`;
    if (!ok) e.pkgs = 'Whole number, 1 or more.';
    if (badPrice) e.override = P ? 'Enter a price above 0.' : 'Enter the price paid.';
    if (l.expiry && l.expiry <= (date || today)) e.expiry = 'Must be after the receiving date.';
    let dupLine = false;
    if (pk) { const k = `${l.itemId}|${pk.name}|${pk.holds}`; if (seen.has(k)) dupLine = true; seen.add(k); }
    // Against the last delivery of the item, per unit, so another package size compares fairly.
    const was = it ? planById.get(it.id) : undefined;
    const before = was?.lastReceivedOn ? { price: was.price, holds: was.packageQty } : null;
    const change = pk ? changePct({ price: ppp, holds: pk.holds }, before) : null;
    const lastPrice = pk && before?.price ? (before.price / before.holds) * pk.holds : null;
    return { l, it, ps, P, pk, pkgs, ok, ovr, ppp, received, amount, e, dupLine, change, lastPrice };
  });

  const head: { date?: string; vendor?: string } = {};
  if (!f.vendor) head.vendor = 'Select the supplier.';
  else if (f.vendor === NEW) head.vendor = 'Save the new supplier name first.';
  if (!date) head.date = 'Select the date.';
  else if (today && date > today) head.date = "Can't be in the future.";
  else if (store?.openingDate && date < store.openingDate) head.date = 'Before the store went live.';
  const anyLine = lines.some((x) => Object.keys(x.e).length > 0);
  const dupLine = lines.some((x) => x.dupLine);
  const total = lines.reduce((a, x) => a + x.amount, 0);
  const lineErr = tried && (anyLine || dupLine)
    ? (dupLine ? 'The same item and package appears twice. Combine them into one line.' : 'Fix the highlighted items before saving.')
    : '';

  const dearer = lines.filter((x) => (x.change ?? 0) > 0);
  const lastDelivery = (historyQ.data?.rows ?? []).find((x) => !f.vendor || f.vendor === NEW || x.supplierId === f.vendor);
  /** The same items and amounts as that supplier's last delivery. Prices are today's where Price Control has one. */
  const copyLast = () => {
    if (!lastDelivery) return;
    const copied = lastDelivery.lines.flatMap((b): Line[] => {
      const it = itemById.get(b.itemId);
      if (!it || !b.packageName || !b.packageQty) return [];
      const P = activePricesOn(prices, it.id, date || today).find((p) => p.packageName === b.packageName && Number(p.packageQty) === Number(b.packageQty));
      if (!P && !canOverride) return [];
      return [{
        ...newLine(), itemId: it.id, priceId: P?.id ?? '', pkgName: P ? '' : b.packageName, pkgQty: P ? '' : String(Number(b.packageQty)),
        pkgs: String(b.packages ?? ''), override: P ? null : String(b.pricePerPackage ?? ''),
      }];
    });
    if (!copied.length) { toast.error(`None of the items on ${lastDelivery.receiptNo} can be copied.`); return; }
    setF((x) => ({ ...x, lines: copied, vendor: x.vendor && x.vendor !== NEW ? x.vendor : lastDelivery.supplierId && suppliers.some((v) => v.id === lastDelivery.supplierId) ? lastDelivery.supplierId : x.vendor }));
    setOpenKey(null);
    const left = lastDelivery.lines.length - copied.length;
    toast.success(`${plural(copied.length, 'item')} copied from ${lastDelivery.receiptNo}${left ? `, ${left} left out` : ''}. Check the amounts and prices.`);
  };

  /** What is still missing on the order. Prices are the order's; the bill decides. */
  const fillFrom = (o: StorePurchaseOrder) => {
    const missing = o.lines.filter((l) => poMissing(l) > 0);
    const filled = missing.flatMap((l): Line[] => {
      const it = itemById.get(l.itemId);
      if (!it) return [];
      const P = activePricesOn(prices, it.id, date || today).find((p) => p.packageName === l.packageName && Number(p.packageQty) === Number(l.packageQty));
      if (!P && !canOverride) return [];
      return [{
        ...newLine(), itemId: it.id, priceId: P?.id ?? '', pkgName: P ? '' : l.packageName, pkgQty: P ? '' : String(Number(l.packageQty)),
        pkgs: String(Math.ceil(poMissing(l) / l.packageQty)), override: canOverride && l.expectedPrice > 0 ? String(l.expectedPrice) : null,
      }];
    });
    if (!filled.length) { toast.error(`Nothing on ${o.poNo} can be received.`); return; }
    setAdded((x) => [...x.filter((a) => a.id !== o.supplierId), { id: o.supplierId, name: o.supplierName }]);
    setF((x) => ({ ...x, vendor: o.supplierId, lines: filled, po: { id: o.id, poNo: o.poNo } }));
    setOpenKey('');
    if (filled.length < missing.length) toast.warning(`${plural(missing.length - filled.length, 'item')} on ${o.poNo} cannot be received here.`);
  };
  const openPo = !f.po && f.vendor && f.vendor !== NEW ? openPosQ.data?.rows.find((o) => o.supplierId === f.vendor) : undefined;

  const activeKey = openKey ?? f.lines[f.lines.length - 1].key;
  const itemsBad = anyLine || dupLine;

  // ── edits ─────────────────────────────────────────────────────────────────
  const setLine = (key: string, patch: Partial<Line>) =>
    setF((x) => ({ ...x, lines: x.lines.map((l) => (l.key === key ? { ...l, ...patch } : l)) }));
  const pickItem = (key: string, itemId: string) => {
    const ps = itemId ? activePricesOn(prices, itemId, date || today) : [];
    setLine(key, { itemId, priceId: ps.length === 1 ? ps[0].id : '', pkgName: '', pkgQty: '', override: null, reason: '' });
  };
  const pickPackage = (key: string, it: StoreItem, value: string) => {
    const name = value.startsWith(PKG) ? value.slice(PKG.length) : '';
    setLine(key, {
      priceId: name ? '' : value,
      pkgName: name,
      // The item's own purchase unit already says what it holds.
      pkgQty: name && name === it.purchaseUnit && it.conversionQty > 0 ? String(it.conversionQty) : '',
      override: null,
      reason: '',
    });
  };
  // "Receive" on another Store page names the item: ?item=<id>. Once, when the prices are known.
  const prefilled = useRef(false);
  const ready = !!today && itemsQ.isSuccess && pricesQ.isSuccess;
  useEffect(() => {
    if (!ready || prefilled.current) return;
    prefilled.current = true;
    const po = new URLSearchParams(window.location.search).get('po');
    const ask = () => setAskedPo(po);
    if (po) { ask(); return; }
    const id = new URLSearchParams(window.location.search).get('item');
    if (!id || !itemById.has(id)) return;
    const ps = activePricesOn(prices, id, today);
    const fill = () => setF((x) => (x.lines.length === 1 && !x.lines[0].itemId
      ? { ...x, lines: [{ ...x.lines[0], itemId: id, priceId: ps.length === 1 ? ps[0].id : '' }] } : x));
    fill();
  }, [ready, itemById, prices, today]);

  // "Receive delivery" on a purchase order: ?po=<id>. Once, when the order is here.
  const poFilled = useRef(false);
  useEffect(() => {
    if (!askedPoQ.data || poFilled.current) return;
    poFilled.current = true;
    const o = askedPoQ.data;
    const fill = () => (STORE_PO_OPEN.includes(o.status) ? fillFrom(o) : toast.error(`${o.poNo} is not open for delivery.`));
    fill();
  });

  const toTop = () => document.querySelector('main')?.scrollTo(0, 0);
  const go = (n: 1 | 2 | 3) => { setStep(n); setTried(false); toTop(); };
  const next = () => {
    if (step === 1 ? Object.keys(head).length : itemsBad) { setTried(true); return; }
    go(step === 1 ? 2 : 3);
  };
  const addLine = () => {
    const l = newLine();
    setF((s) => ({ ...s, lines: [...s.lines, l] }));
    setOpenKey(l.key);
  };
  const removeLine = (key: string) => {
    setF((s) => ({ ...s, lines: s.lines.filter((y) => y.key !== key) }));
    setOpenKey(null);
  };
  /** What one package holds. Changing a Price Control package makes it a typed one. */
  const setHolds = (l: Line, P: StorePrice | null, v: string) => {
    if (!/^\d*\.?\d{0,3}$/.test(v)) return;
    setLine(l.key, l.pkgName ? { pkgQty: v } : { priceId: '', pkgName: P?.packageName ?? '', pkgQty: v });
  };

  const clear = () => {
    setF(emptyForm());
    setOpenKey(null);
    setStep(1);
    setTried(false);
    setDup(null);
    setConfirmDup(false);
    keyRef.current = null;
  };

  const saveSupplier = () => {
    const name = f.newName.trim();
    if (!name || addSupplierM.isPending) return;
    addSupplierM.mutate(name, {
      onSuccess: (s) => {
        setAdded((x) => [...x.filter((a) => a.id !== s.id), { id: s.id, name: s.name }]);
        setF((x) => ({ ...x, vendor: s.id, newName: '' }));
        toast.success(`${s.name} saved to the supplier list.`);
      },
      onError: (e) => toast.error(errorMessage(e)),
    });
  };

  const save = () => {
    if (receiveM.isPending) return;
    if (Object.keys(head).length || anyLine || dupLine || (dup && !confirmDup)) {
      setTried(true);
      setStep(Object.keys(head).length ? 1 : itemsBad ? 2 : 3);
      return;
    }
    const known = suppliers.find((s) => s.id === f.vendor);
    const input: StoreReceiptInput = {
      receiptDate: date,
      supplierId: f.vendor,
      supplierName: known?.name ?? null,
      invoiceNo: f.invoiceNo.trim() || null,
      remarks: f.remarks.trim() || null,
      attachmentIds: f.photos.map((p) => p.id),
      ...(f.po ? { poId: f.po.id } : {}),
      ...(dup && confirmDup ? { confirmDuplicate: true } : {}),
      lines: lines.map((x) => ({
        itemId: x.l.itemId,
        ...(x.P ? { priceId: x.P.id } : { packageName: x.pk?.name, packageQty: x.pk?.holds }),
        packages: x.pkgs,
        overridePrice: x.ovr != null ? x.ovr : null,
        overrideReason: x.P && x.ovr != null ? x.l.reason.trim() || null : null,
        batchNo: x.l.batch.trim() || null,
        expiryDate: x.l.expiry || null,
      })),
    };
    const parsed = StoreReceiptInputSchema.safeParse(input);
    if (!parsed.success) { setTried(true); toast.error(parsed.error.issues[0]?.message ?? 'Check the receipt and try again.'); return; }
    // One key per submission; a retry of the identical submission reuses it.
    const sig = JSON.stringify(parsed.data);
    if (!keyRef.current || keyRef.current.sig !== sig) keyRef.current = { key: newSubmissionKey(), sig };
    receiveM.mutate({ input: parsed.data, key: keyRef.current.key }, {
      onSuccess: (r) => {
        toast.success(`${r.receiptNo} saved · ${rs(r.totalAmount)}`);
        setLast(r);
        clear();
        toTop();
      },
      onError: (err) => {
        const d = duplicateOf(err);
        if (d !== null) {
          setDup(d || 'an earlier receipt');
          setConfirmDup(false);
          setTried(true);
          toast.warning(errorMessage(err));
        } else {
          toast.error(errorMessage(err));
        }
      },
    });
  };

  const columns = useMemo(() => [
    col.accessor('receiptNo', { header: 'Receiving ID', meta: { mobile: 'subtitle' }, cell: (c) => <span className="whitespace-nowrap font-mono text-xs">{c.getValue()}</span> }),
    col.accessor('receiptDate', { header: 'Date', meta: { mobile: 'figure' }, cell: (c) => <span className="whitespace-nowrap tabular-nums">{fd(c.getValue())}</span> }),
    col.accessor('supplierName', { header: 'Supplier', meta: { mobile: 'title' }, cell: (c) => <span className="font-semibold">{c.getValue()}</span> }),
    col.accessor((r) => r.lines.map((l) => l.itemName ?? l.itemNo ?? '').join(', '), {
      id: 'items',
      header: 'Items',
      meta: { mobileFull: true },
      cell: (c) => <span className="text-muted-foreground">{c.getValue()}</span>,
    }),
    col.display({
      id: 'picture',
      header: 'Picture',
      meta: { mobileFull: true },
      cell: (c) => {
        const r = c.row.original;
        return (
          <AttachmentGallery attachments={r.attachments} size="md" title="Receipt picture" emptyText="—"
            details={<p className="text-sm"><b className="font-mono">{r.receiptNo}</b> · {r.supplierName} · {fd(r.receiptDate)}</p>} />
        );
      },
    }),
    col.accessor('totalAmount', { header: 'Amount', meta: { align: 'center', mobile: 'figure' }, cell: (c) => <span className="whitespace-nowrap font-bold tabular-nums">{rs(c.getValue())}</span> }),
    col.accessor((r) => r.receivedByName ?? '—', { id: 'by', header: 'Received By', cell: (c) => <span className="whitespace-nowrap text-muted-foreground">{c.getValue()}</span> }),
    col.display({
      id: 'actions',
      header: '',
      cell: (c) => <Button size="sm" variant="ghost" onClick={() => setViewing(c.row.original.id)}><Eye className="mr-1 h-3.5 w-3.5" />View</Button>,
    }),
  ], []);

  const formLoading = itemsQ.isLoading || pricesQ.isLoading || lookupsQ.isLoading;
  const formError = itemsQ.isError ? itemsQ : pricesQ.isError ? pricesQ : lookupsQ.isError ? lookupsQ : null;
  const vendorErr = tried ? head.vendor ?? null : null;
  const dateErr = tried ? head.date ?? null : null;
  const supplier = suppliers.find((x) => x.id === f.vendor)?.name;
  const isReady = !formError && !formLoading;
  const hide = (n: number) => (step === n ? '' : 'max-md:hidden');

  return (
    <StorePage
      session={session}
      title="Receive stock"
      subtitle="Fill the three parts, then save. Stock goes up when you save."
      needs="receive"
    >
      {last && (
        <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl bg-[#e4f3ea] px-5 py-4 text-[15px] text-[#1c7449] dark:bg-emerald-500/15 dark:text-emerald-200">
          <span className="flex items-center gap-2.5"><CheckCircle2 className="size-5 shrink-0" /><span><b>{last.receiptNo}</b> saved. Store stock has been updated.</span></span>
          <div className="flex gap-4 font-bold">
            <button type="button" className="min-h-9 underline-offset-2 hover:underline" onClick={() => setViewing(last.id)}>View receipt</button>
            <Link className="flex min-h-9 items-center underline-offset-2 hover:underline" href={ROUTES.STORE_STOCK}>Open stock</Link>
          </div>
        </div>
      )}

      {formError ? (
        <ErrorBlock error={formError.error} onRetry={() => void formError.refetch()} />
      ) : formLoading ? (
        <div className="grid gap-4"><Skeleton className="h-48 rounded-2xl" /><Skeleton className="h-80 rounded-2xl" /></div>
      ) : (
        <div className="grid items-start gap-5 min-[1100px]:grid-cols-[minmax(0,1fr)_340px]">
          {/* Phone: where you are, and the way back. */}
          <div className="flex flex-col gap-3 md:hidden">
            <div className="flex min-h-10 items-center gap-2">
              {step > 1 && (
                <button type="button" aria-label="Back" onClick={() => go(step === 3 ? 2 : 1)} className="-ml-2 flex size-10 items-center justify-center rounded-xl">
                  <ArrowLeft className="size-5" />
                </button>
              )}
              <span className="text-sm font-semibold text-muted-foreground">Step {step} of 3</span>
            </div>
            <div aria-hidden className="grid grid-cols-3 gap-1.5">
              {[1, 2, 3].map((n) => <span key={n} className={cn('h-1.5 rounded-full', n <= step ? 'bg-primary' : 'bg-border')} />)}
            </div>
          </div>

          <div className={cn('flex min-w-0 flex-col gap-5', step === 3 && 'max-md:hidden')}>
            {/* ── 1 ── */}
            <Card className={cn('flex flex-col gap-4 p-5', hide(1))}>
              <Step n={1} title="Who delivered it?" />
              <div className="grid gap-4 sm:grid-cols-2 min-[1400px]:grid-cols-3">
                <Field label="Supplier" required error={vendorErr}
                  hint={suppliersQ.isError ? 'Could not load the supplier list. Reload the page to try again.' : undefined}>
                  <select className={inputCls(!!vendorErr && f.vendor !== NEW)} value={f.vendor} disabled={!!f.po}
                    onChange={(e) => { const v = e.target.value; setF((x) => ({ ...x, vendor: v })); setDup(null); setConfirmDup(false); }}>
                    <option value="">{suppliersQ.isLoading ? 'Loading suppliers…' : 'Select supplier'}</option>
                    {suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                    <option value={NEW}>+ Add new supplier</option>
                  </select>
                  {f.vendor === NEW && (
                    <div className="mt-1.5 flex gap-2">
                      <input className={inputCls(!!vendorErr)} value={f.newName} maxLength={120} placeholder="New supplier name" aria-label="New supplier name" autoFocus
                        disabled={addSupplierM.isPending}
                        onChange={(e) => { const v = e.target.value; setF((x) => ({ ...x, newName: v })); }}
                        onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); saveSupplier(); } }} />
                      <Button type="button" onClick={saveSupplier} disabled={!f.newName.trim() || addSupplierM.isPending}>
                        {addSupplierM.isPending ? 'Saving…' : 'Save'}
                      </Button>
                    </div>
                  )}
                </Field>
                <Field label="Date" required error={dateErr}>
                  <input type="date" className={cn(inputCls(!!dateErr), 'tabular-nums')} value={date} max={today || undefined} min={store?.openingDate ?? undefined}
                    onChange={(e) => { setF((x) => ({ ...x, date: e.target.value })); setDup(null); setConfirmDup(false); }} />
                </Field>
                <Field label="Bill number" optional>
                  <input className={inputCls()} value={f.invoiceNo} maxLength={60} placeholder="Type the number"
                    onChange={(e) => { const v = e.target.value; setF((x) => ({ ...x, invoiceNo: v })); }} />
                </Field>
              </div>
              {askedPoQ.isError && <Problem>The order could not be loaded. {errorMessage(askedPoQ.error)}</Problem>}
              {f.po ? (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[#fcebbf] px-4 py-3 text-[15px] text-[#4a2c00]">
                  <span>For order <b>{f.po.poNo}</b>. The items still missing are filled in. Change what did not come.</span>
                  <button type="button" className="min-h-9 font-bold underline-offset-2 hover:underline" onClick={() => setF((x) => ({ ...x, po: null }))}>Not for this order</button>
                </div>
              ) : openPo && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[#fcebbf] px-4 py-3 text-[15px] text-[#4a2c00]">
                  <span><b>{openPo.poNo}</b> from this supplier is still open.</span>
                  <button type="button" className="min-h-9 font-bold underline-offset-2 hover:underline" onClick={() => fillFrom(openPo)}>Fill in from the order</button>
                </div>
              )}
              <div className="flex items-start gap-3.5 rounded-xl bg-muted px-4 py-3.5">
                <Camera aria-hidden className="mt-0.5 size-6 shrink-0 text-primary" />
                {f.vendor && f.vendor !== NEW ? (
                  <div className="min-w-0 flex-1">
                    <PhotoCapture entity="store_receipt" label="Picture of the bill or delivery (optional)" captureLabel="Take picture"
                      value={f.photos} onChange={(photos) => setF((x) => ({ ...x, photos }))} disabled={receiveM.isPending} />
                  </div>
                ) : (
                  <div>
                    <b className="block text-[15px]">Picture of the bill</b>
                    <span className="text-sm text-muted-foreground">Select the supplier, then take the picture. It shows in Recent receipts.</span>
                  </div>
                )}
              </div>
            </Card>

            {/* ── 2 ── */}
            <Card className={cn('flex flex-col gap-4 p-5', hide(2))}>
              <Step n={2} title="What came?" />
              {lines.map((x, i) => {
                const { l, it, ps, P, pk } = x;
                const u = it?.baseUnit ?? '';
                const bad = tried && (Object.keys(x.e).length > 0 || x.dupLine);
                const err = (k: keyof LineErr) => (tried ? x.e[k] ?? null : null);
                const locked = !!it && !ps.length && !canOverride;
                const overridden = !!P && x.ovr != null;
                const remove = f.lines.length > 1 && (
                  <Button variant="ghost" className="text-red-700 dark:text-red-400" aria-label={`Remove item ${i + 1}`} onClick={() => removeLine(l.key)}>
                    <Trash2 className="h-4 w-4" /><span className="max-sm:hidden">Remove</span>
                  </Button>
                );

                if (l.key !== activeKey && it && pk && !Object.keys(x.e).length && !x.dupLine) {
                  return (
                    <div key={l.key} className="flex items-center gap-2 rounded-xl border border-border px-4 py-3 sm:gap-3">
                      <div className="min-w-0 flex-1">
                        <b className="block truncate text-base">{titleCase(it.name)}</b>
                        <span className="block text-sm text-muted-foreground">
                          {num(x.pkgs)} {x.pkgs === 1 ? pk.name : many(pk.name)} of {num(pk.holds)} {u} at {rs(x.ppp)}
                        </span>
                      </div>
                      <b className="whitespace-nowrap text-base tabular-nums">{rs(x.amount)}</b>
                      <Button variant="outline" aria-label={`Change ${it.name}`} onClick={() => setOpenKey(l.key)}>Change</Button>
                    </div>
                  );
                }

                const pkgName = pk?.name ?? (l.pkgName || P?.packageName) ?? '';
                const one = pkgName || 'package';
                const setPkgs = (n: number) => setLine(l.key, { pkgs: n > 0 ? String(n) : '' });
                return (
                  <div key={l.key} data-line={i + 1} className={cn('flex min-w-0 flex-col gap-4',
                    f.lines.length > 1 && 'rounded-xl border p-4',
                    f.lines.length > 1 && (bad ? 'border-red-400' : 'border-border'))}>
                    <div className="flex items-start gap-3">
                      <Field label="Item" required className="flex-1" error={err('item')}
                        hint={it ? (locked ? <b className="text-amber-700 dark:text-amber-400">No active price. Ask Finance to set one in Price Control.</b> : `${qty(it.availableQty, u)} in store now`) : undefined}>
                        <select className={inputCls(!!err('item'))} value={l.itemId} onChange={(e) => pickItem(l.key, e.target.value)}>
                          <option value="">Select item</option>
                          {items.map((o) => <option key={o.id} value={o.id}>{o.name} · {o.itemCode}</option>)}
                        </select>
                      </Field>
                      {remove && <div className="pt-6">{remove}</div>}
                    </div>

                    {it && !locked && (
                      <div role="radiogroup" aria-label="Package" className="flex flex-col gap-2">
                        <span className="text-sm font-semibold">Package<span className="text-red-600"> *</span></span>
                        {ps.length > 0 && (
                          <Chips caption={canOverride && packages.length > 0 ? 'With a Price Control price' : undefined}>
                            {ps.map((p) => (
                              <Chip key={p.id} on={!l.pkgName && l.priceId === p.id} onClick={() => pickPackage(l.key, it, p.id)}>
                                {p.packageName} of {num(p.packageQty)} {u}
                              </Chip>
                            ))}
                          </Chips>
                        )}
                        {canOverride && packages.length > 0 && (
                          <Chips caption={ps.length ? 'All packages' : undefined}>
                            {packages.map((n) => (
                              <Chip key={n} on={l.pkgName === n} onClick={() => pickPackage(l.key, it, PKG + n)}>{n}</Chip>
                            ))}
                          </Chips>
                        )}
                        {err('price') && <span className="text-xs font-semibold text-red-700 dark:text-red-400">{err('price')}</span>}
                      </div>
                    )}

                    <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
                      <Field label={it ? `${u} in one ${one}` : 'In one package'} required error={err('pkgQty')}>
                        <input inputMode="decimal" placeholder="0" className={cn(inputCls(!!err('pkgQty')), 'font-semibold tabular-nums')}
                          disabled={!pkgName || !canOverride} value={l.pkgName ? l.pkgQty : P ? String(Number(P.packageQty)) : ''}
                          onChange={(e) => setHolds(l, P, e.target.value.replace(/,/g, ''))} />
                      </Field>
                      <div className="flex min-w-0 flex-col gap-1">
                        <label htmlFor={`pkgs-${l.key}`} className="truncate text-sm font-semibold">How many {pkgName ? many(pkgName) : 'packages'}?<span className="text-red-600"> *</span></label>
                        <div className={cn('flex h-12 overflow-hidden rounded-xl border bg-card', err('pkgs') ? 'border-red-600' : 'border-border')}>
                          <button type="button" aria-label="One less" disabled={!(x.pkgs > 0)} onClick={() => setPkgs(x.pkgs - 1)}
                            className="flex w-11 shrink-0 items-center justify-center bg-muted disabled:opacity-40"><Minus className="size-4.5" /></button>
                          <input id={`pkgs-${l.key}`} inputMode="numeric" placeholder="0" value={l.pkgs}
                            className="w-full min-w-0 bg-transparent text-center text-lg font-bold tabular-nums"
                            onChange={(e) => setLine(l.key, { pkgs: e.target.value.replace(/[^\d]/g, '') })} />
                          <button type="button" aria-label="One more" onClick={() => setPkgs((x.pkgs || 0) + 1)}
                            className="flex w-11 shrink-0 items-center justify-center bg-muted"><Plus className="size-4.5" /></button>
                        </div>
                        {err('pkgs') && <span className="text-xs font-semibold text-red-700 dark:text-red-400">{err('pkgs')}</span>}
                      </div>
                      <Field label={`Price of one ${one} (Rs.)`} required className="max-sm:col-span-2" error={err('override')}
                        hint={P ? (overridden ? <b className="text-amber-700 dark:text-amber-400">This receipt only. Price Control has {rs(P.price)}</b> : canOverride ? 'From Price Control. You can change it' : 'From Price Control') : pk ? 'Not in Price Control. Saved on this receipt only' : undefined}>
                        <input inputMode="decimal" className={cn(inputCls(!!err('override')), 'font-semibold tabular-nums')}
                          disabled={!pk || !canOverride} placeholder="0" value={pk ? l.override ?? (P ? String(P.price) : '') : ''}
                          onChange={(e) => {
                            const v = e.target.value.replace(/,/g, '');
                            if (/^\d*\.?\d{0,2}$/.test(v)) setLine(l.key, { override: v });
                          }} />
                      </Field>
                    </div>

                    {x.received > 0 && (
                      <div className="flex flex-wrap items-baseline justify-between gap-x-5 gap-y-1 border-t border-border pt-3 text-[15px]">
                        <span>Adds <b>{qty(x.received, u)}</b></span>
                        <span>Stock will be <b>{qty((it?.availableQty ?? 0) + x.received, u)}</b></span>
                        {x.change !== null && x.lastPrice !== null && (
                          <span className={cn('font-semibold', x.change > 0 ? 'text-red-700 dark:text-red-400' : 'text-emerald-700 dark:text-emerald-400')}>
                            {x.change === 0 ? 'Same price as last time' : `${num(Math.abs(x.change))}% ${x.change > 0 ? 'higher' : 'lower'} than last time (${rs(x.lastPrice)})`}
                          </span>
                        )}
                        <b className="ml-auto whitespace-nowrap text-lg tabular-nums">{rs(x.amount)}</b>
                      </div>
                    )}

                    {overridden && (
                      <Field label="Reason for price change" optional>
                        <input className={inputCls()} value={l.reason} maxLength={200} placeholder="e.g. New rate on the supplier's bill"
                          onChange={(e) => setLine(l.key, { reason: e.target.value })} />
                      </Field>
                    )}
                    <details open={!!(l.batch || l.expiry) || undefined}>
                      <summary className="w-fit cursor-pointer py-1 text-[15px] font-semibold text-primary">Batch number and expiry date (optional)</summary>
                      <div className="grid gap-4 pt-2 sm:grid-cols-2">
                        <Field label="Batch number">
                          <input className={inputCls()} value={l.batch} maxLength={60} onChange={(e) => setLine(l.key, { batch: e.target.value })} />
                        </Field>
                        <Field label="Expiry date" error={err('expiry')}>
                          <input type="date" className={cn(inputCls(!!err('expiry')), 'tabular-nums')} value={l.expiry} min={date ? addDays(date, 1) : undefined}
                            onChange={(e) => setLine(l.key, { expiry: e.target.value })} />
                        </Field>
                      </div>
                    </details>
                  </div>
                );
              })}
              {lineErr && <Problem>{lineErr}</Problem>}
              <div className="flex flex-wrap gap-2.5">
                <Button variant="outline" className="max-md:flex-1" onClick={addLine}><Plus className="h-4 w-4" />Add another item</Button>
                {lastDelivery && !f.lines.some((l) => l.itemId) && (
                  <Button variant="outline" className="max-md:flex-1" onClick={copyLast}><Copy className="h-4 w-4" />Copy last delivery</Button>
                )}
              </div>
            </Card>
          </div>

          {/* ── 3 ── */}
          <Card className={cn('flex flex-col gap-4 p-5 min-[1100px]:sticky min-[1100px]:top-4', hide(3))}>
            <Step n={3} title="Check and save" />
            <ul className="divide-y divide-border">
              <li className="pb-3">
                <b className="block text-[15px]">{supplier ?? 'No supplier yet'}</b>
                <span className="text-[13px] text-muted-foreground">
                  {fd(date)}{f.po ? `, order ${f.po.poNo}` : ''}{f.invoiceNo.trim() ? `, bill ${f.invoiceNo.trim()}` : ''}{f.photos.length ? `, ${plural(f.photos.length, 'picture')}` : ''}
                </span>
              </li>
              {lines.filter((x) => x.it).map((x) => (
                <li key={x.l.key} className="flex items-center justify-between gap-3 py-3">
                  <span className="min-w-0">
                    <b className="block truncate text-[15px]">{titleCase(x.it!.name)}</b>
                    <span className="text-[13px] text-muted-foreground">
                      {x.pk && x.ok ? `${num(x.pkgs)} ${x.pkgs === 1 ? x.pk.name : many(x.pk.name)}, ${qty(x.received, x.it!.baseUnit)}` : 'Not filled in yet'}
                    </span>
                  </span>
                  <b className="whitespace-nowrap text-[15px] tabular-nums">{x.amount ? rs(x.amount) : '—'}</b>
                </li>
              ))}
            </ul>
            <div className="flex items-baseline justify-between gap-3">
              <b className="text-lg">Total</b>
              <b className="text-[26px] font-extrabold tabular-nums">{rs(total)}</b>
            </div>
            <Field label="Remarks" optional>
              <Textarea rows={2} maxLength={500} value={f.remarks} placeholder="Vehicle, condition of goods…"
                onChange={(e) => { const v = e.target.value; setF((x) => ({ ...x, remarks: v })); }} />
            </Field>
            {dearer.length > 0 && (
              <p className="rounded-xl bg-[#fcebbf] px-4 py-3 text-sm font-semibold text-[#4a2c00]">
                {dearer.map((x) => titleCase(x.it!.name)).join(', ')} {dearer.length === 1 ? 'costs' : 'cost'} more than last time. Check the bill before you save.
              </p>
            )}
            {dup !== null && (
              <div className={cn('flex flex-col gap-2 rounded-xl border px-4 py-3 text-sm text-amber-900 dark:text-amber-200',
                tried && !confirmDup ? 'border-amber-400 bg-amber-100 dark:border-amber-500/50 dark:bg-amber-500/15' : 'border-amber-200 bg-amber-50 dark:border-amber-500/30 dark:bg-amber-500/10')}>
                <span><b>This looks like {dup}</b>, already saved for the same supplier, date and items.</span>
                <label className="flex items-center gap-2 font-medium">
                  <input type="checkbox" className="h-5 w-5 accent-primary" checked={confirmDup} onChange={(e) => setConfirmDup(e.target.checked)} />
                  This is a separate delivery. Save it anyway.
                </label>
              </div>
            )}
            {tried && (Object.keys(head).length > 0 || itemsBad) && (
              <Problem>{head.vendor ?? head.date ?? 'Fix the highlighted items before saving.'}</Problem>
            )}
            <div className="flex flex-col gap-2 max-md:hidden">
              <Button size="lg" onClick={save} disabled={receiveM.isPending}>{receiveM.isPending ? 'Saving…' : 'Save delivery'}</Button>
              <Button variant="ghost" onClick={clear} disabled={receiveM.isPending}>Clear the form</Button>
            </div>
            <p className="text-[13px] text-muted-foreground">
              The prices here are saved on this receipt only. Price Control does not change. Received by {userName || '—'} for {store?.storeCode ?? 'the store'}.
            </p>
            <Button variant="ghost" className="md:hidden" onClick={clear} disabled={receiveM.isPending}>Clear the form</Button>
          </Card>
        </div>
      )}

      <section className={cn('flex min-w-0 flex-col gap-3', step > 1 && 'max-md:hidden')}>
        <h2 className="text-xl font-bold">Recent receipts</h2>
        {recentQ.isError ? (
          <ErrorBlock error={recentQ.error} onRetry={() => void recentQ.refetch()} />
        ) : (
          <DataTable
            columns={columns}
            data={recentQ.data?.rows ?? []}
            loading={recentQ.isLoading}
            sortable
            toolbar={false}
            pager={false}
            pageSize={8}
            empty={<EmptyState icon={PackageOpen} title="No receipts yet" description="Saved receipts show here." />}
          />
        )}
      </section>

      {/* Phone: the total so far and the one next thing to do, in place of the bottom bar. */}
      {isReady && (
        <div className="store-action-bar fixed inset-x-0 bottom-0 z-50 flex items-center justify-between gap-4 border-t border-border bg-card px-5 pb-[max(0.875rem,env(safe-area-inset-bottom))] pt-3.5 md:hidden">
          <div>
            <div className="text-[13px] text-muted-foreground">Total so far</div>
            <div className="text-xl font-extrabold tabular-nums">{rs(total)}</div>
          </div>
          {step < 3
            ? <Button size="lg" onClick={next}>{step === 1 ? 'Next: items' : 'Next: check'}</Button>
            : <Button size="lg" onClick={save} disabled={receiveM.isPending}>{receiveM.isPending ? 'Saving…' : 'Save delivery'}</Button>}
        </div>
      )}

      {viewing && <ReceiptDialog token={token} id={viewing} storeCode={store?.storeCode ?? ''} onClose={() => setViewing(null)} />}
    </StorePage>
  );
}

function Step({ n, title }: { n: number; title: string }) {
  return (
    <h2 className="flex items-center gap-3 text-xl font-bold">
      <span aria-hidden className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary text-base text-primary-foreground">{n}</span>
      {title}
    </h2>
  );
}

function Problem({ children }: { children: ReactNode }) {
  return <div role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-sm font-semibold text-red-800 dark:bg-red-500/10 dark:text-red-300">{children}</div>;
}

function Chips({ caption, children }: { caption?: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      {caption && <span className="text-[13px] text-muted-foreground">{caption}</span>}
      <div className="flex flex-wrap gap-2">{children}</div>
    </div>
  );
}

function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" role="radio" aria-checked={on} onClick={onClick}
      className={cn('flex h-11 items-center gap-1.5 rounded-xl border px-4 text-[15px] font-bold transition-colors',
        on ? 'border-primary bg-accent text-primary ring-1 ring-primary' : 'border-border bg-card text-foreground hover:border-primary/50')}>
      {on && <Check aria-hidden className="size-4" />}
      {children}
    </button>
  );
}

function ReceiptDialog({ token, id, storeCode, onClose }: { token: string; id: string; storeCode: string; onClose: () => void }) {
  const q = useStoreReceipt(token, id);
  const r = q.data;
  const sub = r
    ? [fd(r.receiptDate), r.supplierName, r.invoiceNo ? `Invoice ${r.invoiceNo}` : null, r.receivedByName, storeCode || null].filter(Boolean).join(' · ')
    : '';
  const th = 'px-2.5 py-2 text-[13px] font-semibold text-muted-foreground';
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="md:max-w-[760px]">
        <DialogHeader>
          <DialogTitle className="font-mono">{r?.receiptNo ?? 'Receipt'}</DialogTitle>
          <DialogDescription>{sub}</DialogDescription>
        </DialogHeader>
        {q.isLoading ? (
          <Skeleton className="h-48 w-full" />
        ) : q.isError || !r ? (
          <ErrorBlock error={q.error} onRetry={() => void q.refetch()} />
        ) : (
          <div className="flex max-h-[60vh] flex-col gap-3 overflow-y-auto">
            <div className="overflow-x-auto rounded-lg border border-border">
              <table className="w-full min-w-[640px] border-collapse text-[13px]">
                <thead>
                  <tr>
                    <th className={cn(th, 'text-left')}>Item</th>
                    <th className={cn(th, 'text-left')}>Package</th>
                    <th className={cn(th, 'text-center')}>Packages</th>
                    <th className={cn(th, 'text-center')}>Quantity</th>
                    <th className={cn(th, 'text-center')}>Price / pkg</th>
                    <th className={cn(th, 'text-center')}>Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {r.lines.map((l) => {
                    const u = l.baseUnit ?? '';
                    const meta = [l.itemNo, l.batchNo, l.supplierBatchNo ? `batch ${l.supplierBatchNo}` : null, l.expiryDate ? `exp ${fd(l.expiryDate)}` : null].filter(Boolean).join(' · ');
                    return (
                      <tr key={l.id} className="border-t border-border">
                        <td className="px-2.5 py-2 align-top"><b className="font-semibold">{l.itemName}</b><div className="text-[11.5px] text-muted-foreground">{meta}</div></td>
                        <td className="whitespace-nowrap px-2.5 py-2 align-top">{l.packageName ? `${l.packageName} of ${num(l.packageQty)} ${u}` : '—'}</td>
                        <td className="px-2.5 py-2 text-center align-top tabular-nums">{l.packages ?? '—'}</td>
                        <td className="whitespace-nowrap px-2.5 py-2 text-center align-top tabular-nums">{qty(l.receivedQty, u)}</td>
                        <td className="whitespace-nowrap px-2.5 py-2 text-center align-top tabular-nums">
                          {rs(l.pricePerPackage)}
                          {l.overrideReason ? <div className="text-[11px] text-amber-800 dark:text-amber-300">{l.listPrice != null ? `List ${rs(l.listPrice)} · ` : ''}{l.overrideReason}</div> : null}
                        </td>
                        <td className="whitespace-nowrap px-2.5 py-2 text-center align-top font-bold tabular-nums">{rs(l.amount)}</td>
                      </tr>
                    );
                  })}
                  <tr className="border-t-2 border-border bg-muted/60">
                    <td colSpan={5} className="px-2.5 py-2 font-bold">Total</td>
                    <td className="whitespace-nowrap px-2.5 py-2 text-center font-extrabold tabular-nums">{rs(r.totalAmount)}</td>
                  </tr>
                </tbody>
              </table>
            </div>
            <AttachmentGallery attachments={r.attachments} title="Receipt picture" />
            {r.remarks ? <span className="text-[13px] text-muted-foreground">Remarks: {r.remarks}</span> : null}
          </div>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Close</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
