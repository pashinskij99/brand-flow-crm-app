"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import {
  OnboardingLayout,
  OnboardingCard,
  BrandCreationForm,
  BrandReviewSummary,
  NovaPoshtaForm,
  InstagramForm,
} from "@/features/onboarding";
import { useOnboardingNavigation } from "@/features/onboarding/hooks/use-onboarding-navigation";
import { Button } from "@/components/ui/button";

export default function OnboardingPage() {
  const router = useRouter();
  const {
    route,
    advance,
    back,
    forward,
    goToDashboard,
    retry,
    retrying,
  } = useOnboardingNavigation();
  const redirected = useRef(false);
  const lastStepKey = useRef<string | null>(null);

  // Terminal states redirect exactly once per mount; the ref prevents
  // redirect loops when the query cache re-renders.
  useEffect(() => {
    if (redirected.current) return;
    if (route.kind === "completed") {
      redirected.current = true;
      goToDashboard();
    } else if (route.kind === "unauthorized") {
      redirected.current = true;
      router.replace("/auth/login?callbackUrl=/onboarding");
    }
  }, [route, router, goToDashboard]);

  // Move focus to the step heading on an actual step change (including
  // review navigation), never on an ordinary refetch of the same step.
  const stepKey =
    route.kind === "step"
      ? `${route.step}:${route.review ? "review" : "active"}`
      : null;
  useEffect(() => {
    if (stepKey === null || stepKey === lastStepKey.current) return;
    lastStepKey.current = stepKey;
    const heading = document.querySelector<HTMLElement>(
      '[data-onboarding-step-heading]',
    );
    heading?.focus();
  }, [stepKey]);

  // Guests and outages never see onboarding forms; the loading shell
  // renders until the redirect happens.
  if (route.kind === "loading" || route.kind === "unauthorized") {
    return (
      <OnboardingLayout>
        <OnboardingCard
          title="Онбординг"
          description="Завантажуємо ваш прогрес…"
        />
      </OnboardingLayout>
    );
  }

  if (route.kind === "error") {
    return (
      <OnboardingLayout>
        <OnboardingCard
          title="Онбординг"
          description="Не вдалося завантажити прогрес. Перевірте з'єднання та спробуйте ще раз."
        >
          <Button
            className="mt-4 w-full"
            onClick={() => void retry()}
            disabled={retrying}
          >
            {retrying ? "Повторюємо…" : "Повторити"}
          </Button>
        </OnboardingCard>
      </OnboardingLayout>
    );
  }

  if (route.kind === "completed") {
    // The redirect runs from the effect above; this shell avoids a
    // loading flash and confirms the completion to the user.
    return (
      <OnboardingLayout>
        <OnboardingCard
          title="Онбординг"
          description="Усе готово! Переходимо до робочого простору…"
        />
      </OnboardingLayout>
    );
  }

  if (route.kind === "selection-required") {
    return (
      <OnboardingLayout>
        <OnboardingCard
          title="Онбординг"
          description="Оберіть бренд, щоб продовжити налаштування."
        />
      </OnboardingLayout>
    );
  }

  if (route.kind !== "step") {
    // Unreachable by the route type; kept as a recoverable fallback.
    return (
      <OnboardingLayout>
        <OnboardingCard
          title="Онбординг"
          description="Не вдалося завантажити прогрес. Перевірте з'єднання та спробуйте ще раз."
        >
          <Button
            className="mt-4 w-full"
            onClick={() => void retry()}
            disabled={retrying}
          >
            {retrying ? "Повторюємо…" : "Повторити"}
          </Button>
        </OnboardingCard>
      </OnboardingLayout>
    );
  }

  // A step route without the required brandId (steps 2–3) cannot
  // render its form; retry re-resolves progress from the server.
  if (route.step !== 1 && !route.brandId) {
    return (
      <OnboardingLayout>
        <OnboardingCard
          title="Онбординг"
          description="Не вдалося завантажити прогрес. Перевірте з'єднання та спробуйте ще раз."
        >
          <Button
            className="mt-4 w-full"
            onClick={() => void retry()}
            disabled={retrying}
          >
            {retrying ? "Повторюємо…" : "Повторити"}
          </Button>
        </OnboardingCard>
      </OnboardingLayout>
    );
  }

  return (
    <OnboardingLayout>
      {route.step === 1 ? (
        route.review ? (
          // The brand already exists: show a read-only summary, never
          // the creation form (no duplicate brand can be created).
          <BrandReviewSummary
            brandName={route.brandName}
            onForward={forward}
          />
        ) : (
          <BrandCreationForm onCreated={advance} />
        )
      ) : route.step === 2 && route.brandId !== null ? (
        <NovaPoshtaForm
          brandId={route.brandId}
          onBack={back}
          onSkipped={advance}
          review={route.review}
          onForward={forward}
        />
      ) : route.step === 3 && route.brandId !== null ? (
        <InstagramForm
          brandId={route.brandId}
          onBack={back}
          onCompleted={advance}
          review={route.review}
          onForward={forward}
        />
      ) : null}
    </OnboardingLayout>
  );
}

