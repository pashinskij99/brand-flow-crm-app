import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, waitFor, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AxiosError } from 'axios';
import VerifyEmailClient from './_client';
import { authApi } from '@/features/auth/api/auth.api';

const routerPush = vi.fn();

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: routerPush, replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams('token=link-token'),
}));

vi.mock('@/features/auth/api/auth.api', () => ({
  authApi: {
    verifyEmail: vi.fn(),
    getVerificationStatus: vi.fn(),
    resendVerification: vi.fn(),
  },
}));

const verifyEmail = authApi.verifyEmail as ReturnType<typeof vi.fn>;
const getStatus = authApi.getVerificationStatus as ReturnType<typeof vi.fn>;
const resendVerification = authApi.resendVerification as ReturnType<typeof vi.fn>;

function renderClient() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <VerifyEmailClient />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  getStatus.mockResolvedValue({
    data: {
      email: 'user@example.test',
      status: 'PENDING_VERIFICATION',
      isEmailVerified: false,
      emailVerifiedAt: null,
    },
  });
  resendVerification.mockResolvedValue({ data: { message: 'ok' } });
  // Resend-flow tests: the link token is not being verified; a
  // rejected submission keeps the page in the pending flow.
  verifyEmail.mockRejectedValue(
    Object.assign(new Error('invalid link'), {
      response: { status: 400, data: {}, headers: {}, config: {} },
    }),
  );
});

