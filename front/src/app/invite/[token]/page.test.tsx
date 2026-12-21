import { toast } from 'sonner';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import InvitePage from './page';
import { authApi } from '@/features/auth/api/auth.api';

const replace = vi.hoisted(() => vi.fn());
vi.mock('next/navigation', () => ({
  useParams: () => ({ token: 'tok' }),
  useRouter: () => ({ replace, push: vi.fn() }),
}));

vi.mock('@/features/auth/api/auth.api', () => ({
  authApi: {
    previewInvitation: vi.fn(),
    acceptInvitation: vi.fn(),
    registerInvitation: vi.fn(),
    login: vi.fn().mockResolvedValue({ data: {} }),
    logout: vi.fn().mockResolvedValue({ data: {} }),
    getCsrfToken: vi.fn().mockResolvedValue({ data: { csrfToken: 'csrf' } }),
  },
}));

const previewMock = authApi.previewInvitation as ReturnType<typeof vi.fn>;
const acceptMock = authApi.acceptInvitation as ReturnType<typeof vi.fn>;
const registerMock = authApi.registerInvitation as ReturnType<typeof vi.fn>;

const basePreview = {
  brandId: 'brand-1',
  brandName: 'Acme Corp',
  role: 'MEMBER',
  expiresAt: '2027-01-01T00:00:00.000Z',
};

function renderPage() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <InvitePage />
    </QueryClientProvider>,
  );
}

