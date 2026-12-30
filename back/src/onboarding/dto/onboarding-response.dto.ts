import { OnboardingStep, OnboardingStepStatus } from '../onboarding.enums.js';

/** A single onboarding step with its resolved status. */
export interface OnboardingStepDto {
  step: OnboardingStep;
  status: OnboardingStepStatus;
}

/** User-level onboarding progress (account-wide, brand-independent). */
export interface UserOnboardingResponseDto {
  userId: string;
  completedAt: Date | null;
  steps: OnboardingStepDto[];
}

/** Brand-level onboarding progress for one selected brand. */
export interface BrandOnboardingResponseDto {
  brandId: string;
  completedAt: Date | null;
  completed: boolean;
  currentStep: OnboardingStep;
  steps: OnboardingStepDto[];
}

/**
 * Aggregate user onboarding status for GET /onboarding/status.
 * `canSkip` is true only when the current step is skippable
 * (brand creation for a brandless verified user).
 */
export interface UserOnboardingStatusResponseDto {
  completed: boolean;
  currentStep: OnboardingStep;
  canSkip: boolean;
  steps: OnboardingStepDto[];
}
