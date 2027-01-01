'use client';

import { PageBanner } from '@/components/shared/PageBanner';
import { useState } from 'react';
import type { LoginSession } from '@mb/shared';
import { useAuth } from '@/hooks/useAuth';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { LoginHistoryBoard } from './LoginHistoryBoard';
import { FailedLoginsBoard } from './FailedLoginsBoard';
import { ActiveSessionsBoard } from './ActiveSessionsBoard';
import { SessionDetailDialog } from './SessionDetailDialog';
import { RevokeSessionDialog } from './RevokeSessionDialog';

/**
 * Admin → Security.
 *
 * THREE BOARDS. Active Sessions is what is happening now — a live roster,
 * grouped by account so that "signed in from three countries at once" is a thing
 * you can see rather than infer. Login History is the record: every sign-in that
 * WORKED, filtered and paged in SQL. Failed Logins is the other half of that
 * record — every sign-in that did not — and it is a separate board rather than a
 * filter because a refused attempt has no session and no account behind it, so
 * it shares almost no columns with the other two.
 *
 * They are tabs rather than three routes because the work moves between them
 * constantly ("this looks odd — has it happened before? was anything refused
 * first?"), and a route change would lose the filters on the way back.
 *
 * ACTIVE SESSIONS IS FIRST because it is the tab somebody opens this screen for.
 * The history is where you go once the roster has raised a question.
 *
 * THE DIALOGS LIVE HERE, not inside each board. Both boards open the same detail
 * dialog and the same confirmation, and hoisting them means one instance of each
 * regardless of which tab is showing — so a session opened from the roster and
 * one opened from the history behave identically, and switching tabs with a
 * dialog open does not leave a second copy mounted underneath.
 *
 * NOTHING HERE IS AN AUTHORISATION BOUNDARY. RouteGuard keeps a non-admin off
 * the route and this component hides what it can, but every request these boards
 * make is re-decided by the API against the JWT — the history scopes a non-admin
 * to their own sessions, and both revoke endpoints refuse anyone but a super
 * admin outright.
 */
export function SecurityPage() {
  const { user } = useAuth();
  const isAdmin = user?.role === 'super_admin';

  const [viewId, setViewId] = useState<string | null>(null);
  const [revoking, setRevoking] = useState<
    { session: LoginSession; mode: 'one' | 'all'; sessionCount?: number } | null
  >(null);

  return (
    <div className="space-y-4 p-4 sm:p-6">
      <PageBanner
        title="Security"
        note={<>
          Who is signed in, from where, and on what. Locations are resolved from the sign-in
          IP address and are approximate.
        </>}
      />

      <Tabs defaultValue="active">
        <TabsList>
          <TabsTrigger value="active">Active Sessions</TabsTrigger>
          <TabsTrigger value="history">Login History</TabsTrigger>
          {/* Admin only, and hidden rather than disabled for anybody else — the
              endpoint behind it refuses a non-admin outright, so a visible tab
              would be an invitation to a 403. The API is what enforces this;
              this is only about not offering a door that does not open. */}
          {isAdmin && <TabsTrigger value="failed">Failed Logins</TabsTrigger>}
        </TabsList>

        <TabsContent value="active" className="mt-4">
          <ActiveSessionsBoard
            onView={setViewId}
            onRevoke={(session) => setRevoking({ session, mode: 'one' })}
            onRevokeAll={(session, sessionCount) => setRevoking({ session, mode: 'all', sessionCount })}
          />
        </TabsContent>

        <TabsContent value="history" className="mt-4">
          <LoginHistoryBoard
            onView={setViewId}
            onRevoke={(session) => setRevoking({ session, mode: 'one' })}
            canRevoke={isAdmin}
          />
        </TabsContent>

        {isAdmin && (
          <TabsContent value="failed" className="mt-4">
            <FailedLoginsBoard />
          </TabsContent>
        )}
      </Tabs>

      <SessionDetailDialog
        sessionId={viewId}
        onClose={() => setViewId(null)}
        {...(isAdmin
          ? {
              onRevoke: (session: LoginSession) => {
                // Closed first, so the confirmation is not stacked on top of the
                // detail it was launched from — two dialogs deep is a place a
                // Cancel button stops meaning what it looks like it means.
                setViewId(null);
                setRevoking({ session, mode: 'one' });
              },
            }
          : {})}
      />

      {revoking && (
        <RevokeSessionDialog
          // Keyed so switching straight from one session's confirmation to
          // another's remounts rather than reusing the first one's typed reason.
          key={`${revoking.session.id}:${revoking.mode}`}
          session={revoking.session}
          mode={revoking.mode}
          {...(revoking.sessionCount !== undefined ? { sessionCount: revoking.sessionCount } : {})}
          onClose={() => setRevoking(null)}
        />
      )}
    </div>
  );
}
