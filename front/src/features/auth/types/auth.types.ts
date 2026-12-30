export interface AuthenticatedUser {
  id: string;
  email: string;
  role: string;
  isEmailVerified: boolean;
}

export interface RegisterRequest {
  email: string;
  password: string;
  firstName: string;
  lastName: string;
}

export interface LoginRequest {
  email: string;
  password: string;
}

export interface ForgotPasswordDto {
  email: string;
}

export interface ResetPasswordDto {
  token: string;
  newPassword: string;
}

export interface AuthResponse {
  message: string;
}

export interface RegisterResponse extends AuthResponse {
  outcome: 'EMAIL_VERIFICATION_REQUIRED';
  userId: string;
}

export interface LoginResponse {
  outcome: 'AUTHENTICATED' | 'EMAIL_VERIFICATION_REQUIRED';
  user: AuthenticatedUser;
}

/**
 * Structured authentication outcome returned by the backend after
 * registration or login.
 *
 * - AUTHENTICATED: regular access/refresh tokens issued; user is fully
 *   authenticated.
 * - EMAIL_VERIFICATION_REQUIRED: user is pending email verification and
 *   only holds a restricted verification session (HttpOnly cookie). No
 *   regular tokens are issued; the user must verify their email before
 *   accessing authenticated pages.
 */
export type AuthenticationOutcome =
  | {
      outcome: 'AUTHENTICATED';
      user: AuthenticatedUser;
    }
  | {
      outcome: 'EMAIL_VERIFICATION_REQUIRED';
      user: AuthenticatedUser;
    };

export interface MeResponse {
  id: string;
  email: string;
  role: string;
  isEmailVerified: boolean;
  memberships: BrandMembership[];
}

export interface BrandMembership {
  brandId: string;
  brandName: string;
  brandSlug: string;
  role: 'OWNER' | 'MANAGER' | 'MEMBER';
}

// Invitation preview types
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

// Invitation acceptance types
export interface InvitationAcceptanceResponse {
  brandId: string;
  membershipId: string;
  role: string;
}

export interface AcceptInvitationRequest {
  token: string;
}

// Invitation registration types
export interface InvitationRegistrationResponse {
  brandId: string;
  membershipId: string;
  role: string;
  userId: string;
}

export interface RegisterInvitationRequest {
  token: string;
  firstName: string;
  lastName: string;
  password: string;
}

// Team management types
export interface TeamMember {
  id: string;
  userId: string;
  brandId: string;
  role: 'OWNER' | 'MANAGER' | 'MEMBER';
  email: string;
  firstName: string;
  lastName: string;
  status: string;
  emailVerifiedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface TeamInvitation {
  id: string;
  brandId: string;
  email: string;
  role: 'OWNER' | 'MANAGER' | 'MEMBER';
  tokenHash: string;
  invitedById: string;
  acceptedById: string | null;
  expiresAt: Date;
  acceptedAt: Date | null;
  revokedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  invitedBy: {
    id: string;
    email: string;
  };
}

export interface CreateInvitationRequest {
  email: string;
  role: 'MANAGER' | 'MEMBER';
}

export interface CreateInvitationResponse {
  id: string;
  email: string;
  role: string;
  status: string;
  createdAt: Date;
  expiresAt: Date;
  invitedBy: {
    id: string;
    email: string;
  };
}

export interface ResendInvitationRequest {
  invitationId: string;
}

export interface ResendInvitationResponse {
  id: string;
  email: string;
  role: string;
  status: string;
  expiresAt: Date;
}

export interface RevokeInvitationRequest {
  invitationId: string;
}

export interface RevokeInvitationResponse {
  id: string;
  email: string;
  role: string;
  status: string;
  revokedAt: Date;
}

export interface SubscriptionInfo {
  userId: string;
  brandId: string;
  seatLimit: number;
  usedSeats: number;
  availableSeats: number;
  isUnlimited: boolean;
}

// Onboarding types — mirror the backend onboarding.enums.ts and
// onboarding-response.dto.ts contracts exactly.

export type OnboardingStep =
  | 'VERIFY_EMAIL'
  | 'CREATE_BRAND'
  | 'CONNECT_NOVA_POSHTA'
  | 'CONNECT_INSTAGRAM'
  | 'COMPLETED';

export type OnboardingStepStatus = 'PENDING' | 'COMPLETED' | 'SKIPPED' | 'UNAVAILABLE';

export interface OnboardingStepDto {
  step: OnboardingStep;
  status: OnboardingStepStatus;
}

/** GET /onboarding/status */
export interface UserOnboardingStatusResponse {
  completed: boolean;
  currentStep: OnboardingStep;
  canSkip: boolean;
  steps: OnboardingStepDto[];
}

/** GET /brands/:brandId/onboarding */
export interface BrandOnboardingResponse {
  brandId: string;
  completedAt: string | null;
  completed: boolean;
  currentStep: OnboardingStep;
  steps: OnboardingStepDto[];
}

/** POST /brands */
export interface CreateBrandRequest {
  name: string;
}

/** POST /brands response */
export interface BrandResponse {
  id: string;
  name: string;
  slug: string;
  role: 'OWNER' | 'MANAGER' | 'MEMBER';
}
