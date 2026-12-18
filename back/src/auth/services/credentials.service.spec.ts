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
      expect(prisma.user.update).toHaveBeenCalledWith({
        where: { id: 'user-1' },
        data: {
          failedLoginAttempts: 0,
          lockedUntil: null,
        },
      });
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
      expect(prisma.user.update).toHaveBeenCalledWith({
        where: { id: 'user-1' },
        data: {
          failedLoginAttempts: 3,
          lockedUntil: user.lockedUntil,
        },
      });
    });

    it('locks the account after maximum failed attempts', async () => {
      const user = makeUser({ failedLoginAttempts: 4 });
      prisma.user.findUnique.mockResolvedValue(user);
      hashService.compare.mockResolvedValue(false);

      await service.validateCredentials('user@example.com', 'wrong-password');

      expect(prisma.user.update).toHaveBeenCalledWith({
        where: { id: 'user-1' },
        data: {
          failedLoginAttempts: 5,
          lockedUntil: expect.any(Date),
        },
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
      expect(prisma.user.update).toHaveBeenCalledWith({
        where: { id: 'user-1' },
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
      prisma.user.findUnique.mockResolvedValue(user);
      hashService.compare.mockResolvedValue(true);

      await service.validateCredentials('user@example.com', 'password');

      expect(prisma.user.update).toHaveBeenCalledWith({
        where: { id: 'user-1' },
        data: {
          failedLoginAttempts: 0,
          lockedUntil: null,
        },
      });
    });

    it('does not reveal whether an account exists', async () => {
      // Nonexistent account: no DB update, no hash comparison
      prisma.user.findUnique.mockResolvedValue(null);
      await service.validateCredentials('nonexistent@example.com', 'password');
      expect(prisma.user.update).not.toHaveBeenCalled();

      // Invalid password: generic failure, no account existence hint
      const user = makeUser();
      prisma.user.findUnique.mockResolvedValue(user);
      hashService.compare.mockResolvedValue(false);
      await service.validateCredentials('user@example.com', 'wrong');
      expect(prisma.user.update).toHaveBeenCalledWith({
        where: { id: 'user-1' },
        data: {
          failedLoginAttempts: 1,
          lockedUntil: null,
        },
      });
    });
  });
});
