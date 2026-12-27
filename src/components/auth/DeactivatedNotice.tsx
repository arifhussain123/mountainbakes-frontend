import { UserX } from 'lucide-react';
import { DEACTIVATED_MESSAGE, DEACTIVATED_TITLE } from '@/lib/auth/accountStatus';

/** Shown on the sign-in screens to someone whose account an administrator has deactivated. */
export function DeactivatedNotice() {
  return (
    <div
      role="alert"
      className="mb-5 flex items-start gap-2.5 rounded-xl border border-destructive/20 bg-destructive/8 px-4 py-3 text-sm text-destructive"
    >
      <UserX className="mt-0.5 h-4 w-4 flex-shrink-0" aria-hidden />
      <div>
        <p className="font-semibold">{DEACTIVATED_TITLE}</p>
        <p className="mt-0.5">{DEACTIVATED_MESSAGE}</p>
      </div>
    </div>
  );
}
