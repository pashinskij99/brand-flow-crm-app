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

/**
 * Payload of the restricted email verification session token. The
 * distinct `type` and separate signing secret ensure verification
 * tokens can never be accepted as access or refresh tokens.
 */
export interface VerificationTokenPayload {
  sub: string;
  type: 'verification';
  jti: string;
}

export interface Tokens {
  accessToken: string;
  refreshToken: string;
}

/**
 * Structured authentication outcome. Pending users receive
 * EMAIL_VERIFICATION_REQUIRED with a restricted verification session
 * instead of regular tokens; verified users receive AUTHENTICATED.
 */
export type AuthenticationOutcome =
  | {
      outcome: 'AUTHENTICATED';
      user: AuthenticatedUser;
      tokens: Tokens;
    }
  | {
      outcome: 'EMAIL_VERIFICATION_REQUIRED';
      user: AuthenticatedUser;
      verificationToken: string;
      expiresAt: Date;
    };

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

export type InvitePreviewState =
  | 'REGISTER_REQUIRED'
  | 'LOGIN_REQUIRED'
  | 'READY_TO_ACCEPT'
  | 'EMAIL_MISMATCH'
  | 'ACCOUNT_VERIFICATION_REQUIRED'
  | 'SEAT_LIMIT_REACHED'
  | 'ALREADY_ACCEPTED'
  | 'EXPIRED'
  | 'REVOKED'
  | 'INVALID';

export interface InvitePreviewBase {
  state: InvitePreviewState;
  brandId: string | null;
  brandName: string | null;
  role: string | null;
  expiresAt: Date | null;
}

export interface InvitePreviewInvalid extends InvitePreviewBase {
  state: 'INVALID';
  email: null;
}

export interface InvitePreviewExpired extends InvitePreviewBase {
  state: 'EXPIRED';
  email: string | null;
}

export interface InvitePreviewRevoked extends InvitePreviewBase {
  state: 'REVOKED';
  email: string | null;
}

export interface InvitePreviewAlreadyAccepted extends InvitePreviewBase {
  state: 'ALREADY_ACCEPTED';
  email: string | null;
}

export interface InvitePreviewSeatLimitReached extends InvitePreviewBase {
  state: 'SEAT_LIMIT_REACHED';
  email: string;
}

export interface InvitePreviewRegisterRequired extends InvitePreviewBase {
  state: 'REGISTER_REQUIRED';
  email: string;
}

export interface InvitePreviewLoginRequired extends InvitePreviewBase {
  state: 'LOGIN_REQUIRED';
  email: string;
}

export interface InvitePreviewEmailMismatch extends InvitePreviewBase {
  state: 'EMAIL_MISMATCH';
  email: string;
  authenticatedEmail: string;
}

export interface InvitePreviewAccountVerificationRequired extends InvitePreviewBase {
  state: 'ACCOUNT_VERIFICATION_REQUIRED';
  email: string;
}

export interface InvitePreviewReadyToAccept extends InvitePreviewBase {
  state: 'READY_TO_ACCEPT';
  email: string;
}

export interface InvitationAcceptanceResponse {
  brandId: string;
  membershipId: string;
  role: string;
}

import { HttpException } from '@nestjs/common';

export type InvitationAcceptanceErrorCode =
  | 'INVITATION_NOT_FOUND'
  | 'INVITATION_EXPIRED'
  | 'INVITATION_REVOKED'
  | 'INVITATION_ALREADY_ACCEPTED'
  | 'EMAIL_MISMATCH'
  | 'SEAT_LIMIT_REACHED';

export class InvitationAcceptanceError extends HttpException {
  readonly code: InvitationAcceptanceErrorCode;

  constructor(code: InvitationAcceptanceErrorCode, message: string, statusCode: number) {
    super(message, statusCode);
    this.code = code;
    this.name = 'InvitationAcceptanceError';
  }
}

export type InvitePreviewResponse =
  | InvitePreviewInvalid
  | InvitePreviewExpired
  | InvitePreviewRevoked
  | InvitePreviewAlreadyAccepted
  | InvitePreviewSeatLimitReached
  | InvitePreviewRegisterRequired
  | InvitePreviewLoginRequired
  | InvitePreviewEmailMismatch
  | InvitePreviewAccountVerificationRequired
  | InvitePreviewReadyToAccept;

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