describe('VerifyEmailClient single submission', () => {
  it('submits the link token exactly once despite re-renders', async () => {
    verifyEmail.mockResolvedValue({ data: { message: 'ok' } });
    const { rerender } = renderClient();

    // Simulate re-renders (e.g. Strict Mode double mount, query updates).
    rerender(
      <QueryClientProvider client={new QueryClient()}>
        <VerifyEmailClient />
      </QueryClientProvider>,
    );

    await waitFor(() => expect(verifyEmail).toHaveBeenCalledTimes(1));
    expect(verifyEmail).toHaveBeenCalledWith('link-token');
  });

  it('does not resubmit the same token after completion', async () => {
    verifyEmail.mockResolvedValue({ data: { message: 'ok' } });
    renderClient();

    await waitFor(() => expect(verifyEmail).toHaveBeenCalledTimes(1));
    // Give any duplicate effect runs a chance to fire.
    await new Promise((r) => setTimeout(r, 20));
    expect(verifyEmail).toHaveBeenCalledTimes(1);
  });

  it('shows the invalid/expired message on rejection', async () => {
    // A real AxiosError, as axios throws in production: a 400 is a
    // definitive rejection, never a transient failure.
    const rejection = new AxiosError(
      'Request failed with status 400',
      '400',
      undefined,
      undefined,
      { status: 400, data: { message: 'Invalid or expired verification token' }, headers: {}, config: {} } as never,
    );
    verifyEmail.mockRejectedValue(rejection);
    const { container } = renderClient();

    await waitFor(
      () =>
        expect(container.textContent).toContain('Посилання недійсне'),
      { timeout: 3000 },
    );
    expect(verifyEmail).toHaveBeenCalledTimes(1);
  });

  it('handles a new token by submitting it', async () => {
    verifyEmail.mockResolvedValue({ data: { message: 'ok' } });
    renderClient();

    await waitFor(() => expect(verifyEmail).toHaveBeenCalledTimes(1));
    expect(verifyEmail).toHaveBeenCalledWith('link-token');
  });

  // Resend success must keep the user in the pending flow: show
  // "Листа надіслано", never mark the account verified, never trigger
  // the verified redirect, never issue a full session.
  it('resend success shows "Листа надіслано" and stays pending', async () => {
    const { container } = renderClient();
    await waitFor(() =>
      expect(container.textContent).toContain('user@example.test'),
    );

    await userEvent.setup().click(
      screen.getByRole('button', { name: 'Надіслати ще раз' }),
    );
    await waitFor(() =>
      expect(container.textContent).toContain('Листа надіслано'),
    );
    // Still pending: resend button present, no verified redirect.
    expect(screen.getByRole('button', { name: 'Надіслати ще раз' })).toBeTruthy();
    expect(routerPush).not.toHaveBeenCalledWith('/auth/login');
    expect(resendVerification).toHaveBeenCalledTimes(1);
  });

  it('resend failure shows error and keeps resend available', async () => {
    resendVerification.mockRejectedValueOnce(
      Object.assign(new Error('failed'), {
        response: { status: 503, data: {}, headers: {}, config: {} },
      }),
    );
    const { container } = renderClient();
    await waitFor(() =>
      expect(container.textContent).toContain('user@example.test'),
    );

    await userEvent.setup().click(
      screen.getByRole('button', { name: 'Надіслати ще раз' }),
    );
    await waitFor(() =>
      expect(container.textContent).toContain('Не вдалося надіслати лист'),
    );
    // Resend still available after failure.
    expect(screen.getByRole('button', { name: 'Надіслати ще раз' })).toBeTruthy();
  });

  it('resend cooldown shows wait message and keeps button disabled', async () => {
    resendVerification.mockRejectedValueOnce(
      Object.assign(new Error('failed'), {
        response: {
          status: 400,
          data: { message: 'cooldown', retryAfterSeconds: 42 },
          headers: {},
          config: {},
        },
      }),
    );
    const { container } = renderClient();
    await waitFor(() =>
      expect(container.textContent).toContain('user@example.test'),
    );

    await userEvent.setup().click(
      screen.getByRole('button', { name: 'Надіслати ще раз' }),
    );
    await waitFor(() =>
      expect(container.textContent).toContain('зачекайте 42 с'),
    );
  });

  // A deliberate retry for a definitive rejection (400) must NOT
  // resubmit the expired/used link: the retry button is not shown.
  it('a definitive rejection shows no retry button and never resubmits', async () => {
    verifyEmail.mockRejectedValueOnce(
      new AxiosError('failed', '400', undefined, undefined, {
        status: 400, data: {}, headers: {}, config: {},
      } as never),
    );
    const { container } = renderClient();
    await waitFor(() =>
      expect(container.textContent).toContain('Посилання недійсне'),
    );

    expect(
      screen.queryByRole('button', { name: 'Спробувати ще раз' }),
    ).toBeNull();
    expect(verifyEmail).toHaveBeenCalledTimes(1);
  });

  // A transient failure (5xx) is retryable: clicking "Спробувати ще раз"
  // must actually perform the operation — first checking the status,
  // then resubmitting the token. This test fails if the button only
  // clears local state without the expected network calls.
  it('retry after a transient failure checks status and resubmits the token', async () => {
    verifyEmail.mockRejectedValueOnce(
      new AxiosError('server down', '503', undefined, undefined, {
        status: 503, data: {}, headers: {}, config: {},
      } as never),
    );
    const { container } = renderClient();
    await waitFor(() =>
      expect(container.textContent).toContain('сервер тимчасово недоступний'),
    );
    expect(verifyEmail).toHaveBeenCalledTimes(1);

    // The prior outcome is uncertain: the retry first refetches the
    // status. It reports still unverified, so the token is resubmitted.
    getStatus.mockResolvedValueOnce({
      data: {
        email: 'user@example.test',
        status: 'PENDING_VERIFICATION',
        isEmailVerified: false,
        emailVerifiedAt: null,
      },
    });
    verifyEmail.mockResolvedValueOnce({ data: { message: 'ok' } });

    await userEvent.setup().click(
      screen.getByRole('button', { name: 'Спробувати ще раз' }),
    );

    await waitFor(() =>
      expect(getStatus).toHaveBeenCalledTimes(2),
    );
    await waitFor(() => expect(verifyEmail).toHaveBeenCalledTimes(2));
    expect(verifyEmail).toHaveBeenLastCalledWith('link-token');
    await waitFor(() =>
      expect(container.textContent).toContain('Пошту підтверджено'),
    );
  });

  // If the uncertain prior attempt actually succeeded, the retry must
  // detect it via the status check and never resubmit the token.
  it('retry detects a succeeded prior attempt via status and does not resubmit', async () => {
    verifyEmail.mockRejectedValueOnce(
      new AxiosError('server down', '503', undefined, undefined, {
        status: 503, data: {}, headers: {}, config: {},
      } as never),
    );
    const { container } = renderClient();
    await waitFor(() =>
      expect(container.textContent).toContain('сервер тимчасово недоступний'),
    );

    getStatus.mockResolvedValueOnce({
      data: {
        email: 'user@example.test',
        status: 'ACTIVE',
        isEmailVerified: true,
        emailVerifiedAt: '2026-01-01T00:00:00Z',
      },
    });

    await userEvent.setup().click(
      screen.getByRole('button', { name: 'Спробувати ще раз' }),
    );

    await waitFor(() =>
      expect(getStatus).toHaveBeenCalledTimes(2),
    );
    expect(verifyEmail).toHaveBeenCalledTimes(1);
    await waitFor(() =>
      expect(container.textContent).toContain('Пошту підтверджено'),
    );
  });

  // Duplicate clicks on the retry button must not fire duplicate
  // submissions: the button is disabled while the retry is in flight.
  it('duplicate retry clicks do not double-submit', async () => {
    verifyEmail.mockRejectedValueOnce(
      new AxiosError('server down', '503', undefined, undefined, {
        status: 503, data: {}, headers: {}, config: {},
      } as never),
    );
    const { container } = renderClient();
    await waitFor(() =>
      expect(container.textContent).toContain('сервер тимчасово недоступний'),
    );

    let resolveVerify: (value: unknown) => void = () => {};
    verifyEmail.mockReturnValueOnce(
      new Promise((resolve) => {
        resolveVerify = resolve;
      }),
    );

    const retryButton = screen.getByRole('button', {
      name: 'Спробувати ще раз',
    });
    await userEvent.setup().click(retryButton);
    await userEvent.setup().click(retryButton);

    await waitFor(() => expect(verifyEmail).toHaveBeenCalledTimes(2));
    resolveVerify({ data: { message: 'ok' } });
    await waitFor(() =>
      expect(container.textContent).toContain('Пошту підтверджено'),
    );
  });
});
