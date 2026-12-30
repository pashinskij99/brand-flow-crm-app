import { describe, expect, it, vi } from 'vitest';
import { ConflictException } from '@nestjs/common';
import type { Request } from 'express';
import { GoogleOverlapGuard } from './google-overlap.guard.js';
import type { OauthSessionStore } from '../../common/security/session/oauth-session-store.js';

/**
 * BF-058 approved overlap policy: an overlapping OAuth start in the
 * same browser session is rejected with 409 without overwriting the
 * existing valid attempt. The guard runs BEFORE the Passport guard, so
 * a rejected start never touches Passport state.
 */

const makeContext = (cookies: Record<string, unknown>) => {
  const req = { cookies } as unknown as Request;
  return {
    switchToHttp: () => ({ getRequest: () => req }),
  } as never;
};

const makeStore = (peekResult: unknown) => ({
  peekSession: vi.fn().mockResolvedValue(peekResult),
}) as unknown as OauthSessionStore;

describe('GoogleOverlapGuard (409 overlap policy)', () => {
  it('rejects a start when an outstanding OAuth state exists in the same browser session', async () => {
    const store = makeStore({ 'oauth:google': { state: 'outstanding' } });
    const guard = new GoogleOverlapGuard(store);

    await expect(
      guard.canActivate(makeContext({ oauth_session: 'sess-1' })),
    ).rejects.toThrow(ConflictException);
  });

  it('allows a start when no session cookie exists yet', async () => {
    const store = makeStore(null);
    const guard = new GoogleOverlapGuard(store);
    const peek = (store as unknown as { peekSession: ReturnType<typeof vi.fn> })
      .peekSession;

    await expect(guard.canActivate(makeContext({}))).resolves.toBe(true);
    expect(peek).not.toHaveBeenCalled();
  });

  it('allows a start when the session has no outstanding OAuth state', async () => {
    const store = makeStore({ someOtherKey: 'value' });
    const guard = new GoogleOverlapGuard(store);

    await expect(
      guard.canActivate(makeContext({ oauth_session: 'sess-1' })),
    ).resolves.toBe(true);
  });

  it('allows a start when the session row is gone (expired or consumed)', async () => {
    const store = makeStore(null);
    const guard = new GoogleOverlapGuard(store);
    const peek = (store as unknown as { peekSession: ReturnType<typeof vi.fn> })
      .peekSession;

    await expect(
      guard.canActivate(makeContext({ oauth_session: 'sess-1' })),
    ).resolves.toBe(true);
    expect(peek).toHaveBeenCalledWith('sess-1');
  });

  it('fails closed on a store outage: no valid state visible, start proceeds to Passport verification', async () => {
    const store = {
      peekSession: vi.fn().mockResolvedValue(null),
    } as unknown as OauthSessionStore;
    const guard = new GoogleOverlapGuard(store);

    await expect(
      guard.canActivate(makeContext({ oauth_session: 'sess-1' })),
    ).resolves.toBe(true);
  });
});
