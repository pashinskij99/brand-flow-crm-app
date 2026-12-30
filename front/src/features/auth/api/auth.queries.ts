import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { isAxiosError } from 'axios';
import { authApi } from './auth.api';
import { acquireCsrfToken, resetCsrfToken } from '@/shared/api/client/browser-api';
import type { LoginRequest, RegisterRequest, ResetPasswordDto, ForgotPasswordDto, CreateBrandRequest } from '../types/auth.types';

export const AUTH_QUERY_KEYS = {
  me: ['auth', 'me'],
} as const;

export const ONBOARDING_QUERY_KEYS = {
  userStatus: ['onboarding', 'status'] as const,
  brandStatus: (brandId: string) => ['onboarding', 'brand', brandId] as const,
};

/**
 * Classifies a /auth/me failure. A definitive 401/403 from the backend
 * means the browser holds no valid access session (guest or expired);
 * network errors and 5xx are temporary failures that must not be
 * treated as signed-out.
 */
export function isAuthRejection(error: unknown): boolean {
  if (!isAxiosError(error)) return false;
  const status = error.response?.status;
  return status === 401 || status === 403;
}

/** True when the failure is temporary (offline, 5xx, timeout). */
export function isAuthOutage(error: unknown): boolean {
  if (!isAxiosError(error)) return true; // non-axios errors are treated as outages
  const status = error.response?.status;
  return status === undefined || status >= 500;
}

export const useCurrentUser = () => {
  return useQuery({
    queryKey: AUTH_QUERY_KEYS.me,
    queryFn: () => authApi.getCurrentUser().then((res) => res.data),
    // No retries: a 401 is a definitive guest/expired state, and
    // retrying an outage only delays the retry UI.
    retry: false,
  });
};

/**
 * Resets the verification-status query around a new session. A login or
 * registration creates a fresh (restricted or full) session, so any
 * pre-login verification-status state is obsolete: an in-flight request
 * is cancelled (a late 401 from the cookieless moment must not land in
 * the cache) and cached data or errors from a previous session or
 * account are dropped. The verification page then fetches fresh state
 * on mount.
 */
const resetVerificationStatus = (
  queryClient: ReturnType<typeof useQueryClient>,
) => {
  void queryClient.cancelQueries({
    queryKey: VERIFICATION_QUERY_KEYS.status,
  });
  queryClient.removeQueries({ queryKey: VERIFICATION_QUERY_KEYS.status });
};

export const useLogin = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (data: LoginRequest) =>
      authApi.login(data).then((res) => res.data),
    onSuccess: () => {
      // Any successful login starts a new session: never reuse the
      // previous account's verification state or CSRF pair.
      resetVerificationStatus(queryClient);
      resetCsrfToken();
      queryClient.invalidateQueries({ queryKey: AUTH_QUERY_KEYS.me });
    },
  });
};

export const useRegister = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (data: RegisterRequest) =>
      authApi.register(data).then((res) => res.data),
    onSuccess: () => {
      // Registration always creates a new restricted verification
      // session; drop any stale verification-status state and the
      // previous CSRF pair.
      resetVerificationStatus(queryClient);
      resetCsrfToken();
      queryClient.invalidateQueries({ queryKey: AUTH_QUERY_KEYS.me });
    },
  });
};

export const useVerifyEmail = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (token?: string) =>
      authApi.verifyEmail(token).then((res) => res.data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: AUTH_QUERY_KEYS.me });
    },
  });
};

export const VERIFICATION_QUERY_KEYS = {
  status: ['auth', 'verification-status'] as const,
};

/** Restricted verification session status (GET /auth/verification-status). */
export const useVerificationStatus = () => {
  return useQuery({
    queryKey: VERIFICATION_QUERY_KEYS.status,
    queryFn: () => authApi.getVerificationStatus().then((res) => res.data),
    retry: false,
    // Verification state is session-scoped: a cached result (data or
    // error) from before a login/registration must never be shown.
    // The login/register mutations remove this query on success, and
    // staleTime 0 ensures a mount always revalidates against the
    // current restricted-session cookie.
    staleTime: 0,
  });
};

/** Resend the verification email using the restricted session. */
export const useResendVerification = () => {
  return useMutation({
    mutationFn: () =>
      authApi.resendVerification().then((res) => res.data),
  });
};

export const useLogout = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: () => authApi.logout().then((res) => res.data),
    onMutate: () => {
      // Cancel user-scoped in-flight work immediately so a delayed
      // response cannot repopulate private state after logout starts.
      queryClient.cancelQueries();
      // Drop the cached CSRF pair at the same moment: a late in-flight
      // acquisition result must never leak into the next account's
      // requests. The next write acquires a fresh pair on demand.
      resetCsrfToken();
    },
    onSuccess: () => {
      // Remove all private client state. Only the CSRF readiness query
      // (public, not user-scoped) is preserved for the next sign-in.
      queryClient.removeQueries({ predicate: (query) => query.queryKey[0] !== 'auth' || query.queryKey[1] !== 'csrf' });
    },
  });
};

export const useRefreshSession = () => {
  return useMutation({
    mutationFn: () => authApi.refreshSession().then((res) => res.data),
  });
};

