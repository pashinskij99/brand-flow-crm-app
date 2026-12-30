'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  useVerificationStatus,
  useResendVerification,
  useLogout,
} from '@/features/auth/api/auth.queries';
import { Button } from '@/components/ui/button';
import {
  Alert,
  AlertDescription,
  AlertTitle,
} from '@/components/ui/alert';
import { AuthShell } from '@/features/auth/components/auth-shell';
import { isAxiosError } from 'axios';

type ResendState = 'idle' | 'pending' | 'success' | 'error';

interface ResendErrorData {
  message?: string;
  code?: string;
  retryAfterSeconds?: number | null;
}

/** True for temporary failures (offline, timeout, 5xx) that can be retried. */
function isTemporaryError(error: unknown): boolean {
  if (!isAxiosError(error)) return true;
  const status = error.response?.status;
  return status === undefined || status >= 500;
}

/** True when the backend definitively reports no verification session (401). */
function isMissingSession(error: unknown): boolean {
  return isAxiosError(error) && error.response?.status === 401;
}

export default function VerifyEmailRequiredPage() {
  const router = useRouter();
  const {
    data: status,
    isPending: statusPending,
    isError: statusError,
    error: statusErrorObject,
    refetch: refetchStatus,
    isFetching: statusFetching,
  } = useVerificationStatus();
  const resendVerification = useResendVerification();
  const logout = useLogout();
  const [resendState, setResendState] = useState<ResendState>('idle');
  const [resendMessage, setResendMessage] = useState<string>('');
  const redirected = useRef(false);

  const isVerified = status?.isEmailVerified === true;
  const email = status?.email ?? null;
  const resendPending = resendVerification.isPending;
  const logoutPending = logout.isPending;

  // Once verified, redirect to login so the user can obtain a full session.
  useEffect(() => {
    if (redirected.current) return;
    if (isVerified) {
      redirected.current = true;
      router.push('/auth/login');
    }
  }, [isVerified, router]);

  const handleResend = async () => {
    setResendMessage('');
    setResendState('pending');
    try {
      await resendVerification.mutateAsync();
      setResendState('success');
    } catch (err) {
      if (isAxiosError(err)) {
        const data = err.response?.data as ResendErrorData | undefined;
        const retryAfterSeconds = data?.retryAfterSeconds ?? null;
        if (retryAfterSeconds && retryAfterSeconds > 0) {
          // Cooldown: the backend throttles resends.
          setResendMessage(
            `Будь ласка, зачекайте ${retryAfterSeconds} с перед повторною спробою.`,
          );
        } else if (data?.code === 'VERIFICATION_EMAIL_DELIVERY_FAILED') {
          setResendMessage(
            'Не вдалося надіслати лист. Спробуйте ще раз — повторне надсилання не має очікування.',
          );
        } else if (isTemporaryError(err)) {
          setResendMessage(
            'Не вдалося надіслати лист: сервер тимчасово недоступний. Спробуйте пізніше.',
          );
        } else {
          setResendMessage(
            'Не вдалося надіслати лист підтвердження. Спробуйте пізніше.',
          );
        }
      } else {
        setResendMessage(
          'Не вдалося надіслати лист: перевірте з\u2019єднання та спробуйте ще раз.',
        );
      }
      setResendState('error');
    }
  };

  const handleBackToSignIn = async () => {
    try {
      // Clears the verification session cookie server-side.
      await logout.mutateAsync();
    } catch {
      // Ignore logout errors; still redirect to sign in.
    }
    router.push('/auth/login');
  };

  // 1. Initial loading: the status query is resolving for the first time.
  if (statusPending) {
    return (
      <AuthShell title="Підтвердьте пошту">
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

  // 5/6. Temporary network or backend error: retry with the query's own
  // refetch; never claim the session expired from a failed request.
  if (statusError && isTemporaryError(statusErrorObject)) {
    return (
      <AuthShell title="Не вдалося завантажити стан">
        <p className="text-sm text-muted-foreground text-center">
          Не вдалося завантажити стан підтвердження. Перевірте з\u2019єднання та
          спробуйте ще раз.
        </p>
        <Button
          className="mt-4 w-full"
          onClick={() => void refetchStatus()}
          disabled={statusFetching}
        >
          {statusFetching ? 'Повторюємо…' : 'Повторити'}
        </Button>
      </AuthShell>
    );
  }

  // 3. Missing or expired verification session: the backend definitively
  // rejected the restricted-session cookie (401). A failed request is
  // never treated as a missing session by itself.
  if (statusError ? isMissingSession(statusErrorObject) : !status) {
    return (
      <AuthShell title="Сесію підтвердження не знайдено">
        <p className="text-sm text-muted-foreground text-center">
          Сесія підтвердження електронної пошти відсутня або прострочена.
          Будь ласка, увійдіть ще раз.
        </p>
        <Button
          className="mt-4 w-full"
          onClick={() => router.push('/auth/login')}
        >
          Увійти
        </Button>
      </AuthShell>
    );
  }

  // 4. Already verified email.
  if (isVerified) {
    return (
      <AuthShell title="Пошту підтверджено">
        <p className="text-sm text-muted-foreground text-center">
          Вашу адресу електронної пошти підтверджено. Тепер ви можете увійти.
        </p>
        <Button className="w-full" onClick={() => router.push('/auth/login')}>
          Увійти
        </Button>
      </AuthShell>
    );
  }

  // 2. Valid pending verification session.
  return (
    <AuthShell title="Підтвердьте пошту">
      <p className="text-sm text-muted-foreground text-center">
        Для завершення реєстрації підтвердіть адресу{' '}
        <span className="font-medium text-foreground">{email}</span>. Ми надіслали
        вам листа з посиланням для підтвердження.
      </p>

      {/* 8. Resend success. */}
      {resendState === 'success' && (
        <Alert>
          <AlertTitle>Листа надіслано</AlertTitle>
          <AlertDescription>
            Перевірте свою поштову скриньку та перейдіть за посиланням із листа.
          </AlertDescription>
        </Alert>
      )}

      {/* 9/10. Resend cooldown or failure. */}
      {resendState === 'error' && resendMessage && (
        <Alert variant="destructive">
          <AlertTitle>Не вдалося надіслати</AlertTitle>
          <AlertDescription>{resendMessage}</AlertDescription>
        </Alert>
      )}

      {/* 7. Resend pending. */}
      <Button
        className="w-full"
        onClick={handleResend}
        disabled={resendPending || resendState === 'pending'}
      >
        {resendPending || resendState === 'pending'
          ? 'Надсилаємо…'
          : 'Надіслати ще раз'}
      </Button>

      <Button
        variant="outline"
        className="mt-3 w-full"
        onClick={handleBackToSignIn}
        disabled={logoutPending}
      >
        {logoutPending ? 'Виходимо…' : 'Увійти пізніше'}
      </Button>
    </AuthShell>
  );
}
