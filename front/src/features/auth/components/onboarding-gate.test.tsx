import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AxiosError } from 'axios';
import { OnboardingGate } from './onboarding-gate';
import { authApi } from '@/features/auth/api/auth.api';

vi.mock('@/features/auth/api/auth.api', () => ({
  authApi: {
    getCurrentUser: vi.fn(),
    getUserOnboardingStatus: vi.fn(),
    getBrandOnboarding: vi.fn(),
  },
}));

const me = authApi.getCurrentUser as ReturnType<typeof vi.fn>;
const userStatus = authApi.getUserOnboardingStatus as ReturnType<typeof vi.fn>;

const axiosError = (status?: number) =>
  new AxiosError(
    'failed',
    String(status),
    undefined,
    undefined,
    status !== undefined
      ? ({ status, data: {}, headers: {}, config: {} } as never)
      : undefined,
  );

const PRIVATE = 'PRIVATE-DASHBOARD-CONTENT';

const user = () => ({
  id: 'u1',
  isEmailVerified: true,
  memberships: [],
});

function renderGate() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <OnboardingGate>
        <div>{PRIVATE}</div>
      </OnboardingGate>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('OnboardingGate', () => {
  it('renders private children only for completed onboarding', async () => {
    me.mockResolvedValue({ data: user() });
    userStatus.mockResolvedValue({ data: { completed: true, currentStep: null } });
    renderGate();
    await waitFor(() => expect(screen.getByText(PRIVATE)).toBeTruthy());
  });

  it('hides private children while loading', () => {
    me.mockReturnValue(new Promise(() => {}));
    userStatus.mockReturnValue(new Promise(() => {}));
    const { container } = renderGate();
    expect(container.textContent).not.toContain(PRIVATE);
    expect(container.textContent).toContain('BrandFlow');
  });

  it('hides private children for guests (401) and shows the public shell', async () => {
    me.mockRejectedValue(axiosError(401));
    userStatus.mockRejectedValue(axiosError(401));
    const { container } = renderGate();
    await waitFor(() =>
      expect(container.textContent).not.toContain(PRIVATE),
    );
    expect(container.textContent).toContain('BrandFlow');
  });

  it('hides private children on outages and shows retry UI', async () => {
    me.mockRejectedValue(axiosError(503));
    userStatus.mockRejectedValue(axiosError(503));
    const { container } = renderGate();
    await waitFor(() =>
      expect(screen.getByText('Повторити')).toBeTruthy(),
    );
    expect(container.textContent).not.toContain(PRIVATE);
  });

  it('hides private children for incomplete onboarding (step)', async () => {
    me.mockResolvedValue({ data: user() });
    userStatus.mockResolvedValue({
      data: { completed: false, currentStep: 'CREATE_BRAND' },
    });
    const { container } = renderGate();
    await waitFor(() =>
      expect(container.textContent).not.toContain(PRIVATE),
    );
  });
});
