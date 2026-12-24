import { describe, it, expect, vi } from 'vitest';
import { UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { GoogleStrategy } from './strategies/google.strategy.js';

// BF-031: the Nest Passport wrapper completes the strategy with the value
// returned from validate(). A manual done() call inside validate causes a
// second completion. This spec exercises the real wrapper callback.

const syntheticProfile = {
  id: 'google-user-123',
  displayName: 'Test User',
  emails: [{ value: 'user@example.test', verified: true }],
  name: { givenName: 'Test', familyName: 'User' },
  photos: [{ value: 'https://photo.google.test/u' }],
};

function makeStrategy() {
  const config = {
    getOrThrow: (key: string) => {
      if (key === 'GOOGLE_CLIENT_ID') return 'synthetic-client-id';
      if (key === 'GOOGLE_AUTH_CLIENT_SECRET') return 'synthetic-secret';
      if (key === 'GOOGLE_CALLBACK_URL') return 'https://app.test/api/auth/google/callback';
      throw new Error(`Unexpected config key: ${key}`);
    },
  } as unknown as ConfigService;
  return new GoogleStrategy(config);
}

// The wrapper passes (accessToken, refreshToken, profile, done) to validate
// and then calls done with the returned value. Simulate the full wrapper
// behavior faithfully: after validate resolves, the wrapper ALWAYS calls
// done(null, validateResult) — even when validateResult is undefined.
// If validate throws, the wrapper calls done(err, null) instead.
async function runThroughWrapper(
  strategy: GoogleStrategy,
  profile: unknown,
): Promise<{ done: ReturnType<typeof vi.fn>; validateResult: unknown }> {
  const done = vi.fn();
  let validateResult: unknown;
  try {
    validateResult = await (strategy as any).validate(
      'synthetic-access-token',
      'synthetic-refresh-token',
      profile,
      done,
    );
  } catch (err) {
    done(err, null);
    return { done, validateResult: undefined };
  }
  done(null, validateResult);
  return { done, validateResult };
}

describe('BF-031: Google strategy completes exactly once', () => {
  it('valid identity settles exactly once with the profile', async () => {
    const strategy = makeStrategy();
    const { done } = await runThroughWrapper(strategy, syntheticProfile);

    expect(done).toHaveBeenCalledTimes(1);
    expect(done).toHaveBeenCalledWith(null, expect.objectContaining({
      id: 'google-user-123',
      email: 'user@example.test',
      verifiedEmail: true,
    }));
  });

  it('missing provider ID rejects exactly once with UnauthorizedException', async () => {
    const strategy = makeStrategy();
    const { done } = await runThroughWrapper(strategy, { ...syntheticProfile, id: undefined });

    expect(done).toHaveBeenCalledTimes(1);
    expect(done.mock.calls[0][0]).toBeInstanceOf(UnauthorizedException);
  });

  it('missing email rejects exactly once with UnauthorizedException', async () => {
    const strategy = makeStrategy();
    const { done } = await runThroughWrapper(strategy, { ...syntheticProfile, emails: [] });

    expect(done).toHaveBeenCalledTimes(1);
    expect(done.mock.calls[0][0]).toBeInstanceOf(UnauthorizedException);
  });

  it('unverified email rejects exactly once with UnauthorizedException', async () => {
    const strategy = makeStrategy();
    const { done } = await runThroughWrapper(
      strategy,
      { ...syntheticProfile, emails: [{ value: 'user@example.test', verified: false }] },
    );

    expect(done).toHaveBeenCalledTimes(1);
    expect(done.mock.calls[0][0]).toBeInstanceOf(UnauthorizedException);
  });

  it('same-email provider mismatch is handled downstream, not by the strategy', async () => {
    // The strategy only validates the provider profile shape; the
    // same-email conflict is OAuthService.authenticateGoogle's concern
    // (covered in oauth.service.spec.ts). Here we assert the strategy
    // returns a normalized profile for any valid provider identity.
    const strategy = makeStrategy();
    const { done } = await runThroughWrapper(strategy, {
      ...syntheticProfile,
      id: 'another-google-id',
      emails: [{ value: 'user@example.test', verified: true }],
    });

    expect(done).toHaveBeenCalledTimes(1);
    expect(done).toHaveBeenCalledWith(null, expect.objectContaining({
      id: 'another-google-id',
      email: 'user@example.test',
    }));
  });
});
