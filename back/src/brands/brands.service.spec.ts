import { Test, TestingModule } from '@nestjs/testing';
import { vi } from 'vitest';
import { BrandsService } from './brands.service.js';
import { PrismaService } from '../database/prisma.service.js';
import { ConflictException, BadRequestException } from '@nestjs/common';

const makeVerifiedUser = (overrides: Record<string, any> = {}) => ({
  id: 'user-1',
  emailVerifiedAt: new Date(),
  onboardingCompletedAt: null,
  ...overrides,
});

describe('BrandsService.createBrand', () => {
  let service: BrandsService;
  let prisma: any;

  beforeEach(async () => {
    prisma = {
      user: { findUnique: vi.fn(), update: vi.fn() },
      brand: { findUnique: vi.fn() },
      $transaction: vi.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        BrandsService,
        { provide: PrismaService, useValue: prisma },
      ],
    }).compile();

    service = module.get<BrandsService>(BrandsService);
  });

  it('creates a brand with OWNER membership and subscription atomically', async () => {
    prisma.user.findUnique.mockResolvedValue(makeVerifiedUser());
    prisma.brand.findUnique.mockResolvedValue(null);
    const createdBrand = { id: 'brand-1', name: 'Acme Corp', slug: 'acme-corp' };
    const tx = {
      brand: { create: vi.fn().mockResolvedValue(createdBrand) },
      membership: { create: vi.fn().mockResolvedValue({}) },
      subscription: { create: vi.fn().mockResolvedValue({}) },
      user: { update: vi.fn().mockResolvedValue({}) },
    };
    prisma.$transaction.mockImplementation(async (fn: any) => fn(tx));

    const result = await service.createBrand('user-1', { name: 'Acme Corp' });

    expect(result).toEqual({
      id: 'brand-1',
      name: 'Acme Corp',
      slug: 'acme-corp',
      role: 'OWNER',
    });
    expect(tx.brand.create).toHaveBeenCalledWith({
      data: {
        name: 'Acme Corp',
        slug: 'acme-corp',
        owner: { connect: { id: 'user-1' } },
      },
    });
    expect(tx.membership.create).toHaveBeenCalledWith({
      data: { userId: 'user-1', brandId: 'brand-1', role: 'OWNER' },
    });
    expect(tx.subscription.create).toHaveBeenCalledWith({
      data: { brandId: 'brand-1' },
    });
    expect(tx.user.update).toHaveBeenCalledWith({
      where: { id: 'user-1' },
      data: { onboardingCompletedAt: expect.any(Date) },
    });
  });

  it('keeps brand onboardingCompletedAt null (not set in create data)', async () => {
    prisma.user.findUnique.mockResolvedValue(makeVerifiedUser());
    prisma.brand.findUnique.mockResolvedValue(null);
    const tx = {
      brand: { create: vi.fn().mockResolvedValue({ id: 'brand-1', name: 'Acme Corp', slug: 'acme-corp' }) },
      membership: { create: vi.fn() },
      subscription: { create: vi.fn() },
      user: { update: vi.fn() },
    };
    prisma.$transaction.mockImplementation(async (fn: any) => fn(tx));

    await service.createBrand('user-1', { name: 'Acme Corp' });

    const brandData = tx.brand.create.mock.calls[0][0].data;
    expect(brandData.onboardingCompletedAt).toBeUndefined();
  });

  it('does not overwrite existing user onboarding progress', async () => {
    prisma.user.findUnique.mockResolvedValue(
      makeVerifiedUser({ onboardingCompletedAt: new Date('2026-01-01') }),
    );
    prisma.brand.findUnique.mockResolvedValue(null);
    const tx = {
      brand: { create: vi.fn().mockResolvedValue({ id: 'brand-1', name: 'Acme Corp', slug: 'acme-corp' }) },
      membership: { create: vi.fn() },
      subscription: { create: vi.fn() },
      user: { update: vi.fn() },
    };
    prisma.$transaction.mockImplementation(async (fn: any) => fn(tx));

    await service.createBrand('user-1', { name: 'Acme Corp' });

    expect(tx.user.update).not.toHaveBeenCalled();
  });

  it('rejects unverified users', async () => {
    prisma.user.findUnique.mockResolvedValue(
      makeVerifiedUser({ emailVerifiedAt: null }),
    );

    await expect(
      service.createBrand('user-1', { name: 'Acme Corp' }),
    ).rejects.toThrow(BadRequestException);
    expect(prisma.brand.findUnique).not.toHaveBeenCalled();
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('rejects unknown users', async () => {
    prisma.user.findUnique.mockResolvedValue(null);

    await expect(
      service.createBrand('user-1', { name: 'Acme Corp' }),
    ).rejects.toThrow(BadRequestException);
  });

  it('rejects duplicate brand slug (repeated submission)', async () => {
    prisma.user.findUnique.mockResolvedValue(makeVerifiedUser());
    prisma.brand.findUnique.mockResolvedValue({ id: 'existing' });

    await expect(
      service.createBrand('user-1', { name: 'Acme Corp' }),
    ).rejects.toThrow(ConflictException);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('maps concurrent P2002 to a conflict without leaking details', async () => {
    prisma.user.findUnique.mockResolvedValue(makeVerifiedUser());
    prisma.brand.findUnique.mockResolvedValue(null);
    prisma.$transaction.mockRejectedValue({ code: 'P2002', meta: { target: ['slug'] } });

    await expect(
      service.createBrand('user-1', { name: 'Acme Corp' }),
    ).rejects.toThrow('Brand with this name already exists');
  });

  it('allows the same user to create multiple brands', async () => {
    prisma.user.findUnique.mockResolvedValue(
      makeVerifiedUser({ onboardingCompletedAt: new Date() }),
    );
    prisma.brand.findUnique.mockResolvedValue(null);
    const tx = {
      brand: { create: vi.fn().mockResolvedValue({ id: 'brand-2', name: 'Beta LLC', slug: 'beta-llc' }) },
      membership: { create: vi.fn() },
      subscription: { create: vi.fn() },
      user: { update: vi.fn() },
    };
    prisma.$transaction.mockImplementation(async (fn: any) => fn(tx));

    const result = await service.createBrand('user-1', { name: 'Beta LLC' });

    expect(result.id).toBe('brand-2');
    expect(tx.membership.create).toHaveBeenCalledTimes(1);
  });

  it('rejects an invalid brand name', async () => {
    await expect(
      service.createBrand('user-1', { name: '!!!' }),
    ).rejects.toThrow(BadRequestException);
    expect(prisma.user.findUnique).not.toHaveBeenCalled();
  });
});

describe('BrandsService.validateBrandName', () => {
  let service: BrandsService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        BrandsService,
        { provide: PrismaService, useValue: {} },
      ],
    }).compile();
    service = module.get<BrandsService>(BrandsService);
  });

  it('returns the slug for a valid brand name', () => {
    expect(service.validateBrandName('Acme Corp')).toBe('acme-corp');
  });

  it('rejects a brand name without usable characters', () => {
    expect(() => service.validateBrandName('!!!')).toThrow(BadRequestException);
  });
});
