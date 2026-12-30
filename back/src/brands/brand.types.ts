/**
 * Explicit public brand response types. Never expose internal fields
 * (ownerId, subscription internals) beyond what consumers need.
 */

export interface BrandResponse {
  id: string;
  name: string;
  slug: string;
  role: 'OWNER' | 'MANAGER' | 'MEMBER';
}

export interface BrandOnboardingStatus {
  brandId: string;
  onboardingCompletedAt: Date | null;
  novaPoshtaSkippedAt: Date | null;
  instagramSkippedAt: Date | null;
}
