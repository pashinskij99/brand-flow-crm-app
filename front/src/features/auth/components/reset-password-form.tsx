'use client';

import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useRouter, useSearchParams } from 'next/navigation';
import { useResetPasswordForm } from '../hooks/use-reset-password';
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { AlertCircle } from 'lucide-react';

const ResetPasswordFormSchema = z.object({
  token: z.string().min(1, 'Token is required'),
  newPassword: z
    .string()
    .min(10, 'Password must be at least 10 characters')
    .regex(
      /(?=.*[a-z])/,
      'Password must include at least one lowercase letter',
    )
    .regex(
      /(?=.*[A-Z])/,
      'Password must include at least one uppercase letter',
    )
    .regex(
      /(?=.*\d)/,
      'Password must include at least one digit',
    )
    .regex(
      /(?=.*[!@#$%^&*(),.?":{}|<>])/,
      'Password must include at least one special character',
    ),
});

type ResetPasswordFormValues = z.infer<typeof ResetPasswordFormSchema>;

export function ResetPasswordForm() {
  const { resetPassword, isPending, error } = useResetPasswordForm();
  const router = useRouter();
  const searchParams = useSearchParams();
  const token = searchParams.get('token') || '';

  const form = useForm<ResetPasswordFormValues>({
    resolver: zodResolver(ResetPasswordFormSchema),
    defaultValues: {
      token,
      newPassword: '',
    },
  });

  const onSubmit = async (data: ResetPasswordFormValues) => {
    try {
      await resetPassword(data);
      router.push('/auth/login?reset=success');
    } catch {
      // Error is handled by the hook and displayed via form error
    }
  };

  return (
    <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="text-2xl font-bold text-foreground">
            Reset Password
          </CardTitle>
          <CardDescription>
            Enter your new password below
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          <div className="space-y-2">
            <label
              htmlFor="newPassword"
              className="block text-sm font-medium text-foreground"
            >
              New password
            </label>
            <input
              id="newPassword"
              type="password"
              placeholder="••••••••"
              autoComplete="new-password"
              required
              className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background file:border-0 file:bg-transparent file:text-sm file:font-medium placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
              {...form.register('newPassword')}
            />
            {form.formState.errors.newPassword && (
              <p className="text-sm text-destructive">
                {form.formState.errors.newPassword.message}
              </p>
            )}
          </div>
          {error && (
            <div className="flex items-center gap-2 text-sm text-destructive">
              <AlertCircle className="h-4 w-4" />
              {error instanceof Error ? error.message : 'Something went wrong'}
            </div>
          )}
        </CardContent>
        <CardFooter>
          <Button
            type="submit"
            className="w-full"
            disabled={isPending}
          >
            {isPending ? 'Resetting...' : 'Reset password'}
          </Button>
        </CardFooter>
      </Card>

      <p className="text-sm text-muted-foreground text-center">
        Remember your password?{' '}
        <a href="/auth/login" className="text-primary font-medium hover:underline">
          Sign in
        </a>
      </p>
    </form>
  );
}
