import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { authApi } from './auth.api';
import type { LoginRequest, RegisterRequest, ResetPasswordDto, ForgotPasswordDto } from '../types/auth.types';

export const AUTH_QUERY_KEYS = {
  me: ['auth', 'me'],
} as const;

export const useCurrentUser = () => {
  return useQuery({
    queryKey: AUTH_QUERY_KEYS.me,
    queryFn: () => authApi.getCurrentUser().then((res) => res.data),
    retry: false,
  });
};

export const useLogin = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (data: LoginRequest) =>
      authApi.login(data).then((res) => res.data),
    onSuccess: () => {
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
      queryClient.invalidateQueries({ queryKey: AUTH_QUERY_KEYS.me });
    },
  });
};

export const useVerifyEmail = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (token: string) =>
      authApi.verifyEmail(token).then((res) => res.data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: AUTH_QUERY_KEYS.me });
    },
  });
};

export const useLogout = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: () => authApi.logout().then((res) => res.data),
    onSuccess: () => {
      queryClient.clear();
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

export const useCsrfToken = () => {
  return useQuery({
    queryKey: ['auth', 'csrf'],
    queryFn: () =>
      authApi.getCsrfToken().then((res) => res.data.csrfToken),
    retry: 1,
  });
};
