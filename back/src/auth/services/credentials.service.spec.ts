import { Test, TestingModule } from '@nestjs/testing';
import { vi } from 'vitest';
import { CredentialsService } from './credentials.service.js';
import { PrismaService } from '../../database/prisma.service.js';
import { HashService } from '../hash.service.js';

const makeUser = (overrides: Record<string, any> = {}) => ({
  id: 'user-1',
  email: 'user@example.com',
  status: 'ACTIVE',
  emailVerifiedAt: new Date(),
  lockedUntil: null,
  failedLoginAttempts: 0,
  passwordHash: 'hashed-password',
  memberships: [{ role: 'OWNER' }],
  ...overrides,
});

describe('CredentialsService', () => {
  let service: CredentialsService;
  let prisma: any;
  let hashService: any;

  beforeEach(async () => {
    prisma = {
      user: {
        findUnique: vi.fn(),
        update: vi.fn(),
        updateMany: vi.fn().mockResolvedValue({ count: 1 }),
      },
    };
    hashService = {
      compare: vi.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        CredentialsService,
        { provide: PrismaService, useValue: prisma },
        { provide: HashService, useValue: hashService },
      ],
    }).compile();

    service = module.get<CredentialsService>(CredentialsService);
  });

  describe('validateCredentials', () => {
    it('returns the user on successful credential validation', async () => {
      const user = makeUser();
      prisma.user.findUnique.mockResolvedValue(user);
      hashService.compare.mockResolvedValue(true);

      const result = await service.validateCredentials(
        'user@example.com',
        'password',
      );

      expect(prisma.user.findUnique).toHaveBeenCalledWith({
        where: { email: 'user@example.com' },
        select: {
          id: true,
          email: true,
          status: true,
          emailVerifiedAt: true,
          lockedUntil: true,
          failedLoginAttempts: true,
          passwordHash: true,
          memberships: { select: { role: true, brandId: true } },
        },
      });
      expect(hashService.compare).toHaveBeenCalledWith(
        'password',
        'hashed-password',
      );
      expect(result).toEqual(user);
      // The reset only clears an absent or already-expired lock.
      expect(prisma.user.updateMany).toHaveBeenCalledWith({
        where: {
          id: 'user-1',
          OR: [
            { lockedUntil: null },
            { lockedUntil: { lte: expect.any(Date) } },
          ],
        },
        data: {
          failedLoginAttempts: 0,
          lockedUntil: null,
        },
      });
    });

    it('returns the user with zero memberships on successful validation', async () => {
      const user = makeUser({ memberships: [] });
      prisma.user.findUnique.mockResolvedValue(user);
      hashService.compare.mockResolvedValue(true);

      const result = await service.validateCredentials(
        'user@example.com',
        'password',
      );

      expect(result).toEqual(user);
      expect(result?.memberships).toEqual([]);
    });

    it('returns null for a nonexistent account', async () => {
      prisma.user.findUnique.mockResolvedValue(null);

      const result = await service.validateCredentials(
        'nonexistent@example.com',
        'password',
      );

      expect(result).toBeNull();
      expect(hashService.compare).not.toHaveBeenCalled();
    });

    it('returns null for an invalid password', async () => {
      const user = makeUser({ failedLoginAttempts: 2 });
      prisma.user.findUnique.mockResolvedValue(user);
      hashService.compare.mockResolvedValue(false);

      const result = await service.validateCredentials(
        'user@example.com',
        'wrong-password',
      );

      expect(result).toBeNull();
      // The counter is incremented atomically by the database, never
      // from the stale in-memory read.
      expect(prisma.user.updateMany).toHaveBeenCalledWith({
        where: { id: 'user-1' },
        data: { failedLoginAttempts: { increment: 1 } },
      });
    });

    it('locks the account after maximum failed attempts', async () => {
      const user = makeUser({ failedLoginAttempts: 4 });
      // Initial read: the account; committed counter read: threshold.
      prisma.user.findUnique
        .mockResolvedValueOnce(user)
        .mockResolvedValueOnce({
          failedLoginAttempts: 5,
          lockedUntil: null,
        });
      hashService.compare.mockResolvedValue(false);

      await service.validateCredentials('user@example.com', 'wrong-password');

      expect(prisma.user.updateMany).toHaveBeenCalledWith({
        where: { id: 'user-1' },
        data: { failedLoginAttempts: { increment: 1 } },
      });
      expect(prisma.user.updateMany).toHaveBeenCalledWith({
        where: { id: 'user-1', lockedUntil: null },
        data: { lockedUntil: expect.any(Date) },
      });
    });

    it('returns null for a temporarily locked account', async () => {
      const user = makeUser({
        lockedUntil: new Date(Date.now() + 60000),
        failedLoginAttempts: 5,
      });
      prisma.user.findUnique.mockResolvedValue(user);

      const result = await service.validateCredentials(
        'user@example.com',
        'password',
      );

      expect(result).toBeNull();
      expect(hashService.compare).not.toHaveBeenCalled();
    });

    it('allows login after temporary lockout expires', async () => {
      const user = makeUser({
        lockedUntil: new Date(Date.now() - 1000),
        failedLoginAttempts: 5,
      });
      prisma.user.findUnique.mockResolvedValue(user);
      hashService.compare.mockResolvedValue(true);

      const result = await service.validateCredentials(
        'user@example.com',
        'password',
      );

      expect(result).toEqual(user);
      // The reset only clears an absent or already-expired lock.
      expect(prisma.user.updateMany).toHaveBeenCalledWith({
        where: {
          id: 'user-1',
          OR: [
            { lockedUntil: null },
            { lockedUntil: { lte: expect.any(Date) } },
          ],
        },
        data: {
          failedLoginAttempts: 0,
          lockedUntil: null,
        },
      });
    });

    it('returns null for a disabled account', async () => {
      const user = makeUser({ status: 'DISABLED' });
      prisma.user.findUnique.mockResolvedValue(user);

      const result = await service.validateCredentials(
        'user@example.com',
        'password',
      );

      expect(result).toBeNull();
      expect(hashService.compare).not.toHaveBeenCalled();
    });

    it('returns null for an administratively locked account', async () => {
      const user = makeUser({ status: 'LOCKED' });
      prisma.user.findUnique.mockResolvedValue(user);

      const result = await service.validateCredentials(
        'user@example.com',
        'password',
      );

      expect(result).toBeNull();
      expect(hashService.compare).not.toHaveBeenCalled();
    });

    it('returns null for an OAuth-only account without a password', async () => {
      const user = makeUser({ passwordHash: null });
      prisma.user.findUnique.mockResolvedValue(user);

      const result = await service.validateCredentials(
        'user@example.com',
        'password',
      );

      expect(result).toBeNull();
      expect(hashService.compare).not.toHaveBeenCalled();
    });

    it('resets failed attempts on successful login', async () => {
      const user = makeUser({
        failedLoginAttempts: 3,
        lockedUntil: null,
      });
      // Initial read: the account; eligibility recheck: still active.
      prisma.user.findUnique
        .mockResolvedValueOnce(user)
        .mockResolvedValueOnce({ status: 'ACTIVE', lockedUntil: null });
      hashService.compare.mockResolvedValue(true);

      await service.validateCredentials('user@example.com', 'password');

      expect(prisma.user.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({ id: 'user-1' }),
          data: {
            failedLoginAttempts: 0,
            lockedUntil: null,
          },
        }),
      );
    });

    it('does not reveal whether an account exists', async () => {
      // Nonexistent account: no DB update, no hash comparison
      prisma.user.findUnique.mockResolvedValue(null);
      await service.validateCredentials('nonexistent@example.com', 'password');
      expect(prisma.user.updateMany).not.toHaveBeenCalled();

      // Invalid password: generic failure, no account existence hint
      const user = makeUser();
      prisma.user.findUnique.mockResolvedValue(user);
      hashService.compare.mockResolvedValue(false);
      await service.validateCredentials('user@example.com', 'wrong');
      expect(prisma.user.updateMany).toHaveBeenCalledWith({
        where: { id: 'user-1' },
        data: { failedLoginAttempts: { increment: 1 } },
      });
    });

    it('never increments from a stale read: concurrent failures each land their own increment', async () => {
      // Two concurrent failures both read failedLoginAttempts=4. The
      // old code computed 4+1=5 in memory for both, so one increment
      // was lost and the account never locked. The fix increments in
      // the database, so both land.
      const user = makeUser({ failedLoginAttempts: 4 });
      prisma.user.findUnique.mockResolvedValue(user);
      hashService.compare.mockResolvedValue(false);

      const [a, b] = await Promise.all([
        service.validateCredentials('user@example.com', 'wrong-a'),
        service.validateCredentials('user@example.com', 'wrong-b'),
      ]);

      expect(a).toBeNull();
      expect(b).toBeNull();
      // Both failures issued a database-side increment (not a stale
      // computed value).
      const increments = prisma.user.updateMany.mock.calls.filter(
        ([args]: [any]) =>
          args?.data?.failedLoginAttempts?.increment === 1,
      );
      expect(increments).toHaveLength(2);
      // No write ever carries a computed absolute counter value.
      for (const [args] of prisma.user.updateMany.mock.calls) {
        expect(typeof args.data.failedLoginAttempts).not.toBe('number');
      }
    });

    it('a successful login never overwrites a lock set by a concurrent failure', async () => {
      // The reset is conditional: it only clears an absent or expired
      // lock. A concurrent failure that just set lockedUntil must not
      // be clobbered by the success-path reset.
      const user = makeUser({ failedLoginAttempts: 4 });
      prisma.user.findUnique.mockResolvedValue(user);
      hashService.compare.mockResolvedValue(true);

      await service.validateCredentials('user@example.com', 'password');

      // The reset write is conditional on the lock being absent or
      // expired — never an unconditional clear.
      const resets = prisma.user.updateMany.mock.calls.filter(
        ([args]: [any]) => args?.data?.failedLoginAttempts === 0,
      );
      expect(resets).toHaveLength(1);
      expect(resets[0][0].where.OR).toBeDefined();
    });

    it('rechecks eligibility before issuing a session: a concurrent lock denies the session', async () => {
      // The password is valid on the initial read, but a concurrent
      // failure locked the account before the session is issued. The
      // fresh eligibility recheck must deny the login.
      const user = makeUser({ failedLoginAttempts: 4 });
      prisma.user.findUnique
        .mockResolvedValueOnce(user) // initial read
        .mockResolvedValueOnce({
          status: 'ACTIVE',
          lockedUntil: new Date(Date.now() + 60000), // concurrent lock
        });
      hashService.compare.mockResolvedValue(true);

      const result = await service.validateCredentials(
        'user@example.com',
        'password',
      );

      expect(result).toBeNull();
    });

    it('recheck passes for an eligible account and issues the session', async () => {
      const user = makeUser({ failedLoginAttempts: 2 });
      prisma.user.findUnique
        .mockResolvedValueOnce(user)
        .mockResolvedValueOnce({ status: 'ACTIVE', lockedUntil: null });
      hashService.compare.mockResolvedValue(true);

      const result = await service.validateCredentials(
        'user@example.com',
        'password',
      );

      expect(result).toEqual(user);
    });
  });
});
