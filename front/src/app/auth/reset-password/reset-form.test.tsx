import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import ResetPasswordPage from './page';
import { authApi } from '@/features/auth/api/auth.api';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams('token=reset-token'),
}));

vi.mock('@/features/auth/api/auth.api', () => ({
  authApi: {
    resetPassword: vi.fn(),
  },
}));

const resetPassword = authApi.resetPassword as ReturnType<typeof vi.fn>;

beforeEach(() => {
  vi.clearAllMocks();
});

describe('ResetPasswordPage form validation', () => {
  it('sends nothing on mismatch and shows a field error', async () => {
    render(<ResetPasswordPage />);

    fireEvent.change(screen.getByLabelText('Новий пароль'), {
      target: { value: 'NewPassword123!' },
    });
    fireEvent.change(screen.getByLabelText('Підтвердити пароль'), {
      target: { value: 'DifferentPassword123!' },
    });
    fireEvent.click(screen.getByText('Зберегти пароль'));

    await waitFor(() =>
      expect(screen.getByText('Паролі не співпадають')).toBeTruthy(),
    );
    expect(resetPassword).not.toHaveBeenCalled();
  });

  it('sends nothing on weak input and shows a field error', async () => {
    render(<ResetPasswordPage />);

    fireEvent.change(screen.getByLabelText('Новий пароль'), {
      target: { value: 'weak' },
    });
    fireEvent.change(screen.getByLabelText('Підтвердити пароль'), {
      target: { value: 'weak' },
    });
    fireEvent.click(screen.getByText('Зберегти пароль'));

    await waitFor(() =>
      expect(
        screen.getByText('Пароль має містити принаймні 10 символів'),
      ).toBeTruthy(),
    );
    expect(resetPassword).not.toHaveBeenCalled();
  });

  it('sends only the expected DTO fields once on success', async () => {
    resetPassword.mockResolvedValue({ data: { message: 'ok' } });
    render(<ResetPasswordPage />);

    fireEvent.change(screen.getByLabelText('Новий пароль'), {
      target: { value: 'NewPassword123!' },
    });
    fireEvent.change(screen.getByLabelText('Підтвердити пароль'), {
      target: { value: 'NewPassword123!' },
    });
    fireEvent.click(screen.getByText('Зберегти пароль'));

    await waitFor(() => expect(resetPassword).toHaveBeenCalledTimes(1));
    expect(resetPassword).toHaveBeenCalledWith({
      token: 'reset-token',
      newPassword: 'NewPassword123!',
    });
  });

  it('shows the backend error without echoing password values', async () => {
    resetPassword.mockRejectedValue({
      response: { status: 400, data: { message: 'Invalid or expired reset token' } },
    });
    render(<ResetPasswordPage />);

    fireEvent.change(screen.getByLabelText('Новий пароль'), {
      target: { value: 'NewPassword123!' },
    });
    fireEvent.change(screen.getByLabelText('Підтвердити пароль'), {
      target: { value: 'NewPassword123!' },
    });
    fireEvent.click(screen.getByText('Зберегти пароль'));

    await waitFor(() =>
      expect(
        screen.getByText('Invalid or expired reset token'),
      ).toBeTruthy(),
    );
    expect(document.body.textContent).not.toContain('NewPassword123!');
  });
});
