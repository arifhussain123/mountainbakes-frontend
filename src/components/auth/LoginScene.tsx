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

/** The design's mountain ridge: gold behind, midnight in front, snow on the top. */
function Ridge({ className }: { className?: string }) {
  return (
    <svg aria-hidden viewBox="0 430 640 300" preserveAspectRatio="none" className={className}>
      <path fill="#f7b32b" d="M241 570 298 523 352 566 470 438 559 533 587 518 640 570V730H241Z" />
      <path fill="#ffffff" d="M470 438 424 488 445 503 459 486 479 520 499 485 506 495 518 489Z" />
      <path fill="#12284c" d="M0 571 52 524 82 545 150 480 260 589 297 567 420 668 485 628 640 727V730H0Z" />
    </svg>
  );
}

/**
 * The sign-in page (Figma "02 – Login"): the bakery and the brand on the left,
 * the form on the right. On a phone the photo is a short strip above the form.
 */
export function LoginScene({ children }: { children: ReactNode }) {
  const { current, previous } = useSlides();

  return (
    <div className="flex min-h-dvh flex-col bg-background lg:flex-row">
      <div className="relative isolate h-44 shrink-0 overflow-hidden bg-[#12284c] sm:h-56 lg:sticky lg:top-0 lg:h-dvh lg:w-[44.5%]">
        <div aria-hidden className="absolute inset-0 -z-10 lg:bottom-[20%]">
          {[previous, current].map(
            (i) =>
              i >= 0 && (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  key={SLIDES[i]!.file}
                  src={photo(i)}
                  alt=""
                  className={cn(
                    'absolute inset-0 size-full object-cover object-[31%_50%]',
                    i === current && previous >= 0 && 'animate-in fade-in duration-500',
                  )}
                />
              ),
          )}
        </div>
        <Ridge className="absolute inset-x-0 -bottom-px h-16 w-full sm:h-24 lg:top-[48%] lg:bottom-auto lg:h-[34%]" />
        {/* Midnight under the ridge, where the words sit. */}
        <div aria-hidden className="absolute inset-x-0 top-[81.8%] bottom-0 hidden bg-[#12284c] lg:block" />

        <div className="absolute inset-x-0 bottom-0 hidden px-14 pb-12 text-white lg:block">
          <Image
            src={IMAGES.logo}
            alt=""
            width={120}
            height={120}
            className="size-[clamp(72px,12dvh,120px)] object-contain"
            priority
            unoptimized
          />
          <h1 className="mt-4 text-[clamp(30px,3.2vw,46px)] leading-[1.13] font-bold">
            Welcome to
            <br />
            {COMPANY_NAME}
          </h1>
          <p className="mt-4 max-w-[380px] text-lg font-medium">Everything you need to manage your bakery operations, all in one place.</p>
          <p className="mt-3 font-semibold text-[#ffc64d]">Delight in every bite</p>
        </div>
      </div>

      <div className="flex flex-1 flex-col items-center px-5 py-8 sm:py-10">
        <div className="my-auto w-full max-w-[440px]">
          <div className="mb-8 flex items-center gap-3.5 lg:mb-12">
            <Image src={IMAGES.logo} alt="" width={64} height={64} className="size-14 object-contain lg:size-16" priority unoptimized />
            <div>
              <p className="text-xl leading-7 font-semibold">{COMPANY_NAME}</p>
              <p className="text-sm font-medium text-muted-foreground">Enterprise Resource Planning</p>
            </div>
          </div>
          {children}
          <p className="mt-10 text-sm font-medium text-muted-foreground">
            &copy; {new Date().getFullYear()} {COMPANY_NAME}. All rights reserved.
          </p>
        </div>
      </div>
    </div>
  );
}
