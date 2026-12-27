import type { UserStatus } from '@mb/shared';

/** The API's code for an account an administrator has deactivated (403). */
export const ACCOUNT_INACTIVE = 'account_inactive';

export const DEACTIVATED_TITLE = 'Account Deactivated';
export const DEACTIVATED_MESSAGE =
  'Your account has been deactivated by the administrator. Please contact your administrator for assistance.';

/** An account either works or it does not: 'suspended' is an old value that blocks exactly like 'inactive'. */
export function userStatusLabel(status: UserStatus | string): 'Active' | 'Deactivated' {
  return status === 'active' ? 'Active' : 'Deactivated';
}

/** Whether an error's `details` say the account is deactivated. */
export function isAccountInactive(details: unknown): boolean {
  return (details as { code?: string } | null | undefined)?.code === ACCOUNT_INACTIVE;
}

// ── the message carried across the sign-out, to the login screen ─────────────

const NOTICE_KEY = 'mb.auth.deactivated';

export function noteDeactivated(): void {
  try {
    window.sessionStorage.setItem(NOTICE_KEY, '1');
  } catch {
    // No storage: the login screen still opens, and signing in gives the reason.
  }
}

export function hasDeactivatedNotice(): boolean {
  try {
    return window.sessionStorage.getItem(NOTICE_KEY) === '1';
  } catch {
    return false;
  }
}

export function clearDeactivatedNotice(): void {
  try {
    window.sessionStorage.removeItem(NOTICE_KEY);
  } catch {
    // Nothing was stored.
  }
}
