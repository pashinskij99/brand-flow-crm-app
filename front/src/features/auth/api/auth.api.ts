import { createBrowserApi } from "@/shared/api/client/browser-api";
import type {
  LoginRequest,
  LoginResponse,
  RegisterRequest,
  RegisterResponse,
  MeResponse,
  ForgotPasswordDto,
  ResetPasswordDto,
  InvitePreviewResponse,
  AcceptInvitationRequest,
  InvitationAcceptanceResponse,
  RegisterInvitationRequest,
  InvitationRegistrationResponse,
  TeamMember,
  TeamInvitation,
  CreateInvitationRequest,
  CreateInvitationResponse,
  ResendInvitationRequest,
  ResendInvitationResponse,
  RevokeInvitationRequest,
  RevokeInvitationResponse,
  SubscriptionInfo,
  UserOnboardingStatusResponse,
  BrandOnboardingResponse,
  CreateBrandRequest,
  BrandResponse,
} from "../types/auth.types";

const api = createBrowserApi();

export const authApi = {
  register: (data: RegisterRequest) =>
    api.post<RegisterResponse>("/auth/register", data),

  login: (data: LoginRequest) => api.post<LoginResponse>("/auth/login", data),

  getCurrentUser: () => api.get<MeResponse>("/auth/me"),

  logout: () => api.post("/auth/logout"),

  refreshSession: () => api.post("/auth/refresh"),

  // Uses the restricted verification session cookie; the token from the
  // email link is validated against the stored hash before completing.
  verifyEmail: (token?: string) =>
    api.post<{ message: string }>("/auth/verify-email", token ? { token } : {}),

  getVerificationStatus: () =>
    api.get<{
      email: string;
      status: string;
      isEmailVerified: boolean;
      emailVerifiedAt: string | null;
    }>("/auth/verification-status"),

  resendVerification: () =>
    api.post<{
      message: string;
      retryAfterSeconds: number | null;
    }>("/auth/resend-verification"),

  changePassword: (data: { currentPassword: string; newPassword: string }) =>
    api.post<{ message: string }>("/auth/change-password", data),

  getCsrfToken: () => api.get<{ csrfToken: string }>("/auth/csrf-token"),

  forgotPassword: (data: ForgotPasswordDto) =>
    api.post<{ message: string }>("/auth/forgot-password", data),

  resetPassword: (data: ResetPasswordDto) =>
    api.post<{ message: string }>("/auth/reset-password", data),

  previewInvitation: (token: string) =>
    api.post<InvitePreviewResponse>("/invitations/preview", { token }),

  acceptInvitation: (data: AcceptInvitationRequest) =>
    api.post<InvitationAcceptanceResponse>("/invitations/accept", data),

  registerInvitation: (data: RegisterInvitationRequest) =>
    api.post<InvitationRegistrationResponse>("/invitations/register", data),

  // Team management
  getTeamMembers: (brandId: string) =>
    api.get<TeamMember[]>(`/brands/${brandId}/members`),

  getInvitations: (brandId: string) =>
    api.get<TeamInvitation[]>(`/brands/${brandId}/invitations`),

  createInvitation: (brandId: string, data: CreateInvitationRequest) =>
    api.post<CreateInvitationResponse>(`/brands/${brandId}/invitations`, data),

  resendInvitation: (brandId: string, invitationId: string) =>
    api.post<ResendInvitationResponse>(
      `/brands/${brandId}/invitations/${invitationId}/resend`,
    ),

  revokeInvitation: (brandId: string, invitationId: string) =>
    api.delete<RevokeInvitationResponse>(
      `/brands/${brandId}/invitations/${invitationId}`,
    ),

  getSubscription: (brandId: string) =>
    api.get<SubscriptionInfo>(`/brands/${brandId}/subscription`),

  // Google account linking
  getLinkingStatus: () =>
    api.get<{ email: string; provider: string }>("/auth/google/link/status"),

  confirmLinking: (data: { password: string }) =>
    api.post<LoginResponse>("/auth/google/link/confirm", data),

  cancelLinking: () =>
    api.post<{ message: string }>("/auth/google/link/cancel"),

  // Onboarding
  getUserOnboardingStatus: () =>
    api.get<UserOnboardingStatusResponse>("/onboarding/status"),

  skipBrandCreation: () =>
    api.post<UserOnboardingStatusResponse>("/onboarding/skip-brand"),

  createBrand: (data: CreateBrandRequest) =>
    api.post<BrandResponse>("/brands", data),

  getBrandOnboarding: (brandId: string) =>
    api.get<BrandOnboardingResponse>(`/brands/${brandId}/onboarding`),

  skipNovaPoshta: (brandId: string) =>
    api.post<BrandOnboardingResponse>(
      `/brands/${brandId}/onboarding/skip-nova-poshta`,
    ),

  skipInstagram: (brandId: string) =>
    api.post<BrandOnboardingResponse>(
      `/brands/${brandId}/onboarding/skip-instagram`,
    ),

  completeBrandOnboarding: (brandId: string) =>
    api.post<BrandOnboardingResponse>(
      `/brands/${brandId}/onboarding/complete`,
    ),
};
