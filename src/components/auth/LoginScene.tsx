'use client';

import { useEffect, useState, type ReactNode } from 'react';
import Image from 'next/image';
import { cn } from '@/lib/utils';
import { IMAGES } from '@/utils/images';
import { COMPANY_NAME } from '@/utils/constants';

const SLIDES = [
  { name: 'Cupcakes', file: 'cupcakes' },
  { name: 'Bread', file: 'bread' },
  { name: 'Cakes', file: 'cake' },
  { name: 'Patties', file: 'patties' },
  { name: 'Gulab jamun', file: 'gulab-jamun' },
  { name: 'Fruit tarts', file: 'fruit-tarts' },
  { name: 'Cream rolls', file: 'cream-rolls' },
  { name: 'Macarons', file: 'macarons' },
  { name: 'Pastries', file: 'pastry' },
  { name: 'Sandwiches', file: 'sandwich' },
  { name: 'Biscuits', file: 'biscuits' },
  { name: 'Celebration cakes', file: 'celebration-cake' },
];

const SLIDE_MS = 3000;

const photo = (i: number) => `/assets/images/login/${SLIDES[i]!.file}.webp`;

/**
 * The bakery photo on show, and the one it is fading over.
 *
 * Each photo is fetched only just before its turn, so the sign-in form never
 * waits on all twelve. One that cannot load (offline) is skipped, leaving the
 * current photo and its name up. Someone who asks for less motion keeps the
 * first photo.
 */
function useSlides() {
  const [slide, setSlide] = useState({ current: 0, previous: -1 });

  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;

    function queue(shown: number, next: number) {
      const img = new window.Image();
      img.src = photo(next);
      const ready = img.decode().then(() => true, () => false);
      timer = setTimeout(async () => {
        const ok = await ready;
        if (stopped) return;
        if (ok) setSlide({ current: next, previous: shown });
        queue(ok ? next : shown, (next + 1) % SLIDES.length);
      }, SLIDE_MS);
    }

    queue(0, 1);
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, []);

  return slide;
}

/** Everything around a sign-in box: the changing bakery photos, the brand and the product name. */
export function LoginScene({ children }: { children: ReactNode }) {
  const { current, previous } = useSlides();

  return (
    <div className="relative isolate flex min-h-dvh flex-col items-center gap-6 bg-[#041f1e] px-4 py-8 lg:items-end lg:gap-8 lg:px-[clamp(40px,4.2vw,80px)] lg:pt-[max(20px,calc((100dvh-780px)*0.55))] lg:pb-[max(20px,calc((100dvh-780px)*0.18))]">
      <div aria-hidden className="fixed inset-0 -z-10 overflow-hidden">
        {[previous, current].map(
          (i) =>
            i >= 0 && (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                key={SLIDES[i]!.file}
                src={photo(i)}
                alt=""
                className={cn(
                  'absolute inset-0 size-full object-cover object-[31%_50%] lg:object-[45%_50%]',
                  i === current && previous >= 0 && 'animate-in fade-in duration-500',
                )}
              />
            ),
        )}
        <div className="absolute inset-x-0 top-0 h-1/2 bg-linear-to-b from-[#041f1e]/85 via-[#041f1e]/55 to-transparent" />
        <div className="absolute inset-x-0 bottom-0 h-1/4 bg-linear-to-t from-[#041f1e]/90 to-transparent" />
      </div>

      <div className="flex items-center gap-4 lg:absolute lg:top-12 lg:left-[clamp(40px,4.2vw,80px)] lg:gap-[clamp(16px,1.4vw,26px)]">
        <Image
          src={IMAGES.logo}
          alt=""
          width={140}
          height={140}
          className="size-16 scale-[1.14] object-contain lg:size-[clamp(88px,7.3vw,140px)]"
          priority
          unoptimized
        />
        <div className="text-white">
          <h1 className="text-[28px] leading-tight font-bold tracking-tight lg:text-[clamp(40px,3.35vw,64px)]">
            {COMPANY_NAME}
          </h1>
          <p className="text-sm font-medium text-[#e4f1ef] lg:text-[clamp(16px,1.25vw,24px)]">
            Enterprise Resource Planning
          </p>
        </div>
      </div>

      <div className="my-auto w-full max-w-[440px]">{children}</div>

      <div aria-hidden className="flex flex-col items-center gap-3 lg:items-end">
        <p className="text-2xl leading-tight font-bold text-white lg:text-[clamp(26px,2.1vw,40px)]">
          {SLIDES[current]!.name}
        </p>
        <div className="flex gap-1.5 lg:gap-2">
          {SLIDES.map((s, i) => (
            <span
              key={s.file}
              className={cn('h-[5px] w-4 rounded-full bg-white lg:w-[clamp(20px,1.9vw,36px)]', i !== current && 'opacity-40')}
            />
          ))}
        </div>
      </div>

      <p className="text-center text-xs font-medium text-[#e4f1ef] lg:absolute lg:bottom-10 lg:left-[clamp(40px,4.2vw,80px)] lg:text-sm">
        &copy; {new Date().getFullYear()} {COMPANY_NAME}. All rights reserved.
      </p>
    </div>
  );
}
