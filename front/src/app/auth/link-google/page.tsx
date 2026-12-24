"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Alert, AlertTitle, AlertDescription } from "@/components/ui/alert";
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
import { authApi } from "@/features/auth/api/auth.api";
import { Layers } from "lucide-react";

const ConfirmLinkingSchema = z.object({
  password: z.string().min(1, "Пароль обов’язковий"),
});

type ConfirmLinkingValues = z.infer<typeof ConfirmLinkingSchema>;

export default function LinkGooglePage() {
  const router = useRouter();
  const [status, setStatus] = useState<"loading" | "ready" | "error">(
    "loading",
  );
  const [email, setEmail] = useState<string>("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const form = useForm<ConfirmLinkingValues>({
    resolver: zodResolver(ConfirmLinkingSchema),
    defaultValues: { password: "" },
  });

  useEffect(() => {
    let cancelled = false;
    authApi
      .getLinkingStatus()
      .then((res) => {
        if (!cancelled) {
          setEmail(res.data.email);
          setStatus("ready");
        }
      })
      .catch(() => {
        if (!cancelled) setStatus("error");
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const onSubmit = async (data: ConfirmLinkingValues) => {
    setSubmitError(null);
    setIsSubmitting(true);
    try {
      await authApi.confirmLinking({ password: data.password });
      router.replace("/dashboard");
    } catch (error) {
      setIsSubmitting(false);
      const axiosError = error as {
        response?: { data?: { message?: string | string[] } };
        message?: string;
      };
      const message =
        axiosError.response?.data?.message ??
        axiosError.message ??
        "Не вдалося підтвердити пароль. Спробуйте ще раз.";
      setSubmitError(
        typeof message === "string" ? message : "Помилка підтвердження",
      );
    }
  };

  const onCancel = async () => {
    try {
      await authApi.cancelLinking();
    } catch {
      // Ignore cancel errors; always clear local state.
    }
    router.replace("/auth/login?error=google_link_cancelled");
  };

  if (status === "loading") {
    return (
      <div className="flex min-h-screen items-center justify-center bg-zinc-50 px-4 py-10">
        <div className="flex flex-col items-center gap-4">
          <div className="flex items-center justify-center gap-2.5">
            <div className="flex size-[34px] items-center justify-center rounded-[10px] bg-primary text-primary-foreground">
              <Layers className="size-5" />
            </div>
            <span className="text-xl font-bold text-foreground">BrandFlow</span>
          </div>
          <p className="text-sm text-muted-foreground">
            Підтвердження облікового запису Google…
          </p>
        </div>
      </div>
    );
  }

  if (status === "error") {
    return (
      <div className="flex min-h-screen items-center justify-center bg-zinc-50 px-4 py-10">
        <div className="flex flex-col items-center gap-4">
          <div className="flex items-center justify-center gap-2.5">
            <div className="flex size-[34px] items-center justify-center rounded-[10px] bg-primary text-primary-foreground">
              <Layers className="size-5" />
            </div>
            <span className="text-xl font-bold text-foreground">BrandFlow</span>
          </div>
          <p className="text-sm text-muted-foreground">
            Не вдалося завантажити посилання облікового запису.
          </p>
          <Button variant="outline" onClick={() => router.replace("/auth/login")}>
            Повернутися до входу
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-zinc-50 px-4 py-10">
      <div className="w-full max-w-[448px] flex flex-col gap-4">
        <div className="flex items-center justify-center gap-2.5">
          <div className="flex size-[34px] items-center justify-center rounded-[10px] bg-primary text-primary-foreground">
            <Layers className="size-5" />
          </div>
          <span className="text-xl font-bold text-foreground">BrandFlow</span>
        </div>
        <div className="rounded-[14px] border border-border bg-card px-[29px] py-[29px] shadow-xs">
          <h1 className="text-2xl font-semibold text-foreground">
            Підтвердіть пароль BrandFlow
          </h1>
          <p className="mt-1.5 mb-6 text-sm text-muted-foreground">
            Знайдено існуючий обліковий запис BrandFlow на пошту{" "}
            <span className="font-medium">{email}</span>. Уведіть пароль, щоб
            підтвердити власність та прив’язати обліковий запис Google.
          </p>

          {submitError && (
            <Alert variant="destructive">
              <AlertTitle>Помилка</AlertTitle>
              <AlertDescription>{submitError}</AlertDescription>
            </Alert>
          )}

          <form
            onSubmit={form.handleSubmit(onSubmit)}
            className="flex flex-col gap-6"
          >
            <FieldGroup>
              <Field data-invalid={!!form.formState.errors.password}>
                <FieldLabel htmlFor="password">Пароль BrandFlow</FieldLabel>
                <Input
                  id="password"
                  type="password"
                  placeholder="••••••••"
                  autoComplete="current-password"
                  required
                  disabled={isSubmitting}
                  aria-invalid={!!form.formState.errors.password}
                  {...form.register("password")}
                />
                <FieldError errors={[form.formState.errors.password]} />
              </Field>
            </FieldGroup>

            <Button
              type="submit"
              size="lg"
              className="h-11 w-full rounded-lg text-sm"
              disabled={isSubmitting}
            >
              {isSubmitting ? "Підтвердження…" : "Підтвердити пароль"}
            </Button>

            <Button
              type="button"
              variant="outline"
              size="lg"
              className="h-11 w-full rounded-lg text-sm"
              onClick={onCancel}
              disabled={isSubmitting}
            >
              Скасувати прив’язку
            </Button>

            <p className="text-center text-sm text-muted-foreground">
              Не пам’ятаєте пароль?{" "}
              <a href="/auth/forgot-password" className="text-primary hover:underline">
                Відновити доступ
              </a>
            </p>
          </form>
        </div>
      </div>
    </div>
  );
}
