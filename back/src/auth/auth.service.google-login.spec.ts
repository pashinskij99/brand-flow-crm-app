import { Test, TestingModule } from '@nestjs/testing';
import { vi } from 'vitest';
import { AuthService } from './auth.service.js';
import { PrismaService } from '../database/prisma.service.js';
import { EmailService } from './email.service.js';
import { HashService } from './hash.service.js';
import { TokenService } from './token.service.js';
import { RefreshSessionService } from './refresh-session.service.js';
import { OAuthService } from './services/oauth.service.js';
import { ConflictException, UnauthorizedException } from '@nestjs/common';
import { GoogleProfile } from './interfaces/google-profile.interface.js';

const profile: GoogleProfile = {
  id: 'google-123',
  email: 'user@example.com',
  verifiedEmail: true,
  firstName: 'Test',
  lastName: 'User',
};

const makeUser = (overrides: Record<string, any> = {}) => ({
  id: 'user-1',
  email: 'user@example.com',
  status: 'ACTIVE',
  lockedUntil: null,
  memberships: [],
  ...overrides,
});

describe('AuthService.googleLogin identity validation', () => {
  let service: AuthService;
  let prisma: { user: { findUnique: any; findFirst: any }; $transaction: any };
  let oauthService: { findOAuthAccount: any };

  const issueTokens = vi.fn().mockResolvedValue({ user: makeUser(), tokens: {} });

  beforeEach(async () => {
    prisma = {
      user: {
        findUnique: vi.fn(),
        findFirst: vi.fn(),
      },
      $transaction: vi.fn(),
    };
    oauthService = {
      findOAuthAccount: vi.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: PrismaService, useValue: prisma },
        { provide: EmailService, useValue: {} },
        { provide: HashService, useValue: {} },
        { provide: TokenService, useValue: { generateTokens: vi.fn() } },
        { provide: RefreshSessionService, useValue: { createSession: vi.fn() } },
        { provide: OAuthService, useValue: oauthService },
      ],
    }).compile();

    service = module.get<AuthService>(AuthService);
    (service as any).issueTokensForUser = issueTokens;
    issueTokens.mockClear();
  });

  it('authenticates only by exact provider + providerAccountId', async () => {
    oauthService.findOAuthAccount.mockResolvedValue({
      user: makeUser(),
    });

    await expect(service.googleLogin(profile)).resolves.toBeDefined();
    expect(oauthService.findOAuthAccount).toHaveBeenCalledWith('GOOGLE', 'google-123');
    expect(prisma.user.findUnique).not.toHaveBeenCalled();
  });

  it('rejects when a user with the same email exists but has no matching Google account', async () => {
    oauthService.findOAuthAccount.mockResolvedValue(null);
    prisma.user.findUnique.mockResolvedValue({
      id: 'user-1',
      email: 'user@example.com',
      status: 'ACTIVE',
      lockedUntil: null,
      accounts: [{ provider: 'GOOGLE', providerAccountId: 'other-id' }],
    });

    await expect(service.googleLogin(profile)).rejects.toThrow(ConflictException);
  });

  it('rejects LOCKED users found via the exact Google account', async () => {
    oauthService.findOAuthAccount.mockResolvedValue({
      user: makeUser({ status: 'LOCKED' }),
    });

    await expect(service.googleLogin(profile)).rejects.toThrow(UnauthorizedException);
    expect(issueTokens).not.toHaveBeenCalled();
  });

  it('rejects DISABLED users found via the exact Google account', async () => {
    oauthService.findOAuthAccount.mockResolvedValue({
      user: makeUser({ status: 'DISABLED' }),
    });

    await expect(service.googleLogin(profile)).rejects.toThrow(UnauthorizedException);
  });

  it('rejects users with a future lockedUntil', async () => {
    oauthService.findOAuthAccount.mockResolvedValue({
      user: makeUser({ lockedUntil: new Date(Date.now() + 60000) }),
    });

    await expect(service.googleLogin(profile)).rejects.toThrow(UnauthorizedException);
  });

  it('rejects when the P2002 retry finds no matching Google account', async () => {
    prisma.$transaction.mockRejectedValue({ code: 'P2002' });
    oauthService.findOAuthAccount.mockResolvedValue(null);

    await expect(service.googleLogin(profile)).rejects.toThrow({ code: 'P2002' });
  });
});
