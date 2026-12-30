import { Injectable, BadRequestException, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service.js';
import {
  OnboardingStep,
  OnboardingStepStatus,
} from './onboarding.enums.js';
import {
  UserOnboardingResponseDto,
  BrandOnboardingResponseDto,
  UserOnboardingStatusResponseDto,
  OnboardingStepDto,
} from './dto/onboarding-response.dto.js';

@Injectable()
export class OnboardingService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Resolves the aggregate onboarding status for GET /onboarding/status.
   *
   * - Unverified user → VERIFY_EMAIL.
   * - Verified user with incomplete onboarding and no brand → CREATE_BRAND.
   * - User who completed onboarding (or was invited into an existing brand,
   *   i.e. has a membership) → COMPLETED.
   *
   * Invited members are never forced to create a brand: any membership
   * counts as brand onboarding progress.
   */
  async getUserOnboardingStatus(userId: string): Promise<UserOnboardingStatusResponseDto> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        emailVerifiedAt: true,
        onboardingCompletedAt: true,
        memberships: { select: { id: true } },
      },
    });

    if (!user) {
      throw new Error('User not found');
    }

    const hasBrand = user.memberships.length > 0;
    const completed =
      !!user.onboardingCompletedAt ||
      (!!user.emailVerifiedAt && hasBrand);

    let currentStep: OnboardingStep;
    if (!user.emailVerifiedAt) {
      currentStep = OnboardingStep.VERIFY_EMAIL;
    } else if (!hasBrand && !user.onboardingCompletedAt) {
      currentStep = OnboardingStep.CREATE_BRAND;
    } else {
      currentStep = OnboardingStep.COMPLETED;
    }

    const canSkip =
      currentStep === OnboardingStep.CREATE_BRAND;

    const steps: OnboardingStepDto[] = [
      {
        step: OnboardingStep.VERIFY_EMAIL,
        status: user.emailVerifiedAt
          ? OnboardingStepStatus.COMPLETED
          : OnboardingStepStatus.PENDING,
      },
      {
        step: OnboardingStep.CREATE_BRAND,
        status: hasBrand
          ? OnboardingStepStatus.COMPLETED
          : user.onboardingCompletedAt
            ? OnboardingStepStatus.SKIPPED
            : OnboardingStepStatus.PENDING,
      },
      {
        step: OnboardingStep.COMPLETED,
        status: completed
          ? OnboardingStepStatus.COMPLETED
          : OnboardingStepStatus.PENDING,
      },
    ];

    return {
      completed,
      currentStep,
      canSkip,
      steps,
    };
  }

  /**
   * Marks brand creation as skipped for a verified, brandless user by
   * setting User.onboardingCompletedAt. Idempotent: repeated requests
   * succeed without changing the timestamp. No brand or membership is
   * created; the user can still create a brand or accept an invitation
   * later. Invalid transitions (unverified user, user with a brand) are
   * rejected.
   */
  async skipBrandCreation(userId: string): Promise<UserOnboardingStatusResponseDto> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        emailVerifiedAt: true,
        onboardingCompletedAt: true,
        memberships: { select: { id: true } },
      },
    });

    if (!user) {
      throw new NotFoundException('User not found');
    }

    if (!user.emailVerifiedAt) {
      throw new BadRequestException(
        'Email must be verified before skipping brand creation',
      );
    }

    if (user.memberships.length > 0) {
      throw new BadRequestException(
        'Onboarding is already completed through a brand membership',
      );
    }

    // Idempotent: only set the timestamp when onboarding is incomplete.
    if (!user.onboardingCompletedAt) {
      await this.prisma.user.update({
        where: { id: userId },
        data: { onboardingCompletedAt: new Date() },
      });
    }

    return this.getUserOnboardingStatus(userId);
  }

  /**
   * Marks the Nova Poshta integration step as skipped. Idempotent: an
   * existing timestamp is never overwritten. Onboarding must not already
   * be completed. Returns updated progress.
   */
  async skipNovaPoshta(brandId: string): Promise<BrandOnboardingResponseDto> {
    return this.skipIntegrationStep(brandId, 'novaPoshtaSkippedAt');
  }

  /**
   * Marks the Instagram integration step as skipped. Invalid while the
   * Nova Poshta step is unresolved (transition order enforced).
   * Idempotent. Returns updated progress.
   */
  async skipInstagram(brandId: string): Promise<BrandOnboardingResponseDto> {
    const brand = await this.requireIncompleteOnboarding(brandId);

    if (!brand.novaPoshtaSkippedAt) {
      throw new BadRequestException(
        'Nova Poshta step must be resolved before skipping Instagram',
      );
    }

    if (!brand.instagramSkippedAt) {
      await this.prisma.brand.update({
        where: { id: brandId },
        data: { instagramSkippedAt: new Date() },
      });
    }

    return this.finalizeAndGetBrandOnboarding(brandId);
  }

  /**
   * Explicitly completes brand onboarding. Only valid when both
   * integration steps are resolved (skipped or connected); otherwise the
   * completion is invalid. Idempotent. Persists
   * Brand.onboardingCompletedAt.
   */
  async completeBrandOnboarding(brandId: string): Promise<BrandOnboardingResponseDto> {
    const brand = await this.requireIncompleteOnboarding(brandId);

    if (!brand.novaPoshtaSkippedAt || !brand.instagramSkippedAt) {
      throw new BadRequestException(
        'All onboarding steps must be resolved before completing onboarding',
      );
    }

    await this.prisma.brand.update({
      where: { id: brandId },
      data: { onboardingCompletedAt: new Date() },
    });

    return this.getBrandOnboarding(brandId);
  }

  private async skipIntegrationStep(
    brandId: string,
    field: 'novaPoshtaSkippedAt',
  ): Promise<BrandOnboardingResponseDto> {
    const brand = await this.requireIncompleteOnboarding(brandId);

    if (!brand[field]) {
      await this.prisma.brand.update({
        where: { id: brandId },
        data: { [field]: new Date() },
      });
    }

    return this.finalizeAndGetBrandOnboarding(brandId);
  }

  /**
   * Loads the brand and rejects invalid transitions: unknown brand or
   * already-completed onboarding.
   */
  private async requireIncompleteOnboarding(brandId: string) {
    const brand = await this.prisma.brand.findUnique({
      where: { id: brandId },
      select: {
        id: true,
        onboardingCompletedAt: true,
        novaPoshtaSkippedAt: true,
        instagramSkippedAt: true,
      },
    });

    if (!brand) {
      throw new NotFoundException('Brand not found');
    }

    if (brand.onboardingCompletedAt) {
      throw new BadRequestException('Onboarding is already completed');
    }

    return brand;
  }

  /**
   * Automatically completes onboarding after the final required
   * transition: when both integration steps are resolved, persist
   * Brand.onboardingCompletedAt. Idempotent.
   */
  private async finalizeAndGetBrandOnboarding(
    brandId: string,
  ): Promise<BrandOnboardingResponseDto> {
    const brand = await this.prisma.brand.findUnique({
      where: { id: brandId },
      select: {
        id: true,
        onboardingCompletedAt: true,
        novaPoshtaSkippedAt: true,
        instagramSkippedAt: true,
      },
    });

    if (!brand) {
      throw new NotFoundException('Brand not found');
    }

    if (
      !brand.onboardingCompletedAt &&
      brand.novaPoshtaSkippedAt &&
      brand.instagramSkippedAt
    ) {
      await this.prisma.brand.update({
        where: { id: brandId },
        data: { onboardingCompletedAt: new Date() },
      });
    }

    return this.getBrandOnboarding(brandId);
  }

  /**
   * Resolves user-level onboarding progress. User-level steps are
   * brand-independent: email verification and brand creation.
   */
  async getUserOnboarding(userId: string): Promise<UserOnboardingResponseDto> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        emailVerifiedAt: true,
        onboardingCompletedAt: true,
        memberships: { select: { id: true } },
      },
    });

    if (!user) {
      throw new Error('User not found');
    }

    const steps: OnboardingStepDto[] = [
      {
        step: OnboardingStep.VERIFY_EMAIL,
        status: user.emailVerifiedAt
          ? OnboardingStepStatus.COMPLETED
          : OnboardingStepStatus.PENDING,
      },
      {
        step: OnboardingStep.CREATE_BRAND,
        status: user.memberships.length > 0
          ? OnboardingStepStatus.COMPLETED
          : OnboardingStepStatus.PENDING,
      },
    ];

    return {
      userId: user.id,
      completedAt: user.onboardingCompletedAt,
      steps,
    };
  }

  /**
   * Resolves brand-level onboarding progress for one brand, independently
   * per brand. Step resolution:
   *
   * - New brand → current step CONNECT_NOVA_POSHTA.
   * - Nova Poshta skipped or connected → CONNECT_INSTAGRAM.
   * - Both integrations skipped or connected → COMPLETED.
   * - Previously completed onboarding remains completed.
   *
   * Only persisted skip and completion fields are used; successful
   * external connections are not simulated.
   */
  async getBrandOnboarding(brandId: string): Promise<BrandOnboardingResponseDto> {
    const brand = await this.prisma.brand.findUnique({
      where: { id: brandId },
      select: {
        id: true,
        onboardingCompletedAt: true,
        novaPoshtaSkippedAt: true,
        instagramSkippedAt: true,
      },
    });

    if (!brand) {
      throw new NotFoundException('Brand not found');
    }

    const novaPoshtaDone = !!brand.novaPoshtaSkippedAt;
    const instagramDone = !!brand.instagramSkippedAt;
    const completed =
      !!brand.onboardingCompletedAt || (novaPoshtaDone && instagramDone);

    let currentStep: OnboardingStep;
    if (brand.onboardingCompletedAt) {
      // Previously completed onboarding remains completed.
      currentStep = OnboardingStep.COMPLETED;
    } else if (!novaPoshtaDone) {
      currentStep = OnboardingStep.CONNECT_NOVA_POSHTA;
    } else if (!instagramDone) {
      currentStep = OnboardingStep.CONNECT_INSTAGRAM;
    } else {
      currentStep = OnboardingStep.COMPLETED;
    }

    const steps: OnboardingStepDto[] = [
      {
        step: OnboardingStep.CONNECT_NOVA_POSHTA,
        status: novaPoshtaDone
          ? OnboardingStepStatus.SKIPPED
          : OnboardingStepStatus.PENDING,
      },
      {
        step: OnboardingStep.CONNECT_INSTAGRAM,
        status: instagramDone
          ? OnboardingStepStatus.SKIPPED
          : novaPoshtaDone
            ? OnboardingStepStatus.PENDING
            : OnboardingStepStatus.UNAVAILABLE,
      },
      {
        step: OnboardingStep.COMPLETED,
        status: completed
          ? OnboardingStepStatus.COMPLETED
          : OnboardingStepStatus.PENDING,
      },
    ];

    return {
      brandId: brand.id,
      completedAt: brand.onboardingCompletedAt,
      completed,
      currentStep,
      steps,
    };
  }
}
