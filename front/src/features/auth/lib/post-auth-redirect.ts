import type { QueryClient } from "@tanstack/react-query";
import { AUTH_QUERY_KEYS, ONBOARDING_QUERY_KEYS } from "../api/auth.queries";
import { authApi } from "../api/auth.api";
import { selectActiveBrand, canSeeBrandOnboarding } from "./active-brand";
import type {
  MeResponse,
  UserOnboardingStatusResponse,
  BrandOnboardingResponse,
} from "../types/auth.types";

export type PostAuthDestination =
  | "/auth/verify-email"
  | "/onboarding"
  | "/dashboard"
  | "/brands/select";

export interface PostAuthRedirectContext {
  user: Pick<MeResponse, "isEmailVerified" | "memberships">;
  onboarding: UserOnboardingStatusResponse | null;
  brandOnboarding?: Pick<BrandOnboardingResponse, "completed"> | null;
}

/**
 * Pure post-authentication redirect rule:
 *
 * - Unverified user → email verification.
 * - Incomplete user-level onboarding → onboarding.
 * - Incomplete brand-level onboarding → resume onboarding.
 * - Several brands without a valid choice → brand selection.
 * - Completed onboarding → dashboard (the dashboard renders its own
 *   no-brand state for completed users without brands).
 */
export function resolvePostAuthRedirect(
  ctx: PostAuthRedirectContext,
): PostAuthDestination {
  if (!ctx.user.isEmailVerified) {
    return "/auth/verify-email";
  }

  if (ctx.onboarding && !ctx.onboarding.completed) {
    return "/onboarding";
  }

  const brandSelection = selectActiveBrand({
    memberships: ctx.user.memberships,
  });

  if (brandSelection.kind === "selection-required") {
    return "/brands/select";
  }

  // Brand onboarding is owner-only (the gate uses the same rule): a
  // non-owner sole membership never consults it and goes straight to
  // the dashboard.
  if (
    brandSelection.kind === "selected" &&
    !canSeeBrandOnboarding(brandSelection.membership)
  ) {
    return "/dashboard";
  }

  if (ctx.brandOnboarding && !ctx.brandOnboarding.completed) {
    return "/onboarding";
  }

  return "/dashboard";
}

/**
 * Resolves the post-authentication destination from the backend API via
 * the shared TanStack Query cache. Makes at most three requests (profile,
 * user onboarding status, and — only when brand membership is
 * unambiguous — the single brand's onboarding status).
 */
export async function resolvePostAuthDestination(
  queryClient: QueryClient,
): Promise<PostAuthDestination> {
  const user = await queryClient.fetchQuery({
    queryKey: AUTH_QUERY_KEYS.me,
    queryFn: () => authApi.getCurrentUser().then((res) => res.data),
    retry: false,
  });

  if (!user.isEmailVerified) {
    return "/auth/verify-email";
  }

  const onboarding = await queryClient.fetchQuery({
    queryKey: ONBOARDING_QUERY_KEYS.userStatus,
    queryFn: () => authApi.getUserOnboardingStatus().then((res) => res.data),
    retry: false,
  });

  if (!onboarding.completed) {
    return "/onboarding";
  }

  // Brand resolution through the pure selector: a sole membership is
  // unambiguous; several memberships require explicit selection.
  const brandSelection = selectActiveBrand({
    memberships: user.memberships,
  });

  if (brandSelection.kind === "selection-required") {
    return "/brands/select";
  }

  if (brandSelection.kind === "none") {
    return "/dashboard";
  }

  // Brand onboarding is owner-only (the gate uses the same rule): a
  // MEMBER or MANAGER of the sole brand never triggers the owner-only
  // brand onboarding read — not via prefetch, not via fetchQuery —
  // and enters the dashboard directly.
  if (!canSeeBrandOnboarding(brandSelection.membership)) {
    return "/dashboard";
  }

  const brandId = brandSelection.membership.brandId;
  const brandOnboarding = await queryClient.fetchQuery({
    queryKey: ONBOARDING_QUERY_KEYS.brandStatus(brandId),
    queryFn: () => authApi.getBrandOnboarding(brandId).then((res) => res.data),
    retry: false,
  });

  if (!brandOnboarding.completed) {
    return "/onboarding";
  }

  return "/dashboard";
}
