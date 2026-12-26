'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';
import { AlertTriangle, Lock, RotateCw } from 'lucide-react';
import type { StoreAction, StoreDemandStatus, StoreMe, StorePlanItem, StorePlanState, StoreRequestStatus } from '@mb/shared';
import { STORE_DEMAND_STATUS_LABELS, STORE_PLAN_LABELS, STORE_REQUEST_STATUS_LABELS, STORE_STOCK_STATUS_LABEL, STORE_STOCK_STATUS_TONE, storeStockStatus } from '@mb/shared';
import { useAuth } from '@/hooks/useAuth';
import { useStoreMe } from '@/lib/store';
import { ApiError } from '@/lib/api/client';
import { getPageTitle } from '@/utils/pageTitles';
import { Button, buttonVariants } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';

export { ConfirmDialog } from '@/components/purchasing/parts';

// ── Session ──────────────────────────────────────────────────────────────────

/**
 * Token, the caller's Store permissions (GET /api/store/me) and a `can()`
 * that hides what the API would refuse. The API decides; this only stops a
 * button from being offered that would 403.
 */
export function useStoreSession() {
  const { token, user } = useAuth();
  const t = token ?? '';
  const me = useStoreMe(t);
  const can = (a: StoreAction) => !!me.data?.can?.[a];
  return { token: t, role: user?.role ?? '', userName: user?.displayName ?? user?.email ?? '', me, can, today: me.data?.businessDate ?? '' };
}

export type StoreSession = ReturnType<typeof useStoreSession>;

// ── Formatting ───────────────────────────────────────────────────────────────

const PK = 'en-PK';

/** Rs. 12,345 (whole rupees, as the Store pages show money). */
export function rs(n: number | null | undefined): string {
  const v = Number(n ?? 0);
  return `${v < 0 ? '−' : ''}Rs. ${Math.round(Math.abs(v)).toLocaleString(PK)}`;
}

/** A quantity: up to 3 decimals, grouped. */
export function num(n: number | null | undefined): string {
  return (Math.round(Number(n ?? 0) * 1000) / 1000).toLocaleString(PK, { maximumFractionDigits: 3 });
}

/**
 * Title-Case an item name for display only — fixes the "EGG" / "oil" / "Sugar"
 * casing mix. A word that is already mixed-case (e.g. "pH", "McVitie") is left
 * alone. Stored data is never changed; uniqueness is still case-insensitive.
 */
export function titleCase(s: string): string {
  return s.replace(/\S+/g, (w) => (/[a-z]/.test(w) && /[A-Z]/.test(w) ? w : w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()));
}

export const qty = (n: number | null | undefined, unit: string | null | undefined) => `${num(n)} ${unit ?? ''}`.trim();

/** Rs. 2,000.50 / KG — a per-unit rate keeps its paisa. */
export function rate(n: number | null | undefined, unit?: string): string {
  const v = Number(n ?? 0).toLocaleString(PK, { maximumFractionDigits: 2 });
  return unit ? `Rs. ${v}/${unit}` : `Rs. ${v}`;
}

