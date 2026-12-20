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
  brandName: string;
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
  userId: string;
}

export interface LoginResponse {
  user: AuthenticatedUser;
}

export interface MeResponse {
  id: string;
  email: string;
  role: string;
  isEmailVerified: boolean;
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
