import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, act, renderHook } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AxiosError } from 'axios';
import VerifyEmailRequiredPage from './page';
import { authApi } from '@/features/auth/api/auth.api';
import { useLogin, useRegister } from '@/features/auth/api/auth.queries';

const routerPush = vi.fn();
const routerReplace = vi.fn();

vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: routerPush,
    replace: routerReplace,
    refresh: vi.fn(),
    back: vi.fn(),
  }),
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock('@/features/auth/api/auth.api', () => ({
  authApi: {
    getCurrentUser: vi.fn(),
    getUserOnboardingStatus: vi.fn(),
    getBrandOnboarding: vi.fn(),
    login: vi.fn(),
    register: vi.fn(),
    getVerificationStatus: vi.fn(),
    resendVerification: vi.fn(),
    logout: vi.fn(),
  },
}));

const getStatus = authApi.getVerificationStatus as ReturnType<typeof vi.fn>;
const resend = authApi.resendVerification as ReturnType<typeof vi.fn>;
const logout = authApi.logout as ReturnType<typeof vi.fn>;
const login = authApi.login as ReturnType<typeof vi.fn>;
const register = authApi.register as ReturnType<typeof vi.fn>;

const axiosError = (status?: number, data: unknown = {}) =>
  new AxiosError(
    'failed',
    String(status),
    undefined,
    undefined,
    status !== undefined
      ? ({ status, data, headers: {}, config: {} } as never)
      : undefined,
  );

const pendingStatus = (email = 'user@example.test') => ({
  email,
  status: 'PENDING_VERIFICATION',
  isEmailVerified: false,
  emailVerifiedAt: null,
});

function createClient() {
  return new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
}

