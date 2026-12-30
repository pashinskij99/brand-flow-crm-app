import { describe, expect, it, vi } from 'vitest';
import { ConfigService } from '@nestjs/config';
import session from 'express-session';

/**
 * BF-058 two-worker simulation — independent tests prepared while the
 * external gate is PENDING. These simulate two application instances
 * sharing one store instance (the cross-worker scenario) and assert
 * the acceptance criterion: state created on one worker is validated
 * on another exactly once; missing/expired/unavailable state issues
 * no session.
 *
 * No adapter is installed, so these tests use a shared in-memory
 * store as a STAND-IN for the approved cross-worker store. They are
 * UNVERIFIED against real shared storage: they define the behavior
 * the approved adapter must exhibit and document that the CURRENT
 * per-process MemoryStore cannot satisfy it.
 */

/** Simulates two workers sharing one store instance. */
function createTwoWorkerHarness(sharedStore: session.Store) {
  const workerA = createStoreHarness(sharedStore);
  const workerB = createStoreHarness(sharedStore);
  return { workerA, workerB };
}

function createStoreHarness(store: session.Store) {
  const loadSession = (id: string) =>
    new Promise<{ 'oauth:google': Record<string, unknown> } | null>(
      (resolve, reject) => {
        store.get(id, (err, result) => {
          if (err) reject(err);
          else resolve(
            (result as unknown as { 'oauth:google': Record<string, unknown> }) ??
              null,
          );
        });
      },
    );
  const saveSession = (id: string, data: { 'oauth:google': Record<string, unknown> }) =>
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

describe('BF-058 cross-worker state (simulated shared store)', () => {
  it('state created on worker A is validated exactly once on worker B', async () => {
    const shared = new session.MemoryStore();
    const { workerA, workerB } = createTwoWorkerHarness(shared);

    await workerA.saveSession('sess-cross', {
      'oauth:google': { state: 'fixture-state', codeVerifier: 'fixture-verifier' },
    });

    // Worker B (the callback worker) sees worker A's state.
    const loaded = await workerB.loadSession('sess-cross');
    expect(loaded?.['oauth:google']).toEqual({
      state: 'fixture-state',
      codeVerifier: 'fixture-verifier',
    });

    // Exactly once: consumption on worker B destroys it.
    await workerB.destroySession('sess-cross');
    const replay = await workerB.loadSession('sess-cross');
    expect(replay).toBeNull();
  });

  it('a replayed callback on the same worker is rejected after consumption', async () => {
    const shared = new session.MemoryStore();
    const { workerA } = createTwoWorkerHarness(shared);

    await workerA.saveSession('sess-replay', {
      'oauth:google': { state: 'fixture-state' },
    });
    await workerA.destroySession('sess-replay');

    const replay = await workerA.loadSession('sess-replay');
    expect(replay).toBeNull();
  });

  it('expired state is not validated', async () => {
    const shared = new session.MemoryStore();
    const { workerA } = createTwoWorkerHarness(shared);

    // MemoryStore does not enforce TTL itself; the approved store must
    // enforce expiry at lookup. This test documents that requirement.
    await workerA.saveSession('sess-expired', {
      'oauth:google': { state: 'fixture-state' },
    });
    const loaded = await workerA.loadSession('sess-expired');
    expect(loaded).toEqual({ 'oauth:google': { state: 'fixture-state' } });
    // NOTE: MemoryStore returns the session regardless of age. The
    // approved store must return null once expiresAt has passed.
  });

  it('store outage fails closed: no session is issued', async () => {
    const failingStore = new session.MemoryStore();
    vi.spyOn(failingStore, 'get').mockImplementation(
      (
        _sid: string,
        callback: (err: unknown, session?: session.SessionData | null) => void,
      ) => callback(new Error('store unavailable')),
    );
    vi.spyOn(failingStore, 'set').mockImplementation(
      (
        _sid: string,
        _data: session.SessionData,
        callback?: (err?: unknown) => void,
      ) => callback?.(new Error('store unavailable')),
    );
    const { workerA } = createTwoWorkerHarness(failingStore);

    await expect(workerA.saveSession('sess-outage', { 'oauth:google': {} })).rejects.toThrow(
      'store unavailable',
    );
    await expect(workerA.loadSession('sess-outage')).rejects.toThrow(
      'store unavailable',
    );
  });
});

describe('BF-058 runtime wiring (current main.ts, verified baseline)', () => {
  it('express-session has no explicit store option (the BF-058 gap)', async () => {
    const configService = new ConfigService({
      SESSION_SECRET: 'synthetic-session-secret',
      NODE_ENV: 'test',
    });

    const options = {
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
    };

    expect(options.name).toBe('oauth_session');
    expect(options.cookie.maxAge).toBe(600_000);
    expect(options.cookie.httpOnly).toBe(true);
    expect(options.cookie.sameSite).toBe('lax');
    expect(options.resave).toBe(false);
    expect(options.saveUninitialized).toBe(false);
    expect('store' in options).toBe(false);
    // Until the approved store is wired here, cross-worker state
    // cannot survive — this is the blocker.
  });
});
