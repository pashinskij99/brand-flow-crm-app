"use client";

import { useState } from "react";
import { isAxiosError } from "axios";
import { useSkipNovaPoshta } from "@/features/auth/api/auth.queries";
import { OnboardingCard } from "./onboarding-card";
import { OnboardingProgress } from "./onboarding-progress";
import { OnboardingActions } from "./onboarding-actions";
import { Alert, AlertTitle, AlertDescription } from "@/components/ui/alert";
import { Truck } from "lucide-react";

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

interface NovaPoshtaFormProps {
  brandId: string;
  onBack: () => void;
  /** Called after a successful skip to continue to Step 3. */
  onSkipped: () => void;
  /** Review mode: the step was already saved; Далі moves forward locally. */
  review?: boolean;
  /** Local forward navigation in review mode (no mutation). */
  onForward?: () => void;
}

export function NovaPoshtaForm({
  brandId,
  onBack,
  onSkipped,
  review = false,
  onForward,
}: NovaPoshtaFormProps) {
  const [actionError, setActionError] = useState<string | null>(null);

  const skipNovaPoshta = useSkipNovaPoshta();
  const isPending = skipNovaPoshta.isPending;

  // Real Nova Poshta integration is not implemented yet: there is no
  // backend endpoint to persist the API key, sender or warehouse, and
  // no endpoint to verify the key. No connection is ever simulated.
  const onSkip = async () => {
    if (isPending) return;
    setActionError(null);
    try {
      await skipNovaPoshta.mutateAsync(brandId);
      onSkipped();
    } catch (error) {
      setActionError(resolveSubmitError(error));
    }
  };

  return (
    <OnboardingCard
      title="Нова пошта"
      description="Підключіть відправника, щоб створювати ТТН безпосередньо із замовлень."
      progress={<OnboardingProgress currentStep={2} />}
      focusHeading
    >
      <div className="flex flex-col gap-6">
        <div
          aria-hidden="true"
          className="flex size-[46px] items-center justify-center rounded-[12px] bg-primary/10 text-primary"
        >
          <Truck className="size-6" />
        </div>

        <p className="text-sm text-muted-foreground">
          Підключення Нової пошти поки недоступне. Ви можете продовжити без нього.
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
                  label: "Пропустити й продовжити",
                  onClick: () => void onSkip(),
                  disabled: isPending,
                  pending: isPending,
                  pendingLabel: "Пропускаємо…",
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
