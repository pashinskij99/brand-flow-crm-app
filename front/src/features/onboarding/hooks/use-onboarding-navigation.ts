"use client";

import { useCallback, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  useCurrentUser,
  useUserOnboardingStatus,
  useBrandOnboardingStatus,
  isAuthRejection,
} from "@/features/auth/api/auth.queries";
import {
  useActiveBrand,
  withBrandParam,
} from "@/features/auth/lib/use-active-brand";
import { canSeeBrandOnboarding } from "@/features/auth/lib/active-brand";

export type OnboardingRoute =
  | { kind: "loading" }
  | { kind: "error" }
  | { kind: "unauthorized" }
  | { kind: "completed" }
  | { kind: "selection-required" }
  | { kind: "step"; step: 1 | 2 | 3; brandId: string | null; brandName: string | null; review: boolean };

/**
 * Resolves the onboarding route from backend state plus a purely
 * temporary, client-side review step override:
 *
 * - CREATE_BRAND → Step 1 (user-level onboarding)
 * - Brand onboarding CONNECT_NOVA_POSHTA → Step 2
 * - Brand onboarding CONNECT_INSTAGRAM → Step 3
 * - COMPLETED (user-level complete with no brand, or brand onboarding
 *   complete) → dashboard
 *
 * The backend remains the single source of truth for saved progress:
 * the override only lets the user review an earlier step and can never
 * show a step beyond saved progress. Brand access is validated through
 * the authenticated user's memberships — a brand the user does not
 * belong to is never addressable.
 */
