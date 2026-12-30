import { describe, it, expect } from 'vitest';
import { resolvePostAuthRedirect } from './post-auth-redirect';
import type { BrandMembership, UserOnboardingStatusResponse } from '../types/auth.types';

const onboarding = (completed: boolean): UserOnboardingStatusResponse => ({
  completed,
  currentStep: completed ? 'COMPLETED' : 'CREATE_BRAND',
  canSkip: false,
  steps: [],
});

const m = (brandId: string): BrandMembership => ({
  brandId,
  brandName: `Brand ${brandId}`,
  brandSlug: brandId,
  role: 'OWNER',
});

const user = (memberships: BrandMembership[], verified = true) => ({
  isEmailVerified: verified,
  memberships,
});

describe('resolvePostAuthRedirect (shared pure decision)', () => {
  it('verification has priority over everything', () => {
    expect(
      resolvePostAuthRedirect({
        user: user([m('b1')], false),
        onboarding: onboarding(false),
      }),
    ).toBe('/auth/verify-email');
  });

  it('incomplete user onboarding routes to onboarding', () => {
    expect(
      resolvePostAuthRedirect({
        user: user([]),
        onboarding: onboarding(false),
      }),
    ).toBe('/onboarding');
  });

  it('zero brands with completed onboarding routes to dashboard', () => {
    expect(
      resolvePostAuthRedirect({
        user: user([]),
        onboarding: onboarding(true),
      }),
    ).toBe('/dashboard');
  });

  it('one brand with incomplete brand onboarding routes to onboarding', () => {
    expect(
      resolvePostAuthRedirect({
        user: user([m('b1')]),
        onboarding: onboarding(true),
        brandOnboarding: { completed: false },
      }),
    ).toBe('/onboarding');
  });

  it('one brand with completed onboarding routes to dashboard', () => {
    expect(
      resolvePostAuthRedirect({
        user: user([m('b1')]),
        onboarding: onboarding(true),
        brandOnboarding: { completed: true },
      }),
    ).toBe('/dashboard');
  });

  it('several brands without a choice route to selection, not an arbitrary brand', () => {
    expect(
      resolvePostAuthRedirect({
        user: user([m('b1'), m('b2')]),
        onboarding: onboarding(true),
        brandOnboarding: { completed: false },
      }),
    ).toBe('/brands/select');
  });

  it('missing brand onboarding data is not confused with incomplete onboarding', () => {
    // brandOnboarding absent (not fetched) → dashboard, not onboarding.
    expect(
      resolvePostAuthRedirect({
        user: user([m('b1')]),
        onboarding: onboarding(true),
      }),
    ).toBe('/dashboard');
  });

  it('a MEMBER sole membership never routes to onboarding even with incomplete brand onboarding', () => {
    expect(
      resolvePostAuthRedirect({
        user: user([{ ...m('b1'), role: 'MEMBER' }]),
        onboarding: onboarding(true),
        brandOnboarding: { completed: false },
      }),
    ).toBe('/dashboard');
  });

  it('a MANAGER sole membership never routes to onboarding even with incomplete brand onboarding', () => {
    expect(
      resolvePostAuthRedirect({
        user: user([{ ...m('b1'), role: 'MANAGER' }]),
        onboarding: onboarding(true),
        brandOnboarding: { completed: false },
      }),
    ).toBe('/dashboard');
  });

  it('an OWNER sole membership still routes to onboarding when brand onboarding is incomplete', () => {
    expect(
      resolvePostAuthRedirect({
        user: user([m('b1')]),
        onboarding: onboarding(true),
        brandOnboarding: { completed: false },
      }),
    ).toBe('/onboarding');
  });
});
