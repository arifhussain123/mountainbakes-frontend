'use client';

import { Loader2, RefreshCw } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';

/**
 * Branch pages — the shapes the design repeats (Figma "Branch …" pages,
 * 2026-12-26): one joined row of key figures whose first cell is teal, white
 * cards with a plain heading, dots for colour keys. Colours are theme tokens.
 */

/** The deep teal fill: the first key figure, the marked bar. Same in both modes. */
export const TEAL_FILL = 'bg-linear-145 from-[#12807a] via-[#0d6965] to-[#084f4c]';

export interface KeyFigure {
  label: string;
  value: React.ReactNode;
  note?: React.ReactNode;
  /** Colour of the figure itself, e.g. a loss. Ignored on the teal cell. */
  valueClassName?: string;
}

/** Whole class names, so Tailwind finds them. An odd count gives the first cell a full phone row. */
const FIGURE_COLUMNS: Record<number, string> = {
  3: 'grid-cols-2 sm:grid-cols-3 [&>*:first-child]:max-sm:col-span-2',
  4: 'grid-cols-2 xl:grid-cols-4',
  5: 'grid-cols-2 xl:grid-cols-5 [&>*:first-child]:max-xl:col-span-2',
  6: 'grid-cols-2 lg:grid-cols-3 wide:grid-cols-6',
};

/** The joined row of key figures at the top of a page. */
export function KeyFigures({
  items,
  loading,
  plain,
  className,
  label,
}: {
  items: KeyFigure[];
  loading?: boolean;
  /** No teal cell: the second row of a page. */
  plain?: boolean;
  className?: string;
  label?: string;
}) {
  return (
    <dl
      aria-label={label}
      aria-busy={loading}
      className={cn(
        'grid gap-px overflow-hidden rounded-xl border bg-border shadow-[0_1px_2px_rgba(11,60,58,0.04)]',
        FIGURE_COLUMNS[items.length] ?? FIGURE_COLUMNS[4],
        className,
      )}
    >
      {items.map((f, i) => {
        const lead = i === 0 && !plain;
        return (
          <div key={f.label} className={cn('min-w-0 px-4 py-3.5', lead ? cn(TEAL_FILL, 'text-white') : 'bg-card')}>
            <dt className={cn('text-[13px] font-medium', lead ? 'text-white/85' : 'text-muted-foreground')}>{f.label}</dt>
            {loading ? (
              <dd>
                <Skeleton className={cn('mt-2 h-6 w-24', lead && 'bg-white/20')} />
                <Skeleton className={cn('mt-2 h-3 w-28 max-w-full', lead && 'bg-white/20')} />
              </dd>
            ) : (
              <dd>
                <div
                  className={cn(
                    'mt-1 text-[22px] leading-7 font-semibold tracking-[-0.02em] break-words tabular-nums',
                    !lead && f.valueClassName,
                  )}
                >
                  {f.value}
                </div>
                {f.note && (
                  <div className={cn('mt-0.5 text-xs', lead ? 'text-white/80' : 'text-muted-foreground')}>{f.note}</div>
                )}
              </dd>
            )}
          </div>
        );
      })}
    </dl>
  );
}

/** Opens a half of the page: a heading, a quiet line, and its controls. */
export function SectionHeading({ title, note, children }: { title: string; note?: React.ReactNode; children?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3 pt-2">
      <div>
        <h3 className="text-lg leading-6 font-semibold tracking-[-0.01em]">{title}</h3>
        {note && <p className="mt-0.5 text-[13px] text-muted-foreground">{note}</p>}
      </div>
      {children}
    </div>
  );
}

/** A white card with its heading on it. */
export function Panel({
  title,
  note,
  aside,
  children,
  className,
  bodyClassName,
}: {
  title: string;
  note?: React.ReactNode;
  aside?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  bodyClassName?: string;
}) {
  return (
    <section className={cn('mb-card min-w-0 overflow-hidden rounded-xl border bg-card', className)}>
      <header className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1 px-4 pt-4">
        <div className="min-w-0">
          <h3 className="text-base leading-6 font-semibold tracking-[-0.01em]">{title}</h3>
          {note && <p className="text-[13px] text-muted-foreground">{note}</p>}
        </div>
        {aside}
      </header>
      <div className={cn('px-4 pt-3 pb-4', bodyClassName)}>{children}</div>
    </section>
  );
}

/** A dot of colour for a key. `className` carries the background token. */
export function Swatch({ className }: { className: string }) {
  return <span aria-hidden className={cn('inline-block size-2 shrink-0 rounded-full', className)} />;
}

export interface SegmentOption<T extends string> {
  value: T;
  label: string;
  count?: number | null;
}

/** One choice of a few, on a pale track; the chosen one is teal. */
export function Segmented<T extends string>({
  options,
  value,
  onChange,
  label,
  className,
}: {
  options: SegmentOption<T>[];
  value: T;
  onChange: (next: T) => void;
  label: string;
  className?: string;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className={cn('no-scrollbar flex max-w-full gap-1 overflow-x-auto rounded-xl border bg-card p-1', className)}
    >
      {options.map((o) => {
        const on = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(o.value)}
            className={cn(
              'flex shrink-0 items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-[13px] font-semibold whitespace-nowrap transition-colors max-md:min-h-10 max-md:flex-1 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none focus-visible:ring-inset',
              on ? cn(TEAL_FILL, 'text-white') : 'text-muted-foreground hover:bg-accent hover:text-accent-foreground',
            )}
          >
            {o.label}
            {o.count != null && (
              <span className={cn('text-xs tabular-nums', on ? 'text-white/80' : 'text-muted-foreground')}>
                {o.count.toLocaleString()}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

/**
 * A section that could not load.
 *
 * One sentence and a Retry. The technical detail goes to the logger at the call
 * site — a Postgres or PostgREST message on a shop-floor screen is noise at best.
 */
export function SectionError({
  what,
  onRetry,
  retrying,
}: {
  what: string;
  onRetry: () => void;
  retrying: boolean;
}) {
  return (
    <div role="alert" className="mb-card rounded-md border bg-card px-4 py-8 text-center">
      <p className="text-sm font-semibold">Unable to load {what}</p>
      <p className="mt-1 text-sm text-muted-foreground">Please try again.</p>
      <Button className="mt-4" variant="outline" onClick={onRetry} disabled={retrying}>
        {retrying ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />}
        Retry
      </Button>
    </div>
  );
}

/** Quiet line for a panel with nothing to draw. */
export function PanelEmpty({ children }: { children: React.ReactNode }) {
  return <p className="py-8 text-center text-sm text-muted-foreground">{children}</p>;
}
