import { Test, TestingModule } from '@nestjs/testing';
import { vi } from 'vitest';
import { UsersService } from './users.service.js';
import { PrismaService } from '../database/prisma.service.js';
import { NotFoundException } from '@nestjs/common';

const makePrismaUser = (overrides: Record<string, any> = {}) => ({
  id: 'user-1',
  email: 'user@example.com',
  firstName: 'Test',
  lastName: 'User',
  status: 'ACTIVE',
  emailVerifiedAt: new Date(),
  memberships: [
    {
      brand: { id: 'brand-1', name: 'Brand One', slug: 'brand-one' },
      role: 'OWNER',
    },
    {
      brand: { id: 'brand-2', name: 'Brand Two', slug: 'brand-two' },
      role: 'MEMBER',
    },
  ],
  ...overrides,
});

describe('UsersService.getProfile', () => {
  let service: UsersService;
  let prisma: any;

  beforeEach(async () => {
    prisma = {
      user: { findUnique: vi.fn() },
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        UsersService,
        { provide: PrismaService, useValue: prisma },
      ],
    }).compile();

    service = module.get<UsersService>(UsersService);
  });

  it('successfully retrieves a user profile with memberships', async () => {
    const user = makePrismaUser();
    prisma.user.findUnique.mockResolvedValue(user);

    const result = await service.getProfile('user-1');

    expect(prisma.user.findUnique).toHaveBeenCalledWith({
      where: { id: 'user-1' },
      select: {
        id: true,
        email: true,
        firstName: true,
        lastName: true,
        status: true,
        emailVerifiedAt: true,
        memberships: {
          select: {
            role: true,
            brand: {
              select: {
                id: true,
                name: true,
                slug: true,
              },
            },
          },
        },
      },
    });
    expect(result).toEqual({
      id: 'user-1',
      email: 'user@example.com',
      firstName: 'Test',
      lastName: 'User',
      status: 'ACTIVE',
      isEmailVerified: true,
      memberships: [
        {
          brandId: 'brand-1',
          brandName: 'Brand One',
          brandSlug: 'brand-one',
          role: 'OWNER',
        },
        {
          brandId: 'brand-2',
          brandName: 'Brand Two',
          brandSlug: 'brand-two',
          role: 'MEMBER',
        },
      ],
    });
  });

  it('throws NotFoundException for nonexistent user', async () => {
    prisma.user.findUnique.mockResolvedValue(null);

    await expect(service.getProfile('nonexistent')).rejects.toThrow(
      NotFoundException,
    );
  });

  it('returns profile for user without memberships', async () => {
    const user = makePrismaUser({ memberships: [] });
    prisma.user.findUnique.mockResolvedValue(user);

    const result = await service.getProfile('user-1');

    expect(result.memberships).toEqual([]);
    expect(result.id).toBe('user-1');
  });

  it('excludes sensitive fields from profile', async () => {
    const user = makePrismaUser();
    prisma.user.findUnique.mockResolvedValue(user);

    const result = await service.getProfile('user-1');

    expect(result).not.toHaveProperty('passwordHash');
    expect(result).not.toHaveProperty('verificationToken');
    expect(result).not.toHaveProperty('failedLoginAttempts');
    expect(result).not.toHaveProperty('lockedUntil');
  });
});