export const useChangePassword = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (data: {
      currentPassword: string;
      newPassword: string;
    }) =>
      authApi.changePassword(data).then((res) => res.data),
    onSuccess: () => {
      // All sessions were revoked server-side; the CSRF pair from the
      // old session must not be reused.
      resetCsrfToken();
      queryClient.invalidateQueries({ queryKey: AUTH_QUERY_KEYS.me });
    },
  });
};

export const useResetPassword = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (data: ResetPasswordDto) =>
      authApi.resetPassword(data).then((res) => res.data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: AUTH_QUERY_KEYS.me });
    },
  });
};

export const useForgotPassword = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (data: ForgotPasswordDto) =>
      authApi.forgotPassword(data).then((res) => res.data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: AUTH_QUERY_KEYS.me });
    },
  });
};

/**
 * CSRF readiness for UI gating. Delegates to the shared browser
 * client's single acquisition owner (cached token + one in-flight
 * promise), so pages and POST requests share one GET /auth/csrf-token
 * instead of issuing duplicates through a separate query cache. The
 * query state only reflects readiness; the token itself stays in the
 * browser client, which attaches it to every state-changing request.
 */
export const useCsrfToken = () => {
  return useQuery({
    queryKey: ['auth', 'csrf'],
    queryFn: () => acquireCsrfToken(),
    retry: 1,
    // The browser client caches the pair; this query is a readiness
    // signal, so a cached result must not block revalidation.
    staleTime: 0,
  });
};

// Onboarding

/** User-level onboarding status. Works for users with zero memberships. */
export const useUserOnboardingStatus = () => {
  return useQuery({
    queryKey: ONBOARDING_QUERY_KEYS.userStatus,
    queryFn: () => authApi.getUserOnboardingStatus().then((res) => res.data),
    retry: false,
  });
};

/** Brand-level onboarding status, partitioned by brand id. */
export const useBrandOnboardingStatus = (brandId: string | null) => {
  return useQuery({
    queryKey: ONBOARDING_QUERY_KEYS.brandStatus(brandId ?? ''),
    queryFn: () =>
      authApi.getBrandOnboarding(brandId as string).then((res) => res.data),
    enabled: !!brandId,
    retry: false,
  });
};

/**
 * Invalidates all onboarding state after a user-level onboarding change.
 * Brand onboarding and the user profile are refreshed too, because
 * brand creation and skip both change memberships and progress.
 */
const invalidateUserOnboarding = (queryClient: ReturnType<typeof useQueryClient>) => {
  queryClient.invalidateQueries({ queryKey: ['onboarding'] });
  queryClient.invalidateQueries({ queryKey: AUTH_QUERY_KEYS.me });
};

/** POST /onboarding/skip-brand — idempotent. */
export const useSkipBrandCreation = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: () =>
      authApi.skipBrandCreation().then((res) => res.data),
    onSuccess: (data) => {
      queryClient.setQueryData(ONBOARDING_QUERY_KEYS.userStatus, data);
      invalidateUserOnboarding(queryClient);
    },
  });
};

/** POST /brands — creates a brand with OWNER membership. */
export const useCreateBrand = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (data: CreateBrandRequest) =>
      authApi.createBrand(data).then((res) => res.data),
    onSuccess: () => {
      invalidateUserOnboarding(queryClient);
    },
  });
};

/**
 * Invalidates brand onboarding state after a brand-level change.
 * The user profile is refreshed too because brand completion does not
 * change memberships, but skip/complete responses may drive navigation.
 */
const invalidateBrandOnboarding = (
  queryClient: ReturnType<typeof useQueryClient>,
  brandId: string,
) => {
  queryClient.invalidateQueries({
    queryKey: ONBOARDING_QUERY_KEYS.brandStatus(brandId),
  });
};

/** POST /brands/:brandId/onboarding/skip-nova-poshta — idempotent. */
export const useSkipNovaPoshta = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (brandId: string) =>
      authApi.skipNovaPoshta(brandId).then((res) => res.data),
    onSuccess: (data, brandId) => {
      queryClient.setQueryData(ONBOARDING_QUERY_KEYS.brandStatus(brandId), data);
      invalidateBrandOnboarding(queryClient, brandId);
    },
  });
};

/** POST /brands/:brandId/onboarding/skip-instagram — idempotent. */
export const useSkipInstagram = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (brandId: string) =>
      authApi.skipInstagram(brandId).then((res) => res.data),
    onSuccess: (data, brandId) => {
      queryClient.setQueryData(ONBOARDING_QUERY_KEYS.brandStatus(brandId), data);
      invalidateBrandOnboarding(queryClient, brandId);
    },
  });
};

/** POST /brands/:brandId/onboarding/complete — idempotent. */
export const useCompleteBrandOnboarding = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (brandId: string) =>
      authApi.completeBrandOnboarding(brandId).then((res) => res.data),
    onSuccess: (data, brandId) => {
      queryClient.setQueryData(ONBOARDING_QUERY_KEYS.brandStatus(brandId), data);
      invalidateBrandOnboarding(queryClient, brandId);
    },
  });
};
