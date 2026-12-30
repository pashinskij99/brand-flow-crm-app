"use client";

import { useMemo, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { isAxiosError } from "axios";
import { useCreateBrand, useSkipBrandCreation } from "@/features/auth/api/auth.queries";
import { OnboardingCard } from "./onboarding-card";
import { OnboardingProgress } from "./onboarding-progress";
import { OnboardingActions } from "./onboarding-actions";
import {
  Field,
  FieldError,
  FieldLabel,
} from "@/components/ui/field";
import {
  InputGroup,
  InputGroupInput,
} from "@/components/ui/input-group";
import { Alert, AlertTitle, AlertDescription } from "@/components/ui/alert";

// Trim before the minimum-length check so whitespace-only names are
// rejected client-side with zero requests; the trimmed value is what
// gets sent (the backend DTO only requires a non-empty string).
const BrandCreationSchema = z.object({
  brandName: z
    .string()
    .trim()
    .min(1, "Назва бренду обов’язкова"),
});

type BrandCreationValues = z.infer<typeof BrandCreationSchema>;

/** Extracts a safe, user-facing message from a backend error. */
function resolveSubmitError(error: unknown): string {
  if (isAxiosError(error)) {
    const status = error.response?.status;
    const data = error.response?.data as { message?: string | string[] } | undefined;
    const message = data?.message;
    const text = Array.isArray(message) ? message[0] : message;

    if (status === 409) {
      return text ?? "Бренд з такою назвою вже існує.";
    }
    if (status === 400 && text) {
      return text;
    }
  }
  return "Не вдалося створити бренд. Спробуйте ще раз.";
}

/** Derives up to two initials from the brand name for the avatar. */
function brandInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[1][0]).toUpperCase();
}

export function BrandCreationForm({ onCreated }: { onCreated: () => void }) {
  const [submitError, setSubmitError] = useState<string | null>(null);

  const form = useForm<BrandCreationValues>({
    resolver: zodResolver(BrandCreationSchema),
    defaultValues: { brandName: "" },
  });

  const createBrand = useCreateBrand();
  const skipBrand = useSkipBrandCreation();

  const brandName = form.watch("brandName");
  const initials = useMemo(() => brandInitials(brandName), [brandName]);

  // One pending flag covers both actions: create and skip can never
  // overlap, and both buttons disable while either runs.
  const isPending = createBrand.isPending || skipBrand.isPending;

  // Single submit path for Enter and click: the form's onSubmit.
  const onSubmit = async (data: BrandCreationValues) => {
    if (isPending) return;
    setSubmitError(null);
    try {
      // Only the supported field is sent; logo and city have no API yet.
      await createBrand.mutateAsync({ name: data.brandName });
      onCreated();
    } catch (error) {
      setSubmitError(resolveSubmitError(error));
    }
  };

  const onSkip = async () => {
    if (isPending) return;
    setSubmitError(null);
    try {
      await skipBrand.mutateAsync();
      onCreated();
    } catch (error) {
      setSubmitError(resolveSubmitError(error));
    }
  };

  return (
    <OnboardingCard
      title="Ваш бренд"
      description="Ці дані можна змінити в налаштуваннях."
      progress={<OnboardingProgress currentStep={1} />}
      focusHeading
    >
      <form onSubmit={form.handleSubmit(onSubmit)} className="flex flex-col gap-6">
        <div className="flex items-center gap-4">
          <div
            aria-hidden="true"
            className="flex size-12 shrink-0 items-center justify-center rounded-full bg-primary/10 text-sm font-semibold text-primary"
          >
            {initials || "—"}
          </div>
        </div>

        <Field data-invalid={!!form.formState.errors.brandName}>
          <FieldLabel htmlFor="brandName">Назва бренду</FieldLabel>
          <InputGroup className="h-[41px] rounded-lg bg-card">
            <InputGroupInput
              className="px-3 text-sm"
              id="brandName"
              placeholder="Forma Studio"
              autoComplete="organization"
              disabled={isPending}
              aria-invalid={!!form.formState.errors.brandName}
              aria-describedby={
                form.formState.errors.brandName ? "brandNameError" : undefined
              }
              {...form.register("brandName")}
            />
          </InputGroup>
          <FieldError
            id="brandNameError"
            errors={[form.formState.errors.brandName]}
          />
        </Field>

        {submitError && (
          <Alert variant="destructive">
            <AlertTitle>Не вдалося продовжити</AlertTitle>
            <AlertDescription>{submitError}</AlertDescription>
          </Alert>
        )}

        <OnboardingActions
          primary={{
            type: "submit",
            label: "Далі",
            disabled: isPending,
            pending: createBrand.isPending,
            pendingLabel: "Створюємо бренд…",
          }}
          secondary={{
            label: "Пропустити створення бренду",
            onClick: () => void onSkip(),
            disabled: isPending,
            pending: skipBrand.isPending,
            pendingLabel: "Пропускаємо…",
          }}
        />
      </form>
    </OnboardingCard>
  );
}
