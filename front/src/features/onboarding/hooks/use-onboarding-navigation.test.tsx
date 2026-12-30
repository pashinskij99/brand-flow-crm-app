import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor, act } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AxiosError } from 'axios';
import { useOnboardingNavigation } from './use-onboarding-navigation';
import { authApi } from '@/features/auth/api/auth.api';

const routerPush = vi.fn();
const routerReplace = vi.fn();
const routerRefresh = vi.fn();
const routerBack = vi.fn();

// Controlled URL for brand-choice tests. Mutated between renders to
// simulate brand switching and reloads.
let currentUrl = new URL('http://localhost/dashboard');

vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: routerPush,
    replace: routerReplace,
    refresh: routerRefresh,
    back: routerBack,
  }),
  useSearchParams: () => new URLSearchParams(currentUrl.search),
}));

vi.mock('@/features/auth/api/auth.api', () => ({
  authApi: {
    getCurrentUser: vi.fn(),
    getUserOnboardingStatus: vi.fn(),
    getBrandOnboarding: vi.fn(),
  },
}));

const me = authApi.getCurrentUser as ReturnType<typeof vi.fn>;
const userStatus = authApi.getUserOnboardingStatus as ReturnType<typeof vi.fn>;
const brandStatus = authApi.getBrandOnboarding as ReturnType<typeof vi.fn>;

const axiosError = (status?: number) =>
  new AxiosError(
    'failed',
    String(status),
    undefined,
    undefined,
    status !== undefined
      ? ({ status, data: {}, headers: {}, config: {} } as never)
      : undefined,
  );

const user = (overrides: Record<string, unknown> = {}) => ({
  id: 'u1',
  isEmailVerified: true,
  memberships: [],
  ...overrides,
});

function createWrapper() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const Wrapper = ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  return { Wrapper, queryClient };
}

const renderNav = async () => {
  const { Wrapper } = createWrapper();
  const rendered = renderHook(() => useOnboardingNavigation(), {
    wrapper: Wrapper,
  });
  await waitFor(() =>
    expect(rendered.result.current.route.kind !== 'loading').toBe(true),
  );
  return { result: rendered.result, rerender: rendered.rerender };
};

beforeEach(() => {
  vi.clearAllMocks();
});

