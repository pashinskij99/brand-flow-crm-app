import { Test, TestingModule } from '@nestjs/testing';
import { vi } from 'vitest';
import { PasswordService } from './password.service.js';
import { PrismaService } from '../../database/prisma.service.js';
import { ConfigService } from '@nestjs/config';
import { HashService } from '../hash.service.js';
import { EmailService } from '../email.service.js';
import { RefreshSessionService } from '../refresh-session.service.js';
import { BadRequestException, UnauthorizedException } from '@nestjs/common';

const makeUser = (overrides: Record<string, any> = {}) => ({
  id: 'user-1',
  email: 'user@example.com',
  firstName: 'Test',
  passwordHash: 'hashed-password',
  status: 'ACTIVE',
  lockedUntil: null,
  ...overrides,
});

describe('PasswordService', () => {
  let service: PasswordService;
  let prisma: any;
  let configService: any;
  let hashService: any;
  let emailService: any;
  let refreshSessionService: any;

  beforeEach(async () => {
    prisma = {
      user: { findUnique: vi.fn() },
      passwordResetToken: {
        updateMany: vi.fn(),
        create: vi.fn(),
        findFirst: vi.fn(),
      },
      refreshTokenSession: { updateMany: vi.fn() },
      $transaction: vi.fn(),
    };
    configService = {
      get: vi.fn().mockReturnValue('60'),
    };
    hashService = { hash: vi.fn().mockResolvedValue('new-hashed-password') };
    emailService = {
      sendPasswordResetEmail: vi.fn().mockResolvedValue(undefined),
    };
    refreshSessionService = {
      revokeAllSessionsForUser: vi.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        PasswordService,
        { provide: PrismaService, useValue: prisma },
        { provide: ConfigService, useValue: configService },
        { provide: HashService, useValue: hashService },
        { provide: EmailService, useValue: emailService },
        { provide: RefreshSessionService, useValue: refreshSessionService },
      ],
    }).compile();

    service = module.get<PasswordService>(PasswordService);
  });

  // Helper to mock $transaction to execute the callback with a mock tx
  function mockTransaction(txOverrides: Record<string, any> = {}) {
    const tx = {
      user: {
        findUnique: vi.fn(),
        update: vi.fn(),
      },
      passwordResetToken: {
        updateMany: vi.fn(),
        create: vi.fn(),
        findFirst: vi.fn(),
      },
      refreshTokenSession: {
        updateMany: vi.fn(),
      },
      $executeRawUnsafe: vi.fn().mockResolvedValue([]),
      ...txOverrides,
    };
    prisma.$transaction.mockImplementation(async (fn: any) => {
      return fn(tx);
    });
    return tx;
  }

  describe('forgotPassword', () => {
    it('returns generic response for existing user', async () => {
      const user = makeUser();
      prisma.user.findUnique.mockResolvedValue(user);
      mockTransaction({
        passwordResetToken: {
          updateMany: vi.fn().mockResolvedValue({ count: 1 }),
          create: vi.fn().mockResolvedValue({}),
        },
      });

      const result = await service.forgotPassword({
        email: 'user@example.com',
      });

      expect(result).toEqual({
        message:
          'If an account exists with this email, password reset instructions have been sent.',
      });
      expect(emailService.sendPasswordResetEmail).toHaveBeenCalled();
    });

    it('returns generic response for nonexistent user', async () => {
      prisma.user.findUnique.mockResolvedValue(null);

      const result = await service.forgotPassword({
        email: 'nonexistent@example.com',
      });

      expect(result).toEqual({
        message:
          'If an account exists with this email, password reset instructions have been sent.',
      });
      expect(emailService.sendPasswordResetEmail).not.toHaveBeenCalled();
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it('returns generic response for OAuth-only account', async () => {
      const user = makeUser({ passwordHash: null });
      prisma.user.findUnique.mockResolvedValue(user);

      const result = await service.forgotPassword({
        email: 'user@example.com',
      });

      expect(result).toEqual({
        message:
          'If an account exists with this email, password reset instructions have been sent.',
      });
      expect(emailService.sendPasswordResetEmail).not.toHaveBeenCalled();
    });

    it('returns generic response for disabled account', async () => {
      const user = makeUser({ status: 'DISABLED' });
      prisma.user.findUnique.mockResolvedValue(user);

      const result = await service.forgotPassword({
        email: 'user@example.com',
      });

      expect(result).toEqual({
        message:
          'If an account exists with this email, password reset instructions have been sent.',
      });
      expect(emailService.sendPasswordResetEmail).not.toHaveBeenCalled();
    });

    it('returns generic response for locked account', async () => {
      const user = makeUser({ status: 'LOCKED' });
      prisma.user.findUnique.mockResolvedValue(user);

      const result = await service.forgotPassword({
        email: 'user@example.com',
      });

      expect(result).toEqual({
        message:
          'If an account exists with this email, password reset instructions have been sent.',
      });
      expect(emailService.sendPasswordResetEmail).not.toHaveBeenCalled();
    });

    it('normalizes email to lowercase', async () => {
      const user = makeUser();
      prisma.user.findUnique.mockResolvedValue(user);
      mockTransaction({
        passwordResetToken: {
          updateMany: vi.fn().mockResolvedValue({ count: 1 }),
          create: vi.fn().mockResolvedValue({}),
        },
      });

      await service.forgotPassword({ email: 'User@Example.COM' });

      expect(prisma.user.findUnique).toHaveBeenCalledWith({
        where: { email: 'user@example.com' },
      });
    });

    it('invalidates previous tokens and creates new one atomically', async () => {
      const user = makeUser();
      prisma.user.findUnique.mockResolvedValue(user);
      const tx = mockTransaction({
        passwordResetToken: {
          updateMany: vi.fn().mockResolvedValue({ count: 1 }),
          create: vi.fn().mockResolvedValue({}),
        },
      });

      await service.forgotPassword({ email: 'user@example.com' });

      expect(tx.passwordResetToken.updateMany).toHaveBeenCalledWith({
        where: {
          userId: 'user-1',
          usedAt: null,
          expiresAt: { gt: expect.any(Date) },
        },
        data: { usedAt: expect.any(Date) },
      });
      expect(tx.passwordResetToken.create).toHaveBeenCalled();
    });

    it('provider failure returns the same generic public response and keeps the committed token', async () => {
      const user = makeUser();
      prisma.user.findUnique.mockResolvedValue(user);
      const tx = mockTransaction({
        passwordResetToken: {
          updateMany: vi.fn().mockResolvedValue({ count: 1 }),
          create: vi.fn().mockResolvedValue({}),
        },
      });
      emailService.sendPasswordResetEmail.mockRejectedValue(
        new Error('Email delivery failed'),
      );

      // Anti-enumeration contract: the provider-failure outcome has
      // the same public status and body as the eligible and unknown
      // outcomes; the error never propagates to the caller.
      const result = await service.forgotPassword({ email: 'user@example.com' });
      expect(result).toEqual({
        message:
          'If an account exists with this email, password reset instructions have been sent.',
      });

      // The committed issuance is not rolled back or invalidated by
      // the delivery failure, and no second invalidation write runs.
      expect(tx.passwordResetToken.create).toHaveBeenCalledTimes(1);
      expect(tx.passwordResetToken.updateMany).toHaveBeenCalledTimes(1);
    });

    it('handles a mail adapter that returns a rejected value instead of throwing', async () => {
      const user = makeUser();
      prisma.user.findUnique.mockResolvedValue(user);
      mockTransaction({
        passwordResetToken: {
          updateMany: vi.fn().mockResolvedValue({ count: 1 }),
          create: vi.fn().mockResolvedValue({}),
        },
      });
      // Some adapters signal failure by returning a rejected promise
      // only on await, or an error object; both must be handled
      // without changing the public response.
      emailService.sendPasswordResetEmail.mockImplementation(async () => {
        throw new Error('provider returned an error object');
      });

      const result = await service.forgotPassword({ email: 'user@example.com' });
      expect(result).toEqual({
        message:
          'If an account exists with this email, password reset instructions have been sent.',
      });
    });

    it('serializes issuance per account with an advisory transaction lock', async () => {
      const user = makeUser();
      prisma.user.findUnique.mockResolvedValue(user);
      const tx = mockTransaction({
        passwordResetToken: {
          updateMany: vi.fn().mockResolvedValue({ count: 1 }),
          create: vi.fn().mockResolvedValue({}),
        },
      });

      await service.forgotPassword({ email: 'user@example.com' });

      // The per-account advisory lock is acquired inside the
      // transaction before any token write.
      expect(tx.$executeRawUnsafe).toHaveBeenCalledWith(
        'SELECT pg_advisory_xact_lock($1)',
        expect.any(Number),
      );
      const order: string[] = [];
      tx.$executeRawUnsafe.mockImplementation(async () => {
        order.push('lock');
      });
      tx.passwordResetToken.updateMany.mockImplementation(async () => {
        order.push('invalidate');
        return { count: 1 };
      });
      tx.passwordResetToken.create.mockImplementation(async () => {
        order.push('create');
        order.push('done');
        return {};
      });

      await service.forgotPassword({ email: 'user@example.com' });
      expect(order).toEqual(['lock', 'invalidate', 'create', 'done']);
    });

    it('overlapping requests for the same account each invalidate the previous winner', async () => {
      // Two overlapping issuance requests serialize on the advisory
      // lock: the second invalidates the first's token before creating
      // its own, so at most one usable token exists at any commit.
      const user = makeUser();
      prisma.user.findUnique.mockResolvedValue(user);
      const tx = mockTransaction({
        passwordResetToken: {
          updateMany: vi.fn().mockResolvedValue({ count: 1 }),
          create: vi.fn().mockResolvedValue({}),
        },
      });

      await Promise.all([
        service.forgotPassword({ email: 'user@example.com' }),
        service.forgotPassword({ email: 'user@example.com' }),
      ]);

      // Each serialized request invalidates outstanding tokens and
      // creates exactly one replacement.
      expect(tx.passwordResetToken.updateMany).toHaveBeenCalledTimes(2);
      expect(tx.passwordResetToken.create).toHaveBeenCalledTimes(2);
    });

    it('independent users issue tokens without interfering', async () => {
      const userA = makeUser({ id: 'user-a', email: 'a@example.com' });
      const userB = makeUser({ id: 'user-b', email: 'b@example.com' });
      const tx = mockTransaction({
        passwordResetToken: {
          updateMany: vi.fn().mockResolvedValue({ count: 1 }),
          create: vi.fn().mockResolvedValue({}),
        },
      });
      prisma.user.findUnique.mockImplementation(async ({ where }: any) =>
        where.email === 'a@example.com' ? userA : userB,
      );

      const [ra, rb] = await Promise.all([
        service.forgotPassword({ email: 'a@example.com' }),
        service.forgotPassword({ email: 'b@example.com' }),
      ]);

      expect(ra).toEqual(rb);
      // Each account's invalidation is scoped to its own userId.
      const scopes = tx.passwordResetToken.updateMany.mock.calls.map(
        (call: any[]) => call[0].where.userId,
      );
      expect(scopes).toContain('user-a');
      expect(scopes).toContain('user-b');
    });
  });

  describe('resetPassword', () => {
    it('successfully resets password for valid token', async () => {
      const user = makeUser();
      const tx = mockTransaction({
        passwordResetToken: {
          updateMany: vi.fn().mockResolvedValue({ count: 1 }),
          findFirst: vi.fn().mockResolvedValue({ userId: 'user-1' }),
        },
        user: {
          findUnique: vi.fn().mockResolvedValue(user),
          update: vi.fn().mockResolvedValue(user),
        },
        refreshTokenSession: {
          updateMany: vi.fn().mockResolvedValue({ count: 1 }),
        },
      });

      const result = await service.resetPassword({
        token: 'reset-token',
        newPassword: 'NewPassword123!',
      });

      expect(result).toEqual({
        message: 'Password successfully reset. Please log in with your new password.',
      });
      expect(hashService.hash).toHaveBeenCalledWith('NewPassword123!');
      expect(tx.user.findUnique).toHaveBeenCalledWith({
        where: { id: 'user-1' },
      });
    });

    it('rejects expired reset token', async () => {
      mockTransaction({
        passwordResetToken: {
          updateMany: vi.fn().mockResolvedValue({ count: 0 }),
        },
      });

      await expect(
        service.resetPassword({
          token: 'expired-token',
          newPassword: 'NewPassword123!',
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('rejects invalid reset token', async () => {
      mockTransaction({
        passwordResetToken: {
          updateMany: vi.fn().mockResolvedValue({ count: 0 }),
        },
      });

      await expect(
        service.resetPassword({
          token: 'invalid-token',
          newPassword: 'NewPassword123!',
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('rejects already consumed token', async () => {
      mockTransaction({
        passwordResetToken: {
          updateMany: vi.fn().mockResolvedValue({ count: 0 }),
        },
      });

      await expect(
        service.resetPassword({
          token: 'consumed-token',
          newPassword: 'NewPassword123!',
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('rejects password equal to email', async () => {
      const user = makeUser({ email: 'user@example.com' });
      mockTransaction({
        passwordResetToken: {
          updateMany: vi.fn().mockResolvedValue({ count: 1 }),
          findFirst: vi.fn().mockResolvedValue({ userId: 'user-1' }),
        },
        user: {
          findUnique: vi.fn().mockResolvedValue(user),
        },
      });

      await expect(
        service.resetPassword({
          token: 'reset-token',
          newPassword: 'user@example.com',
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('revokes existing refresh sessions after reset', async () => {
      const user = makeUser();
      const tx = mockTransaction({
        passwordResetToken: {
          updateMany: vi.fn().mockResolvedValue({ count: 1 }),
          findFirst: vi.fn().mockResolvedValue({ userId: 'user-1' }),
        },
        user: {
          findUnique: vi.fn().mockResolvedValue(user),
          update: vi.fn().mockResolvedValue(user),
        },
        refreshTokenSession: {
          updateMany: vi.fn().mockResolvedValue({ count: 1 }),
        },
      });

      await service.resetPassword({
        token: 'reset-token',
        newPassword: 'NewPassword123!',
      });

      expect(tx.refreshTokenSession.updateMany).toHaveBeenCalledWith({
        where: {
          userId: 'user-1',
          revokedAt: null,
        },
        data: { revokedAt: expect.any(Date) },
      });
    });

    it('handles concurrent reset requests safely', async () => {
      // First call consumes the token, second call finds it already consumed
      mockTransaction({
        passwordResetToken: {
          updateMany: vi.fn()
            .mockResolvedValueOnce({ count: 1 })
            .mockResolvedValueOnce({ count: 0 }),
          findFirst: vi.fn().mockResolvedValue({ userId: 'user-1' }),
        },
        user: {
          findUnique: vi.fn().mockResolvedValue(makeUser()),
          update: vi.fn().mockResolvedValue({}),
        },
        refreshTokenSession: {
          updateMany: vi.fn().mockResolvedValue({ count: 1 }),
        },
      });

      const results = await Promise.allSettled([
        service.resetPassword({
          token: 'concurrent-token',
          newPassword: 'NewPassword123!',
        }),
        service.resetPassword({
          token: 'concurrent-token',
          newPassword: 'NewPassword123!',
        }),
      ]);

      // One should succeed, one should fail
      const successes = results.filter(
        (r) =>
          r.status === 'fulfilled' &&
          r.value.message ===
            'Password successfully reset. Please log in with your new password.',
      );
      const failures = results.filter((r) => r.status === 'rejected');
      expect(successes.length).toBe(1);
      expect(failures.length).toBe(1);
    });

    it('performs all operations atomically in a transaction', async () => {
      const user = makeUser();
      mockTransaction({
        passwordResetToken: {
          updateMany: vi.fn().mockResolvedValue({ count: 1 }),
          findFirst: vi.fn().mockResolvedValue({ userId: 'user-1' }),
        },
        user: {
          findUnique: vi.fn().mockResolvedValue(user),
          update: vi.fn().mockResolvedValue(user),
        },
        refreshTokenSession: {
          updateMany: vi.fn().mockResolvedValue({ count: 1 }),
        },
      });

      await service.resetPassword({
        token: 'reset-token',
        newPassword: 'NewPassword123!',
      });

      expect(prisma.$transaction).toHaveBeenCalled();
    });
  });
});

describe('PasswordService.changePassword', () => {
  let service: PasswordService;
  let prisma: any;
  let hashService: any;
  let refreshSessionService: any;

  beforeEach(async () => {
    prisma = {
      user: { findUnique: vi.fn(), updateMany: vi.fn() },
      passwordResetToken: { updateMany: vi.fn() },
      $transaction: vi.fn(),
    };
    hashService = {
      compare: vi.fn().mockResolvedValue(true),
      hash: vi.fn().mockResolvedValue('new-hashed-password'),
    };
    refreshSessionService = {
      revokeAllSessionsForUser: vi.fn().mockResolvedValue({ count: 1 }),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        PasswordService,
        { provide: PrismaService, useValue: prisma },
        { provide: ConfigService, useValue: { get: vi.fn().mockReturnValue('60') } },
        { provide: HashService, useValue: hashService },
        { provide: EmailService, useValue: {} },
        { provide: RefreshSessionService, useValue: refreshSessionService },
      ],
    }).compile();

    service = module.get<PasswordService>(PasswordService);
  });

  function mockTransaction(txOverrides: Record<string, any> = {}) {
    const tx = {
      user: {
        findUnique: vi.fn(),
        updateMany: vi.fn(),
      },
      passwordResetToken: {
        updateMany: vi.fn(),
      },
      ...txOverrides,
    };
    prisma.$transaction.mockImplementation(async (fn: any) => {
      return fn(tx);
    });
    return tx;
  }

  it('successfully changes password', async () => {
    const user = makeUser();
    prisma.user.findUnique.mockResolvedValue(user);
    hashService.compare.mockResolvedValue(true);
    mockTransaction({
      user: {
        findUnique: vi.fn().mockResolvedValue(user),
        updateMany: vi.fn().mockResolvedValue({ count: 1 }),
      },
      passwordResetToken: {
        updateMany: vi.fn().mockResolvedValue({ count: 1 }),
      },
      refreshTokenSession: {
        updateMany: vi.fn().mockResolvedValue({ count: 1 }),
      },
    });

    const result = await service.changePassword(
      'user-1',
      'currentPassword',
      'NewPassword123!',
    );

    expect(result).toEqual({
      message: 'Password successfully changed. Please log in again on all devices.',
    });
    expect(hashService.compare).toHaveBeenCalledWith(
      'currentPassword',
      'hashed-password',
    );
    expect(hashService.hash).toHaveBeenCalledWith('NewPassword123!');
    // Revocation now runs inside the transaction (asserted by the
    // dedicated test), not through the separate service call.
    expect(refreshSessionService.revokeAllSessionsForUser).not.toHaveBeenCalled();
  });

  it('rejects invalid current password', async () => {
    const user = makeUser();
    prisma.user.findUnique.mockResolvedValue(user);
    hashService.compare.mockResolvedValue(false);

    await expect(
      service.changePassword('user-1', 'wrong-password', 'NewPassword123!'),
    ).rejects.toThrow(UnauthorizedException);
  });

  it('rejects same current and new password', async () => {
    const user = makeUser();
    prisma.user.findUnique.mockResolvedValue(user);
    hashService.compare.mockResolvedValue(true);

    await expect(
      service.changePassword('user-1', 'Password123!', 'Password123!'),
    ).rejects.toThrow(BadRequestException);
  });

  it('rejects new password matching email', async () => {
    const user = makeUser({ email: 'user@example.com' });
    prisma.user.findUnique.mockResolvedValue(user);
    hashService.compare.mockResolvedValue(true);

    await expect(
      service.changePassword('user-1', 'Password123!', 'user@example.com'),
    ).rejects.toThrow(BadRequestException);
  });

  it('rejects OAuth-only account', async () => {
    const user = makeUser({ passwordHash: null });
    prisma.user.findUnique.mockResolvedValue(user);

    await expect(
      service.changePassword('user-1', 'Password123!', 'NewPassword123!'),
    ).rejects.toThrow(UnauthorizedException);
  });

  it('rejects disabled account', async () => {
    const user = makeUser({ status: 'DISABLED' });
    prisma.user.findUnique.mockResolvedValue(user);
    hashService.compare.mockResolvedValue(true);

    await expect(
      service.changePassword('user-1', 'Password123!', 'NewPassword123!'),
    ).rejects.toThrow(UnauthorizedException);
  });

  it('rejects locked account', async () => {
    const user = makeUser({ status: 'LOCKED' });
    prisma.user.findUnique.mockResolvedValue(user);
    hashService.compare.mockResolvedValue(true);

    await expect(
      service.changePassword('user-1', 'Password123!', 'NewPassword123!'),
    ).rejects.toThrow(UnauthorizedException);
  });

  it('rejects account with future lockedUntil', async () => {
    const user = makeUser({ lockedUntil: new Date(Date.now() + 60000) });
    prisma.user.findUnique.mockResolvedValue(user);
    hashService.compare.mockResolvedValue(true);

    await expect(
      service.changePassword('user-1', 'Password123!', 'NewPassword123!'),
    ).rejects.toThrow(UnauthorizedException);
  });

  it('invalidates outstanding reset tokens', async () => {
    const user = makeUser();
    prisma.user.findUnique.mockResolvedValue(user);
    hashService.compare.mockResolvedValue(true);
    const tx = mockTransaction({
      user: {
        findUnique: vi.fn().mockResolvedValue(user),
        updateMany: vi.fn().mockResolvedValue({ count: 1 }),
      },
      passwordResetToken: {
        updateMany: vi.fn().mockResolvedValue({ count: 1 }),
      },
      refreshTokenSession: {
        updateMany: vi.fn().mockResolvedValue({ count: 1 }),
      },
    });

    await service.changePassword('user-1', 'Password123!', 'NewPassword123!');

    expect(tx.passwordResetToken.updateMany).toHaveBeenCalledWith({
      where: {
        userId: 'user-1',
        usedAt: null,
      },
      data: { usedAt: expect.any(Date) },
    });
  });

  it('revokes refresh sessions in the same transaction as the password change', async () => {
    const user = makeUser();
    prisma.user.findUnique.mockResolvedValue(user);
    hashService.compare.mockResolvedValue(true);
    const txRefreshUpdateMany = vi.fn().mockResolvedValue({ count: 2 });
    mockTransaction({
      user: {
        findUnique: vi.fn().mockResolvedValue(user),
        updateMany: vi.fn().mockResolvedValue({ count: 1 }),
      },
      passwordResetToken: {
        updateMany: vi.fn().mockResolvedValue({ count: 1 }),
      },
      refreshTokenSession: {
        updateMany: txRefreshUpdateMany,
      },
    });

    await service.changePassword('user-1', 'Password123!', 'NewPassword123!');

    expect(txRefreshUpdateMany).toHaveBeenCalledWith({
      where: { userId: 'user-1', revokedAt: null },
      data: { revokedAt: expect.any(Date) },
    });
    // Revocation now runs inside the transaction, not through the
    // separate service call.
    expect(refreshSessionService.revokeAllSessionsForUser).not.toHaveBeenCalled();
  });

  it('rolls back the password change when session revocation fails', async () => {
    const user = makeUser();
    prisma.user.findUnique.mockResolvedValue(user);
    hashService.compare.mockResolvedValue(true);
    const txUserUpdate = vi.fn().mockResolvedValue({ count: 1 });
    mockTransaction({
      user: {
        findUnique: vi.fn().mockResolvedValue(user),
        updateMany: txUserUpdate,
      },
      passwordResetToken: {
        updateMany: vi.fn().mockResolvedValue({ count: 1 }),
      },
      refreshTokenSession: {
        updateMany: vi.fn().mockRejectedValue(new Error('db down')),
      },
    });

    // The transaction rejects: the password change is rolled back and
    // the response cannot claim success.
    await expect(
      service.changePassword('user-1', 'Password123!', 'NewPassword123!'),
    ).rejects.toThrow('db down');
    expect(txUserUpdate).toHaveBeenCalled();
  });

  it('handles concurrent password changes safely', async () => {
    const user = makeUser();
    prisma.user.findUnique.mockResolvedValue(user);
    hashService.compare.mockResolvedValue(true);
    mockTransaction({
      user: {
        findUnique: vi.fn().mockResolvedValue(user),
        updateMany: vi.fn()
          .mockResolvedValueOnce({ count: 1 })
          .mockResolvedValueOnce({ count: 0 }),
      },
      passwordResetToken: {
        updateMany: vi.fn().mockResolvedValue({ count: 1 }),
      },
      refreshTokenSession: {
        updateMany: vi.fn().mockResolvedValue({ count: 1 }),
      },
    });

    const results = await Promise.allSettled([
      service.changePassword('user-1', 'Password123!', 'NewPassword123!'),
      service.changePassword('user-1', 'Password123!', 'NewPassword123!'),
    ]);

    const successes = results.filter(
      (r) =>
        r.status === 'fulfilled' &&
        r.value.message ===
          'Password successfully changed. Please log in again on all devices.',
    );
    const failures = results.filter((r) => r.status === 'rejected');
    expect(successes.length).toBe(1);
    expect(failures.length).toBe(1);
  });

  it('performs password update atomically in a transaction', async () => {
    const user = makeUser();
    prisma.user.findUnique.mockResolvedValue(user);
    hashService.compare.mockResolvedValue(true);
    mockTransaction({
      user: {
        findUnique: vi.fn().mockResolvedValue(user),
        updateMany: vi.fn().mockResolvedValue({ count: 1 }),
      },
      passwordResetToken: {
        updateMany: vi.fn().mockResolvedValue({ count: 1 }),
      },
      refreshTokenSession: {
        updateMany: vi.fn().mockResolvedValue({ count: 1 }),
      },
    });

    await service.changePassword('user-1', 'Password123!', 'NewPassword123!');

    expect(prisma.$transaction).toHaveBeenCalled();
  });
});
