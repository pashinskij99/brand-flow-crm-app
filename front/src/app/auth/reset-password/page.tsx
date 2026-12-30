'use client';

import { useState, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { z } from 'zod';
import { AuthShell } from '@/features/auth/components/auth-shell';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Alert, AlertTitle, AlertDescription } from '@/components/ui/alert';
import { Eye, EyeOff } from 'lucide-react';
import { authApi } from '@/features/auth/api/auth.api';

export const dynamic = 'force-dynamic';

const ResetPasswordSchema = z
  .object({
    token: z.string().min(1, 'Токен обов’язковий'),
    newPassword: z
      .string()
      .min(10, 'Пароль має містити принаймні 10 символів')
      .regex(/(?=.*[a-z])/, 'Пароль має містити принаймні одну малу літеру')
      .regex(/(?=.*[A-Z])/, 'Пароль має містити принаймні одну велику літеру')
      .regex(/(?=.*\d)/, 'Пароль має містити принаймні одну цифру')
      .regex(
        /(?=.*[!@#$%^&*(),.?":{}|<>])/,
        'Пароль має містити принаймні один спеціальний символ',
      ),
    confirmPassword: z.string().min(1, 'Підтвердьте пароль'),
  })
  .refine((data) => data.newPassword === data.confirmPassword, {
    message: 'Паролі не співпадають',
    path: ['confirmPassword'],
  });

type ResetPasswordFormValues = z.infer<typeof ResetPasswordSchema>;
type FieldErrors = Partial<Record<'newPassword' | 'confirmPassword', string>>;

export default function ResetPasswordPage() {
  return (
    <Suspense fallback={<div>Завантаження…</div>}>
      <ResetPasswordClient />
    </Suspense>
  );
}

function ResetPasswordClient() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const token = searchParams.get('token') ?? '';

  const [isPending, setIsPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  const onSubmit = async (values: ResetPasswordFormValues) => {
    setError(null);
    setFieldErrors({});
    setIsPending(true);
    try {
      // Only the expected DTO fields, sent once on success.
      await authApi.resetPassword({
        token: values.token,
        newPassword: values.newPassword,
      });
      router.push('/auth/login?reset=success');
    } catch (err) {
      const message =
        err && typeof err === 'object' && 'response' in err
          ? (err as { response?: { data?: { message?: string } } }).response
              ?.data?.message
          : 'Не вдалося оновити пароль. Спробуйте ще раз.';
      setError(message ?? 'Не вдалося оновити пароль. Спробуйте ще раз.');
    } finally {
      setIsPending(false);
    }
  };

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const formData = new FormData(e.currentTarget);
    const values: ResetPasswordFormValues = {
      token,
      newPassword: (formData.get('newPassword') as string) ?? '',
      confirmPassword: (formData.get('confirmPassword') as string) ?? '',
    };

    // Validate with the schema before any request: mismatch or weak
    // input shows a field error and sends nothing.
    const result = ResetPasswordSchema.safeParse(values);
    if (!result.success) {
      const errors: FieldErrors = {};
      for (const issue of result.error.issues) {
        const key = issue.path[0] as keyof FieldErrors;
        if (key && !errors[key]) errors[key] = issue.message;
      }
      setFieldErrors(errors);
      return;
    }
    void onSubmit(result.data);
  };

  return (
    <AuthShell
      title="Новий пароль"
      description="Створіть новий пароль для свого облікового запису"
    >
      <form onSubmit={handleSubmit} className="space-y-6">
        <input type="hidden" name="token" value={token} />

        <div className="space-y-2">
          <Label htmlFor="newPassword">Новий пароль</Label>
          <div className="relative">
            <Input
              id="newPassword"
              type={showPassword ? 'text' : 'password'}
              placeholder="••••••••"
              autoComplete="new-password"
              required
              disabled={isPending}
              name="newPassword"
            />
            <button
              type="button"
              onClick={() => setShowPassword((prev) => !prev)}
              aria-label={showPassword ? 'Приховати пароль' : 'Показати пароль'}
              className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground disabled:pointer-events-none disabled:opacity-50"
              disabled={isPending}
            >
              {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
          {fieldErrors.newPassword ? (
            <p className="text-xs text-destructive">{fieldErrors.newPassword}</p>
          ) : (
            <p className="text-xs text-muted-foreground">
              Пароль має містити принаймні 10 символів, велику і малу літери,
              цифру та спеціальний символ.
            </p>
          )}
        </div>

        <div className="space-y-2">
          <Label htmlFor="confirmPassword">Підтвердити пароль</Label>
          <div className="relative">
            <Input
              id="confirmPassword"
              type={showConfirmPassword ? 'text' : 'password'}
              placeholder="••••••••"
              autoComplete="new-password"
              required
              disabled={isPending}
              name="confirmPassword"
            />
            <button
              type="button"
              onClick={() => setShowConfirmPassword((prev) => !prev)}
              aria-label={
                showConfirmPassword ? 'Приховати пароль' : 'Показати пароль'
              }
              className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground disabled:pointer-events-none disabled:opacity-50"
              disabled={isPending}
            >
              {showConfirmPassword ? (
                <EyeOff className="h-4 w-4" />
              ) : (
                <Eye className="h-4 w-4" />
              )}
            </button>
          </div>
          {fieldErrors.confirmPassword && (
            <p className="text-xs text-destructive">
              {fieldErrors.confirmPassword}
            </p>
          )}
        </div>

        {error && (
          <Alert variant="destructive">
            <AlertTitle>Помилка</AlertTitle>
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        <Button type="submit" className="w-full" disabled={isPending}>
          {isPending ? 'Зберігаємо…' : 'Зберегти пароль'}
        </Button>
      </form>

      <p className="text-sm text-muted-foreground text-center">
        Не отримали листа?{' '}
        <a href="/auth/forgot-password" className="text-primary font-medium hover:underline">
          Надішліть посилання ще раз
        </a>
      </p>
      <p className="text-sm text-muted-foreground text-center">
        Пам’ятаєте пароль?{' '}
        <a href="/auth/login" className="text-primary font-medium hover:underline">
          Увійти
        </a>
      </p>
    </AuthShell>
  );
}