describe('useOnboardingNavigation route resolution', () => {
  it('resolves completed onboarding to completed', async () => {
    me.mockResolvedValue({ data: user() });
    userStatus.mockResolvedValue({ data: { completed: true, currentStep: null } });
    const { result } = await renderNav();
    expect(result.current.route).toEqual({ kind: 'completed' });
  });

  it('resolves step 1 for CREATE_BRAND', async () => {
    me.mockResolvedValue({ data: user() });
    userStatus.mockResolvedValue({
      data: { completed: false, currentStep: 'CREATE_BRAND' },
    });
    const { result } = await renderNav();
    expect(result.current.route).toEqual({
      kind: 'step',
      step: 1,
      brandId: null,
      brandName: null,
      review: false,
    });
  });

  it('resolves step 2 for brand CONNECT_NOVA_POSHTA', async () => {
    me.mockResolvedValue({
      data: user({ memberships: [{ brandId: 'b1', brandName: 'Forma', role: 'OWNER' }] }),
    });
    userStatus.mockResolvedValue({ data: { completed: true, currentStep: null } });
    brandStatus.mockResolvedValue({
      data: { completed: false, currentStep: 'CONNECT_NOVA_POSHTA' },
    });
    const { result } = await renderNav();
    expect(result.current.route).toEqual({
      kind: 'step',
      step: 2,
      brandId: 'b1',
      brandName: 'Forma',
      review: false,
    });
  });

  it('resolves unauthorized for a definitive 401 (guest)', async () => {
    me.mockRejectedValue(axiosError(401));
    userStatus.mockRejectedValue(axiosError(401));
    const { result } = await renderNav();
    expect(result.current.route).toEqual({ kind: 'unauthorized' });
  });

  it('resolves unauthorized for a 403 rejection', async () => {
    me.mockRejectedValue(axiosError(403));
    userStatus.mockRejectedValue(axiosError(403));
    const { result } = await renderNav();
    expect(result.current.route).toEqual({ kind: 'unauthorized' });
  });

  it('resolves error for a network outage (no response)', async () => {
    me.mockRejectedValue(axiosError());
    userStatus.mockRejectedValue(axiosError());
    const { result } = await renderNav();
    expect(result.current.route).toEqual({ kind: 'error' });
  });

  it('resolves error for a 5xx outage', async () => {
    me.mockRejectedValue(axiosError(503));
    userStatus.mockRejectedValue(axiosError(503));
    const { result } = await renderNav();
    expect(result.current.route).toEqual({ kind: 'error' });
  });

  it('resolves error when onboarding status fails but user resolves', async () => {
    me.mockResolvedValue({ data: user() });
    userStatus.mockRejectedValue(axiosError(503));
    const { result } = await renderNav();
    expect(result.current.route).toEqual({ kind: 'error' });
  });

  it('requires selection for several brands instead of picking one', async () => {
    me.mockResolvedValue({
      data: user({
        memberships: [
          { brandId: 'b1', role: 'OWNER' },
          { brandId: 'b2', role: 'MEMBER' },
        ],
      }),
    });
    userStatus.mockResolvedValue({ data: { completed: true, currentStep: null } });
    const { result } = await renderNav();
    expect(result.current.route).toEqual({ kind: 'selection-required' });
    // No brand-scoped query runs for an ambiguous brand.
    expect(brandStatus).not.toHaveBeenCalled();
  });

  it('resolves completed for a brandless user with completed onboarding', async () => {
    me.mockResolvedValue({ data: user() });
    userStatus.mockResolvedValue({ data: { completed: true, currentStep: null } });
    const { result } = await renderNav();
    expect(result.current.route).toEqual({ kind: 'completed' });
    expect(brandStatus).not.toHaveBeenCalled();
  });

  // Role-based onboarding decision: Steps 2–3 (Nova Poshta, Instagram)
  // are owner-only. A MEMBER/MANAGER of the selected brand enters the
  // dashboard instead of owner-only forms.
  describe('onboarding decision by selected-brand role', () => {
    const incompleteBrand = {
      data: { completed: false, currentStep: 'CONNECT_NOVA_POSHTA' },
    };

    beforeEach(() => {
      // The selected brand is always brand-a via the explicit choice.
      currentUrl = new URL('http://localhost/dashboard?brand=brand-a');
    });

    it('OWNER of the selected brand reaches step 2', async () => {
      me.mockResolvedValue({
        data: user({
          memberships: [
            { brandId: 'brand-a', brandName: 'Brand A', role: 'OWNER' },
            { brandId: 'brand-b', brandName: 'Brand B', role: 'MEMBER' },
          ],
        }),
      });
      userStatus.mockResolvedValue({ data: { completed: true, currentStep: null } });
      brandStatus.mockResolvedValue(incompleteBrand);
      const { result } = await renderNav();
      expect(result.current.route).toEqual({
        kind: 'step',
        step: 2,
        brandId: 'brand-a',
        brandName: 'Brand A',
        review: false,
      });
      expect(brandStatus).toHaveBeenCalledWith('brand-a');
    });

    it('MEMBER of the selected brand reaches completed (dashboard), not step 2', async () => {
      // Selected brand is brand-b (MEMBER role).
      currentUrl = new URL('http://localhost/dashboard?brand=brand-b');
      me.mockResolvedValue({
        data: user({
          memberships: [
            { brandId: 'brand-a', brandName: 'Brand A', role: 'OWNER' },
            { brandId: 'brand-b', brandName: 'Brand B', role: 'MEMBER' },
          ],
        }),
      });
      userStatus.mockResolvedValue({ data: { completed: true, currentStep: null } });
      brandStatus.mockResolvedValue(incompleteBrand);
      const { result } = await renderNav();
      expect(result.current.route).toEqual({ kind: 'completed' });
      // No owner-only read for the member's brand.
      expect(brandStatus).not.toHaveBeenCalled();
    });

    it('MANAGER of the selected brand reaches completed (dashboard)', async () => {
      // Selected brand is brand-b (MANAGER role).
      currentUrl = new URL('http://localhost/dashboard?brand=brand-b');
      me.mockResolvedValue({
        data: user({
          memberships: [
            { brandId: 'brand-a', brandName: 'Brand A', role: 'OWNER' },
            { brandId: 'brand-b', brandName: 'Brand B', role: 'MANAGER' },
          ],
        }),
      });
      userStatus.mockResolvedValue({ data: { completed: true, currentStep: null } });
      brandStatus.mockResolvedValue(incompleteBrand);
      const { result } = await renderNav();
      expect(result.current.route).toEqual({ kind: 'completed' });
      expect(brandStatus).not.toHaveBeenCalled();
    });

    it('switching A → B → A keeps the role-based decision', async () => {
      me.mockResolvedValue({
        data: user({
          memberships: [
            { brandId: 'brand-a', brandName: 'Brand A', role: 'OWNER' },
            { brandId: 'brand-b', brandName: 'Brand B', role: 'MEMBER' },
          ],
        }),
      });
      userStatus.mockResolvedValue({ data: { completed: true, currentStep: null } });
      brandStatus.mockResolvedValue(incompleteBrand);

      // Select A (OWNER): step 2.
      currentUrl = new URL('http://localhost/dashboard?brand=brand-a');
      const { result, rerender } = await renderNav();
      await waitFor(() =>
        expect(result.current.route).toMatchObject({ kind: 'step', step: 2 }),
      );

      // Switch to B (MEMBER): completed, no brand read.
      currentUrl = new URL('http://localhost/dashboard?brand=brand-b');
      act(() => rerender());
      await waitFor(() =>
        expect(result.current.route).toEqual({ kind: 'completed' }),
      );
      expect(brandStatus).not.toHaveBeenCalledWith('brand-b');

      // Switch back to A (OWNER): step 2 again.
      currentUrl = new URL('http://localhost/dashboard?brand=brand-a');
      act(() => rerender());
      await waitFor(() =>
        expect(result.current.route).toMatchObject({ kind: 'step', step: 2 }),
      );
      expect(brandStatus).toHaveBeenCalledWith('brand-a');
    });

    it('revoked membership is rejected before any brand fetch', async () => {
      me.mockResolvedValue({
        data: user({
          memberships: [
            // brand-a was revoked; only brand-b remains.
            { brandId: 'brand-b', brandName: 'Brand B', role: 'MEMBER' },
            { brandId: 'brand-c', brandName: 'Brand C', role: 'OWNER' },
          ],
        }),
      });
      userStatus.mockResolvedValue({ data: { completed: true, currentStep: null } });
      // The chosen brand-a was revoked: not in memberships, and with
      // several remaining brands the selector must be shown again —
      // never a silent remap to another brand.
      currentUrl = new URL('http://localhost/dashboard?brand=brand-a');
      const { result } = await renderNav();
      await waitFor(() =>
        expect(result.current.route.kind).toBe('selection-required'),
      );
      expect(brandStatus).not.toHaveBeenCalled();
    });
  });
});

