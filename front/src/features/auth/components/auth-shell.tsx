"use client";

import Link from "next/link";

interface AuthShellProps {
  title: string;
  description?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
}

export function AuthShell({
  title,
  description,
  children,
  footer,
}: AuthShellProps) {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-zinc-50 px-4">
      <div className="w-full max-w-[448px]">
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
        <h1 className="mb-2 text-2xl font-bold text-foreground text-balance">
          {title}
        </h1>
        {description && (
          <p className="mb-8 text-sm text-muted-foreground text-center">
            {description}
          </p>
        )}
        <main className="space-y-6">{children}</main>
        {footer && <footer className="mt-8">{footer}</footer>}
      </div>
    </div>
  );
}

interface AuthFooterProps {
  loginLink?: string;
  registerLink?: string;
  resetLink?: string;
}

export function AuthFooter({
  loginLink = "/auth/login",
  registerLink = "/auth/register",
  resetLink = "/auth/forgot-password",
}: AuthFooterProps) {
  return (
    <div className="flex flex-col gap-2 text-center">
      <p className="text-sm text-muted-foreground">
        Already have an account?{" "}
        <Link href={loginLink} className="text-primary font-medium hover:underline">
          Sign in
        </Link>
      </p>
      <p className="text-sm text-muted-foreground">
        Don&apos;t have an account?{" "}
        <Link
          href={registerLink}
          className="text-primary font-medium hover:underline"
        >
          Create an account
        </Link>
      </p>
      <p className="text-sm text-muted-foreground">
        Forgot your password?{" "}
        <Link
          href={resetLink}
          className="text-primary font-medium hover:underline"
        >
          Reset password
        </Link>
      </p>
    </div>
  );
}
