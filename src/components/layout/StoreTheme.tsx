'use client';

import { useLayoutEffect } from 'react';
import { usePathname } from 'next/navigation';
import { useAuth } from '@/hooks/useAuth';
import { isStorePath } from '@/utils/sidebar';

/**
 * Marks the document while a Dry Items Store page is open, which switches on the
 * Store's own look (`[data-ui='store']` in globals.css and the `store:` variant).
 * It sits on <html> rather than on a wrapper so dialogs, which are portalled to
 * <body>, get it too.
 */
export function StoreTheme() {
  const { user } = useAuth();
  const onStorePage = isStorePath(usePathname());
  const keeper = user?.role === 'store_user';
  const on = keeper || onStorePage;
  useLayoutEffect(() => {
    const root = document.documentElement;
    if (on) root.dataset.ui = 'store';
    else delete root.dataset.ui;
    if (keeper) root.dataset.uiNav = 'store';
    else delete root.dataset.uiNav;
    return () => { delete root.dataset.ui; delete root.dataset.uiNav; };
  }, [on, keeper]);
  return null;
}
