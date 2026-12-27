'use client';

import { useEffect, useState } from 'react';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
// Aliased: `setRememberMe` is already the useState setter for the checkbox below.
import { signIn, signOut, setRememberMe as persistRememberMeChoice } from '@/lib/auth/session';
import { isValidRole } from '@/utils/roleHome';
import { ROUTES } from '@/utils/routes';
import { APP_NAME } from '@/utils/constants';
import { IMAGES } from '@/utils/images';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ForgotPasswordDialog } from '@/components/auth/ForgotPasswordDialog';
import { DeactivatedNotice } from '@/components/auth/DeactivatedNotice';
import { ACCOUNT_INACTIVE, clearDeactivatedNotice, hasDeactivatedNotice } from '@/lib/auth/accountStatus';
import { loginFailureReason, recordFailedLogin } from '@/lib/loginHistory';
import { toast } from 'sonner';
import { Eye, EyeOff, Loader2, Mail, Lock, AlertCircle, ShieldCheck } from 'lucide-react';

const ERROR_MESSAGES: Record<string, string> = {
  invalid_credentials: 'Invalid email or password.',
  rate_limited: 'Too many attempts. Please wait a few minutes and try again.',
  auth_not_configured: 'Sign-in is not available right now. Please contact your administrator.',
};

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  // Signed out because the account was deactivated, or refused here for it.
  // Read lazily, never during the static prerender: RouteGuard shows its loader
  // until the session has been read, so this first renders in the browser.
  const [deactivated, setDeactivated] = useState(() => typeof window !== 'undefined' && hasDeactivatedNotice());
  const [showForgot, setShowForgot] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);

  // Warm every possible landing route while the person is still typing, so the
  // spinner RouteGuard shows during its post-login redirect isn't also waiting
  // on the destination route's chunk to load for the first time.
  useEffect(() => {
    [
      ROUTES.DASHBOARD,
      ROUTES.BRANCH_DASHBOARD,
      ROUTES.BRANCH_NEW_ORDERS,
      ROUTES.PRODUCTION_DASHBOARD,
      '/change-password',
    ].forEach((path) => router.prefetch(path));
  }, [router]);

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setDeactivated(false);
    clearDeactivatedNotice();

    // Signing in is the one thing the app genuinely cannot do offline: only
    // the API can issue a session, and no cached anything substitutes for one.
    // Said plainly here rather than letting the request fail with a network
    // error that reads like wrong credentials — the worst thing to show
    // someone at a shop door who is certain their password is right.
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      setError('You are offline. Signing in needs a connection — reconnect and try again.');
      return;
    }

    setLoading(true);

    try {
      // Must precede sign-in: it decides whether the session about to be issued
      // lands in localStorage (persists) or sessionStorage (dies with the tab).
      persistRememberMeChoice(rememberMe);

      const { user: authedUser } = await signIn(email, password);
      const forceChange = authedUser.mustChangePassword === true;
      const displayName = authedUser.displayName;

      // Role comes from the session the API just issued — never from anything
      // the form supplied — and the API reads it from its own records again on
      // every request, so what is shown here can only ever be narrower than
      // what the API would allow.
      //
      // Fail closed, mirroring AuthProvider and the API's `authenticate` middleware: an
      // account with no recognised role gets no session at all rather than a default
      // one. Drop the half-established session so the app isn't left in limbo.
      if (!isValidRole(authedUser.role)) {
        await signOut();
        throw new Error('This account has no role assigned. Contact your administrator.');
      }

      // Navigation itself is RouteGuard's job — it reacts to AuthProvider's
      // onAuthStateChange the moment this session lands and redirects on its
      // own. Pushing here too raced it for the same destination and could
      // stack a duplicate history entry when this one lost the race.
      if (forceChange) {
        toast.info('Please set a new password to continue.');
      } else {
        toast.success(`Welcome back, ${displayName || 'there'}!`);
      }
    } catch (err: unknown) {
      const code = (err as { code?: string }).code ?? '';
      const msg = (err as Error).message ?? '';
      // A request that never got an answer is a TypeError from fetch (or an
      // abort), and its message is the browser's, not something to show.
      const unreachable = err instanceof TypeError || (err as Error).name === 'AbortError';
      const message = unreachable
        ? 'Could not reach the server. Check your connection and try again.'
        : ERROR_MESSAGES[code];
      if (code === ACCOUNT_INACTIVE) setDeactivated(true);
      else setError(message || msg || 'Login failed. Please try again.');

      // Tell the API a sign-in was refused, so Admin → Security can show it.
      //
      // HERE AND NOT INSIDE `signIn`, because this catch also
      // covers the fail-closed role check above — an account that authenticated
      // but carries no role claim was still refused entry, and 'no_role' is a
      // materially different thing for an admin to see than a wrong password.
      //
      // The address only, never the password, and not awaited: the person is
      // already reading the error above and must not wait on our bookkeeping.
      // The call swallows its own failures — see recordFailedLogin.
      recordFailedLogin(email, loginFailureReason(err));
    } finally {
      setLoading(false);
    }
  }

  return (
    <>
      <div className="rounded-3xl bg-card px-6 py-8 shadow-2xl sm:px-10 sm:py-9">
        <Image
          src={IMAGES.logo}
          alt=""
          width={64}
          height={64}
          className="hidden size-16 scale-[1.14] object-contain lg:block"
          priority
          unoptimized
        />

        {/* Heading */}
        <div className="mb-6 lg:mt-4">
          <h2 className="text-[31px] leading-tight font-bold tracking-tight text-foreground">Welcome back</h2>
          <p className="mt-1 text-base font-medium text-muted-foreground">
            Sign in to your {APP_NAME} account
          </p>
        </div>

        {deactivated && <DeactivatedNotice />}

        {/* Error banner */}
        {error && (
          <div className="flex items-start gap-2.5 bg-destructive/8 border border-destructive/20 text-destructive rounded-xl px-4 py-3 mb-5 text-sm">
            <AlertCircle className="h-4 w-4 flex-shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleLogin} className="space-y-5">
          {/* Email */}
          <div className="space-y-1.5">
            <Label htmlFor="email" className="text-sm font-semibold">
              Email address
            </Label>
            <div className="relative">
              <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                id="email"
                type="email"
                placeholder="you@mountainbakes.com"
                value={email}
                onChange={(e) => { setEmail(e.target.value); setError(''); }}
                required
                autoComplete="email"
                autoFocus
                className="h-12 rounded-xl pl-11 font-medium not-dark:border-[#a9bebb]!"
                disabled={loading}
              />
            </div>
          </div>

          {/* Password */}
          <div className="relative space-y-1.5">
            <Label htmlFor="password" className="text-sm font-semibold">
              Password
            </Label>
            <div className="relative">
              <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                id="password"
                type={showPassword ? 'text' : 'password'}
                placeholder="Enter your password"
                value={password}
                onChange={(e) => { setPassword(e.target.value); setError(''); }}
                required
                autoComplete="current-password"
                className="h-12 rounded-xl pr-11 pl-11 font-medium not-dark:border-[#a9bebb]!"
                disabled={loading}
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                className="absolute right-0.5 top-1/2 flex size-10 -translate-y-1/2 items-center justify-center text-muted-foreground hover:text-foreground transition-colors"
                tabIndex={-1}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
            {/* Sits beside the label, but after the field so Tab goes email → password. */}
            <button
              type="button"
              onClick={() => setShowForgot(true)}
              className="absolute -top-[7px] right-0 py-2.5 text-sm leading-none font-semibold text-primary hover:underline"
            >
              Forgot password?
            </button>
          </div>

          {/* Remember me */}
          <label
            htmlFor="remember-me"
            className="flex w-fit cursor-pointer items-center gap-2.5 py-1 text-sm font-medium text-muted-foreground select-none"
          >
            <input
              id="remember-me"
              type="checkbox"
              checked={rememberMe}
              onChange={(e) => setRememberMe(e.target.checked)}
              disabled={loading}
              className="size-[18px] cursor-pointer rounded border-border accent-primary"
            />
            Remember me
          </label>

          {/* Submit */}
          <Button
            type="submit"
            className="h-12 w-full rounded-xl [background-image:none]! text-base font-bold shadow-none!"
            disabled={loading || !email || !password}
          >
            {loading ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin mr-2" />
                Signing in…
              </>
            ) : (
              'Sign in'
            )}
          </Button>
        </form>

        {/* Footer note */}
        <div className="mt-6 flex gap-3 border-t border-border pt-5 text-sm font-medium text-muted-foreground">
          <ShieldCheck className="size-5 shrink-0" />
          <p>
            Access is restricted to authorised staff only. Contact your administrator to request access.
          </p>
        </div>
      </div>

      <ForgotPasswordDialog open={showForgot} onOpenChange={setShowForgot} />
    </>
  );
}
