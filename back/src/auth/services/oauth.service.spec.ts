import { Test, TestingModule } from '@nestjs/testing';
import { vi } from 'vitest';
import { OAuthService } from './oauth.service.js';
import { PrismaService } from '../../database/prisma.service.js';
import { ConflictException, UnauthorizedException } from '@nestjs/common';
import { GoogleProfile } from '../interfaces/google-profile.interface.js';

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
  memberships: [{ role: 'OWNER' }],
  ...overrides,
});

describe('OAuthService.authenticateGoogle', () => {
  let service: OAuthService;
  let prisma: any;

  beforeEach(async () => {
    prisma = {
      oAuthAccount: { findUnique: vi.fn() },
      user: { findUnique: vi.fn() },
      $transaction: vi.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        OAuthService,
        { provide: PrismaService, useValue: prisma },
      ],
    }).compile();

    service = module.get<OAuthService>(OAuthService);
  });

  describe('existing Google user', () => {
    it('authenticates an existing OAuth user', async () => {
      const user = makeUser();
      prisma.oAuthAccount.findUnique.mockResolvedValue({ user });

      const result = await service.authenticateGoogle(profile);

      expect(prisma.oAuthAccount.findUnique).toHaveBeenCalledWith({
        where: {
          provider_providerAccountId: {
            provider: 'GOOGLE',
            providerAccountId: 'google-123',
          },
        },
        include: {
          user: {
            include: {
              memberships: {
                include: { brand: true },
              },
            },
          },
        },
      });
      expect(result).toEqual(user);
    });

    it('rejects unverified Google email', async () => {
      const unverifiedProfile: GoogleProfile = {
        ...profile,
        verifiedEmail: false,
      };

      await expect(
        service.authenticateGoogle(unverifiedProfile),
      ).rejects.toThrow(UnauthorizedException);
    });

    it('rejects LOCKED users found via Google account', async () => {
      const user = makeUser({ status: 'LOCKED' });
      prisma.oAuthAccount.findUnique.mockResolvedValue({ user });

      await expect(service.authenticateGoogle(profile)).rejects.toThrow(
        UnauthorizedException,
      );
    });

    it('rejects DISABLED users found via Google account', async () => {
      const user = makeUser({ status: 'DISABLED' });
      prisma.oAuthAccount.findUnique.mockResolvedValue({ user });

      await expect(service.authenticateGoogle(profile)).rejects.toThrow(
        UnauthorizedException,
      );
    });

    it('rejects users with a future lockedUntil', async () => {
      const user = makeUser({ lockedUntil: new Date(Date.now() + 60000) });
      prisma.oAuthAccount.findUnique.mockResolvedValue({ user });

      await expect(service.authenticateGoogle(profile)).rejects.toThrow(
        UnauthorizedException,
      );
    });
  });

  describe('new Google user', () => {
    it('creates a new user and OAuth account atomically', async () => {
      prisma.oAuthAccount.findUnique.mockResolvedValue(null);
      prisma.user.findUnique.mockResolvedValue(null);
      const createdUser = makeUser({ emailVerifiedAt: new Date() });
      prisma.$transaction.mockImplementation(async (fn: any) => {
        const tx = {
          user: {
            create: vi.fn().mockResolvedValue(createdUser),
          },
        };
        return fn(tx);
      });

      const result = await service.authenticateGoogle(profile);

      expect(prisma.$transaction).toHaveBeenCalled();
      expect(result.email).toBe(profile.email);
      expect(result.emailVerifiedAt).toBeDefined();
    });

    it('creates a new user without brand, membership or completed onboarding', async () => {
      prisma.oAuthAccount.findUnique.mockResolvedValue(null);
      prisma.user.findUnique.mockResolvedValue(null);
      const createdUser = makeUser({ emailVerifiedAt: new Date() });
      const userCreate = vi.fn().mockResolvedValue(createdUser);
      const brandCreate = vi.fn();
      const membershipCreate = vi.fn();
      prisma.$transaction.mockImplementation(async (fn: any) => {
        const tx = {
          user: { create: userCreate },
          brand: { create: brandCreate },
          membership: { create: membershipCreate },
        };
        return fn(tx);
      });

      await service.authenticateGoogle(profile);

      const createArgs = userCreate.mock.calls[0][0];
      expect(createArgs.data.onboardingCompletedAt).toBeUndefined();
      expect(createArgs.data.brand).toBeUndefined();
      expect(createArgs.data.memberships).toBeUndefined();
      expect(createArgs.data.status).toBe('ACTIVE');
      expect(createArgs.data.emailVerifiedAt).toBeDefined();
      expect(brandCreate).not.toHaveBeenCalled();
      expect(membershipCreate).not.toHaveBeenCalled();
    });

    it('requires verified email for new account creation', async () => {
      const unverifiedProfile: GoogleProfile = {
        ...profile,
        verifiedEmail: false,
      };
      prisma.oAuthAccount.findUnique.mockResolvedValue(null);

      await expect(
        service.authenticateGoogle(unverifiedProfile),
      ).rejects.toThrow(UnauthorizedException);
    });
  });

  describe('email conflict', () => {
    it('rejects when a local account exists with the same email but no Google link', async () => {
      prisma.oAuthAccount.findUnique.mockResolvedValue(null);
      prisma.user.findUnique.mockResolvedValue({
        id: 'user-1',
        email: 'user@example.com',
        status: 'ACTIVE',
        lockedUntil: null,
        accounts: [{ provider: 'GOOGLE', providerAccountId: 'other-id' }],
        memberships: [{ role: 'OWNER' }],
      });

      await expect(service.authenticateGoogle(profile)).rejects.toThrow(
        ConflictException,
      );
    });

    it('accepts when a local account exists and is already linked to this Google account', async () => {
      prisma.oAuthAccount.findUnique.mockResolvedValue(null);
      const user = makeUser();
      prisma.user.findUnique.mockResolvedValue({
        ...user,
        accounts: [{ provider: 'GOOGLE', providerAccountId: 'google-123' }],
      });

      const result = await service.authenticateGoogle(profile);

      expect(result.id).toBe(user.id);
      expect(result.email).toBe(user.email);
      expect(result.status).toBe(user.status);
    });
  });

  describe('concurrent registration', () => {
    it('handles P2002 by retrying lookup with exact provider + account ID', async () => {
      prisma.oAuthAccount.findUnique.mockResolvedValue(null);
      prisma.user.findUnique.mockResolvedValue(null);
      prisma.$transaction.mockRejectedValue({ code: 'P2002' });
      const retryUser = makeUser();
      prisma.oAuthAccount.findUnique.mockResolvedValueOnce(null);
      prisma.oAuthAccount.findUnique.mockResolvedValueOnce({ user: retryUser });

      const result = await service.authenticateGoogle(profile);

      expect(result).toEqual(retryUser);
    });

    it('throws when P2002 retry finds no matching Google account', async () => {
      prisma.oAuthAccount.findUnique.mockResolvedValue(null);
      prisma.user.findUnique.mockResolvedValue(null);
      prisma.$transaction.mockRejectedValue({ code: 'P2002' });
      prisma.oAuthAccount.findUnique.mockResolvedValue(null);

      await expect(service.authenticateGoogle(profile)).rejects.toThrow({
        code: 'P2002',
      });
    });
  });
});