describe('Invitation page', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('shows a loading state while the preview is pending', async () => {
    previewMock.mockReturnValue(new Promise(() => {}));
    renderPage();
    expect(await screen.findByText('Loading invitation...')).toBeInTheDocument();
  });

  it('allows retry after a preview network error', async () => {
    previewMock.mockRejectedValue(new Error('network'));
    renderPage();
    await screen.findByText('Unable to load invitation');
    previewMock.mockResolvedValue({ data: { ...basePreview, state: 'EXPIRED' } });
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    await screen.findByText('Invitation Expired');
  });

  it.each([
    ['INVALID', 'Invalid Invitation'],
    ['EXPIRED', 'Invitation Expired'],
    ['REVOKED', 'Invitation Revoked'],
    ['ALREADY_ACCEPTED', 'Invitation Already Used'],
    ['SEAT_LIMIT_REACHED', 'Seat Limit Reached'],
    ['ACCOUNT_VERIFICATION_REQUIRED', 'Account Verification Required'],
  ])('renders the %s preview state', async (state, text) => {
    previewMock.mockResolvedValue({
      data: { ...basePreview, state, email: 'a@b.com' },
    });
    renderPage();
    expect(await screen.findByText(text)).toBeInTheDocument();
  });

  it('renders REGISTER_REQUIRED with a registration form and prefilled email', async () => {
    previewMock.mockResolvedValue({
      data: { ...basePreview, state: 'REGISTER_REQUIRED', email: 'new@example.com' },
    });
    renderPage();
    expect(
      await screen.findByText('Create Your Account'),
    ).toBeInTheDocument();
    expect(
      (screen.getByLabelText(/email address/i) as HTMLInputElement).value,
    ).toBe('new@example.com');
    expect(
      screen.getByRole('button', { name: /create account & join team/i }),
    ).toBeInTheDocument();
  });

  it('validates registration input before submitting', async () => {
    previewMock.mockResolvedValue({
      data: { ...basePreview, state: 'REGISTER_REQUIRED', email: 'new@example.com' },
    });
    renderPage();
    await screen.findByText('Create Your Account');

    fireEvent.click(
      screen.getByRole('button', { name: /create account & join team/i }),
    );

    await waitFor(() =>
      expect(screen.getByText('First name is required')).toBeInTheDocument(),
    );
    expect(registerMock).not.toHaveBeenCalled();
  });

  it('registers and navigates to the brand dashboard', async () => {
    previewMock.mockResolvedValue({
      data: { ...basePreview, state: 'REGISTER_REQUIRED', email: 'new@example.com' },
    });
    registerMock.mockResolvedValue({
      data: { brandId: 'brand-1', membershipId: 'm-1', role: 'MEMBER', userId: 'u-1' },
    });
    renderPage();
    await screen.findByText('Create Your Account');

    fireEvent.change(screen.getByLabelText(/first name/i), {
      target: { value: 'New' },
    });
    fireEvent.change(screen.getByLabelText(/last name/i), {
      target: { value: 'User' },
    });
    fireEvent.change(screen.getByLabelText(/^password$/i), {
      target: { value: 'Password123!' },
    });
    fireEvent.click(
      screen.getByRole('button', { name: /create account & join team/i }),
    );

    await waitFor(() =>
      expect(registerMock).toHaveBeenCalledWith(
        expect.objectContaining({
          token: 'tok',
          firstName: 'New',
          lastName: 'User',
          password: 'Password123!',
        }),
      ),
    );
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/dashboard'));
  });

  it('renders LOGIN_REQUIRED with the login form', async () => {
    previewMock.mockResolvedValue({
      data: { ...basePreview, state: 'LOGIN_REQUIRED', email: 'user@example.com' },
    });
    renderPage();
    expect(
      await screen.findByText('Sign In to Accept Invitation'),
    ).toBeInTheDocument();
  });

  it('renders READY_TO_ACCEPT with an explicit join confirmation', async () => {
    previewMock.mockResolvedValue({
      data: { ...basePreview, state: 'READY_TO_ACCEPT', email: 'user@example.com' },
    });
    renderPage();
    expect(await screen.findByText('Join Acme Corp')).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /join team/i }),
    ).toBeInTheDocument();
  });

  it('accepts the invitation from READY_TO_ACCEPT', async () => {
    previewMock.mockResolvedValue({
      data: { ...basePreview, state: 'READY_TO_ACCEPT', email: 'user@example.com' },
    });
    acceptMock.mockResolvedValue({
      data: { brandId: 'brand-1', membershipId: 'm-1', role: 'MEMBER' },
    });
    renderPage();
    await screen.findByText('Join Acme Corp');

    fireEvent.click(screen.getByRole('button', { name: /join team/i }));

    await waitFor(() =>
      expect(acceptMock).toHaveBeenCalledWith({ token: 'tok' }),
    );
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/dashboard'));
  });

  it('shows an error and refreshes the preview when acceptance fails', async () => {
    previewMock.mockResolvedValue({
      data: { ...basePreview, state: 'READY_TO_ACCEPT', email: 'user@example.com' },
    });
    acceptMock.mockRejectedValue({
      response: { data: { message: 'Invitation has been revoked' } },
    });
    renderPage();
    await screen.findByText('Join Acme Corp');

    fireEvent.click(screen.getByRole('button', { name: /join team/i }));

    await waitFor(() => expect(acceptMock).toHaveBeenCalled());
    expect(toast.error).toHaveBeenCalledWith('Failed to accept invitation');
    // Preview is re-fetched to reflect the updated state
    await waitFor(() => expect(previewMock).toHaveBeenCalledTimes(2));
  });

  it('renders EMAIL_MISMATCH with a sign-out action', async () => {
    previewMock.mockResolvedValue({
      data: {
        ...basePreview,
        state: 'EMAIL_MISMATCH',
        email: 'invited@example.com',
        authenticatedEmail: 'wrong@example.com',
      },
    });
    renderPage();
    expect(await screen.findByText('Account Mismatch')).toBeInTheDocument();
    expect(
      screen.getByText(/invited@example\.com/, { exact: false }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /sign out/i }),
    ).toBeInTheDocument();
  });

  it('calls server logout and resumes the invitation on sign-out', async () => {
    previewMock.mockResolvedValue({
      data: {
        ...basePreview,
        state: 'EMAIL_MISMATCH',
        email: 'invited@example.com',
        authenticatedEmail: 'wrong@example.com',
      },
    });
    renderPage();
    await screen.findByText('Account Mismatch');

    previewMock.mockResolvedValue({ data: { ...basePreview, state: 'LOGIN_REQUIRED' } });
    fireEvent.click(screen.getByRole('button', { name: /sign out/i }));

    await screen.findByText('Sign In to Accept Invitation');
    expect(authApi.logout).toHaveBeenCalledOnce();
    expect(previewMock).toHaveBeenLastCalledWith('tok');
  });
});