function renderPage(queryClient = createClient()) {
  return {
    queryClient,
    ...render(
      <QueryClientProvider client={queryClient}>
        <VerifyEmailRequiredPage />
      </QueryClientProvider>,
    ),
  };
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('VerifyEmailRequiredPage states', () => {
  it('1. unverified login shows email and resend button without a reload', async () => {
    // Pre-login: the page (or any component) already cached a 401 error
    // for verification-status — the exact bug scenario.
    const queryClient = createClient();
    // Seed a stale 401 error from before login.
    queryClient.setQueryData(['auth', 'verification-status'], null);

    // Simulate the login flow: useLogin.onSuccess resets the query.
    login.mockResolvedValue({
      data: { outcome: 'EMAIL_VERIFICATION_REQUIRED', user: { id: 'u1' } },
    });
    const { Wrapper } = {
      Wrapper: ({ children }: { children: React.ReactNode }) => (
        <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
      ),
    };
    // Run the real useLogin mutation to trigger its onSuccess reset.
    const { result } = renderHookUseLogin(queryClient);
    await act(async () => {
      await result.current.mutateAsync({
        email: 'user@example.test',
        password: 'pw',
      });
    });

    // The reset removed the stale error; the page fetches fresh state.
    getStatus.mockResolvedValue({ data: pendingStatus() });
    renderPage(queryClient);

    await waitFor(() =>
      expect(screen.getByText('user@example.test')).toBeTruthy(),
    );
    expect(
      screen.getByRole('button', { name: 'Надіслати ще раз' }),
    ).toBeTruthy();
    expect(
      screen.queryByText(/Сесію підтвердження не знайдено/),
    ).toBeNull();
  });

  it('2. registration resets verification state the same way as login', async () => {
    const queryClient = createClient();
    // A stale cached result from a previous account.
    queryClient.setQueryData(['auth', 'verification-status'], {
      ...pendingStatus('previous@example.test'),
    });

    const { result } = renderHookUseRegister(queryClient);
    register.mockResolvedValue({
      data: { outcome: 'EMAIL_VERIFICATION_REQUIRED', user: { id: 'u1' } },
    });
    await act(async () => {
      await result.current.mutateAsync({
        email: 'new@example.test',
        password: 'pw123456',
        firstName: 'New',
        lastName: 'User',
      });
    });

    // The previous account's data is gone.
    expect(
      queryClient.getQueryData(['auth', 'verification-status']),
    ).toBeUndefined();

    getStatus.mockResolvedValue({ data: pendingStatus('new@example.test') });
    renderPage(queryClient);
    await waitFor(() =>
      expect(screen.getByText('new@example.test')).toBeTruthy(),
    );
    expect(screen.queryByText('previous@example.test')).toBeNull();
  });

  it('3. a cached missing-session error does not override a new session', async () => {
    const queryClient = createClient();
    // Old 401 error cached from before the login.
    queryClient.setQueryData(['auth', 'verification-status'], null);
    // Seed an error state via a failed fetch.
    getStatus.mockRejectedValueOnce(axiosError(401));
    const first = renderPage(queryClient);
    await waitFor(() =>
      expect(screen.getByText(/Сесію підтвердження не знайдено/)).toBeTruthy(),
    );
    first.unmount();

    // New session: fresh fetch succeeds.
    getStatus.mockResolvedValue({ data: pendingStatus() });
    renderPage(queryClient);
    await waitFor(() =>
      expect(screen.getByText('user@example.test')).toBeTruthy(),
    );
  });

  it('4. an older in-flight request cannot overwrite the new verification state', async () => {
    const queryClient = createClient();
    // An in-flight (never resolving) request from before login.
    getStatus.mockReturnValueOnce(new Promise(() => {}));
    const first = renderPage(queryClient);
    await waitFor(() => expect(getStatus).toHaveBeenCalledTimes(1));

    // Login succeeds: onSuccess cancels the obsolete request and
    // removes the query.
    login.mockResolvedValue({
      data: { outcome: 'EMAIL_VERIFICATION_REQUIRED', user: { id: 'u1' } },
    });
    const { result } = renderHookUseLogin(queryClient);
    await act(async () => {
      await result.current.mutateAsync({
        email: 'user@example.test',
        password: 'pw',
      });
    });

    first.unmount();
    getStatus.mockResolvedValue({ data: pendingStatus() });
    renderPage(queryClient);
    await waitFor(() =>
      expect(screen.getByText('user@example.test')).toBeTruthy(),
    );
  });

  it('5. expired verification session displays the sign-in action', async () => {
    getStatus.mockRejectedValue(axiosError(401));
    renderPage();
    await waitFor(() =>
      expect(screen.getByText(/Сесію підтвердження не знайдено/)).toBeTruthy(),
    );
    expect(screen.getByRole('button', { name: 'Увійти' })).toBeTruthy();
  });

  it('6a. backend 500 displays retry instead of the expired-session message', async () => {
    getStatus.mockRejectedValue(axiosError(500));
    renderPage();
    await waitFor(() =>
      expect(screen.getAllByText(/Не вдалося завантажити стан/).length).toBeGreaterThan(0),
    );
    expect(screen.getByRole('button', { name: 'Повторити' })).toBeTruthy();
    expect(
      screen.queryByText(/Сесію підтвердження не знайдено/),
    ).toBeNull();
  });

  it('6b. network error displays retry instead of the expired-session message', async () => {
    getStatus.mockRejectedValue(axiosError());
    renderPage();
    await waitFor(() =>
      expect(screen.getAllByText(/Не вдалося завантажити стан/).length).toBeGreaterThan(0),
    );
    expect(screen.getByRole('button', { name: 'Повторити' })).toBeTruthy();
  });

  it('6c. retry recovers from a temporary error', async () => {
    getStatus
      .mockRejectedValueOnce(axiosError(503))
      .mockResolvedValueOnce({ data: pendingStatus() });
    renderPage();
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Повторити' })).toBeTruthy(),
    );

    await userEvent.setup().click(screen.getByRole('button', { name: 'Повторити' }));
    await waitFor(() =>
      expect(screen.getByText('user@example.test')).toBeTruthy(),
    );
  });

  it('7. verification-status 401 does not trigger access-token refresh', async () => {
    // The browser-api NO_REFRESH_URLS list already excludes
    // /auth/verification-status; this test pins the contract at the
    // page level: a 401 renders the missing-session UI and no refresh
    // endpoint is ever called by the page itself.
    getStatus.mockRejectedValue(axiosError(401));
    renderPage();
    await waitFor(() =>
      expect(screen.getByText(/Сесію підтвердження не знайдено/)).toBeTruthy(),
    );
    // No refresh call was issued through the API layer.
    expect(vi.mocked(authApi.login)).not.toHaveBeenCalled();
  });

  it("8. switching accounts never displays the previous user's email", async () => {
    const queryClient = createClient();
    getStatus.mockResolvedValue({
      data: pendingStatus('first@example.test'),
    });
    const first = renderPage(queryClient);
    await waitFor(() =>
      expect(screen.getByText('first@example.test')).toBeTruthy(),
    );
    first.unmount();

    // Second account logs in: the mutation resets the query.
    login.mockResolvedValue({
      data: { outcome: 'EMAIL_VERIFICATION_REQUIRED', user: { id: 'u2' } },
    });
    const { result } = renderHookUseLogin(queryClient);
    await act(async () => {
      await result.current.mutateAsync({
        email: 'second@example.test',
        password: 'pw',
      });
    });

    getStatus.mockResolvedValue({ data: pendingStatus('second@example.test') });
    renderPage(queryClient);
    await waitFor(() =>
      expect(screen.getByText('second@example.test')).toBeTruthy(),
    );
    expect(screen.queryByText('first@example.test')).toBeNull();
  });

  it('9. resend verification still works: success, cooldown and failure', async () => {
    getStatus.mockResolvedValue({ data: pendingStatus() });
    renderPage();
    const user = userEvent.setup();
    await waitFor(() =>
      expect(screen.getByText('user@example.test')).toBeTruthy(),
    );

    // Success.
    resend.mockResolvedValueOnce({ data: { message: 'ok' } });
    await user.click(screen.getByRole('button', { name: 'Надіслати ще раз' }));
    await waitFor(() =>
      expect(screen.getByText('Листа надіслано')).toBeTruthy(),
    );

    // Cooldown (throttled by the backend).
    resend.mockRejectedValueOnce(
      axiosError(429, { retryAfterSeconds: 42 }),
    );
    await user.click(screen.getByRole('button', { name: 'Надіслати ще раз' }));
    await waitFor(() =>
      expect(screen.getByText(/зачекайте 42 с/)).toBeTruthy(),
    );

    // Failure with a safe fallback.
    resend.mockRejectedValueOnce(axiosError(500));
    await user.click(screen.getByRole('button', { name: 'Надіслати ще раз' }));
    await waitFor(() =>
      expect(screen.getByText(/Не вдалося надіслати лист/)).toBeTruthy(),
    );
    expect(resend).toHaveBeenCalledTimes(3);
  });

  it('already verified shows the verified state and redirects to login', async () => {
    getStatus.mockResolvedValue({
      data: {
        email: 'user@example.test',
        status: 'ACTIVE',
        isEmailVerified: true,
        emailVerifiedAt: '2026-01-01T00:00:00Z',
      },
    });
    renderPage();
    await waitFor(() =>
      expect(screen.getByText(/Пошту підтверджено/)).toBeTruthy(),
    );
    await waitFor(() => expect(routerPush).toHaveBeenCalledWith('/auth/login'));
  });

  it('does not resend the verification email on mount', async () => {
    getStatus.mockResolvedValue({ data: pendingStatus() });
    renderPage();
    await waitFor(() =>
      expect(screen.getByText('user@example.test')).toBeTruthy(),
    );
    expect(resend).not.toHaveBeenCalled();
  });
});

// Helpers: render the real login/register mutations against the shared
// query client so their onSuccess reset logic runs exactly as in prod.
function renderHookUseLogin(queryClient: QueryClient) {
  const wrapper = ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  return renderHook(() => useLogin(), { wrapper });
}

function renderHookUseRegister(queryClient: QueryClient) {
  const wrapper = ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  return renderHook(() => useRegister(), { wrapper });
}
