'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  useVerifyEmail,
  useVerificationStatus,
  useResendVerification,
} from '@/features/auth/api/auth.queries';
import { Button } from '@/components/ui/button';
import {
  Alert,
  AlertDescription,
  AlertTitle,
} from '@/components/ui/alert';
import { AuthShell } from '@/features/auth/components/auth-shell';
import { isAxiosError, type AxiosError } from 'axios';

type PageState = 'idle' | 'verifying' | 'success' | 'error';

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

export default function VerifyEmailClient() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { data: status, isPending: statusPending, refetch: refetchStatus } =
    useVerificationStatus();
  const resendVerification = useResendVerification();
  const verifyEmail = useVerifyEmail();
  const [pageState, setPageState] = useState<PageState>('idle');
  const [resendState, setResendState] = useState<'idle' | 'pending' | 'success' | 'error'>('idle');
  const [errorMessage, setErrorMessage] = useState<string>('');
  // Whether the last verification failure was transient (network/5xx) and
  // may be retried with the same token. A definitive rejection (400) is
  // never resubmitted automatically — the user must request a new letter.
  const [retryable, setRetryable] = useState(false);
  const redirected = useRef(false);
  // Tracks the token currently being verified so Strict Mode double
  // mounts and effect re-runs never submit twice per attempt.
  const submittedToken = useRef<string | null>(null);
  // In-flight guard for the deliberate retry: a synchronous double
  // click cannot race the state update into a second submission.
  const retryInFlight = useRef(false);
  // mutateAsync identity changes every render; keep it in a ref so the
  // effect depends only on the token itself.
  const mutateAsyncRef = useRef(verifyEmail.mutateAsync);
  useEffect(() => {
    mutateAsyncRef.current = verifyEmail.mutateAsync;
  }, [verifyEmail.mutateAsync]);
  // Status refetch for the deliberate retry: checks the server-side
  // outcome before resubmitting an uncertain prior attempt.
  const statusRef = useRef(refetchStatus);
  useEffect(() => {
    statusRef.current = refetchStatus;
  }, [refetchStatus]);

  const token = searchParams.get('token');
  const isVerified = status?.isEmailVerified === true;
  const email = status?.email ?? null;

  // Once verified, redirect to login so the user can obtain a full session.
  useEffect(() => {
    if (redirected.current) return;
    if (isVerified) {
      redirected.current = true;
      router.push('/auth/login');
    }
  }, [isVerified, router]);

  // Verify the email link token exactly once per attempt. The effect
  // depends only on the token, so re-renders and Strict Mode remounts
  // do not re-submit and never mark an in-flight attempt stale. A
  // deliberate retry clears the marker and re-enters the effect.
  useEffect(() => {
    if (!token || redirected.current) return;
    if (submittedToken.current === token) return;

    submittedToken.current = token;

    (async () => {
      setPageState('verifying');
      try {
        await mutateAsyncRef.current(token);
        setRetryable(false);
        setPageState('success');
      } catch (err) {
        const axiosErr = err as AxiosError<ResendErrorData>;
        const retryAfterSeconds =
          axiosErr?.response?.data?.retryAfterSeconds ?? null;
        if (retryAfterSeconds && retryAfterSeconds > 0) {
          setRetryable(false);
          setErrorMessage(
            `Будь ласка, зачекайте ${retryAfterSeconds} с перед повторною спробою.`,
          );
        } else if (isTemporaryError(err)) {
          // Transient failure: the prior outcome is uncertain — the
          // request may have succeeded. A deliberate retry first checks
          // the server-side status before resubmitting the same token.
          setRetryable(true);
          setErrorMessage(
            'Не вдалося підтвердити пошту: сервер тимчасово недоступний. Спробуйте ще раз.',
          );
        } else {
          // Definitive rejection: the link is invalid, expired or used.
          // Never resubmit it automatically.
          setRetryable(false);
          setErrorMessage(
            'Посилання недійсне або прострочене. Запросіть новий лист підтвердження.',
          );
        }
        setPageState('error');
      }
    })();
  }, [token]);

  const handleRetry = async () => {
    if (pageState !== 'error' || !retryable || !token) return;
    if (retryInFlight.current) return;
    retryInFlight.current = true;
    setErrorMessage('');
    setPageState('verifying');
    try {
      // The prior attempt's outcome is uncertain: check the server-side
      // status first so a request that actually succeeded is never
      // resubmitted.
      const result = await statusRef.current();
      if (result.data?.isEmailVerified) {
        setRetryable(false);
        setPageState('success');
        return;
      }
      await mutateAsyncRef.current(token);
      setRetryable(false);
      setPageState('success');
    } catch (err) {
      const axiosErr = err as AxiosError<ResendErrorData>;
      const retryAfterSeconds =
        axiosErr?.response?.data?.retryAfterSeconds ?? null;
      if (retryAfterSeconds && retryAfterSeconds > 0) {
        setRetryable(false);
        setErrorMessage(
          `Будь ласка, зачекайте ${retryAfterSeconds} с перед повторною спробою.`,
        );
      } else if (isTemporaryError(err)) {
        setRetryable(true);
        setErrorMessage(
          'Не вдалося підтвердити пошту: сервер тимчасово недоступний. Спробуйте ще раз.',
        );
      } else {
        setRetryable(false);
        setErrorMessage(
          'Посилання недійсне або прострочене. Запросіть новий лист підтвердження.',
        );
      }
      setPageState('error');
    } finally {
      retryInFlight.current = false;
    }
  };

  const handleResend = async () => {
    setErrorMessage('');
    setResendState('pending');
    try {
      await resendVerification.mutateAsync();
      // Resend success keeps the user in the pending flow: show
      // "Листа надіслано" but never mark the account verified, never
      // trigger the verified redirect and never issue a full session.
      setResendState('success');
    } catch (err) {
      const axiosErr = err as AxiosError<ResendErrorData>;
      const retryAfterSeconds =
        axiosErr?.response?.data?.retryAfterSeconds ?? null;
      if (retryAfterSeconds && retryAfterSeconds > 0) {
        setErrorMessage(
          `Будь ласка, зачекайте ${retryAfterSeconds} с перед повторною спробою.`,
        );
      } else {
        setErrorMessage(
          'Не вдалося надіслати лист підтвердження. Спробуйте пізніше.',
        );
      }
      setResendState('error');
    }
  };

  // Loading state: verification status is still resolving.
  if (statusPending) {
    return (
      <AuthShell title="Перевіряємо пошту…">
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

  // Missing or expired verification session: nothing to verify.
  if (!status) {
    return (
      <AuthShell title="Сесію підтвердження не знайдено">
        <p className="text-sm text-muted-foreground text-center">
          Сесія підтвердження електронної пошти відсутня або прострочена.
          Будь ласка, увійдіть ще раз.
        </p>
        <Button className="mt-4 w-full" onClick={() => router.push('/auth/login')}>
          Увійти
        </Button>
      </AuthShell>
    );
  }

  // Success state: already verified (server-confirmed only).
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

  // Verified either server-side (status query) or locally by a
  // successful token submission — the resend button must never show
  // once the email is verified.
  const verified = isVerified || pageState === 'success';

  return (
    <AuthShell title="Підтвердьте пошту">
      <p className="text-sm text-muted-foreground text-center">
        Для завершення реєстрації підтвердіть адресу{' '}
        <span className="font-medium text-foreground">{email}</span>. Ми надіслали
        вам листа з посиланням для підтвердження.
      </p>

      {pageState === 'success' && (
        <Alert>
          <AlertTitle>Пошту підтверджено</AlertTitle>
          <AlertDescription>
            Вашу адресу електронної пошти підтверджено. Тепер ви можете увійти.
          </AlertDescription>
        </Alert>
      )}

      {pageState === 'error' && errorMessage && (
        <Alert variant="destructive">
          <AlertTitle>Помилка</AlertTitle>
          <AlertDescription>{errorMessage}</AlertDescription>
        </Alert>
      )}

      {/* Resend success: keep the user in the pending flow. */}
      {resendState === 'success' && (
        <Alert>
          <AlertTitle>Листа надіслано</AlertTitle>
          <AlertDescription>
            Перевірте свою поштову скриньку та перейдіть за посиланням із листа.
          </AlertDescription>
        </Alert>
      )}

      {!verified && (
        <Button
          className="w-full"
          onClick={handleResend}
          disabled={
            resendVerification.isPending ||
            resendState === 'pending' ||
            pageState === 'verifying'
          }
        >
          {resendVerification.isPending ||
          resendState === 'pending' ||
          pageState === 'verifying'
            ? 'Надсилаємо…'
            : 'Надіслати ще раз'}
        </Button>
      )}

      {pageState === 'error' && retryable && !verified && (
        <Button
          variant="outline"
          className="mt-3 w-full"
          onClick={handleRetry}
        >
          Спробувати ще раз
        </Button>
      )}

      <Button
        variant="outline"
        className="mt-3 w-full"
        onClick={() => router.push('/auth/login')}
      >
        {verified ? 'Увійти' : 'Увійти пізніше'}
      </Button>
    </AuthShell>
  );
}
