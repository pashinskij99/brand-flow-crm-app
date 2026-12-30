"use client";

import { useState } from "react";
import { isAxiosError } from "axios";
import { useSkipInstagram } from "@/features/auth/api/auth.queries";
import { OnboardingCard } from "./onboarding-card";
import { OnboardingProgress } from "./onboarding-progress";
import { OnboardingActions } from "./onboarding-actions";
import { Alert, AlertTitle, AlertDescription } from "@/components/ui/alert";
import { Camera } from "lucide-react";

/** Extracts a safe, user-facing message from a backend error. */
function resolveSubmitError(error: unknown): string {
  if (isAxiosError(error)) {
    const status = error.response?.status;
    const data = error.response?.data as { message?: string | string[] } | undefined;
    const message = data?.message;
    const text = Array.isArray(message) ? message[0] : message;

    if (status === 400 && text) {
      return text;
    }
  }
  return "Не вдалося зберегти вибір. Спробуйте ще раз.";
}

interface InstagramFormProps {
  brandId: string;
  onBack: () => void;
  /** Called after onboarding completes to redirect to the dashboard. */
  onCompleted: () => void;
  /** Review mode: the step was already saved; Далі moves forward locally. */
  review?: boolean;
  /** Local forward navigation in review mode (no mutation). */
  onForward?: () => void;
}

export function InstagramForm({
  brandId,
  onBack,
  onCompleted,
  review = false,
  onForward,
}: InstagramFormProps) {
  const [actionError, setActionError] = useState<string | null>(null);

  const skipInstagram = useSkipInstagram();
  const isPending = skipInstagram.isPending;

  // Real Instagram OAuth is not implemented yet: there is no backend
  // endpoint to start or persist a Meta connection. No connection is
  // ever simulated.
  //
  // Skipping Instagram resolves the final integration step; the
  // backend auto-completes onboarding when both steps are resolved
  // (finalizeAndGetBrandOnboarding), so the single skip mutation is
  // sufficient — a separate completion call would be redundant.
  const onFinish = async () => {
    if (isPending) return;
    setActionError(null);
    try {
      await skipInstagram.mutateAsync(brandId);
      onCompleted();
    } catch (error) {
      setActionError(resolveSubmitError(error));
    }
  };

  return (
    <OnboardingCard
      title="Instagram Direct"
      description="Підключіть професійний акаунт, щоб приймати замовлення з повідомлень."
      progress={<OnboardingProgress currentStep={3} />}
      focusHeading
    >
      <div className="flex flex-col gap-6">
        <div
          aria-hidden="true"
          className="flex size-[46px] items-center justify-center rounded-[12px] bg-primary/10 text-primary"
        >
          <Camera className="size-6" />
        </div>

        <p className="text-sm text-muted-foreground">
          Підключення Instagram поки недоступне. Ви можете завершити
          налаштування без нього.
        </p>

        {actionError && (
          <Alert variant="destructive">
            <AlertTitle>Не вдалося продовжити</AlertTitle>
            <AlertDescription>{actionError}</AlertDescription>
          </Alert>
        )}

        <OnboardingActions
          primary={
            review
              ? { label: "Далі", onClick: () => onForward?.() }
              : {
                  label: "Завершити без Instagram",
                  onClick: () => void onFinish(),
                  disabled: isPending,
                  pending: isPending,
                  pendingLabel: "Завершуємо…",
                }
          }
          secondary={{
            label: "Назад",
            onClick: onBack,
            disabled: isPending,
          }}
        />
      </div>
    </OnboardingCard>
  );
}
