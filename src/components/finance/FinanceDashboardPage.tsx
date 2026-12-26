'use client';

import Link from 'next/link';
import { ClipboardCheck, NotebookPen } from 'lucide-react';
import { BANNER_MAIN_BUTTON, BANNER_WHITE_BUTTON, PageBanner, greeting, useNow } from '@/components/shared/PageBanner';
import { buttonVariants } from '@/components/ui/button';
import { useAuth } from '@/hooks/useAuth';
import { cn } from '@/lib/utils';
import { ROUTES } from '@/utils/routes';
import { LoginHistoryCard } from '@/components/dashboard/LoginHistoryCard';
import { FinanceMonthlyDashboard } from './dashboard/FinanceMonthlyDashboard';

/**
 * The Finance Dashboard route body — the monthly finance control centre
 * (dashboard/FinanceMonthlyDashboard.tsx), followed by the sign-in history
 * card finance users already had here.
 */
export function FinanceDashboardPage() {
  const { user } = useAuth();
  const now = useNow();
  return (
    <div className="space-y-6">
      <PageBanner
        className="print:hidden"
        title={user?.displayName ? `${greeting(now)}, ${user.displayName}` : greeting(now)}
        note="Finance Dashboard"
        actions={
          <>
            <Link href={ROUTES.FINANCE_APPROVALS} className={cn(buttonVariants(), BANNER_MAIN_BUTTON)}>
              <ClipboardCheck aria-hidden /> Pending approvals
            </Link>
            <Link href={ROUTES.FINANCE_ENTRIES} className={cn(buttonVariants({ variant: 'outline' }), BANNER_WHITE_BUTTON)}>
              <NotebookPen aria-hidden /> Income &amp; expense
            </Link>
          </>
        }
      />
      <FinanceMonthlyDashboard />
      <div className="print:hidden">
        <LoginHistoryCard />
      </div>
    </div>
  );
}
