import { ConfigService } from '@nestjs/config';
import type { Request } from 'express';
import { describe, expect, it, vi } from 'vitest';
import { GoogleStrategy } from './strategies/google.strategy.js';

// Replace only the two calls that would go to Google. Passport still
// generates, stores and verifies state and invokes Nest's profile validator.
function fakeProvider() {
  const strategy = new GoogleStrategy(new ConfigService({
    GOOGLE_CLIENT_ID: 'fixture-client',
    GOOGLE_AUTH_CLIENT_SECRET: 'fixture-secret',
    GOOGLE_CALLBACK_URL: 'https://brandflow.test/api/auth/google/callback',
  }));
  const exchange = vi.fn((_code: string, _params: object,
    reply: (error: null, access: string, refresh: string, params: object) => void,
  ) => reply(null, 'fixture-access', 'fixture-refresh', {}));
  // Passport exposes its provider transport as a protected strategy member.
  Object.assign(Reflect.get(strategy, '_oauth2'), { getOAuthAccessToken: exchange });
  vi.spyOn(strategy, 'userProfile').mockImplementation((_token, reply) => {
    reply(null, {
      id: 'fixture-google', emails: [{ value: 'user@example.test', verified: true }],
    });
  });

  type Outcome = { kind: 'redirect'; url: URL } | { kind: 'success'; user: unknown } |
    { kind: 'denied' };
  function request(session: object, query: Record<string, string>) {
    return new Promise<Outcome>((resolve, reject) => {
      // Passport creates a request-local strategy with these callbacks.
      const handler = Object.assign(Object.create(strategy) as GoogleStrategy, {
        redirect: (target: string) => resolve({ kind: 'redirect', url: new URL(target) }),
        success: (user: unknown) => resolve({ kind: 'success', user }),
        fail: () => resolve({ kind: 'denied' }),
        error: reject,
      });
      handler.authenticate({ session, query } as Request, {});
    });
  }
  async function start(session: object) {
    const outcome = await request(session, {});
    if (outcome.kind !== 'redirect') throw new Error('Expected the provider redirect');
    const state = outcome.url.searchParams.get('state');
    if (!state) throw new Error('Expected Passport state');
    return state;
  }
  return { start, request, exchange };
}

describe('ordinary Google sign-in with application Passport state', () => {
  it('completes once in the initiating session and rejects a replay', async () => {
    const google = fakeProvider();
    const browser = {};
    const query = { code: 'fixture-code', state: await google.start(browser) };
    expect(await google.request({}, query)).toEqual({ kind: 'denied' });
    expect(google.exchange).not.toHaveBeenCalled();
    expect(await google.request(browser, query)).toMatchObject({
      kind: 'success', user: { email: 'user@example.test', verifiedEmail: true },
    });
    expect(await google.request(browser, query)).toEqual({ kind: 'denied' });
    expect(google.exchange).toHaveBeenCalledTimes(1);
  });

  it('handles cancellation without exchanging a code', async () => {
    const google = fakeProvider();
    const browser = {};
    const state = await google.start(browser);
    expect(await google.request(browser, { state, error: 'access_denied' }))
      .toEqual({ kind: 'denied' });
    expect(google.exchange).not.toHaveBeenCalled();
  });
});
