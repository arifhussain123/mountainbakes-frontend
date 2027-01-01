'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { usePathname } from 'next/navigation';
import { cn } from '@/lib/utils';
import { getPageTitle } from '@/utils/pageTitles';

const PHOTOS = ['cake', 'bread', 'patties', 'cream-rolls', 'biscuits', 'pastry', 'gulab-jamun', 'sandwich', 'celebration-cake', 'macarons', 'cupcakes', 'fruit-tarts'];

let lastPhoto = -1;

/** A random photo, never the one the previous page showed. */
function nextPhoto(): string {
  const step = 1 + Math.floor(Math.random() * (PHOTOS.length - 1));
  lastPhoto = lastPhoto < 0 ? Math.floor(Math.random() * PHOTOS.length) : (lastPhoto + step) % PHOTOS.length;
  return `/assets/images/banners/${PHOTOS[lastPhoto]}.webp`;
}

/** 'Saturday 26 December · 7:50 PM' on the shop's clock, whatever the device is set to. */
export function bannerClock(now: Date): string {
  const part = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Karachi', ...o }).format(now);
  return `${part({ weekday: 'long' })} ${part({ day: 'numeric' })} ${part({ month: 'long' })} · ${part({ hour: 'numeric', minute: '2-digit', hour12: true })}`;
}

/** 'Good evening', by the shop's clock. */
export function greeting(now: Date): string {
  const hour = Number(new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Karachi', hour: 'numeric', hourCycle: 'h23' }).format(now));
  return hour >= 4 && hour < 12 ? 'Good morning' : hour >= 12 && hour < 17 ? 'Good afternoon' : 'Good evening';
}

/** The current time, moving on every half minute. */
export function useNow(): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(id);
  }, []);
  return now;
}

/** A white button on the banner: black text in light and dark. */
export const BANNER_WHITE_BUTTON =
  'h-10 rounded-xl border-transparent bg-white px-4 font-semibold text-black shadow-sm hover:bg-white/90 hover:text-black dark:border-transparent dark:bg-white dark:text-black dark:hover:bg-white/90';

/**
 * The buttons' corner. Secondary buttons turn white with black text wherever
 * they come from; a cluster that also carries text or fields (a date picker, a
 * total) gets a solid panel, so it reads over any photo.
 */
const ACTIONS = cn(
  'no-print flex min-w-0 flex-wrap items-end gap-2.5 empty:hidden @4xl:max-w-[58%] @4xl:justify-end',
  '[&_[data-variant=outline]]:border-transparent [&_[data-variant=outline]]:bg-white [&_[data-variant=outline]]:text-black [&_[data-variant=outline]]:shadow-sm',
  'has-[p,label,input,select,[aria-live]]:rounded-xl has-[p,label,input,select,[aria-live]]:border has-[p,label,input,select,[aria-live]]:bg-card has-[p,label,input,select,[aria-live]]:p-2.5',
  'has-[p,label,input,select,[aria-live]]:[&_[data-variant=outline]]:border-border',
);

/** The banner's main button. */
export const BANNER_MAIN_BUTTON = 'h-10 rounded-xl px-4 font-semibold shadow-sm';

/**
 * The top of a page, for every login (Figma "Page banner"): the date, the page's heading,
 * one line of news and its main buttons, over a bakery photo that is different
 * each time a page opens.
 *
 * Sized by its own width, not the window's, because the side menu opens and
 * closes: photo on top when narrow, photo on the right when wide.
 */
export function PageBanner({
  title,
  note,
  actions,
  className,
}: {
  /** The page's name in the menu when left out. */
  title?: ReactNode;
  note?: ReactNode;
  actions?: ReactNode;
  className?: string;
}) {
  const now = useNow();
  const name = getPageTitle(usePathname() ?? '');
  const [photo] = useState(nextPhoto);
  const [loaded, setLoaded] = useState(false);

  return (
    <section className={cn('page-banner @container relative overflow-hidden rounded-2xl border bg-accent', className)}>
      {/* The photo only decorates: without it the banner is a plain pale card. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={photo}
        alt=""
        decoding="async"
        // A photo already in the browser's cache can finish before onLoad is listened to.
        ref={(img) => {
          if (img?.complete && img.naturalWidth > 0) setLoaded(true);
        }}
        onLoad={() => setLoaded(true)}
        className={cn(
          'pointer-events-none absolute top-0 right-0 h-36 w-full object-cover transition-opacity duration-500 select-none print:hidden',
          '[mask-image:linear-gradient(to_bottom,black_45%,transparent)]',
          '@xl:h-full @xl:w-[62%] @xl:[mask-image:linear-gradient(to_right,transparent,rgb(0_0_0/.15)_18%,rgb(0_0_0/.85)_40%,black)]',
          // Wider here, so the food sits left of the buttons.
          '@4xl:w-[80%] @4xl:[mask-image:linear-gradient(to_right,transparent,rgb(0_0_0/.08)_16%,rgb(0_0_0/.85)_34%,black)]',
          loaded ? 'opacity-100' : 'opacity-0',
        )}
      />
      <div className="relative flex flex-col gap-4 px-4 pt-32 pb-4 @xl:p-7 @4xl:min-h-44 @4xl:flex-row @4xl:items-end @4xl:justify-between print:pt-4">
        <div className="min-w-0 @xl:max-w-[52%] @4xl:max-w-[40%] @4xl:self-center">
          <p className="inline-flex items-center gap-2 rounded-full border bg-white px-3 py-1 text-[13px] font-semibold text-black tabular-nums dark:border-transparent">
            <span aria-hidden className="size-1.5 rounded-full bg-primary" />
            {bannerClock(now)}
          </p>
          <h2 className="mt-2.5 text-[28px] leading-9 font-bold tracking-[-0.02em] text-balance break-words">{title ?? name}</h2>
          {note && <div className="mt-1 text-sm text-muted-foreground">{note}</div>}
        </div>
        {actions && <div className={ACTIONS}>{actions}</div>}
      </div>
    </section>
  );
}
