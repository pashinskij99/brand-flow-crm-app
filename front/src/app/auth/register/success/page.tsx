'use client';

import { Button } from '@/components/ui/button';
import { useRouter } from 'next/navigation';

export default function RegisterSuccessPage() {
  const router = useRouter();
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
            <path d="M22 11.08V12a10 10 0 1 1-5.93-9.124" />
            <polyline points="22 4 12 14.01 9 11.01" />
          </svg>
        </div>
        <h2 className="mb-4 text-2xl font-bold text-foreground">
          Account created
        </h2>
        <p className="mb-6 text-sm text-muted-foreground">
          Your account has been successfully created. A verification email has
          been sent to your email address.
        </p>
        <div className="space-y-3 rounded-lg border border-muted p-4 bg-muted/50">
          <h3 className="text-sm font-semibold text-foreground">
            What&apos;s next?
          </h3>
          <ul className="text-sm text-muted-foreground space-y-2 list-disc list-inside">
            <li>
              Open your email inbox and look for a message from BrandFlow.
            </li>
            <li>
              Click the verification link in the email to verify your address.
            </li>
            <li>
              If you don&apos;t see the email, check your spam or junk folder.
            </li>
            <li>
              Once verified, return here and log in to your account.
            </li>
          </ul>
        </div>
        <Button className="w-full" onClick={() => router.push('/auth/login')}>
          Go to login
        </Button>
      </div>
    </div>
  );
}
