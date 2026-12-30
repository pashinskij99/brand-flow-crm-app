import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AxiosError } from 'axios';
import { NovaPoshtaForm } from './nova-poshta-form';
import { InstagramForm } from './instagram-form';
import { authApi } from '@/features/auth/api/auth.api';

vi.mock('@/features/auth/api/auth.api', () => ({
  authApi: {
    getCurrentUser: vi.fn(),
    getUserOnboardingStatus: vi.fn(),
    getBrandOnboarding: vi.fn(),
    skipNovaPoshta: vi.fn(),
    skipInstagram: vi.fn(),
    completeBrandOnboarding: vi.fn(),
  },
}));

const skipNovaPoshta = authApi.skipNovaPoshta as ReturnType<typeof vi.fn>;
const skipInstagram = authApi.skipInstagram as ReturnType<typeof vi.fn>;
const completeOnboarding = authApi.completeBrandOnboarding as ReturnType<typeof vi.fn>;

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

const onBack = vi.fn();
const onSkipped = vi.fn();
const onCompleted = vi.fn();
const onForward = vi.fn();

function renderForm(ui: React.ReactNode) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('NovaPoshtaForm', () => {
  it('shows one forward action and no unavailable integration controls', () => {
    renderForm(
      <NovaPoshtaForm brandId="b1" onBack={onBack} onSkipped={onSkipped} />,
    );
    expect(
      screen.getByRole('button', { name: 'Пропустити й продовжити' }),
    ).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Назад' })).toBeTruthy();
    // No duplicate skip link, no disabled key/sender/warehouse controls.
    expect(screen.queryByText('Заповнити пізніше')).toBeNull();
    expect(screen.queryByLabelText('Ключ API')).toBeNull();
    expect(screen.queryByLabelText('Відправник')).toBeNull();
    expect(screen.queryByLabelText('Місто та відділення')).toBeNull();
    expect(
      screen.getByText(
        'Підключення Нової пошти поки недоступне. Ви можете продовжити без нього.',
      ),
    ).toBeTruthy();
  });

  it('calls the skip mutation once for the active brand on success', async () => {
    const user = userEvent.setup();
    skipNovaPoshta.mockResolvedValue({
      data: { brandId: 'b1', completed: false, currentStep: 'CONNECT_INSTAGRAM' },
    });
    renderForm(
      <NovaPoshtaForm brandId="b1" onBack={onBack} onSkipped={onSkipped} />,
    );

    await user.click(
      screen.getByRole('button', { name: 'Пропустити й продовжити' }),
    );
    await waitFor(() => expect(onSkipped).toHaveBeenCalledTimes(1));
    expect(skipNovaPoshta).toHaveBeenCalledTimes(1);
    expect(skipNovaPoshta).toHaveBeenCalledWith('b1');
  });

  it('a double click sends only one skip request', async () => {
    const user = userEvent.setup();
    let resolveSkip: (value: unknown) => void = () => {};
    skipNovaPoshta.mockReturnValue(
      new Promise((resolve) => {
        resolveSkip = resolve;
      }),
    );
    renderForm(
      <NovaPoshtaForm brandId="b1" onBack={onBack} onSkipped={onSkipped} />,
    );

    const skip = screen.getByRole('button', {
      name: 'Пропустити й продовжити',
    });
    await user.click(skip);
    await user.click(skip);
    expect(skipNovaPoshta).toHaveBeenCalledTimes(1);

    resolveSkip({ data: { brandId: 'b1', completed: false } });
    await waitFor(() => expect(onSkipped).toHaveBeenCalledTimes(1));
  });

  it('a failure shows a recoverable error and never advances', async () => {
    const user = userEvent.setup();
    skipNovaPoshta.mockRejectedValue(axiosError(503));
    renderForm(
      <NovaPoshtaForm brandId="b1" onBack={onBack} onSkipped={onSkipped} />,
    );

    await user.click(
      screen.getByRole('button', { name: 'Пропустити й продовжити' }),
    );
    expect(
      await screen.findByText('Не вдалося зберегти вибір. Спробуйте ще раз.'),
    ).toBeTruthy();
    expect(onSkipped).not.toHaveBeenCalled();

    // Recoverable: a retry after the failure works.
    skipNovaPoshta.mockResolvedValue({
      data: { brandId: 'b1', completed: false },
    });
    await user.click(
      screen.getByRole('button', { name: 'Пропустити й продовжити' }),
    );
    await waitFor(() => expect(onSkipped).toHaveBeenCalledTimes(1));
  });

  it('review mode performs zero writes and moves forward locally', async () => {
    const user = userEvent.setup();
    renderForm(
      <NovaPoshtaForm
        brandId="b1"
        onBack={onBack}
        onSkipped={onSkipped}
        review
        onForward={onForward}
      />,
    );

    await user.click(screen.getByRole('button', { name: 'Далі' }));
    expect(onForward).toHaveBeenCalledTimes(1);
    expect(skipNovaPoshta).not.toHaveBeenCalled();
    expect(onSkipped).not.toHaveBeenCalled();
  });
});

