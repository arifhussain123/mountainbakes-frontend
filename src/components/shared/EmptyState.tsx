import type { LucideIcon } from 'lucide-react';
import { cn } from '@/lib/utils';

/**
 * The "there is nothing here" panel.
 *
 * Sized to read the same whether it fills a desktop table body or a phone-width
 * card list, so both branches of a responsive table can share one instance.
 */
export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
  className,
}: {
  icon?: LucideIcon;
  title: string;
  description?: string;
  /** Optional call to action — usually the same button as the page toolbar's. */
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        'flex flex-col items-center justify-center rounded-2xl border border-dashed border-input/60 bg-card px-6 py-12 text-center',
        className
      )}
    >
      {Icon && <span className="mb-4 grid size-12 place-items-center rounded-full bg-muted text-primary"><Icon className="size-6" aria-hidden /></span>}
      <p className="text-lg font-semibold">{title}</p>
      {description && (
        <p className="mt-1 max-w-sm text-sm text-muted-foreground">{description}</p>
      )}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
