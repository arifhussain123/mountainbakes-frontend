import type { Metadata, Viewport } from 'next';
import { Geist, Outfit, Urbanist } from 'next/font/google';
import { ThemeProvider } from '@/providers/ThemeProvider';
import { QueryProvider } from '@/providers/QueryProvider';
import { AuthProvider } from '@/providers/AuthProvider';
import { RouteGuard } from '@/components/auth/RouteGuard';
import { Toaster } from '@/components/ui/sonner';
import { ServiceWorkerRegister } from '@/components/pwa/ServiceWorkerRegister';
import { InstallPrompt } from '@/components/pwa/InstallPrompt';
import { NetworkStatus } from '@/components/pwa/NetworkStatus';
import { OfflineCache } from '@/components/pwa/OfflineCache';
import { OrientationLock } from '@/components/pwa/OrientationLock';
import { KeyboardInset } from '@/components/pwa/KeyboardInset';
import { appleStartupImages } from '@/utils/pwa-splash';
import './globals.css';

const geist = Geist({ variable: '--font-sans', subsets: ['latin'] });
// The phone redesign's face. Only defines `--font-urbanist`; globals.css points
// `--font-sans` at it below the `md` breakpoint. Not preloaded, so a desktop —
// which never uses it — does not download it.
const urbanist = Urbanist({
  variable: '--font-urbanist',
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  preload: false,
});
// Midnight Violet's face (the default dark theme, desktop and tablet). Only
// defines `--font-outfit`; globals.css points `--font-sans` at it under
// `:root.dark` from the `md` breakpoint up. Preloaded: dark is the default.
const outfit = Outfit({
  variable: '--font-outfit',
  subsets: ['latin'],
  weight: ['300', '400', '500', '600', '700'],
});

const APP_NAME = 'Mountain Bakes ERP';
const APP_DESCRIPTION =
  'Bakery management system — manage orders, production and branches from any device.';

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_WEB_URL || 'http://localhost:3000'),
  applicationName: APP_NAME,
  title: { default: APP_NAME, template: '%s · Mountain Bakes' },
  description: APP_DESCRIPTION,
  manifest: '/manifest.webmanifest',
  appleWebApp: {
    capable: true,
    title: 'Mountain Bakes',
    statusBarStyle: 'default',
    startupImage: appleStartupImages,
  },
  formatDetection: { telephone: false },
  // Next emits the standard `mobile-web-app-capable`; add the legacy
  // apple-prefixed tag so older iOS versions also launch full-screen.
  other: { 'apple-mobile-web-app-capable': 'yes' },
  icons: {
    icon: [
      { url: '/icons/favicon-32.png', sizes: '32x32', type: 'image/png' },
      { url: '/icons/favicon-16.png', sizes: '16x16', type: 'image/png' },
      { url: '/favicon.ico' },
    ],
    apple: [{ url: '/icons/apple-touch-icon.png', sizes: '180x180', type: 'image/png' }],
  },
  openGraph: {
    type: 'website',
    title: APP_NAME,
    description: APP_DESCRIPTION,
    siteName: APP_NAME,
  },
};

export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#D97706' },
    { media: '(prefers-color-scheme: dark)', color: '#171310' },
  ],
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover', // draw under iOS notches; safe-area insets handle padding
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${geist.variable} ${urbanist.variable} ${outfit.variable} h-full`} suppressHydrationWarning>
      <body className="min-h-full antialiased" suppressHydrationWarning>
        <ThemeProvider>
          <QueryProvider>
            <AuthProvider>
              {/* Replaces the deleted src/proxy.ts middleware — a static export has
                  no server to guard a navigation, so it happens here. Wraps only
                  {children}: the PWA and toast layers below must stay mounted while
                  the guard is holding a redirect. */}
              <RouteGuard>{children}</RouteGuard>
              <ServiceWorkerRegister />
              <NetworkStatus />
              {/* Restores the last synced data at boot so the app opens and can be
                  read with no connection. Inside AuthProvider: a snapshot belongs
                  to one user and is never restored into another's session. */}
              <OfflineCache />
              <InstallPrompt />
              <OrientationLock />
              <KeyboardInset />
              <Toaster richColors position="top-right" />
            </AuthProvider>
          </QueryProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
