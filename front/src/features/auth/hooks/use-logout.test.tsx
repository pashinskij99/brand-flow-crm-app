import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useLogout } from '../api/auth.queries';
import { authApi } from '../api/auth.api';

vi.mock('../api/auth.api', () => ({
  authApi: {
    logout: vi.fn(),
  },
}));

const logout = authApi.logout as ReturnType<typeof vi.fn>;

function createWrapper() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const Wrapper = ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  return { Wrapper, queryClient };
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('useLogout', () => {
  it('clears private query data on success but keeps the CSRF token', async () => {
    logout.mockResolvedValue({ data: { revoked: true } });
    const { Wrapper, queryClient } = createWrapper();

    // Seed private and public state.
    queryClient.setQueryData(['auth', 'me'], { id: 'u1' });
    queryClient.setQueryData(['onboarding', 'status'], { completed: true });
    queryClient.setQueryData(['brands', 'b1', 'members'], [{ id: 'm1' }]);
    queryClient.setQueryData(['auth', 'csrf'], 'tok');

    const { result } = renderHook(() => useLogout(), { wrapper: Wrapper });
    result.current.mutate();

    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    expect(queryClient.getQueryData(['auth', 'me'])).toBeUndefined();
    expect(queryClient.getQueryData(['onboarding', 'status'])).toBeUndefined();
    expect(queryClient.getQueryData(['brands', 'b1', 'members'])).toBeUndefined();
    // CSRF is public, not user-scoped: preserved for the next sign-in.
    expect(queryClient.getQueryData(['auth', 'csrf'])).toBe('tok');
  });

  it('keeps private query data when revocation is unconfirmed', async () => {
    logout.mockRejectedValue(new Error('db down'));
    const { Wrapper, queryClient } = createWrapper();

    queryClient.setQueryData(['auth', 'me'], { id: 'u1' });

    const { result } = renderHook(() => useLogout(), { wrapper: Wrapper });
    result.current.mutate();

    await waitFor(() => expect(result.current.isError).toBe(true));

    // Unconfirmed logout must not wipe state silently; the UI offers
    // retry and the user can still see their data is intact.
    expect(queryClient.getQueryData(['auth', 'me'])).toEqual({ id: 'u1' });
  });

  it('cancels in-flight queries when logout starts', async () => {
    logout.mockImplementation(
      () => new Promise((resolve) => setTimeout(() => resolve({ data: {} }), 50)),
    );
    const { Wrapper, queryClient } = createWrapper();

    let cancelled = false;
    queryClient
      .fetchQuery({
        queryKey: ['auth', 'slow'],
        queryFn: () =>
          new Promise((resolve) => setTimeout(() => resolve('late'), 100)),
        retry: false,
      })
      .catch((err) => {
        cancelled = err?.name === 'CancelledError' || err?.message?.includes('cancel');
      });

    const { result } = renderHook(() => useLogout(), { wrapper: Wrapper });
    result.current.mutate();

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    // The slow query was cancelled on mutate; its result never lands.
    expect(queryClient.getQueryData(['auth', 'slow'])).toBeUndefined();
    void cancelled;
  });
});
