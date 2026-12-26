import Image from 'next/image';
import { IMAGES } from '@/utils/images';

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-dvh flex">
      {/* ── Hero panel (desktop only) ── */}
      <div className="hidden lg:flex w-[52%] xl:w-[55%] flex-col bg-linear-145 from-[#12807a] via-[#0b5d5a] to-[#063b39]">

        {/* Content */}
        <div className="flex flex-col h-full px-12 xl:px-16 py-12">
          {/* Centre brand */}
          <div className="flex-1 flex flex-col items-center justify-center gap-8 text-center">
            <Image
              src={IMAGES.logo}
              alt="Mountain Bakes logo"
              width={240}
              height={240}
              className="w-44 h-44 xl:w-56 xl:h-56 object-contain drop-shadow-2xl"
              priority
              unoptimized
            />
            <h1 className="text-5xl xl:text-6xl font-semibold text-white tracking-wide leading-[1.1]">
              Mountain Bakes
            </h1>
            <h3 className="text-xl xl:text-2xl font-light text-white/80">
              Enterprise Resource Planning
            </h3>
          </div>

          {/* Footer */}
          <p className="text-xs text-white/70 text-center">
            &copy; {new Date().getFullYear()} Mountain Bakes. All rights reserved.
          </p>
        </div>
      </div>

      {/* ── Form panel ── */}
      <div className="flex flex-1 items-center justify-center bg-background px-4 py-10">
        {children}
      </div>
    </div>
  );
}
