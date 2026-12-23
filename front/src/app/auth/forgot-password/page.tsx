"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { z } from "zod";
import { Layers, KeyRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
import {
  InputGroup,
  InputGroupInput,
} from "@/components/ui/input-group";
import { Alert, AlertTitle, AlertDescription } from "@/components/ui/alert";
import { authApi } from "@/features/auth/api/auth.api";

const ForgotPasswordSchema = z.object({
  email: z.string().email("Некоректна електронна пошта").trim().toLowerCase(),
});

type ForgotPasswordFormValues = z.infer<typeof ForgotPasswordSchema>;

function AuthCard({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-zinc-50 px-4 py-10">
      <div className="flex w-full max-w-[448px] flex-col gap-4">
        <div className="flex items-center justify-center gap-2.5">
          <div className="flex size-[34px] items-center justify-center rounded-[10px] bg-primary text-primary-foreground">
            <Layers className="size-5" />
          </div>
          <span className="text-xl font-bold text-foreground">BrandFlow</span>
        </div>
        <div className="rounded-[14px] border border-border bg-card px-[29px] py-[29px] shadow-xs">
          {children}
        </div>
      </div>
    </div>
  );
}

export default function ForgotPasswordPage() {
  const router = useRouter();
  const [phase, setPhase] = useState<"form" | "sent">("form");
  const [isPending, setIsPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldError, setFieldError] = useState<string | null>(null);

  const onSubmit = async (data: ForgotPasswordFormValues) => {
    setError(null);
    setFieldError(null);
    const parsed = ForgotPasswordSchema.safeParse(data);
    if (!parsed.success) {
      setFieldError(parsed.error.issues[0]?.message ?? null);
      return;
    }
    setIsPending(true);
    try {
      await authApi.forgotPassword({ email: parsed.data.email });
      setPhase("sent");
    } catch (err) {
      const message =
        err && typeof err === "object" && "response" in err
          ? (err as { response?: { data?: { message?: string } } }).response
              ?.data?.message
          : "Не вдалося надіслати посилання. Спробуйте ще раз.";
      setError(message ?? "Не вдалося надіслати посилання. Спробуйте ще раз.");
    } finally {
      setIsPending(false);
    }
  };

  if (phase === "sent") {
    return (
      <AuthCard>
        <div className="flex size-[46px] items-center justify-center rounded-[12px] bg-primary/10 text-primary">
          <KeyRound className="size-6" />
        </div>
        <h1 className="mt-4 text-2xl font-semibold text-foreground">
          Забули пароль?
        </h1>
        <p className="mt-1.5 mb-6 text-sm text-muted-foreground">
          Якщо акаунт із цією адресою існує, на пошту надійде посилання для
          скидання пароля.
        </p>
        <Alert>
          <AlertTitle>Листа надіслано</AlertTitle>
          <AlertDescription>
            Якщо акаунт із вказаною адресою існує, на пошту надійде посилання
            для скидання пароля.
          </AlertDescription>
        </Alert>
        <Button
          size="lg"
          className="mt-6 h-11 w-full rounded-lg text-sm"
          onClick={() => router.push("/auth/login")}
        >
          Повернутися до входу
        </Button>
      </AuthCard>
    );
  }

  return (
    <AuthCard>
      <div className="flex size-[46px] items-center justify-center rounded-[12px] bg-primary/10 text-primary">
        <KeyRound className="size-6" />
      </div>
      <h1 className="mt-4 text-2xl font-semibold text-foreground">
        Забули пароль?
      </h1>
      <p className="mt-1.5 mb-6 text-sm text-muted-foreground">
        Вкажіть електронну адресу свого акаунта. Ми надішлемо посилання для
        відновлення.
      </p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const formData = new FormData(e.currentTarget);
          const email = formData.get("email") as string;
          onSubmit({ email });
        }}
        className="flex flex-col gap-6"
      >
        <FieldGroup>
          <Field data-invalid={!!fieldError}>
            <FieldLabel htmlFor="email">Email</FieldLabel>
            <InputGroup className="h-[41px] rounded-lg bg-card">
              <InputGroupInput
                className="px-3 text-sm"
                id="email"
                name="email"
                type="email"
                placeholder="name@example.com"
                autoComplete="email"
                required
                disabled={isPending}
                aria-invalid={!!fieldError}
              />
            </InputGroup>
            {fieldError && <FieldError>{fieldError}</FieldError>}
          </Field>
        </FieldGroup>
        {error && (
          <Alert variant="destructive">
            <AlertTitle>Помилка</AlertTitle>
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}
        <Button
          type="submit"
          size="lg"
          className="h-11 w-full rounded-lg text-sm"
          disabled={isPending}
        >
          {isPending ? "Надсилаємо…" : "Надіслати посилання"}
        </Button>
      </form>
      <p className="mt-6 text-center text-sm font-semibold text-primary">
        <a href="/auth/login" className="hover:underline">
          Повернутися до входу
        </a>
      </p>
    </AuthCard>
  );
}
