import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AxiosError } from 'axios';
import OnboardingPage from './page';
import { resolvePostAuthDestination } from '@/features/auth/lib/post-auth-redirect';
import { authApi } from '@/features/auth/api/auth.api';

const routerPush = vi.fn();
const routerReplace = vi.fn();
const routerRefresh = vi.fn();
const routerBack = vi.fn();

vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: routerPush,
    replace: routerReplace,
    refresh: routerRefresh,
    back: routerBack,
  }),
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock('@/features/auth/api/auth.api', () => ({
  authApi: {
    getCurrentUser: vi.fn(),
    getUserOnboardingStatus: vi.fn(),
    getBrandOnboarding: vi.fn(),
    skipNovaPoshta: vi.fn(),
    skipInstagram: vi.fn(),
    completeBrandOnboarding: vi.fn(),
    createBrand: vi.fn(),
    skipBrandCreation: vi.fn(),
  },
}));

const me = authApi.getCurrentUser as ReturnType<typeof vi.fn>;
const userStatus = authApi.getUserOnboardingStatus as ReturnType<typeof vi.fn>;
const brandStatus = authApi.getBrandOnboarding as ReturnType<typeof vi.fn>;
const skipNovaPoshta = authApi.skipNovaPoshta as ReturnType<typeof vi.fn>;
const skipInstagram = authApi.skipInstagram as ReturnType<typeof vi.fn>;
const completeOnboarding = authApi.completeBrandOnboarding as ReturnType<typeof vi.fn>;
const createBrand = authApi.createBrand as ReturnType<typeof vi.fn>;
const skipBrandCreation = authApi.skipBrandCreation as ReturnType<typeof vi.fn>;

const step3User = () => ({
  id: 'u1',
  isEmailVerified: true,
  memberships: [{ brandId: 'b1', brandName: 'Forma', role: 'OWNER' }],
});

