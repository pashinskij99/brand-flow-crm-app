import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import TeamPage from './page';
import { useCurrentUser } from '@/features/auth/api/auth.queries';
import {
  useTeamMembers,
  useInvitations,
  useSubscription,
} from '@/features/auth/hooks/use-team-members';

// The page reads the explicit brand choice from the query string, same
// as the dashboard header. Rerenders simulate a brand switch.
let searchParams = new URLSearchParams();
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }),
  useSearchParams: () => searchParams,
  usePathname: () => '/dashboard/settings/team',
}));

vi.mock('@/features/auth/api/auth.queries', () => ({
  useCurrentUser: vi.fn(),
}));

vi.mock('@/features/auth/hooks/use-team-members', async (importOriginal) => {
  const actual = await importOriginal<
    typeof import('@/features/auth/hooks/use-team-members')
  >();
  return {
    ...actual,
    useTeamMembers: vi.fn(),
    useInvitations: vi.fn(),
    useSubscription: vi.fn(),
    useResendInvitation: vi.fn(() => ({ mutateAsync: vi.fn(), isPending: false })),
    useRevokeInvitation: vi.fn(() => ({ mutateAsync: vi.fn(), isPending: false })),
    useCreateInvitation: vi.fn(() => ({ mutateAsync: vi.fn(), isPending: false })),
  };
});

const getCurrentUser = useCurrentUser as ReturnType<typeof vi.fn>;
const getTeamMembers = useTeamMembers as ReturnType<typeof vi.fn>;
const getInvitations = useInvitations as ReturnType<typeof vi.fn>;
const getSubscription = useSubscription as ReturnType<typeof vi.fn>;

const OWNER_A = {
  id: 'u1',
  email: 'owner@example.test',
  isEmailVerified: true,
  memberships: [
    { brandId: 'brand-a', brandName: 'Brand A', brandSlug: 'brand-a', role: 'OWNER' },
    { brandId: 'brand-b', brandName: 'Brand B', brandSlug: 'brand-b', role: 'MEMBER' },
  ],
};

function createClient() {
  return new QueryClient({ defaultOptions: { queries: { retry: false } } });
}

function renderPage(queryClient = createClient()) {
  const { rerender } = render(
    <QueryClientProvider client={queryClient}>
      <TeamPage />
    </QueryClientProvider>,
  );
  return {
    queryClient,
    rerender: (next: React.ReactNode) =>
      rerender(
        <QueryClientProvider client={queryClient}>{next}</QueryClientProvider>,
      ),
    rerenderPage: () =>
      rerender(
        <QueryClientProvider client={queryClient}>
          <TeamPage />
        </QueryClientProvider>,
      ),
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  searchParams = new URLSearchParams();
  getTeamMembers.mockReturnValue({ data: [], isLoading: false, error: null });
  getInvitations.mockReturnValue({ data: [], isLoading: false, error: null });
  getSubscription.mockReturnValue({ data: null, isLoading: false, error: null });
});