export function useOnboardingNavigation() {
  const router = useRouter();
  const {
    data: user,
    isPending: userPending,
    isFetching: userFetching,
    isError: userError,
    error: userErrorObject,
    refetch: refetchUser,
  } = useCurrentUser();
  const {
    data: userOnboarding,
    isPending: onboardingPending,
    isFetching: onboardingFetching,
    isError: onboardingError,
    refetch: refetchOnboarding,
  } = useUserOnboardingStatus();

  // Brand resolution goes through the single typed selection rule: the
  // explicit `brand` query parameter from the active URL is resolved
  // against the current memberships. A sole membership is unambiguous;
  // several memberships without a valid explicit choice require
  // selection instead of picking an arbitrary brand.
  const { selection: brandSelection, preferredBrandId } = useActiveBrand(
    user?.memberships,
    userPending,
  );
  const brandId =
    brandSelection.kind === "selected" ? brandSelection.membership.brandId : null;
  // Brand-level onboarding is only fetched for the selected brand's
  // OWNER (shared predicate with the post-login resolver): Steps 2–3
  // trigger owner-only writes, so a MEMBER/MANAGER must never cause an
  // owner-only brand read.
  const isOwner =
    brandSelection.kind === "selected" &&
    canSeeBrandOnboarding(brandSelection.membership);
  const {
    data: brandOnboarding,
    isPending: brandPending,
    isFetching: brandFetching,
    isError: brandError,
    refetch: refetchBrand,
  } = useBrandOnboardingStatus(isOwner ? brandId : null);

  // The server step is authoritative; the override below only ever
  // moves the user backwards to review an earlier step.
  const serverRoute: OnboardingRoute = useMemo(() => {
    if (userPending || onboardingPending) {
      return { kind: "loading" };
    }
    // A definitive auth rejection (401/403) means guest or expired
    // session; anything else (network, 5xx) is a temporary outage.
    if (userError) {
      return isAuthRejection(userErrorObject)
        ? { kind: "unauthorized" }
        : { kind: "error" };
    }
    if (onboardingError) {
      return { kind: "error" };
    }
    if (!user || !userOnboarding) {
      return { kind: "unauthorized" };
    }

    // User-level onboarding incomplete: Step 1 (brand creation) or the
    // user skipped brand creation entirely.
    if (!userOnboarding.completed) {
      if (userOnboarding.currentStep === "CREATE_BRAND") {
        return {
          kind: "step",
          step: 1,
          brandId: null,
          brandName: null,
          review: false,
        };
      }
      return { kind: "completed" };
    }

    // User-level onboarding is complete. Without a brand (skipped
    // brand creation), there is nothing further to onboard.
    if (brandSelection.kind === "none") {
      return { kind: "completed" };
    }

    // Several brands without a valid explicit choice: the user must
    // pick one before any brand-scoped page can render.
    if (brandSelection.kind === "selection-required") {
      return { kind: "selection-required" };
    }

    // Steps 2–3 (Nova Poshta, Instagram) are owner-only: they trigger
    // owner-only writes (skip-nova-poshta, skip-instagram, complete).
    // A MEMBER or MANAGER of the selected brand must not enter those
    // forms or trigger those calls; they enter the brand's dashboard
    // instead. The decision runs before any brand fetch: a non-owner
    // never waits for or triggers the owner-only brand read. The same
    // shared predicate decides as in the post-login resolver.
    if (!canSeeBrandOnboarding(brandSelection.membership)) {
      return { kind: "completed" };
    }

    // With a brand, brand-level onboarding drives Steps 2 and 3.
    if (brandPending) {
      return { kind: "loading" };
    }
    if (brandError || !brandOnboarding) {
      return { kind: "error" };
    }
    if (brandOnboarding.completed) {
      return { kind: "completed" };
    }
    switch (brandOnboarding.currentStep) {
      case "CONNECT_NOVA_POSHTA":
        return {
          kind: "step",
          step: 2,
          brandId,
          brandName: brandSelection.membership.brandName,
          review: false,
        };
      case "CONNECT_INSTAGRAM":
        return {
          kind: "step",
          step: 3,
          brandId,
          brandName: brandSelection.membership.brandName,
          review: false,
        };
      default:
        return { kind: "completed" };
    }
  }, [
    user,
    userOnboarding,
    brandSelection,
    brandId,
    brandOnboarding,
    brandPending,
    brandError,
    userPending,
    onboardingPending,
    userError,
    userErrorObject,
    onboardingError,
  ]);

  // Temporary review step, scoped to the current user and brand. The
  // stored scope is compared on every render, so the override is
  // implicitly reset whenever the account, brand or terminal state
  // changes — it can never leak to another user/brand or survive
  // completion.
  const scopeKey =
    user && serverRoute.kind === "step"
      ? `${user.id}:${serverRoute.brandId ?? "-"}`
      : null;
  const [reviewState, setReviewState] = useState<{
    scope: string;
    step: 1 | 2 | 3;
  } | null>(null);
  // Effective override for the current scope only; null otherwise.
  const reviewStep =
    reviewState && scopeKey !== null && reviewState.scope === scopeKey
      ? reviewState.step
      : null;

  const route: OnboardingRoute = useMemo(() => {
    if (serverRoute.kind !== "step") return serverRoute;
    // Never show a step beyond saved progress: the override is clamped
    // to the server step, so a background refetch that advances or
    // completes progress immediately wins over the local override.
    if (reviewStep !== null && reviewStep < serverRoute.step) {
      return { ...serverRoute, step: reviewStep, review: true };
    }
    return serverRoute;
  }, [serverRoute, reviewStep]);

  // Background refresh: data is already rendered and a refetch is in
  // flight without any error. The current step stays visible (safe
  // drafts preserved); only a terminal state change re-routes.
  const backgroundRefresh =
    route.kind !== "loading" &&
    !userError &&
    !onboardingError &&
    (userFetching || onboardingFetching || (!!brandId && brandFetching));

  // A retry is in flight after a temporary error. Reads only: the
  // refetches below never replay create/skip/finish mutations.
  const retrying =
    (userError || onboardingError || (!!brandId && brandError)) &&
    (userFetching || onboardingFetching || (!!brandId && brandFetching));

  /**
   * Retries the failed read queries in dependency order: profile →
   * user onboarding → brand onboarding. The brand query is only
   * refetched when a valid brandId is resolved from memberships; a
   * disabled brand query is never touched. This performs reads only
   * and never repeats a create, skip or finish mutation.
   */
  const retry = useCallback(async () => {
    await refetchUser();
    await refetchOnboarding();
    if (brandId) {
      await refetchBrand();
    }
  }, [refetchUser, refetchOnboarding, refetchBrand, brandId]);

  /**
   * Advances after a successful mutation. The mutations already
   * invalidate the onboarding queries, so the next render routes from
   * fresh backend state — no local step state, no repeated mutations.
   */
  const advance = useCallback(() => {
    router.refresh();
  }, [router]);

  /**
   * Steps back one step locally, staying on /onboarding. Performs no
   * navigation and no mutation, so it can never leave the flow (the
   * old router.back() jumped to whatever page preceded onboarding,
   * e.g. the login page).
   */
  const back = useCallback(() => {
    if (serverRoute.kind !== "step" || scopeKey === null) return;
    setReviewState((current) => {
      // Base on the displayed step so repeated Back walks down one
      // step at a time even in review mode.
      const displayed =
        current && current.scope === scopeKey ? current.step : serverRoute.step;
      const next = Math.max(1, displayed - 1) as 1 | 2;
      return { scope: scopeKey, step: next };
    });
  }, [serverRoute, scopeKey]);

  /**
   * Moves forward one step locally during review, never beyond saved
   * progress. The last forward step clears the override and returns
   * to the server step.
   */
  const forward = useCallback(() => {
    if (serverRoute.kind !== "step" || scopeKey === null) return;
    setReviewState((current) => {
      const displayed =
        current && current.scope === scopeKey ? current.step : serverRoute.step;
      const next = displayed + 1;
      // Reaching saved progress clears the override: normal step.
      if (next >= serverRoute.step) return null;
      return { scope: scopeKey, step: next as 1 | 2 | 3 };
    });
  }, [serverRoute, scopeKey]);

  /** Terminal redirect to the dashboard (COMPLETED), preserving the
   *  explicit brand choice so the dashboard never bounces back to the
   *  selector for a multi-brand account. */
  const goToDashboard = useCallback(() => {
    router.replace(withBrandParam("/dashboard", preferredBrandId));
  }, [router, preferredBrandId]);

  return {
    route,
    brandOnboarding,
    advance,
    back,
    forward,
    goToDashboard,
    retry,
    retrying,
    backgroundRefresh,
  };
}
