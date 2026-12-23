'use client';

import { useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useVerifyEmail } from '@/features/auth/api/auth.queries';
import { Button } from '@/components/ui/button';
import { AuthShell } from '@/features/auth/components/auth-shell';

type VerifyState = 'idle' | 'loading' | 'success' | 'error' | 'missing';

export default function VerifyEmailClient() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [state, setState] = useState<VerifyState>(() =>
    searchParams.get('token') ? 'idle' : 'missing',
  );
  const [errorMessage, setErrorMessage] = useState<string>('');
  const [hasRun, setHasRun] = useState(false);

  const token = searchParams.get('token');

  const mutation = useVerifyEmail();

  const goToLogin = () => router.push('/auth/login');

  useEffect(() => {
    if (!token || hasRun) return;

    void (async () => {
      setHasRun(true);
      setState('loading');
      setErrorMessage('');

      try {
        await mutation.mutateAsync(token);
        setState('success');
        router.push('/auth/login');
      } catch {
        setState('error');
        setErrorMessage(
          'Посилання недійсне або прострочене. Запросіть новий лист підтвердження.',
        );
      }
    })();
  }, [token, mutation, hasRun]);

  if (state === 'missing') {
    return (
      <AuthShell title="Посилання відсутнє" description="Токен підтвердження не надано у посиланні">
        <Button className="w-full" onClick={goToLogin}>
          Увійти
        </Button>
      </AuthShell>
    );
  }

  if (state === 'loading') {
    return (
      <AuthShell title="Перевіряємо пошту…" description="Будь ласка, зачекайте">
        <div className="flex items-center justify-center py-4">
          <svg
            className="h-6 w-6 animate-spin"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M21 12a9 9 0 1 1-6.219-8.56" />
          </svg>
        </div>
      </AuthShell>
    );
  }

  if (state === 'success') {
    return (
      <AuthShell title="Пошту підтверджено" description="Вашу адресу електронної пошти підтверджено. Тепер ви можете увійти.">
        <Button className="w-full" onClick={goToLogin}>
          Увійти
        </Button>
      </AuthShell>
    );
  }

  return (
    <AuthShell title="Помилка підтвердження" description={errorMessage || 'Посилання недійсне або прострочене.'}>
      <Button className="w-full" onClick={goToLogin}>
        Увійти
      </Button>
    </AuthShell>
  );
}
