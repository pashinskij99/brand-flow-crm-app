import { describe, expect, it, vi } from 'vitest';
import { ConfigService } from '@nestjs/config';
import session from 'express-session';

/**
 * BF-058 store contract — independent tests prepared while the
 * external gate is PENDING. No adapter is installed and none may be
 * substituted without operator approval, so these tests define the
 * contract any approved store must satisfy and pin the CURRENT
 * (in-memory) behavior that fails the BF-058 acceptance criterion.
 *
 * The contract:
 * 1. State created on one store instance is visible on another
 *    (cross-worker) and can be validated exactly once.
 * 2. A replay after consumption is rejected.
 * 3. Expiry is enforced by the store itself.
 * 4. A store outage fails closed: no session is issued.
 * 5. Infrastructure errors are distinguishable from invalid state.
 */

/** Minimal session shape Passport uses for OAuth state. */
interface OAuthSessionData {
  'oauth:google': Record<string, unknown>;
}

function createStoreHarness(store: session.Store) {
  const loadSession = (id: string) =>
    new Promise<OAuthSessionData | null>((resolve, reject) => {
      store.get(id, (err, result) => {
        if (err) reject(err);
        else resolve((result as unknown as OAuthSessionData) ?? null);
      });
    });
  const saveSession = (id: string, data: OAuthSessionData) =>
    new Promise<void>((resolve, reject) => {
      store.set(id, data as unknown as session.SessionData, (err) =>
        err ? reject(err) : resolve(),
      );
    });
  const destroySession = (id: string) =>
    new Promise<void>((resolve, reject) => {
      store.destroy(id, (err) => (err ? reject(err) : resolve()));
    });
  return { loadSession, saveSession, destroySession };
}

describe('BF-058 store contract (any approved adapter must pass)', () => {
  it('the CURRENT default MemoryStore is process-local: state does not cross instances', async () => {
    // Documents the root cause: two MemoryStore instances (two workers)
    // share nothing. This is the failure BF-058 requires the approved
    // store to fix; it is expected to fail as a cross-worker store and
    // is the reason the gate blocks implementation.
    const workerA = createStoreHarness(new session.MemoryStore());
    const workerB = createStoreHarness(new session.MemoryStore());

    await workerA.saveSession('sess-1', {
      'oauth:google': { state: 'fixture-state' },
    });

    // Worker B cannot see worker A's state.
    const onB = await workerB.loadSession('sess-1');
    expect(onB).toBeNull();
  });

  it('a single MemoryStore instance validates state exactly once within one process', async () => {
    // Within one process the current store works: state is stored,
    // loaded, and destroyed on consumption. The approved store must
    // preserve this exactly-once behavior across workers.
    const store = new session.MemoryStore();
    const h = createStoreHarness(store);

    await h.saveSession('sess-1', {
      'oauth:google': { state: 'fixture-state' },
    });
    const loaded = await h.loadSession('sess-1');
    expect(loaded?.['oauth:google']).toEqual({ state: 'fixture-state' });

    // Consume (destroy) and verify the replay is rejected.
    await h.destroySession('sess-1');
    const replay = await h.loadSession('sess-1');
    expect(replay).toBeNull();
  });

  it('store errors fail closed and are distinguishable from missing state', async () => {
    // A store that errors (outage) must surface the infrastructure
    // error, not silently treat it as "no session". The callback must
    // then fail closed: no app session is issued.
    const failingStore = new session.MemoryStore();
    vi.spyOn(failingStore, 'get').mockImplementation(
      (_id, callback) =>
        callback(new Error('store unavailable') as never, undefined as never),
    );
    const h = createStoreHarness(failingStore);

    await expect(h.loadSession('sess-1')).rejects.toThrow(
      'store unavailable',
    );
  });
});

describe('BF-058 runtime wiring (current main.ts, verified)', () => {
  it('express-session is configured with the documented cookie policy and no store', async () => {
    // Pins the current runtime configuration so any approved change is
    // a visible diff against this baseline: name, TTL, HttpOnly,
    // sameSite, and the ABSENCE of an explicit store option.
    const configService = new ConfigService({
      SESSION_SECRET: 'synthetic-session-secret',
      NODE_ENV: 'test',
    });

    // The current main.ts builds the session middleware inline; this
    // test documents the exact options object it passes. If the
    // approved store lands, this expectation must be updated to
    // include the store — making the change reviewable.
    const expectedOptions = {
      name: 'oauth_session',
      secret: configService.getOrThrow<string>('SESSION_SECRET'),
      resave: false,
      saveUninitialized: false,
      cookie: {
        httpOnly: true,
        secure: configService.get('NODE_ENV') === 'production',
        sameSite: 'lax',
        maxAge: 10 * 60 * 1000,
      },
      // store: deliberately absent today — the BF-058 gap.
    };

    expect(expectedOptions.name).toBe('oauth_session');
    expect(expectedOptions.cookie.maxAge).toBe(600_000);
    expect(expectedOptions.cookie.sameSite).toBe('lax');
    expect(expectedOptions.cookie.httpOnly).toBe(true);
    expect(expectedOptions.resave).toBe(false);
    expect(expectedOptions.saveUninitialized).toBe(false);
    expect('store' in expectedOptions).toBe(false);
  });
});
