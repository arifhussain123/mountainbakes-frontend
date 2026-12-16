'use client';

import { createContext, useContext, useEffect, useState } from 'react';

type Theme = 'light' | 'dark';
export type Accent = 'orange' | 'blue' | 'green' | 'purple' | 'rose';

// Midnight Violet (dark) became the default in 2026-12. The old key held 'light'
// for nearly everyone — it was written on every visit, chosen or not — so a new
// key starts everybody on the new theme once; anyone can switch back to light
// with the toggle, and that choice is remembered under this key.
const STORAGE_KEY = 'theme-mv';
const ACCENT_KEY = 'accent';

/**
 * Selectable brand-accent colors. `value` is written to the <html data-accent>
 * attribute and matched by the `[data-accent="…"]` blocks in globals.css; `swatch`
 * is the oklch shown in the picker and MUST equal that block's --primary so the dot
 * matches the applied color. "orange" is the base :root palette, so it has no CSS
 * override block — selecting it simply removes any other accent's overrides. It is
 * labelled "Default" because its colour follows the theme: orange in light, violet
 * in Midnight Violet (dark, desktop) and orange again in the phone's dark design.
 * Its dot reads --accent-default-swatch, which globals.css sets per context.
 */
export const ACCENTS: { value: Accent; label: string; swatch: string }[] = [
  { value: 'orange', label: 'Default', swatch: 'var(--accent-default-swatch)' },
  { value: 'blue', label: 'Blue', swatch: 'oklch(0.62 0.16 250)' },
  { value: 'green', label: 'Green', swatch: 'oklch(0.66 0.16 150)' },
  { value: 'purple', label: 'Purple', swatch: 'oklch(0.58 0.19 300)' },
  { value: 'rose', label: 'Rose', swatch: 'oklch(0.64 0.21 15)' },
];

const ACCENT_VALUES = ACCENTS.map((a) => a.value);

const ThemeContext = createContext<
  {
    theme: Theme;
    setTheme: (theme: Theme) => void;
    accent: Accent;
    setAccent: (accent: Accent) => void;
    mounted: boolean;
  } | undefined
>(undefined);

export function useTheme() {
  const context = useContext(ThemeContext);
  if (!context) throw new Error('useTheme must be used within a ThemeProvider');
  return context;
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  // Initialize with SSR-safe defaults so the server HTML and the first client
  // render agree (avoids hydration mismatch). The real persisted values are read
  // from localStorage after mount; the inline script below applies them to <html>
  // before paint, so there is no visual flash of the wrong theme.
  const [theme, setTheme] = useState<Theme>('dark');
  const [accent, setAccent] = useState<Accent>('orange');
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    // Guarded: storage access THROWS in Safari with site data blocked, and an
    // exception in this root effect replaces the whole app with the error page.
    // Without storage the theme simply is not remembered.
    try {
      const storedTheme: Theme = localStorage.getItem(STORAGE_KEY) === 'light' ? 'light' : 'dark';
      const savedAccent = localStorage.getItem(ACCENT_KEY) as Accent | null;
      setTheme(storedTheme);
      setAccent(savedAccent && ACCENT_VALUES.includes(savedAccent) ? savedAccent : 'orange');
    } catch {
      /* defaults stand */
    }
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!mounted) return;
    document.documentElement.classList.toggle('dark', theme === 'dark');
    document.documentElement.style.colorScheme = theme;
    try {
      localStorage.setItem(STORAGE_KEY, theme);
    } catch {
      /* not remembered */
    }
  }, [theme, mounted]);

  // Paper is white: print in the light theme whatever is on screen. Taking `.dark`
  // off <html> for the print also switches off every `dark:` utility, which the
  // print stylesheet alone cannot do. Receipts print from their own iframe
  // document (lib/print/systemPrinter) and are not affected either way.
  useEffect(() => {
    if (!mounted || theme !== 'dark') return;
    const root = document.documentElement;
    const toLight = () => root.classList.remove('dark');
    const back = () => root.classList.add('dark');
    window.addEventListener('beforeprint', toLight);
    window.addEventListener('afterprint', back);
    return () => {
      window.removeEventListener('beforeprint', toLight);
      window.removeEventListener('afterprint', back);
    };
  }, [theme, mounted]);

  useEffect(() => {
    if (!mounted) return;
    document.documentElement.setAttribute('data-accent', accent);
    try {
      localStorage.setItem(ACCENT_KEY, accent);
    } catch {
      /* not remembered */
    }
  }, [accent, mounted]);

  return (
    <ThemeContext.Provider value={{ theme, setTheme, accent, setAccent, mounted }}>
      <script
        type={typeof window === 'undefined' ? 'text/javascript' : 'text/plain'}
        suppressHydrationWarning
        dangerouslySetInnerHTML={{
          __html: `(function(){try{var t=localStorage.getItem("${STORAGE_KEY}");if(t!=="light")document.documentElement.classList.add("dark");document.documentElement.style.colorScheme=t!=="light"?"dark":"light";var a=localStorage.getItem("${ACCENT_KEY}");document.documentElement.setAttribute("data-accent",a||"orange")}catch(e){}})()`,
        }}
      />
      {children}
    </ThemeContext.Provider>
  );
}
