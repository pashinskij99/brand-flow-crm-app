'use client';

import { useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useVerifyEmail } from '@/features/auth/api/auth.queries';
import { Button } from '@/components/ui/button';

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

  useEffect(() => {
    if (!token || hasRun) return;

    void (async () => {
      setHasRun(true);
      setState('loading');
      setErrorMessage('');

      try {
        await mutation.mutateAsync(token);
        setState('success');

        router.replace('/verify-email', { scroll: false });
      } catch {
        setState('error');
        setErrorMessage(
          'The verification link is invalid or has expired. Please request a new verification email.',
        );
      }
    })();
  }, [token, mutation, router, hasRun]);

  const goToLogin = () => router.push('/auth/login');

  if (state === 'missing') {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-zinc-50 px-4">
        <div className="w-full max-w-md">
          <div className="mx-auto mb-8 flex max-w-[100px] items-center justify-center rounded-full bg-primary p-2 text-primary-foreground">
            <svg
              className="h-8 w-8"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <circle cx="12" cy="12" r="10" />
              <line x1="12" y1="8" x2="12" y2="12" />
              <line x1="12" y1="16" x2="12.01" y2="16" />
            </svg>
          </div>
          <h2 className="mb-4 text-2xl font-bold text-foreground">
            Verification link missing
          </h2>
          <p className="mb-6 text-sm text-muted-foreground">
            No verification token was provided in the link.
          </p>
          <Button className="w-full" onClick={goToLogin}>
            Go to login
          </Button>
        </div>
      </div>
    );
  }

  if (state === 'loading') {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-zinc-50 px-4">
        <div className="w-full max-w-md">
          <div className="mx-auto mb-8 flex max-w-[100px] items-center justify-center rounded-full bg-primary p-2 text-primary-foreground">
            <svg
              className="h-8 w-8 animate-spin"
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
          <h2 className="mb-4 text-2xl font-bold text-foreground">
            Verifying your email…
          </h2>
          <p className="mb-6 text-sm text-muted-foreground">
            Please wait while we verify your email address.
          </p>
        </div>
      </div>
    );
  }

  if (state === 'success') {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-zinc-50 px-4">
        <div className="w-full max-w-md">
          <div className="mx-auto mb-8 flex max-w-[100px] items-center justify-center rounded-full bg-primary p-2 text-primary-foreground">
            <svg
              className="h-8 w-8"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <polyline points="20 6 9 17 4 12" />
            </svg>
          </div>
          <h2 className="mb-4 text-2xl font-bold text-foreground">
            Email verified
          </h2>
          <p className="mb-6 text-sm text-muted-foreground">
            Your email address has been successfully verified. You can now log
            in to your account.
          </p>
          <Button className="w-full" onClick={goToLogin}>
            Go to login
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-zinc-50 px-4">
      <div className="w-full max-w-md">
        <div className="mx-auto mb-8 flex max-w-[100px] items-center justify-center rounded-full bg-destructive p-2 text-destructive">
          <svg
            className="h-8 w-8"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <circle cx="12" cy="12" r="10" />
            <line x1="15" y1="9" x2="9" y2="15" />
            <line x1="9" y1="9" x2="15" y2="15" />
          </svg>
        </div>
        <h2 className="mb-4 text-2xl font-bold text-foreground">
          Verification failed
        </h2>
        <p className="mb-6 text-sm text-muted-foreground">
          {errorMessage ||
            'The verification link is invalid or has expired.'}
        </p>
        <Button className="w-full" onClick={goToLogin}>
          Go to login
        </Button>
      </div>
    </div>
  );
}
