import axios, { AxiosInstance } from 'axios';

const API_BASE_URL = '/api';
const CSRF_TOKEN_COOKIE = 'csrf_token';
const CSRF_TOKEN_HEADER = 'x-csrf-token';

const STATE_CHANGING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

export const createBrowserApi = (): AxiosInstance => {
  const api = axios.create({
    baseURL: API_BASE_URL,
    withCredentials: true,
    timeout: 15000,
    headers: {
      'Content-Type': 'application/json',
    },
  });

  api.interceptors.request.use((config) => {
    if (
      config.method &&
      STATE_CHANGING_METHODS.has(config.method.toUpperCase())
    ) {
      const token = document.cookie
        .split('; ')
        .find((row) => row.startsWith(`${CSRF_TOKEN_COOKIE}=`))
        ?.split('=')[1];
      if (token) {
        config.headers[CSRF_TOKEN_HEADER] = token;
      }
    }
    return config;
  });

  return api;
};
