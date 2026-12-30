import type { BrandMembership } from "../types/auth.types";

export type BrandSelection =
  | { kind: "none" }
  | { kind: "selected"; membership: BrandMembership }
  | { kind: "selection-required"; memberships: BrandMembership[] };

export interface ActiveBrandInput {
  memberships: BrandMembership[] | undefined;
  /** An explicit, previously persisted choice (validated against the
   *  current membership list before use). */
  preferredBrandId?: string | null;
}

/**
 * Shared typed predicate: brand-level onboarding is an owner-only
 * concern (Steps 2–3 trigger owner-only writes). The post-login
 * resolver and the onboarding gate both use this rule, so they can
 * never disagree about which memberships may trigger the owner-only
 * brand onboarding read. The role comes from the brand membership
 * only — never a global user role.
 */
export function canSeeBrandOnboarding(
  membership: BrandMembership,
): boolean {
  return membership.role === 'OWNER';
}

/**
 * Pure brand selector. Never picks memberships[0] merely because
 * several memberships exist:
 *
 * - zero memberships → none
 * - a valid explicit choice → selected (that membership)
 * - a sole membership → selected (unambiguous)
 * - several memberships without a valid choice → selection-required
 *
 * A preferred brand that no longer exists (lost membership, revoked
 * invite) is ignored, never silently remapped to another brand.
 */
export function selectActiveBrand(
  input: ActiveBrandInput,
): BrandSelection {
  const memberships = input.memberships ?? [];

  if (memberships.length === 0) {
    return { kind: "none" };
  }

  if (memberships.length === 1) {
    return { kind: "selected", membership: memberships[0] };
  }

  const preferred = input.preferredBrandId
    ? memberships.find((m) => m.brandId === input.preferredBrandId)
    : undefined;

  if (preferred) {
    return { kind: "selected", membership: preferred };
  }

  return { kind: "selection-required", memberships };
}
