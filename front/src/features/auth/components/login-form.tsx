"use client";

import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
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
import { Checkbox } from "@/components/ui/checkbox";
import { Alert, AlertTitle, AlertDescription } from "@/components/ui/alert";
import { Separator } from "@/components/ui/separator";
import { ArrowUpRight, Eye, EyeOff, Mail } from "lucide-react";

const LoginFormSchema = z.object({
  email: z.string().email("Некоректна електронна пошта").trim().toLowerCase(),
  password: z.string().min(1, "Пароль обов’язковий"),
  remember: z.boolean(),
});

type LoginFormValues = z.infer<typeof LoginFormSchema>;

export function LoginForm({ onAuthenticated }: { onAuthenticated?: () => void } = {}) {
  const { login, isPending, error } = useLoginForm();
  const router = useRouter();
  const { isLoading: csrfLoading } = useCsrfToken();

  const form = useForm<LoginFormValues>({
    resolver: zodResolver(LoginFormSchema),
    defaultValues: {
      email: "",
      password: "",
      remember: true,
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

      <div className="flex items-center justify-between">
        <label
          htmlFor="remember"
          className="flex cursor-pointer items-center gap-2 text-sm font-normal text-foreground"
        >
          <Checkbox
            id="remember"
            checked={form.watch("remember")}
            onCheckedChange={(checked) =>
              form.setValue("remember", checked === true)
            }
            disabled={isPending || csrfLoading}
          />
          Запам’ятати мене
        </label>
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
            {error instanceof Error ? error.message : "Не вдалося увійти. Спробуйте ще раз."}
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
