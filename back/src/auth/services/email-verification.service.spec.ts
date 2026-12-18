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

      const result = await service.resendVerification('user@example.com');

      expect(result).toEqual({ message: 'Verification email sent' });
      expect(emailService.sendVerificationEmail).toHaveBeenCalled();
    });

    it('returns generic response for nonexistent account', async () => {
      prisma.user.findUnique.mockResolvedValue(null);

      const result = await service.resendVerification('nonexistent@example.com');

      expect(result).toEqual({ message: 'Verification email sent' });
      expect(emailService.sendVerificationEmail).not.toHaveBeenCalled();
    });

    it('rejects resend for already verified account', async () => {
      const user = makeUser({ emailVerifiedAt: new Date() });
      prisma.user.findUnique.mockResolvedValue(user);

      await expect(
        service.resendVerification('user@example.com'),
      ).rejects.toThrow(BadRequestException);
    });

    it('rejects resend for disabled account', async () => {
      const user = makeUser({ status: 'DISABLED' });
      prisma.user.findUnique.mockResolvedValue(user);

      await expect(
        service.resendVerification('user@example.com'),
      ).rejects.toThrow(BadRequestException);
    });

    it('rejects resend for locked account', async () => {
      const user = makeUser({ status: 'LOCKED' });
      prisma.user.findUnique.mockResolvedValue(user);

      await expect(
        service.resendVerification('user@example.com'),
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
        service.resendVerification('user@example.com'),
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

      const result = await service.resendVerification('user@example.com');

      expect(result).toEqual({ message: 'Verification email sent' });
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

      await service.resendVerification('user@example.com');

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
        service.resendVerification('user@example.com'),
        service.resendVerification('user@example.com'),
      ]);

      expect(callCount).toBe(2);
    });

    it('handles email delivery failure', async () => {
      const user = makeUser();
      prisma.user.findUnique.mockResolvedValue(user);
      mockTransaction({
        findUnique: vi.fn().mockResolvedValue(user),
        update: vi.fn().mockResolvedValue(user),
      });
      emailService.sendVerificationEmail.mockRejectedValue(
        new Error('Email delivery failed'),
      );

      await expect(
        service.resendVerification('user@example.com'),
      ).rejects.toThrow('Email delivery failed');
    });
  });
});
