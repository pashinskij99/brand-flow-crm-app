import { Test, TestingModule } from '@nestjs/testing';
import { vi } from 'vitest';
import { AuthService } from './auth.service.js';
import { SessionService } from './session.service.js';
import { AuthModule } from './auth.module.js';
import { PrismaService } from '../database/prisma.service.js';
import { UnauthorizedException } from '@nestjs/common';
import { createHash } from 'node:crypto';

describe('AuthService', () => {
  let service: AuthService;
  let prisma: any;

  beforeEach(async () => {
    prisma = {
      user: { findUnique: vi.fn(), update: vi.fn(), updateMany: vi.fn() },
      refreshTokenSession: { create: vi.fn() },
      $transaction: vi.fn(),
    };

    // Default transaction mock: executes the callback with the prisma mock
    // as the transaction client.
    prisma.$transaction.mockImplementation(async (fn: any) => fn(prisma));

    const module: TestingModule = await Test.createTestingModule({
      imports: [AuthModule],
    })
      .overrideProvider(PrismaService)
      .useValue(prisma)
      .compile();

    service = module.get<AuthService>(AuthService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('login', () => {
    it('returns AUTHENTICATED with regular tokens for a verified user', async () => {
      const verifiedUser = {
        id: 'user-1',
        email: 'user@example.com',
        status: 'ACTIVE',
        emailVerifiedAt: new Date(),
        lockedUntil: null,
        failedLoginAttempts: 0,
        passwordHash: 'hash',
        memberships: [],
      };

      const result = await service.login(verifiedUser as any);

      expect(result.outcome).toBe('AUTHENTICATED');
      if (result.outcome === 'AUTHENTICATED') {
        expect(result.tokens.accessToken).toBeDefined();
        expect(result.tokens.refreshToken).toBeDefined();
      }
    });

    it('returns EMAIL_VERIFICATION_REQUIRED without regular tokens for a pending user', async () => {
      const pendingUser = {
        id: 'user-1',
        email: 'user@example.com',
        status: 'PENDING_VERIFICATION',
        emailVerifiedAt: null,
        lockedUntil: null,
        failedLoginAttempts: 0,
        passwordHash: 'hash',
        memberships: [],
      };

      const result = await service.login(pendingUser as any);

      expect(result.outcome).toBe('EMAIL_VERIFICATION_REQUIRED');
      if (result.outcome === 'EMAIL_VERIFICATION_REQUIRED') {
        expect(result.verificationToken).toBeDefined();
        expect(result.expiresAt).toBeInstanceOf(Date);
        // No regular tokens are issued to unverified users.
        expect((result as any).tokens).toBeUndefined();
      }
    });
  });

  describe('issueVerificationSession', () => {
    it('issues a verification token with a 30-minute lifetime', async () => {
      const result = await service.issueVerificationSession('user-1');

      expect(result.token).toBeDefined();
      expect(typeof result.token).toBe('string');
      expect(result.expiresAt).toBeInstanceOf(Date);
      // Expiry is ~30 minutes from now (allow small clock skew).
      const ttl = result.expiresAt.getTime() - Date.now();
      expect(ttl).toBeGreaterThan(29 * 60 * 1000);
      expect(ttl).toBeLessThanOrEqual(30 * 60 * 1000);
    });
  });

  describe('findUserByIdForVerification', () => {
    it('returns null for a non-existent user', async () => {
      prisma.user.findUnique.mockResolvedValue(null);

      const result = await service.findUserByIdForVerification('missing');

      expect(result).toBeNull();
    });

    it('returns null for an already verified user', async () => {
      prisma.user.findUnique.mockResolvedValue({
        id: 'user-1',
        email: 'user@example.com',
        status: 'ACTIVE',
        emailVerifiedAt: new Date(),
        lockedUntil: null,
        memberships: [],
      });

      const result = await service.findUserByIdForVerification('user-1');

      expect(result).toBeNull();
    });

    it('returns the user for a pending account', async () => {
      const pendingUser = {
        id: 'user-1',
        email: 'user@example.com',
        status: 'PENDING_VERIFICATION',
        emailVerifiedAt: null,
        lockedUntil: null,
        memberships: [],
      };
      prisma.user.findUnique.mockResolvedValue(pendingUser);

      const result = await service.findUserByIdForVerification('user-1');

      expect(result).toEqual(pendingUser);
    });

    it('returns null for a locked account', async () => {
      prisma.user.findUnique.mockResolvedValue({
        id: 'user-1',
        email: 'user@example.com',
        status: 'LOCKED',
        emailVerifiedAt: null,
        lockedUntil: null,
        memberships: [],
      });

      const result = await service.findUserByIdForVerification('user-1');

      expect(result).toBeNull();
    });
  });

  describe('completeVerification', () => {
    it('marks a pending user as verified and active with a conditional write', async () => {
      prisma.user.findUnique.mockResolvedValue({
        id: 'user-1',
        email: 'user@example.com',
        status: 'PENDING_VERIFICATION',
        emailVerifiedAt: null,
        lockedUntil: null,
      });
      prisma.user.updateMany.mockResolvedValue({ count: 1 });

      const result = await service.completeVerification('user-1');

      expect(result.message).toBe('Email verified successfully');
      // The activation write is conditional: it only matches a still
      // pending, unverified account.
      expect(prisma.user.updateMany).toHaveBeenCalledWith({
        where: {
          id: 'user-1',
          status: 'PENDING_VERIFICATION',
          emailVerifiedAt: null,
        },
        data: {
          emailVerifiedAt: expect.any(Date),
          status: 'ACTIVE',
          verificationToken: null,
          verificationTokenExpiresAt: null,
          verificationTokenSentAt: null,
        },
      });
      expect(prisma.user.update).not.toHaveBeenCalled();
    });

    it('is idempotent for an already verified user', async () => {
      prisma.user.findUnique.mockResolvedValue({
        id: 'user-1',
        email: 'user@example.com',
        status: 'ACTIVE',
        emailVerifiedAt: new Date(),
        lockedUntil: null,
      });

      const result = await service.completeVerification('user-1');

      expect(result.message).toBe('Email already verified');
      expect(prisma.user.update).not.toHaveBeenCalled();
      expect(prisma.user.updateMany).not.toHaveBeenCalled();
    });

    it('rejects an inactive account', async () => {
      prisma.user.findUnique.mockResolvedValue({
        id: 'user-1',
        email: 'user@example.com',
        status: 'DISABLED',
        emailVerifiedAt: null,
        lockedUntil: null,
      });

      await expect(service.completeVerification('user-1')).rejects.toThrow(
        UnauthorizedException,
      );
      expect(prisma.user.update).not.toHaveBeenCalled();
      expect(prisma.user.updateMany).not.toHaveBeenCalled();
    });

    it('rejects an unknown user', async () => {
      prisma.user.findUnique.mockResolvedValue(null);

      await expect(service.completeVerification('missing')).rejects.toThrow(
        UnauthorizedException,
      );
    });

    it('consumes the token atomically inside a transaction', async () => {
      prisma.user.findUnique.mockResolvedValue({
        id: 'user-1',
        email: 'user@example.com',
        status: 'PENDING_VERIFICATION',
        emailVerifiedAt: null,
        lockedUntil: null,
      });
      prisma.user.updateMany.mockResolvedValue({ count: 1 });

      await service.completeVerification('user-1');

      expect(prisma.$transaction).toHaveBeenCalled();
    });

    it('tolerates a concurrent request that already verified the account', async () => {
      // Outside read: still pending. Inside the transaction: already
      // verified by a concurrent request — must not throw or update.
      prisma.user.findUnique
        .mockResolvedValueOnce({
          id: 'user-1',
          email: 'user@example.com',
          status: 'PENDING_VERIFICATION',
          emailVerifiedAt: null,
          lockedUntil: null,
          verificationToken: null,
          verificationTokenExpiresAt: null,
        })
        .mockResolvedValueOnce({
          status: 'PENDING_VERIFICATION',
          emailVerifiedAt: new Date(),
          lockedUntil: null,
          verificationToken: null,
          verificationTokenExpiresAt: null,
        });

      const result = await service.completeVerification('user-1');

      expect(result.message).toBe('Email verified successfully');
      expect(prisma.user.update).not.toHaveBeenCalled();
      expect(prisma.user.updateMany).not.toHaveBeenCalled();
    });
  });

  describe('completeVerification with token', () => {
    const tokenHash = createHash('sha256').update('email-token').digest('hex');

    it('completes verification when the token matches the stored hash', async () => {
      prisma.user.findUnique.mockResolvedValue({
        id: 'user-1',
        email: 'user@example.com',
        status: 'PENDING_VERIFICATION',
        emailVerifiedAt: null,
        lockedUntil: null,
        verificationToken: tokenHash,
        verificationTokenExpiresAt: new Date(Date.now() + 86400000),
      });

      prisma.user.updateMany.mockResolvedValue({ count: 1 });
      const result = await service.completeVerification('user-1', 'email-token');

      expect(result.message).toBe('Email verified successfully');
      // The conditional write requires the exact current token identity.
      expect(prisma.user.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            id: 'user-1',
            status: 'PENDING_VERIFICATION',
            emailVerifiedAt: null,
            verificationToken: tokenHash,
            verificationTokenExpiresAt: { gt: expect.any(Date) },
          }),
        }),
      );
      expect(prisma.user.update).not.toHaveBeenCalled();
    });

    it('rejects a token that does not match the stored hash', async () => {
      prisma.user.findUnique.mockResolvedValue({
        id: 'user-1',
        email: 'user@example.com',
        status: 'PENDING_VERIFICATION',
        emailVerifiedAt: null,
        lockedUntil: null,
        verificationToken: tokenHash,
        verificationTokenExpiresAt: new Date(Date.now() + 86400000),
      });

      await expect(
        service.completeVerification('user-1', 'wrong-token'),
      ).rejects.toThrow(UnauthorizedException);
      expect(prisma.user.update).not.toHaveBeenCalled();
      expect(prisma.user.updateMany).not.toHaveBeenCalled();
    });

    it('rejects an expired token', async () => {
      prisma.user.findUnique.mockResolvedValue({
        id: 'user-1',
        email: 'user@example.com',
        status: 'PENDING_VERIFICATION',
        emailVerifiedAt: null,
        lockedUntil: null,
        verificationToken: tokenHash,
        verificationTokenExpiresAt: new Date(Date.now() - 1000),
      });

      await expect(
        service.completeVerification('user-1', 'email-token'),
      ).rejects.toThrow(UnauthorizedException);
      expect(prisma.user.update).not.toHaveBeenCalled();
      expect(prisma.user.updateMany).not.toHaveBeenCalled();
    });

    it('rejects when no token is stored', async () => {
      prisma.user.findUnique.mockResolvedValue({
        id: 'user-1',
        email: 'user@example.com',
        status: 'PENDING_VERIFICATION',
        emailVerifiedAt: null,
        lockedUntil: null,
        verificationToken: null,
        verificationTokenExpiresAt: null,
      });

      await expect(
        service.completeVerification('user-1', 'email-token'),
      ).rejects.toThrow(UnauthorizedException);
      expect(prisma.user.update).not.toHaveBeenCalled();
      expect(prisma.user.updateMany).not.toHaveBeenCalled();
    });

    it('rolls back when the conditional write affects zero rows (stale token at the write boundary)', async () => {
      // Outside read and in-transaction re-read both pass, but the
      // conditional write matches nothing: a concurrent resend replaced
      // the token between the re-read and the write. The transaction
      // must roll back with a safe error, never activate the account.
      prisma.user.findUnique
        .mockResolvedValueOnce({
          id: 'user-1',
          email: 'user@example.com',
          status: 'PENDING_VERIFICATION',
          emailVerifiedAt: null,
          lockedUntil: null,
          verificationToken: tokenHash,
          verificationTokenExpiresAt: new Date(Date.now() + 86400000),
        })
        .mockResolvedValueOnce({
          status: 'PENDING_VERIFICATION',
          emailVerifiedAt: null,
          lockedUntil: null,
          verificationToken: tokenHash,
          verificationTokenExpiresAt: new Date(Date.now() + 86400000),
        });
      prisma.user.updateMany.mockResolvedValue({ count: 0 });

      await expect(
        service.completeVerification('user-1', 'email-token'),
      ).rejects.toThrow(UnauthorizedException);
      // The write was attempted conditionally and affected zero rows;
      // no unconditional fallback write ever ran.
      expect(prisma.user.update).not.toHaveBeenCalled();
    });

    it('never reactivates an account whose status changed before the write', async () => {
      // Outside read: pending. In-transaction re-read: pending. But the
      // conditional write requires status PENDING_VERIFICATION at the
      // write boundary — an administrative DISABLE between the re-read
      // and the write makes it affect zero rows and roll back.
      prisma.user.findUnique.mockResolvedValue({
        id: 'user-1',
        email: 'user@example.com',
        status: 'PENDING_VERIFICATION',
        emailVerifiedAt: null,
        lockedUntil: null,
      });
      prisma.user.updateMany.mockResolvedValue({ count: 0 });

      await expect(service.completeVerification('user-1')).rejects.toThrow(
        UnauthorizedException,
      );
      expect(prisma.user.update).not.toHaveBeenCalled();
    });

    it('an old token cannot activate the account after a resend replaced it', async () => {
      // The pre-reads pass with the old token's hash, but the write
      // conditions on the same hash — after a resend the row holds a
      // different hash, so the write affects zero rows.
      const oldTokenHash = createHash('sha256')
        .update('old-email-token')
        .digest('hex');
      prisma.user.findUnique.mockResolvedValue({
        id: 'user-1',
        email: 'user@example.com',
        status: 'PENDING_VERIFICATION',
        emailVerifiedAt: null,
        lockedUntil: null,
        verificationToken: oldTokenHash,
        verificationTokenExpiresAt: new Date(Date.now() + 86400000),
      });
      prisma.user.updateMany.mockResolvedValue({ count: 0 });

      await expect(
        service.completeVerification('user-1', 'old-email-token'),
      ).rejects.toThrow(UnauthorizedException);
      expect(prisma.user.update).not.toHaveBeenCalled();
    });
  });

  describe('getVerificationStatus', () => {
    it('returns the verification status for a pending user', async () => {
      prisma.user.findUnique.mockResolvedValue({
        id: 'user-1',
        email: 'user@example.com',
        status: 'PENDING_VERIFICATION',
        emailVerifiedAt: null,
      });

      const result = await service.getVerificationStatus('user-1');

      expect(result).toEqual({
        email: 'user@example.com',
        status: 'PENDING_VERIFICATION',
        isEmailVerified: false,
        emailVerifiedAt: null,
      });
    });

    it('returns the verification status for a verified user', async () => {
      const verifiedAt = new Date();
      prisma.user.findUnique.mockResolvedValue({
        id: 'user-1',
        email: 'user@example.com',
        status: 'ACTIVE',
        emailVerifiedAt: verifiedAt,
      });

      const result = await service.getVerificationStatus('user-1');

      expect(result.isEmailVerified).toBe(true);
      expect(result.status).toBe('ACTIVE');
      expect(result.emailVerifiedAt).toBe(verifiedAt);
    });

    it('rejects an unknown user', async () => {
      prisma.user.findUnique.mockResolvedValue(null);

      await expect(service.getVerificationStatus('missing')).rejects.toThrow(
        UnauthorizedException,
      );
    });
  });

  describe('logout', () => {
    it('delegates revocation to the session service', async () => {
      const sessionService = service['sessionService'];
      const revoke = vi.spyOn(sessionService, 'logout').mockResolvedValue(undefined);
      await service.logout('refresh-token');
      expect(revoke).toHaveBeenCalledWith('refresh-token');
    });

    it('propagates revocation failures so the controller cannot claim success', async () => {
      const sessionService = service['sessionService'];
      vi.spyOn(sessionService, 'logout').mockRejectedValue(new Error('db down'));
      await expect(service.logout('refresh-token')).rejects.toThrow('db down');
    });
  });
});
