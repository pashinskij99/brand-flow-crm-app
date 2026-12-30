import { Test, TestingModule } from '@nestjs/testing';
import { vi } from 'vitest';
import { OnboardingService } from './onboarding.service.js';
import { PrismaService } from '../database/prisma.service.js';
import { OnboardingStep, OnboardingStepStatus } from './onboarding.enums.js';
import { BadRequestException, NotFoundException } from '@nestjs/common';

describe('OnboardingService', () => {
  let service: OnboardingService;
  let prisma: any;

  beforeEach(async () => {
    prisma = {
      user: { findUnique: vi.fn() },
      brand: { findUnique: vi.fn() },
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        OnboardingService,
        { provide: PrismaService, useValue: prisma },
      ],
    }).compile();

    service = module.get<OnboardingService>(OnboardingService);
  });

  describe('getUserOnboardingStatus', () => {
    const baseUser = {
      id: 'user-1',
      emailVerifiedAt: null,
      onboardingCompletedAt: null,
      memberships: [] as any[],
    };

    it('returns VERIFY_EMAIL for an unverified user', async () => {
      prisma.user.findUnique.mockResolvedValue(baseUser);

      const result = await service.getUserOnboardingStatus('user-1');

      expect(result.completed).toBe(false);
      expect(result.currentStep).toBe(OnboardingStep.VERIFY_EMAIL);
      expect(result.canSkip).toBe(false);
      expect(result.steps).toEqual([
        { step: OnboardingStep.VERIFY_EMAIL, status: OnboardingStepStatus.PENDING },
        { step: OnboardingStep.CREATE_BRAND, status: OnboardingStepStatus.PENDING },
        { step: OnboardingStep.COMPLETED, status: OnboardingStepStatus.PENDING },
      ]);
    });

    it('returns CREATE_BRAND for a verified brandless user', async () => {
      prisma.user.findUnique.mockResolvedValue({
        ...baseUser,
        emailVerifiedAt: new Date(),
      });

      const result = await service.getUserOnboardingStatus('user-1');

      expect(result.completed).toBe(false);
      expect(result.currentStep).toBe(OnboardingStep.CREATE_BRAND);
      expect(result.canSkip).toBe(true);
      expect(result.steps[0].status).toBe(OnboardingStepStatus.COMPLETED);
      expect(result.steps[1].status).toBe(OnboardingStepStatus.PENDING);
    });

    it('returns COMPLETED for a user with a membership (invited member)', async () => {
      prisma.user.findUnique.mockResolvedValue({
        ...baseUser,
        emailVerifiedAt: new Date(),
        memberships: [{ id: 'membership-1' }],
      });

      const result = await service.getUserOnboardingStatus('user-1');

      expect(result.completed).toBe(true);
      expect(result.currentStep).toBe(OnboardingStep.COMPLETED);
      expect(result.canSkip).toBe(false);
      expect(result.steps[1].status).toBe(OnboardingStepStatus.COMPLETED);
    });

    it('returns COMPLETED for a user who skipped onboarding without a brand', async () => {
      prisma.user.findUnique.mockResolvedValue({
        ...baseUser,
        emailVerifiedAt: new Date(),
        onboardingCompletedAt: new Date('2026-01-01'),
      });

      const result = await service.getUserOnboardingStatus('user-1');

      expect(result.completed).toBe(true);
      expect(result.currentStep).toBe(OnboardingStep.COMPLETED);
      expect(result.canSkip).toBe(false);
      expect(result.steps[1].status).toBe(OnboardingStepStatus.SKIPPED);
    });

    it('returns COMPLETED for a fully onboarded user', async () => {
      prisma.user.findUnique.mockResolvedValue({
        ...baseUser,
        emailVerifiedAt: new Date(),
        onboardingCompletedAt: new Date('2026-01-01'),
        memberships: [{ id: 'membership-1' }],
      });

      const result = await service.getUserOnboardingStatus('user-1');

      expect(result.completed).toBe(true);
      expect(result.currentStep).toBe(OnboardingStep.COMPLETED);
      expect(result.steps[2].status).toBe(OnboardingStepStatus.COMPLETED);
    });

    it('throws when the user does not exist', async () => {
      prisma.user.findUnique.mockResolvedValue(null);

      await expect(service.getUserOnboardingStatus('missing')).rejects.toThrow(
        'User not found',
      );
    });
  });

  describe('skipBrandCreation', () => {
    const baseUser = {
      id: 'user-1',
      emailVerifiedAt: new Date(),
      onboardingCompletedAt: null,
      memberships: [] as any[],
    };

    beforeEach(() => {
      prisma.user.update = vi.fn();
    });

    it('sets onboardingCompletedAt for a verified brandless user', async () => {
      prisma.user.findUnique.mockResolvedValue(baseUser);

      await service.skipBrandCreation('user-1');

      expect(prisma.user.update).toHaveBeenCalledWith({
        where: { id: 'user-1' },
        data: { onboardingCompletedAt: expect.any(Date) },
      });
    });

    it('returns updated onboarding progress with COMPLETED', async () => {
      const updated = {
        ...baseUser,
        onboardingCompletedAt: new Date('2026-01-01'),
      };
      prisma.user.findUnique
        .mockResolvedValueOnce(baseUser)
        .mockResolvedValueOnce(updated);

      const result = await service.skipBrandCreation('user-1');

      expect(result.completed).toBe(true);
      expect(result.currentStep).toBe(OnboardingStep.COMPLETED);
      expect(result.canSkip).toBe(false);
      expect(result.steps[1].status).toBe(OnboardingStepStatus.SKIPPED);
    });

    it('is idempotent: does not overwrite an existing timestamp', async () => {
      const existing = new Date('2026-01-01');
      prisma.user.findUnique.mockResolvedValue({
        ...baseUser,
        onboardingCompletedAt: existing,
      });

      await service.skipBrandCreation('user-1');

      expect(prisma.user.update).not.toHaveBeenCalled();
    });

    it('does not create any brand or membership', async () => {
      prisma.brand.create = vi.fn();
      prisma.membership = { create: vi.fn() };
      prisma.user.findUnique.mockResolvedValue(baseUser);

      await service.skipBrandCreation('user-1');

      expect(prisma.brand.create).not.toHaveBeenCalled();
      expect(prisma.membership.create).not.toHaveBeenCalled();
    });

    it('rejects an unverified user', async () => {
      prisma.user.findUnique.mockResolvedValue({
        ...baseUser,
        emailVerifiedAt: null,
      });

      await expect(service.skipBrandCreation('user-1')).rejects.toThrow(
        BadRequestException,
      );
      expect(prisma.user.update).not.toHaveBeenCalled();
    });

    it('rejects a user who already has a brand membership', async () => {
      prisma.user.findUnique.mockResolvedValue({
        ...baseUser,
        memberships: [{ id: 'membership-1' }],
      });

      await expect(service.skipBrandCreation('user-1')).rejects.toThrow(
        BadRequestException,
      );
      expect(prisma.user.update).not.toHaveBeenCalled();
    });

    it('rejects an unknown user', async () => {
      prisma.user.findUnique.mockResolvedValue(null);

      await expect(service.skipBrandCreation('missing')).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe('skipNovaPoshta', () => {
    const baseBrand = {
      id: 'brand-1',
      onboardingCompletedAt: null,
      novaPoshtaSkippedAt: null,
      instagramSkippedAt: null,
    };

    beforeEach(() => {
      prisma.brand.update = vi.fn();
    });

    it('persists novaPoshtaSkippedAt for a new brand', async () => {
      prisma.brand.findUnique.mockResolvedValue(baseBrand);

      await service.skipNovaPoshta('brand-1');

      expect(prisma.brand.update).toHaveBeenCalledWith({
        where: { id: 'brand-1' },
        data: { novaPoshtaSkippedAt: expect.any(Date) },
      });
    });

    it('is idempotent: does not overwrite an existing timestamp', async () => {
      prisma.brand.findUnique.mockResolvedValue({
        ...baseBrand,
        novaPoshtaSkippedAt: new Date('2026-01-01'),
      });

      await service.skipNovaPoshta('brand-1');

      expect(prisma.brand.update).not.toHaveBeenCalled();
    });

    it('rejects when onboarding is already completed', async () => {
      prisma.brand.findUnique.mockResolvedValue({
        ...baseBrand,
        onboardingCompletedAt: new Date('2026-01-01'),
      });

      await expect(service.skipNovaPoshta('brand-1')).rejects.toThrow(
        BadRequestException,
      );
      expect(prisma.brand.update).not.toHaveBeenCalled();
    });

    it('rejects an unknown brand', async () => {
      prisma.brand.findUnique.mockResolvedValue(null);

      await expect(service.skipNovaPoshta('missing')).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe('skipInstagram', () => {
    const baseBrand = {
      id: 'brand-1',
      onboardingCompletedAt: null,
      novaPoshtaSkippedAt: new Date('2026-01-01'),
      instagramSkippedAt: null,
    };

    beforeEach(() => {
      prisma.brand.update = vi.fn();
    });

    it('persists instagramSkippedAt after Nova Poshta is resolved', async () => {
      prisma.brand.findUnique.mockResolvedValue(baseBrand);

      await service.skipInstagram('brand-1');

      expect(prisma.brand.update).toHaveBeenCalledWith({
        where: { id: 'brand-1' },
        data: { instagramSkippedAt: expect.any(Date) },
      });
    });

    it('automatically completes onboarding after the final step', async () => {
      prisma.brand.findUnique
        .mockResolvedValueOnce(baseBrand)
        .mockResolvedValueOnce({
          ...baseBrand,
          instagramSkippedAt: new Date('2026-01-02'),
        })
        .mockResolvedValueOnce({
          ...baseBrand,
          instagramSkippedAt: new Date('2026-01-02'),
          onboardingCompletedAt: new Date('2026-01-02'),
        });

      const result = await service.skipInstagram('brand-1');

      expect(prisma.brand.update).toHaveBeenCalledWith({
        where: { id: 'brand-1' },
        data: { onboardingCompletedAt: expect.any(Date) },
      });
      expect(result.completed).toBe(true);
      expect(result.currentStep).toBe(OnboardingStep.COMPLETED);
    });

    it('rejects skipping Instagram before Nova Poshta is resolved', async () => {
      prisma.brand.findUnique.mockResolvedValue({
        ...baseBrand,
        novaPoshtaSkippedAt: null,
      });

      await expect(service.skipInstagram('brand-1')).rejects.toThrow(
        BadRequestException,
      );
      expect(prisma.brand.update).not.toHaveBeenCalled();
    });

    it('does not overwrite an existing instagramSkippedAt but auto-completes', async () => {
      prisma.brand.findUnique
        .mockResolvedValueOnce({
          ...baseBrand,
          instagramSkippedAt: new Date('2026-01-02'),
        })
        .mockResolvedValueOnce({
          ...baseBrand,
          instagramSkippedAt: new Date('2026-01-02'),
        })
        .mockResolvedValueOnce({
          ...baseBrand,
          instagramSkippedAt: new Date('2026-01-02'),
          onboardingCompletedAt: new Date('2026-01-02'),
        });

      const result = await service.skipInstagram('brand-1');

      // instagramSkippedAt itself is never overwritten; only the
      // automatic completion timestamp is persisted.
      const updateCalls = prisma.brand.update.mock.calls;
      expect(updateCalls).toHaveLength(1);
      expect(updateCalls[0][0].data).toEqual({
        onboardingCompletedAt: expect.any(Date),
      });
      expect(result.completed).toBe(true);
    });

    it('rejects when onboarding is already completed', async () => {
      prisma.brand.findUnique.mockResolvedValue({
        ...baseBrand,
        onboardingCompletedAt: new Date('2026-01-03'),
      });

      await expect(service.skipInstagram('brand-1')).rejects.toThrow(
        BadRequestException,
      );
    });
  });

  describe('completeBrandOnboarding', () => {
    const baseBrand = {
      id: 'brand-1',
      onboardingCompletedAt: null,
      novaPoshtaSkippedAt: new Date('2026-01-01'),
      instagramSkippedAt: new Date('2026-01-02'),
    };

    beforeEach(() => {
      prisma.brand.update = vi.fn();
    });

    it('persists onboardingCompletedAt when both steps are resolved', async () => {
      prisma.brand.findUnique
        .mockResolvedValueOnce(baseBrand)
        .mockResolvedValueOnce({ ...baseBrand, onboardingCompletedAt: new Date() });

      const result = await service.completeBrandOnboarding('brand-1');

      expect(prisma.brand.update).toHaveBeenCalledWith({
        where: { id: 'brand-1' },
        data: { onboardingCompletedAt: expect.any(Date) },
      });
      expect(result.completed).toBe(true);
    });

    it('rejects completion when steps are unresolved', async () => {
      prisma.brand.findUnique.mockResolvedValue({
        ...baseBrand,
        instagramSkippedAt: null,
      });

      await expect(service.completeBrandOnboarding('brand-1')).rejects.toThrow(
        BadRequestException,
      );
      expect(prisma.brand.update).not.toHaveBeenCalled();
    });

    it('rejects when onboarding is already completed', async () => {
      prisma.brand.findUnique.mockResolvedValue({
        ...baseBrand,
        onboardingCompletedAt: new Date('2026-01-03'),
      });

      await expect(service.completeBrandOnboarding('brand-1')).rejects.toThrow(
        BadRequestException,
      );
    });

    it('rejects an unknown brand', async () => {
      prisma.brand.findUnique.mockResolvedValue(null);

      await expect(service.completeBrandOnboarding('missing')).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe('getUserOnboarding', () => {
    it('returns pending steps for a new user without brand', async () => {
      prisma.user.findUnique.mockResolvedValue({
        id: 'user-1',
        emailVerifiedAt: null,
        onboardingCompletedAt: null,
        memberships: [],
      });

      const result = await service.getUserOnboarding('user-1');

      expect(result).toEqual({
        userId: 'user-1',
        completedAt: null,
        steps: [
          { step: OnboardingStep.VERIFY_EMAIL, status: OnboardingStepStatus.PENDING },
          { step: OnboardingStep.CREATE_BRAND, status: OnboardingStepStatus.PENDING },
        ],
      });
    });

    it('returns completed steps for a verified user with a brand', async () => {
      const completedAt = new Date('2026-01-01');
      prisma.user.findUnique.mockResolvedValue({
        id: 'user-1',
        emailVerifiedAt: new Date(),
        onboardingCompletedAt: completedAt,
        memberships: [{ id: 'membership-1' }],
      });

      const result = await service.getUserOnboarding('user-1');

      expect(result.steps).toEqual([
        { step: OnboardingStep.VERIFY_EMAIL, status: OnboardingStepStatus.COMPLETED },
        { step: OnboardingStep.CREATE_BRAND, status: OnboardingStepStatus.COMPLETED },
      ]);
      expect(result.completedAt).toBe(completedAt);
    });

    it('throws when the user does not exist', async () => {
      prisma.user.findUnique.mockResolvedValue(null);

      await expect(service.getUserOnboarding('missing')).rejects.toThrow(
        'User not found',
      );
    });
  });

  describe('getBrandOnboarding', () => {
    const baseBrand = {
      id: 'brand-1',
      onboardingCompletedAt: null,
      novaPoshtaSkippedAt: null,
      instagramSkippedAt: null,
    };

    it('returns CONNECT_NOVA_POSHTA for a new brand', async () => {
      prisma.brand.findUnique.mockResolvedValue(baseBrand);

      const result = await service.getBrandOnboarding('brand-1');

      expect(result).toEqual({
        brandId: 'brand-1',
        completedAt: null,
        completed: false,
        currentStep: OnboardingStep.CONNECT_NOVA_POSHTA,
        steps: [
          { step: OnboardingStep.CONNECT_NOVA_POSHTA, status: OnboardingStepStatus.PENDING },
          { step: OnboardingStep.CONNECT_INSTAGRAM, status: OnboardingStepStatus.UNAVAILABLE },
          { step: OnboardingStep.COMPLETED, status: OnboardingStepStatus.PENDING },
        ],
      });
    });

    it('returns CONNECT_INSTAGRAM when Nova Poshta is skipped', async () => {
      prisma.brand.findUnique.mockResolvedValue({
        ...baseBrand,
        novaPoshtaSkippedAt: new Date('2026-01-02'),
      });

      const result = await service.getBrandOnboarding('brand-1');

      expect(result.currentStep).toBe(OnboardingStep.CONNECT_INSTAGRAM);
      expect(result.completed).toBe(false);
      expect(result.steps[0].status).toBe(OnboardingStepStatus.SKIPPED);
      expect(result.steps[1].status).toBe(OnboardingStepStatus.PENDING);
    });

    it('returns COMPLETED when both integrations are skipped', async () => {
      const skippedAt = new Date('2026-01-02');
      prisma.brand.findUnique.mockResolvedValue({
        ...baseBrand,
        novaPoshtaSkippedAt: skippedAt,
        instagramSkippedAt: skippedAt,
      });

      const result = await service.getBrandOnboarding('brand-1');

      expect(result.completed).toBe(true);
      expect(result.currentStep).toBe(OnboardingStep.COMPLETED);
      expect(result.steps[2].status).toBe(OnboardingStepStatus.COMPLETED);
    });

    it('keeps previously completed onboarding completed', async () => {
      const completedAt = new Date('2026-01-03');
      prisma.brand.findUnique.mockResolvedValue({
        ...baseBrand,
        onboardingCompletedAt: completedAt,
      });

      const result = await service.getBrandOnboarding('brand-1');

      expect(result.completed).toBe(true);
      expect(result.currentStep).toBe(OnboardingStep.COMPLETED);
      expect(result.completedAt).toBe(completedAt);
      expect(result.steps[2].status).toBe(OnboardingStepStatus.COMPLETED);
    });

    it('resolves progress independently per brand', async () => {
      prisma.brand.findUnique.mockImplementation(async (args: any) => {
        if (args.where.id === 'brand-1') {
          return { ...baseBrand, id: 'brand-1' };
        }
        return {
          ...baseBrand,
          id: 'brand-2',
          novaPoshtaSkippedAt: new Date('2026-01-02'),
          instagramSkippedAt: new Date('2026-01-02'),
        };
      });

      const brandOne = await service.getBrandOnboarding('brand-1');
      const brandTwo = await service.getBrandOnboarding('brand-2');

      expect(brandOne.currentStep).toBe(OnboardingStep.CONNECT_NOVA_POSHTA);
      expect(brandOne.completed).toBe(false);
      expect(brandTwo.currentStep).toBe(OnboardingStep.COMPLETED);
      expect(brandTwo.completed).toBe(true);
    });

    it('scopes queries strictly to the requested brand id', async () => {
      prisma.brand.findUnique.mockResolvedValue(baseBrand);

      await service.getBrandOnboarding('brand-9');

      expect(prisma.brand.findUnique).toHaveBeenCalledWith({
        where: { id: 'brand-9' },
        select: {
          id: true,
          onboardingCompletedAt: true,
          novaPoshtaSkippedAt: true,
          instagramSkippedAt: true,
        },
      });
    });

    it('throws when the brand does not exist', async () => {
      prisma.brand.findUnique.mockResolvedValue(null);

      await expect(service.getBrandOnboarding('missing')).rejects.toThrow(
        NotFoundException,
      );
    });
  });
});
