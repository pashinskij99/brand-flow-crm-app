"use client";

import { useSearchParams } from "next/navigation";
import { useMemo } from "react";
import { selectActiveBrand, type BrandSelection } from "./active-brand";
import type { BrandMembership } from "../types/auth.types";

export const BRAND_QUERY_PARAM = "brand";

export interface ActiveBrandResult {
  /** The shared, typed selection rule applied to the URL choice. */
  selection: BrandSelection;
  /** The raw query value (null when absent); never trusted directly. */
  preferredBrandId: string | null;
  /** True while the membership list has not resolved yet. */
  membershipsPending: boolean;
}

/**
 * The single typed selection rule for every brand-scoped consumer
 * (dashboard header, sidebar, team page, onboarding gate). Reads the
 * explicit `brand` query parameter from the active URL and resolves it
 * against the current account's memberships through the pure selector.
 *
 * - Loading, network failure or stale data is never treated as an
 *   empty membership list: `membershipsPending` stays true until the
 *   profile query settles, and callers must not redirect while it is.
 * - An unknown, ambiguous or revoked choice is rejected by the
 *   selector before any brand data is fetched.
 * - Never defaults to the first membership.
 */
export function useActiveBrand(
  memberships: BrandMembership[] | undefined,
  membershipsPending: boolean,
): ActiveBrandResult {
  const searchParams = useSearchParams();
  const preferredBrandId = searchParams.get(BRAND_QUERY_PARAM);

  const selection = useMemo(
    () => selectActiveBrand({ memberships, preferredBrandId }),
    [memberships, preferredBrandId],
  );

  return { selection, preferredBrandId, membershipsPending };
}

/** Builds a destination URL preserving the explicit brand choice. */
export function withBrandParam(
  path: string,
  brandId: string | null | undefined,
): string {
  if (!brandId) return path;
  const separator = path.includes("?") ? "&" : "?";
  return `${path}${separator}${BRAND_QUERY_PARAM}=${encodeURIComponent(brandId)}`;
}
