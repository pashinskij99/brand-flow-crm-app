"use client";

import { OnboardingCard } from "./onboarding-card";
import { OnboardingProgress } from "./onboarding-progress";
import { OnboardingActions } from "./onboarding-actions";
import { Building2 } from "lucide-react";

interface BrandReviewSummaryProps {
  /** Brand name from the user's membership; may be unavailable. */
  brandName: string | null;
  /** Local forward navigation (no mutation). */
  onForward: () => void;
}

/**
 * Read-only summary of the already-created brand, shown when the user
 * reviews Step 1. The creation form is never mounted for an existing
 * brand, so no duplicate brand can be created from here. Step 1 is the
 * first step, so no Back action is shown.
 */
export function BrandReviewSummary({
  brandName,
  onForward,
}: BrandReviewSummaryProps) {
  return (
    <OnboardingCard
      title="Ваш бренд"
      description="Бренд уже створено. Ці дані можна змінити в налаштуваннях."
      progress={<OnboardingProgress currentStep={1} />}
      focusHeading
    >
      <div className="flex flex-col gap-6">
        <div className="flex items-center gap-4">
          <div
            aria-hidden="true"
            className="flex size-12 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary"
          >
            <Building2 className="size-6" />
          </div>
          <div className="flex flex-col gap-1">
            <p className="text-[13px] font-medium text-muted-foreground">
              Назва бренду
            </p>
            <p className="text-sm font-semibold text-foreground">
              {brandName || "Бренд уже створено та збережено."}
            </p>
          </div>
        </div>

        <OnboardingActions primary={{ label: "Далі", onClick: onForward }} />
      </div>
    </OnboardingCard>
  );
}
