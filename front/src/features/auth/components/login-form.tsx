"use client";

import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { isAxiosError } from "axios";
import { useRouter } from "next/navigation";
import { useLoginForm } from "../hooks/use-login";
import { useCsrfToken } from "../api/auth.queries";
import { Button } from "@/components/ui/button";
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "@/components/ui/input-group";
import { Alert, AlertTitle, AlertDescription } from "@/components/ui/alert";
import { Separator } from "@/components/ui/separator";
import { ArrowUpRight, Eye, EyeOff, Mail } from "lucide-react";

const LoginFormSchema = z.object({
  email: z.string().email("Некоректна електронна пошта").trim().toLowerCase(),
  password: z.string().min(1, "Пароль обов’язковий"),
});

type LoginFormValues = z.infer<typeof LoginFormSchema>;

/** Maps backend login errors to clear Ukrainian messages. */
function resolveLoginError(error: unknown): string {
  if (isAxiosError(error)) {
    const status = error.response?.status;
    const data = error.response?.data as { message?: string | string[] } | undefined;
    const message = data?.message;
    const text = Array.isArray(message) ? message[0] : message;

    if (status === 401) {
      // Covers invalid credentials and unverified email — the backend
      // returns a generic 401 for both.
      return "Неправильний email або пароль. Якщо ви щойно зареєструвалися, підтвердіть пошту за посиланням із листа.";
    }
    if (status === 403) {
      return "Вхід заборонено. Спробуйте оновити сторінку та увійти знову.";
    }
    if (status === 429) {
      return "Забагато спроб входу. Зачекайте кілька хвилин і спробуйте знову.";
    }
    if (status !== undefined && status >= 500) {
      return "Сервер тимчасово недоступний. Спробуйте пізніше.";
    }
    if (text) {
      return text;
    }
  }
  return "Не вдалося увійти. Перевірте з'єднання та спробуйте ще раз.";
}

export function LoginForm({ onAuthenticated }: { onAuthenticated?: () => void } = {}) {
  const { login, isPending, error } = useLoginForm();
  const router = useRouter();
  const { isLoading: csrfLoading } = useCsrfToken();

  const form = useForm<LoginFormValues>({
    resolver: zodResolver(LoginFormSchema),
    defaultValues: {
      email: "",
      password: "",
    },
  });

  const [showPassword, setShowPassword] = useState(false);

  const onSubmit = async (data: LoginFormValues) => {
    try {
      await login({ email: data.email, password: data.password }, onAuthenticated);
    } catch {
      // Error is handled by the hook and displayed via form error
    }
  };

  return (
    <form onSubmit={form.handleSubmit(onSubmit)} className="flex flex-col gap-6">
      <FieldGroup>
        <Field data-invalid={!!form.formState.errors.email}>
          <FieldLabel htmlFor="email">Email</FieldLabel>
          <InputGroup className="h-[41px] rounded-lg bg-card">
            <InputGroupInput
              className="px-3 text-sm"
              id="email"
              type="email"
              placeholder="olena@example.com"
              autoComplete="email"
              required
              disabled={isPending || csrfLoading}
              aria-invalid={!!form.formState.errors.email}
              {...form.register("email")}
            />
            <InputGroupAddon align="inline-end">
              <Mail className="size-[17px]" />
            </InputGroupAddon>
          </InputGroup>
          <FieldError errors={[form.formState.errors.email]} />
        </Field>

        <Field data-invalid={!!form.formState.errors.password}>
          <FieldLabel htmlFor="password">Пароль</FieldLabel>
          <InputGroup className="h-[41px] rounded-lg bg-card">
            <InputGroupInput
              className="px-3 text-sm"
              id="password"
              type={showPassword ? "text" : "password"}
              placeholder="••••••••••••"
              autoComplete="current-password"
              required
              disabled={isPending || csrfLoading}
              aria-invalid={!!form.formState.errors.password}
              {...form.register("password")}
            />
            <InputGroupAddon align="inline-end">
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? "Приховати пароль" : "Показати пароль"}
                className="text-muted-foreground hover:text-foreground disabled:pointer-events-none disabled:opacity-50"
                disabled={isPending || csrfLoading}
              >
                {showPassword ? <EyeOff className="size-[17px]" /> : <Eye className="size-[17px]" />}
              </button>
            </InputGroupAddon>
          </InputGroup>
          <FieldError errors={[form.formState.errors.password]} />
        </Field>
      </FieldGroup>

      {/* No "Запам’ятати мене" control: no approved remember-me policy
          exists, so the flag would be a misleading no-op. Session
          lifetimes stay at the configured defaults. Reversible: restore
          the checkbox once a policy is approved and wired through the
          DTO, session creation and rotation. */}
      <div className="flex items-center justify-end">
        <button
          type="button"
          onClick={() => router.push("/auth/forgot-password")}
          className="text-sm font-medium text-primary hover:underline disabled:pointer-events-none disabled:opacity-50"
          disabled={isPending || csrfLoading}
        >
          Забули пароль?
        </button>
      </div>

      {error && (
        <Alert variant="destructive">
          <AlertTitle>Помилка входу</AlertTitle>
          <AlertDescription>
            {resolveLoginError(error)}
          </AlertDescription>
        </Alert>
      )}

      <Button
        type="submit"
        size="lg"
        className="h-11 w-full rounded-lg text-sm"
        disabled={isPending || csrfLoading || !form.formState.isValid}
      >
        {isPending ? "Увійдемо…" : "Увійти"}
      </Button>

      <Separator />

      <Button
        type="button"
        variant="outline"
        size="lg"
        className="h-11 w-full rounded-lg text-sm"
        onClick={() => {
          window.location.href = "/api/auth/google";
        }}
        disabled={csrfLoading}
      >
        <ArrowUpRight data-icon="inline-start" />
        Увійти через Google
      </Button>

      <p className="text-center text-sm font-semibold text-primary">
        <a href="/auth/register" className="hover:underline">
          Створити акаунт
        </a>
      </p>
    </form>
  );
}