describe('TeamPage tenant binding (BF-039)', () => {
  it('requests team data only for the explicitly selected owner brand', async () => {
    getCurrentUser.mockReturnValue({ data: OWNER_A, isPending: false });
    searchParams = new URLSearchParams({ brand: 'brand-a' });
    renderPage();

    expect(getTeamMembers).toHaveBeenCalledWith('brand-a', true);
    expect(getInvitations).toHaveBeenCalledWith('brand-a', true);
    expect(getSubscription).toHaveBeenCalledWith('brand-a', true);
  });

  it('never requests team data for a brand where the user is MEMBER', async () => {
    getCurrentUser.mockReturnValue({ data: OWNER_A, isPending: false });
    searchParams = new URLSearchParams({ brand: 'brand-b' });
    renderPage();

    expect(getTeamMembers).toHaveBeenCalledWith('brand-b', false);
    expect(getSubscription).toHaveBeenCalledWith('brand-b', false);
    await waitFor(() =>
      expect(
        screen.getByText('Розділ «Команда» доступний лише власнику бренду.'),
      ).toBeTruthy(),
    );
  });

  it('requires an explicit choice when several brands exist without one', async () => {
    getCurrentUser.mockReturnValue({ data: OWNER_A, isPending: false });
    renderPage();

    expect(getTeamMembers).toHaveBeenCalledWith('', false);
    await waitFor(() =>
      expect(
        screen.getByText('Оберіть бренд, щоб переглянути команду.'),
      ).toBeTruthy(),
    );
  });

  it('shows the no-brand state for zero memberships and issues no team request', async () => {
    getCurrentUser.mockReturnValue({
      data: { ...OWNER_A, memberships: [] },
      isPending: false,
    });
    renderPage();

    expect(getTeamMembers).toHaveBeenCalledWith('', false);
    await waitFor(() =>
      expect(
        screen.getByText('Оберіть бренд, щоб переглянути команду.'),
      ).toBeTruthy(),
    );
  });

  it('reordering memberships never changes the resolved tenant', async () => {
    const reordered = {
      ...OWNER_A,
      memberships: [...OWNER_A.memberships].reverse(),
    };
    searchParams = new URLSearchParams({ brand: 'brand-a' });
    getCurrentUser.mockReturnValueOnce({ data: OWNER_A, isPending: false });
    const { rerenderPage } = renderPage();
    expect(getTeamMembers).toHaveBeenLastCalledWith('brand-a', true);

    // Same explicit choice, reordered membership list: still brand-a.
    getCurrentUser.mockReturnValue({ data: reordered, isPending: false });
    rerenderPage();
    expect(getTeamMembers).toHaveBeenLastCalledWith('brand-a', true);
  });

  it('a stale selection (lost membership) never mounts tenant content', async () => {
    searchParams = new URLSearchParams({ brand: 'removed-brand' });
    getCurrentUser.mockReturnValue({
      data: {
        ...OWNER_A,
        memberships: [OWNER_A.memberships[1]], // only brand-b remains
      },
      isPending: false,
    });
    renderPage();

    // The stale choice is ignored; the sole remaining membership
    // (brand-b, MEMBER) resolves, and the non-owner sees no team data.
    await waitFor(() =>
      expect(
        screen.getByText('Розділ «Команда» доступний лише власнику бренду.'),
      ).toBeTruthy(),
    );
    expect(getTeamMembers).toHaveBeenCalledWith('brand-b', false);
  });

  it('switching to a non-owner brand immediately removes management controls', async () => {
    searchParams = new URLSearchParams({ brand: 'brand-a' });
    getCurrentUser.mockReturnValueOnce({ data: OWNER_A, isPending: false });
    const { rerenderPage } = renderPage();

    expect(screen.getByRole('button', { name: 'Запросити' })).toBeTruthy();

    // Switch to brand-b where the user is MEMBER.
    searchParams = new URLSearchParams({ brand: 'brand-b' });
    getCurrentUser.mockReturnValue({ data: OWNER_A, isPending: false });
    rerenderPage();

    await waitFor(() =>
      expect(
        screen.getByText('Розділ «Команда» доступний лише власнику бренду.'),
      ).toBeTruthy(),
    );
    expect(screen.queryByRole('button', { name: 'Запросити' })).toBeNull();
  });

  it('a different signed-in user with the same brand ids never sees cached data', async () => {
    searchParams = new URLSearchParams({ brand: 'brand-a' });
    const otherUser = {
      ...OWNER_A,
      id: 'u2',
      email: 'other@example.test',
      memberships: [
        { brandId: 'brand-a', brandName: 'Brand A', brandSlug: 'brand-a', role: 'MEMBER' },
      ],
    };
    getCurrentUser.mockReturnValueOnce({ data: OWNER_A, isPending: false });
    const { rerenderPage, queryClient } = renderPage();

    // Owner cached data exists.
    queryClient.setQueryData(['team', 'members', 'brand-a'], [{ id: 'x' }]);

    // Account change: the new user is not an owner of brand-a.
    getCurrentUser.mockReturnValue({ data: otherUser, isPending: false });
    rerenderPage();

    await waitFor(() =>
      expect(
        screen.getByText('Розділ «Команда» доступний лише власнику бренду.'),
      ).toBeTruthy(),
    );
    // The cache-clear effect removed the previous owner's data.
    await waitFor(() =>
      expect(
        queryClient.getQueryData(['team', 'members', 'brand-a']),
      ).toBeUndefined(),
    );
  });
});
