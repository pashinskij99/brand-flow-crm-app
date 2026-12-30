import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { Logger, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { GoogleStrategy } from './strategies/google.strategy.js';
import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';
import { UsersService } from '../users/users.service.js';

// Synthetic markers that must never reach any log sink.
const SENSITIVE_MARKERS = [
  'synthetic-access-token',
  'synthetic-refresh-token',
  'synthetic-secret',
  'google-user-123',
  'leaky@example.com',
  'https://accounts.google.test/callback?code=leak',
];

const syntheticProfile = {
  id: 'google-user-123',
  displayName: 'Leaky User',
  emails: [{ value: 'leaky@example.com', verified: true }],
  name: { givenName: 'Leaky', familyName: 'User' },
  photos: [{ value: 'https://photo.google.test/leaky' }],
  _raw: 'SYNTHETIC RAW PROFILE',
  _json: { SYNTHETIC: 'RAW JSON' },
};

const nestedError = Object.assign(
  new Error('outer failure'),
  { cause: new Error('nested: synthetic-secret leak') },
);

function makeStrategy() {
  const config = {
    getOrThrow: (key: string) => {
      if (key === 'GOOGLE_CLIENT_ID') return 'synthetic-client-id';
      if (key === 'GOOGLE_AUTH_CLIENT_SECRET') return 'synthetic-secret';
      if (key === 'GOOGLE_CALLBACK_URL')
        return 'https://accounts.google.test/callback?code=leak';
      throw new Error(`Unexpected config key: ${key}`);
    },
  } as unknown as ConfigService;
  return new GoogleStrategy(config);
}

function makeController(
  googleLogin: (profile: unknown) => Promise<unknown>,
): AuthController {
  const authService = { googleLogin } as unknown as AuthService;
  const usersService = {} as unknown as UsersService;
  const accountLinkingService = {
    createIntent: vi.fn(),
    peekIntent: vi.fn(),
    consumeIntentAndLink: vi.fn(),
    cancelIntent: vi.fn(),
    cleanupExpiredIntents: vi.fn(),
  } as any;
  const configService = new ConfigService({
    JWT_ACCESS_EXPIRES_IN: '15m',
    JWT_REFRESH_EXPIRES_IN: '7d',
  });
  const oauthContinuationService = {
    createContinuation: vi.fn(),
    peekContinuation: vi.fn(),
    consumeContinuation: vi.fn(),
    cancelContinuation: vi.fn(),
    cleanupExpiredContinuations: vi.fn(),
  } as any;
  return new AuthController(
    authService,
    usersService,
    accountLinkingService,
    oauthContinuationService,
    configService,
  );
}

function makeRes() {
  return {
    cookie: vi.fn(),
    redirect: vi.fn().mockReturnValue('redirected'),
    clearCookie: vi.fn(),
  } as any;
}

describe('BF-002: no sensitive Google data in logs', () => {
  let consoleSpies: { [K in 'log' | 'error' | 'warn' | 'debug' | 'info']: any };
  let loggerSpies: { [K in 'log' | 'error' | 'warn' | 'debug' | 'verbose']: any };

  function collectLoggedText(): string {
    const chunks: string[] = [];
    for (const spy of Object.values(consoleSpies)) {
      for (const args of spy.mock.calls) {
        chunks.push(...args.map((a: unknown) => serialize(a)));
      }
    }
    for (const spy of Object.values(loggerSpies)) {
      for (const args of spy.mock.calls) {
        chunks.push(...args.map((a: unknown) => serialize(a)));
      }
    }
    return chunks.join('\n');
  }

  function serialize(value: unknown): string {
    if (typeof value === 'string') return value;
    try {
      return JSON.stringify(value, Object.getOwnPropertyNames(value ?? {}));
    } catch {
      return String(value);
    }
  }

  beforeEach(() => {
    consoleSpies = {
      log: vi.spyOn(console, 'log').mockImplementation(() => {}),
      error: vi.spyOn(console, 'error').mockImplementation(() => {}),
      warn: vi.spyOn(console, 'warn').mockImplementation(() => {}),
      debug: vi.spyOn(console, 'debug').mockImplementation(() => {}),
      info: vi.spyOn(console, 'info').mockImplementation(() => {}),
    };
    loggerSpies = {
      log: vi.spyOn(Logger.prototype, 'log').mockImplementation(() => {}),
      error: vi.spyOn(Logger.prototype, 'error').mockImplementation(() => {}),
      warn: vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => {}),
      debug: vi.spyOn(Logger.prototype, 'debug').mockImplementation(() => {}),
      verbose: vi.spyOn(Logger.prototype, 'verbose').mockImplementation(() => {}),
    };
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('does not define a logging-only authenticate override', () => {
    expect(
      Object.getOwnPropertyDescriptor(GoogleStrategy.prototype, 'authenticate'),
    ).toBeUndefined();
  });

  it('validate success path logs nothing sensitive', async () => {
    const strategy = makeStrategy();

    const result = await strategy.validate(
      'synthetic-access-token',
      'synthetic-refresh-token',
      syntheticProfile,
    );

    expect(result).toEqual(expect.objectContaining({
      id: 'google-user-123',
      email: 'leaky@example.com',
    }));
    const logged = collectLoggedText();
    for (const marker of SENSITIVE_MARKERS) {
      expect(logged).not.toContain(marker);
    }
  });

  it('validate rejection path logs nothing sensitive', async () => {
    const strategy = makeStrategy();

    const cases = [
      { ...syntheticProfile, id: undefined },
      { ...syntheticProfile, emails: [] },
      { ...syntheticProfile, emails: [{ value: 'leaky@example.com', verified: false }] },
    ];
    for (const profile of cases) {
      await expect(
        strategy.validate(
          'synthetic-access-token',
          'synthetic-refresh-token',
          profile,
        ),
      ).rejects.toThrow(UnauthorizedException);
    }

    const logged = collectLoggedText();
    for (const marker of SENSITIVE_MARKERS) {
      expect(logged).not.toContain(marker);
    }
  });

  it('validate cancellation path (thrown nested error) logs nothing sensitive', async () => {
    const strategy = makeStrategy();
    const throwingProfile = {
      get id() {
        throw nestedError;
      },
    };

    await expect(
      strategy.validate(
        'synthetic-access-token',
        'synthetic-refresh-token',
        throwingProfile,
      ),
    ).rejects.toThrow('outer failure');
    const logged = collectLoggedText();
    for (const marker of SENSITIVE_MARKERS) {
      expect(logged).not.toContain(marker);
    }
  });

  it('controller callback success path logs nothing sensitive', async () => {
    const controller = makeController(async () => ({
      user: { id: 'user-1' },
      tokens: {
        accessToken: 'synthetic-access-token',
        refreshToken: 'synthetic-refresh-token',
      },
    }));
    const res = makeRes();
    const req = {
      user: syntheticProfile,
      query: { code: 'leak', state: 'leak' },
    } as any;

    await controller.googleAuthCallback(req, res);

    expect(res.cookie).toHaveBeenCalledTimes(2);
    expect(res.redirect).toHaveBeenCalledWith(
      expect.stringContaining('/auth/callback'),
    );
    const logged = collectLoggedText();
    for (const marker of SENSITIVE_MARKERS) {
      expect(logged).not.toContain(marker);
    }
  });

  it('controller callback failure path logs nothing sensitive', async () => {
    const controller = makeController(async () => {
      throw nestedError;
    });
    const res = makeRes();
    const req = {
      user: syntheticProfile,
      query: { code: 'leak', state: 'leak' },
    } as any;

    await controller.googleAuthCallback(req, res);

    expect(res.redirect).toHaveBeenCalledWith(
      expect.stringContaining('/login?error=google_auth_failed'),
    );
    const logged = collectLoggedText();
    for (const marker of SENSITIVE_MARKERS) {
      expect(logged).not.toContain(marker);
    }
  });
});
