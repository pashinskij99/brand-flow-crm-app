import { ResetPasswordForm } from '@/features/auth/components/reset-password-form';
import { Suspense } from 'react';

export default function ResetPasswordPage() {
  return (
    <Suspense fallback={<div>Loading...</div>}>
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
              <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10" />
            </svg>
          </div>
          <h2 className="mb-4 text-2xl font-bold text-foreground text-balance">
            Reset Password
          </h2>
          <ResetPasswordForm />
          <p className="mt-6 text-sm text-muted-foreground text-center">
            Remember your password?{' '}
            <a href="/auth/login" className="text-primary font-medium hover:underline">
              Sign in
            </a>
          </p>
        </div>
      </div>
    </Suspense>
  );
}
