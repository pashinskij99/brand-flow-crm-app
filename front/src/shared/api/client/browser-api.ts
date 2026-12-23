import axios, { AxiosError, AxiosInstance, InternalAxiosRequestConfig } from 'axios';

const API_BASE_URL = '/api';
const CSRF_TOKEN_HEADER = 'x-csrf-token';

const STATE_CHANGING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
const REFRESH_URL = '/auth/refresh';
const CSRF_URL = '/auth/csrf-token';

type RetriableConfig = InternalAxiosRequestConfig & {
  _isRetry?: boolean;
  _isRefreshCall?: boolean;
};

// CSRF token kept in memory: the cookie is scoped to /api/ and is not
// readable via document.cookie from pages, so we fetch it from the endpoint.
let csrfToken: string | null = null;

// Single-flight refresh: concurrent 401s share one refresh request.
let refreshPromise: Promise<void> | null = null;

async function ensureCsrfToken(): Promise<string | null> {
  if (csrfToken) return csrfToken;
  try {
    const res = await axios.get(`${API_BASE_URL}${CSRF_URL}`, {
      withCredentials: true,
    });
    csrfToken = res.data?.csrfToken ?? null;
  } catch {
    csrfToken = null;
  }
  return csrfToken;
}

async function refreshSession(): Promise<void> {
  if (!refreshPromise) {
    refreshPromise = (async () => {
      let token = await ensureCsrfToken();
      let lastError: unknown = null;

      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          await axios.post(`${API_BASE_URL}${REFRESH_URL}`, {}, {
            withCredentials: true,
            headers: {
              'Content-Type': 'application/json',
              ...(token ? { [CSRF_TOKEN_HEADER]: token } : {}),
            },
          });
          return;
        } catch (err) {
          lastError = err;
          if (
            err instanceof AxiosError &&
            err.response?.status === 401
          ) {
            // CSRF token invalid or missing — fetch a fresh one and retry once.
            csrfToken = null;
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

      // Only retry authenticated requests that failed with 401,
      // never the refresh call itself, and only once per request.
      if (
        error.response?.status !== 401 ||
        !config ||
        config._isRetry ||
        config._isRefreshCall ||
        config.url === REFRESH_URL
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