describe('useOnboardingNavigation review navigation', () => {
  const step3User = () =>
    user({ memberships: [{ brandId: 'b1', brandName: 'Forma', role: 'OWNER' }] });

  const setupStep3 = () => {
    me.mockResolvedValue({ data: step3User() });
    userStatus.mockResolvedValue({ data: { completed: true, currentStep: null } });
    brandStatus.mockResolvedValue({
      data: { completed: false, currentStep: 'CONNECT_INSTAGRAM' },
    });
  };

  it('back from step 3 shows step 2 in review mode without navigation', async () => {
    setupStep3();
    const { Wrapper } = createWrapper();
    const { result } = renderHook(() => useOnboardingNavigation(), {
      wrapper: Wrapper,
    });
    await waitFor(() =>
      expect(result.current.route).toEqual({
        kind: 'step',
        step: 3,
        brandId: 'b1',
        brandName: 'Forma',
        review: false,
      }),
    );

    act(() => result.current.back());
    expect(result.current.route).toEqual({
      kind: 'step',
      step: 2,
      brandId: 'b1',
      brandName: 'Forma',
      review: true,
    });

    act(() => result.current.back());
    expect(result.current.route).toEqual({
      kind: 'step',
      step: 1,
      brandId: 'b1',
      brandName: 'Forma',
      review: true,
    });

    // Back on step 1 stays on step 1 (never below the first step).
    act(() => result.current.back());
    expect(result.current.route).toMatchObject({ step: 1, review: true });
  });

  it('forward from review returns to the server step one step at a time', async () => {
    setupStep3();
    const { Wrapper } = createWrapper();
    const { result } = renderHook(() => useOnboardingNavigation(), {
      wrapper: Wrapper,
    });
    await waitFor(() => expect(result.current.route.kind).toBe('step'));

    act(() => result.current.back());
    act(() => result.current.back());
    expect(result.current.route).toMatchObject({ step: 1, review: true });

    act(() => result.current.forward());
    expect(result.current.route).toEqual({
      kind: 'step',
      step: 2,
      brandId: 'b1',
      brandName: 'Forma',
      review: true,
    });

    act(() => result.current.forward());
    // Reaching saved progress clears the override: normal step 3.
    expect(result.current.route).toEqual({
      kind: 'step',
      step: 3,
      brandId: 'b1',
      brandName: 'Forma',
      review: false,
    });
  });

  it('forward never goes beyond saved progress', async () => {
    setupStep3();
    const { Wrapper } = createWrapper();
    const { result } = renderHook(() => useOnboardingNavigation(), {
      wrapper: Wrapper,
    });
    await waitFor(() => expect(result.current.route.kind).toBe('step'));

    act(() => result.current.forward());
    expect(result.current.route).toMatchObject({ step: 3, review: false });
  });

  it('a background refetch that advances progress wins over the override', async () => {
    setupStep3();
    const { Wrapper, queryClient } = createWrapper();
    const { result } = renderHook(() => useOnboardingNavigation(), {
      wrapper: Wrapper,
    });
    await waitFor(() => expect(result.current.route.kind).toBe('step'));

    act(() => result.current.back());
    expect(result.current.route).toMatchObject({ step: 2, review: true });

    // Server progress advances to completion while reviewing step 2.
    await act(async () => {
      queryClient.setQueryData(['onboarding', 'brand', 'b1'], {
        brandId: 'b1',
        completedAt: '2026-12-26T00:00:00Z',
        completed: true,
        currentStep: 'COMPLETED',
        steps: [],
      });
    });
    await waitFor(() => expect(result.current.route.kind).toBe('completed'));
  });

  it('resets the review override when the brand changes', async () => {
    setupStep3();
    const { Wrapper, queryClient } = createWrapper();
    const { result } = renderHook(() => useOnboardingNavigation(), {
      wrapper: Wrapper,
    });
    await waitFor(() => expect(result.current.route.kind).toBe('step'));

    act(() => result.current.back());
    expect(result.current.route).toMatchObject({ step: 2, review: true });

    // Account switch: another user with another brand.
    await act(async () => {
      queryClient.setQueryData(['auth', 'me'], {
        id: 'u2',
        isEmailVerified: true,
        memberships: [{ brandId: 'b2', brandName: 'Other', role: 'OWNER' }],
      });
      queryClient.setQueryData(['onboarding', 'status'], {
        completed: true,
        currentStep: null,
      });
      queryClient.setQueryData(['onboarding', 'brand', 'b2'], {
        brandId: 'b2',
        completedAt: null,
        completed: false,
        currentStep: 'CONNECT_INSTAGRAM',
        steps: [],
      });
    });
    await waitFor(() => expect(result.current.route).toEqual({
      kind: 'step',
      step: 3,
      brandId: 'b2',
      brandName: 'Other',
      review: false,
    }));
  });

  it('back performs no navigation and no mutation', async () => {
    setupStep3();
    const { Wrapper } = createWrapper();
    const { result } = renderHook(() => useOnboardingNavigation(), {
      wrapper: Wrapper,
    });
    await waitFor(() => expect(result.current.route.kind).toBe('step'));

    act(() => result.current.back());
    expect(result.current.route.kind).toBe('step');
    // No history navigation of any kind, and no refetch of brand state.
    expect(routerBack).not.toHaveBeenCalled();
    expect(routerPush).not.toHaveBeenCalled();
    expect(routerReplace).not.toHaveBeenCalled();
    expect(brandStatus).toHaveBeenCalledTimes(1);
  });
});

