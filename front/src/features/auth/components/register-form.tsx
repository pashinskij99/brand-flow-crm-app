"use client";

import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { useRegisterForm } from "../hooks/use-register";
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
import { ArrowUpRight, Eye, EyeOff } from "lucide-react";

const RegisterFormSchema = z
  .object({
    email: z.string().email("Некоректна електронна пошта").trim().toLowerCase(),
    password: z
      .string()
      .min(10, "Пароль має містити принаймні 10 символів")
      .regex(
        /(?=.*[a-z])/,
        "Пароль має містити принаймні одну малу літеру",
      )
      .regex(
        /(?=.*[A-Z])/,
        "Пароль має містити принаймні одну велику літеру",
      )
      .regex(
        /(?=.*\d)/,
        "Пароль має містити принаймні одну цифру",
      )
      .regex(
        /(?=.*[!@#$%^&*(),.?":{}|<>])/,
        "Пароль має містити принаймні один спеціальний символ",
      ),
    confirmPassword: z.string().min(1, "Підтвердіть пароль"),
    firstName: z.string().min(1, "Ім’я обов’язкове").trim(),
    lastName: z.string().min(1, "Прізвище обов’язкове").trim(),
    acceptOffer: z.boolean().refine((v) => v, {
      message: "Необхідно погодитися з умовами оферти",
    }),
    acceptPrivacy: z.boolean().refine((v) => v, {
      message: "Необхідно погодитися з політикою конфіденційності",
    }),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: "Паролі не співпадають",
    path: ["confirmPassword"],
  });

type RegisterFormValues = z.infer<typeof RegisterFormSchema>;

export function RegisterForm() {
  const { register, isPending, error } = useRegisterForm();
  const { isLoading: csrfLoading } = useCsrfToken();

  const form = useForm<RegisterFormValues>({
    resolver: zodResolver(RegisterFormSchema),
    mode: "onChange",
    defaultValues: {
      email: "",
      password: "",
      confirmPassword: "",
      firstName: "",
      lastName: "",
      acceptOffer: false,
      acceptPrivacy: false,
    },
  });

  const [showPassword, setShowPassword] = useState(false);

  const onSubmit = async (data: RegisterFormValues) => {
    try {
      await register({
        email: data.email,
        password: data.password,
        firstName: data.firstName,
        lastName: data.lastName,
      });
    } catch {
      // Error is handled by the hook and displayed via form error
    }
  };

  return (
    <form onSubmit={form.handleSubmit(onSubmit)} className="flex flex-col gap-6">
      <FieldGroup className="grid grid-cols-2 gap-4">
        <Field data-invalid={!!form.formState.errors.firstName}>
          <FieldLabel htmlFor="firstName">Ім’я</FieldLabel>
          <InputGroup className="h-[41px] rounded-lg bg-card">
            <InputGroupInput
              className="px-3 text-sm"
              id="firstName"
              placeholder="Олена"
              autoComplete="given-name"
              required
              disabled={isPending || csrfLoading}
              aria-invalid={!!form.formState.errors.firstName}
              {...form.register("firstName")}
            />
          </InputGroup>
          <FieldError errors={[form.formState.errors.firstName]} />
        </Field>

        <Field data-invalid={!!form.formState.errors.lastName}>
          <FieldLabel htmlFor="lastName">Прізвище</FieldLabel>
          <InputGroup className="h-[41px] rounded-lg bg-card">
            <InputGroupInput
              className="px-3 text-sm"
              id="lastName"
              placeholder="Коваль"
              autoComplete="family-name"
              required
              disabled={isPending || csrfLoading}
              aria-invalid={!!form.formState.errors.lastName}
              {...form.register("lastName")}
            />
          </InputGroup>
          <FieldError errors={[form.formState.errors.lastName]} />
        </Field>
      </FieldGroup>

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
            autoComplete="new-password"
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
        <p className="text-xs text-muted-foreground">
          Від 10 символів, великі й малі літери, цифра та спеціальний символ.
        </p>
      </Field>

      <Field data-invalid={!!form.formState.errors.confirmPassword}>
        <FieldLabel htmlFor="confirmPassword">Підтвердження паролю</FieldLabel>
        <InputGroup className="h-[41px] rounded-lg bg-card">
          <InputGroupInput
            className="px-3 text-sm"
            id="confirmPassword"
            type={showPassword ? "text" : "password"}
            placeholder="••••••••••••"
            autoComplete="new-password"
            required
            disabled={isPending || csrfLoading}
            aria-invalid={!!form.formState.errors.confirmPassword}
            {...form.register("confirmPassword")}
          />
        </InputGroup>
        <FieldError errors={[form.formState.errors.confirmPassword]} />
      </Field>

      <div className="flex items-start gap-2 text-sm text-foreground">
        <Checkbox
          id="acceptOffer"
          checked={form.watch("acceptOffer") === true}
          onCheckedChange={(checked) =>
            form.setValue("acceptOffer", checked === true, {
              shouldValidate: true,
            })
          }
          disabled={isPending || csrfLoading}
        />
        <label
          htmlFor="acceptOffer"
          className="cursor-pointer leading-snug"
        >
          Погоджуюсь з умовами оферти
        </label>
      </div>

      <div className="flex items-start gap-2 text-sm text-foreground">
        <Checkbox
          id="acceptPrivacy"
          checked={form.watch("acceptPrivacy") === true}
          onCheckedChange={(checked) =>
            form.setValue("acceptPrivacy", checked === true, {
              shouldValidate: true,
            })
          }
          disabled={isPending || csrfLoading}
        />
        <label
          htmlFor="acceptPrivacy"
          className="cursor-pointer leading-snug"
        >
          Погоджуюсь із політикою конфіденційності
        </label>
      </div>

      {error && (
        <Alert variant="destructive">
          <AlertTitle>Помилка реєстрації</AlertTitle>
          <AlertDescription>
            {error instanceof Error ? error.message : "Не вдалося зареєструватися. Спробуйте ще раз."}
          </AlertDescription>
        </Alert>
      )}

      <Button
        type="submit"
        size="lg"
        className="h-11 w-full rounded-lg text-sm"
        disabled={isPending || csrfLoading || !form.formState.isValid}
      >
        {isPending ? "Створюємо…" : "Створити акаунт"}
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
        Зареєструватися через Google
      </Button>

      <p className="text-center text-sm font-semibold text-primary">
        <span>Уже є акаунт? </span>
        <a href="/auth/login" className="hover:underline">
          Увійти
        </a>
      </p>
    </form>
  );
}
