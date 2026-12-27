import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.hoisted(() => { process.env.NEXT_PUBLIC_API_URL = 'http://localhost:3001'; });

import { apiCall } from '@/lib/api/client';
import { getSession, hasStoredSession, onAuthStateChange, refreshSession } from '@/lib/auth/session';
import { clearDeactivatedNotice, hasDeactivatedNotice } from '@/lib/auth/accountStatus';
import { readIdentity, rememberIdentity } from '@/lib/offline/lastSession';

const refused = (status: number, code: string) =>
  new Response(JSON.stringify({ error: 'no', details: { code } }), { status, headers: { 'content-type': 'application/json' } });

function store(expiresIn: number) {
  const user = { id: 'u1', email: 'a@b.c', displayName: 'A', username: 'a', role: 'branch_manager', branchId: 'b', branchName: 'B', mustChangePassword: false };
  localStorage.setItem('mb.auth.session', JSON.stringify({ accessToken: 'tok', refreshToken: 'ref', expiresAt: Math.floor(Date.now() / 1000) + expiresIn, user }));
  rememberIdentity({ uid: 'u1', email: 'a@b.c', displayName: 'A', role: 'branch_manager', branchId: 'b', branchName: 'B', mustChangePassword: false });
}

const fetchMock = vi.fn();
const events: string[] = [];
let stop = () => {};

beforeEach(() => {
  localStorage.clear();
  clearDeactivatedNotice();
  events.length = 0;
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
  // jsdom reports the hard navigation as "not implemented"; it is not under test.
  vi.spyOn(console, 'error').mockImplementation(() => {});
  stop = onAuthStateChange((e) => events.push(e));
});
afterEach(() => { stop(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe('a deactivated account', () => {
  it('loses its tokens and its offline identity on the next request, and the login screen is told why', async () => {
    store(600);
    fetchMock.mockResolvedValue(refused(403, 'account_inactive'));
    await expect(apiCall('/api/orders', {}, 'tok')).rejects.toMatchObject({ status: 403 });
    expect(hasStoredSession()).toBe(false);
    expect(readIdentity()).toBeNull();
    expect(hasDeactivatedNotice()).toBe(true);
    expect(events).toEqual(['SIGNED_OUT']);
    expect(fetchMock).toHaveBeenCalledTimes(1); // no renewal, no retry
  });

  it('is signed out the same way when a token renewal is what finds out', async () => {
    store(-10);
    fetchMock.mockResolvedValue(refused(403, 'account_inactive'));
    expect(await getSession()).toBeNull();
    expect(hasStoredSession()).toBe(false);
    expect(readIdentity()).toBeNull();
    expect(hasDeactivatedNotice()).toBe(true);
  });
});

describe('everything else is left as it was', () => {
  it('an ordinary 403 does not sign anyone out', async () => {
    store(600);
    fetchMock.mockResolvedValue(refused(403, 'password_change_required'));
    await expect(apiCall('/api/orders', {}, 'tok')).rejects.toMatchObject({ status: 403 });
    expect(hasStoredSession()).toBe(true);
    expect(hasDeactivatedNotice()).toBe(false);
  });

  it('a renewal that cannot reach the API keeps the session; one refused for another reason gives no notice', async () => {
    store(-10);
    fetchMock.mockRejectedValueOnce(new TypeError('network'));
    expect((await refreshSession()).rejected).toBe(false);
    expect(hasStoredSession()).toBe(true);
    fetchMock.mockResolvedValue(refused(401, 'session_expired'));
    expect((await refreshSession()).rejected).toBe(true);
    expect(hasStoredSession()).toBe(false);
    expect(hasDeactivatedNotice()).toBe(false);
  });
});