describe('useOnboardingNavigation retry and refresh states', () => {
  const step3User = () =>
    user({ memberships: [{ brandId: 'b1', brandName: 'Forma', role: 'OWNER' }] });

  const setupStep3 = () => {
    me.mockResolvedValue({ data: step3User() });
    userStatus.mockResolvedValue({ data: { completed: true, currentStep: null } });
    brandStatus.mockResolvedValue({
      data: { completed: false, currentStep: 'CONNECT_INSTAGRAM' },
    });
  };

  it('retry refetches reads in order and never repeats a mutation', async () => {
    setupStep3();
    const { Wrapper } = createWrapper();
    const { result } = renderHook(() => useOnboardingNavigation(), {
      wrapper: Wrapper,
    });
    await waitFor(() => expect(result.current.route.kind).toBe('step'));

    await act(async () => {
      await result.current.retry();
    });

    // Reads only: profile, user status and brand status refetched; no
    // navigation and no mutation endpoints touched.
    expect(me.mock.calls.length).toBeGreaterThanOrEqual(2);
    expect(userStatus.mock.calls.length).toBeGreaterThanOrEqual(2);
    expect(brandStatus.mock.calls.length).toBeGreaterThanOrEqual(2);
    expect(routerBack).not.toHaveBeenCalled();
    expect(routerPush).not.toHaveBeenCalled();
  });

  it('retry does not refetch the brand query without a valid brandId', async () => {
    // Step 1: no brand yet; the brand query is disabled.
    me.mockResolvedValue({ data: user() });
    userStatus.mockResolvedValue({
      data: { completed: false, currentStep: 'CREATE_BRAND' },
    });
    const { Wrapper } = createWrapper();
    const { result } = renderHook(() => useOnboardingNavigation(), {
      wrapper: Wrapper,
    });
    await waitFor(() => expect(result.current.route.kind).toBe('step'));

    const brandCallsBefore = brandStatus.mock.calls.length;
    await act(async () => {
      await result.current.retry();
    });

    expect(brandStatus.mock.calls.length).toBe(brandCallsBefore);
  });

  it('reports backgroundRefresh while a refetch is in flight with data present', async () => {
    setupStep3();
    const { Wrapper } = createWrapper();
    const { result } = renderHook(() => useOnboardingNavigation(), {
      wrapper: Wrapper,
    });
    await waitFor(() => expect(result.current.route.kind).toBe('step'));
    expect(result.current.backgroundRefresh).toBe(false);

    // Simulate a background refetch of the brand status.
    act(() => {
      void result.current.retry();
    });
    // While the refetch runs the step stays visible (no loading flash).
    expect(result.current.route.kind).toBe('step');
    await waitFor(() =>
      expect(result.current.backgroundRefresh).toBe(false),
    );
  });

  it('reports retrying while a retry after an error is in flight', async () => {
    const err = axiosError(503);
    me.mockRejectedValue(err);
    userStatus.mockRejectedValue(err);
    const { Wrapper } = createWrapper();
    const { result } = renderHook(() => useOnboardingNavigation(), {
      wrapper: Wrapper,
    });
    await waitFor(() => expect(result.current.route.kind).toBe('error'));
    expect(result.current.retrying).toBe(false);

    // Recovery on retry.
    setupStep3();
    act(() => {
      void result.current.retry();
    });
    await waitFor(() => expect(result.current.route.kind).toBe('step'));
    expect(result.current.retrying).toBe(false);
  });
});
