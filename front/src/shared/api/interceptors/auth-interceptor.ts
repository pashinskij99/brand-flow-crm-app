import { AxiosError } from 'axios';
import { createBrowserApi } from '../client/browser-api';
import type { InternalAxiosRequestConfig } from 'axios';

let refreshPromise: Promise<void> | null = null;

export const setupAuthInterceptor = (api: ReturnType<typeof createBrowserApi>) => {
  api.interceptors.response.use(
    (response) => response,
    async (error: AxiosError) => {
      const originalRequest = error.config as InternalAxiosRequestConfig & {
        _retry?: boolean;
      };

      if (error.response?.status === 401 && !originalRequest._retry) {
        const isAuthEndpoint =
          originalRequest.url?.includes('/auth/login') ||
          originalRequest.url?.includes('/auth/register') ||
          originalRequest.url?.includes('/auth/refresh');

        if (isAuthEndpoint) {
          return Promise.reject(error);
        }

        if (!refreshPromise) {
          refreshPromise = api
            .post('/auth/refresh')
            .then(() => {
              refreshPromise = null;
            })
            .catch(() => {
              refreshPromise = null;
              throw error;
            });
        }

        try {
          await refreshPromise;
          originalRequest._retry = true;
          return api(originalRequest);
        } catch {
          return Promise.reject(error);
        }
      }

      return Promise.reject(error);
    },
  );
};
