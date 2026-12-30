/**
 * Strongly typed onboarding enums shared by user-level and brand-level
 * onboarding flows.
 */

export enum OnboardingStep {
  VERIFY_EMAIL = 'VERIFY_EMAIL',
  CREATE_BRAND = 'CREATE_BRAND',
  CONNECT_NOVA_POSHTA = 'CONNECT_NOVA_POSHTA',
  CONNECT_INSTAGRAM = 'CONNECT_INSTAGRAM',
  COMPLETED = 'COMPLETED',
}

export enum OnboardingStepStatus {
  PENDING = 'PENDING',
  COMPLETED = 'COMPLETED',
  SKIPPED = 'SKIPPED',
  UNAVAILABLE = 'UNAVAILABLE',
}
