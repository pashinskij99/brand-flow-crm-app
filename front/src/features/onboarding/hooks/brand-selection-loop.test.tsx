import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor, act } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useOnboardingNavigation } from './use-onboarding-navigation';
import { authApi } from '@/features/auth/api/auth.api';

const routerPush = vi.fn();
const routerReplace = vi.fn();
const routerRefresh = vi.fn();
const routerBack = vi.fn();

// Controlled URL: the test drives the `brand` query parameter exactly
// like the router would after /brands/select → /dashboard?brand=B.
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

const TWO_BRANDS = [
  { brandId: 'brand-a', brandName: 'Brand A', brandSlug: 'brand-a', role: 'OWNER' },
  { brandId: 'brand-b', brandName: 'Brand B', brandSlug: 'brand-b', role: 'OWNER' },
];

function createWrapper() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const Wrapper = ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  return { Wrapper, queryClient };
}

function renderNav() {
  const { Wrapper } = createWrapper();
  return renderHook(() => useOnboardingNavigation(), { wrapper: Wrapper });
}

beforeEach(() => {
  vi.clearAllMocks();
  currentUrl = new URL('http://localhost/dashboard');
  me.mockResolvedValue({
    data: {
      id: 'u1',
      isEmailVerified: true,
      memberships: TWO_BRANDS,
    },
  });
  userStatus.mockResolvedValue({
    data: { completed: true, currentStep: null },
  });
});

describe('brand selection loop regression (select → dashboard?brand → select)', () => {
  it('no brand choice: several brands require selection (no default to first)', async () => {
    const { result } = renderNav();
    await waitFor(() =>
      expect(result.current.route.kind).toBe('selection-required'),
    );
    // No brand-scoped query runs for an ambiguous brand.
    expect(brandStatus).not.toHaveBeenCalled();
  });

  it('chosen brand B resolves without bouncing back to the selector', async () => {
    // The user picked B on /brands/select; the router landed on
    // /dashboard?brand=brand-b.
    currentUrl = new URL('http://localhost/dashboard?brand=brand-b');
    brandStatus.mockResolvedValue({
      data: { completed: true, currentStep: 'COMPLETED', steps: [] },
    });

    const { result } = renderNav();
    await waitFor(() => expect(result.current.route.kind).toBe('completed'));

    // The brand-scoped read used brand-b, never brand-a.
    expect(brandStatus).toHaveBeenCalledWith('brand-b');
    expect(brandStatus).not.toHaveBeenCalledWith('brand-a');
  });

  it('reload (same URL) keeps the selection: no second redirect', async () => {
    currentUrl = new URL('http://localhost/dashboard?brand=brand-a');
    brandStatus.mockResolvedValue({
      data: { completed: true, currentStep: 'COMPLETED', steps: [] },
    });

    const { result } = renderNav();
    await waitFor(() => expect(result.current.route.kind).toBe('completed'));
    expect(routerReplace).not.toHaveBeenCalled();
  });

  it('switching back to A scopes the brand read to A', async () => {
    currentUrl = new URL('http://localhost/dashboard?brand=brand-a');
    brandStatus.mockResolvedValue({
      data: { completed: true, currentStep: 'COMPLETED', steps: [] },
    });

    const { result } = renderNav();
    await waitFor(() => expect(result.current.route.kind).toBe('completed'));
    expect(brandStatus).toHaveBeenCalledWith('brand-a');
  });

  it('reversed membership order never changes the resolved tenant', async () => {
    currentUrl = new URL('http://localhost/dashboard?brand=brand-b');
    me.mockResolvedValue({
      data: {
        id: 'u1',
        isEmailVerified: true,
        memberships: [...TWO_BRANDS].reverse(),
      },
    });
    brandStatus.mockResolvedValue({
      data: { completed: true, currentStep: 'COMPLETED', steps: [] },
    });

    const { result } = renderNav();
    await waitFor(() => expect(result.current.route.kind).toBe('completed'));
    expect(brandStatus).toHaveBeenCalledWith('brand-b');
  });

  it('a revoked/invalid selection is rejected before any brand fetch', async () => {
    // The chosen brand no longer exists in the membership list.
    currentUrl = new URL('http://localhost/dashboard?brand=revoked-brand');

    const { result } = renderNav();
    await waitFor(() =>
      expect(result.current.route.kind).toBe('selection-required'),
    );
    expect(brandStatus).not.toHaveBeenCalled();
  });

  it('goToDashboard preserves the chosen brand (no selector bounce)', async () => {
    currentUrl = new URL('http://localhost/onboarding?brand=brand-b');
    brandStatus.mockResolvedValue({
      data: { completed: true, currentStep: 'COMPLETED', steps: [] },
    });

    const { result } = renderNav();
    await waitFor(() => expect(result.current.route.kind).toBe('completed'));

    await act(async () => {
      result.current.goToDashboard();
    });

    expect(routerReplace).toHaveBeenCalledWith('/dashboard?brand=brand-b');
    expect(routerReplace).not.toHaveBeenCalledWith('/brands/select');
  });

  it('delayed membership results never redirect to the selector', async () => {
    // The profile query resolves slowly; until then the route stays
    // loading — never selection-required from an empty list.
    let resolveUser: (value: unknown) => void = () => {};
    me.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveUser = resolve;
        }),
    );

    const { result } = renderNav();
    expect(result.current.route.kind).toBe('loading');

    await act(async () => {
      resolveUser({
        data: {
          id: 'u1',
          isEmailVerified: true,
          memberships: TWO_BRANDS,
        },
      });
    });

    await waitFor(() =>
      expect(result.current.route.kind).toBe('selection-required'),
    );
    // The selector redirect happens only after real data arrives.
    expect(routerReplace).not.toHaveBeenCalled();
  });
});
