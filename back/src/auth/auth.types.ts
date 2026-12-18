export interface AuthenticatedUser {
  id: string;
  email: string;
  isEmailVerified: boolean;
  memberships: BrandMembership[];
}

export interface BrandMembership {
  brandId: string;
  brandName: string;
  brandSlug: string;
  role: 'OWNER' | 'MANAGER' | 'MEMBER';
}

export interface UserProfile {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  status: string;
  isEmailVerified: boolean;
  memberships: BrandMembership[];
}

export interface TokenPayload {
  sub: string;
  type: 'access' | 'refresh';
  jti?: string;
}

export interface Tokens {
  accessToken: string;
  refreshToken: string;
}

export interface ValidatedUser {
  id: string;
  email: string;
  status: string;
  emailVerifiedAt: Date | null;
  lockedUntil: Date | null;
  failedLoginAttempts: number;
  passwordHash: string | null;
  memberships: Array<{ role: string; brandId: string }>;
}

export type AccountStatusError =
  | 'account_inactive'
  | 'account_locked'
  | 'account_disabled'
  | 'email_unverified'
  | 'invalid_credentials'
  | 'oauth_only_account';

export type InviteStatus = 'PENDING' | 'ACCEPTED' | 'EXPIRED' | 'REVOKED';

export function deriveInviteStatus(
  expiresAt: Date | null,
  acceptedAt: Date | null,
  revokedAt: Date | null,
): InviteStatus {
  if (revokedAt) {
    return 'REVOKED';
  }
  if (acceptedAt) {
    return 'ACCEPTED';
  }
  if (!expiresAt || expiresAt <= new Date()) {
    return 'EXPIRED';
  }
  return 'PENDING';
}

export function assertAccountUsable(user: ValidatedUser): void {
  if (
    user.status === 'LOCKED' ||
    user.status === 'DISABLED' ||
    (user.lockedUntil && user.lockedUntil > new Date())
  ) {
    throw new Error('account_inactive');
  }
}

export function isAccountUsable(user: ValidatedUser): boolean {
  try {
    assertAccountUsable(user);
    return true;
  } catch {
    return false;
  }
}
