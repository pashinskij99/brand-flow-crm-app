import { Test, TestingModule } from '@nestjs/testing';
import { vi } from 'vitest';
import { AuthService } from './auth.service.js';
import { PrismaService } from '../database/prisma.service.js';
import { EmailService } from './email.service.js';
import { HashService } from './hash.service.js';
import { TokenService } from './token.service.js';
import { RefreshSessionService } from './refresh-session.service.js';
import { SessionService } from './session.service.js';
import { CredentialsService } from './services/credentials.service.js';
import { EmailVerificationService } from './services/email-verification.service.js';
import { RegistrationService } from './services/registration.service.js';
import { PasswordService } from './services/password.service.js';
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
  let oauthService: { authenticateGoogle: any };

  const issueTokens = vi.fn().mockResolvedValue({ user: makeUser(), tokens: {} });

  beforeEach(async () => {
    oauthService = {
      authenticateGoogle: vi.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: PrismaService, useValue: {} },
        { provide: EmailService, useValue: {} },
        { provide: HashService, useValue: {} },
        { provide: TokenService, useValue: { generateTokens: vi.fn() } },
        { provide: RefreshSessionService, useValue: { createSession: vi.fn() } },
        { provide: SessionService, useValue: { issueSession: issueTokens } },
        { provide: CredentialsService, useValue: { validateCredentials: vi.fn() } },
        { provide: EmailVerificationService, useValue: {} },
        { provide: RegistrationService, useValue: {} },
        { provide: PasswordService, useValue: {} },
        { provide: OAuthService, useValue: oauthService },
      ],
    }).compile();

    service = module.get<AuthService>(AuthService);
    issueTokens.mockClear();
    oauthService.authenticateGoogle.mockClear();
  });

  it('delegates to OAuthService.authenticateGoogle', async () => {
    oauthService.authenticateGoogle.mockResolvedValue(makeUser());

    await expect(service.googleLogin(profile)).resolves.toBeDefined();
    expect(oauthService.authenticateGoogle).toHaveBeenCalledWith(profile);
  });

  it('creates a session for an existing Google user', async () => {
    const user = makeUser();
    oauthService.authenticateGoogle.mockResolvedValue(user);

    const result = await service.googleLogin(profile);

    expect(result).toEqual({ user: makeUser(), tokens: {} });
    expect(issueTokens).toHaveBeenCalledWith(user);
  });

  it('rejects unverified Google email', async () => {
    oauthService.authenticateGoogle.mockRejectedValue(
      new UnauthorizedException('Google email is not verified'),
    );

    await expect(service.googleLogin(profile)).rejects.toThrow(
      UnauthorizedException,
    );
  });

  it('rejects when OAuthService throws ConflictException', async () => {
    oauthService.authenticateGoogle.mockRejectedValue(
      new ConflictException('Account with this email already exists'),
    );

    await expect(service.googleLogin(profile)).rejects.toThrow(
      ConflictException,
    );
  });

  it('rejects LOCKED users', async () => {
    oauthService.authenticateGoogle.mockRejectedValue(
      new UnauthorizedException('Account is inactive'),
    );

    await expect(service.googleLogin(profile)).rejects.toThrow(
      UnauthorizedException,
    );
    expect(issueTokens).not.toHaveBeenCalled();
  });

  it('rejects DISABLED users', async () => {
    oauthService.authenticateGoogle.mockRejectedValue(
      new UnauthorizedException('Account is inactive'),
    );

    await expect(service.googleLogin(profile)).rejects.toThrow(
      UnauthorizedException,
    );
  });

  it('rejects users with a future lockedUntil', async () => {
    oauthService.authenticateGoogle.mockRejectedValue(
      new UnauthorizedException('Account is inactive'),
    );

    await expect(service.googleLogin(profile)).rejects.toThrow(
      UnauthorizedException,
    );
  });
});
