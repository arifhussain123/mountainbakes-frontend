'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ElementType } from 'react';
import { MoreHorizontal } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { useAppStore } from '@/stores/useAppStore';
import { cn } from '@/lib/utils';
import { getPrimaryNavItems, isNavItemActive } from '@/utils/sidebar';

/**
 * Mobile bottom navigation — four primary tabs plus More.
 *
 * More opens the Sidebar's mobile drawer (the same one the Topbar's menu button
 * opens) rather than a sheet of its own, so every screen is reached from one list.
 *
 * Hidden at md+, where the sidebar takes over. The sibling `<main>` carries
 * matching bottom padding so this bar never covers the last row of content.
 *
 * A full-width white bar with a hairline on top. Idle tabs are a slate outline icon
 * over a label; the active one is the menu's selected blue, with its icon on a pale
 * blue pill.
 *
 * Every tab is at least 64px tall, well above the 44px touch floor, and the bar
 * pads itself by env(safe-area-inset-bottom) so the tabs sit above the iOS home
 * indicator instead of under it.
 */
export function BottomNav() {
  const { user } = useAuth();
  const pathname = usePathname();
  const { sidebarOpen, setSidebarOpen } = useAppStore();

  if (!user) return null;

  const primary = getPrimaryNavItems(user.role);

  // Any screen not on the bar counts as "inside More", so the More tab stays lit
  // rather than leaving no tab active at all.
  const moreActive = !primary.some((item) => isNavItemActive(pathname, item.href));

  return (
    <nav
      className="mb-bottom-nav no-print md:hidden fixed bottom-0 inset-x-0 z-40 border-t bg-card px-1.5 pb-[max(0.5rem,env(safe-area-inset-bottom))]"
      aria-label="Primary"
    >
      <div className="flex items-stretch">
        {primary.map((item) => (
          <NavTab
            key={item.href}
            icon={item.icon}
            label={item.short ?? item.label}
            active={isNavItemActive(pathname, item.href)}
            href={item.href}
          />
        ))}

        <NavTab
          icon={MoreHorizontal}
          label="More"
          active={moreActive}
          onClick={() => setSidebarOpen(true)}
          ariaLabel="More navigation"
          ariaExpanded={sidebarOpen}
        />
      </div>
    </nav>
  );
}

/** One tab — a link, or the More button. Same look either way. */
function NavTab({
  icon: Icon,
  label,
  active,
  href,
  onClick,
  ariaLabel,
  ariaExpanded,
}: {
  icon: ElementType;
  label: string;
  active: boolean;
  href?: string;
  onClick?: () => void;
  ariaLabel?: string;
  ariaExpanded?: boolean;
}) {
  const className = cn(
    'flex min-h-16 min-w-0 flex-1 basis-0 flex-col items-center justify-center gap-1 rounded-lg px-0.5 pt-1.5 text-sm outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset',
    active ? 'font-semibold text-primary' : 'font-medium text-muted-foreground'
  );
  const body = (
    <>
      <span className={cn('flex h-8 w-12 max-w-full flex-shrink-0 items-center justify-center rounded-full', active && 'bg-selected')}>
        <Icon className="size-[22px]" strokeWidth={1.9} />
      </span>
      <span className="max-w-full truncate leading-none">{label}</span>
    </>
  );

  if (href) {
    return (
      <Link href={href} aria-current={active ? 'page' : undefined} className={className}>
        {body}
      </Link>
    );
  }
  return (
    <button type="button" onClick={onClick} aria-label={ariaLabel} aria-expanded={ariaExpanded} className={className}>
      {body}
    </button>
  );
}