/** 10 Nov 2026 */
export function fd(d: string | null | undefined): string {
  if (!d) return '—';
  const x = new Date(`${String(d).slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(x.getTime())) return String(d);
  return x.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' });
}

/** 10 Nov 2026, 14:05 (Karachi) */
export function fdt(ts: string | null | undefined): string {
  if (!ts) return '—';
  const x = new Date(ts);
  if (Number.isNaN(x.getTime())) return String(ts);
  return x.toLocaleString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Karachi' });
}

export const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** The API's own sentence for a refusal says more than a generic failure. */
export function errorMessage(err: unknown, fallback = 'Something went wrong. Try again.'): string {
  return err instanceof ApiError || err instanceof Error ? err.message || fallback : fallback;
}

/** YYYY-MM-DD arithmetic on a business date (no time zone in play). */
export function addDays(day: string, n: number): string {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

// ── Status pills (design: Store pages) ───────────────────────────────────────

export type Tone = 'amber' | 'blue' | 'green' | 'red' | 'muted';
const TONES: Record<Tone, string> = {
  amber: 'bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300',
  blue: 'bg-blue-100 text-blue-800 dark:bg-blue-500/15 dark:text-blue-300',
  green: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300',
  red: 'bg-red-100 text-red-700 dark:bg-red-500/15 dark:text-red-300',
  muted: 'bg-muted text-muted-foreground',
};

export function Pill({ tone, children, className }: { tone: Tone; children: ReactNode; className?: string }) {
  return (
    <span className={cn('inline-flex items-center whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold store:px-3 store:py-1 store:text-[13px] store:font-bold', TONES[tone], className)}>
      {children}
    </span>
  );
}

export const DEMAND_TONE: Record<StoreDemandStatus, Tone> = {
  pending_review: 'amber',
  ready_to_issue: 'blue',
  issued: 'green',
  received: 'green',
  rejected: 'red',
  cancelled: 'muted',
};

export function DemandStatusPill({ status }: { status: StoreDemandStatus }) {
  return <Pill tone={DEMAND_TONE[status]}>{STORE_DEMAND_STATUS_LABELS[status]}</Pill>;
}

export const LINE_TONE: Record<string, Tone> = { pending: 'amber', approved: 'blue', issued: 'green', rejected: 'red' };
export const LINE_LABEL: Record<string, string> = { pending: 'Pending', approved: 'Approved', issued: 'Issued', rejected: 'Rejected' };

/**
 * Stock state of an item: Inactive / Out / Low / OK — from the one shared
 * definition (`storeStockStatus`) so this and the Dashboard KPIs agree. Low is
 * amber and Out is red, per the shared status-colour language (§10).
 */
export function stockTone(status: string, available: number, minStock: number): { tone: Tone; label: string } {
  const s = storeStockStatus({ status, availableQty: available, minStock });
  return { tone: STORE_STOCK_STATUS_TONE[s], label: STORE_STOCK_STATUS_LABEL[s] };
}

const PLAN_TONE: Record<StorePlanState, Tone> = { out: 'red', now: 'red', soon: 'amber', ok: 'green' };

/** What to do about an item: Out of stock / Order today / Order this week / Enough. */
export function PlanPill({ state }: { state: StorePlanState }) {
  return state === 'out'
    ? <Pill tone="muted" className="bg-[#1f0a10] text-white dark:bg-white dark:text-black">{STORE_PLAN_LABELS.out}</Pill>
    : <Pill tone={PLAN_TONE[state]}>{STORE_PLAN_LABELS[state]}</Pill>;
}

/** "3 days", "None left", "Not used lately". */
export const daysText = (p: Pick<StorePlanItem, 'daysLeft' | 'availableQty'>) =>
  p.availableQty <= 0 ? 'None left' : p.daysLeft === null ? 'Not used lately' : p.daysLeft < 1 ? 'Less than 1 day' : plural(p.daysLeft, 'day');

/** 7 Bags of 50 KG */
export const packs = (n: number, name: string, holds: number, unit: string) =>
  `${num(n)} ${n === 1 ? name : /(s|x|ch|sh)$/i.test(name) ? `${name}es` : `${name}s`} of ${qty(holds, unit)}`;

const REQUEST_TONE: Record<StoreRequestStatus, Tone> = { pending: 'amber', approved: 'green', rejected: 'red', cancelled: 'muted' };
export function RequestPill({ status }: { status: StoreRequestStatus }) {
  return <Pill tone={REQUEST_TONE[status]}>{STORE_REQUEST_STATUS_LABELS[status]}</Pill>;
}

// ── Layout pieces ────────────────────────────────────────────────────────────

/** A link that looks like a button, at the Store's button size. */
export const linkBtn = (variant: 'default' | 'outline' = 'default', className?: string) =>
  cn(buttonVariants({ variant }), 'h-11 rounded-xl px-4 font-semibold max-md:rounded-xl', variant === 'outline' && 'bg-card text-foreground max-md:shadow-none', className);

/**
 * Store page frame: the page's heading and one line about it, the page's
 * actions on the right, and a loading / no-access state while /me resolves.
 */
export function StorePage({
  session,
  title,
  subtitle,
  actions,
  needs = 'view',
  children,
}: {
  session: StoreSession;
  /** The page's heading; its name in the menu when left out. */
  title?: string;
  subtitle: ReactNode;
  actions?: ReactNode;
  /** The action this page is for; without it the page says so instead of 403-ing every call. */
  needs?: StoreAction;
  children: ReactNode;
}) {
  const { me } = session;
  const name = getPageTitle(usePathname());
  return (
    <div className="flex min-w-0 flex-col gap-4 store:gap-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="store-title text-2xl font-extrabold leading-tight tracking-tight sm:text-[28px]">{title ?? name}</h1>
          <p className="mt-1 max-w-[75ch] text-[15px] text-muted-foreground">{subtitle}</p>
        </div>
        {actions && me.data?.can[needs] ? <div className="flex flex-wrap gap-2">{actions}</div> : null}
      </div>
      {me.isLoading ? (
        <div className="grid gap-3">
          <Skeleton className="h-24 w-full rounded-2xl" />
          <Skeleton className="h-64 w-full rounded-2xl" />
        </div>
      ) : me.isError ? (
        <ErrorBlock error={me.error} onRetry={() => void me.refetch()} />
      ) : !me.data?.can[needs] ? (
        <Denied />
      ) : (
        children
      )}
    </div>
  );
}

export function Denied({ text = 'Your account cannot open this part of the Store. Ask Admin if you need it.' }: { text?: string }) {
  return (
    <div className="flex flex-col items-center gap-2 rounded-2xl border border-dashed border-border bg-card p-8 text-center text-sm text-muted-foreground">
      <Lock className="h-5 w-5" />
      {text}
    </div>
  );
}

export function ErrorBlock({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-2xl border border-red-200 bg-red-50 p-6 text-center text-sm text-red-800 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300">
      <AlertTriangle className="h-5 w-5" />
      <span>{errorMessage(error, 'Could not load this. Check the connection and try again.')}</span>
      {onRetry && (
        <Button size="sm" variant="outline" onClick={onRetry}>
          <RotateCw className="mr-1.5 h-3.5 w-3.5" /> Try again
        </Button>
      )}
    </div>
  );
}

/** White card with the design's 14px radius and hairline border. */
/** Phone (light): the redesign's white card (mb-card, globals.css). */
export function Card({ className, children }: { className?: string; children: ReactNode }) {
  return <section className={cn('mb-card min-w-0 rounded-2xl border border-border bg-card', className)}>{children}</section>;
}

export function CardHead({ title, right, className }: { title: ReactNode; right?: ReactNode; className?: string }) {
  return (
    // Phone (light): a plain H3 heading on the card, no rule (mb-head).
    <div className={cn('mb-head flex items-center justify-between gap-3 border-b border-border px-4 py-3 store:border-b-0 store:px-5 store:pb-1 store:pt-5', className)}>
      <span className="mb-head-title text-[13px] font-bold uppercase tracking-wide text-muted-foreground store:text-xl store:normal-case store:tracking-normal store:text-foreground">{title}</span>
      {right}
    </div>
  );
}

/** KPI tile (Store Dashboard): small caps label, big tabular figure, one line of context. */
export function Kpi({ label, value, sub, tone, href, hero }: {
  label: string; value: string; sub?: string; tone?: 'good' | 'warn' | 'bad' | 'info'; href?: string;
  /** Phone (light) only: the headline figure as the violet hero. */
  hero?: boolean;
}) {
  const color = tone === 'good' ? 'text-emerald-700 dark:text-emerald-400' : tone === 'warn' ? 'text-amber-700 dark:text-amber-400' : tone === 'bad' ? 'text-red-700 dark:text-red-400' : tone === 'info' ? 'text-blue-800 dark:text-blue-300' : 'text-foreground';
  const body = (
    <>
      <span className="text-[11.5px] font-semibold uppercase tracking-wider text-muted-foreground store:text-sm store:normal-case store:tracking-normal">{label}</span>
      <span className={cn('truncate text-lg font-extrabold tabular-nums tracking-tight sm:text-[23px]', color)}>{value}</span>
      {sub ? <span className="text-[12.5px] leading-snug text-muted-foreground">{sub}</span> : null}
    </>
  );
  // Phone (light): a pastel tile (mb-tile), or the violet hero.
  const cls = cn('flex min-w-0 flex-col gap-1 rounded-2xl border border-border bg-card px-4 py-3.5 text-foreground', hero ? 'mb-hero mb-hero-strip' : 'mb-tile');
  return href ? (
    <Link href={href} className={cn(cls, 'transition-colors hover:border-primary/50')}>{body}</Link>
  ) : (
    <div className={cls}>{body}</div>
  );
}

/** The crimson band and the crimson head of a panel. */
export const heroBg = 'bg-[linear-gradient(115deg,#d91e38_0%,#b8102c_45%,#7c0a20_100%)] text-white';

/** The page's headline figures on one crimson band. */
export function HeroStrip({ figures }: { figures: Array<{ value: string; label: string }> }) {
  return (
    <dl className={cn('grid grid-cols-2 gap-x-4 gap-y-4 rounded-3xl px-6 py-5 min-[900px]:grid-cols-4', heroBg)}>
      {figures.map((f) => (
        <div key={f.label} className="flex min-w-0 flex-col-reverse justify-end">
          <dt className="text-[15px] text-white/90">{f.label}</dt>
          <dd className="truncate text-2xl font-extrabold tabular-nums sm:text-[28px] sm:leading-9">{f.value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** A thin bar, 0 to 1. */
export function Meter({ share, className, bar = 'bg-[#c8102e]' }: { share: number; className?: string; bar?: string }) {
  return (
    <div aria-hidden className={cn('h-2 overflow-hidden rounded-full bg-[#f3dcd0] dark:bg-white/15', className)}>
      <div className={cn('h-full rounded-full', bar)} style={{ width: `${Math.min(1, Math.max(0, share)) * 100}%` }} />
    </div>
  );
}

/** The design's segmented control: a muted track with the chosen option raised. */
export function Segmented<T extends string>({ value, options, onChange, className }: {
  value: T;
  options: Array<{ value: T; label: ReactNode }>;
  onChange: (v: T) => void;
  className?: string;
}) {
  return (
    <div role="tablist" className={cn('inline-flex max-w-full gap-0.5 overflow-x-auto rounded-lg bg-muted p-0.5 max-md:rounded-2xl max-md:p-1 store:gap-2 store:rounded-none store:bg-transparent store:p-0', className)}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="tab"
          aria-selected={value === o.value}
          onClick={() => onChange(o.value)}
          className={cn(
            'h-8 shrink-0 whitespace-nowrap rounded-md px-3 text-[13px] font-medium transition-colors store:h-10 store:rounded-full store:border store:px-4 store:text-sm store:font-bold',
            value === o.value
              ? 'bg-card text-foreground shadow-sm store:border-[#7c0a20] store:bg-[#7c0a20] store:text-white store:shadow-none'
              : 'text-muted-foreground hover:text-foreground store:border-border store:bg-card store:text-foreground',
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** Label + value cell used in detail panels and facts rows. */
export function Fact({ k, v, className }: { k: string; v: ReactNode; className?: string }) {
  return (
    <div className={cn('min-w-0', className)}>
      <div className="text-[11.5px] font-semibold uppercase tracking-wide text-muted-foreground store:text-[13px] store:normal-case store:tracking-normal">{k}</div>
      <div className="truncate text-sm font-medium tabular-nums">{v}</div>
    </div>
  );
}

// ── Date range (Today / Yesterday / Last 7 days / This month / Custom) ───────

export type RangePreset = 'today' | 'yesterday' | 'last7' | 'month' | 'custom';

export function presetRange(preset: RangePreset, today: string): { from: string; to: string } | null {
  if (!today) return null;
  switch (preset) {
    case 'today': return { from: today, to: today };
    case 'yesterday': { const y = addDays(today, -1); return { from: y, to: y }; }
    case 'last7': return { from: addDays(today, -6), to: today };
    case 'month': return { from: `${today.slice(0, 8)}01`, to: today };
    default: return null;
  }
}

export function DateRange({ today, from, to, preset, onChange, presets = true }: {
  today: string;
  from: string;
  to: string;
  preset: RangePreset;
  onChange: (next: { from: string; to: string; preset: RangePreset }) => void;
  presets?: boolean;
}) {
  const pick = (p: RangePreset) => {
    const r = presetRange(p, today);
    onChange(r ? { ...r, preset: p } : { from, to, preset: 'custom' });
  };
  const input = 'h-9 rounded-lg border border-border bg-card px-2 text-[13px] tabular-nums store:h-11 store:rounded-xl store:text-sm';
  return (
    <div className="flex min-w-0 max-w-full flex-wrap items-center gap-2">
      {presets && (
        <Segmented<RangePreset>
          value={preset}
          onChange={pick}
          options={[
            { value: 'today', label: 'Today' },
            { value: 'yesterday', label: 'Yesterday' },
            { value: 'last7', label: 'Last 7 days' },
            { value: 'month', label: 'This month' },
            { value: 'custom', label: 'Custom' },
          ]}
        />
      )}
      <div className="flex items-center gap-1.5">
        <input type="date" aria-label="From" className={input} value={from} max={to || today}
          onChange={(e) => e.target.value && onChange({ from: e.target.value, to, preset: 'custom' })} />
        <span className="text-xs text-muted-foreground">to</span>
        <input type="date" aria-label="To" className={input} value={to} min={from} max={today}
          onChange={(e) => e.target.value && onChange({ from, to: e.target.value, preset: 'custom' })} />
      </div>
    </div>
  );
}

/** A plain select styled like the design's filter controls. */
export function FilterSelect({ value, onChange, children, label, className }: {
  value: string;
  onChange: (v: string) => void;
  children: ReactNode;
  label: string;
  className?: string;
}) {
  return (
    <select
      aria-label={label}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className={cn('h-9 min-w-0 rounded-lg border border-border bg-card px-2 text-[13px] text-foreground store:h-11 store:rounded-xl store:px-3 store:text-sm store:font-semibold', className)}
    >
      {children}
    </select>
  );
}

/** Field wrapper for the Store forms: label, control, and a hint that turns into the error. */
export function Field({ label, required, optional, hint, error, children, className }: {
  label: string;
  required?: boolean;
  optional?: boolean;
  hint?: ReactNode;
  error?: string | null;
  children: ReactNode;
  className?: string;
}) {
  return (
    <label className={cn('flex min-w-0 flex-col gap-1', className)}>
      <span className="text-[12.5px] font-semibold text-foreground store:text-sm">
        {label}
        {required ? <span className="text-red-600"> *</span> : null}
        {optional ? <span className="font-normal text-muted-foreground"> (optional)</span> : null}
      </span>
      {children}
      {error ? <span className="text-xs font-semibold text-red-700 dark:text-red-400">{error}</span> : hint ? <span className="text-xs text-muted-foreground">{hint}</span> : null}
    </label>
  );
}

export const inputCls = (bad?: boolean) =>
  cn('h-10 w-full min-w-0 rounded-lg border bg-card px-3 text-sm text-foreground md:h-9 store:h-12 store:rounded-xl store:px-3.5 store:text-base', bad ? 'border-red-600' : 'border-border');

/** Read the Store keeper's StoreMe, typed. */
export type { StoreMe };
