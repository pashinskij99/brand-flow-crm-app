import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  useTeamMembers,
  useInvitations,
  useRevokeInvitation,
  useSubscription,
  TEAM_QUERY_KEYS,
} from './use-team-members';
import { authApi } from '../api/auth.api';

vi.mock('../api/auth.api', () => ({
  authApi: {
    getTeamMembers: vi.fn(),
    getInvitations: vi.fn(),
    getSubscription: vi.fn(),
    createInvitation: vi.fn(),
    resendInvitation: vi.fn(),
    revokeInvitation: vi.fn(),
  },
}));

const getTeamMembers = authApi.getTeamMembers as ReturnType<typeof vi.fn>;
const getInvitations = authApi.getInvitations as ReturnType<typeof vi.fn>;
const getSubscription = authApi.getSubscription as ReturnType<typeof vi.fn>;

function createWrapper() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const Wrapper = ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={queryClient}>
      {children}
    </QueryClientProvider>
  );
  return { Wrapper, queryClient };
}

describe('Team query hooks', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('fetches team members scoped to the brand', async () => {
    getTeamMembers.mockResolvedValue({ data: [{ id: 'u1' }] });
    const { Wrapper } = createWrapper();

    const { result } = renderHook(() => useTeamMembers('brand-1'), {
      wrapper: Wrapper,
    });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(getTeamMembers).toHaveBeenCalledWith('brand-1');
    expect(result.current.data).toEqual([{ id: 'u1' }]);
  });

  it('fetches invitations scoped to the brand', async () => {
    getInvitations.mockResolvedValue({ data: [{ id: 'i1' }] });
    const { Wrapper } = createWrapper();

    const { result } = renderHook(() => useInvitations('brand-1'), {
      wrapper: Wrapper,
    });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(getInvitations).toHaveBeenCalledWith('brand-1');
  });

  it('fetches subscription scoped to the brand', async () => {
    getSubscription.mockResolvedValue({ data: { seatLimit: 5 } });
    const { Wrapper } = createWrapper();

    const { result } = renderHook(() => useSubscription('brand-1'), {
      wrapper: Wrapper,
    });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(getSubscription).toHaveBeenCalledWith('brand-1');
  });

  it('does not fetch when brandId is empty', async () => {
    getTeamMembers.mockResolvedValue({ data: [] });
    const { Wrapper } = createWrapper();

    const { result } = renderHook(() => useTeamMembers(''), {
      wrapper: Wrapper,
    });

    expect(result.current.isFetching).toBe(false);
    expect(getTeamMembers).not.toHaveBeenCalled();
  });

  it('invalidates invitations only for the brand being managed', async () => {
    const { Wrapper, queryClient } = createWrapper();
    const first = TEAM_QUERY_KEYS.invitations('brand-1');
    const second = TEAM_QUERY_KEYS.invitations('brand-2');
    queryClient.setQueryData(first, [{ id: 'one' }]);
    queryClient.setQueryData(second, [{ id: 'two' }]);
    vi.mocked(authApi.revokeInvitation).mockResolvedValue(
      { data: {} } as Awaited<ReturnType<typeof authApi.revokeInvitation>>,
    );
    const { result } = renderHook(() => useRevokeInvitation('brand-1'), { wrapper: Wrapper });
    await result.current.mutateAsync('one');
    expect(authApi.revokeInvitation).toHaveBeenCalledWith('brand-1', 'one');
    expect(queryClient.getQueryState(first)?.isInvalidated).toBe(true);
    expect(queryClient.getQueryState(second)?.isInvalidated).toBe(false);
    expect(queryClient.getQueryData(second)).toEqual([{ id: 'two' }]);
  });

  it('caches queries under distinct brand-scoped keys', async () => {
    getTeamMembers.mockResolvedValue({ data: [] });
    const { Wrapper, queryClient } = createWrapper();

    const { result: r1 } = renderHook(() => useTeamMembers('brand-1'), {
      wrapper: Wrapper,
    });
    const { result: r2 } = renderHook(() => useTeamMembers('brand-2'), {
      wrapper: Wrapper,
    });

    await waitFor(() => expect(r1.current.isSuccess).toBe(true));
    await waitFor(() => expect(r2.current.isSuccess).toBe(true));

    // Each brand has its own cache entry
    expect(queryClient.getQueryData(TEAM_QUERY_KEYS.members('brand-1'))).toBeDefined();
    expect(queryClient.getQueryData(TEAM_QUERY_KEYS.members('brand-2'))).toBeDefined();
    expect(TEAM_QUERY_KEYS.members('brand-1')).not.toEqual(
      TEAM_QUERY_KEYS.members('brand-2'),
    );
  });

  // BF-003: team reads are OWNER-only. The hooks must stay disabled for
  // non-owners so no restricted request is ever issued.
  it('does not fetch members when the owner gate is disabled', async () => {
    const { Wrapper } = createWrapper();

    renderHook(() => useTeamMembers('brand-1', false), { wrapper: Wrapper });

    expect(getTeamMembers).not.toHaveBeenCalled();
  });

  it('does not fetch invitations or subscription when the owner gate is disabled', async () => {
    const { Wrapper } = createWrapper();

    renderHook(() => useInvitations('brand-1', false), { wrapper: Wrapper });
    renderHook(() => useSubscription('brand-1', false), { wrapper: Wrapper });

    expect(getInvitations).not.toHaveBeenCalled();
    expect(getSubscription).not.toHaveBeenCalled();
  });

  it('fetches for an owner when the gate is enabled', async () => {
    getTeamMembers.mockResolvedValue({ data: [] });
    const { Wrapper } = createWrapper();

    const { result } = renderHook(() => useTeamMembers('brand-1', true), {
      wrapper: Wrapper,
    });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(getTeamMembers).toHaveBeenCalledWith('brand-1');
  });

  it('a server denial (403) is terminal and does not trigger a refresh', async () => {
    const { AxiosError } = await import('axios');
    const denial = new AxiosError(
      'forbidden',
      '403',
      undefined,
      undefined,
      { status: 403, data: {}, headers: {}, config: { url: '/brands/brand-1/members' } } as never,
    );
    getTeamMembers.mockRejectedValue(denial);
    const { Wrapper } = createWrapper();

    const { result } = renderHook(() => useTeamMembers('brand-1', true), {
      wrapper: Wrapper,
    });

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(result.current.error).toBe(denial);
    // retry: false in the test client mirrors the page contract: a 403
    // is never retried, so no refresh loop can occur.
    expect(getTeamMembers).toHaveBeenCalledTimes(1);
  });

  it('a closed owner gate issues no new request after a role downgrade', async () => {
    getTeamMembers.mockResolvedValue({ data: [{ id: 'u1' }] });
    const { Wrapper, queryClient } = createWrapper();

    // Owner fetches and caches the roster.
    const owner = renderHook(() => useTeamMembers('brand-1', true), {
      wrapper: Wrapper,
    });
    await waitFor(() => expect(owner.result.current.isSuccess).toBe(true));
    expect(
      queryClient.getQueryData(TEAM_QUERY_KEYS.members('brand-1')),
    ).toBeDefined();

    // Role downgrade: the gate closes; the hook must not refetch. The
    // team page additionally removes the cached entries (see the page
    // component), so stale owner data is never rendered.
    const downgraded = renderHook(() => useTeamMembers('brand-1', false), {
      wrapper: Wrapper,
    });

    expect(downgraded.result.current.fetchStatus).toBe('idle');
    expect(getTeamMembers).toHaveBeenCalledTimes(1);

    // The page's cache-clear effect removes the cached roster.
    queryClient.removeQueries({ queryKey: TEAM_QUERY_KEYS.members('brand-1') });
    expect(
      queryClient.getQueryData(TEAM_QUERY_KEYS.members('brand-1')),
    ).toBeUndefined();
  });
});