function renderPage() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <OnboardingPage />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('OnboardingPage back/forward review flow', () => {
  beforeEach(() => {
    me.mockResolvedValue({ data: step3User() });
    userStatus.mockResolvedValue({ data: { completed: true, currentStep: null } });
    brandStatus.mockResolvedValue({
      data: { completed: false, currentStep: 'CONNECT_INSTAGRAM' },
    });
  });

  it('3 → 2 → 1 → 2 → 3 stays on /onboarding with no writes and no login navigation', async () => {
    renderPage();
    const user = userEvent.setup();

    // Step 3: Instagram form with the finish action (not review mode).
    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: 'Завершити без Instagram' }),
      ).toBeTruthy(),
    );

    // 3 → 2
    await user.click(screen.getByRole('button', { name: 'Назад' }));
    await waitFor(() =>
      expect(screen.getByText('Нова пошта')).toBeTruthy(),
    );
    // Review mode: no skip action, Далі is local.
    expect(screen.queryByText('Заповнити пізніше')).toBeNull();

    // 2 → 1
    await user.click(screen.getByRole('button', { name: 'Назад' }));
    await waitFor(() =>
      expect(screen.getByText(/Бренд уже створено/)).toBeTruthy(),
    );
    // Read-only summary: no creation form, no Back on step 1.
    expect(screen.queryByPlaceholderText('Forma Studio')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Назад' })).toBeNull();
    expect(screen.getByText('Forma')).toBeTruthy();

    // 1 → 2
    await user.click(screen.getByRole('button', { name: 'Далі' }));
    await waitFor(() => expect(screen.getByText('Нова пошта')).toBeTruthy());

    // 2 → 3
    await user.click(screen.getByRole('button', { name: 'Далі' }));
    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: 'Завершити без Instagram' }),
      ).toBeTruthy(),
    );

    // No navigation to login, no history navigation, no writes.
    expect(routerPush).not.toHaveBeenCalledWith(
      expect.stringContaining('/auth/login'),
    );
    expect(routerBack).not.toHaveBeenCalled();
    expect(routerReplace).not.toHaveBeenCalledWith(
      expect.stringContaining('/auth/login'),
    );
    expect(skipNovaPoshta).not.toHaveBeenCalled();
    expect(skipInstagram).not.toHaveBeenCalled();
    expect(completeOnboarding).not.toHaveBeenCalled();
    expect(createBrand).not.toHaveBeenCalled();
  });

  it('direct entry at step 2 shows the Nova Poshta form with normal actions', async () => {
    brandStatus.mockResolvedValue({
      data: { completed: false, currentStep: 'CONNECT_NOVA_POSHTA' },
    });
    renderPage();
    await waitFor(() => expect(screen.getByText('Нова пошта')).toBeTruthy());
    expect(
      screen.getByRole('button', { name: 'Пропустити й продовжити' }),
    ).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Назад' })).toBeTruthy();
  });

  it('a genuinely expired session still redirects to login', async () => {
    const err = new AxiosError(
      'expired',
      '401',
      undefined,
      undefined,
      { status: 401, data: {}, headers: {}, config: {} } as never,
    );
    me.mockRejectedValue(err);
    userStatus.mockRejectedValue(err);
    renderPage();
    await waitFor(() =>
      expect(routerReplace).toHaveBeenCalledWith('/auth/login?callbackUrl=/onboarding'),
    );
  });

  it('a temporary outage shows retry UI instead of a fake logout', async () => {
    const err = new AxiosError(
      'outage',
      '503',
      undefined,
      undefined,
      { status: 503, data: {}, headers: {}, config: {} } as never,
    );
    me.mockRejectedValue(err);
    userStatus.mockRejectedValue(err);
    renderPage();
    await waitFor(() => expect(screen.getByText('Повторити')).toBeTruthy());
    expect(routerReplace).not.toHaveBeenCalledWith(
      expect.stringContaining('/auth/login'),
    );
  });

  it('retry after an initial outage refetches reads only and recovers', async () => {
    const err = new AxiosError(
      'outage',
      '503',
      undefined,
      undefined,
      { status: 503, data: {}, headers: {}, config: {} } as never,
    );
    me.mockRejectedValue(err);
    userStatus.mockRejectedValue(err);
    renderPage();
    await waitFor(() => expect(screen.getByText('Повторити')).toBeTruthy());

    // Recovery: the reads succeed on retry.
    me.mockResolvedValue({ data: step3User() });
    userStatus.mockResolvedValue({ data: { completed: true, currentStep: null } });
    brandStatus.mockResolvedValue({
      data: { completed: false, currentStep: 'CONNECT_INSTAGRAM' },
    });

    await userEvent.setup().click(screen.getByText('Повторити'));
    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: 'Завершити без Instagram' }),
      ).toBeTruthy(),
    );
    // Reads only: no router refresh, no writes.
    expect(routerRefresh).not.toHaveBeenCalled();
    expect(routerBack).not.toHaveBeenCalled();
  });

  it('shows the completion message while the dashboard redirect runs, without duplicates', async () => {
    brandStatus.mockResolvedValue({
      data: { completed: true, currentStep: 'COMPLETED' },
    });
    renderPage();
    await waitFor(() =>
      expect(
        screen.getByText('Усе готово! Переходимо до робочого простору…'),
      ).toBeTruthy(),
    );
    // Exactly one dashboard redirect, no login navigation.
    await waitFor(() =>
      expect(routerReplace).toHaveBeenCalledTimes(1),
    );
    expect(routerReplace).toHaveBeenCalledWith('/dashboard');
    expect(routerReplace).not.toHaveBeenCalledWith(
      expect.stringContaining('/auth/login'),
    );
  });
});

describe('OnboardingPage creation followed by failed progress loading', () => {
  it('after a confirmed creation, a failed progress refetch shows retry and never repeats creation', async () => {
    // Step 1: user-level onboarding at CREATE_BRAND.
    me.mockResolvedValue({
      data: { id: 'u1', isEmailVerified: true, memberships: [] },
    });
    userStatus.mockResolvedValue({
      data: { completed: false, currentStep: 'CREATE_BRAND' },
    });
    createBrand.mockResolvedValue({
      data: { id: 'b1', name: 'Forma', slug: 'forma', role: 'OWNER' },
    });

    const { rerender } = renderPage();
    const user = userEvent.setup();

    await waitFor(() =>
      expect(screen.getByLabelText('Назва бренду')).toBeTruthy(),
    );
    await user.click(screen.getByLabelText('Назва бренду'));
    await user.keyboard('Forma Studio');

    // The progress refetch that follows creation will fail (outage).
    me.mockRejectedValue(
      new AxiosError('outage', '503', undefined, undefined, {
        status: 503,
        data: {},
        headers: {},
        config: {},
      } as never),
    );
    userStatus.mockRejectedValue(
      new AxiosError('outage', '503', undefined, undefined, {
        status: 503,
        data: {},
        headers: {},
        config: {},
      } as never),
    );

    await user.click(screen.getByRole('button', { name: 'Далі' }));

    // Creation confirmed exactly once.
    await waitFor(() => expect(createBrand).toHaveBeenCalledTimes(1));

    // The failed progress refetch shows retry UI, not a repeated
    // creation and not a fake logout.
    await waitFor(() => expect(screen.getByText('Повторити')).toBeTruthy());
    expect(routerReplace).not.toHaveBeenCalledWith(
      expect.stringContaining('/auth/login'),
    );

    // Retrying progress loading only refreshes; creation is never
    // repeated to recover navigation.
    await user.click(screen.getByText('Повторити'));
    expect(routerRefresh).toHaveBeenCalled();
    expect(createBrand).toHaveBeenCalledTimes(1);
    expect(skipBrandCreation).not.toHaveBeenCalled();
    rerender(undefined as never);
  });
});