describe('InstagramForm', () => {
  it('shows one forward action and one availability message', () => {
    renderForm(
      <InstagramForm brandId="b1" onBack={onBack} onCompleted={onCompleted} />,
    );
    expect(
      screen.getByRole('button', { name: 'Завершити без Instagram' }),
    ).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Назад' })).toBeTruthy();
    expect(screen.queryByText('Заповнити пізніше')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Підключити Instagram' })).toBeNull();
    expect(
      screen.getByText(
        'Підключення Instagram поки недоступне. Ви можете завершити налаштування без нього.',
      ),
    ).toBeTruthy();
  });

  it('uses the skip mutation alone (auto-completes) and never calls complete', async () => {
    const user = userEvent.setup();
    skipInstagram.mockResolvedValue({
      data: { brandId: 'b1', completed: true, currentStep: 'COMPLETED' },
    });
    renderForm(
      <InstagramForm brandId="b1" onBack={onBack} onCompleted={onCompleted} />,
    );

    await user.click(
      screen.getByRole('button', { name: 'Завершити без Instagram' }),
    );
    await waitFor(() => expect(onCompleted).toHaveBeenCalledTimes(1));
    expect(skipInstagram).toHaveBeenCalledTimes(1);
    expect(skipInstagram).toHaveBeenCalledWith('b1');
    expect(completeOnboarding).not.toHaveBeenCalled();
  });

  it('a double click sends only one request', async () => {
    const user = userEvent.setup();
    let resolveSkip: (value: unknown) => void = () => {};
    skipInstagram.mockReturnValue(
      new Promise((resolve) => {
        resolveSkip = resolve;
      }),
    );
    renderForm(
      <InstagramForm brandId="b1" onBack={onBack} onCompleted={onCompleted} />,
    );

    const finish = screen.getByRole('button', {
      name: 'Завершити без Instagram',
    });
    await user.click(finish);
    await user.click(finish);
    expect(skipInstagram).toHaveBeenCalledTimes(1);

    resolveSkip({ data: { brandId: 'b1', completed: true } });
    await waitFor(() => expect(onCompleted).toHaveBeenCalledTimes(1));
  });

  it('a failure shows a recoverable error and never completes', async () => {
    const user = userEvent.setup();
    skipInstagram.mockRejectedValue(axiosError(400));
    renderForm(
      <InstagramForm brandId="b1" onBack={onBack} onCompleted={onCompleted} />,
    );

    await user.click(
      screen.getByRole('button', { name: 'Завершити без Instagram' }),
    );
    expect(
      await screen.findByText('Не вдалося зберегти вибір. Спробуйте ще раз.'),
    ).toBeTruthy();
    expect(onCompleted).not.toHaveBeenCalled();
    expect(completeOnboarding).not.toHaveBeenCalled();
  });

  it('review mode performs zero writes and moves forward locally', async () => {
    const user = userEvent.setup();
    renderForm(
      <InstagramForm
        brandId="b1"
        onBack={onBack}
        onCompleted={onCompleted}
        review
        onForward={onForward}
      />,
    );

    await user.click(screen.getByRole('button', { name: 'Далі' }));
    expect(onForward).toHaveBeenCalledTimes(1);
    expect(skipInstagram).not.toHaveBeenCalled();
    expect(completeOnboarding).not.toHaveBeenCalled();
    expect(onCompleted).not.toHaveBeenCalled();
  });
});
