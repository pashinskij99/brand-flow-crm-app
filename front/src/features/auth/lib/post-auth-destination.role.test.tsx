import { describe, it, expect, vi, beforeEach } from 'vitest';
import { QueryClient } from '@tanstack/react-query';
import { AxiosError } from 'axios';
import { resolvePostAuthDestination } from './post-auth-redirect';
import { authApi } from '../api/auth.api';
import type { BrandMembership, MeResponse } from '../types/auth.types';

/**
 * BF step 04 regression: the single-brand post-login resolver must be
 * role-aware, exactly like the onboarding gate. Brand onboarding is an
 * owner-only concern (Steps 2–3 trigger owner-only writes), so a
 * MEMBER or MANAGER of the sole brand must never cause the owner-only
 * brand onboarding read — not via prefetch, not via fetchQuery.
 */

vi.mock('../api/auth.api', () => ({
  authApi: {
    getCurrentUser: vi.fn(),
    getUserOnboardingStatus: vi.fn(),
    getBrandOnboarding: vi.fn(),
  },
}));

const me = authApi.getCurrentUser as ReturnType<typeof vi.fn>;
const userStatus = authApi.getUserOnboardingStatus as ReturnType<typeof vi.fn>;
const brandStatus = authApi.getBrandOnboarding as ReturnType<typeof vi.fn>;

const membership = (
  brandId: string,
  role: BrandMembership['role'],
): BrandMembership => ({
  brandId,
  brandName: `Brand ${brandId}`,
  brandSlug: brandId,
  role,
});

const userWith = (memberships: BrandMembership[]): MeResponse => ({
  id: 'u1',
  email: 'user@example.test',
  role: 'USER',
  isEmailVerified: true,
  memberships,
});

const completedUserOnboarding = {
  completed: true,
  currentStep: 'COMPLETED',
  canSkip: false,
  steps: [],
};

const incompleteBrandOnboarding = {
  completed: false,
  currentStep: 'CONNECT_NOVA_POSHTA',
  canSkip: true,
  steps: [],
};

function createClient() {
  return new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  me.mockResolvedValue({ data: userWith([membership('b1', 'OWNER')]) });
  userStatus.mockResolvedValue({ data: completedUserOnboarding });
  brandStatus.mockResolvedValue({ data: incompleteBrandOnboarding });
});

