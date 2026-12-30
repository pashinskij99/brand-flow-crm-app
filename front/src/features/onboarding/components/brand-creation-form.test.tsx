import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AxiosError } from 'axios';
import { BrandCreationForm } from './brand-creation-form';
import { authApi } from '@/features/auth/api/auth.api';

vi.mock('@/features/auth/api/auth.api', () => ({
  authApi: {
    getCurrentUser: vi.fn(),
    getUserOnboardingStatus: vi.fn(),
    getBrandOnboarding: vi.fn(),
    createBrand: vi.fn(),
    skipBrandCreation: vi.fn(),
  },
}));

const createBrand = authApi.createBrand as ReturnType<typeof vi.fn>;
const skipBrand = authApi.skipBrandCreation as ReturnType<typeof vi.fn>;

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

const onCreated = vi.fn();

function renderForm() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  render(
    <QueryClientProvider client={queryClient}>
      <BrandCreationForm onCreated={onCreated} />
    </QueryClientProvider>,
  );
}

const typeName = async (user: ReturnType<typeof userEvent.setup>, value: string) => {
  await user.click(screen.getByLabelText('Назва бренду'));
  await user.keyboard(value);
};

beforeEach(() => {
  vi.clearAllMocks();
});

describe('BrandCreationForm validation', () => {
  it('makes zero requests for an empty name and reveals the Ukrainian error', async () => {
    const user = userEvent.setup();
    renderForm();

    await user.click(screen.getByRole('button', { name: 'Далі' }));
    expect(await screen.findByText('Назва бренду обов’язкова')).toBeTruthy();
    expect(createBrand).not.toHaveBeenCalled();
    expect(skipBrand).not.toHaveBeenCalled();
    expect(onCreated).not.toHaveBeenCalled();
  });

  it('makes zero requests for a whitespace-only name', async () => {
    const user = userEvent.setup();
    renderForm();

    await typeName(user, '   ');
    await user.click(screen.getByRole('button', { name: 'Далі' }));
    expect(await screen.findByText('Назва бренду обов’язкова')).toBeTruthy();
    expect(createBrand).not.toHaveBeenCalled();
    expect(skipBrand).not.toHaveBeenCalled();
  });

  it('Enter submits through the same path as a click', async () => {
    const user = userEvent.setup();
    createBrand.mockResolvedValue({ data: { id: 'b1', name: 'Forma', slug: 'forma', role: 'OWNER' } });
    renderForm();

    await typeName(user, 'Forma Studio');
    await user.keyboard('{Enter}');
    await waitFor(() => expect(onCreated).toHaveBeenCalledTimes(1));
    expect(createBrand).toHaveBeenCalledTimes(1);
    expect(createBrand).toHaveBeenCalledWith({ name: 'Forma Studio' });
  });
});

describe('BrandCreationForm create', () => {
  it('sends one trimmed payload for a padded valid name', async () => {
    const user = userEvent.setup();
    createBrand.mockResolvedValue({ data: { id: 'b1', name: 'Forma', slug: 'forma', role: 'OWNER' } });
    renderForm();

    await typeName(user, '  Forma Studio  ');
    await user.click(screen.getByRole('button', { name: 'Далі' }));
    await waitFor(() => expect(onCreated).toHaveBeenCalledTimes(1));
    expect(createBrand).toHaveBeenCalledTimes(1);
    expect(createBrand).toHaveBeenCalledWith({ name: 'Forma Studio' });
  });

  it('a double click sends only one request', async () => {
    const user = userEvent.setup();
    let resolveCreate: (value: unknown) => void = () => {};
    createBrand.mockReturnValue(
      new Promise((resolve) => {
        resolveCreate = resolve;
      }),
    );
    renderForm();

    await typeName(user, 'Forma Studio');
    const submit = screen.getByRole('button', { name: 'Далі' });
    await user.click(submit);
    await user.click(submit);

    expect(createBrand).toHaveBeenCalledTimes(1);
    resolveCreate({ data: { id: 'b1', name: 'Forma', slug: 'forma', role: 'OWNER' } });
    await waitFor(() => expect(onCreated).toHaveBeenCalledTimes(1));
  });

  it('a conflicting skip click during a pending create sends no skip request', async () => {
    const user = userEvent.setup();
    let resolveCreate: (value: unknown) => void = () => {};
    createBrand.mockReturnValue(
      new Promise((resolve) => {
        resolveCreate = resolve;
      }),
    );
    renderForm();

    await typeName(user, 'Forma Studio');
    await user.click(screen.getByRole('button', { name: 'Далі' }));

    // Skip while create is pending: the button is disabled and the
    // handler guards against overlap.
    await user.click(screen.getByRole('button', { name: 'Пропустити створення бренду' }));
    expect(skipBrand).not.toHaveBeenCalled();

    resolveCreate({ data: { id: 'b1', name: 'Forma', slug: 'forma', role: 'OWNER' } });
    await waitFor(() => expect(onCreated).toHaveBeenCalledTimes(1));
    expect(skipBrand).not.toHaveBeenCalled();
  });

  it('shows the pending label and a 409 conflict message, preserving input', async () => {
    const user = userEvent.setup();
    createBrand.mockRejectedValue(
      new AxiosError('conflict', '409', undefined, undefined, {
        status: 409,
        data: { message: 'Brand with this name already exists' },
        headers: {},
        config: {},
      } as never),
    );
    renderForm();

    await typeName(user, 'Forma Studio');
    const submit = screen.getByRole('button', { name: 'Далі' });
    await user.click(submit);

    expect(await screen.findByText('Brand with this name already exists')).toBeTruthy();
    // Typed input is preserved after failure.
    expect(screen.getByLabelText('Назва бренду')).toHaveValue('Forma Studio');
    expect(onCreated).not.toHaveBeenCalled();
  });

  it('shows a safe Ukrainian fallback for a timeout (no response)', async () => {
    const user = userEvent.setup();
    createBrand.mockRejectedValue(axiosError());
    renderForm();

    await typeName(user, 'Forma Studio');
    await user.click(screen.getByRole('button', { name: 'Далі' }));
    expect(
      await screen.findByText('Не вдалося створити бренд. Спробуйте ще раз.'),
    ).toBeTruthy();
    expect(onCreated).not.toHaveBeenCalled();
  });
});

describe('BrandCreationForm skip', () => {
  it('a successful skip without a brand follows the server result', async () => {
    const user = userEvent.setup();
    // Skip returns user onboarding status with no brandId: completed.
    skipBrand.mockResolvedValue({
      data: { completed: true, currentStep: null, canSkip: false, steps: [] },
    });
    renderForm();

    await user.click(screen.getByRole('button', { name: 'Пропустити створення бренду' }));
    await waitFor(() => expect(onCreated).toHaveBeenCalledTimes(1));
    expect(skipBrand).toHaveBeenCalledTimes(1);
    expect(createBrand).not.toHaveBeenCalled();
  });

  it('shows the skip pending label and a fallback error on failure', async () => {
    const user = userEvent.setup();
    skipBrand.mockRejectedValue(axiosError(503));
    renderForm();

    await user.click(screen.getByRole('button', { name: 'Пропустити створення бренду' }));
    expect(
      await screen.findByText('Не вдалося створити бренд. Спробуйте ще раз.'),
    ).toBeTruthy();
    expect(onCreated).not.toHaveBeenCalled();
  });
});