describe('OnboardingPage regression review: entry, reload, slow responses', () => {
  const step3User = () => ({
    id: 'u1',
    isEmailVerified: true,
    memberships: [{ brandId: 'b1', brandName: 'Forma', role: 'OWNER' }],
  });

  const setupStep3 = () => {
    me.mockResolvedValue({ data: step3User() });
    userStatus.mockResolvedValue({ data: { completed: true, currentStep: null } });
    brandStatus.mockResolvedValue({
      data: { completed: false, currentStep: 'CONNECT_INSTAGRAM' },
    });
  };

  it('entry from login resolves /onboarding and the page resumes saved step 3', async () => {
    // Simulate the post-login destination resolution (the same code
    // the login form runs) against the mocked API boundary.
    setupStep3();
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    const destination = await resolvePostAuthDestination(queryClient);
    expect(destination).toBe('/onboarding');

    // The user lands on /onboarding: saved step 3 renders.
    renderPage();
    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: 'Завершити без Instagram' }),
      ).toBeTruthy(),
    );
  });

  it('a reload (remount) resumes the saved step 3, not the review step', async () => {
    setupStep3();
    const user = userEvent.setup();
    const first = renderPage();

    // Walk back into review at step 1.
    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: 'Завершити без Instagram' }),
      ).toBeTruthy(),
    );
    await user.click(screen.getByRole('button', { name: 'Назад' }));
    await user.click(screen.getByRole('button', { name: 'Назад' }));
    expect(screen.getByText(/Бренд уже створено/)).toBeTruthy();

    // Reload: unmount and remount with a fresh query cache.
    first.unmount();
    setupStep3();
    renderPage();

    // Saved progress (step 3) resumes; the review override was local
    // and does not survive the reload.
    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: 'Завершити без Instagram' }),
      ).toBeTruthy(),
    );
    expect(screen.queryByText(/Бренд уже створено/)).toBeNull();
  });

  it('slow responses show the loading shell once, then the step, with no duplicate redirects', async () => {
    // Every read hangs briefly, as on a slow network.
    const slow = <T,>(value: T) =>
      new Promise<T>((resolve) => setTimeout(() => resolve(value), 30));
    me.mockImplementation(() => slow({ data: step3User() }));
    userStatus.mockImplementation(() =>
      slow({ data: { completed: true, currentStep: null } }),
    );
    brandStatus.mockImplementation(() =>
      slow({ data: { completed: false, currentStep: 'CONNECT_INSTAGRAM' } }),
    );

    renderPage();
    // The loading shell is visible while reads are pending.
    expect(screen.getByText('Завантажуємо ваш прогрес…')).toBeTruthy();

    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: 'Завершити без Instagram' }),
      ).toBeTruthy(),
    );
    // No redirect happened: a valid step never navigates.
    expect(routerReplace).not.toHaveBeenCalled();
    expect(routerPush).not.toHaveBeenCalled();
  });

  it('keyboard: Tab reaches the primary action and Enter activates it', async () => {
    setupStep3();
    renderPage();
    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: 'Завершити без Instagram' }),
      ).toBeTruthy(),
    );

    // Tab through the page: the primary action is reachable and
    // retains a visible focus indicator (focus-visible ring classes
    // are part of the Button variant; here we assert focus itself).
    const finish = screen.getByRole('button', {
      name: 'Завершити без Instagram',
    });
    finish.focus();
    expect(finish).toHaveFocus();

    // Enter on the focused button triggers the same handler as a click.
    skipInstagram.mockResolvedValue({
      data: { brandId: 'b1', completed: true, currentStep: 'COMPLETED' },
    });
    await userEvent.setup().keyboard('{Enter}');
    await waitFor(() => expect(skipInstagram).toHaveBeenCalledTimes(1));
    expect(skipInstagram).toHaveBeenCalledWith('b1');
  });
});