describe('resolvePostAuthDestination role-aware brand onboarding', () => {
  it('MEMBER with one incomplete brand never reads brand onboarding and goes to dashboard', async () => {
    me.mockResolvedValue({
      data: userWith([membership('b1', 'MEMBER')]),
    });

    const destination = await resolvePostAuthDestination(createClient());

    expect(destination).toBe('/dashboard');
    expect(brandStatus).not.toHaveBeenCalled();
  });

  it('MANAGER with one incomplete brand never reads brand onboarding and goes to dashboard', async () => {
    me.mockResolvedValue({
      data: userWith([membership('b1', 'MANAGER')]),
    });

    const destination = await resolvePostAuthDestination(createClient());

    expect(destination).toBe('/dashboard');
    expect(brandStatus).not.toHaveBeenCalled();
  });

  it('OWNER with one incomplete brand still reads brand onboarding and routes to onboarding', async () => {
    me.mockResolvedValue({
      data: userWith([membership('b1', 'OWNER')]),
    });

    const destination = await resolvePostAuthDestination(createClient());

    expect(destination).toBe('/onboarding');
    expect(brandStatus).toHaveBeenCalledTimes(1);
    expect(brandStatus).toHaveBeenCalledWith('b1');
  });

  it('OWNER with one completed brand reads brand onboarding and routes to dashboard', async () => {
    me.mockResolvedValue({
      data: userWith([membership('b1', 'OWNER')]),
    });
    brandStatus.mockResolvedValue({
      data: { completed: true, currentStep: 'COMPLETED', canSkip: false, steps: [] },
    });

    const destination = await resolvePostAuthDestination(createClient());

    expect(destination).toBe('/dashboard');
    expect(brandStatus).toHaveBeenCalledTimes(1);
  });

  it('mixed roles across brands: the selected sole membership decides', async () => {
    // A single membership whose role is MEMBER — even if the user
    // could own another brand in a different scenario — never triggers
    // the owner-only read for the non-owned brand.
    me.mockResolvedValue({
      data: userWith([membership('b1', 'MEMBER')]),
    });

    const destination = await resolvePostAuthDestination(createClient());

    expect(destination).toBe('/dashboard');
    expect(brandStatus).not.toHaveBeenCalled();
  });

  it('several memberships still route to selection without any brand read', async () => {
    me.mockResolvedValue({
      data: userWith([membership('b1', 'OWNER'), membership('b2', 'MEMBER')]),
    });

    const destination = await resolvePostAuthDestination(createClient());

    expect(destination).toBe('/brands/select');
    expect(brandStatus).not.toHaveBeenCalled();
  });

  it('zero memberships route to dashboard without any brand read', async () => {
    me.mockResolvedValue({ data: userWith([]) });

    const destination = await resolvePostAuthDestination(createClient());

    expect(destination).toBe('/dashboard');
    expect(brandStatus).not.toHaveBeenCalled();
  });

  it('unverified users route to verification before any brand read', async () => {
    me.mockResolvedValue({
      data: { ...userWith([membership('b1', 'OWNER')]), isEmailVerified: false },
    });

    const destination = await resolvePostAuthDestination(createClient());

    expect(destination).toBe('/auth/verify-email');
    expect(brandStatus).not.toHaveBeenCalled();
  });

  it('incomplete personal onboarding routes to onboarding before any brand read', async () => {
    userStatus.mockResolvedValue({
      data: {
        completed: false,
        currentStep: 'CREATE_BRAND',
        canSkip: false,
        steps: [],
      },
    });

    const destination = await resolvePostAuthDestination(createClient());

    expect(destination).toBe('/onboarding');
    expect(brandStatus).not.toHaveBeenCalled();
  });

  it('does not route on a failed profile query', async () => {
    me.mockRejectedValue(
      new AxiosError('outage', '500', undefined, undefined, {
        status: 500, data: {}, headers: {}, config: {},
      } as never),
    );

    await expect(
      resolvePostAuthDestination(createClient()),
    ).rejects.toBeTruthy();
    expect(brandStatus).not.toHaveBeenCalled();
  });

  it('does not route on a failed user onboarding query', async () => {
    userStatus.mockRejectedValue(
      new AxiosError('outage', '500', undefined, undefined, {
        status: 500, data: {}, headers: {}, config: {},
      } as never),
    );

    await expect(
      resolvePostAuthDestination(createClient()),
    ).rejects.toBeTruthy();
    expect(brandStatus).not.toHaveBeenCalled();
  });

  it('waits for membership data: a delayed profile resolves before routing', async () => {
    let resolveProfile: (value: unknown) => void = () => {};
    me.mockReturnValueOnce(
      new Promise((resolve) => {
        resolveProfile = resolve;
      }),
    );

    const pending = resolvePostAuthDestination(createClient());
    resolveProfile({ data: userWith([membership('b1', 'MEMBER')]) });
    const destination = await pending;

    expect(destination).toBe('/dashboard');
    expect(brandStatus).not.toHaveBeenCalled();
  });

  it('revocation: a membership that disappears routes to dashboard without a brand read', async () => {
    // First resolution had a sole OWNER membership; the membership was
    // then revoked. The fresh profile has no memberships.
    me.mockResolvedValue({ data: userWith([]) });

    const destination = await resolvePostAuthDestination(createClient());

    expect(destination).toBe('/dashboard');
    expect(brandStatus).not.toHaveBeenCalled();
  });

  it('reload: a second resolution for the same MEMBER performs no additional brand read', async () => {
    me.mockResolvedValue({
      data: userWith([membership('b1', 'MEMBER')]),
    });

    const client = createClient();
    await resolvePostAuthDestination(client);
    await resolvePostAuthDestination(client);

    expect(brandStatus).not.toHaveBeenCalled();
  });

  it('direct entry (cached queries): a cached MEMBER profile routes without any brand read', async () => {
    me.mockResolvedValue({
      data: userWith([membership('b1', 'MEMBER')]),
    });
    const client = createClient();
    // Simulate a page that already cached the profile and user status
    // (e.g. the dashboard gate ran first). staleTime 0 revalidates,
    // but the fresh data is still MEMBER-only.
    client.setQueryData(['auth', 'me'], userWith([membership('b1', 'MEMBER')]));
    client.setQueryData(['onboarding', 'status'], completedUserOnboarding);

    const destination = await resolvePostAuthDestination(client);

    expect(destination).toBe('/dashboard');
    expect(brandStatus).not.toHaveBeenCalled();
  });
});
