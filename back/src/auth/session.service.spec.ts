import { Test, TestingModule } from '@nestjs/testing';
import { vi } from 'vitest';
import { SessionService } from './session.service.js';
import { PrismaService } from '../database/prisma.service.js';
import { TokenService } from './token.service.js';
import { RefreshSessionService } from './refresh-session.service.js';
import { UnauthorizedException } from '@nestjs/common';

const makeUser = (overrides: Record<string, any> = {}) => ({
  id: 'user-1',
  email: 'user@example.com',
  status: 'ACTIVE',
  lockedUntil: null,
  emailVerifiedAt: new Date(),
  memberships: [{ role: 'OWNER', brandId: 'brand-1' }],
  ...overrides,
});

const validPayload = { sub: 'user-1', type: 'refresh', jti: 'jti-1' };

describe('SessionService', () => {
  let service: SessionService;
  let prisma: any;
  let tokenService: any;
  let refreshSessionService: any;

  beforeEach(async () => {
    prisma = {
      user: { findUnique: vi.fn(), update: vi.fn() },
      refreshTokenSession: { findFirst: vi.fn() },
    };
    tokenService = {
      generateTokens: vi.fn(),
      hashRefreshToken: vi.fn(),
      verifyRefreshToken: vi.fn(),
    };
    refreshSessionService = {
      createSession: vi.fn(),
      findSessionByHash: vi.fn(),
      revokeSession: vi.fn(),
      revokeAllSessionsForUser: vi.fn(),
      consumeAndRotate: vi.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        SessionService,
        { provide: PrismaService, useValue: prisma },
        { provide: TokenService, useValue: tokenService },
        { provide: RefreshSessionService, useValue: refreshSessionService },
      ],
    }).compile();

    service = module.get<SessionService>(SessionService);
  });

  describe('issueSession', () => {
    it('creates a session and returns authenticated response', async () => {
      const user = makeUser();
      const tokens = { accessToken: 'access', refreshToken: 'refresh' };
      tokenService.generateTokens.mockReturnValue(tokens);
      tokenService.hashRefreshToken.mockReturnValue('hashed-refresh');

      const result = await service.issueSession(user);

      expect(tokenService.generateTokens).toHaveBeenCalledWith(user.id);
      expect(tokenService.hashRefreshToken).toHaveBeenCalledWith('refresh');
      expect(refreshSessionService.createSession).toHaveBeenCalledWith(
        user.id,
        'hashed-refresh',
        expect.any(Date),
      );
      expect(prisma.user.update).toHaveBeenCalledWith({
        where: { id: user.id },
        data: { lastLoginAt: expect.any(Date) },
      });
      expect(result).toEqual({
        user: {
          id: user.id,
          email: user.email,
          isEmailVerified: true,
          memberships: [
            {
              brandId: 'brand-1',
              brandName: '',
              brandSlug: '',
              role: 'OWNER',
            },
          ],
        },
        tokens,
      });
    });
  });

  describe('rotateRefreshToken', () => {
    beforeEach(() => {
      tokenService.verifyRefreshToken.mockReturnValue(validPayload);
      tokenService.hashRefreshToken.mockReturnValue('hashed-refresh');
      tokenService.generateTokens.mockReturnValue({
        accessToken: 'access',
        refreshToken: 'refresh',
      });
    });

    it('does not update lastLoginAt during refresh', async () => {
      const user = makeUser();
      const tokens = { accessToken: 'access', refreshToken: 'refresh' };
      tokenService.generateTokens.mockReturnValue(tokens);
      tokenService.hashRefreshToken.mockReturnValue('hashed-refresh');
      refreshSessionService.findSessionByHash.mockResolvedValue({
        id: 'session-1',
        userId: 'user-1',
        revokedAt: null,
        expiresAt: new Date(Date.now() + 86400000),
      });
      prisma.user.findUnique.mockResolvedValue(user);
      refreshSessionService.consumeAndRotate.mockResolvedValue({});

      await service.rotateRefreshToken('valid-refresh-token');

      expect(prisma.user.update).not.toHaveBeenCalledWith({
        where: { id: user.id },
        data: { lastLoginAt: expect.any(Date) },
      });
    });

    it('successfully rotates a refresh token', async () => {
      const session = {
        id: 'session-1',
        userId: 'user-1',
        revokedAt: null,
        expiresAt: new Date(Date.now() + 86400000),
      };
      refreshSessionService.findSessionByHash.mockResolvedValue(session);
      prisma.user.findUnique.mockResolvedValue(makeUser());
      refreshSessionService.consumeAndRotate.mockResolvedValue({});

      const result = await service.rotateRefreshToken('refresh-token');

      expect(tokenService.verifyRefreshToken).toHaveBeenCalledWith(
        'refresh-token',
      );
      expect(refreshSessionService.findSessionByHash).toHaveBeenCalledWith(
        'hashed-refresh',
      );
      expect(refreshSessionService.consumeAndRotate).toHaveBeenCalledWith(
        'session-1',
        expect.stringContaining('hashed'),
        expect.any(Date),
      );
      expect(result.user.id).toBe('user-1');
      expect(result.tokens).toEqual({
        accessToken: 'access',
        refreshToken: 'refresh',
      });
    });

    it('rejects invalid token type', async () => {
      tokenService.verifyRefreshToken.mockReturnValue({
        sub: 'user-1',
        type: 'access',
      });

      await expect(
        service.rotateRefreshToken('access-token'),
      ).rejects.toThrow(UnauthorizedException);
    });

    it('rejects when session does not exist', async () => {
      refreshSessionService.findSessionByHash.mockResolvedValue(null);

      await expect(
        service.rotateRefreshToken('refresh-token'),
      ).rejects.toThrow(UnauthorizedException);
    });

    it('rejects revoked session', async () => {
      const session = {
        id: 'session-1',
        userId: 'user-1',
        revokedAt: new Date(),
        expiresAt: new Date(Date.now() + 86400000),
      };
      refreshSessionService.findSessionByHash.mockResolvedValue(session);

      await expect(
        service.rotateRefreshToken('refresh-token'),
      ).rejects.toThrow(UnauthorizedException);
    });

    it('rejects expired session', async () => {
      const session = {
        id: 'session-1',
        userId: 'user-1',
        revokedAt: null,
        expiresAt: new Date(Date.now() - 1000),
      };
      refreshSessionService.findSessionByHash.mockResolvedValue(session);

      await expect(
        service.rotateRefreshToken('refresh-token'),
      ).rejects.toThrow(UnauthorizedException);
    });

    it('rejects token and session subject mismatch', async () => {
      tokenService.verifyRefreshToken.mockReturnValue({
        sub: 'user-2',
        type: 'refresh',
      });
      const session = {
        id: 'session-1',
        userId: 'user-1',
        revokedAt: null,
        expiresAt: new Date(Date.now() + 86400000),
      };
      refreshSessionService.findSessionByHash.mockResolvedValue(session);

      await expect(
        service.rotateRefreshToken('refresh-token'),
      ).rejects.toThrow(UnauthorizedException);
    });

    it('rejects inactive user', async () => {
      const session = {
        id: 'session-1',
        userId: 'user-1',
        revokedAt: null,
        expiresAt: new Date(Date.now() + 86400000),
      };
      refreshSessionService.findSessionByHash.mockResolvedValue(session);
      prisma.user.findUnique.mockResolvedValue(makeUser({ status: 'LOCKED' }));

      await expect(
        service.rotateRefreshToken('refresh-token'),
      ).rejects.toThrow(UnauthorizedException);
    });

    it('rejects when user not found', async () => {
      const session = {
        id: 'session-1',
        userId: 'user-1',
        revokedAt: null,
        expiresAt: new Date(Date.now() + 86400000),
      };
      refreshSessionService.findSessionByHash.mockResolvedValue(session);
      prisma.user.findUnique.mockResolvedValue(null);

      await expect(
        service.rotateRefreshToken('refresh-token'),
      ).rejects.toThrow(UnauthorizedException);
    });

    it('rejects concurrent refresh when session already consumed', async () => {
      const session = {
        id: 'session-1',
        userId: 'user-1',
        revokedAt: null,
        expiresAt: new Date(Date.now() + 86400000),
      };
      refreshSessionService.findSessionByHash.mockResolvedValue(session);
      prisma.user.findUnique.mockResolvedValue(makeUser());
      refreshSessionService.consumeAndRotate.mockRejectedValue(
        new Error('Session already consumed or revoked'),
      );

      await expect(
        service.rotateRefreshToken('refresh-token'),
      ).rejects.toThrow(UnauthorizedException);
    });
  });

  describe('logout', () => {
    it('revokes the session for a valid token', async () => {
      tokenService.verifyRefreshToken.mockReturnValue({
        sub: 'user-1',
        type: 'refresh',
      });
      tokenService.hashRefreshToken.mockReturnValue('hashed-refresh');
      const session = { id: 'session-1' };
      prisma.refreshTokenSession.findFirst.mockResolvedValue(session);

      await service.logout('refresh-token');

      expect(refreshSessionService.revokeSession).toHaveBeenCalledWith(
        'session-1',
      );
    });

    it('is idempotent when token is invalid', async () => {
      tokenService.verifyRefreshToken.mockImplementation(() => {
        throw new Error('Invalid token');
      });

      await expect(service.logout('bad-token')).resolves.toBeUndefined();
    });

    it('does nothing when no session found', async () => {
      tokenService.verifyRefreshToken.mockReturnValue({
        sub: 'user-1',
        type: 'refresh',
      });
      tokenService.hashRefreshToken.mockReturnValue('hashed-refresh');
      prisma.refreshTokenSession.findFirst.mockResolvedValue(null);

      await service.logout('refresh-token');

      expect(refreshSessionService.revokeSession).not.toHaveBeenCalled();
    });
  });

  describe('logoutAll', () => {
    it('revokes all sessions for a user', async () => {
      await service.logoutAll('user-1');
      expect(refreshSessionService.revokeAllSessionsForUser).toHaveBeenCalledWith(
        'user-1',
      );
    });
  });
});