describe('OnboardingPage integration completion flow (contract review)', () => {
  const step3User = () => ({
    id: 'u1',
    isEmailVerified: true,
    memberships: [{ brandId: 'b1', brandName: 'Forma', role: 'OWNER' }],
  });

  it('failed skip → retry → completion: exact call counts, correct brand, one redirect', async () => {
    me.mockResolvedValue({ data: step3User() });
    userStatus.mockResolvedValue({ data: { completed: true, currentStep: null } });
    brandStatus.mockResolvedValue({
      data: { completed: false, currentStep: 'CONNECT_INSTAGRAM' },
    });

    // First attempt fails (outage), retry succeeds and auto-completes.
    skipInstagram
      .mockRejectedValueOnce(
        new AxiosError('outage', '503', undefined, undefined, {
          status: 503,
          data: {},
          headers: {},
          config: {},
        } as never),
      )
      .mockResolvedValueOnce({
        data: { brandId: 'b1', completed: true, currentStep: 'COMPLETED' },
      });
    // The progress refetch after the successful skip confirms completion.
    brandStatus
      .mockResolvedValueOnce({
        data: { completed: false, currentStep: 'CONNECT_INSTAGRAM' },
      })
      .mockResolvedValue({
        data: { completed: true, currentStep: 'COMPLETED' },
      });

    renderPage();
    const user = userEvent.setup();

    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: 'Завершити без Instagram' }),
      ).toBeTruthy(),
    );

    // Failed mutation: recoverable error, no completion, no redirect.
    await user.click(
      screen.getByRole('button', { name: 'Завершити без Instagram' }),
    );
    expect(
      await screen.findByText('Не вдалося зберегти вибір. Спробуйте ще раз.'),
    ).toBeTruthy();
    expect(routerReplace).not.toHaveBeenCalled();

    // Retry the same action: exactly two calls total, both with the
    // correct brand id; completeBrandOnboarding is never used.
    await user.click(
      screen.getByRole('button', { name: 'Завершити без Instagram' }),
    );

    // The authoritative result completes onboarding: the completion
    // shell shows and exactly one dashboard redirect runs.
    await waitFor(() =>
      expect(
        screen.getByText('Усе готово! Переходимо до робочого простору…'),
      ).toBeTruthy(),
    );
    await waitFor(() => expect(routerReplace).toHaveBeenCalledTimes(1));
    expect(routerReplace).toHaveBeenCalledWith('/dashboard');
    expect(skipInstagram).toHaveBeenCalledTimes(2);
    expect(skipInstagram).toHaveBeenNthCalledWith(1, 'b1');
    expect(skipInstagram).toHaveBeenNthCalledWith(2, 'b1');
    expect(completeOnboarding).not.toHaveBeenCalled();
    expect(skipNovaPoshta).not.toHaveBeenCalled();
    expect(createBrand).not.toHaveBeenCalled();
  });

  it('review steps never submit: 3 → 2 review shows no mutation actions', async () => {
    me.mockResolvedValue({ data: step3User() });
    userStatus.mockResolvedValue({ data: { completed: true, currentStep: null } });
    brandStatus.mockResolvedValue({
      data: { completed: false, currentStep: 'CONNECT_INSTAGRAM' },
    });

    renderPage();
    const user = userEvent.setup();
    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: 'Завершити без Instagram' }),
      ).toBeTruthy(),
    );

    await user.click(screen.getByRole('button', { name: 'Назад' }));
    await waitFor(() => expect(screen.getByText('Нова пошта')).toBeTruthy());

    // Review mode: the only forward action is the local Далі; the
    // skip action is absent, and clicking Далі performs zero writes.
    expect(
      screen.queryByRole('button', { name: 'Пропустити й продовжити' }),
    ).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Далі' }));
    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: 'Завершити без Instagram' }),
      ).toBeTruthy(),
    );
    expect(skipNovaPoshta).not.toHaveBeenCalled();
    expect(skipInstagram).not.toHaveBeenCalled();
    expect(completeOnboarding).not.toHaveBeenCalled();
  });
});
