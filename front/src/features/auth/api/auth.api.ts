import { createBrowserApi } from '@/shared/api/client/browser-api';
import type {
  LoginRequest,
  LoginResponse,
  RegisterRequest,
  RegisterResponse,
  MeResponse,
  ForgotPasswordDto,
  ResetPasswordDto,
} from '../types/auth.types';

const api = createBrowserApi();

export const authApi = {
  register: (data: RegisterRequest) =>
    api.post<RegisterResponse>('/auth/register', data),

  login: (data: LoginRequest) =>
    api.post<LoginResponse>('/auth/login', data),

  getCurrentUser: () => api.get<MeResponse>('/auth/me'),

  logout: () => api.post('/auth/logout'),

  refreshSession: () => api.post('/auth/refresh'),

  verifyEmail: (token: string) =>
    api.post<{ message: string }>('/auth/verify-email', { token }),

  changePassword: (data: {
    currentPassword: string;
    newPassword: string;
  }) =>
    api.post<{ message: string }>('/auth/change-password', data),

  getCsrfToken: () => api.get<{ csrfToken: string }>('/auth/csrf-token'),

  forgotPassword: (data: ForgotPasswordDto) =>
    api.post<{ message: string }>('/auth/forgot-password', data),

  resetPassword: (data: ResetPasswordDto) =>
    api.post<{ message: string }>('/auth/reset-password', data),
};
