import { Test, TestingModule } from '@nestjs/testing';
import { vi } from 'vitest';
import { RegistrationService } from './registration.service.js';
import { PrismaService } from '../../database/prisma.service.js';
import { HashService } from '../hash.service.js';
import { EmailVerificationService } from './email-verification.service.js';
import { EmailService } from '../email.service.js';
import { ConflictException } from '@nestjs/common';

const makeDto = (overrides: Record<string, any> = {}) => ({
  firstName: 'Test',
  lastName: 'User',
  email: 'user@example.com',
  password: 'Password123!',
  brandName: 'Test Brand',
  ...overrides,
});

describe('RegistrationService', () => {
  let service: RegistrationService;
  let prisma: any;
  let hashService: any;
  let emailVerificationService: any;
  let emailService: any;

  beforeEach(async () => {
    prisma = {
      user: { findUnique: vi.fn() },
      brand: { findUnique: vi.fn() },
      $transaction: vi.fn(),
    };
    hashService = { hash: vi.fn().mockResolvedValue('hashed-password') };
    emailVerificationService = {
      prepareVerificationData: vi.fn().mockReturnValue({
        token: 'plain-token',
        tokenHash: 'hashed-token',
        expiresAt: new Date(Date.now() + 86400000),
      }),
    };
    emailService = {
      sendVerificationEmail: vi.fn().mockResolvedValue(undefined),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        RegistrationService,
        { provide: PrismaService, useValue: prisma },
        { provide: HashService, useValue: hashService },
        { provide: EmailVerificationService, useValue: emailVerificationService },
        { provide: EmailService, useValue: emailService },
      ],
    }).compile();

    service = module.get<RegistrationService>(RegistrationService);
  });

  describe('register', () => {
    it('successfully registers an owner', async () => {
      const dto = makeDto();
      const createdUser = { id: 'user-1', email: dto.email };
      const createdBrand = { id: 'brand-1', slug: 'test-brand' };

      prisma.user.findUnique.mockResolvedValue(null);
      prisma.brand.findUnique.mockResolvedValue(null);
      prisma.$transaction.mockImplementation(async (fn: any) => {
        const tx = {
          user: { create: vi.fn().mockResolvedValue(createdUser) },
          brand: { create: vi.fn().mockResolvedValue(createdBrand) },
          membership: { create: vi.fn().mockResolvedValue({}) },
        };
        return fn(tx);
      });

      const result = await service.register(dto);

      expect(hashService.hash).toHaveBeenCalledWith(dto.password);
      expect(emailVerificationService.prepareVerificationData).toHaveBeenCalled();
      expect(prisma.user.findUnique).toHaveBeenCalledWith({
        where: { email: dto.email.toLowerCase() },
      });
      expect(prisma.brand.findUnique).toHaveBeenCalledWith({
        where: { slug: 'test-brand' },
      });
      expect(emailService.sendVerificationEmail).toHaveBeenCalledWith(
        dto.email.toLowerCase(),
        dto.firstName,
        'plain-token',
      );
      expect(result).toEqual({
        message:
          'Registration successful. Please check your email to verify your account.',
        userId: 'user-1',
      });
    });

    it('creates OWNER membership atomically', async () => {
      const dto = makeDto();
      prisma.user.findUnique.mockResolvedValue(null);
      prisma.brand.findUnique.mockResolvedValue(null);
      let membershipCreateCalled = false;
      prisma.$transaction.mockImplementation(async (fn: any) => {
        const tx = {
          user: { create: vi.fn().mockResolvedValue({ id: 'user-1' }) },
          brand: { create: vi.fn().mockResolvedValue({ id: 'brand-1' }) },
          membership: {
            create: vi.fn().mockImplementation(() => {
              membershipCreateCalled = true;
              return {};
            }),
          },
        };
        return fn(tx);
      });

      await service.register(dto);

      expect(membershipCreateCalled).toBe(true);
    });

    it('rejects duplicate email', async () => {
      const dto = makeDto();
      prisma.user.findUnique.mockResolvedValue({ id: 'existing' });

      await expect(service.register(dto)).rejects.toThrow(ConflictException);
      expect(prisma.brand.findUnique).not.toHaveBeenCalled();
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it('rejects duplicate brand slug', async () => {
      const dto = makeDto();
      prisma.user.findUnique.mockResolvedValue(null);
      prisma.brand.findUnique.mockResolvedValue({ id: 'existing-brand' });

      await expect(service.register(dto)).rejects.toThrow(ConflictException);
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it('rejects password equal to email', async () => {
      const dto = makeDto({ password: 'user@example.com' });
      prisma.user.findUnique.mockResolvedValue(null);

      await expect(service.register(dto)).rejects.toThrow(ConflictException);
      expect(hashService.hash).not.toHaveBeenCalled();
    });

    it('rejects invalid brand name (empty slug)', async () => {
      const dto = makeDto({ brandName: '!!!' });
      prisma.user.findUnique.mockResolvedValue(null);

      await expect(service.register(dto)).rejects.toThrow(ConflictException);
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it('handles concurrent registration (P2002)', async () => {
      const dto = makeDto();
      prisma.user.findUnique.mockResolvedValue(null);
      prisma.brand.findUnique.mockResolvedValue(null);
      prisma.$transaction.mockRejectedValue({ code: 'P2002' });

      await expect(service.register(dto)).rejects.toThrow(ConflictException);
    });

    it('does not expose internal Prisma error details', async () => {
      const dto = makeDto();
      prisma.user.findUnique.mockResolvedValue(null);
      prisma.brand.findUnique.mockResolvedValue(null);
      prisma.$transaction.mockRejectedValue({ code: 'P2002', meta: { target: ['email'] } });

      await expect(service.register(dto)).rejects.toThrow(
        'User with this email already exists or brand name is already taken',
      );
    });

    it('normalizes email to lowercase', async () => {
      const dto = makeDto({ email: 'User@Example.COM' });
      prisma.user.findUnique.mockResolvedValue(null);
      prisma.brand.findUnique.mockResolvedValue(null);
      prisma.$transaction.mockImplementation(async (fn: any) => {
        const tx = {
          user: { create: vi.fn().mockResolvedValue({ id: 'user-1' }) },
          brand: { create: vi.fn().mockResolvedValue({ id: 'brand-1' }) },
          membership: { create: vi.fn().mockResolvedValue({}) },
        };
        return fn(tx);
      });

      await service.register(dto);

      expect(prisma.user.findUnique).toHaveBeenCalledWith({
        where: { email: 'user@example.com' },
      });
    });

    it('handles email delivery failure gracefully', async () => {
      const dto = makeDto();
      prisma.user.findUnique.mockResolvedValue(null);
      prisma.brand.findUnique.mockResolvedValue(null);
      prisma.$transaction.mockImplementation(async (fn: any) => {
        const tx = {
          user: { create: vi.fn().mockResolvedValue({ id: 'user-1' }) },
          brand: { create: vi.fn().mockResolvedValue({ id: 'brand-1' }) },
          membership: { create: vi.fn().mockResolvedValue({}) },
        };
        return fn(tx);
      });
      emailService.sendVerificationEmail.mockRejectedValue(
        new Error('Email delivery failed'),
      );

      // Should not throw - registration succeeds even if email fails
      const result = await service.register(dto);

      expect(result.userId).toBe('user-1');
    });
  });
});
