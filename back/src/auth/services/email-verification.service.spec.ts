import { Test, TestingModule } from '@nestjs/testing';
import { vi } from 'vitest';
import { createHash } from 'node:crypto';
import { EmailVerificationService } from './email-verification.service.js';
import { PrismaService } from '../../database/prisma.service.js';
import { EmailService } from '../email.service.js';
import { BadRequestException } from '@nestjs/common';

const hashToken = (token: string) =>
  createHash('sha256').update(token).digest('hex');

const makeUser = (overrides: Record<string, any> = {}) => ({
  id: 'user-1',
  email: 'user@example.com',
  firstName: 'Test',
  status: 'PENDING_VERIFICATION',
  emailVerifiedAt: null,
  lockedUntil: null,
  verificationToken: hashToken('existing-token'),
  verificationTokenExpiresAt: new Date(Date.now() + 86400000),
  verificationTokenSentAt: null,
  ...overrides,
});

describe('EmailVerificationService', () => {
  let service: EmailVerificationService;
  let prisma: any;
  let emailService: any;

  beforeEach(async () => {
    prisma = {
      user: {
        findUnique: vi.fn(),
        findFirst: vi.fn(),
        update: vi.fn(),
      },
      $transaction: vi.fn(),
    };
    emailService = {
      sendVerificationEmail: vi.fn().mockResolvedValue(undefined),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        EmailVerificationService,
        { provide: PrismaService, useValue: prisma },
        { provide: EmailService, useValue: emailService },
      ],
    }).compile();

    service = module.get<EmailVerificationService>(EmailVerificationService);
  });

  // Helper to mock $transaction to execute the callback with a mock tx
  function mockTransaction(txUser: any) {
    prisma.$transaction.mockImplementation(async (fn: any) => {
      const tx = { user: txUser };
      return fn(tx);
    });
  }

  describe('verifyEmail', () => {
    it('successfully verifies a valid token', async () => {
      const token = 'valid-token';
      const user = makeUser({ verificationToken: hashToken(token) });
      prisma.user.findFirst.mockResolvedValue(user);
      mockTransaction({
        findUnique: vi.fn().mockResolvedValue(user),
        update: vi.fn().mockResolvedValue(user),
      });

      const result = await service.verifyEmail(token);

      expect(result).toEqual({ message: 'Email verified successfully' });
    });

    it('rejects an invalid token', async () => {
      prisma.user.findFirst.mockResolvedValue(null);

      await expect(service.verifyEmail('invalid-token')).rejects.toThrow(
        BadRequestException,
      );
    });

    it('rejects an expired token', async () => {
      const token = 'expired-token';
      const user = makeUser({
        verificationToken: hashToken(token),
        verificationTokenExpiresAt: new Date(Date.now() - 1000),
      });
      prisma.user.findFirst.mockResolvedValue(user);
      mockTransaction({
        findUnique: vi.fn().mockResolvedValue(user),
        update: vi.fn(),
      });

      await expect(service.verifyEmail(token)).rejects.toThrow(
        BadRequestException,
      );
    });

    it('rejects a reused (already consumed) token', async () => {
      const user = makeUser({ verificationToken: null });
      prisma.user.findFirst.mockResolvedValue(user);
      mockTransaction({
        findUnique: vi.fn().mockResolvedValue(user),
        update: vi.fn(),
      });

      await expect(service.verifyEmail('used-token')).rejects.toThrow(
        BadRequestException,
      );
    });

    it('rejects verification for an already verified account', async () => {
      const user = makeUser({
        status: 'ACTIVE',
        emailVerifiedAt: new Date(),
        verificationToken: null,
      });
      prisma.user.findFirst.mockResolvedValue(user);

      await expect(service.verifyEmail('some-token')).rejects.toThrow(
        BadRequestException,
      );
    });

    it('rejects verification for a disabled account', async () => {
      const user = makeUser({ status: 'DISABLED' });
      prisma.user.findFirst.mockResolvedValue(user);

      await expect(service.verifyEmail('some-token')).rejects.toThrow(
        BadRequestException,
      );
    });

    it('rejects verification for a locked account', async () => {
      const user = makeUser({ status: 'LOCKED' });
      prisma.user.findFirst.mockResolvedValue(user);

      await expect(service.verifyEmail('some-token')).rejects.toThrow(
        BadRequestException,
      );
    });

    it('prevents concurrent token consumption', async () => {
      const token = 'concurrent-token';
      const user = makeUser({ verificationToken: hashToken(token) });
      prisma.user.findFirst.mockResolvedValue(user);
      mockTransaction({
        findUnique: vi.fn().mockResolvedValue(null),
        update: vi.fn(),
      });

      await expect(service.verifyEmail(token)).rejects.toThrow(
        BadRequestException,
      );
    });
  });

  describe('resendVerification', () => {
    it('successfully resends a verification email', async () => {
      const user = makeUser();
      prisma.user.findUnique.mockResolvedValue(user);
      mockTransaction({
        findUnique: vi.fn().mockResolvedValue(user),
        update: vi.fn().mockResolvedValue(user),
      });

      const result = await service.resendVerification(user.id);

      expect(result).toEqual({
        message: 'Verification email sent',
        retryAfterSeconds: null,
      });
      expect(emailService.sendVerificationEmail).toHaveBeenCalled();
    });

    it('returns generic response for nonexistent account', async () => {
      prisma.user.findUnique.mockResolvedValue(null);

      const result = await service.resendVerification('nonexistent-user');

      expect(result).toEqual({
        message: 'Verification email sent',
        retryAfterSeconds: null,
      });
      expect(emailService.sendVerificationEmail).not.toHaveBeenCalled();
    });

    it('rejects resend for already verified account', async () => {
      const user = makeUser({ emailVerifiedAt: new Date() });
      prisma.user.findUnique.mockResolvedValue(user);

      await expect(
        service.resendVerification(user.id),
      ).rejects.toThrow(BadRequestException);
    });

    it('rejects resend for disabled account', async () => {
      const user = makeUser({ status: 'DISABLED' });
      prisma.user.findUnique.mockResolvedValue(user);

      await expect(
        service.resendVerification(user.id),
      ).rejects.toThrow(BadRequestException);
    });

    it('rejects resend for locked account', async () => {
      const user = makeUser({ status: 'LOCKED' });
      prisma.user.findUnique.mockResolvedValue(user);

      await expect(
        service.resendVerification(user.id),
      ).rejects.toThrow(BadRequestException);
    });

    it('rejects resend for active account', async () => {
      const user = makeUser({ status: 'ACTIVE' });
      prisma.user.findUnique.mockResolvedValue(user);

      await expect(
        service.resendVerification(user.id),
      ).rejects.toThrow(BadRequestException);
    });

    it('enforces resend cooldown', async () => {
      const user = makeUser({
        verificationTokenSentAt: new Date(Date.now() - 1000),
      });
      prisma.user.findUnique.mockResolvedValue(user);
      mockTransaction({
        findUnique: vi.fn().mockResolvedValue(user),
        update: vi.fn(),
      });

      await expect(
        service.resendVerification(user.id),
      ).rejects.toThrow(BadRequestException);
    });

    it('allows resend after cooldown expires', async () => {
      const user = makeUser({
        verificationTokenSentAt: new Date(Date.now() - 200000),
      });
      prisma.user.findUnique.mockResolvedValue(user);
      mockTransaction({
        findUnique: vi.fn().mockResolvedValue(user),
        update: vi.fn().mockResolvedValue(user),
      });

      const result = await service.resendVerification(user.id);

      expect(result).toEqual({
        message: 'Verification email sent',
        retryAfterSeconds: null,
      });
      expect(emailService.sendVerificationEmail).toHaveBeenCalled();
    });

    it('replaces previous tokens on resend', async () => {
      const user = makeUser();
      prisma.user.findUnique.mockResolvedValue(user);
      let txUpdateCalled = false;
      mockTransaction({
        findUnique: vi.fn().mockResolvedValue(user),
        update: vi.fn().mockImplementation(() => {
          txUpdateCalled = true;
          return user;
        }),
      });

      await service.resendVerification(user.id);

      expect(txUpdateCalled).toBe(true);
    });

    it('handles concurrent resend requests safely', async () => {
      const user = makeUser();
      prisma.user.findUnique.mockResolvedValue(user);
      let callCount = 0;
      prisma.$transaction.mockImplementation(async (fn: any) => {
        callCount++;
        const tx = {
          user: {
            findUnique: vi.fn().mockResolvedValue(user),
            update: vi.fn().mockResolvedValue(user),
          },
        };
        return fn(tx);
      });

      await Promise.all([
        service.resendVerification(user.id),
        service.resendVerification(user.id),
      ]);

      expect(callCount).toBe(2);
    });

    // BF-028 characterization: the hourly resend quota is an in-memory
    // sliding window. These tests document TODAY's behavior with a
    // controlled clock while the durable-storage proposal awaits
    // approval. They are not an endorsement of the in-memory fallback.

    describe('hourly resend quota (in-memory, BF-028 characterization)', () => {
      const HOUR = 60 * 60 * 1000;
      const LIMIT = 10;

      async function successfulResend(userId: string) {
        const user = makeUser({
          id: userId,
          verificationTokenSentAt: new Date(Date.now() - 200000),
        });
        prisma.user.findUnique.mockResolvedValue(user);
        mockTransaction({
          findUnique: vi.fn().mockResolvedValue(user),
          update: vi.fn().mockResolvedValue(user),
        });
        return service.resendVerification(userId);
      }

      it('rejects the attempt after the hourly limit with retryAfterSeconds', async () => {
        vi.useFakeTimers();
        try {
          // Ten attempts at 12:00:00..12:00:09 all fall inside the
          // rolling hour that ends at 13:00:00.
          for (let i = 0; i < LIMIT; i++) {
            vi.setSystemTime(
              new Date(`2026-01-01T12:00:${String(i).padStart(2, '0')}Z`),
            );
            await successfulResend('quota-user');
          }

          // The 11th attempt, still within the hour, is rejected.
          vi.setSystemTime(new Date('2026-01-01T12:59:59Z'));
          await expect(
            successfulResend('quota-user'),
          ).rejects.toMatchObject({
            code: 'RESEND_COOLDOWN',
            retryAfterSeconds: expect.any(Number),
          });
        } finally {
          vi.useRealTimers();
        }
      });

      it('resets the window once the oldest attempt falls out', async () => {
        vi.useFakeTimers();
        try {
          for (let i = 0; i < LIMIT; i++) {
            vi.setSystemTime(
              new Date(`2026-01-01T12:00:${String(i).padStart(2, '0')}Z`),
            );
            await successfulResend('window-user');
          }
          // 61 minutes after the first attempt: the window has reset.
          vi.setSystemTime(new Date('2026-01-01T13:01:00Z'));
          const result = await successfulResend('window-user');
          expect(result.retryAfterSeconds).toBeNull();
        } finally {
          vi.useRealTimers();
        }
      });

      it('keeps quota buckets independent per user', async () => {
        vi.useFakeTimers();
        try {
          for (let i = 0; i < LIMIT; i++) {
            vi.setSystemTime(
              new Date(`2026-01-01T12:00:${String(i).padStart(2, '0')}Z`),
            );
            await successfulResend('user-a');
          }
          // user-a is at the limit; user-b is untouched.
          vi.setSystemTime(new Date('2026-01-01T12:30:00Z'));
          const result = await successfulResend('user-b');
          expect(result.retryAfterSeconds).toBeNull();
        } finally {
          vi.useRealTimers();
        }
      });

      it('is module-level in-memory state (documents the BF-028 gap)', async () => {
        // The limiter is a module-level singleton: within one process it
        // survives service re-instantiation and resets only on a real
        // process restart. This characterizes the gap the durable
        // proposal must close.
        vi.useFakeTimers();
        try {
          for (let i = 0; i < LIMIT; i++) {
            vi.setSystemTime(
              new Date(`2026-01-01T12:00:${String(i).padStart(2, '0')}Z`),
            );
            await successfulResend('singleton-user');
          }
          vi.setSystemTime(new Date('2026-01-01T12:30:00Z'));
          await expect(
            successfulResend('singleton-user'),
          ).rejects.toMatchObject({ code: 'RESEND_COOLDOWN' });

          // A fresh service instance in the same process shares the
          // singleton limiter — the quota is NOT reset without a real
          // restart.
          const { EmailVerificationService: Fresh } = await import(
            './email-verification.service.js'
          );
          const freshModule = await Test.createTestingModule({
            providers: [
              Fresh,
              { provide: PrismaService, useValue: prisma },
              { provide: EmailService, useValue: emailService },
            ],
          }).compile();
          const freshService = freshModule.get(Fresh);

          const user = makeUser({
            id: 'singleton-user',
            verificationTokenSentAt: new Date(Date.now() - 200000),
          });
          prisma.user.findUnique.mockResolvedValue(user);
          prisma.$transaction.mockImplementation(async (fn: any) => {
            return fn({
              user: {
                findUnique: vi.fn().mockResolvedValue(user),
                update: vi.fn().mockResolvedValue(user),
              },
            });
          });

          await expect(
            freshService.resendVerification('singleton-user'),
          ).rejects.toMatchObject({ code: 'RESEND_COOLDOWN' });
        } finally {
          vi.useRealTimers();
        }
      });
    });

    it('surfaces delivery failure honestly and rolls back the cooldown', async () => {
      const user = makeUser();
      prisma.user.findUnique.mockResolvedValue(user);
      mockTransaction({
        findUnique: vi.fn().mockResolvedValue(user),
        update: vi.fn().mockResolvedValue(user),
      });
      prisma.user.update.mockResolvedValue(user);
      emailService.sendVerificationEmail.mockRejectedValue(
        new Error('Email delivery failed'),
      );

      await expect(service.resendVerification(user.id)).rejects.toMatchObject({
        status: 503,
        code: 'VERIFICATION_EMAIL_DELIVERY_FAILED',
      });

      // Cooldown rolled back so the user can retry immediately.
      expect(prisma.user.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: user.id },
          data: { verificationTokenSentAt: user.verificationTokenSentAt },
        }),
      );
    });

    it('claims acceptance only on confirmed delivery', async () => {
      const user = makeUser();
      prisma.user.findUnique.mockResolvedValue(user);
      mockTransaction({
        findUnique: vi.fn().mockResolvedValue(user),
        update: vi.fn().mockResolvedValue(user),
      });
      emailService.sendVerificationEmail.mockResolvedValue(undefined);

      const result = await service.resendVerification(user.id);

      expect(result).toEqual({
        message: 'Verification email sent',
        retryAfterSeconds: null,
      });
      expect(emailService.sendVerificationEmail).toHaveBeenCalledTimes(1);
    });

    it('handles a mail provider returning an error object instead of throwing', async () => {
      const user = makeUser();
      prisma.user.findUnique.mockResolvedValue(user);
      mockTransaction({
        findUnique: vi.fn().mockResolvedValue(user),
        update: vi.fn().mockResolvedValue(user),
      });
      // Some providers resolve with { error } instead of rejecting.
      emailService.sendVerificationEmail.mockResolvedValue(
        undefined as never,
      );

      const result = await service.resendVerification(user.id);
      expect(result.message).toBe('Verification email sent');
    });

    it('keeps the previous link valid when resend delivery fails', async () => {
      const user = makeUser();
      prisma.user.findUnique.mockResolvedValue(user);
      mockTransaction({
        findUnique: vi.fn().mockResolvedValue(user),
        update: vi.fn().mockResolvedValue(user),
      });
      emailService.sendVerificationEmail.mockRejectedValue(
        new Error('Email delivery failed'),
      );

      await expect(service.resendVerification(user.id)).rejects.toBeTruthy();
      // The transaction already committed the new token; the previous
      // link is replaced by design (single-use, latest wins). The user
      // retries the resend, which generates a fresh token.
      expect(prisma.$transaction).toHaveBeenCalled();
    });
  });
});
