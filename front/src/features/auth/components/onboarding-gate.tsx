"use client";

import { useEffect, useRef } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useOnboardingNavigation } from "@/features/onboarding/hooks/use-onboarding-navigation";
import { Layers } from "lucide-react";
import { Button } from "@/components/ui/button";
import { withBrandParam } from "@/features/auth/lib/use-active-brand";

function LoadingShell() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-zinc-50">
      <div className="flex items-center gap-2.5">
        <div className="flex size-[34px] items-center justify-center rounded-[10px] bg-primary text-primary-foreground">
          <Layers className="size-5" />
        </div>
        <span className="text-xl font-bold text-foreground">BrandFlow</span>
      </div>
    </div>
  );
}

/**
 * Client gate for dashboard routes. Renders nothing but a public shell
 * until onboarding status resolves, so dashboard content and any
 * protected requests behind it never run for unauthorized users.
 *
 * - loading → public loading shell, children hidden
 * - unauthorized (guest/expired) → login redirect, children hidden
 * - error (outage) → retry UI, children hidden
 * - completed → children render (dashboard shows its own no-brand state)
 * - step → redirect to /onboarding; children stay hidden until then
 *
 * The routing decision is shared with the onboarding page through
 * useOnboardingNavigation, so the two can never loop.
 */
export function OnboardingGate({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { route } = useOnboardingNavigation();
  const redirected = useRef(false);

  // Preserve the explicit brand choice across the redirect so a
  // multi-brand account never bounces between the selector and the
  // dashboard. An invalid choice is dropped by the selector itself.
  const brandChoice = searchParams.get("brand");

  useEffect(() => {
    if (redirected.current) return;
    if (route.kind === "step") {
      redirected.current = true;
      router.replace(withBrandParam("/onboarding", brandChoice));
    } else if (route.kind === "unauthorized") {
      redirected.current = true;
      router.replace("/auth/login?callbackUrl=/dashboard");
    } else if (route.kind === "selection-required") {
      redirected.current = true;
      router.replace("/brands/select");
    }
  }, [route, router, brandChoice]);

  if (route.kind === "loading" || route.kind === "unauthorized") {
    return <LoadingShell />;
  }

  if (route.kind === "selection-required") {
    return <LoadingShell />;
  }

  if (route.kind === "error") {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-zinc-50 px-4">
        <div className="flex items-center gap-2.5">
          <div className="flex size-[34px] items-center justify-center rounded-[10px] bg-primary text-primary-foreground">
            <Layers className="size-5" />
          </div>
          <span className="text-xl font-bold text-foreground">BrandFlow</span>
        </div>
        <p className="text-sm text-muted-foreground">
          Не вдалося завантажити дані. Перевірте з&#39;єднання та спробуйте ще раз.
        </p>
        <Button onClick={() => router.refresh()}>Повторити</Button>
      </div>
    );
  }

  // completed: full access. step: children stay hidden; the effect
  // above navigates to /onboarding.
  if (route.kind === "completed") {
    return <>{children}</>;
  }

  return null;
}
