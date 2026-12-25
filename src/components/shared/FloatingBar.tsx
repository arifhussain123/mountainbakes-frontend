'use client';

import type { ReactNode } from 'react';
import { X } from 'lucide-react';
import { cn } from '@/lib/utils';

/**
 * A bar that stays pinned to the bottom of the page while something is pending:
 * rows ticked on Store Stock, unsaved figures on Branch Stock Control.
 *
 * Sticky, not fixed, so it centres on the page's own column rather than the
 * window (the sidebar takes part of that). Render it as the page's LAST child.
 * On a phone the page column already ends above the BottomNav (its bottom
 * padding), and sticky measures from there, so no extra offset is needed.
 */
export function FloatingBar({ label, onClear, clearLabel, children }: {
  label: ReactNode;
  onClear?: () => void;
  clearLabel?: string;
  children: ReactNode;
}) {
  return (
    <div className="pointer-events-none sticky bottom-4 z-30 flex justify-center no-print max-md:bottom-0">
      <div
        role="region"
        aria-label="Pending actions"
        className="pointer-events-auto flex max-w-full flex-wrap items-center justify-center gap-1 rounded-2xl bg-secondary px-2 py-1.5 text-secondary-foreground shadow-xl"
      >
        {onClear && (
          <BarButton onClick={onClear} aria-label={clearLabel ?? 'Clear'}><X className="h-4 w-4" /></BarButton>
        )}
        <span aria-live="polite" className="whitespace-nowrap px-2 text-[13px] font-semibold tabular-nums max-[430px]:px-1">{label}</span>
        {children}
      </div>
    </div>
  );
}

export function BarButton({ main, className, ...props }: React.ComponentProps<'button'> & { main?: boolean }) {
  return (
    <button
      type="button"
      className={cn(
        'inline-flex h-9 items-center gap-1.5 rounded-xl px-3 max-[430px]:px-2 text-[13px] font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-50 max-md:h-11',
        main ? 'bg-sidebar-primary text-sidebar-primary-foreground hover:brightness-105' : 'hover:bg-white/15',
        className,
      )}
      {...props}
    />
  );
}
