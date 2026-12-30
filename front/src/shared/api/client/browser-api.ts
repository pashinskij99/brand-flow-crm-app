import axios, { AxiosError, AxiosInstance, InternalAxiosRequestConfig } from 'axios';

const API_BASE_URL = '/api';
const CSRF_TOKEN_HEADER = 'x-csrf-token';
const CSRF_ERROR_CODE = 'CSRF_TOKEN_INVALID';

const STATE_CHANGING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
const REFRESH_URL = '/auth/refresh';
const CSRF_URL = '/auth/csrf-token';

/**
 * Requests that must never trigger a session refresh retry. These are
 * either the refresh mechanism itself, unauthenticated flows whose 401
 * is a business result (login, registration, linking, verification,
 * recovery), or terminal operations (logout).
 */
const NO_REFRESH_URLS = [
  '/auth/login',
  '/auth/register',
  '/auth/refresh',
  '/auth/logout',
  '/auth/logout-all',
  '/auth/forgot-password',
  '/auth/reset-password',
  '/auth/verify-email',
  '/auth/verification-status',
  '/auth/resend-verification',
  '/auth/change-password',
  '/auth/csrf-token',
  '/auth/google',
  '/auth/google/link',
  '/invitations/preview',
  '/invitations/accept',
  '/invitations/register',
];

type RetriableConfig = InternalAxiosRequestConfig & {
  _isRetry?: boolean;
  _isRefreshCall?: boolean;
  _csrfRetried?: boolean;
};

// CSRF token kept in memory: the cookie is scoped to /api/ and is not
// readable via document.cookie from pages, so we fetch it from the endpoint.
let csrfToken: string | null = null;

// Single-flight CSRF renewal: concurrent failures share one fetch.
let csrfPromise: Promise<string | null> | null = null;

// Single-flight refresh: concurrent 401s share one refresh request.
let refreshPromise: Promise<void> | null = null;

function isCsrfFailure(error: AxiosError): boolean {
  return (
    error.response?.status === 403 &&
    (error.response.data as { code?: string } | null)?.code ===
      CSRF_ERROR_CODE
  );
}

async function ensureCsrfToken(): Promise<string | null> {
  if (csrfToken) return csrfToken;
  if (!csrfPromise) {
    csrfPromise = axios
      .get(`${API_BASE_URL}${CSRF_URL}`, { withCredentials: true })
      .then((res) => {
        csrfToken = res.data?.csrfToken ?? null;
        return csrfToken;
      })
      .catch(() => {
        csrfToken = null;
        return null;
      })
      .finally(() => {
        csrfPromise = null;
      });
  }
  return csrfPromise;
}

/**
 * The single CSRF acquisition owner for the whole frontend. Pages and
 * hooks that need to gate UI on CSRF readiness (e.g. the invitation
 * page before its first write) share the browser client's cached
 * token and its one in-flight acquisition promise, instead of issuing
 * a duplicate GET /auth/csrf-token through a separate query cache.
 */
export async function acquireCsrfToken(): Promise<string | null> {
  return ensureCsrfToken();
}

/**
 * Drops the cached CSRF token so the next state-changing request (or
 * acquireCsrfToken call) fetches a fresh pair. Called on session
 * transitions (login, registration, logout, password change) so a
 * stale pair from a previous account is never reused and a late
 * in-flight result cannot leak across accounts.
 */
export function resetCsrfToken(): void {
  invalidateCsrfToken();
}

function invalidateCsrfToken(): void {
  csrfToken = null;
}

async function refreshSession(): Promise<void> {
  if (!refreshPromise) {
    refreshPromise = (async () => {
      let token = await ensureCsrfToken();
      let lastError: unknown = null;

      // At most one CSRF renewal inside refresh: a stale CSRF pair is
      // renewed once; a second consecutive CSRF failure is terminal.
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          await axios.post(
            `${API_BASE_URL}${REFRESH_URL}`,
            {},
            {
              withCredentials: true,
              headers: {
                'Content-Type': 'application/json',
                ...(token ? { [CSRF_TOKEN_HEADER]: token } : {}),
              },
            },
          );
          return;
        } catch (err) {
          lastError = err;
          if (
            err instanceof AxiosError &&
            isCsrfFailure(err)
          ) {
            // CSRF pair invalid — renew once and retry the refresh.
            invalidateCsrfToken();
            token = await ensureCsrfToken();
            if (!token) break;
            continue;
          }
          break;
        }
      }

      throw lastError;
    })()
      .then(() => undefined)
      .finally(() => {
        refreshPromise = null;
      });
  }
  return refreshPromise;
}

function isRefreshEligible(config: RetriableConfig): boolean {
  const url = config.url ?? '';
  // The axios instance baseURL is /api; url is the relative path.
  return !NO_REFRESH_URLS.some(
    (excluded) => url === excluded || url.startsWith(`${excluded}/`),
  );
}

export const createBrowserApi = (): AxiosInstance => {
  const api = axios.create({
    baseURL: API_BASE_URL,
    withCredentials: true,
    timeout: 15000,
    headers: {
      'Content-Type': 'application/json',
    },
  });

  api.interceptors.request.use(async (config) => {
    if (
      config.method &&
      STATE_CHANGING_METHODS.has(config.method.toUpperCase())
    ) {
      const token = await ensureCsrfToken();
      if (token) {
        config.headers[CSRF_TOKEN_HEADER] = token;
      }
    }
    return config;
  });

  api.interceptors.response.use(
    (response) => response,
    async (error: AxiosError) => {
      const config = error.config as RetriableConfig | undefined;

      if (!config) {
        return Promise.reject(error);
      }

      // CSRF-specific failure on a state-changing request: renew the
      // CSRF pair once (shared across concurrent failures) and replay
      // the request. The request was rejected before execution, so
      // replaying a write is safe.
      if (
        isCsrfFailure(error) &&
        config.method &&
        STATE_CHANGING_METHODS.has(config.method.toUpperCase()) &&
        !config._csrfRetried
      ) {
        config._csrfRetried = true;
        invalidateCsrfToken();
        const token = await ensureCsrfToken();
        if (token) {
          config.headers[CSRF_TOKEN_HEADER] = token;
          return api.request(config);
        }
        return Promise.reject(error);
      }

      // Session refresh: only for confirmed access-session rejection
      // (401) on eligible requests, never the refresh call itself, and
      // at most one retry per request.
      if (
        error.response?.status !== 401 ||
        config._isRetry ||
        config._isRefreshCall ||
        !isRefreshEligible(config)
      ) {
        return Promise.reject(error);
      }

      config._isRetry = true;

      try {
        await refreshSession();
      } catch (refreshError) {
        return Promise.reject(refreshError);
      }

      return api.request(config);
    },
  );

  return api;
};
