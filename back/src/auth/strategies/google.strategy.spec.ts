import { UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { GoogleStrategy } from './google.strategy.js';
import { GoogleProfile } from '../interfaces/google-profile.interface.js';

describe('GoogleStrategy — no sensitive logging', () => {
  let strategy: GoogleStrategy;
  let loggerErrorSpy: ReturnType<typeof vi.spyOn>;
  let loggerLogSpy: ReturnType<typeof vi.spyOn>;
  let consoleLogSpy: ReturnType<typeof vi.spyOn>;
  let consoleErrorSpy: ReturnType<typeof vi.spyOn>;

  const configService = {
    getOrThrow: vi.fn((key: string) => {
      const values: Record<string, string> = {
        GOOGLE_CLIENT_ID: 'client-id',
        GOOGLE_AUTH_CLIENT_SECRET: 'client-secret',
        GOOGLE_CALLBACK_URL: 'http://localhost/callback',
      };
      return values[key];
    }),
  };

  type TestGoogleProfile = GoogleProfile & {
    emails: Array<{ value: string; verified: boolean }>;
    name: { givenName: string; familyName: string };
    photos: Array<{ value: string }>;
  };

  const profile: TestGoogleProfile = {
    id: 'google-123',
    email: 'user@example.com',
    verifiedEmail: true,
    firstName: 'Test',
    lastName: 'User',
    emails: [{ value: 'user@example.com', verified: true }],
    name: { givenName: 'Test', familyName: 'User' },
    photos: [{ value: 'http://example.com/photo.jpg' }],
  };

  beforeEach(() => {
    strategy = new GoogleStrategy(configService as unknown as ConfigService);
    loggerErrorSpy = vi.spyOn(strategy['logger'], 'error');
    loggerLogSpy = vi.spyOn(strategy['logger'], 'log');
    consoleLogSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
    consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  function assertNoLogging() {
    expect(consoleLogSpy).not.toHaveBeenCalled();
    expect(consoleErrorSpy).not.toHaveBeenCalled();
    expect(loggerLogSpy).not.toHaveBeenCalled();
    expect(loggerErrorSpy).not.toHaveBeenCalled();
  }

  it('does not log URL or query on authenticate', () => {
    const req = {
      url: 'http://localhost/auth/google?code=secret-code&state=secret-state',
      query: { code: 'secret-code', state: 'secret-state' },
    } as any;
    // super.authenticate is not fully wired in this unit test harness;
    // the important assertion is that no logging happens before delegation.
    try {
      strategy.authenticate(req, {});
    } catch {
      // expected in this harness
    }
    assertNoLogging();
  });

  it('does not log access token, refresh token or profile on validate success', async () => {
    const done = vi.fn();
    await strategy.validate('access-token', 'refresh-token', profile, done);
    expect(done).toHaveBeenCalledWith(
      null,
      expect.objectContaining({ id: 'google-123', email: 'user@example.com' }),
    );
    assertNoLogging();
  });

  it('does not log on missing Google account ID (cancellation)', async () => {
    const done = vi.fn();
    await strategy.validate(
      'access-token',
      'refresh-token',
      { ...profile, id: undefined } as any,
      done,
    );
    expect(done).toHaveBeenCalledWith(
      expect.any(UnauthorizedException),
    );
    assertNoLogging();
  });

  it('does not log on missing email from Google profile (cancellation)', async () => {
    const done = vi.fn();
    await strategy.validate(
      'access-token',
      'refresh-token',
      { ...profile, emails: [] } as any,
      done,
    );
    expect(done).toHaveBeenCalledWith(
      expect.any(UnauthorizedException),
    );
    assertNoLogging();
  });

  it('does not log on unverified Google email (cancellation)', async () => {
    const done = vi.fn();
    await strategy.validate(
      'access-token',
      'refresh-token',
      { ...profile, emails: [{ value: 'user@example.com', verified: false }] } as any,
      done,
    );
    expect(done).toHaveBeenCalledWith(
      expect.any(UnauthorizedException),
    );
    assertNoLogging();
  });

  it('does not log raw exception on unexpected validate failure', async () => {
    const done = vi.fn();
    const nestedError = new Error('nested failure');
    nestedError.stack = 'Error: nested failure\n    at Object.<anonymous> (...)';
    await strategy.validate(
      'access-token',
      'refresh-token',
      null as any,
      done,
    );
    expect(done).toHaveBeenCalledWith(expect.any(Error));
    expect(consoleLogSpy).not.toHaveBeenCalled();
    expect(consoleErrorSpy).not.toHaveBeenCalled();
    expect(loggerLogSpy).not.toHaveBeenCalled();
    expect(loggerErrorSpy).toHaveBeenCalledWith(
      'Google strategy validation failed',
    );
    // The raw exception must not be passed as a second log argument.
    loggerErrorSpy.mock.calls.forEach((call: unknown[]) => {
      expect(call.length).toBe(1);
      expect(call[0]).not.toContain('nested failure');
      expect(call[0]).not.toContain('stack');
    });
  });
});
