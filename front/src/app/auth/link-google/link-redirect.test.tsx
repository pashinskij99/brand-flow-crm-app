import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import LinkGooglePage from './page';
import { authApi } from '@/features/auth/api/auth.api';

/**
 * BF-058/BF-061 step 02 regression coverage (branch 3: password-link
 * confirmation). Pins the CURRENT behavior that the approved continuation
 * contract must change: after a successful password confirmation the page
 * unconditionally redirects to /dashboard, losing any pending invitation.
 * No production path is mocked as passing; these tests document the gap
 * until the continuation contract is approved and implemented.
 */

const pushMock = vi.fn();
const replaceMock = vi.fn();

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: pushMock, replace: replaceMock }),
}));

vi.mock('@/features/auth/api/auth.api', () => ({
  authApi: {
    getLinkingStatus: vi.fn(),
    confirmLinking: vi.fn(),
    cancelLinking: vi.fn(),
  },
}));

const statusMock = authApi.getLinkingStatus as ReturnType<typeof vi.fn>;
const confirmMock = authApi.confirmLinking as ReturnType<typeof vi.fn>;
const cancelMock = authApi.cancelLinking as ReturnType<typeof vi.fn>;

beforeEach(() => {
  vi.clearAllMocks();
  statusMock.mockResolvedValue({
    data: { email: 'invitee@example.test', provider: 'GOOGLE' },
  });
});

describe('LinkGooglePage redirect behavior (BF-061 branch 3)', () => {
  it('currently redirects to /dashboard after password confirmation, losing any pending invitation', async () => {
    confirmMock.mockResolvedValue({ data: { user: { id: 'u1' } } });
    render(<LinkGooglePage />);

    await screen.findByText('Підтвердіть пароль BrandFlow');

    fireEvent.change(screen.getByLabelText('Пароль BrandFlow'), {
      target: { value: 'Password123!' },
    });
    fireEvent.click(
      screen.getByRole('button', { name: 'Підтвердити пароль' }),
    );

    await waitFor(() => expect(confirmMock).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(replaceMock).toHaveBeenCalledWith('/dashboard'));

    // The unconditional dashboard redirect is the gap the continuation
    // contract must replace with the invitation review destination.
    expect(replaceMock).not.toHaveBeenCalledWith(
      expect.stringMatching(/invite|review/i),
    );
  });

  it('does not double-submit the confirmation', async () => {
    let resolveConfirm: (value: unknown) => void = () => {};
    confirmMock.mockReturnValue(
      new Promise((resolve) => {
        resolveConfirm = resolve;
      }),
    );
    render(<LinkGooglePage />);

    await screen.findByText('Підтвердіть пароль BrandFlow');

    fireEvent.change(screen.getByLabelText('Пароль BrandFlow'), {
      target: { value: 'Password123!' },
    });
    const submit = screen.getByRole('button', { name: 'Підтвердити пароль' });
    fireEvent.click(submit);
    await waitFor(() => expect(confirmMock).toHaveBeenCalledTimes(1));
    fireEvent.click(submit);

    expect(confirmMock).toHaveBeenCalledTimes(1);
    resolveConfirm({ data: { user: { id: 'u1' } } });
    await waitFor(() =>
      expect(replaceMock).toHaveBeenCalledWith('/dashboard'),
    );
  });

  it('cancels the linking and returns to login without confirming', async () => {
    cancelMock.mockResolvedValue({ data: { message: 'ok' } });
    render(<LinkGooglePage />);

    await screen.findByText('Підтвердіть пароль BrandFlow');

    fireEvent.click(
      screen.getByRole('button', { name: 'Скасувати прив’язку' }),
    );

    await waitFor(() => expect(cancelMock).toHaveBeenCalledTimes(1));
    expect(confirmMock).not.toHaveBeenCalled();
    expect(replaceMock).toHaveBeenCalledWith(
      '/auth/login?error=google_link_cancelled',
    );
  });

  it('shows a Ukrainian error and keeps the form when confirmation fails', async () => {
    confirmMock.mockRejectedValue({
      response: { data: { message: 'Invalid password' } },
    });
    render(<LinkGooglePage />);

    await screen.findByText('Підтвердіть пароль BrandFlow');

    fireEvent.change(screen.getByLabelText('Пароль BrandFlow'), {
      target: { value: 'WrongPassword1!' },
    });
    fireEvent.click(
      screen.getByRole('button', { name: 'Підтвердити пароль' }),
    );

    await waitFor(() => expect(confirmMock).toHaveBeenCalledTimes(1));
    await waitFor(() =>
      expect(screen.getByText('Invalid password')).toBeTruthy(),
    );
    // No navigation on failure; the user can retry.
    expect(replaceMock).not.toHaveBeenCalledWith('/dashboard');
  });
});
